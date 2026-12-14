<!-- doc-meta: status=active; verified_scope=source+local-db; release_status=NOT_YET; verified=2026-12-14; owner=lead -->
# VCUBE — MASTER CONTEXT (một file để plan change)

> **Mục đích:** một bản đồ duy nhất về sản phẩm, **toàn bộ UI/route và flow đang có**, dữ liệu/quyền,
> trạng thái triển khai, blocker và kế hoạch. Dùng file này để lập change plan; các tài liệu chi tiết
> vẫn nằm trong `docs/po/marketplace/` và `docs/security/`.
>
> **Mốc:** đo 2026-12-14 tại HEAD `4d86a17` (snapshot mock marketplace + admin UX); số DB canonical: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 function · 14 trigger. QC gần nhất: 2026-12-07 (5 P0).
> **Mức bằng chứng:** `FACT` = source/DDL/policy deployed · `LOCAL-RUNTIME` = chạy trên Supabase local
> disposable · `MOCK` = browser mock · `NOT RUN` = chưa chạy production/staging.

---

## 0. Nguồn chi tiết

| Chủ đề | File |
|---|---|
| Blueprint 4 vai trò (snapshot 2026-11-12) | `docs/po/marketplace/VCUBE-MARKETPLACE-BLUEPRINT.md` |
| PO acceptance / scorecard (snapshot) | `docs/po/marketplace/PO-ACCEPTANCE-W1-R2.md` |
| Bằng chứng áp DB + probe (snapshot 2026-11-12) | `docs/po/marketplace/W1-EXECUTION-REPORT-20261112.md` |
| Kế hoạch W0/W1 + task cards (snapshot; W0 2026-12-07 là hiện hành) | `docs/po/marketplace/W0-EVIDENCE-MAP.md`, `W1-TASK-CARDS.md` |
| QA matrix / evidence (snapshot) | `docs/po/V1-QA-MATRIX.md`, `docs/po/marketplace/W1-QA-EVIDENCE.md` |
| Policy deployed (snapshot 2026-11-11) | `docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md` |
| Route tự sinh (hiện hành) | `docs/pages/_routes.generated.md` |
| Admin portal chi tiết (hiện hành) | `docs/pages/admin-portal.md` |
| **W2 — việc chưa làm + chia task agent (snapshot; thay bởi W0 plan)** | `docs/po/marketplace/W2-TASK-BOARD.md` |
| **W3 — feature-first (snapshot)** | `docs/po/marketplace/W3-FEATURE-FIRST-PLAN.md` |
| **UI brief cho hallmark (hiện hành)** | `docs/design/HALLMARK-UI-BRIEF.md` |
| **UI audit Playwright 390/768/1440 (snapshot 2026-11-12)** | `docs/design/UI-AUDIT-2026-11-12.md` |
| **QC/QA 2026-12-07 (72 defect, 5 P0)** | `docs/review/2026-12-07-qc-qa/00-QC-REPORT.md` + `00-ESCALATION.md` |
| **Kế hoạch thi công hiện hành (W0)** | `docs/superpowers/plans/2026-12-07-w0-money-stock-integrity.md` |
| **Kiến trúc hiện tại (7 sơ đồ Mermaid)** | `docs/architecture/current-architecture.md` |

## 0.1 TL;DR

- VCUBE là marketplace 4 vai trò: **Buyer** (mua in / mua file số) · **Designer** (đăng bán) ·
  **Workshop/Lab** (nhận job in) · **Admin/VCUBE** (điều phối, duyệt, đối soát, hỗ trợ).
- **32 route** (gồm redirect), **3 console** (`/admin`, `/designer`, `/lab`) + storefront buyer.
- Admin đã chuyển từ 17 mục/7 nhóm → **16 route + 1 mục “sắp có” / 6 nhóm**; dashboard **4 hàng đợi**.
- DB hiện: **33 bảng, 2 view, 32 function, 2 bucket** (`cad-files` private, `product-images` public);
  **`print-files` chưa tồn tại**; **14 policy storage** sau #16.
- Đã áp containment P0-6/P0-2/P0-1/P0-3 + warranty + B-5 policy + B-6 refund trên project hiện tại.
- `VERIFIED_RUNTIME`: **local disposable** cho containment/refund; **production vẫn NOT RUN**.
- **QC/QA 2026-12-07:** 72 defect — **5 P0** (C-01 giá in/total_amount client khai, C-02 retry tạo đơn 2,
  C-03 confirm 2 pha không atomic, W-01 tồn kho trừ 2 lần, S-01 storefront live rỗng), 20 P1.
  Lint/build PASS; **670 test**; live DB 0 `payment_transactions`/0 `order_refunds`/0 `order_files`.
- **Kế hoạch hiện hành:** W0 (`docs/superpowers/plans/2026-12-07-w0-money-stock-integrity.md`),
  roadmap W0→W1→W2→W3→D; chưa nối DB thật.
- PO acceptance: **70/100, `NOT_YET`**; nhóm (a) agent đã trống; còn (b) DB/migration/staging và
  (c) quyết định nghiệp vụ (Q2 dữ liệu storefront, Q4 công thức VAT).
- **verified_scope = source + local disposable DB** (containment/refund); **release_status = NOT_YET**;
  project đang dùng chưa chạy end-to-end/signed URL/upload object.

---

## 0.2 Đối chiếu review DOC-01…DOC-11

| ID | Cách xử lý trong file này |
|---|---|
| DOC-01 | Header đổi `verified_scope=source+local-db`, `release_status=NOT_YET`; mọi “APPLIED” kèm môi trường |
| DOC-02 | §0 ghi HEAD/status và snapshot; không dùng số dirty như trạng thái cố định |
| DOC-03 | §1.2 ghi rõ **PROPOSED** cho royalty-in/license/COD/guest; không coi là đã ký |
| DOC-04 | §2.3/§5 tách Admin editor A0 khỏi B-5 designer upload; B-5 cần upload object thật |
| DOC-05 | §2.7 API contract parity + C0 checkout legacy; chưa cho rằng containment = checkout đã chạy |
| DOC-06 | §1.4 ba mức giá/quote; chỉ quote tổng được buyer accept mới đi thanh toán bản in |
| DOC-07 | §2.5 queue dùng nhãn “chưa xác minh”; “trễ” chỉ khi có due date/SLA, thiếu nguồn = — |
| DOC-08 | §3 ghi số đo hiện tại + cảnh báo inventory phải sinh lại từ schema deployed |
| DOC-09 | §2.2/§4: refund chỉ chặn **cấp URL mới**; URL đã ký sống tới TTL, file đã tải không thu hồi |
| DOC-10 | §2.1: generator báo 32 route; bảng gồm alias `/creator` + `/creator/*` |
| DOC-11 | §6.1: finance queue không hiển thị available/paid khi chưa có ledger; dùng —/disabled |

## 0.3 C0 — baseline evidence (source + local DB)

> **Snapshot tại HEAD `bce9154` (2026-11-12)** — bằng chứng lịch sử; số hiện tại ở §3.1.

| Hạng mục | Giá trị đo |
|---|---|
| HEAD / dirty | `bce9154` / ~87 entry (15+ modified, còn lại untracked) — số động |
| Migration | **16**; #14 gộp drift + containment + B-5/B-6, #15 admin containment, #16 W21 containment |
| DB project | 33 bảng canonical (+1 bảng backup tay), 2 view, **32 function**, 2 bucket (`cad-files` private, `product-images` public); **không có `print-files`**; **14 policy storage** |
| DB trắng local | `supabase db reset` 14/14 PASS; probe containment/refund PASS |
| Checkout hiện tại | mặc định RPC `create_order_atomic` từ W0 Task 2 (`VITE_ATOMIC_ORDER=false` ⇒ legacy `saveOrder`); shape `pending_payment/stage 0/awaiting|cod` khớp policy guest-insert mới (probe guest ALLOW, paid DENY) |
| Unit / check | **690 test** / 25 gate (đo 2026-12-14) |
| Production | **NOT RUN** (JWT 4 vai trò, object Storage, signed URL, E2E) |

## 1. Mô hình sản phẩm & quy tắc giao dịch

### 1.1 Bốn vai trò

| Vai trò | Giá trị nhận được | Console |
|---|---|---|
| Buyer | Sản phẩm in đúng cam kết hoặc quyền tải file theo license | Storefront + `/account`, `/orders`, `/assets` |
| Designer | Bán tác phẩm, giữ quyền, nhận thu nhập | `/designer` |
| Workshop/Lab | Nhận job đúng năng lực, được trả | `/lab` |
| Admin/VCUBE | Điều phối an toàn, duyệt, đối soát, xử lý ngoại lệ | `/admin` |

Một user có thể giữ nhiều vai trò; quyền phải theo **actor × resource × action**, không chỉ enum
`user_profiles.role` (hiện vẫn một role chính).

### 1.2 Hai kênh bán

| Kênh | Khách mua | File nguồn | Thực hiện |
|---|---|---|---|
| **Đặt in** | Sản phẩm vật lý (vật liệu/màu/kích thước), thời gian giao | Designer/VCUBE giữ; xưởng chỉ nhận bản cho job | Designer → VCUBE → xưởng → khách |
| **Mua file số** | Quyền tải/dùng một version theo license | Khách có quyền sau paid | Designer → VCUBE → khách |
| **Cả hai** | Hai quyền lợi ghi tách trên order item/giá | Quyền tải chỉ phát sinh nếu chọn & thanh toán kênh số | Cả hai nhánh |

**PO defaults đang đề xuất (chưa ký):** royalty in 10% `line_total` trích phí nền tảng · license
Personal mặc định, Commercial add-on · refund file số chỉ khi chưa tải thành công trong 24h · COD tắt
MVP · payout thủ công có ledger/audit · MVP bán in chỉ khi có file nguồn + verifier · guest mua file số
phải đăng nhập trước thanh toán · xưởng bàn giao VCUBE, VCUBE QC + ship · designer tạo version, admin duyệt.

### 1.4 Ba mức giá/quote (không được gộp)

| Loại | Ai tạo | Ý nghĩa | Được tạo paid order? |
|---|---|---|---|
| Dự toán `/quote`/Personalize | Hệ thống theo công thức | Ước tính chi phí/vật liệu | **Không** khi xưởng chưa báo job |
| Quote thiết kế CAD | Designer trả lời request | Dịch vụ thiết kế riêng, contract riêng | Chỉ khi có buyer accept + flow duyệt |
| Quote gia công job | Xưởng báo, VCUBE cộng phí/ship | Giá chốt cho đơn in, version/expiry | **Có**, khi buyer accept đúng bản + payment xác nhận |

### 1.5 Quy tắc bất biến

- Giá/version/license **snapshot** vào order item; không đọc lại giá hiện tại của listing.
- Tệp để xưởng in phải trỏ **version đã chốt**; designer cập nhật listing không đổi đơn cũ.
- Không coi người mua bản in là đã mua bản quyền file.
- Cổng bắt đầu in **fail-closed**: chỉ mở khi server xác minh tệp cho mọi dòng cần in + thanh toán theo policy.
- Trừ kho bằng ledger/idempotency (chưa hoàn thiện).

---

## 2. Toàn bộ UI hiện có

### 2.1 Route table (32 route — nguồn: `docs/pages/_routes.generated.md`)

| Path | Component | Guard | Vai trò/mục đích |
|---|---|---|---|
| `/` | HomeView | — | Trang chủ, CTA tải file/lấy báo giá/tìm mẫu |
| `/explore` | ExploreRoute → ExploreView | — | Catalog + filter `category/search/tag` (URL sync) |
| `/products/:productId` | ProductDetailRoute | — | PDP: mô tả/specs/license/CTA in hoặc mua file |
| `/personalize` | PersonalizeRoute | — | Cấu hình in (không chọn sản phẩm) |
| `/personalize/:productId` | PersonalizeRoute | — | Cấu hình in cho sản phẩm |
| `/quote` | Tool3DView | — | Upload CAD, viewer, cấu hình, báo giá tức thì |
| `/tool-3d` | Navigate | — | Redirect → `/quote` |
| `/cart` | CartView | — | Giỏ, phân biệt in/file số, promo (chưa backend) |
| `/checkout` | CheckoutView | — | Địa chỉ, phương thức, tạo order (legacy) |
| `/order-success` | OrderSuccessRoute | — | Xác nhận đơn + hướng dẫn thanh toán/token |
| `/order-success/:orderId` | OrderSuccessRoute | — | Như trên, theo id |
| `/tracking` | OrderTrackingRoute | — | Tra cứu guest bằng mã đơn + token |
| `/tracking/:orderId` | OrderTrackingRoute | — | Như trên |
| `/orders` | MyOrdersView | Protected | Đơn của tôi, 7 tab trạng thái |
| `/my-orders` | Navigate | — | Redirect → `/orders` |
| `/assets` | AssetLibraryView | Protected | Kho tệp số đã mua, signed URL |
| `/library` | Navigate | — | Redirect → `/assets` |
| `/account` | AccountView | Protected | Hồ sơ, liên kết đơn khách, địa chỉ |
| `/profile` | Navigate | — | Redirect → `/account` |
| `/designer` | DesignerDashboardShell → DesignerDashboardView | Role designer/admin | Console designer |
| `/designer/:tab` | DesignerDashboardShell → DesignerDashboardView | Role designer/admin | 5 tab |
| `/creator`, `/creator/*` | Navigate | — | Redirect → `/designer` |
| `/admin` | AdminDashboardView | Role admin | Console admin |
| `/admin/:section` | AdminDashboardView | Role admin | 16 route + 1 disabled |
| `/lab` | LabRoute | Role lab/workshop/admin | Console xưởng |
| `/lab/:tab` | LabRoute | Role lab/workshop/admin | 7 tab |
| `/auth/login` | LoginView | — | Đăng nhập |
| `/login` | AuthAliasRedirect | — | Alias giữ query |
| `/auth/register` | RegisterView | — | Đăng ký (customer/designer) |
| `/register` | AuthAliasRedirect | — | Alias |
| `*` | NotFoundView | — | 404 |

### 2.2 Buyer flow (storefront)

```
Home/Explore → PDP → (Personalize | Quote upload) → Cart → Checkout
  → OrderSuccess (token) → Tracking (guest token) | Orders (logged-in)
  → Assets (file số) → Account (claim guest order)
```

- **Explore**: filter category/search/tag đồng bộ URL; tag chips; mobile filter sheet; empty/error/loading.
- **PDP**: gallery ảnh, specs, license, chọn in/mua file, quick 3D preview.
- **Personalize**: vật liệu/màu/kích thước/số lượng/infill/layer; giá theo cấu hình.
- **Quote (`/quote`)**: upload STL/STEP/3MF/OBJ/zip, viewer, breakdown giá; lưu quote chỉ INSERT (không có màn đọc/RFQ).
- **Cart**: physical/digital tách dòng; ship chỉ phần in; promo code hiện chỉ thông báo chưa có backend.
- **Checkout**: form địa chỉ (hiện bắt buộc cả đơn digital), payment VietQR/COD, snapshot tiền; ghi đơn qua RPC `create_order_atomic` (W0 Task 2, 2026-12-14).
- **OrderSuccess**: tổng tiền, nội dung CK snapshot, token; guest copy đã sửa sang “Liên kết đơn khách + mã đơn/mã truy cập”.
- **Tracking**: bắt buộc mã đơn + token; không realtime guest.
- **Orders**: tab trạng thái, search; lỗi khác rỗng.
- **Assets**: RPC `get_my_order_files` + signed URL; refund/revoke → file biến mất.
- **Account**: claim guest order; hồ sơ/địa chỉ.

### 2.3 Designer console (`/designer` — 5 tab)

| Tab | File | Chức năng hiện có |
|---|---|---|
| `overview` | `DesignerOverviewTab` | Metric/doanh thu (nguồn hạn chế) |
| `models` | `DesignerModelsManagerTab` | Danh sách model; sửa mô tả/giá/license/ảnh; xoá; trạng thái |
| `wizard` | `DesignerUploadWizardTab` | Upload file CAD, metadata, giá in/file, license, **ảnh listing (B-5)**, gửi duyệt |
| `requests` | `DesignerRequestsTab` | Chợ yêu cầu CAD, claim, chat, báo giá; drawer brief `<xl` |
| `payouts` | `DesignerPayoutsTab` | Bank info; số dư/payout chưa có nguồn |

Flow: đăng ký → tạo listing (draft/under review) → admin duyệt/publish → có đơn → royalty/payout.
RLS: designer chỉ sửa sản phẩm chưa publish; admin publish.

### 2.4 Workshop console (`/lab` — 7 tab)

| Tab | File | Chức năng |
|---|---|---|
| `queue` | `WorkshopSettingsView` + `QueueTab`/`QueueMobileCards` | Hàng đợi, 8 nấc, nhận việc, gate tệp in, lọc “Thiếu hồ sơ”, mobile card |
| `machines` | machines settings | Máy in xưởng, trạng thái |
| `materials` | materials settings | Vật liệu/tồn kho xưởng |
| `accessories` | accessories settings | Phụ kiện xưởng |
| `warranty` | `WarrantyTab` | Claim bảo hành (scope theo đơn assigned) |
| `audit_trail` | `AuditTrailTab` | Sổ kho vật liệu |
| `preferences` | preferences settings | Cấu hình xưởng, rate điện/nhân công |

Flow: onboarding → admin duyệt/gán partner → nhận job → tải file (chưa có) → in/QC → giao → đối soát.
Hiện **chưa có accept/decline, SLA, QC bền, settlement**.

### 2.5 Admin console (`/admin` — 6 nhóm / 16 route + 1 disabled)

| Nhóm | Route | Panel | Chức năng |
|---|---|---|---|
| Tổng quan | `overview` | `Group0OverviewPanel` | **4 queue việc** + KPI; không còn “doanh thu” chưa định nghĩa |
| Đơn & khách | `orders` | `Group5ProductionPanel` | Kanban 8 nấc + dispatcher, chi tiết đơn, thanh toán, **refund (B-6)** |
| | `users` | `Group3CustomersPanel` | Khách hàng/KYC |
| Designer & sản phẩm | `designers` | `Group2DesignersPanel` | Hồ sơ designer, duyệt, sản phẩm |
| | `products` | `AdminProductsPanel` + editor | Catalog, publish, mô tả/specs/ảnh |
| Xưởng & sản xuất | `partners` | `Group1WorkshopsPanel` | Xưởng đối tác/MES |
| | `machines` | fleet | Máy in nền tảng |
| | `inventory` | `WarehouseInventoryPanel` | Kho xưởng/vị trí kệ |
| | `materials` | materials admin | Kho catalog nhựa/resin |
| | `hardware` | accessories admin | Kho catalog phụ kiện |
| Tiền & đối soát | `pricing` | `PricingConfigPanel` | Công thức giá Inkiri |
| | `quote-calc` | `WorkshopEstimatorBOM` | Báo giá dự toán BOM |
| | *(disabled)* | — | “Đối soát (sắp có)” — không route |
| Nội dung & quản trị | `storefront` | `AdminStorefrontPanel` | Trang chủ/CMS preview |
| | `seo` | `AdminSeoPanel` | SEO/meta |
| | `settings` | `AdminSettingsPanel` | Cài đặt hệ thống |
| | `audit-log` | `AdminAuditLogPanel` | `setting_audit` |

- Canonical `orders`; `/admin/queue` alias mở Kanban, active nav `orders`.
- Dashboard 4 queue: chờ thanh toán (loại COD), chưa xác minh tệp in, chưa gán xưởng, quá hạn giao.
- Admin order detail có khối “Điều kiện sản xuất” (thanh toán/tệp in/phân xưởng + việc tiếp theo).
- Refund/revoke: RPC `refund_order`, UI đang được nối (B-6).

### 2.6 API contract parity (CTA → write → grant/RLS)

| CTA/flow | Service hiện tại | Ghi DB/Storage | Cổng quyền | Trạng thái |
|---|---|---|---|---|
| Tạo đơn checkout | `OrderService.createOrder` → `dbService.saveOrder` (legacy) | INSERT `orders` | `vcube_orders_guest_insert` (đã siết P0-2) | Guest hợp lệ PASS local; paid/stage giả DENY |
| Xác nhận tiền | `OrderService.confirmManualPayment` (client 4 bước) | `payment_transactions`, `orders`, `order_items`, `order_files` | admin; `confirm_payment_atomic` có sẵn | Chưa dùng RPC atomic trên UI |
| Hoàn tiền | `OrderService.refundOrder` (B-6) | RPC `refund_order` + `order_refunds` + revoke file | admin/service | Local PASS; UI mock PASS |
| Tải file số | `AssetLibraryView` → `get_my_order_files` + `createSignedUrl` | đọc `order_files`/Storage | buyer owner, file chưa revoked | Local RPC PASS; signed URL thật NOT RUN |
| Upload ảnh listing | `productImageService` (B-5) | Storage `product-images/<uid>/…` | policy designer own prefix | Mock PASS; object thật NOT RUN |
| Chuyển nấc lab | `workshopService.updateMyOrderProgress` | UPDATE `orders` | trigger stage gate + RLS assigned | Local DENY/ALLOW PASS |
| Publish sản phẩm | `dbService.saveProduct` | `products` | admin policy; guard client + A-3 asset | Chưa có DB trigger publish |

### 2.7 Auth / trạng thái / design system

- Login/Register: redirectTo an toàn; **không fallback demo account**; role đọc từ `user_profiles`.
- 4 trạng thái chuẩn mỗi màn: loading / empty / error / có dữ liệu; 390/768/1440.
- Light-only v3 “Soft Studio”; font Be Vietnam Pro + JetBrains Mono; icon qua `<Icon>` (iconMap), không emoji icon; tiếng Việt duy nhất.

---

## 3. Dữ liệu & quyền

### 3.1 DB hiện tại (project đang dùng)

| Hạng mục | Số | Ghi chú |
|---|---:|---|
| Bảng | **33** | baseline 31 + `designer_payout_info` + `order_refunds` (B-6); không tính bảng backup tay `_bak_designer_profiles_20260924` |
| View | **2** | `pricing_config`, `open_design_requests` |
| Function | **32** | 30 trước + `fn_asset_sold` + `fn_orders_insert_guard` (#16) |
| Migration | **16** | #14 reconciliation + #15 admin containment + #16 W2.1 containment |
| Bucket | **2** | `cad-files` private; `product-images` public; **`print-files` chưa có** |
| Policy bảng | **97** | RLS bật toàn bộ; xem `docs/security/rls-policies.md` |

Nhóm bảng chính:
- **Catalog**: `products`, `digital_assets`, `materials`, `accessories`, `printer_fleet`, reviews.
- **Order**: `orders`, `order_items`, `payment_transactions`, `order_files`, `order_refunds`, `quotes`.
- **Designer**: `designer_profiles`, `designer_payout_info`.
- **Workshop**: `workshop_profiles`, `workshop_machines`, `workshop_materials`, `material_inventory_logs`, `workshop_accessories`, `warranty_claims`, `workshop_partners`.
- **Content/settings**: `site_content`, `app_settings`, `pricing_configs`, `pricing_global_settings`, `setting_audit`.
- **User**: `user_profiles`, `customer_profiles`.
- **Custom design**: `custom_design_requests` (+ view mở cho designer).

### 3.2 Access matrix (tóm tắt)

| Tài nguyên | Buyer | Designer | Lab assigned | Lab khác | Admin | Anon |
|---|---|---|---|---|---|---|
| Listing public | R | R/W own | R | R | R/W | R published |
| Source file gốc | — | R/W own | — | — | △ | — |
| File số đã mua | R/D theo license, trừ revoked | R own | — | — | R | — |
| File in job | — | R contract | R job | — | △ | — |
| Order | R own | **0 policy** | R assigned | — | R | — |
| PII khách | own | — | full (cần thu hẹp) | — | △ | — |
| Tiền/refund | own (badge) | 0 policy | — | — | R/W | — |
| Audit/case | own case | own case | job case | — | R/W | — |

Đã đóng: lab không đọc `order_files`/warranty ngoài đơn; lab không PATCH nấc in; anon không tự khai paid.
Còn hở: PII column-grant lab, `digital_owner_rw` (designer overwrite file đã bán), `buyer_read` heuristic.

---

## 4. Money & settlement (hiện tại)

- `order_items`: `line_total`, `workshop_payout_amount`, `designer_payout_amount`, `platform_fee_amount`,
  snapshot %; `orders.money` tổng hợp.
- Dòng in: `platform_fee = line_total × workshopCommission`; `workshop_payout = line_total − fee`;
  **designer payout = 0** (PO default đề xuất 10% từ phí nền tảng — chưa chốt).
- Dòng số: designer royalty theo `designer_id` (`designer_profiles.royalty_percent`) → default → tên (legacy).
- Thanh toán: `payment_transactions`, `confirm_payment_atomic` (admin/service); UI confirm thủ công.
- Refund: `refund_order` (admin/service) → `payment_status='refunded'`, `order_refunds`, revoke file.
- **Chưa có**: ledger append-only, available/pending/paid, payout request/provider, settlement kỳ, credit note, invoice VAT.

---

## 5. Trạng thái triển khai (một bảng)

| Hạng mục | Trạng thái | Bằng chứng |
|---|---|---|
| Auth rotation 7/7 | DONE (owner handoff chưa) | `docs/security/auth-rotation-2026-11-11.md` |
| Admin A0 IA + 4 queue | **INTEGRATED_CODE** | browser A0 23/23 |
| Explore deep-link fix | **INTEGRATED_CODE** | URL/scroll ổn định local + sandbox |
| RV-04 queue CTA filter | **INTEGRATED_CODE** | browser 31/31 |
| P0-9 attribution | **INTEGRATED_CODE** | 5 test; orders.items/designer_id |
| A-2/A-3/A-4/A-7/A-8/A-9 | **INTEGRATED_CODE** | 295 unit; browser 63/63 |
| Admin order detail 3 điều kiện | **INTEGRATED_CODE** | browser 21/21 |
| P0-6/P0-2/P0-1/P0-3 DB | **APPLIED + LOCAL-RUNTIME** | probe rollback; production NOT RUN |
| Warranty scope | **APPLIED + LOCAL-RUNTIME** | 1/1/0/DENY |
| B-5 designer ảnh | **APPLIED policy + INTEGRATED_CODE UI** | browser mock 390/768/1440; **upload object thật NOT RUN** |
| B-6 refund/revoke | **APPLIED DB + INTEGRATED_CODE UI** | local probe refunded/isPaid=false/revoked=1/buyer 0; browser 390/768/1440; production NOT RUN |
| Migration #14/#15 / DB trắng | **LOCAL-RUNTIME PASS** (#14) | #15 đã apply project + probe; DB trắng chưa reset lại |
| Print-files/verifier | **CHƯA CÓ** | `print-files` bucket absent |
| Production runtime | **NOT RUN** | chưa JWT/object/đơn thật |

Gate gần nhất: `npm run check` **24/24**, unit **306**, max-lines PASS.

---

## 5.1 Release gate theo kênh

| Kênh | Điều kiện GO | Trạng thái |
|---|---|---|
| **Digital** | C1-01 server-priced + C1-02 quyền/refund + C2-01 listing asset/version + C2-02 guest/claim; license/guest/refund được PO chốt | **NOT GO** (B-2, B-3, B-8, production runtime) |
| **Print** | C1-01/02 + C3-01 quote xưởng + C3-02 print-files/verifier + C3-03 onboarding/QC/ship | **NOT GO** (print-files/verifier/quote) |
| **Demo/fixture** | Chỉ hiển thị nhãn demo, không nhận tiền | Có thể |

## 6. Known gaps / blocker

### P0 còn mở
- **B-2** server-priced checkout: giá/items/license vẫn client-declared; `pricing_source` chưa có cột.
- **B-3/B-11** print-files + verifier + catalog print source: chưa có bucket, resolver, signed URL; cổng in fail-closed.
- **B-6 production** refund chưa chạy trên production; B-7 designer overwrite file đã bán.
- **B-8** PII: lab đọc full `orders`/`secure_access_token` qua table grant.
- **P0-7** designer publish ảnh: B-5 UI đã có; cần test Storage object thật.
- **P0-13** guest mua file số: chưa có entitlement/claim rõ (PO default: login trước).
- **P0-12** onboarding xưởng: chưa signup/duyệt/gán partner bằng UI.

### P1
- Accept/decline + SLA + reassign; QC/reprint bền; ledger kho idempotent; settlement/payout; audit chung;
  carrier/tracking; invoice VAT; CMS lost-update; role nội bộ.

### 6.1 Finance caveat

“Tiền & đối soát” hiện là pricing/quote calculator; mục “Đối soát” disabled. Không hiển thị
available/paid/doanh thu như số đã đối soát khi chưa có ledger; dùng `—`/disabled kèm lý do.
Refund UI chỉ chặn **cấp URL mới**; signed URL đã cấp sống tới TTL; file đã tải không thu hồi vật lý.

### PO decisions (c)
C-1 royalty in · C-2 license · C-3 nghĩa 24h · C-4 COD · C-5 provider/payout · C-6 MVP bán in ·
C-7 guest digital · C-8 ship/tracking · C-9 version.

---

## 7. Kế hoạch thay đổi (đề xuất)

| Phase | Việc | Gate |
|---|---|---|
| **A0** (xong) | Admin IA/queue, Explore fix, product editor, order detail, guest copy | INTEGRATED_CODE |
| **A1** | B-2 server-priced, B-6 production, B-7/B-8/B-10 policy, B-1 migration (đã xong) | migration + probe |
| **A2** | B-3/B-11 print-files/verifier/resolver; B-5 ảnh; B-4 designer read | object/RLS test |
| **A3** | refund/ledger/settlement/payout; B-9 production/staging runtime | VERIFIED_RUNTIME |
| **A4** | role nội bộ, CMS, reports, auto-assign | data thật |

> Chi tiết từng item + owner + wave + acceptance: `docs/po/marketplace/W2-TASK-BOARD.md`.

**Khi plan change:** xác định route/flow bị ảnh hưởng → actor×object → DB/RPC/RLS → UI states
(loading/empty/error, 390/768/1440) → test evidence → rollback. Không đổi giá/royalty/status nếu chưa có
quyết định PO.

---

## 7.0 Thứ tự đang áp dụng

**Feature-first:** F0 (an toàn tiền/quyền) → F1 (digital E2E) → F2 (print source) → F3 (quote/fulfillment)
→ F4 (money/ledger) → F5 (tính năng còn lại) → F6 (runtime proof). **Hallmark UI (U0–U4) sau feature freeze.**
Chi tiết + inventory "UI có nhưng chưa chạy" + default-setting cho 11 quyết định OPEN:
`docs/po/marketplace/W3-FEATURE-FIRST-PLAN.md`.

## 7.1 Backlog C0–C5 (tóm tắt)

| Wave | Việc | Gate |
|---|---|---|
| C0 | Baseline/evidence, checkout parity, inventory | source vs local vs project rõ |
| C1 | B-2 server-priced, quyền/refund parity, ổn định A0 | guest/buyer positive; forged price/paid deny |
| C2 | Listing digital + buyer digital flow | publish→buy→asset→refund đúng version |
| C3 | Quote gia công + print-files/verifier + partner fulfillment | quote accept/paid/file/xưởng gate |
| C4 | Ledger/settlement/payout/case | đối soát item, không trả 2 lần |
| C5 | Role nội bộ/CMS/audit/reports | quyền server + audit |

## 8. File map (nơi cần sửa)

| Vùng | File chính |
|---|---|
| Routes/shell | `src/frontend/routes/AppRoutes.tsx`, `routeWrappers.tsx`, `App.tsx` |
| Buyer | `views/{Home,Explore,ProductDetail,Personalize,Tool3D,Cart,Checkout,OrderSuccess,OrderTracking,MyOrders,AssetLibrary,Account}View.tsx` |
| Designer | `views/DesignerDashboardView.tsx`, `components/designer/*` |
| Lab | `views/WorkshopSettingsView.tsx`, `components/workshop/**` |
| Admin | `views/AdminDashboardView.tsx`, `components/admin/**` |
| Data/services | `src/backend/services/*`, `src/backend/supabase/*` |
| Gate/rules | `src/lib/printFileReadiness.ts`, `src/frontend/lib/productionRules.ts`, `src/lib/productPublish.ts` |
| DB | `supabase/migrations/*` (#14), `docs/security/applied/*` |
| Docs | `docs/po/marketplace/VCUBE-MARKETPLACE-BLUEPRINT.md`, `PO-ACCEPTANCE-W1-R2.md`, `W1-EXECUTION-REPORT-20261112.md` |

---

## 9. Cách cập nhật file này

1. Đổi route/flow → chạy `node scripts/gen-routes-doc.mjs`, cập nhật §2.
2. Đổi schema/policy → cập nhật §3 + `docs/database/*`, `docs/security/*`.
3. Đổi trạng thái → cập nhật §5/§6 + PO acceptance.
4. Không ghi secret/PII/signed URL vào file này.
