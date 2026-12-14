<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->
> **Snapshot lịch sử (audit Admin 2026-11-16/17).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Kế hoạch hiện hành: [W0](../../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md). Không sửa số đo lịch sử.

# 01 — Inventory A1: Tổng quan · Đơn hàng & điều phối · Khách hàng

<!-- doc-meta: status=draft; verified=2026-11-17; owner=vcube-evidence; scope=A1 group 1 -->
- **Baseline:** HEAD `261d429` + working tree 2026-11-17 (mock dirty). Read-only; không sửa source/DB; không commit.
- **Nhãn bằng chứng:** **FACT** = đọc được trong source/DDL đã deploy · **INFERENCE** = suy từ source, chưa chạy · **NOT RUN** = chưa thực thi (browser/live DB).
- **Nguồn:** `Group0OverviewPanel`, `Group5ProductionPanel`, `admin/orders/**`, `Group3CustomersPanel`, store/service liên quan.
- **Không** đọc PII/đơn thật; mọi số liệu dưới đây là metadata/đường code.
- Màn hình chỉ chạy `mock`/`live` theo `isMockMarketplace()`; **chưa chạy browser** ⇒ mọi phát biểu về 390/768 là đọc class Tailwind, không phải quan sát.

## 0. Map nav → route → panel (FACT)

| Nav item (sidebar) | Route canonical | Alias còn deep-link | Panel | Tabs/views | Lazy/loading |
|---|---|---|---|---|---|
| Tổng quan | `/admin/overview` | `group0-overview` → canonical `overview` (`AdminSidebar.tsx:46-54`) | `Group0OverviewPanel` (`AdminDashboardView.tsx:36,327-357`) | 1 view, 4 chọn kỳ (`Group0:272-288`) | `React.lazy` + `Suspense` skeleton (`AdminDashboardView.tsx:36,92-115,590-595`) |
| Đơn hàng & điều phối | `/admin/orders` | `queue` → `orders` (`AdminSidebar.tsx:53`) | `Group5ProductionPanel` (`AdminDashboardView.tsx:41,419-438`) | 3 tab: Kanban 8 nấc / Danh sách & điều phối / Trạm xưởng & đội máy (`Group5:153-157,497-551`) | lazy; `keepAlive:false` cho cả 2 alias (`AdminDashboardView.tsx:426`); tự fetch, có skeleton riêng (`Group5:383-427`) |
| Khách hàng | `/admin/users` | `customers` → `users` (`AdminSidebar.tsx:49`) | `Group3CustomersPanel` (`AdminDashboardView.tsx:39,375-386`) | 4 tab: B2B/B2C · NDA · RFQ (disabled) · KYC (`Group3:91,509-558`) | lazy; `keepAlive` mặc định true (`AdminDashboardView.tsx:375-386`, host `DashboardTabs.tsx:99-102`) |

- **Canonical resolution:** `canonicalAdminSection()` trước khi kiểm quyền/active (`AdminDashboardView.tsx:211-212,667`); alias giữ URL, chỉ highlight canonical (**FACT**).
- **Sidebar chỉ có 1 mục mỗi khu**; `queue`/`customers` không phải mục nav ⇒ không có badge/mục trùng (**FACT** `AdminSidebar.tsx:76-127`).

> **SỬA 2026-11-17 (fix wave):** dòng subrole ngay dưới **chỉ đúng cho 3 màn trong file này**, không phải bảng quyền toàn cục.
> Nguồn đúng `roles.ts:46-51`: `ops` = overview/orders/**partners/machines/inventory**; `catalog` = overview/**products/designers/materials/hardware**;
> `finance` = overview/orders/**pricing/quote-calc/audit-log**; `support` = overview/orders/users. Xem `QA.md` §6 / `FINDINGS.md` §0.2 (MC-14).

- **403 mock subrole (chỉ đúng cho 3 màn trong file này):** `support` = overview/orders/users; `ops` = overview/orders; `catalog` = overview; `finance` = overview/orders (**FACT** `roles.ts:46-51`), chỉ UI, live luôn `full` (`AdminDashboardView.tsx:179-181`).
- **NOT RUN:** deep-link `?queue=` trên browser; RLS live của admin với 3 panel này.

---

## 1. Item OVW — Tổng quan

### 1.1 Câu hỏi màn hình trả lời
"Hôm nay có việc gì cần xử lý, đội máy/kho có gì bất thường?" (**INFERENCE** từ copy `Group0:262,307`).

- **CTA chính:** "Xử lý đơn hôm nay" → `/admin/orders` **không mang bộ lọc** (`Group0:290-296`).
- **CTA phụ:** 4 queue card → `/admin/orders?queue=<id>` có lọc (`Group0:329-335`; `AdminDashboardView.tsx:345-353`); 4 StatCard → orders/inventory (`Group0:367-418`); "Mở cấu hình giá" (`Group0:438-445`); "Khai báo máy in"/"Quản lý mạng lưới xưởng in" (`Group0:558-562,613-620`).
- **Phá huỷ:** không có (**FACT** — panel chỉ đọc props và `onNavigate*`).

### 1.2 Số liệu/KPI (FACT)
| Khối | Nguồn | Ghi chú trung thực |
|---|---|---|
| 4 hàng đợi (chờ TT / thiếu tệp in / chưa gán xưởng / quá hạn) | `buildAdminQueueCards(orders, now, {loaded})` (`Group0:142-148`; `adminQueues.ts:230-245`) | `null` → `—` kèm lý do (`Group0:150-155,349-353`); loading/lỗi không hiện `0` |
| Đơn chờ xử lý / Đơn mới kỳ / Đang chế tác | props `orders` (`Group0:122-125`) | `ordersKnown` phân biệt "chưa tải" vs "rỗng thật" (`Group0:117`) |
| Cảnh báo tồn kho | `materials`,`accessories` (`Group0:105-114`) | `inventoryKnown=false` ⇒ `—` |
| Cảnh báo vận hành | materials/accessories/printers/orders (`Group0:160-226`) | không bịa giờ khi thiếu timestamp (comment `Group0:158-159`) |
| Phân bổ đội máy | `printers` (`Group0:98-102,237-249`) | 0 máy ⇒ EmptyState có CTA, không vẽ chart rỗng |
| Danh mục đã nạp | `products/materials/accessories` (`Group0:627-671`) | chỉ đếm bản ghi |

### 1.3 Trạng thái
- Loading: **không có skeleton riêng** cho phần số liệu; chỉ `—` cho queue/StatCard (**FACT** `Group0:349,370`).
- Lỗi: chỉ đổi queue sang `—` + câu lý do, **không có nút "Thử lại"** trên dashboard (**FACT** `Group0:150-155`).
- Empty: queue `0` (thật), fleet/products có EmptyState + CTA (**FACT** `Group0:543-563,642-653`).
- Partial: `—` cho utilization/kho khi thiếu nguồn (`Group0:102,570-572`).
- **0 vs —:** đúng ở queue/StatCard; **sai ở khối sản phẩm** — `products=[]` luôn hiện "Chưa có sản phẩm nào" dù catalog đang tải/lỗi vì Overview không nhận `productsLoading/productsError` (**FACT** `Group0:642-653`; `AdminDashboardView.tsx:336-344`).

### 1.4 Rủi ro/gap (chi tiết ở bảng §5)
Period selector chỉ ảnh hưởng 1 KPI; alert không mở được đơn cụ thể; thiếu tuổi backlog/owner; sản phẩm lỗi bị hiện rỗng; CTA tới mục bị subrole chặn chỉ báo toast.

---

## 2. Item ORD — Đơn hàng & điều phối (+ alias `queue`)

### 2.1 Câu hỏi / CTA
"Đơn nào đang ở nấc nào, đơn nào chưa có xưởng, cần chuyển nấc/phân bổ/xác nhận tiền?" (**INFERENCE** từ `Group5:442-449,887-891`).

- **CTA chính theo tab:** Kanban → "Tiếp" trên thẻ (`Group5:841-852`); Dispatcher → "Phân bổ"/"Cập nhật" (`Group5:1111-1119`); modal → "Xác nhận đã nhận tiền" (`AdminOrderDetailPanel.tsx:406-410,469-477`).
- **Phụ:** "Chi tiết"/"Chi tiết & thanh toán" (`Group5:813-824,1125-1133`), "Tải lại" (`Group5:483-492`), "Xem hành trình đơn" (`Group5:1344-1360`), "Bỏ lọc" queue (`Group5:633-641`).
- **Phá huỷ:** "Hoàn tiền" (modal bắt lý do, cảnh báo thu hồi toàn bộ quyền tải — `AdminOrderDetailPanel.tsx:401-405,781-794`; `RefundOrderDialog.tsx:37-101`); "Lùi 1 nấc" **không confirm, không lý do** (`Group5:331-336,826-839`); QC "Không đạt (In lại)" chỉ ghi phiên (`Group5:1316-1333`).

### 2.2 Bảng/cột/filter — Kanban (FACT)
- 8 cột từ `KANBAN_STAGES` (`Group5:664-693`; `useProductionStore.ts:54-58`), desktop `md:min-w-[2100px]` cuộn ngang, <md xếp dọc 1 cột (`Group5:664-665`).
- Thẻ: mã đơn, vùng miền, khách, items summary, vật liệu/gram, badge thanh toán, xưởng đã gán, tiến độ `layer_progress`, nút lùi/tiếp + lý do khoá in thẳng (`Group5:707-861`).
- Trường không có cột DB render `—` (gram, giờ in, layer height, % hoàn thành, màu hex) — **FACT** `Group5:105-118,758,788,995-998`.

### 2.3 Bảng/filter — Dispatcher (FACT)
- Grid card 1–2 cột (`Group5:953`), **không phải DataTable**: không cột sort, không chọn nhiều, không bulk, không export (**FACT**; toàn repo không có CSV: `grep -rln "csv\|CSV" src` = 0 file).
- Search 1 ô (mã đơn/khách/vật liệu/items) (`Group5:556-578`; predicate `Group5:278-285`).
- Filter: vùng miền 4 nút (`Group5:580-597`), trạm MES select (`Group5:600-612`), `?queue=` chip (`Group5:618-643`).
- **Row actions:** chọn trạm + Phân bổ/Cập nhật (`Group5:1085-1122`), Chi tiết & thanh toán (`Group5:1124-1134`).
- **Không phân trang** (render toàn bộ `filteredJobs`).

### 2.4 Modal / form / validation
- Modal chi tiết (`Group5:1149-1370`): 8 nút nấc (chỉ nấc kế tiếp bấm được — `Group5:1180-1205`), specs, `AdminOrderDetailPanel`, ghi chú kỹ thuật, QC.
- `AdminOrderDetailPanel`: loading skeleton + error có "Thử lại" (`:212-235`); 3 điều kiện sản xuất + "Việc tiếp theo" chỉ đọc (`:505-606`, suy luận `:296-354`); snapshot tiền `—` khi chưa chốt (`:631-670`); bảng `order_items` (`:672-716`); giao dịch/file/timeline (`:718-770`); cảnh báo nguồn RLS (`:772-779`).
- Xác nhận thanh toán: validate `amount > 0` (**chỉ vậy**, `:131-137`) + `method` 2 lựa chọn (`:442-449`); copy nói rõ không atomic ở client (`:464-468`).
- Hoàn tiền: lý do bắt buộc ngay trên dialog (`RefundOrderDialog.tsx:82-93`) + validate ở service (`orderService.ts:635-648`).
- **Toast sau commit, không optimistic** cho chuyển nấc (`Group5:296-318` đọc lại DB rồi mới toast) và phân bổ (`Group5:350-374`); **optimistic nhẹ** cho phân bổ (state local set trước khi toast, `Group5:360-368`) — nếu UI đọc lại bằng `loadOrders()` thì sẽ lệch; hiện chỉ set local (**FACT**).

### 2.5 Trạng thái
- Loading: 4 skeleton cột (`Group5:398-409`); header metric `—` khi chưa có mảng (`Group5:459-479`).
- Lỗi: banner đỏ + message DB + "Thử lại" (`Group5:384-397`).
- Empty: 2 empty khác nhau cho 2 tab, nội dung nói rõ "đơn THẬT / không đơn mẫu" (`Group5:411-425,876-951`).
- Empty-do-filter tách khỏi empty-do-queue (`Group5:918-951`) — tốt.
- Partial `—` cho mọi trường thiếu cột; "Chưa rõ thanh toán" thay vì đoán (`useProductionStore.ts:198-227`).
- **0 vs —:** metric header đúng; nhưng **`Đang Chạy Máy` đếm đơn** không phải máy (`Group5:379,467-469`).

### 2.6 Nguồn dữ liệu (FACT)
| Việc | Đường |
|---|---|
| Đọc đơn | `dbService.getOrders()` → `orders` select * (`database.ts:431-443`); mock `getMarketplace().admin.orders.listAll()` (`Group5:183`) |
| Chuyển nấc | `dbService.updateOrderStatus` → `orderStatus.updateOrderStatus` (guard tệp in đọc DB, update `orders.status/status_stage_index/layer_progress`) (`database.ts:421-429`; `orderStatus.ts:51-90`) |
| Phân bổ xưởng | `dbService.assignOrderWorkshop` → `orders.assigned_workshop_id` (`database.ts:455-468`) |
| Danh sách trạm | `WorkshopService.getWorkshopProfiles()` lọc `partnerId` (`Group5:203-222`) |
| Chi tiết đơn | `OrderService.getOrderDetail` → `orders`+`order_items`+`payment_transactions`+`order_files` (`orderService.ts:116-175`) |
| Xác nhận tiền | `OrderService.confirmManualPayment` → insert `order_items`, `payment_transactions`, `order_files`, update snapshot `orders` (`orderService.ts:342-520`) |
| Hoàn tiền | `OrderService.refundOrder` → RPC `refund_order` (`orderService.ts:635-669`) |
| Badge sidebar | **prop `orders` của App** (`AdminDashboardView.tsx:253,281-289`), không phải dữ liệu panel |

- Subrole: `orders` mở cho mọi role trừ `catalog` (`roles.ts:46-51`); quyền DB vẫn là 1 role admin (**FACT**).

### 2.7 Rủi ro/gap (chi tiết §5)
Dispatcher gắn nhãn "Chưa phân bổ" cho cả đơn đã gán; gợi ý điều phối + tab đội máy **không có nguồn** (store `workshops` rỗng vĩnh viễn); filter trạm MES chỉ 1 option; metric "máy in" đếm đơn; xác nhận tiền không so tổng; không bulk/export/saved view.

---

## 3. Item CUS — Khách hàng (+ alias `customers`)

### 3.1 Câu hỏi / CTA
"Ai là khách B2B/B2C, ai đã ký NDA, hồ sơ KYC nào chờ duyệt, ai cần cấp quyền designer?" (**INFERENCE** từ `Group3:498-504`).

- **CTA chính:** tab Khách hàng — "Ghi NDA Đã Ký"/"Thu Hồi NDA" (`Group3:847-866`); tab KYC — "Duyệt" (`Group3:471-475`).
- **Phụ:** "Hồ Sơ" (`Group3:867-874`), "Cấp quyền nhà thiết kế" (`Group3:875-884`), "Tải Lại"/"Tải lại" (`Group3:679-688,1070-1078`).
- **Phá huỷ:** "Thu Hồi NDA" ghi DB ngay, **không ConfirmDialog** (`Group3:328-350,858-866`; ghi `nda_signed=false`, xoá `nda_signed_at` — `useCustomerAdminStore.ts:241-246`); "Từ Chối KYC" trong modal (`Group3:1190-1196`).

### 3.2 Bảng/cột/filter
- Tab Khách hàng: **card grid**, không DataTable (`Group3:740-891`); filter loại B2B/B2C + NDA + search tên/email/công ty/MST (`Group3:300-315,626-689`); không sort/bulk/export/pagination.
- Tab NDA: `DataTable` cột Khách/Đơn vị · Phân loại · MST · Ngày ký · Trạng thái · Hành động (`Group3:353-409,934-941`) — **không** dùng `selectable`/`bulkActions` dù primitive hỗ trợ (`DataTable.tsx:130-142`); sort mặc định theo tên (`Group3:940`).
- Tab KYC: `DataTable` cột Người dùng/Pháp nhân · Vai trò · KYC · Tài khoản · Đơn/Chi tiêu · Thao tác (`Group3:412-488,1112-1126`); filter 5 trạng thái + search (`Group3:1043-1091`); pagination mặc định của DataTable.
- **Cột "Đơn / Chi tiêu"** lấy `user_profiles.total_orders/total_spent` (`Group3:454-463`) — **FACT**, không join `orders`.
- Tab NDA **bỏ qua filter** của tab khách: render `displayRows` thay vì `filteredCustomers` (`Group3:934-941` vs `:300-315`).

### 3.3 Modal / form / validation
- Modal NDA chỉ đọc (`Group3:971-1038`).
- Modal KYC: hiển thị hồ sơ + ô "Lý do từ chối" (`Group3:1131-1206`); **không validate bắt buộc** — `handleRejectKyc` fallback lý do mặc định (`Group3:198-208`), dù nhãn ghi "bắt buộc khi từ chối" (`Group3:1166-1169`).
- ConfirmDialog promote designer (`Group3:1211-1227`) — có xác nhận, mô tả hệ quả ở mức chung.
- **Toast sau commit, không optimistic:** NDA/KYC/promote đều reload/ghi xong mới toast (`Group3:167-186,328-350,289-294`); mock thêm tiền tố `DEMO` (`Group3:53-55`).

### 3.4 Trạng thái
- Loading: skeleton 2 card (`Group3:693-703`), DataTable `loading` cho KYC (`Group3:1116`), text "Đang tải…" cho NDA (`Group3:913-916`).
- Lỗi: `customer_profiles` có banner đỏ + "Thử lại" (`Group3:706-719`); **KYC lỗi chỉ toast**, không có error state ⇒ tab KYC hiện EmptyState như bảng rỗng (**FACT** `Group3:129-143,1095-1110`).
- Empty: khách/NDA/KYC đều có EmptyState + CTA chéo tab (`Group3:721-737,921-932,1095-1110`).
- KPI: `—` khi lỗi/không ghép được (`Group3:567-619`); "NDA Chờ Duyệt" và "RFQ" **luôn `—`** kèm lý do.
- Tab RFQ **disabled vĩnh viễn**, nội dung chỉ giải thích thiếu bảng (`Group3:532-541,947-968`).

### 3.5 Nguồn dữ liệu (FACT)
| Việc | Đường |
|---|---|
| Danh sách khách | `useCustomerAdminStore.loadCustomers` → `customer_profiles` select * (`useCustomerAdminStore.ts:176-221`) |
| Ghép tên/email/vai trò | `dbService.getUsers()` → `user_profiles` (`database.ts:569-583`; ghép `Group3:232-254`) |
| Ghi NDA | update `customer_profiles.nda_signed/nda_signed_at`; từ chối khi bảng thiếu cột (`useCustomerAdminStore.ts:223-266`) |
| Duyệt/từ chối KYC | `dbService.updateUserKyc` → `user_profiles.kyc_status/notes` (`database.ts:584-596`) |
| Promote designer | `designerService.promoteUserToDesigner` → `user_profiles.role='designer'` + insert/update `designer_profiles` (`designerService.ts:37-95`) |
| B2B/B2C | suy từ `company_name/tax_id` (`useCustomerAdminStore.ts:154`) |
| Tổng chi tiêu | cộng `user_profiles.total_spent` của hồ sơ ghép được (`Group3:317-322`) |

- Baseline `customer_profiles` chỉ có `id,user_id,display_name,company,tax_id,business_address,phone,nda_signed,nda_signed_at,created_at,updated_at` ⇒ `billing_email`, `preferred_payment_method`, `default_shipping_address` **luôn null live** (`20260901_baseline_schema.sql` customer_profiles), UI fallback về `—`/email hồ sơ (`Group3:791-812`). **FACT**
- Subrole: `users` chỉ `full`/`support` (`roles.ts:46-51`); `ops` không thấy mục này, nhưng màn đơn vẫn chứa PII khách.

---

## 4. Findings register (candidate cho `FINDINGS.md`)

Quy ước: `[P?·effort·tag]` nằm trong cột gap. Actor = người chịu trách nhiệm xử lý.

| ID | actor | kỳ vọng | evidence path:line | hỗ trợ | gap | impact | fix | owner |
|---|---|---|---|---|---|---|---|---|
| G1-OVW-01 | admin ops | Chọn kỳ phải áp cho mọi số liệu trong khối | `Group0OverviewPanel.tsx:272-288,123,381-392` | Có control kỳ + aria-pressed | Kỳ chỉ đổi KPI "Đơn mới"; 4 queue + 3 KPI còn lại bỏ qua kỳ | [P1·S·UI-only] Hiểu sai "hôm nay có gì" khi đang chọn "Hôm nay" | Ẩn kỳ khi không áp, hoặc scope kỳ cho queue/StatCard (dùng `order.date`) | vcube-admin-ux |
| G1-OVW-02 | admin ops | CTA cảnh báo "chờ thanh toán" mở đúng đơn | `Group0:212-223,515-521`; `AdminDashboardView.tsx:214-223` | Có CTA + lý do cảnh báo | `onNavigateSection('orders')` dựng URL mới: mất mã đơn, mất `?queue=` | [P1·S·UI-only] 3+ click tìm lại đơn; dễ xác nhận nhầm | Cho alert mang `orderId` → `/admin/orders?queue=awaiting-payment` + deep-link đơn | vcube-admin-ux |
| G1-OVW-03 | admin ops | Mỗi hàng đợi có mã đơn, tuổi backlog, owner, CTA | `Group0:322-361`; `adminQueues.ts:78-83` | Có count + description + CTA lọc | Card chỉ có count/description; không tuổi backlog, không owner, không đơn đại diện | [P1·M·UI-only] Không biết việc nào gấp/ai làm | Thêm "cũ nhất N ngày" + 1–2 mã đơn (từ `orderIds` đã có) | vcube-admin-ux |
| G1-OVW-04 | admin ops | KPI sản phẩm phải phân biệt lỗi/đang tải với rỗng | `Group0:642-653`; `AdminDashboardView.tsx:336-344` | Có EmptyState + CTA | Không nhận `productsLoading/productsError` ⇒ lỗi catalog hiện "Chưa có sản phẩm nào" | [P1·S·UI-only] Admin tưởng mất catalog | Truyền 2 prop vốn đã có ở `AdminDashboardView` xuống | vcube-admin-ux |
| G1-OVW-05 | admin ops | `—` khi ngưỡng tồn kho chưa cấu hình | `Group0:108-110` vs `AdminDashboardView.tsx:259-261` | Cùng dữ liệu accessories | Overview dùng `<=` không kiểm `typeof`; threshold `null` + stock 0 vẫn tính "dưới ngưỡng" | [P2·S·UI-only] Cảnh báo kho giả | Dùng đúng predicate của `AdminDashboardView` (typeof number) | vcube-admin-ux |
| G1-OVW-06 | admin ops | KPI "Đang chế tác" loại đơn terminal | `Group0:94-96` | Có `statusStageIndex` filter | Không loại `completed/cancelled` còn stage 1..6 | [P2·S·UI-only] Số việc đang làm bị phồng | Thêm `!isOpenOrder` loại trừ | vcube-admin-ux |
| G1-OVW-07 | admin ops | Lỗi tải đơn có đường thử lại | `Group0:150-155,349-353` | Có câu lý do | Không có Retry/CTA tải lại | [P2·S·UI-only] Kẹt ở màn "—" | Thêm nút "Thử lại" gọi `loadOrders` của App | vcube-admin-ux |
| G1-OVW-08 | admin ops | CTA trong dashboard tôn trọng subrole, không chỉ toast | `Group0:407-417,558-562`; `AdminDashboardView.tsx:214-223`; `roles.ts:46-51` | Guard đã chặn điều hướng + toast giải thích | Với `support`, 3 CTA (inventory/machines/pricing) luôn bị chặn | [P2·S·UI-only] Nút chết với subrole | Ẩn/disable CTA theo `isMockAdminSectionAllowed` | vcube-admin-ux |
| G1-ORD-01 | admin dispatch | Danh sách điều phối chỉ chứa đơn chưa gán, hoặc nhãn phải đúng | `Group5ProductionPanel.tsx:273-287,380,881-901,979-981` | Có badge "Chưa phân bổ" + banner | `filteredJobs` không lọc `assignedWorkshopId`; mọi card in cứng "Chưa phân bổ" | [P1·S·UI-only] Điều phối lại/ghi đè xưởng đã gán | Lọc mặc định `assignedWorkshopId == null` hoặc render nhãn theo `job.assignedWorkshopId` | vcube-commerce |
| G1-ORD-02 | admin dispatch | Gợi ý điều phối + tab đội máy dùng trạm THẬT | `Group5:203-222,955-956,1023-1027,1144-1146`; `useProductionStore.ts:309,350-362,369-400`; `ProductionFleetTab.tsx:32-47` | Parent đã fetch `workshop_profiles` (`partnerId`) | Store `workshops` luôn `[]` (không có setter); block gợi ý không bao giờ render; Fleet tab luôn báo "chưa có xưởng nào" | [P1·M·data-now] Mất điều phối theo vùng; báo sai "chưa khai xưởng" | Dựng node trạm từ `workshopPartners` (đã có) hoặc bỏ block gợi ý | vcube-commerce |
| G1-ORD-03 | admin dispatch | Lọc được theo xưởng thật | `Group5:600-612`; `useProductionStore.ts:309` | Có select | Options lấy `workshops` rỗng ⇒ chỉ "Tất cả trạm MES" | [P1·S·UI-only] Không lọc được khi có >1 xưởng | Render từ `workshopOptions` | vcube-commerce |
| G1-ORD-04 | admin dispatch | Nhãn metric khớp số đo | `Group5:379,459,467-469` | Có 3 badge metric | "Đang Chạy Máy: N máy in" thực chất = số ĐƠN nấc printing; đơn vị trộn `jobs`/`đơn`/`máy in` | [P1·S·UI-only] Hiểu sai công suất; vi phạm VI-only ("jobs") | Đổi nhãn "Đơn đang in"; bỏ "máy in"/"jobs" | vcube-admin-ux |
| G1-ORD-05 | admin QC | QC/ghi chú phải lưu được hoặc không giả lập commit | `Group5:1242-1335` | Toast nói rõ "TRONG PHIÊN" | Nút primary "Xác nhận QC Đạt" chỉ patch state RAM; reload mất; không có cột DB | [P2·M·DB-later] Tưởng đã ghi QC | Đổi thành "Ghi tạm (không lưu)" hoặc thêm bảng `order_qc` | vcube-security |
| G1-ORD-06 | finance | Số tiền xác nhận phải khớp tổng đơn hoặc cảnh báo | `AdminOrderDetailPanel.tsx:131-137,464-468`; `orderService.ts:430-431,483-492` | Có prefill = tổng đơn | Chỉ validate `> 0`; service nhận amount tuỳ ý rồi đánh dấu PAID | [P1·S·data-now] Thu thiếu vẫn "đã thanh toán" | Chặn/lý do khi `amount !== total`; hiện chênh lệch | vcube-money |
| G1-ORD-07 | finance | Trước khi hoàn tiền phải thấy điều kiện khoá | `AdminOrderDetailPanel.tsx:401-405,239,426` | Có dialog bắt lý do | Gate `fullRefundGate` chỉ tính ở mock; live không hiện lý do khoá trước khi bấm | [P2·S·UI-only] Bấm rồi mới biết bị chặn | Hiện nhãn "hoàn toàn bộ" + điều kiện tối thiểu từ `payment.status` | vcube-money |
| G1-ORD-08 | admin dispatch | Danh sách và badge sidebar cùng một nguồn | `Group5:166-196`; `AdminDashboardView.tsx:253,281-289` | Cùng bảng `orders` | Panel tự fetch riêng; badge dùng prop App; refresh lệch nhau | [P2·S·data-now] Badge ≠ số trong danh sách | Một hook/realtime chung hoặc truyền `orders` xuống | vcube-admin-ux |
| G1-ORD-09 | admin dispatch | Lùi nấc/đổi nấc có xác nhận hoặc lý do | `Group5:296-343,826-839` | Có toast sau commit + guard 1 nấc | Lùi nấc 1 click, không lý do, không audit | [P2·S·UI-only] Sai nấc khó truy vết | Confirm nhẹ + ghi `notes` (cột `orders.notes` đã có trong `orderStatus.ts:62-64`) | vcube-commerce |
| G1-ORD-10 | admin dispatch | Có bulk/saved view cho danh sách đơn | `Group5:953-1138`; `DataTable.tsx:130-142` (không dùng); 0 file CSV trong `src` | Có filter + queue chip | Không chọn nhiều, không export, filter không vào URL, rời tab reset (`keepAlive:false`) | [P2·M·UI-only] 1 đơn/lần; không chia sẻ view | Đưa filter vào query (`?stage=&region=&q=`); bulk phân bổ | vcube-admin-ux |
| G1-ORD-11 | admin dispatch | Không hứa "gán máy" khi DB không có | `Group5:105-116,776-781`; `useProductionStore.ts:161-162` | UI render `—`/không hiện | `assigned_printer_id` luôn null; Fleet tab không có máy thật | [P2·M·DB-later] Không quản được máy theo job | Bỏ hẳn cột máy hoặc thêm bảng gán máy | vcube-workshop |
| G1-ORD-12 | admin dispatch | Queue filter bền khi điều hướng trong panel | `AdminDashboardView.tsx:214-223,241-245`; `Group5:633-641` | Chip "Bỏ lọc" xoá đúng param | Mọi `handleSelectSection` tạo URL mới ⇒ mất `?queue=` | [P2·S·UI-only] Mất ngữ cảnh hàng đợi | `navigate` giữ `search` khi đổi section không liên quan | vcube-admin-ux |
| G1-CUS-01 | support | Lỗi đọc KYC phải khác "chưa có hồ sơ" | `Group3CustomersPanel.tsx:129-143,1095-1110` | Có toast lỗi | Không lưu error state ⇒ EmptyState "Chưa có hồ sơ KYC nào" | [P1·S·UI-only] 0 giả; bỏ sót hồ sơ chờ duyệt | Thêm `kycError` + banner + "Thử lại" | vcube-admin-ux |
| G1-CUS-02 | support | Duyệt/từ chối KYC có xác nhận + lý do bắt buộc | `Group3:188-208,466-481,1166-1206` | Có modal + badge trạng thái | "Duyệt" 1 click không confirm; lý do từ chối không bắt buộc; `kycRejectionReason` không reset khi mở hồ sơ khác | [P1·S·UI-only] Duyệt nhầm; lý do cũ lọt sang người khác | ConfirmDialog + reset state khi mở modal + validate lý do | vcube-admin-ux |
| G1-CUS-03 | support | Thu hồi NDA phải hỏi lại | `Group3:328-350,383-406,856-866`; `useCustomerAdminStore.ts:241-246` | Có toast sau commit | Ghi DB ngay, xoá `nda_signed_at`; không xác nhận/không lý do | [P1·S·UI-only] Mất mốc pháp lý NDA | ConfirmDialog nêu rõ mất ngày ký | vcube-admin-ux |
| G1-CUS-04 | support | Một bộ lọc áp cho mọi view dữ liệu khách | `Group3:300-315,934-941` | Tab NDA dùng DataTable sort | Tab NDA render `displayRows` (bỏ filter loại/NDA/search) | [P1·S·UI-only] Tưởng đang lọc nhưng thấy toàn bộ | Truyền `filteredCustomers` hoặc nêu rõ "chưa lọc" | vcube-admin-ux |
| G1-CUS-05 | support | Không chiếm chỗ bằng tab/KPI không nguồn | `Group3:532-541,590-604,947-968` | Nhãn ghi rõ thiếu nguồn | Tab RFQ disabled vĩnh viễn + 2 KPI `—` cố định | [P2·S·UI-only] Nhiễu, màn hình "dở dang" | Ẩn tab RFQ + 2 KPI tới khi có bảng | vcube-admin-ux |
| G1-CUS-06 | support | Cột hiển thị phải tồn tại trong baseline | `Group3:791-812`; `useCustomerAdminStore.ts:34-46`; `20260901_baseline_schema.sql` (customer_profiles) | Fallback sang `user_profiles.email` | `billing_email`/`preferred_payment_method`/`default_shipping_address` không có trong baseline ⇒ luôn `—` | [P2·S·UI-only] Trường chết gây hiểu nhầm "thiếu dữ liệu" | Bỏ 3 dòng hoặc ghi rõ "không có trong schema" | vcube-evidence |
| G1-CUS-07 | support | Không fetch/mount trùng khi 2 alias | `AdminDashboardView.tsx:375-386,464-465`; `DashboardTabs.tsx:99-102` | Alias giữ deep-link | `users` và `customers` là 2 tab cùng element, `keepAlive` mặc định true ⇒ 2 instance (2× `getUsers`, 2 bộ modal) | [P2·S·UI-only] Tải trùng, id DOM trùng tiềm ẩn | `keepAlive:false` cho alias hoặc bỏ alias khỏi tabs | vcube-admin-ux |
| G1-CUS-08 | support | Thao tác hàng loạt cho khách/KYC | `Group3:934-941,1112-1126`; `DataTable.tsx:130-142` | Primitive đã có `selectable`/`bulkActions` | Không dùng; không export; card grid không phân trang | [P2·M·UI-only] Duyệt/ghi NDA từng người | Bật bulk duyệt KYC + export CSV danh sách | vcube-admin-ux |
| G1-CUS-09 | finance | Tổng chi tiêu phải nêu rõ là số dẫn xuất, chưa đối soát | `Group3:317-322,606-619` | Có ghi chú "chưa đối soát" | KPI đứng cạnh KPI thật; cộng cả hồ sơ không ghép được? (chỉ cộng matched) | [P2·S·DB-later] Tin nhầm số chi tiêu | Đổi nhãn "tạm tính từ user_profiles" hoặc bỏ khỏi KPI top | vcube-money |
| G1-CUS-10 | support | Nêu hệ quả khi cấp quyền designer | `Group3:261-298,1211-1227` | Có ConfirmDialog | Không nêu designer có dashboard riêng/quyền publish; không có đường hạ quyền | [P2·S·UI-only] Cấp nhầm quyền | Bổ sung 1 câu hệ quả; thêm "thu hồi" (DB-later) | vcube-designer |

---

## 5. Candidate keep / merge / remove / add (chưa chốt)

| Mục | Đề xuất | Lý do 1 dòng |
|---|---|---|
| `overview` | **Giữ** | Là hàng đợi việc duy nhất; cần thu gọn placeholder và thêm tuổi backlog |
| `orders` + alias `queue` | **Gộp canonical** (giữ alias redirect) | Hai URL cùng panel, khác tab mặc định; chỉ nên 1 đường vào + `?view=` |
| `users` + alias `customers` | **Giữ canonical `users`**, alias redirect | Đã canonical hoá; chỉ còn lỗi alias mount trùng |
| Tab "Trạm xưởng & đội máy" (trong Orders) | **Bỏ hoặc nối dữ liệu** | Store rỗng vĩnh viễn ⇒ tab luôn empty; trùng mục `partners`/`machines` |
| Khối "Gợi ý điều phối" (Dispatcher) | **Bỏ tạm** | Không thể render (store rỗng); giữ lại gây code chết |
| Khối "Cơ Cấu Chi Phí Inkiri" (Overview) | **Gộp vào card nhỏ / hạ ưu tiên** | Chỉ 1 câu "chưa có ledger", chiếm khối lớn |
| Tab "Báo Giá Lô Lớn (RFQ)" + KPI RFQ/NDA-chờ | **Ẩn** | Không có nguồn dữ liệu, đã ghi rõ thiếu |
| Thêm (UI-only) | **Queue tuổi backlog + deep-link đơn; bulk duyệt KYC; export CSV DataTable; filter vào URL** | Dùng dữ liệu đã nạp, giảm click/bỏ sót |
| Thêm (DB-later) | **QC/ghi chú đơn có bảng; gán máy; hoàn một phần** | Cần cột/bảng mới, ngoài audit |

---

## 6. NOT RUN / UNKNOWN
- **NOT RUN:** browser 390/768/1440 cho 3 mục + 2 alias (không có dev server/live auth trong phiên này); Esc/focus trap của `Modal`; toast thực tế; realtime merge.
- **NOT RUN:** đo RLS live cho `orders`/`customer_profiles`/`user_profiles` dưới role admin thật (panel giả định RLS admin-all; chưa verify trên DB).
- **UNKNOWN:** `OrderService.confirmManualPayment` phía server có kiểm `amount` với tổng đơn ở nơi khác (RPC/trigger) không — chỉ đọc client service, chưa đọc DDL `orders` payment trigger; kết luận G1-ORD-06 dừng ở "client không kiểm + service nhận amount".
- **UNKNOWN:** `AdminOrderDetailPanel` refund chỉ hiện khi `paymentStatus==='paid'`; chưa xác nhận đơn `awaiting_payment` có nút hoàn ở nơi khác không.

## 7. Coverage
- **Nav items: 3/3** (overview, orders, users) + **alias: 2/2** (`queue`, `customers`) trong phạm vi nhóm 1.
- **Tab/view: 7** (Overview 1; Orders 3; Customers 4, trong đó RFQ disabled).
- **Modal/dialog: 5** (order detail, refund, NDA profile, KYC review, promote confirm).
- **Findings: 30** (OVW 8 · ORD 12 · CUS 10) — P1: 13 · P2: 17; tag UI-only 25 · data-now 2 · DB-later 3.
