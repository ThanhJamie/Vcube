<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=agent-d (CAT-01) -->
# V1 — CAT-01: Hợp đồng nguồn tệp in cho sản phẩm catalog

> **Phạm vi:** CHỈ đọc source + viết tài liệu. Không sửa code, không migration, không ghi DB/Storage.
> Base: `main` @ `bce9154` + patch V1-GATE chưa commit. Số dòng dưới đây là của cây làm việc đó.
> **Không phải bằng chứng runtime.** Mọi kết luận lấy từ source/DDL; chưa kiểm object/bucket/RLS thật.
> Mọi chỗ ghi "đề xuất" là kỹ thuật, **không thay PO quyết định nghiệp vụ/tiền**.

---

## 0. TL;DR (10 dòng)

1. Catalog **không có khái niệm `type` sản phẩm**: kênh bán suy từ `pricePhysical > 0` / `priceDigital > 0` (`src/lib/productPublish.ts:44-53`, `src/frontend/views/ProductDetailView.tsx:154-155`).
2. **Không có nguồn tệp in *được chỉ định* cho kênh bán in.** `orders.items[].printFile` là contract có sẵn nhưng **chưa có writer nào trong `src/`**; checkout không ghi ref. (Sản phẩm do designer tạo có thể có object trong `digital_assets`, nhưng object đó mang nghĩa "bán số", không được đánh dấu là file in.)
3. `products.cad_file_url` **không phải nguồn**: mọi payload ghi `''` (`src/backend/supabase/database.ts:220`), không UI nào set, docs chốt là preview/legacy (`docs/database/schema-notes.md:104-120`).
4. Ứng viên duy nhất hiện có là `digital_assets.storage_path` (bucket private `cad-files`), nhưng nó mang nghĩa **file bán số** và chỉ designer/admin đọc được (`supabase/migrations/20261010_harden_rls.sql:628-641`).
5. **Xưởng không có đường đọc** file catalog: policy `cad-files` mở theo `order_files` (chỉ dòng `digital`) hoặc prefix `cad/<uid>/` của chính chủ (`...harden_rls.sql:1175-1256`).
6. Draft `print-files` cũng **không phủ catalog**: policy xưởng khớp `items[].printFile.path`, trong khi dòng catalog chỉ có `productId` (`docs/security/print-files-storage-policy.draft.sql:52-66`).
7. Đơn cũ **không giữ nguồn bất biến**: `orders.items` chỉ snapshot `productId/name/price/thông số in`, không có path/checksum (`src/frontend/views/CheckoutView.tsx:185-209`); `order_items` chỉ có `product_id` + tiền (`...baseline_schema.sql:1131-1151`).
8. Checkout **không kiểm eligibility** (trạng thái sản phẩm, kênh bán, file): dựng đơn 100% từ cart client (`CheckoutView.tsx:114-119, 185-209`).
9. Cổng in hiện **fail-closed** và mở được chỉ khi có kết quả xác minh do máy chủ tạo (`src/lib/printFileReadiness.ts:129-182`), nhưng UI/queue **chưa truyền verification** ⇒ mọi đơn in đều bị chặn (`PrintJobDetail.tsx:190-220`, `Group5ProductionPanel.tsx:132`).
10. Cần PO chốt: **khoá kênh in trước checkout** hay **nhận đơn + review thủ công**, và **thu tiền lúc nào**; kèm câu hỏi về file chuẩn (STL/3MF), biến thể, bất biến và quyền xoá.

---

## 1. Điều tra — trả lời bằng `file:line`

### 1.1 Sản phẩm nào bán CAD / bán in / cả hai, và nguồn file in thật nằm ở đâu

**Kênh bán = giá dương, không có cột `type`:**

| Kênh | Điều kiện | Bằng chứng |
|---|---|---|
| Bán in | `pricePhysical > 0` | `src/lib/productPublish.ts:44-53`; `src/frontend/views/ProductDetailView.tsx:154-155, 176` |
| Bán tệp CAD | `priceDigital > 0` | cùng nguồn; CTA số khoá khi `digitalPrice === null` (`ProductDetailView.tsx:327-331`) |
| Cả hai | cả hai `> 0` | `productSellableChannels` trả `{physical,digital}` |
| Không bán | cả hai `= 0` | `ProductDetailView.tsx:176` (`purchaseBlocked`) |

- `Product` **không có** trường `type`/`channel`; `CartItem.type` (`src/types/index.ts:53`) do view gán lúc thêm giỏ: in = `'physical'` (`ProductDetailView.tsx:303`, `PersonalizeView.tsx:260`), số = `'digital'` (`ProductDetailView.tsx:335`).
- Giấy phép: `Product.licenseType: 'Standard'|'Commercial'|'Exclusive'` (`src/types/index.ts:35`), map từ `products.license_type` (`src/backend/supabase/mappers.ts:219`); DB nullable, **không default** (`...baseline_schema.sql:541-545`). `digital_assets.license_type` là giấy phép của **file số** (`...baseline_schema.sql:1071`; `types/index.ts:181`).
- Người bán: `Product.sellerType` (`types/index.ts:44-45`) ← `products.seller_type` (`...baseline_schema.sql:529-537`); thiếu ⇒ `undefined` = chưa khai (`mappers.ts:220-225`), **không** mặc định designer.

**Nguồn file in thật — KHÔNG có:**

| Ứng viên | Thực tế | Bằng chứng |
|---|---|---|
| `orders.items[].printFile` | Contract đã có (`source/path/productId/checksum/verifiedAt`) nhưng **không có writer**; `grep "printFile:"` chỉ thấy type + mapper đọc | `src/lib/printFileReadiness.ts:20-32`; `src/backend/services/workshop/shared.ts:182-201`; `src/backend/services/workshop/types.ts:216` |
| `products.cad_file_url` | Luôn ghi `''`; mọi truy cập chỉ ở type/mapper/payload | `database.ts:220`; `mappers.ts:180-183`; `types/index.ts:40-42` |
| `digital_assets.storage_path` | Có thật, private, scheme `cad/<uid>/<uuid>/<file>` | `...baseline_schema.sql:1063-1071`; `src/backend/integrations/fileStorage.ts:174-192`; ghi bởi `DesignerUploadWizardTab.tsx:232-254` → `assetService.ts:74-95` |
| `order_files` | Chỉ sinh cho dòng **file số** khi xác nhận tiền | `src/backend/services/orderService.ts:455-480`; `scripts/sql/2026-11-09-digital-delivery.sql:101-115` |
| `products.production_readiness` | Nhãn chọn tay (`ready_to_print`/`missing_profile`/`cad_review_needed`), **không buộc có file** | `types/index.ts:37`; `AdminProductsPanel.tsx:506-513`; `database.ts:236` |

**Kết luận 1.1**

- **Sản phẩm do admin/nền tảng tạo (chỉ bán in): 0 object.** Form admin không có ô upload CAD (`AdminProductsPanel.tsx:480-560` chỉ có giá/giấy phép/độ sẵn sàng in).
- **Sản phẩm do designer tạo:** wizard **bắt buộc** chọn 1 file CAD bất kể bán kênh nào (`DesignerUploadWizardTab.tsx:167-171`), nên object có thể tồn tại trong `digital_assets` — nhưng **không** được đánh dấu/kiểm định là "file in", không version, không có policy cho xưởng. Vì vậy vẫn là **0 nguồn in được chỉ định**.
- **Sản phẩm bán cả hai:** `digital_assets` là ứng viên duy nhất, nhưng thiếu chỉ định "file in" + version + quyền xưởng.
- **`productId` không phải bằng chứng file.** Luật và unit test đã chốt: chỉ `productId` ⇒ `catalog_unresolved` (`printFileReadiness.ts:138-157`; `tests/unit/printFileReadiness.test.ts:111-146`).

### 1.2 File marketing/preview vs file xưởng dùng để in

| Loại | Nguồn | Ai thấy | Dùng để in? |
|---|---|---|---|
| Ảnh marketing | `products.images`, `products.thumbnail_url` (`...baseline_schema.sql:34-35`), bucket **public** `product-images` (`...baseline_schema.sql:1624-1627`; policy public read `...harden_rls.sql:1158-1160`) | anon + mọi người | **Không** |
| 3D preview trên trang sản phẩm | Hình học **sinh theo `product.id`** (`gear/drone/vase/box`), không đọc file | khách | **Không** — `ProductDetailView.tsx:353-359, 563-568` |
| File bán số (khách đã mua) | `digital_assets.storage_path` (private) + signed URL ngắn hạn | designer/admin; người mua qua `order_files` | Không theo thiết kế (license mua file) |
| File xưởng in | **không tồn tại** | — | — |

- Preview không đủ về mặt kỹ thuật: cần mesh đúng tỉ lệ/đơn vị, watertight, hướng in, plate/AMS; 3MF còn mang gram/giờ/layer (`src/utils/meshParser.ts:1660-1676`). Ảnh/`cad_file_url` không đáp ứng.
- `digital_assets` có `watermark_required`, `download_limit` (`...baseline_schema.sql:1072-1073`) — ngữ nghĩa **bán file**, không phải "bản in cho xưởng". Dùng lại nguyên bản sẽ lẫn mục đích và quyền.

### 1.3 Quyền đọc/tải hiện có (RLS/bucket)

| Đối tượng | `digital_assets` (bảng) | Bucket `cad-files` (object) | `order_files` |
|---|---|---|---|
| Khách/anon | **0 dòng**, revoke sạch (`...baseline_schema.sql:1367-1376`) | Không policy cho anon | Không policy |
| Người mua (authenticated) | Không đọc dòng | Đọc nếu path có trong `order_files` của đơn mình, **hoặc** heuristic `orders.items::text LIKE '%'||name||'%'` (`...harden_rls.sql:1175-1212`) | Đọc `order_files` của đơn mình (`...harden_rls.sql:578-589`) |
| Designer (chủ file) | `designer_id = auth.uid()` (`...harden_rls.sql:628-641`) | `digital/<uid>/...` và `cad/<uid>/...` (`...harden_rls.sql:1216-1256`) | — |
| Xưởng (`lab`) | **Không policy** ⇒ không đọc | Chỉ đọc file trong `order_files` **và** `is_admin_or_lab()` (`...harden_rls.sql:1175-1191`) — tức chỉ file **bán số**, không phải file in | Đọc/ghi staff (`...harden_rls.sql:590-598`) |
| Admin | Toàn quyền | Toàn quyền (`...harden_rls.sql:1169-1173`) | Toàn quyền |
| Xưởng đọc đơn được gán | — | — | — (đọc `orders.items` qua `vcube_orders_workshop_read`, `...harden_rls.sql:814-818`; mapper `workshop/shared.ts:120-172`) |

- Bucket `print-files` + 3 policy trong `docs/security/print-files-storage-policy.draft.sql:13-66` **chưa áp**. Policy xưởng khớp `orders.items @> [{printFile:{path:<object name>}}]` (`:52-66`) ⇒ **không bao giờ khớp dòng catalog** (chỉ `productId`). Đây là lỗ hổng thiết kế của draft, không chỉ là "chưa chạy".
- Signed URL: `AssetService.createSignedUrl(..., SIGNED_URL_TTL_SECONDS = 60)` (`src/backend/services/assetService.ts:22, 47-63`) trong khi V1 doc ghi 300s (`docs/po/V1-PRIVATE-PRINT-FILES.md:23`). Lệch tài liệu ↔ code; chưa có endpoint nào cấp URL theo quyền xưởng.

### 1.4 Product đổi file / ẩn / huỷ — đơn cũ giữ nguồn thế nào?

- `orders.items` là **jsonb client gửi nguyên** (`database.ts:379-408`, `items: order.items`). Kiểu `Order['items']` chỉ có `productId`, `name`, `price`, `dimensions`, `material`… **không có** `printFile`, `checksum`, `assetId`, `fileVersion` (`src/types/index.ts:109-126`).
- `order_items` (bảng tiền) chỉ có `product_id` + `quantity` + snapshot %/tiền; **không có** ref file (`...baseline_schema.sql:1131-1151`; `src/types/orderRecords.ts:34-50`).
- `products` sửa bằng upsert (`database.ts:296-310`), xoá bằng **hard delete** (`database.ts:312-324`; UI gọi `useCatalogData.ts:394`). Không FK từ `order_items`/`cart_items`/`digital_assets` (`docs/database/schema-notes.md:96-98`) ⇒ productId có thể trỏ vào hư không.
- `digital_assets` **append-only**: `AssetService` chỉ có `createDigitalAsset`, không có update/version (`assetService.ts:58-95`). Upload lại ⇒ thêm dòng mới cho cùng `product_id`; không có cột "active/version" ⇒ resolver không biết bản nào là bản đã bán/đã in.
- Tiền lệ snapshot duy nhất: `order_files` copy `storage_path` lúc cấp file (`scripts/sql/2026-11-09-digital-delivery.sql:101-115`). Nhưng đây là **add-only**: gọi lại có thể thêm asset mới vào đơn cũ (unique chỉ theo `(order_id, storage_path)`, `digital-delivery.sql:11-30`), nên **không bất biến**.
- Xưởng không sửa được `orders.items`: trigger chỉ cho `status/status_stage_index/layer_progress/updated_at` (`...harden_rls.sql:944-960`); admin thì sửa được mọi thứ.

**Kết luận 1.4:** hiện **không có cơ chế nào** giữ nguồn in bất biến cho đơn cũ. "Đơn cũ" chỉ giữ **mô tả hàng** (tên/giá/thông số), không giữ **file**.

### 1.5 Nhiều dòng/biến thể, hỗ trợ 3MF/STL thực tế

- Mỗi lựa chọn là **một dòng cart riêng**, nhưng cùng `productId`: in (`ProductDetailView.tsx:300-318`), cá nhân hoá (`PersonalizeView.tsx:257-273`), số (`ProductDetailView.tsx:332-347`). Biến thể = material/color/dimensions/infill/layerHeight/customText/weight, **không có file riêng**.
- Vì vậy "file in" tự nhiên ở cấp **product**, không cấp dòng. Khắc chữ (`customText`) là dữ liệu chỉ dẫn (`types/index.ts:67-69`), không nằm trong file — cần luật rõ: biến thể nào đổi geometry, biến thể nào chỉ đổi thông số in.
- Nhiều `digital_assets`/product là **hợp lệ** (STL + STEP + 3MF); `finalize_digital_delivery` cấp **tất cả** (`digital-delivery.sql:101-115`). Rủi ro đã ghi: "mua 1 lần nhận mọi định dạng?" (`docs/database/digital-delivery.md:446`).
- Parser/viewer local: `stl`, `step/stp`, `3mf`, `obj`, `iges/igs`; 3MF có native parser + ThreeMFLoader fallback (`src/utils/meshParser.ts:1683-1737`). Upload CAD cho phép `stl/step/stp/3mf/obj/zip` (`fileStorage.ts:29-30`) nhưng **ZIP không parse lưới** (`:33`); giới hạn 150 MB (`:26`; bucket `...baseline_schema.sql:1629`) vs draft `print-files` 500 MB (`print-files-storage-policy.draft.sql:15`).
- Không có bước **slice/verify server-side**, không lưu đơn vị/tỉ lệ chuẩn hoá vào DB ⇒ 3MF (đã có plate) an toàn hơn STL (cần chốt mm/scale). `StlUnitConfirmModal` xác nhận ở client, không phải bằng chứng.

### 1.6 Checkout hiện có kiểm eligibility file in không?

**Không.** Toàn bộ checkout chạy trên state cart:

- Tính tiền/kênh từ `cart` (`CheckoutView.tsx:114-119`), dựng `newOrder.items` bằng `cart.map` (`:185-209`), gọi gateway (`:264-268`). Không đọc lại product, không kiểm `status`/`pricePhysical`/file.
- Chỉ có chặn ở **trang chi tiết** theo giá/vật liệu/khắc (`ProductDetailView.tsx:176, 298`; `:327-331` cho kênh số). Sản phẩm bị archive/ẩn **sau khi đã vào giỏ** vẫn đặt được (`useCartStore` là state client; checkout không revalidate).
- Tầng ghi cũng không kiểm: `saveOrder` insert `items` nguyên (`database.ts:379-408`); `create_order_atomic` (nếu bật) nhận `p_order/p_items` từ client (`scripts/sql/2026-11-09-order-atomic.sql:64+`).
- Cổng file chỉ xuất hiện **sau** đơn, ở nấc sản xuất (`orderStatus.ts:23-49`; `productionRules.ts:66-72`; `useProductionStore.ts:348-353`), tức **khách đã đặt (và có thể đã trả) trước khi biết thiếu nguồn**.

---

## 2. Source of truth (đề xuất, chờ PO)

**Nguyên tắc:** một sản phẩm có thể có nhiều *asset* (bán số, in, preview), nhưng **mỗi mục đích chỉ một nguồn được chỉ định**, và **nguồn in phải là object private, có version/checksum, do server xác minh**.

| Dữ liệu | Source of truth | Ghi chú |
|---|---|---|
| Ảnh marketing | `products.images/thumbnail_url` + bucket public | Không bao giờ dùng để in |
| File bán số | `digital_assets.storage_path` (private) | Giữ nguyên; có thể tái sử dụng object nếu PO cho phép |
| **File in** | **Bảng/asset được chỉ định rõ** (đề xuất `product_print_files` hoặc `digital_assets.usage='print'` + `version`) | **Chưa tồn tại**; cần PO + DB owner duyệt migration |
| Tham chiếu trên đơn | `orders.items[].printFile` (typed) + bản ghi bất biến | Hiện chỉ có type, chưa có writer |
| Bằng chứng hợp lệ | Kết quả server (`verifiedPaths` / `verifiedCatalogProductIds`) | Client khai **không** mở cổng (`printFileReadiness.ts:9-16, 126-182`) |

- **Không** dùng `products.cad_file_url`, **không** dùng `productId`, **không** dùng ảnh, **không** dùng `production_readiness` làm bằng chứng file.
- Nếu PO chọn "một file dùng cho cả bán số và in": vẫn cần **bản ghi chỉ định** + version, vì license/quyền tải của hai kênh khác nhau.

---

## 3. Contract `PrintFileRef` cho catalog

### 3.1 Hình dạng (mở rộng từ contract V1 hiện có)

```ts
// Đề xuất — chưa có trong code. Contract hiện tại: src/lib/printFileReadiness.ts:20-32
interface CatalogPrintFileRef {
  source: 'catalog_product';
  productId: string;              // BẮT BUỘC, chỉ để tra cứu — KHÔNG phải bằng chứng
  assetId?: string;               // id bản ghi nguồn in (bảng/asset được chỉ định)
  fileVersion?: string;           // version/checksum của object đã resolve
  path?: string;                  // chỉ khi server đã copy sang bucket print (private)
  name?: string | null;
  sizeBytes?: number | null;
  contentType?: string | null;
  checksum?: string | null;       // sha-256 của object
  verifiedAt?: string | null;     // do SERVER set, không dùng để mở cổng
  verifiedBy?: 'server' | null;   // phân biệt với dữ liệu client cũ
}
```

- `source` thiếu ⇒ coi là ref cũ/không rõ nguồn, fail-closed (`printFileReadiness.ts:176-181`).
- `path`/`productId`/`verifiedAt` client tự khai **không** mở cổng; cổng chỉ đọc `PrintFileVerification` (`:52-60, 109-182`).

### 3.2 Hai biến thể bất biến — PO chọn

| | **A. Snapshot lúc đặt đơn** | **B. Resolve-at-start (versioned)** |
|---|---|---|
| Cách làm | Khi tạo đơn, server copy (hoặc ghim) object vào `print/<order>/...`; ghi path+checksum vào `orders.items[].printFile` | Đơn giữ `productId + assetId + fileVersion/checksum`; lúc bắt đầu in, server resolve lại và so khớp version |
| Ưu | Bất biến tuyệt đối; xoá/đổi product không ảnh hưởng đơn; xưởng tải đúng bản đã bán | Không nhân bản file; đơn nhẹ; dễ sửa lỗi file trước khi in (nếu PO cho phép) |
| Nhược | Tốn storage; phải copy trước khi có đơn/trước khi thanh toán; cần job dọn | Object gốc phải **cấm ghi đè**; nếu file biến mất thì đơn không in được; cần policy/version chặt |
| Điều kiện | Server-side copy + bucket `print-files` + TTL/cleanup | Bảng nguồn có `version`, `checksum`, `is_active`; cấm UPDATE object (chỉ thêm version) |
| Rủi ro tiền | Có thể copy trước khi thu tiền ⇒ rác | Nếu nguồn đổi sau khi khách trả ⇒ phải có luật "đơn cũ dùng version cũ" |

- Biến thể **A** gần với tiền lệ `order_files` (copy path lúc cấp) nhưng phải làm **đúng** (immutable, không add-only).
- Biến thể **B** gần với "resolve-at-start" trong `MASTER-PLAN-V3.1-STATUS.md:28` (hiện chỉ có luật, chưa có resolver).
- Dù chọn A hay B: **server tạo `verified`**, client không bao giờ.

### 3.3 Ai tạo `verified` (bắt buộc)

1. Server đọc DB nguồn in theo `productId/assetId` (service-role hoặc RPC `security definer`).
2. Kiểm object tồn tại + role được tải (`storage.list`/`createSignedUrl`).
3. So `checksum`/`fileVersion` nếu có.
4. Trả `PrintFileVerification.verifiedCatalogProductIds` (hoặc `verifiedPaths`) **chỉ trong request đó**; không lưu signed URL vào DB/log.
5. Cổng in dùng đúng kết quả đó (`printFileReadiness.ts:129-215`).

---

## 4. Luồng đích (đề xuất)

```
[Designer/Admin] khai nguồn in (asset + version + checksum)
        │
        ▼
F. Publish readiness ── thiếu nguồn in ⇒ KHÔNG publish kênh in (hoặc publish kèm cờ "chờ hồ sơ" — PO chọn)
        │
        ▼
G. Checkout eligibility ── đọc lại product/asset; kênh in chỉ bán khi nguồn verify được
        │                   ghi printFile (A: snapshot | B: productId+assetId+version)
        ▼
H. Server resolve + snapshot ── tạo verification; lưu ref bất biến; cấp signed URL 60–300s cho xưởng ĐƯỢC GÁN
        │
        ▼
[Lab] nhận việc → kiểm hồ sơ → chỉ bắt đầu in khi verification hiện tại PASS
        │
        ▼
I. Reprint ── dùng đúng ref/version của đơn cũ; product đổi/xoá không làm mất nguồn
```

- Điểm chặn kép: UI + đường ghi (`orderStatus.ts:23-49`, `workshop/queue.ts:61-90`) — đã có; **DB-level RPC/trigger vẫn chờ migration** (`GROUP-3-PRINT-FILE.md:36-37`).
- "Nhận việc" ≠ "bắt đầu in": nhận việc được phép khi thiếu file (`V1-PRIVATE-PRINT-FILES.md:12`).

---

## 5. Fallback legacy

| Trường hợp | Hành vi đề xuất |
|---|---|
| Đơn cũ không có `printFile` | `missing` → nhận việc/kiểm hồ sơ; **không** bắt đầu in; admin bổ sung nguồn hoặc liên hệ khách |
| `printFile` chỉ có `path` (client cũ) | `unverified`; chỉ mở khi server verify path hiện tại (`printFileReadiness.ts:159-174`) |
| `printFile` chỉ có `productId` | `catalog_unresolved`; **không** mở cổng (`:138-157`) |
| Product đã archive/xoá nhưng đơn active | Nếu chọn A: dùng snapshot; nếu B: cấm xoá asset đang được đơn active tham chiếu, hoặc chặn xoá product (soft-delete) |
| `products.cad_file_url` có dữ liệu legacy | Coi là preview; **không** dùng cho in; không ghi đè (`schema-notes.md:111-114`) |
| `digital_assets` có nhiều dòng/product | Không tự chọn; cần `assetId`/`usage='print'` do người khai chỉ định; nếu chưa có ⇒ `missing` |

---

## 6. Status/UX khi thiếu nguồn

### 6.1 TRƯỚC khi đặt (bắt buộc nếu chọn "khoá kênh")

- Trang sản phẩm: kênh in **disabled** + lý do cụ thể ("Chưa có tệp in được xác minh cho sản phẩm này"), không chỉ ẩn nút. Kênh số vẫn bán nếu có asset.
- Giỏ/checkout: dòng in bị chặn kèm CTA "Xem sản phẩm" hoặc "Liên hệ"; không cho bấm đặt.
- Nếu chọn "manual review": hiện nhãn trung thực **"Đơn cần kiểm hồ sơ trước khi in"** + thời gian phản hồi dự kiến; **không** hứa "có thể in ngay".

### 6.2 SAU khi đặt

| Bề mặt | Trạng thái | Bằng chứng hiện có |
|---|---|---|
| Phiếu việc xưởng | "Tệp in: chưa đủ — <lý do>"; chỉ "Nhận việc để kiểm hồ sơ" | `PrintJobDetail.tsx:190-244` |
| Lab queue | nút nấc in bị khoá + lý do | `useProductionStore.ts:348-353`; `QueueTab.tsx` |
| Admin Kanban | nút "Tiếp" 2→3 bị khoá cùng lý do | `Group5ProductionPanel.tsx:132`; `useProductionStore.ts:348-353` |
| Khách (tracking/order detail) | **đề xuất thêm**: "Đơn đang chờ hồ sơ in" + kênh liên hệ; hiện chưa có trạng thái này | chưa có trong `Order['status']` (`types/index.ts:99`) |
| Admin remediation | **đề xuất**: gắn nguồn in / huỷ-hoàn tiền | chưa có UI/service |

- Lưu ý: UI hiện **luôn** báo thiếu vì không truyền verification (`PrintJobDetail.tsx:190` gọi `evaluatePrintFile(item)` không tham số; `Group5ProductionPanel.tsx:132` gọi `printFileGateFields(items)`). Đây là fail-closed có chủ đích nhưng cũng che mất khác biệt "chưa có dịch vụ verify" vs "đơn thiếu file".

---

## 7. Hai lựa chọn PO (không tự quyết)

### Lựa chọn 1 — Khoá kênh in trước checkout (fail-closed)

- Chỉ cho đặt bản in khi **publish readiness** đã có nguồn in verify được **và** checkout verify lại.
- **Hệ quả:** không có đơn "trả tiền rồi chờ file"; không cần refund/cancel vì thiếu hồ sơ; nhưng **phải có hạ tầng upload/verify + policy trước khi mở kênh in**. Toàn bộ catalog hiện tại (không có nguồn) sẽ **không bán bản in** cho tới khi ops/designer bổ sung. Guest catalog vẫn checkout được **nếu** nguồn đã verify.
- Phù hợp nếu ưu tiên niềm tin/refund thấp; đánh đổi doanh thu ngắn hạn.

### Lựa chọn 2 — Nhận đơn + review thủ công

- Vẫn cho đặt; đơn vào trạng thái "chờ hồ sơ"; ops bổ sung/kiểm nguồn trước khi chuyển nấc in.
- **Hệ quả:** cần **trạng thái đơn mới** (không có trong union hiện tại, `types/index.ts:99`), SLA liên hệ khách, quy trình huỷ/hoàn tiền, và **luật thu tiền**:
  - Thu trước (VietQR hiện tại: `awaiting_payment`, `CheckoutView.tsx:167-171`) ⇒ rủi ro phải hoàn tiền nếu không có file.
  - Thu sau review / COD: `productionRules.ts:27-30` hiện **cho COD in trước khi thu** — cần PO xác nhận vì rủi ro vận hành.
- Phù hợp nếu ưu tiên giữ đơn/doanh thu; đánh đổi rủi ro hoàn tiền + tải CSKH.

> PO cần chốt **cả hai trục**: (1) có cho đặt khi thiếu nguồn không; (2) thu tiền trước hay sau khi nguồn được xác minh. Tài liệu này **không** chọn thay.

---

## 8. Việc cần đổi cho F/G/H/I

> Nhãn F/G/H/I lấy theo plan V1-GATE của lead. Tại `bce9154` **không có định nghĩa F/G/H/I trong repo**, nên dưới đây ánh xạ theo **nội dung**; nếu lead dùng nhãn khác, chỉ đổi cột "Task".

### F — Publish readiness & khai báo nguồn in

| File | Việc | Owner |
|---|---|---|
| `supabase/migrations/<mới>.sql` (chưa được tạo) | Bảng/asset nguồn in + `usage/version/checksum/is_active`; policy designer/admin ghi, xưởng đọc theo đơn | DB owner + PO duyệt |
| `src/lib/productPublish.ts:73-127` | Thêm issue "thiếu nguồn in" khi `pricePhysical > 0`; transition-aware như hiện tại | Dev |
| `src/backend/lib/publishGuard.ts` | Đảm bảo guard dùng cùng luật; không nới baseline | Dev |
| `src/backend/supabase/database.ts:209-243` | Payload chỉ ghi ref id/version (không ghi path client) | Dev |
| `src/backend/services/assetService.ts:58-95` | `createDigitalAsset` → thêm `usage`/version hoặc API riêng cho file in | Dev |
| `src/frontend/components/designer/DesignerUploadWizardTab.tsx:187-254` | Phân biệt "file bán" vs "file in"; hiện luôn tạo `digital_assets` | Designer UX + Dev |
| `src/frontend/components/admin/AdminProductsPanel.tsx:480-560` | Thêm chọn nguồn in (hiện không có ô file) | Admin/Ops + Dev |
| `src/types/index.ts:3-46` | Thêm field ref nguồn in vào `Product` (nếu PO chọn hiển thị) | Dev |
| `docs/po/V1-PRIVATE-PRINT-FILES.md:30-47` | Cập nhật contract theo kết quả PO | Docs owner |

### G — Checkout eligibility & snapshot

| File | Việc | Owner |
|---|---|---|
| `src/frontend/views/CheckoutView.tsx:114-119, 185-209, 257-268` | Đọc lại product/asset; chặn dòng in thiếu nguồn; ghi `printFile` đúng biến thể A/B | Dev |
| `src/frontend/views/ProductDetailView.tsx:154-155, 297-351` | Disable CTA in + lý do; không chỉ dựa giá | Dev |
| `src/frontend/views/CartView.tsx` | Hiện dòng bị chặn + CTA xử lý | Dev |
| `src/frontend/stores/useCartStore.ts` | Không lưu signed URL; chỉ ref/assetId (nếu cần) | Dev |
| `src/types/index.ts:50-79, 109-126` | Thêm `printFile` vào `CartItem`/`Order['items']` (typed) | Dev |
| `src/backend/services/orderGateway.ts:8-19, 29-41` | RPC/legacy cùng nhận `printFile`; không tin client | Dev |

### H — Server resolve + workshop signed download

| File | Việc | Owner |
|---|---|---|
| `src/backend/services/<mới>catalogPrintSource.ts` | Resolver `productId → asset in → verify object/quyền` (service-role/RPC) | Dev + DB owner |
| `src/lib/printFileReadiness.ts:52-60` | Nguồn verification thật (hiện chỉ type) | Dev |
| `src/backend/services/workshop/shared.ts:182-201` | Map ref; truyền verification từ server xuống phiếu việc | Dev |
| `src/frontend/components/workshop/PrintJobDetail.tsx:190-244` | Nhận verification; hiện **đang luôn fail-closed** vì không truyền | Dev |
| `src/frontend/components/admin/groups/Group5ProductionPanel.tsx:132` | Cùng vấn đề; nhận verification theo đơn | Dev |
| `src/backend/services/workshop/queue.ts:61-90`; `src/backend/supabase/orderStatus.ts:23-49` | Gọi resolver trước khi mở nấc in | Dev |
| `docs/security/print-files-storage-policy.draft.sql:52-66` | **Sửa policy**: khớp cả `productId`/`assetId` hoặc snapshot path; policy hiện chỉ khớp `path` | Security/DB owner |
| `supabase/migrations/<mới>.sql` | Policy bucket + RPC cấp signed URL theo `assigned_workshop_id`; TTL chốt 60/300s | DB owner |
| `src/backend/services/assetService.ts:22, 47-63` | Thống nhất TTL + log tải (nếu PO yêu cầu) | Dev |

### I — Bất biến & reprint

| File | Việc | Owner |
|---|---|---|
| `src/backend/supabase/database.ts:330-410` | Lưu `printFile` (A: snapshot path+checksum | B: assetId+version) khi tạo đơn | Dev |
| `src/backend/services/orderService.ts:455-500`; `scripts/sql/2026-11-09-digital-delivery.sql:101-115` | Không để "add-only" ghi đè ý nghĩa đơn cũ; tách luồng in khỏi `order_files` bán số | Dev + DB owner |
| `src/backend/supabase/database.ts:312-324`; `src/frontend/hooks/useCatalogData.ts:394` | Soft-delete/chặn xoá product còn đơn active hoặc còn asset in | Dev + DB owner |
| `src/frontend/views/MyOrdersView.tsx:79`; `src/frontend/components/tool3d/Tool3DEmptyState.tsx:73-101` | "In lại" phải dùng ref/version của đơn cũ, không chỉ `productId` | Dev |
| `src/frontend/views/Tool3DView.tsx:70-75, 392` | Reprint flow hiện chỉ chuyển `Order['items']` — thiếu ref file | Dev |
| `docs/database/schema-notes.md:104-120`; `docs/database/digital-delivery.md:446` | Cập nhật sau khi có schema thật | Docs owner |

---

## 9. Câu hỏi PO còn mở

1. **Kênh in** có được mở bán khi chưa có nguồn file verify được không? (Lựa chọn 1 vs 2 ở §7)
2. **Thu tiền lúc nào**: trước khi xác minh nguồn (VietQR hiện tại), sau review, hay COD in trước thu? (`CheckoutView.tsx:167-171`; `productionRules.ts:27-30`)
3. **File in chuẩn là định dạng nào**: 3MF (đã có plate/AMS) là bắt buộc, hay chấp nhận STL (kèm xác nhận mm), STEP/OBJ/IGES? ZIP có được coi là "bộ hồ sơ in" không?
4. **Một sản phẩm nhiều định dạng**: khách mua bản in nhận file nào? Ai chỉ định "file in chuẩn" (designer hay admin)?
5. **Biến thể**: màu/vật liệu/khắc chữ có cần file riêng không, hay một file + thông số? Khắc chữ do xưởng xử lý thế nào?
6. **Bất biến**: chọn snapshot lúc đặt (A) hay resolve theo version (B)? Sau khi có đơn, ai được thay/xoá file nguồn? Có cấm xoá product không?
7. **Bucket**: dùng bucket mới `print-files` (draft) hay tái sử dụng `cad-files`? Điều này quyết định policy và việc copy/snapshot.
8. **Quyền tải của xưởng**: chỉ xưởng được gán (theo `assigned_workshop_id`) hay mọi lab? TTL 60s hay 300s? Có watermark/log tải không?
9. **Ai upload file in cho sản phẩm nền tảng/admin tạo?** Hiện form admin không có ô file; designer wizard bắt buộc file nhưng gắn nghĩa "bán số".
10. **Catalog cũ**: sản phẩm đã publish không có nguồn in — backfill hay để "chờ hồ sơ"? Có chặn bán bản in tới khi backfill xong?
11. **Guest**: khách vãng lai được mua bản in khi nguồn đã verify không? Nếu cần hỗ trợ/reprint thì xác thực bằng gì (hiện chỉ có `secureAccessToken`)?
12. **Sự cố**: file hỏng/không in được sau khi đã thu tiền — huỷ/hoàn tiền/in lại thế nào, ai chịu chi phí?

---

## 10. Ghi chú bằng chứng & giới hạn

- **P0-1:** Không có nguồn file in **được chỉ định** cho catalog (sản phẩm admin tạo: 0 object; sản phẩm designer: object có thể có nhưng không phải "file in", không version/quyền xưởng).
- **P0-2:** Checkout không kiểm eligibility; khách có thể đặt/trả tiền cho đơn không thể in (`CheckoutView.tsx:114-209`).
- **P0-3:** Xưởng không có đường đọc file catalog; draft policy `print-files` chỉ khớp `path`, không khớp `productId` (`print-files-storage-policy.draft.sql:52-66`).
- **P1-1:** `products.cad_file_url` công khai với người đọc product published (`...harden_rls.sql:320-321`; `mappers.ts:180-183`) — nếu ai đó set URL, lộ file; hiện chỉ là cột legacy.
- **P1-2:** UI/queue không truyền verification ⇒ cổng luôn đóng, không phân biệt "thiếu file" vs "chưa có dịch vụ verify".
- **P1-3:** `orderService.updateOrderStatus` map `printing → 2` trong khi pipeline dùng `PRINTING_STAGE_INDEX = 3` (`orderService.ts:78-90`; `printFileReadiness.ts:40`) — hiện không có caller, nhưng là bẫy gate nếu nối lại.
- **P1-4:** TTL signed URL lệch 60s (code) vs 300s (docs).
- **P1-5:** `digital_assets` append-only, không version/active ⇒ resolver tương lai sẽ mơ hồ khi có nhiều file.
- **P1-6:** `production_readiness` là nhãn chọn tay, không kiểm file — dễ tạo cảm giác "sẵn sàng in" sai.
- Không có object/bucket/RLS thật nào được kiểm trong tài liệu này; trạng thái đúng là **INTEGRATED_CODE / BLOCKED_RUNTIME**, không phải VERIFIED_RUNTIME.
