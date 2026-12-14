<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=po-discovery -->
# UX-FINDINGS — Admin & cross-actor UI (source + mock)

> Mức bằng chứng: **FACT** = source/route/component; **MOCK** = browser mock đã chạy (390/768/1440);
> **NOT RUN** = chưa đo với dữ liệu/role thật. Không dùng mock làm bằng chứng DB/RLS.

## 1. Admin — cấu trúc & điều hướng

| ID | Mức | Finding | Bằng chứng | Đề xuất |
|---|---|---|---|---|
| UX-A01 | P1 | 17 mục/7 nhóm theo đối tượng dữ liệu, không theo việc cần làm; nhãn dài (“Mạng Lưới Xưởng In MES”, “Công Thức Giá Inkiri v3.4”) | `AdminSidebar.tsx` | Nhóm lại theo 5 khu ở `ADMIN-IA-REVISION.md`; giữ deep link |
| UX-A02 | P2 | Sidebar và breadcrumb dùng 2 map nhãn khác nhau | `AdminDashboardView.sectionBreadcrumbs` | Một nguồn `buildAdminNavGroups` cho cả hai |
| UX-A03 | P2 | `/admin/queue` và `/admin/orders` mở cùng panel, không rõ canonical | `productionTab('queue'/'orders')` | Canonical `/admin/orders`, view/filter qua URL |
| UX-A04 | P2 | Alias `pricing-engine/setup/cost-rules` đều mở `formula` | `validSections` + `initialSubTab` | Alias redirect về canonical hoặc mở đúng sub-tab |
| UX-A05 | P1 | Dashboard “doanh thu” cộng mọi `payment.total` trong kỳ, không lọc cancelled/unpaid | `Group0OverviewPanel.tsx:78-90` | Đổi thành 4 queue việc; chỉ hiện “đã thu” khi có `payment_transactions paid` |

## 2. Admin — nội dung & thao tác

| ID | Mức | Finding | Bằng chứng | Đề xuất |
|---|---|---|---|---|
| UX-A06 | P1 | Product editor tạo mới chỉ nhận **1 ảnh**, `description=''`, specs rỗng; không sửa được nội dung listing thiếu | `AdminProductsPanel.tsx:145-200` | Form đầy đủ: nhiều ảnh, mô tả, specs, license, preview |
| UX-A07 | P1 | Audit log chỉ có `setting_audit`; không thấy publish/payment/order/assign/payout | `AdminAuditLogPanel.tsx:23` | Audit chung actor/time/before/after cho hành động nhạy cảm |
| UX-A08 | P2 | Storefront save theo patch (same-session đã sửa), nhưng 2 admin cùng row vẫn có thể lost update | `AdminStorefrontPanel` | Version check/optimistic lock; hiện “Chưa lưu” rõ |
| UX-A09 | P2 | “Kho vật liệu” (catalog) và kho xưởng; “Đội máy in” (`printer_fleet`) và máy xưởng không được ghi nguồn | `WarehouseInventoryPanel`, `Group1WorkshopsPanel` | Nhãn “Nguồn: catalog nền tảng / xưởng X” + link chéo |
| UX-A10 | P2 | Dispatcher và Kanban đã hiện lý do khoá tệp in; admin **chi tiết đơn** vẫn chỉ có payment | `Group5ProductionPanel` (card), `AdminOrderDetailPanel` | Thêm khối “Điều kiện sản xuất” vào panel chi tiết |
| UX-A11 | P2 | Chưa có màn “chờ duyệt” tập trung (designer/listing/payout/catalog) | — | Queue + filter + badge tuổi backlog |
| UX-A12 | P2 | Mobile admin chưa có bằng chứng 390/768 cho toàn bộ panel; bảng dispatcher/pricing có thể tràn | **NOT RUN** | Đo 17 màn × 3 viewport; card/scroll cho bảng rộng |

## 3. Cross-actor UI (đã có / còn thiếu)

| ID | Mức | Finding | Bằng chứng | Đề xuất |
|---|---|---|---|---|
| UX-X01 | P1 | Lab queue mobile đã card, lọc “Thiếu hồ sơ (n)”, lý do khoá inline; admin dispatcher hiện hồ sơ tệp in | `QueueTab`, `QueueMobileCards`, `Group5ProductionPanel` (MOCK 390/768/1440) | Giữ; đo lại khi có dữ liệu thật |
| UX-X02 | P1 | Phiếu việc hiện “Tham chiếu tệp (chưa xác minh)” nhưng **không tải được** (chưa verifier) | `PrintJobDetail.tsx` | Khi V1a có signed URL: nút tải + trạng thái hết hạn |
| UX-X03 | P1 | Designer brief drawer `<xl` đã sửa (chat 768: 110→398px); D-08 giá giữ đúng | `DesignerRequestsTab`, `DesignerProjectBrief` (MOCK) | Giữ; thêm luồng gửi file/version khi có contract |
| UX-X04 | P2 | Buyer chưa thấy “Đặt in” vs “Mua file” như hai quyền lợi tách trên cùng PDP/checkout | `ProductDetailView`, `CheckoutView` | PDP 2 CTA + checkout tách dòng quyền lợi |
| UX-X05 | P2 | Guest token không khôi phục sau F5/đổi thiết bị (chỉ router state) | `OrderSuccessView`, `OrderTrackingView` | PO chọn kênh gửi/lưu token |
| UX-X06 | P2 | Không có case/support ticket; chatbot không tạo ticket | Support/chat | Tạo ticket từ đơn/job; owner/status |
| UX-X07 | P2 | Trạng thái/definition tiền hiển thị khác nhau giữa khách/admin/lab | `orders` tabs, `paymentBadgeOf` | Một bảng nhãn canonical + tooltip định nghĩa |
| UX-X08 | P3 | Copy/empty state tốt ở nhiều màn (data-honesty); còn vài placeholder “—” chưa giải thích lý do | nhiều panel | Thêm `InfoTip` lý do thiếu dữ liệu |

## 4. Ưu tiên sửa (không cần DB)

1. Dashboard 4 queue + bỏ “doanh thu” chưa định nghĩa (UX-A05).
2. Product editor đầy đủ media/mô tả/specs (UX-A06).
3. Canonical route + một nguồn nhãn (UX-A02/A03).
4. Nhãn nguồn kho/máy (UX-A09).
5. Khối điều kiện sản xuất trong admin order detail (UX-A10).
6. Đo mobile toàn admin (UX-A12).

## 5. NOT RUN

- 17 màn admin × 390/768/1440 với dữ liệu/role thật.
- Cross-session storefront save, audit ghi thật, payout panel (chưa có).
- Buyer/designer/workshop journey với object thật (xem `FOUR-ACTOR-JOURNEYS.md`).

## 6. Audit Buyer (agent A) — top findings

| ID | Mức | Finding | Evidence |
|---|---|---|---|
| B19 | **P0** | Guest mua file số: UI hứa “đăng nhập bằng email đặt hàng”, nhưng `order_files`/storage/RPC chỉ khớp `user_id` ⇒ không có đường tự mở quyền tải; tiền thu, file không mở | `OrderSuccessView.tsx:172-199`; `harden_rls.sql:585` |
| A07 | **P0** | `finalize_digital_delivery` cấp file khi có item digital **hoặc** paid; kết hợp `create_order_atomic` nhận `p_items` client ⇒ tự cấp quyền tải chưa trả tiền | body deployed; SEC-DB §3b |
| B05 | P1 | Checkout bắt địa chỉ/ĐT/Thành phố cả khi giỏ chỉ có file số | `CheckoutView.tsx:534-607` |
| B07/B08 | P1 | Token guest chỉ ở router state; `onNavigate('order_success')` không kèm token; F5 ⇒ not_found dù đơn tồn tại | `useAppNavigation.ts:169-175`; `routeWrappers.tsx:324-399` |
| B12/F09 | P1 | Confirm thanh toán client-side 4 bước, admin panel bỏ qua gateway/RPC atomic; legacy gateway bỏ idempotency | `orderService.ts:288-566`; `orderGateway.ts:79-102` |
| B16/B17 | P1 | Không có retry cấp file sau paid; `/assets` empty-state nói sai trạng thái | `orderService.ts:455-501`; `AssetLibraryView.tsx:185-211` |
| B20/A03 | P1 | Predicate quyền lệch: `orders` khớp email, `order_files`/storage chỉ `user_id` | `harden_rls.sql:347-355,581-586` |
| F02 | P1 | Designer `for all` trên `digital/<uid>` ⇒ ghi đè object đã bán; checksum không dùng | `harden_rls.sql:1224-1232` |
| F07 | P1 | Không `refunded`, không revoke `order_files`; refund vẫn tải được | `check_constraints:24-32` |
| F11 | P1 | Dữ liệu VAT nhồi trong `shippingAddress.note` dạng `[VAT: …]` | `CheckoutView.tsx:217-219` |

## 7. Audit Workshop (agent C) — top findings

| ID | Mức | Finding | Evidence |
|---|---|---|---|
| S1/S2/S3 | **P0** | Không có signup xưởng; wizard sau `/lab` (role); admin duyệt chỉ set `verified_status`, không gán `partner_id`/`user_id`/role ⇒ onboarding không chạy bằng UI | `RegisterView.tsx:28-30`; `Group1WorkshopsPanel.tsx:362-377`; `useWorkshopAdminStore.ts:201-233` |
| P0-C | **P0** | Xưởng B đọc file/claim của A (`is_admin_or_lab()`) | `harden_rls.sql:581-599,1180-1191,569-574` |
| S6/S8 | P1 | Không accept/decline/lý do/reassign audit; “Nhận việc” chỉ là tiến nấc | `WorkshopSettingsView.tsx:254-261` |
| S7 | P1 | `canAcceptJob` đòi payment ⇒ xưởng không “nhận để kiểm hồ sơ” đơn VietQR, trái draft 0→1 | `productionRules.ts:42-50` |
| S13/S14 | P1 | Trừ kho lặp + read-modify-write (lost update) | `inventory.ts:157-210,246-367` |
| S15/S17 | P1 | QC chỉ trong RAM; không `due_at`/SLA; reprint chỉ toast | `Group5ProductionPanel.tsx:1290-1346`; `Baseline:676` |
| D1/D2 | P1 | Lab nhận full `shipping_address` (gồm email) + `secure_access_token` qua select bảng | `workshop/queue.ts:23`; `Baseline:1338` |
| S5 | P2 | Dispatcher “đề xuất” luôn rỗng vì store không load `workshop_profiles` | `useProductionStore.ts:405,480-495` |

## 8. Audit Designer (agent B) — top findings

| ID | Mức | Finding | Evidence |
|---|---|---|---|
| B-P0-01 | **P0** | **Không có đường gắn ảnh listing**: wizard `images: []`, admin edit không có field ảnh, bucket `product-images` chỉ admin ghi ⇒ gate publish (≥1 ảnh) không thể thoả ⇒ **mọi sản phẩm designer bị chặn publish** | `DesignerUploadWizardTab.tsx:201`; `AdminProductsPanel.tsx:420-580`; `productPublish.ts:85-91` |
| B-P0-02 | **P0** | Publish không kiểm có `digital_assets`; bán file số vẫn thu tiền rồi `order_files` 0 dòng | `productPublish.ts:73-127`; `orderService.ts:460-468` |
| B-P0-03 | **P0** | `order_items.designer_id` luôn `null`; royalty tra theo **tên client gửi**; designer không có policy đọc `orders/order_items`; không có số dư/payout | `orderService.ts:229-231,251-258`; `harden_rls:349,702-714` |
| B-P0-04 | **P0** | UI đặt % royalty ngay dưới giá in, nhưng công thức trả **0** cho dòng in → hứa sai thu nhập | `DesignerUploadWizardTab.tsx:610-638`; `orderMoney.ts:141-147` |
| B-P0-05 | **P0** | Quote CAD chỉ là message JSONB + status; khách **không có UI xem/chấp nhận**; không amount/expiry/order link | `customDesignService.ts:285-319`; `DesignerRequestsTab.tsx:179-232` |
| B-P1-01 | P1 | Không version/immutability: asset append-only, giao “dòng đầu”, designer ghi đè object đã bán | `baseline:1063-1078`; `orderService.ts:462`; `20261013110000:56-67` |
| B-P1-02 | P1 | Duyệt mù: admin không xem file/asset/checksum/ảnh; preview là geometry giả | `DesignerModelsManagerTab.tsx:638-641`; `adminProductColumns.tsx:126-174` |
| B-P1-03 | P1 | Xoá product hard delete, không dọn asset/Storage; UI cho xoá cả published | `database.ts:312-324`; `DesignerModelsManagerTab.tsx:318-326` |
| B-P1-04 | P1 | Anon đọc `designer_profiles.royalty_percent`/`total_sales` | `harden_rls:309,407-413`; `20261011090000:7` |
| B-P1-05 | P1 | Policy `products` không kiểm role; publish guard chỉ client, direct API bỏ qua | `20261024090000:28-43`; `publishGuard.ts:11-16` |
| B-P1-07 | P1 | Khách/designer UPDATE cả hàng `custom_design_requests` (messages/status/designer_id) | `harden_rls:746-756` |
| B-P1-09 | P1 | Orphan product khi asset insert lỗi (comment mô tả ngược thứ tự) | `DesignerUploadWizardTab.tsx:239-266` |
| B-P1-10 | P1 | Không audit duyệt/publish (`reviewed_by/at` không tồn tại) | `baseline:26-52` |
| B-P1-11 | P1 | Published ⇒ designer không sửa/gỡ được; không luồng takedown | `20261024090000:34-43` |
