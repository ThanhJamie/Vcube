<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=po-discovery -->
# ADMIN IA REVISION — từ 17 mục menu sang 4 hàng đợi việc

> Source: `src/frontend/components/admin/AdminSidebar.tsx`, `src/frontend/views/AdminDashboardView.tsx`,
> các panel trong `src/frontend/components/admin/**` tại `bce9154` (+ working tree chưa commit).
> Chưa chạy browser với dữ liệu thật; mọi kết luận là source/UI mock.

> **Trạng thái tại HEAD (2026-11-13, sau A0):** A0 nav + dashboard queue đã triển khai — sidebar nay **6 nhóm /
> 17 mục** (1 mục "Đối soát" còn disabled) và `Group0OverviewPanel` có **4 hàng đợi**; §1 dưới đây là ảnh chụp **trước A0**.

## 1. Hiện trạng (FACT)

- **17 mục nav / 7 nhóm** (`AdminSidebar.tsx`):
  Tổng quan · Xưởng in & Thiết bị (2) · Nhà thiết kế (1) · Khách hàng (1) ·
  Danh mục & Định giá (4) · Vận hành sản xuất (3) · Cửa hàng & Hệ thống (5).
- **7 route alias** (`AdminDashboardView.validSections`): `group0-overview`, `workshops`,
  `customers`, `pricing-engine`, `pricing-setup`, `cost-rules`, `queue` → cùng panel canonical, khác tab.
- **`/admin/queue` và `/admin/orders` dùng chung `Group5ProductionPanel`** (prop `section` chỉ đổi tab mặc định Kanban/Dispatcher).
- Breadcrumb dùng **map riêng** (`sectionBreadcrumbs`) với nhãn nhóm khác sidebar (ví dụ
  “CỬA HÀNG & HỆ THỐNG” viết hoa, “Xưởng in & Thiết bị” vs tiêu đề dài) ⇒ hai nguồn nhãn.
- Toàn bộ admin dùng **một role `admin`** qua `RoleGuard`; không có Ops/Catalog/Finance/Support.
- Dashboard (`Group0OverviewPanel`) tính “doanh thu” bằng `sum(order.payment.total)` cho **mọi đơn trong kỳ**, không lọc `cancelled/unpaid` (`Group0OverviewPanel.tsx:78-84`).
- Audit log chỉ đọc `setting_audit` (`AdminAuditLogPanel.tsx:23`), không có audit order/product/payment/publish/payout.

## 2. Vấn đề IA hiện tại

| ID | Vấn đề | Ảnh hưởng |
|---|---|---|
| IA-01 | Menu theo **đối tượng dữ liệu** (máy, vật liệu, sản phẩm) không theo **việc cần làm** | Người vận hành phải nhớ 17 mục mới xử lý 1 đơn |
| IA-02 | `/admin/queue` vs `/admin/orders` trùng panel, không rõ canonical | Deep-link/filter mơ hồ, badge lệch |
| IA-03 | “Kho vật liệu” (catalog) và kho xưởng; “Đội máy in” (`printer_fleet`) và máy xưởng | Dễ sửa sai nguồn, số liệu không khớp |
| IA-04 | Dashboard là số liệu, không phải hàng đợi; doanh thu gộp đơn huỷ/chưa thu | KPI sai, không dẫn tới hành động |
| IA-05 | Không có màn “chờ duyệt” tập trung (designer/product/payout/catalog) | Bỏ sót việc, không có tuổi backlog/owner |
| IA-06 | Không có case/support/ticket; chat không tạo ticket | Ngoại lệ không có nơi xử lý |
| IA-07 | Một role admin; menu ẩn không phải cổng DB | Không tách nhiệm vụ; rủi ro thao tác tiền/publish |
| IA-08 | Product editor tạo mới chỉ 1 ảnh, `description=''`, specs rỗng (`AdminProductsPanel.tsx` ~145-200) | Admin không cứu được listing thiếu nội dung để publish |

## 3. IA đích — 4 hàng đợi + 1 khu quản trị

| Khu vực | Người phụ trách | Câu hỏi màn hình trả lời | Nguồn hiện có |
|---|---|---|---|
| **1. Đơn & khách** | Ops + CSKH | Đơn nào chờ tiền/file/xưởng/QC/giao/hỗ trợ; next action & owner? | `Group5ProductionPanel`, `Group3CustomersPanel` |
| **2. Designer & sản phẩm** | Catalog | Ai chờ xác minh; mẫu nào cần sửa/duyệt/gỡ; kênh in/file nào bán được? | `Group2DesignersPanel`, `AdminProductsPanel` |
| **3. Xưởng & sản xuất** | Partner ops | Xưởng nào chờ duyệt/quá tải/tạm dừng; job nào cần chuyển? | `Group1WorkshopsPanel`, `Group5ProductionPanel` |
| **4. Tiền & đối soát** | Finance | Đã thu/chưa thu; nghĩa vụ designer/xưởng; refund/payout chờ? | Chưa có panel; dữ liệu ở `orders`/`order_items` |
| **5. Nội dung & quản trị** | Marketing + owner | Storefront/SEO/pricing/settings/audit/permissions | `AdminStorefrontPanel`, `AdminSeoPanel`, `PricingConfigPanel`, `AdminSettingsPanel`, `AdminAuditLogPanel` |

### Nav đích (giữ deep link cũ)

- Giữ route cũ `/admin/:section`; thêm nhóm hiển thị theo 5 khu, **map alias về canonical**:
  - `orders` + `queue` → canonical **`/admin/orders`** (Kanban/Dispatcher là view/filter trong URL, ví dụ `?view=kanban`), hoặc giữ 2 route nhưng cùng một tab id.
  - `partners` + `machines` + `workshops` → canonical **`/admin/partners`**, máy là sub-tab.
  - `customers` → `users`; `pricing-engine|pricing-setup|cost-rules` → `pricing`.
- Một nguồn nhãn duy nhất cho sidebar + breadcrumb (dùng `buildAdminNavGroups`).
- Menu hiển thị theo role nội bộ (Ops/Catalog/Partner/Finance/Support) **chỉ là UI**; DB/RPC là cổng.

## 4. Dashboard V1 — 4 queue + 6 chỉ số có định nghĩa

| Khối | Nội dung | CTA |
|---|---|---|
| Đơn chờ xử lý | chờ tiền, thiếu hồ sơ in, chờ phân xưởng, xưởng chưa nhận, quá hạn, khiếu nại | mở đơn/job |
| Designer/catalog chờ duyệt | hồ sơ, listing, version, báo vi phạm | mở hồ sơ |
| Xưởng/công suất | chờ duyệt, đang in, quá tải, từ chối, QC lỗi | mở xưởng/job |
| Tiền/đối soát | đã thu, phải trả designer, phải trả xưởng, phí VCUBE, refund chờ | mở kỳ đối soát |
| 6 chỉ số | đơn mới, đơn trễ, tỷ lệ từ chối xưởng, reprint, tiền đã thu, nghĩa vụ phải trả | mỗi số có công thức + kỳ |

- **Bỏ “doanh thu” hiện tại** khỏi vị trí KPI chính cho tới khi có định nghĩa (đơn huỷ/chưa thu không được cộng).
- Mỗi item có: mã, tuổi backlog, ưu tiên, owner, CTA tới hồ sơ gốc.

## 5. Quick wins không cần DB (làm ngay)

1. Hợp nhất nhãn sidebar/breadcrumb; canonicalize `queue|orders`, `partners|machines`, `customers|users`.
2. Dashboard: thay “doanh thu” bằng 4 queue đếm được từ dữ liệu hiện có (chờ tiền, thiếu hồ sơ in, chưa gán xưởng, quá hạn) + link tới filter.
3. Nhãn nguồn dữ liệu: “Kho catalog” vs “Kho xưởng”, “Máy in nền tảng” vs “Máy xưởng”.
4. Product editor: thêm ảnh thứ 2+, mô tả, specs, license, lý do publish (source-only).
5. Audit: ghi thêm order status/payment/publish/payout (cần schema audit chung — có thể trì hoãn).
6. Mobile 390/768: bảng dispatcher → card; Kanban đã 1 cột; đo lại toàn admin.

## 6. Lộ trình

| Vòng | Việc | Điều kiện |
|---|---|---|
| A0 (ngay) | IA/nhãn/canonical + dashboard queue + product editor media | source-only, browser mock 390/768/1440 |
| A1 | Audit actor/time/before/after cho publish/payment/order | cần bảng audit chung + RPC |
| A2 | Role nội bộ Ops/Catalog/Finance/Support | cần schema role phụ + RLS; không chỉ ẩn menu |
| A3 | Case/support + SLA + settlement panel | cần contract tiền/job (MONEY doc) |
| A4 | CMS section/version, reports/export | sau A1/A2, dữ liệu thật |

## 7. Acceptance cho A0

- 390/768/1440: mỗi khu có **một** đường vào rõ, không deep-link chết; alias redirect/canonical.
- Dashboard: 4 queue đếm đúng từ `orders/products/workshops` hiện có; số 0 hiển thị `0`, thiếu dữ liệu hiển thị `—`; CTA mở đúng filter/đơn.
- Không còn nhãn “doanh thu” chưa định nghĩa; không cộng đơn huỷ/chưa thu.
- Product editor tạo/sửa được ≥2 ảnh, mô tả, specs; publish vẫn qua guard.
- Browser mock 0 pageerror/tràn; không thay đổi DB/migration.
