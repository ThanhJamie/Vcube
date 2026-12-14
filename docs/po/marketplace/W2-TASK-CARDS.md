<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=vcube-po -->
# W2 — Task cards (3 card giao được ngay)

> **Snapshot 2026-11-12:** 14 migration / 27 function / 34 bảng (gồm backup `_bak_designer_profiles_20260924`). Số hiện hành 2026-12-14: 16 migration / 33 bảng / 2 view / 32 function / 97 policy bảng / 14 policy storage / 32 route — xem `AGENTS.md`. Số đo trong tài liệu này giữ nguyên giá trị lịch sử.

> Mẫu theo `W1-TASK-CARDS.md` §2. Mỗi card **một writer**, file ownership tuyệt đối (board §2/§3).
> Mốc chung: HEAD `bce9154` · 14 migration · gate 24/24 · unit **308** · PO acceptance **70/100 `NOT_YET`**.
> Không card nào được commit/push; Lead commit theo phase (board §4.5).
> Nhãn bằng chứng dùng đúng bộ: `INTEGRATED_CODE` / `LOCAL_VERIFIED` / `STAGING_VERIFIED` / `PROJECT_VERIFIED`.

---

## C1-01 — Server-priced checkout (B-2, P0, board §1.1)

| Trường | Nội dung |
|---|---|
| **Actor × object × action** | buyer (đăng nhập) hoặc guest (token) × `orders`/`order_items` (giá, `payment_status`, `fulfillment`) × **tạo đơn có tổng do server chốt** |
| **Precondition** | (i) Owner duyệt **shape** order (field nào client được gửi) — card này không mở bán tiền thật; (ii) `create_order_atomic` trong migration **#14** là đường ghi duy nhất khi flag bật; (iii) `VITE_ATOMIC_ORDER` **chưa set** ⇒ hiện chạy legacy (`orderGateway.ts:81,84,94-101`); (iv) **C-11 OPEN** ⇒ card chỉ làm phần *không* phụ thuộc cách tách giỏ mixed: bỏ tin giá client khỏi payload + parity legacy↔RPC; (v) **C-2/C-6 OPEN** ⇒ chưa snapshot license/không mở đơn in thật |
| **Input** | `src/frontend/views/CheckoutView.tsx` (đang tính `total_amount`/`price` phía client — PO R2 Phụ lục A) · `src/backend/services/orderService.ts` (legacy `saveOrder`, `total_amount = order.payment.total`) · `src/backend/services/orderGateway.ts` (flag + fallback âm thầm) · `src/frontend/stores/useCartStore.ts` · RPC `create_order_atomic` (đọc `p_order->>'total_amount'`, `p_items` — PO R2 §1.3) |
| **Output** | Checkout gửi **productId/version/license/qty** (+ địa chỉ **chỉ khi** giỏ có dòng `fulfillment='print'`); tổng hiển thị lấy từ server; lỗi khôi phục được (không mất giỏ, không tạo đơn đôi); parity test legacy↔RPC cho cùng payload; flag **vẫn default off** (bật ở W3, board §3) |
| **File owner** | **vcube-commerce**: `src/frontend/views/CheckoutView.tsx` · `src/backend/services/orderService.ts` · `src/backend/services/orderGateway.ts` · `src/frontend/stores/useCartStore.ts` · test trong `tests/unit/` (orderGateway/checkout) |
| **Không chạm** | `supabase/migrations/**` (security độc quyền) · công thức `orderMoney.ts` · `src/backend/supabase/orderStatus.ts` · `src/frontend/components/admin/**` · `designer/**` · `workshop/**` · policy/RLS/Storage · `src/lib/printFileReadiness.ts` |
| **Acceptance âm** | Payload có `unit_price`/`line_total`/`total_amount`/`payment_status:'paid'` tự khai ⇒ server **bỏ qua** và dùng giá niêm yết (hoặc `42501` khi flag bật); giá 0/thấp hơn niêm yết ⇒ đơn không được tạo với tổng đó; giỏ mixed **không** được mở bán (C-11) ⇒ chặn có thông báo, 0 đơn; đơn in thiếu địa chỉ ⇒ chặn trước khi gọi server; retry không tạo đơn thứ 2 |
| **Acceptance dương** | Guest mua 1 file số giá niêm yết ⇒ đơn `pending_payment`/stage 0, tổng = server, `fulfillment='digital'`; buyer mua bản in ⇒ bắt buộc địa chỉ, `fulfillment='print'`; lỗi mạng giữa chừng ⇒ bấm lại ra **1** đơn; 390/768/1440: 0 tràn ngang, 0 `pageerror`, đủ loading/empty/error |
| **Rollback** | Tắt flag ⇒ về legacy (đường cũ còn nguyên); revert 4 file; **không** xoá/ sửa đơn đã tạo; không có DDL nên không cần rollback DB |
| **Gate** | `npm run lint` · `build` · `test:unit` (**≥308**, không giảm) · `npm run check` (**24/24**, không hồi quy baseline); browser local 390/768/1440 |
| **Môi trường bằng chứng** | `INTEGRATED_CODE` = source + unit trên cây hiện tại. `LOCAL_VERIFIED` = chỉ khi bật flag trên DB trắng local (14 migration) và probe đơn server-priced. **Production: NOT RUN** (`B-9` chưa có môi trường). |

---

## C2-01 — Designer listing: ảnh thật / version / lý do chặn publish (B-5, P1, board §1.2)

| Trường | Nội dung |
|---|---|
| **Actor × object × action** | designer (bản **của mình**) × `products` + `digital_assets` + object `product-images/<uid>/…` × upload ảnh, gắn ảnh chính, gửi duyệt / publish |
| **Precondition** | Policy `product-images/<uid>/…` **đã áp** (B-5, PO R2 §1.3/§4b); publish do **admin** (`migration #13`, board/AGENTS: designer chỉ sửa bản chưa publish); upload **object thật NOT RUN**; **C-2 OPEN** (mẫu license) và **C-9 OPEN** (ai tạo/duyệt version) ⇒ card **không** tự đặt luật version/license |
| **Input** | `src/frontend/components/designer/DesignerUploadWizardTab.tsx` (đang `images: []` — PO R2 Phụ lục A) · `DesignerModelsManagerTab.tsx` · `src/backend/services/productImageService.ts` (`uploadProductImage`, bucket `product-images`, ≤10MB PNG/JPEG/WEBP) · `src/lib/productPublish.ts` (`digitalChannelRequiresAsset`, `countDigitalAssets`, `validateProductForPublish`) · `src/frontend/lib/productPublish.ts` (shim) |
| **Output** | Luồng ảnh thật: upload → preview → đặt ảnh chính → xoá; lý do chặn publish hiện **rõ từng điều kiện** (thiếu ảnh / thiếu `digital_assets` / thiếu giá / license chưa đủ) và fail-closed; nhãn version **không** hứa gì ngoài hiện trạng; không lộ đường dẫn file gốc (`cad/…`, `digital/…`) ra payload public |
| **File owner** | **vcube-designer**: `src/frontend/components/designer/**` · `src/frontend/lib/productPublish.ts` · `src/backend/services/productImageService.ts` · test tương ứng trong `tests/unit/` |
| **Không chạm** | `src/frontend/components/admin/AdminProductsPanel.tsx` + `AdminProductEditorForm.tsx` (admin-ux/designer W1 đã đóng) · policy/RLS/Storage · `orders`/`orderMoney`/checkout · `supabase/migrations/**` · `src/lib/printFileReadiness.ts` |
| **Acceptance âm** | 0 ảnh hoặc 0 `digital_assets` ⇒ publish **không** xảy ra, thông báo đúng điều kiện thiếu (không phải message chung); designer B sửa/xoá sản phẩm của A ⇒ DENY (0 hàng); file >10MB hoặc sai định dạng ⇒ từ chối trước khi upload; ảnh đang upload lỗi ⇒ **không** để lại asset mồ côi không dọn được; payload public không chứa `storage_path` gốc |
| **Acceptance dương** | Upload ảnh thật → đặt ảnh chính → admin publish ⇒ PDP hiển thị ảnh đó; sản phẩm thiếu điều kiện vẫn **lưu nháp** được; designer thấy lý do chặn ngay trong wizard; 390/768/1440: 0 tràn, 0 `pageerror` |
| **Rollback** | Revert `components/designer/**` + `productImageService.ts` + `productPublish.ts`; object đã upload xoá theo prefix `product-images/<uid>/` của fixture (không xoá object của người khác); không đổi policy nên không cần rollback DB |
| **Gate** | `lint` · `build` · `test:unit` (**≥308**) · `npm run check` (**24/24**); browser 390/768/1440 |
| **Môi trường bằng chứng** | `INTEGRATED_CODE` = source + 11 test B-5 hiện có + test mới. `LOCAL_VERIFIED` = upload/download **object thật** trên local/staging ⇒ đây là thứ đóng `S4`/`B-5 NOT RUN`. **Production: NOT RUN**. Mock browser **không** được gọi là runtime. |

---

## C3-02 — `print-files` (private) + `order_print_files` + verifier (B-3, P0, board §1.1)

| Trường | Nội dung |
|---|---|
| **Actor × object × action** | security (draft, **không apply**) + admin/verifier (ghi) + lab được gán (đọc) × bucket `print-files` + bảng `order_print_files` × cấp/đọc tệp in theo `orderId + itemId + version + checksum` |
| **Precondition** | (i) Bucket `print-files` **không tồn tại** (PO R2 §1.3/Phụ lục A) ⇒ mọi đơn in đứng nấc 2; (ii) draft có sẵn `docs/security/print-files-storage-policy.draft.sql` — **chưa áp**; (iii) **owner duyệt trước khi apply** (board §5.1); (iv) **C-6 OPEN** ⇒ nếu owner chốt “MVP không bán in” thì card **dừng** và chuyển thành việc khoá kênh in; (v) **C-9/C-8 OPEN** ⇒ chưa chốt ai duyệt version, ai QC |
| **Input** | `docs/security/print-files-storage-policy.draft.sql` (bảng thứ 33, `checksum`/`object_version`/`verified_at`/`verified_by`, trigger bất biến, revoke anon/authenticated) · `src/lib/printFileReadiness.ts` (`evaluatePrintFileGate`, `canStartPrinting`, `printFileGateFields`) · 10 call-site đã khoá bởi `tests/unit/printFileCallSites.test.ts` (A-8) · policy `order_files`/`cad-files` hiện có · `trg_orders_stage_gate` (#14) |
| **Output** | Một draft **#15** duy nhất (hoặc chuỗi có thứ tự) trong `docs/security/w2-15-permissions.draft.sql`: bucket private `print-files` + policy chỉ lab **được gán** đọc + `order_print_files` server-ghi (không tin JSONB client) + đường verifier ghi `checksum`/`object_version`/`verified_at` + gate fail-closed khi thiếu verify; **mỗi block có rollback riêng**; kèm bộ test âm/dương cho local |
| **File owner** | **vcube-security** (DB/Storage **độc quyền**, draft-only): `docs/security/w2-15-permissions.draft.sql` (§4) + ghi chú rollback. **Không** sửa `docs/security/print-files-storage-policy.draft.sql` của W1 nếu chưa ghi lý do |
| **Không chạm** | `supabase/migrations/**` (**không** tạo #15 thật khi chưa duyệt) · source UI (`components/**`, `views/**`) · resolver catalog `productId → tệp nguồn` (**C3-03**, việc khác) · `orderMoney` · checkout · `VITE_*` |
| **Acceptance âm** | Lab **khác** job ⇒ đọc object `print-files` = **0 hàng/403**; object **chưa** verify ⇒ `evaluatePrintFileGate` fail-closed ⇒ không vào nấc 3 (`42501` qua trigger, không có đường vòng ở UI); sửa `checksum`/`storage_path` sau verify ⇒ `42501` (trigger bất biến); `anon` đọc bảng/bucket ⇒ **0**; order item **không** thuộc đơn ⇒ không chèn được dòng |
| **Acceptance dương** | Admin/verifier ghi `order_print_files` với `checksum` + `object_version` ⇒ gate mở cho **đúng** item; lab được gán ký URL đọc được đúng tệp của job mình; đơn 1 dòng in + 1 dòng số ⇒ chỉ dòng in có `order_print_files`; apply sạch trên DB trắng local (**15** migration) |
| **Rollback** | Drop policy → drop trigger → drop bảng `order_print_files` → drop bucket `print-files` (**đúng thứ tự**); khôi phục policy `order_files`/`cad-files` cũ; **không** xoá object/file của đơn đã bán; ghi rõ object nào do fixture tạo |
| **Gate** | `a8-sql-syntax-check` **PASS** cho draft · `npm run check` 24/24 · `test:unit` ≥308 (A-8 call-site vẫn xanh) · apply thử trên **DB trắng local** (`supabase db reset`); **không** apply production khi chưa có chữ duyệt của owner |
| **Môi trường bằng chứng** | `INTEGRATED_CODE` = draft + syntax + unit. `LOCAL_VERIFIED` = apply #15 trên DB trắng local + probe lab A/B, verify/unverify, stage 3. `STAGING_VERIFIED`/`PROJECT_VERIFIED` = **0**, cần **B-9** (owner cấp môi trường). Production: **NOT RUN**. |

---

## Thứ tự & phụ thuộc 3 card

```
C1-01 (commerce, source)  ──┐
C2-01 (designer, source)  ──┼─→ W2-B gate xanh → W2-C (workshop/QA)
C3-02 (security, draft)   ──┘        │
                                     └─→ owner duyệt #15 → W2-D (SQL) → W3 bật VITE_ATOMIC_ORDER
```

- 3 card **độc lập file** (commerce / designer / security) ⇒ chạy song song được, không 2 writer cùng file.
- C1-01 **không** phụ thuộc C3-02; C3-02 **không** đóng được `D7` (cần C3-03 resolver).
- Điều kiện dừng chung: nếu owner chốt **C-6 = không bán in**, C3-02 chuyển thành card “khoá kênh in ở PDP/cart/checkout” (chưa viết trong lượt này).
