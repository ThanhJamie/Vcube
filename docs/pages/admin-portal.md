<!-- doc-meta: status=active; verified=2026-12-14; owner=lead; scope=admin-console -->
# Admin console (`/admin`) — bản đồ đầy đủ

> **Phạm vi:** mọi thứ đội VCUBE nhìn thấy và làm được trong `/admin`. Thay thế bản spec cũ
> (ForgeControl, 7 nhóm/17 mục, KPI doanh thu) — nay là **2 route pattern** (`/admin`, `/admin/:section`),
> **6 nhóm / 16 mục nav + 1 mục disabled**.
>
> **Mức bằng chứng:** `FACT` = đọc source/DDL · `AUDIT` = đo Playwright 390/768/1440 ·
> `NOT RUN` = chưa có phiên admin thật nên chưa bấm thử end-to-end.
>
> **Nguồn:** `AdminDashboardView.tsx` (router nội bộ), `AdminSidebar.tsx` (`ADMIN_NAV_LAYOUT`,
> `ADMIN_SECTION_ALIASES`), các panel trong `src/frontend/components/admin/**`,
> `src/App.tsx` (data), DB hiện tại (33 bảng / 2 view / **32 function** / **97 policy bảng** /
> **14 policy storage** — số hiện hành 2026-12-14; #16 áp 2026-11-13).

---

## 0. Sự thật nhanh

| Hạng mục | Giá trị |
|---|---|
| Guard | `RoleGuard allowedRoles={['admin']}`; role đọc từ `user_profiles.role` |
| Route | `/admin` + `/admin/:section` (`:section` lạ ⇒ EmptyState “Không tìm thấy mục”, không redirect) |
| Mục sidebar | **16** + 1 disabled ("Đối soát (sắp có)") |
| Nhóm | 6 (Tổng quan · Đơn & khách · Designer & sản phẩm · Xưởng & sản xuất · Tiền & đối soát · Nội dung & quản trị) |
| Alias giữ deep-link | 7: `group0-overview→overview` · `workshops→partners` · `customers→users` · `pricing-engine|pricing-setup|cost-rules→pricing` · `queue→orders` |
| Shell | `AppShell` + `SideNav` (240px / 64px thu gọn, drawer `<lg`) + `Topbar` 56px, breadcrumb từ `lg` |
| Tìm kiếm nav | "Tìm mục (kho, máy in, giá…)" — lọc theo nhãn, empty: "Không có mục nào khớp từ khoá." |
| Badge sidebar | số đơn mở · số sản phẩm · số máy · số mặt hàng sắp hết (chỉ hiện khi > 0) |
| Panel host | `DashboardPanelHost`: lazy + keep-alive LRU 6 + `PanelErrorBoundary` riêng từng panel |
| Mock mode | `VITE_MOCK_MARKETPLACE=true` (mặc định tắt): mock phủ **6/16 section** + demo role switcher (chỉ mô phỏng UI, không cấp quyền DB); live mode giữ nguyên Supabase/RPC |

---

## 1. Route ↔ panel ↔ dữ liệu

| # | Route (canonical) | Panel | Bảng/RPC chính |
|---|---|---|---|
| 1 | `/admin/overview` | `Group0OverviewPanel` | `orders`, `products`, `printer_fleet`, `materials` (tính client-side) |
| 2 | `/admin/orders` (`queue` alias) | `Group5ProductionPanel` | `orders`, `order_items`, `payment_transactions`, `order_files`, `order_refunds`; service `OrderService.confirmManualPayment`; RPC `refund_order` |
| 3 | `/admin/users` (`customers` alias) | `Group3CustomersPanel` | `customer_profiles`, `user_profiles` (`kyc_status`) |
| 4 | `/admin/designers` | `Group2DesignersPanel` | `designer_profiles`, `designer_payout_info`, `order_items` |
| 5 | `/admin/products` | `AdminProductsPanel` + `AdminProductEditorForm` | `products` |
| 6 | `/admin/partners` (`workshops` alias) | `Group1WorkshopsPanel` | `workshop_profiles`, `workshop_partners`, `printer_fleet` |
| 7 | `/admin/machines` | `Group1WorkshopsPanel` tab fleet | `printer_fleet`, `pricing_global_settings` |
| 8 | `/admin/inventory` | `WarehouseInventoryPanel` | `materials`, `accessories` |
| 9 | `/admin/materials` | `PricingConfigPanel` tab `materials` | `materials`, `pricing_configs` |
| 10 | `/admin/hardware` | `PricingConfigPanel` tab `accessories` → `AccessoriesManager` | `accessories` |
| 11 | `/admin/pricing` (`pricing-engine`/`pricing-setup`/`cost-rules` alias) | `PricingConfigPanel` tab `formula` | `pricing_configs`, `pricing_global_settings`, `cost_rules`, `printer_fleet` |
| 12 | `/admin/quote-calc` | `PricingConfigPanel` tab `estimator` → `WorkshopEstimatorBOM` | đọc cấu hình giá; **tính tại client**, không ghi |
| 13 | `/admin/storefront` | `AdminStorefrontPanel` + `StorefrontPreview` | `site_content` |
| 14 | `/admin/seo` | `AdminSeoPanel` | `site_content`, `app_settings` |
| 15 | `/admin/settings` | `AdminSettingsPanel` | `app_settings` |
| 16 | `/admin/audit-log` | `AdminAuditLogPanel` | `setting_audit` |
| — | *(disabled)* | "Đối soát (sắp có)" | không có route |

---

## 2. Tổng quan — `/admin/overview`

**Mục đích:** một màn quyết định "hôm nay làm gì".

- Header: chip "Tổng quan" + segmented kỳ **Hôm Nay / Tuần Này / Tháng Này / Quý Này** + CTA "Xử lý đơn hôm nay".
- **4 hàng đợi** (`src/frontend/lib/adminQueues.ts`), mỗi thẻ bấm mở `/admin/orders?queue=<id>`:

| # | Nhãn | Điều kiện | CTA |
|---|---|---|---|
| 1 | Chờ thanh toán | `payment.isPaid !== true`, status ∈ {`awaiting_payment`,`unpaid`,`pending_payment`}, loại COD/paid/cancelled | Mở đơn hàng |
| 2 | Chưa xác minh tệp in | có dòng cần in + `evaluatePrintFileGate` fail + còn áp cổng ở nấc hiện tại | Mở đơn hàng |
| 3 | Chưa gán xưởng | có dòng cần in + `assigned_workshop_id` trống + nấc ≤ 2 | Mở đơn hàng |
| 4 | Quá hạn giao | `estimatedDelivery` < hôm nay + chưa completed/cancelled | Mở đơn hàng |

- 4 `StatCard`: Đơn chờ xử lý · Đơn mới · Đơn đang chế tác · Cảnh báo tồn kho.
- "Cảnh Báo Vận Hành" (severity + CTA) · "Phân Bổ Đội Máy In" (stacked bar + legend) · "Danh Mục Sản Phẩm Đã Nạp" (3 ô đếm).
- Card "Cơ Cấu Chi Phí & Định Giá" — **luôn empty** (chưa có bảng chi phí theo kỳ).
- `count = null` ⇒ `—` + "Chưa có dữ liệu đơn hàng."; `0` là 0 thật.
- Mobile: KPI 1 → 2 → 4 cột; bar 3 → 1 cột.

---

## 3. Đơn hàng & điều phối — `/admin/orders`

Một panel, **3 tab** + 1 modal chi tiết.

### 3.1 Header & lọc
- Chip "VẬN HÀNH SẢN XUẤT" + h2 theo tab + 3 metric (`{n} jobs`, `{n} máy in`, `{n} đơn chưa phân bổ`) + "Tải lại".
- Tab: **Bảng Kanban 8 Nấc** · **Danh Sách Đơn & Điều Phối** · **Trạm Xưởng & Đội Máy**.
- Lọc: search (mã đơn/khách/vật liệu) · segmented miền (Toàn quốc/Bắc/Trung/Nam) · select trạm MES.
- Deep-link `?queue=`: chip "Đang lọc: {nhãn} ({n})" + "Bỏ lọc".

### 3.2 Kanban 8 nấc
`Chờ thanh toán · Chuẩn bị CAD · Đang cắt lớp · Đang in · Hậu kỳ · Kiểm định QC · Đóng gói · Đang giao`.
Thẻ: mã đơn (mono), tag miền, badge thanh toán, khách, items, vật liệu · `—g`, trạng thái điều phối, tiến độ nấc, footer "Chi tiết / Lùi / Tiếp" + lý do khoá in.
Desktop `min-w-[2100px]` cuộn ngang; mobile chuyển thành danh sách nấc dọc.

### 3.3 Danh sách điều phối
- Banner "Phân Bổ Đơn Về Trạm Xưởng" + `{n}` đơn chưa phân bổ; cảnh báo nếu chưa khai trạm ("không hiện nút thành công giả").
- Card 2 cột/đơn: mã, khu vực, badge thanh toán, địa chỉ, `{—} nhựa`, `— giờ in`, yêu cầu in, "Hồ sơ tệp in".
- Khối "Gợi ý điều phối (tham khảo)": `{n}% khớp dữ liệu đã khai`, trạm đề xuất, máy trống, tồn kho nhựa; ghi rõ "Không tự gán — chọn trạm và bấm Phân bổ."
- Select trạm + "Phân bổ"/"Cập nhật" (ghi `orders.assigned_workshop_id`) + "Chi tiết & thanh toán".

### 3.4 Modal chi tiết đơn
- Title = mã đơn + chip nấc + badge thanh toán.
- "Chuyển Nấc Kế Tiếp": chỉ nút `nấc hiện tại + 1` bấm được; nấc khác `disabled` (ghi `orders.status_stage_index`). `fn_orders_stage_gate` không còn bypass admin (migration #15): chỉ +1 nấc, nấc ≥3 cần `paid`, chặn COD.
- Specs: vật liệu / màu / độ dày lớp / độ đặc.
- Nhúng `AdminOrderDetailPanel` (xem §4).
- Textarea ghi chú kỹ thuật — **chỉ trong phiên, chưa có cột DB**.
- Khối "Kiểm Định Đo Dung Sai & QC" — **chỉ trong phiên** (Pass / In lại), chưa lưu DB.
- Footer: `orders.id` + "Xem hành trình đơn" + "Đóng".

### 3.5 Trạm xưởng & đội máy
`ProductionFleetTab`: danh sách trạm in, máy, tải.

---

## 4. Chi tiết đơn (component dùng chung)

`AdminOrderDetailPanel.tsx` — xuất hiện trong modal đơn và ở các ngữ cảnh khác.

| Khối | Nội dung | Ghi chú |
|---|---|---|
| Trạng thái | Badge `ĐÃ THANH TOÁN` / `CHỜ THANH TOÁN` / `ĐÃ HOÀN TIỀN` + badge `order.status` **thô** + tổng + "Làm mới" | nút **Hoàn tiền** chỉ hiện khi `payment_status === 'paid'` |
| Xác nhận thanh toán | Số tiền thực nhận · phương thức (VietQR thủ công / chuyển khoản) · ghi chú đối soát | `OrderService.confirmManualPayment` ghi `order_items` → `payment_transactions` → `order_files`, lỗi thì compensation xoá phần đã ghi (RPC atomic chỉ còn trong `RpcOrderGateway`); cảnh báo "không atomic ở client" |
| **Điều kiện sản xuất** | 3 card: **Thanh toán** (5 nhãn) · **Tệp in** (`Đủ / Chưa xác minh / Không áp dụng / Đã qua bước / Chưa có dòng hàng` + `x/y` dòng) · **Phân xưởng** (`Đã gán / Chưa điều phối`) + dòng "Việc tiếp theo" (8 nhánh copy) | chỉ đọc từ đơn |
| Snapshot tiền | Tiền hàng trước thuế · VAT (x%) · Phí nền tảng (x%) · Phí cố định · Payout xưởng · Payout designer | lấy từ `order_items`/`orders.payment` |
| Dòng tiền | bảng `order_items` 8 cột | `min-w-[640px]` cuộn trong modal |
| Giao dịch | `payment_transactions` | |
| File số đã giao | tên/version/trạng thái | **không** hiện `storage_path` |
| Timeline | mốc trạng thái | |
| Ghi chú dữ liệu | RLS/nguồn | |

### Hoàn tiền (refund)
Modal `RefundOrderDialog`: cảnh báo **thu hồi toàn bộ quyền tải**, số tiền **read-only = tổng đơn** (nhãn "Hoàn toàn bộ đơn"), lý do **bắt buộc**.
RPC `refund_order` chỉ có nghĩa full refund (partial chưa có contract), gọi với `p_amount NULL` → `payment_status='refunded'`, ghi `order_refunds`, set `payment.isPaid=false` (trigger), revoke `order_files.revoked_at`. UI chặn hoàn lần 2.

---

## 5. Khách hàng — `/admin/users`

4 tab + 6 KPI (Tổng khách · Doanh nghiệp B2B · NDA đã ký · NDA chờ duyệt · Dự án RFQ · Doanh thu khách).

| Tab | Nội dung | Trạng thái |
|---|---|---|
| Khách Hàng B2B/B2C | lọc loại + NDA + search + "Tải Lại"; card khách: chip B2B/B2C, badge NDA, tổng chi tiêu, MST/VAT (B2B), liên hệ; thao tác **Ghi NDA đã ký / Thu hồi NDA**, "Hồ Sơ", "Cấp quyền nhà thiết kế" | chạy được (`customer_profiles.nda_signed`) |
| Thỏa Thuận NDA | `DataTable` | chạy được |
| Báo Giá Lô Lớn (RFQ) | tab **disabled**, nhãn "(chưa có nguồn)" + banner "Chưa có nguồn dữ liệu RFQ trong DB" | **chưa chạy** (không có bảng) |
| Hồ Sơ KYC | lọc 5 trạng thái + bảng + modal "Thẩm định hồ sơ định danh (KYC)" (duyệt/từ chối + lý do) | chạy được (`user_profiles.kyc_status`) |

Mobile: KPI 2→3→6; card 1 cột; bảng cuộn ngang.

---

## 6. Nhà thiết kế — `/admin/designers`

3 tab + 6 KPI (Tổng designer · Tác giả hàng đầu · Kỹ sư CAD · Tác giả tiên phong · Hoa hồng ghi nhận · Chờ quyết toán).

| Tab | Nội dung |
|---|---|
| Hồ Sơ Nhà Thiết Kế | lọc huy hiệu/xác thực + search; card: avatar, tên, tier, email/SĐT, "Xác thực", 3 ô Trần hoa hồng / Doanh số / Hoa hồng đã trả, bank/MST; footer "Gia nhập", "Thăng Hạng Nhanh"; modal "Cấu Hình Nhà Thiết Kế & Bản Quyền" với slider **5–25%** |
| Lệnh Rút Tiền | banner vàng + empty "Chưa có nguồn dữ liệu lệnh rút tiền trong DB" |
| Doanh thu & bán hàng | bảng theo `order_items` |

Hạn chế: cột `royalty_percent`, `total_sales`, `badge_tier` được in như caption kỹ thuật; `badge_tier` **không tồn tại** ⇒ nhánh gán huy hiệu bị vô hiệu.

---

## 7. Sản phẩm & catalog — `/admin/products`

- Toolbar: search + select danh mục + select chuẩn in + "Thêm Sản Phẩm Mới".
- Bảng 8 cột: Ảnh & sản phẩm · SKU · Danh mục · Giá bản in · Giá tệp (STL) · Chuẩn sẵn sàng in · Trạng thái · Thao tác.
- Lỗi tải có dữ liệu cũ ⇒ banner "Danh sách bên dưới là dữ liệu đã tải trước đó".
- Editor (modal 2 cột): ảnh URL*, tên*, SKU, danh mục, mô tả, thông số, **độ sẵn sàng in**, trạng thái hiển thị, giấy phép, `designer_id`, tính năng (mỗi dòng 1).
- **Admin là bên publish**; designer chỉ tạo/sửa bản chưa publish.

---

## 8. Xưởng & sản xuất

### 8.1 `/admin/partners`
4 tab (Danh Sách Xưởng · Đội Máy · Vật Liệu · Đối Tác) + 6 KPI (Tổng xưởng · Chờ duyệt · Tổng máy · Máy rảnh · Đang in · Cảnh báo nhựa). Tab **Vật Liệu chỉ trong phiên**: store `useWorkshopAdminStore` khởi tạo `materials: []` và không lưu lại (xem §12).
Card xưởng: chip miền, badge `Đã duyệt/Chờ duyệt/Đình chỉ`, địa chỉ, 3 ô máy, đơn giá điện, nhân công, hotline; footer **Phê duyệt / Xem đội máy / Đình chỉ / Khôi phục**. Có "Thêm Xưởng In".
Filter trạng thái đã dịch VI (`Đã duyệt/Chờ duyệt/Đình chỉ`); value vẫn là enum gốc.

### 8.2 `/admin/machines` — `printer_fleet`
Lọc trạng thái (Rảnh/Đang in/Bảo trì) + "Biên Chế Máy Mới"; card: công nghệ, badge, tên, hãng, khổ in, `{x}₫/h`, khấu hao/giờ, điện/giờ, ID, đổi **Idle / Printing**, bảo trì.

### 8.3 `/admin/inventory` — kho xưởng
4 KPI (Tổng giá trị tồn · Nhựa & resin · Phụ kiện & bao bì · Sắp hết) + sơ đồ kệ + chip kệ + segmented 4 (Tất cả / Nhựa / Phụ kiện / Sắp hết) + search; 2 bảng với nhập/xuất nhanh `−10/+10/+50`.

### 8.4 `/admin/materials` và `/admin/hardware`
Catalog nền tảng: nhựa/resin (tồn, ngưỡng, giá/kg) và phụ kiện/đóng gói (SKU, tồn, giá vốn/bán).
Lưu ý phân biệt: **`/admin/materials` = catalog**, **`/admin/inventory` = ghi catalog `materials`/`accessories`** (không đọc/ghi bảng `workshop_*` hay log tồn kho).

---

## 9. Tiền & đối soát

### 9.1 `/admin/pricing` — bộ máy tính giá
Badge "BỘ MÁY TÍNH CHI PHÍ IN 3D INKIRI v3.4" + 2 banner (giá trị mẫu Inkiri / trạng thái DB) + "Điền lại gợi ý Inkiri" + "Lưu Toàn Bộ Cấu Hình".
6 tab: **1 Công thức** (`0 Cấu hình chung` VAT/điện/nhân công/phí nền tảng → `1 Đơn giá điện` → `2 Nhân công & quy trình` → `3 Dự phòng rủi ro & lợi nhuận` → `4 Chiết khấu số lượng` (bảng min/max/%/nhãn) → `5 Phí cá nhân hoá` → `6 Gói giao hàng & hoả tốc` → `7 Tham số cắt lớp`) · **2 Nhựa & Resin** · **3 Đội máy in** · **4 Phụ kiện & đóng gói** · **5 Kho & vị trí kệ** · **6 Dự toán BOM**.
Preview "Đang lưu (DB) / Đang gõ / Chênh lệch"; lưu cuối tab công thức; validate chặn lưu khi còn ô chưa cấu hình.

### 9.2 `/admin/quote-calc` — dự toán BOM
Form: dự án, khách, máy, loại nhựa, khối lượng g/cái, giờ in/cái, số lượng lô, hệ số lãi, phụ kiện.
Kết quả: đơn giá 1 chiếc · COGS · lợi nhuận xưởng · biên · breakdown 8 tầng · "TỔNG GIÁ THÀNH XUẤT XƯỞNG".
Nút "Sao chép dự toán nội bộ". **Không ghi DB** và **không phải** báo giá chốt — giá chốt theo quote từng job của xưởng.

### 9.3 Đối soát — disabled
Chưa có ledger ⇒ không có màn đối soát. Không hiển thị available/paid như số đã chốt.

---

## 10. Nội dung & quản trị

### 10.1 `/admin/storefront`
Badge "CẤU HÌNH TRANG CHỦ // GIAO DIỆN CỬA HÀNG" + chip "Chưa lưu" + "Lưu Thay Đổi Ngay".
6 tab: **Khối đầu trang & chỉ số** · **Dải thông báo** · **Quy trình xưởng 3 bước** · **Bộ tính giá nhanh** · **Đối Tác & Cơ Sở Xưởng** · **Dịch vụ CAD theo yêu cầu**.
Form trái / **preview sticky** phải (mobile: preview xuống dưới header).

### 10.2 `/admin/seo`
Mô phỏng kết quả tìm kiếm · thẻ chia sẻ social · checklist 5 điểm (độ dài tiêu đề/mô tả, ảnh OG, canonical, schema) · toggle `index, follow` · sitemap · JSON-LD. Trạng thái `Chưa cấu hình` / `Cần tối ưu` / `Chuẩn`.

### 10.3 `/admin/settings`
2 cột: **Pháp nhân & xuất hoá đơn** (tên, MST, địa chỉ, số TK, ngân hàng) · **Liên hệ & chính sách** (hotline, email, bảo hành, đặt cọc).
Validate MST: 10 số hoặc `10 số-3 số`. Dòng trạng thái + "Lưu Cài Đặt".

### 10.4 `/admin/audit-log`
Filter nguồn + search `setting_key` + "Xoá bộ lọc"; dòng "Đang hiển thị {n} bản ghi mới nhất (tối đa {limit})."
Bảng: Thời gian · Nguồn · Khoá · Người đổi · Giá trị cũ → mới · Chi tiết. JSON `before/after` được **redact** (token/secret/bank/account/tax) + dòng "Đã ẩn {n} trường nhạy cảm."

---

## 11. Quyền & dữ liệu

- Vai trò: `public.user_profiles.role = 'admin'`; không dùng `user_metadata`, không hardcode email.
- RLS bật toàn bộ; admin có policy all trên hầu hết bảng (xem `docs/security/rls-policies.md`).
- Ghi đơn: `orders.assigned_workshop_id`, `status_stage_index` (trigger `fn_orders_stage_gate` chặn nhảy nấc), xác nhận tiền qua `OrderService.confirmManualPayment` (ghi bảng + compensation), hoàn tiền qua RPC `refund_order`.
- Không hiển thị `storage_path`, `secure_access_token` trong chi tiết đơn.

---

## 12. UI có nhưng **chưa chạy** (không tính feature-complete)

| # | Mục | Trạng thái |
|---|---|---|
| 1 | Đối soát (sidebar) | disabled, chưa có ledger |
| 2 | RFQ lô lớn (tab) | không có bảng |
| 3 | Lệnh rút tiền (designer tab) | không có nguồn dữ liệu |
| 4 | KPI `—` cố định | "Chờ quyết toán", "NDA chờ duyệt", "Dự án RFQ", "Cảnh báo nhựa", "Rảnh" |
| 5 | Ghi chú kỹ thuật / QC trong modal đơn | chỉ trong phiên, chưa có cột |
| 6 | Gán huy hiệu designer | cột `badge_tier` không tồn tại ⇒ vô hiệu |
| 7 | Card cơ cấu chi phí (overview) | luôn empty |
| 8 | "Đề xuất điều phối" | heuristic client-side trên dữ liệu đã khai, không phải tối ưu server |
| 9 | Tab "Vật Liệu" của `/admin/partners` | chỉ trong phiên: store `materials: []`, không đọc/ghi DB |

---

## 13. File map

| Vùng | File |
|---|---|
| Router nội bộ + shell | `views/AdminDashboardView.tsx` |
| IA/nhãn/alias | `components/admin/AdminSidebar.tsx` |
| Tổng quan + queue | `components/admin/groups/Group0OverviewPanel.tsx`, `src/frontend/lib/adminQueues.ts` |
| Đơn & điều phối | `components/admin/groups/Group5ProductionPanel.tsx`, `orders/{AdminOrderDetailPanel,RefundOrderDialog,ProductionFleetTab}.tsx` |
| Khách/KYC | `components/admin/groups/Group3CustomersPanel.tsx` |
| Designer | `components/admin/groups/Group2DesignersPanel.tsx` |
| Sản phẩm | `components/admin/{AdminProductsPanel,AdminProductEditorForm,adminProductColumns}.tsx` |
| Xưởng/máy/kho | `components/admin/groups/Group1WorkshopsPanel.tsx` + `groups/group1/*`, `WarehouseInventoryPanel.tsx` |
| Giá/BOM | `components/admin/PricingConfigPanel.tsx` + `components/admin/pricing/*`, `WorkshopEstimatorBOM.tsx` |
| Nội dung/SEO/cài đặt/audit | `components/admin/{AdminStorefrontPanel,AdminSeoPanel,AdminSettingsPanel,AdminAuditLogPanel,StorefrontPreview}.tsx` |

**Cách cập nhật doc này:** đổi route/nhãn ⇒ sửa §1 + `ADMIN_NAV_LAYOUT`; đổi panel ⇒ §2–§10;
đổi schema ⇒ §11; đóng xong một mục §12 thì xoá dòng đó và ghi vào `docs/security/applied/*`.
