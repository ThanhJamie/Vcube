<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->
> **Snapshot lịch sử (audit Admin 2026-11-16/17).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Kế hoạch hiện hành: [W0](../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md). Không sửa số đo lịch sử.

# FINDINGS — register admin `/admin` (sau dedupe)

<!-- doc-meta: status=draft; verified=2026-11-17; owner=vcube-admin-ux; scope=synthesis A3 (read-only) -->

- **Đầu vào:** `INVENTORY.md` (120 findings: 4 P0 / 54 P1 / 62 P2) · `inventory/01..04*.md` ·
  `IA-TARGET.md` (5 nhóm / 12 mục) · `PLAN.md` §3/§6 · **`QA.md`** (A4: 13 row `QA-A4-*`, 3 ID mới).
- **Số cuối (sau QA):** **120 unique** = 4 P0 / 51 P1 / 65 P2 · 91 UI-only / 22 data-now / 7 DB-later.
  Xem §0.1 (map QA→register) và §0.2 (claim bị bác bỏ/làm yếu).
- **Không sửa source/DB; không commit.** `file:line` trích từ inventory (baseline HEAD `261d429` + working tree dirty).
- **Nhãn:** **FACT ✔** = đọc trực tiếp source hôm nay (ở phiên này hoặc ở merge INVENTORY) · **INFERENCE** = suy từ
  file inventory, chưa mở lại · **NOT RUN** = chưa đo browser/live DB. Browser mock không phải bằng chứng runtime.
- **Shorthand đường dẫn** (gốc `src/frontend/`): `Group0..Group5:` = `components/admin/groups/GroupN*.tsx` ·
  `g1:` = `components/admin/groups/group1/` · `pricing:` = `components/admin/pricing/` ·
  `orders:` = `components/admin/orders/` · còn lại = `components/admin/<file>` (trừ khi ghi `hooks/`,
  `stores/`, `backend/`, `ui/`, `routes/`).

---

## 0. Dedupe — số cuối

**3 cặp trùng root cause** (INVENTORY §6) đã gộp, giữ ID có evidence rộng hơn:

| Gộp | Giữ | Lý do gộp (1 dòng) | Sev |
|---|---|---|---|
| `G3-UX-04` → | **MC-05** | Cùng cơ chế: handler trả `WriteResult` nhưng prop khai `void` ⇒ toast trước commit; MC-05 đã phủ cả `PricingConfigPanel` lẫn `AccessoriesManager`. | P1 |
| `G3-IA-03` → | **MC-04** | Cùng call site `useCatalogData.ts:325-336`: editor `printer_fleet` thứ hai ghi fire-and-forget; fix = **một** editor + trả kết quả. | P1 |
| `G3-IA-02` → | **MC-13** | Cùng root cause "1 panel / nhiều mục nav": MC-13 đã gồm 5 mục `PricingConfigPanel` **và** 3 lối vào tồn kho (tab 5 pricing). | P1 |

**Không gộp thêm (ruling):** `MC-13 ↔ G3-IA-04` chỉ chồng phần "3 nhãn/1 màn" nhưng **fix khác nhau**
(nav merge vs một nguồn nhãn tab) ⇒ giữ riêng. Nếu owner muốn gộp nhãn thì unique = 116 (trước QA);
mặc định **117** sau dedupe, **120** sau 3 ID QA-only.

| Chỉ số | Gốc | Sau dedupe | Sau QA | Ghi chú |
|---|---:|---:|---:|---|
| Findings | 120 | **117** | **120** | 120 − 3 + 3 (QA-only) |
| P0 | 4 | **4** | **4** | DP-01, PP-01, PP-02, MC-01 — đều `data-now` |
| P1 | 54 | **51** | **51** | 3 cặp gộp đều P1 ⇒ −3; QA không thêm P1 |
| P2 | 62 | **62** | **65** | + IA-01, UX-01, UX-02 |
| Tag UI-only / data-now / DB-later | 91 / 22 / 7 | **88 / 22 / 7** | **91 / 22 / 7** | 3 cặp gộp UI-only; 3 ID QA cũng UI-only |

### 0.1 QA A4 → register (13 row, không double-count)

`QA.md` §5 có 13 row; **10 row map vào ID có sẵn** (phủ 12 ID), **3 row thành ID mới**, **0 row bị bỏ**.
`QA-A4-05` là 1 row nhưng phủ 2 finding (KYC + NDA) vì fix khác bề mặt.

| QA | Sev | Register | Fact QA thêm |
|---|---|---|---|
| QA-A4-01 | P0 | MC-01 | Điền đủ 4 ô tự nhập vẫn thiếu 3 tham số legacy (disabled + rỗng); kết quả `—`; **nút sao chép vẫn bật** ⇒ copy bản toàn `—` |
| QA-A4-02 | P1 | G1-ORD-01 | `demo-order-03` đã gán vẫn badge “Chưa phân bổ”; counter “2” ≠ **3** card |
| QA-A4-03 | P1 | G3-IA-01 | `/admin/partners` mặc định tab **“Đối Tác (DB)”**; danh sách duyệt chỉ vào bằng tab “Danh Sách Xưởng”, không có đường từ sidebar |
| QA-A4-04 | P0 | DP-01 | Lọc “Chờ duyệt” chỉ còn “Cấu Hình” |
| QA-A4-05 | P1 | **G1-CUS-02 + G1-CUS-03** | Duyệt KYC 1 click không confirm; Thu hồi NDA cũng không |
| QA-A4-06 | P1 | PP-05 | Badge **7** (tổng) vs **1** `under review`; không chip “Chờ duyệt” |
| QA-A4-07 | P1 | MC-13 | Cùng panel 4 mục nav; **0/5 route có `?tab=`**; breadcrumb nhóm khác nhau |
| QA-A4-08 | P1 | MC-14 | Runtime: `catalog` mở `/admin/materials` → tab 1 có **55 input + 2 nút Lưu bật** |
| QA-A4-09 | P2 | PP-12 (+MC-23) | 390: products 1299/356 · partners 1217/354 · inventory 1205/354 · hardware 1360/356 · pricing 600/306 |
| QA-A4-10 | P2 | **UX-01 (mới)** | 32 nút/chip 31–34px ở 390 trên 5 mục |
| QA-A4-11 | P2 | **UX-02 (mới)** | 4 bảng vẫn cuộn ở **1440**; cột “Thao tác” bị cắt |
| QA-A4-12 | P2 | G1-ORD-04 | Nhãn “3 jobs” (tiếng Anh) trong UI VI-only, cùng gốc trộn đơn vị |
| QA-A4-13 | P2 | **IA-01 (mới)** | Mục disabled chiếm 1 dòng nav của `full`/`finance` (17 dòng, 16 dùng được) |

### 0.2 Claim bị bác bỏ / làm yếu (QA)

| ID | Trước | Sau QA | Xử lý |
|---|---|---|---|
| 01 §0 subrole | `ops`=overview/orders, `catalog`=overview, `finance`=overview/orders | **BÁC BỎ** — `roles.ts:46-51` ✔ + runtime: `ops` +partners/machines/inventory; `catalog` +products/designers/materials/hardware; `finance` +pricing/quote-calc/audit-log | MC-14 là bản đúng; inventory 01 §0 chỉ đúng trong 3 mục của nó |
| G1-ORD-05 | UI “tưởng đã ghi QC” | **Làm yếu**: nút **disabled** + “admin chỉ đọc” | Rủi ro còn lại = dead handler RAM (`Group5:1242-1335`); fix = gỡ nhánh chết, giữ P2 DB-later cho model QC |
| PP-18 | Empty luôn “lọc không khớp” | **Đúng một nửa**: nhánh lọc đúng; nhánh nguồn rỗng **NOT RUN** | Chỉ sửa nhánh `products.length===0` |
| MC-23 | Bảng cuộn <768 (INFERENCE) | **FACT ở 390**, và cuộn cả ở **1440** | Tách UX-02 cho desktop; MC-23 giữ phạm vi mobile |
| G1-ORD-07 | “Live bấm rồi mới biết” | Mock **ẩn** nút hoàn tiền với đơn chưa trả; gate live **NOT RUN** | Giữ P2; acceptance phải chạy `fullRefundGate` |
| QA “0 lệch nhãn” | — | Đúng phạm vi nav↔breadcrumb↔h1 | Không phủ nhãn tab/panel ⇒ G3-IA-04/MC-13 vẫn đứng |

**Điểm đã kiểm lại trong phiên này (FACT ✔, ngoài 6 điểm của INVENTORY):** `useCatalogData.ts:45-46,422-470`
(contract `Promise<void>`, rollback + toast, **không** reject ⇒ PP-01/PP-02 còn nguyên dù panel đã `await` trong
`try/catch`) · `useCatalogData.ts:325-336` (MC-04 fire-and-forget) · `PricingConfigPanel.tsx:53,655,672`
(prop `void`, toast ngay — MC-05) · `PricingConfigPanel.tsx:978` (block 972-981) + `WorkshopEstimatorBOM.tsx:123-131`
(MC-01: estimator ăn `formulaForm`) · `useDesignerAdminStore.ts:326-335` + `Group2:379-392`
(chỉ ghi royalty/badge ⇒ DP-01).

---

## 1. Register (120 finding, theo nav đích)

### 1.1 Cross-nav / IA (7)

| ID | Nav đích | Sev | Tag | Impact (thiệt hại) | Evidence | Fix (keep/merge/remove/add/fix · S/M/L) |
|---|---|---|---|---|---|---|
| G3-IA-01 | Đối tác & máy in | P1 | UI-only | Nav "Xưởng in đối tác" mở tab đối tác; hàng đợi duyệt `workshop_profiles` không có đường vào từ sidebar ⇒ bỏ sót xưởng chờ duyệt | `AdminSidebar.tsx:46-54,98` · `Group1:56-64` · `AdminDashboardView.tsx:184-192` | fix S: tab mặc định theo IA-TARGET; chỗ ở hàng đợi xưởng = quyết định owner (BACKLOG R2) |
| MC-13 | Nav (cross) | P1 | UI-only | 5 mục nav → 1 `PricingConfigPanel`; 3 lối vào tồn kho; banner "DANH MỤC & ĐỊNH GIÁ" là nhãn thứ 3 ⇒ 3 nhãn/1 màn, dễ sửa nhầm bảng | `AdminSidebar.tsx:97-116` · `AdminDashboardView.tsx:76-87,388-417,473-487` · `Group4:37-44` · `pricing/PricingHeader.tsx:163-212` | merge M: 3 gộp IA-TARGET + gỡ 5–7 sub-tab trùng (điều kiện, không phải việc phụ) |
| MC-14 | Nav (subrole) | P1 | UI-only | Gate theo section: `catalog` mở materials rồi sửa công thức giá; `finance` sửa nhựa/máy in ⇒ mô phỏng quyền sai | `backend/marketplace/mock/roles.ts:46-51` · `AdminDashboardView.tsx:211-212` · `PricingConfigPanel.tsx:938-956` | fix S: gate (section, tab) + nhãn "chỉ mô phỏng"; role thật = DB-later |
| G3-IA-04 | Nav ↔ tab | P2 | UI-only | 4 cặp nhãn lệch: "Kho xưởng"≠"Kho vật liệu", "Máy in nền tảng"≠"Đội Máy", "Kho catalog"≠"Bảng giá…", "Nhà thiết kế & bản quyền"≠h2 panel | `AdminSidebar.tsx:99-102` · `AdminDashboardView.tsx:476` · `pricing/PricingHeader.tsx:14-18` · `g1:Group1Header.tsx:35-73` | fix S: tab đọc nhãn từ `ADMIN_NAV_LAYOUT`; panel bỏ banner tự đặt |
| G3-IA-05 | Nav ↔ tab | P2 | UI-only | Tab nội bộ không vào URL + jargon "(DB)", "Tồn Kho Nhựa" ⇒ không share được tab | `g1:Group1Header.tsx:26-79` | fix S: `?tab=` + bỏ "(DB)" |
| MC-23 | Nav/mobile | P2 | UI-only | Bảng cuộn ngang <768; tab segmented 4–6 không affordance; nhãn sidebar dài | `ui/DataTable.tsx:20-30` · `AdminSeoPanel.tsx:137-193` · `AdminStorefrontPanel.tsx:186-270` · `AdminSidebar.tsx:100-124` | fix M: card ≤768 + scroll hint. **FACT ở 390** (QA-A4-09: 5 mục cuộn) — hết INFERENCE/NOT RUN; desktop 1440 = UX-02 |
| IA-01 | Nav (cross) | P2 | UI-only | Mục disabled “Đối soát (sắp có)” vẫn chiếm 1 dòng nav của `full`/`finance` (17 dòng, 16 dùng được) ⇒ đọc thành “finance có màn đối soát”; không route, không panel | `AdminSidebar.tsx:10-12,110-115,151-155` · QA `§1` | remove XS: xoá `ADMIN_NAV_PLACEHOLDER_ID` + nhánh `finance` + type; DB-later ở `IA-TARGET` §7 |

### 1.2 Tổng quan (8)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| G1-OVW-01 | Tổng quan | P1 | UI-only | Chọn kỳ chỉ đổi 1 KPI; 4 queue + 3 KPI bỏ qua kỳ ⇒ hiểu sai "hôm nay có gì" | `Group0:272-288,123,381-392` | fix S: ẩn kỳ, hoặc scope theo `order.date` |
| G1-OVW-02 | Tổng quan | P1 | UI-only | CTA cảnh báo "chờ thanh toán" dựng URL mới: mất mã đơn + mất `?queue=` ⇒ 3+ click, dễ xác nhận nhầm | `Group0:212-223,515-521` · `AdminDashboardView.tsx:214-223` | fix S: mang `orderId` + `?queue=awaiting-payment` |
| G1-OVW-03 | Tổng quan | P1 | UI-only | Card queue chỉ có count/description: không tuổi backlog, owner, đơn đại diện ⇒ không biết việc nào gấp | `Group0:322-361` · `lib/adminQueues.ts:78-83` | add S: "cũ nhất N ngày" + 1–2 mã đơn (từ `orderIds` đã có) |
| G1-OVW-04 | Tổng quan | P1 | UI-only | `products=[]` luôn hiện "Chưa có sản phẩm nào" dù catalog đang tải/lỗi (không nhận loading/error) | `Group0:642-653` · `AdminDashboardView.tsx:336-344` | fix S: truyền 2 prop vốn đã có |
| G1-OVW-05 | Tổng quan | P2 | UI-only | Threshold `null` + stock 0 vẫn tính "dưới ngưỡng" ⇒ cảnh báo kho giả | `Group0:108-110` vs `AdminDashboardView.tsx:259-261` | fix S: dùng `typeof number` như AdminDashboardView |
| G1-OVW-06 | Tổng quan | P2 | UI-only | KPI "Đang chế tác" không loại `completed/cancelled` ⇒ số việc phồng | `Group0:94-96` | fix S: thêm `!isOpenOrder` |
| G1-OVW-07 | Tổng quan | P2 | UI-only | Lỗi tải đơn chỉ đổi sang `—`, không nút thử lại ⇒ kẹt màn | `Group0:150-155,349-353` | fix S: "Thử lại" gọi `loadOrders` |
| G1-OVW-08 | Tổng quan | P2 | UI-only | Với `support`, 3 CTA (kho/máy/giá) luôn bị chặn, chỉ toast ⇒ nút chết | `Group0:407-417,558-562` · `roles.ts:46-51` | fix S: ẩn/disable theo `isMockAdminSectionAllowed` |

### 1.3 Đơn hàng & điều phối (12)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| G1-ORD-01 | Đơn hàng | P1 | UI-only | Dispatcher không lọc đơn đã gán; **mọi** thẻ in cứng "Chưa phân bổ" ⇒ phân bổ lại/ghi đè xưởng đã gán | `Group5:273-287,380,881-901,979-981` | fix S: lọc `assignedWorkshopId==null` hoặc render nhãn theo dữ liệu |
| G1-ORD-02 | Đơn hàng | P1 | data-now | Store `workshops` luôn `[]` ⇒ khối "Gợi ý điều phối" không bao giờ render; tab đội máy luôn báo "chưa có xưởng" | `Group5:203-222,955-956,1023-1027` · `stores/useProductionStore.ts:309,350-400` · `orders/ProductionFleetTab.tsx:32-47` | fix M: dựng node trạm từ `workshopPartners` (đã có) hoặc remove khối + tab |
| G1-ORD-03 | Đơn hàng | P1 | UI-only | Select trạm chỉ có "Tất cả trạm MES" ⇒ không lọc được khi >1 xưởng | `Group5:600-612` · `useProductionStore.ts:309` | fix S: render từ `workshopOptions` |
| G1-ORD-04 | Đơn hàng | P1 | UI-only | "Đang Chạy Máy: N máy in" thực chất đếm **đơn** nấc printing; trộn `jobs`/`đơn`/`máy in` | `Group5:379,459,467-469` | fix S: "Đơn đang in", bỏ "jobs"/"máy in" |
| G1-ORD-05 | Đơn hàng | P2 | DB-later | "Xác nhận QC Đạt" chỉ patch state RAM; reload mất, không cột DB ⇒ tưởng đã ghi QC | `Group5:1242-1335` | DB-later: `order_qc`; trước mắt đổi nhãn "Ghi tạm (không lưu)" |
| G1-ORD-06 | Đơn hàng | P1 | data-now | Xác nhận tiền chỉ validate `>0`; service nhận amount tuỳ ý rồi đánh dấu PAID ⇒ thu thiếu vẫn "đã thanh toán" | `orders/AdminOrderDetailPanel.tsx:131-137,464-468` · `orderService.ts:430-431,483-492` | fix S: chặn/lý do khi `amount !== total`; server chưa xác minh (UNKNOWN) |
| G1-ORD-07 | Đơn hàng | P2 | UI-only | Điều kiện hoàn tiền chỉ tính ở mock; live bấm rồi mới biết bị chặn | `AdminOrderDetailPanel.tsx:401-405,239,426` | fix S: hiện nhãn "hoàn toàn bộ" + điều kiện trước khi bấm |
| G1-ORD-08 | Đơn hàng | P2 | data-now | Panel tự fetch, badge sidebar lấy prop App ⇒ badge ≠ số trong danh sách | `Group5:166-196` · `AdminDashboardView.tsx:253,281-289` | fix S: một nguồn/realtime chung |
| G1-ORD-09 | Đơn hàng | P2 | UI-only | "Lùi 1 nấc" 1 click, không lý do, không audit ⇒ sai nấc khó truy vết | `Group5:296-343,826-839` | fix S: confirm nhẹ + `orders.notes` (cột đã có) |
| G1-ORD-10 | Đơn hàng | P2 | UI-only | Không chọn nhiều/export/saved view; filter không vào URL, rời tab reset (`keepAlive:false`) | `Group5:953-1138` · `ui/DataTable.tsx:130-142` | add M: filter→URL + bulk phân bổ |
| G1-ORD-11 | Đơn hàng | P2 | DB-later | `assigned_printer_id` luôn null, Fleet tab không có máy thật ⇒ UI hứa "gán máy" | `Group5:105-116,776-781` · `useProductionStore.ts:161-162` | remove cột / DB-later gán máy |
| G1-ORD-12 | Đơn hàng | P2 | UI-only | Mọi `handleSelectSection` dựng URL mới ⇒ mất `?queue=` | `AdminDashboardView.tsx:214-223,241-245` · `Group5:633-641` | fix S: giữ `search` khi đổi section không liên quan |

### 1.4 Khách hàng (10)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| G1-CUS-01 | Khách hàng | P1 | UI-only | Lỗi đọc KYC chỉ toast ⇒ EmptyState "Chưa có hồ sơ KYC nào" = 0 giả, bỏ sót hồ sơ | `Group3:129-143,1095-1110` | fix S: `kycError` + banner + "Thử lại" |
| G1-CUS-02 | Khách hàng | P1 | UI-only | "Duyệt" 1 click không confirm; lý do từ chối không bắt buộc; reason không reset khi mở hồ sơ khác | `Group3:188-208,466-481,1166-1206` | fix S: ConfirmDialog + reset + validate lý do |
| G1-CUS-03 | Khách hàng | P1 | UI-only | "Thu Hồi NDA" ghi DB ngay, xoá `nda_signed_at`, không confirm ⇒ mất mốc pháp lý | `Group3:328-350,383-406,856-866` · `stores/useCustomerAdminStore.ts:241-246` | fix S: ConfirmDialog nêu rõ mất ngày ký |
| G1-CUS-04 | Khách hàng | P1 | UI-only | Tab NDA render `displayRows` ⇒ bỏ qua filter loại/NDA/search, tưởng đang lọc | `Group3:300-315,934-941` | fix S: dùng `filteredCustomers` hoặc nói rõ "chưa lọc" |
| G1-CUS-05 | Khách hàng | P2 | UI-only | Tab RFQ disabled vĩnh viễn + 2 KPI luôn `—` chiếm chỗ | `Group3:532-541,590-604,947-968` | remove tới khi có bảng |
| G1-CUS-06 | Khách hàng | P2 | UI-only | `billing_email`/`preferred_payment_method`/`default_shipping_address` không có trong baseline ⇒ luôn `—` | `Group3:791-812` · `useCustomerAdminStore.ts:34-46` | remove 3 dòng |
| G1-CUS-07 | Khách hàng | P2 | UI-only | `users`+`customers` cùng element, `keepAlive` mặc định ⇒ 2 instance, 2× `getUsers`, 2 bộ modal | `AdminDashboardView.tsx:375-386,464-465` · `DashboardTabs.tsx:99-102` | fix S: `keepAlive:false` cho alias |
| G1-CUS-08 | Khách hàng | P2 | UI-only | Không bulk duyệt KYC/ghi NDA, không export; DataTable đã hỗ trợ `selectable` | `Group3:934-941,1112-1126` · `ui/DataTable.tsx:130-142` | add M: bulk KYC + export CSV |
| G1-CUS-09 | Khách hàng | P2 | DB-later | "Tổng chi tiêu" là số dẫn xuất từ `user_profiles`, đứng cạnh KPI thật | `Group3:317-322,606-619` | fix S: nhãn "tạm tính, chưa đối soát"; đối soát = DB-later |
| G1-CUS-10 | Khách hàng | P2 | UI-only | Confirm promote không nêu designer có dashboard/quyền publish; không có đường hạ quyền | `Group3:261-298,1211-1227` | fix S: 1 câu hệ quả; thu hồi = DB-later |

### 1.5 Nhà thiết kế (12)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| DP-01 | Nhà thiết kế | **P0** | data-now | Không có action duyệt/từ chối ⇒ hồ sơ `Pending` kẹt vĩnh viễn; cột `verified_status` có, store chỉ ghi royalty/badge | `Group2:379-392,143-148` · `stores/useDesignerAdminStore.ts:147-150,326-335` ✔ | add S: patch `verified_status` + nút Duyệt/Từ chối (+ lý do) + chip "Chờ duyệt" |
| DP-02 | Nhà thiết kế | P1 | data-now | RPC `admin_get_designer_payout` có nhưng 0 call site ⇒ admin không thấy bank/MST để chi trả | `useDesignerAdminStore.ts:357-375` · `Group2:39-51` | add S: khối "Nhận tiền" read-only khi mở modal |
| DP-03 | Nhà thiết kế | P1 | UI-only | 4/6 KPI luôn `—` (thiếu `badge_tier`, "Chờ Quyết Toán" hardcode) ⇒ chiếm đầu màn | `Group2:294-315,329-335` | remove: còn 2 card + 1 dòng cảnh báo |
| DP-04 | Nhà thiết kế | P2 | UI-only | Khối "Bank info" render cột đã drop (`designer_payout_info` tách ra) ⇒ nhãn gợi ý có bank | `Group2:579-589` · `useDesignerAdminStore.ts:59-64,211-215` | remove nhánh bank/tax; payout = DP-02 |
| DP-05 | Nhà thiết kế | P2 | UI-only | "Thăng Hạng Nhanh" PATCH ngay, không confirm/audit (đang ẩn vì thiếu cột) | `Group2:178-195,598-606` | remove nút; đổi hạng qua modal |
| DP-06 | Nhà thiết kế | P2 | UI-only | 3 tab là state local ⇒ refresh/share mất tab | `Group2:36,242-276` | fix S: `?tab=` |
| DP-07 | Nhà thiết kế | P2 | UI-only | Grid 1–2 cột, không sort/pagination/selection ⇒ 20+ designer phải cuộn | `Group2:478-613` | fix M: DataTable hoặc sort + "xem thêm" |
| DP-08 | Nhà thiết kế | P2 | UI-only | `header: 'total_sales'` lộ enum; "Hoa Hồng **Đã Trả**" cho `total_royalties_earned` (≠ đã trả) | `Group2:217,569-575` | fix S: "Doanh số/Hoa hồng ghi nhận" |
| DP-09 | Nhà thiết kế | P2 | UI-only | Store gọi `supabase` trực tiếp, bỏ lớp service | `useDesignerAdminStore.ts:2,270-273` | fix M: đưa vào `database.ts`/service |
| DP-10 | Nhà thiết kế | P2 | UI-only | Tab là `<button>` trơn, không `role=tab`/`aria-selected` | `Group2:242-276` | fix S: semantics tab |
| DP-11 | Nhà thiết kế | P2 | UI-only | Không link hồ sơ → sản phẩm của tác giả | `Group2:592-608` · `AdminProductsPanel.tsx:76-78` | add S: `/admin/products?designer=<id>` + filter |
| X-01 | Nhà thiết kế | P2 | UI-only | Panel h2 "Quản Trị Nhà Thiết Kế & Bản Quyền" ≠ nhãn nav | `Group2:230-232` · `AdminSidebar.tsx:91` | remove h2 trùng / dùng nhãn nav |

### 1.6 Sản phẩm & catalog (18)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| PP-01 | Sản phẩm | **P0** | data-now | Toast "Đã cập nhật" + đóng modal dù DB rollback: handler `Promise<void>` không reject | `AdminProductsPanel.tsx:278-285` · `hooks/useCatalogData.ts:45-46,422-470` ✔ | fix S: trả `WriteResult`/throw; panel toast chỉ khi success |
| PP-02 | Sản phẩm | **P0** | data-now | Toast "Đã xóa" sau rollback ⇒ sản phẩm còn nhưng tưởng mất | `AdminProductsPanel.tsx:366-371` · `useCatalogData.ts:499-507` | fix S: cùng hợp đồng PP-01 |
| PP-03 | Sản phẩm | P1 | UI-only | 2 toast cho 1 hành động (hook + panel) | `useCatalogData.ts:418,469,506` · `AdminProductsPanel.tsx:213,284,370` | fix S: toast chỉ ở panel |
| PP-04 | Sản phẩm | P1 | UI-only | Không `isSaving` ⇒ double-click tạo 2 listing | `AdminProductsPanel.tsx:151-216` · `AdminProductEditorForm.tsx:388-395` | fix S: disable nút trong `await` |
| PP-05 | Sản phẩm | P1 | data-now | Không filter trạng thái; badge đếm **tổng** catalog chứ không phải "chờ duyệt" | `AdminProductsPanel.tsx:76-78,294-300,395-432` · `AdminSidebar.tsx:129-145` | add S: chip trạng thái + badge "chờ duyệt" |
| PP-06 | Sản phẩm | P1 | UI-only | Chặn tạo cả khi `status=draft` nếu thiếu URL ảnh ⇒ phải bịa URL | `AdminProductsPanel.tsx:162-168` | fix S: chỉ bắt ảnh khi target `published` |
| PP-07 | Sản phẩm | P1 | UI-only | Chỉ hard delete; `archived` có trong lib nhưng không có UI ⇒ mất listing/ảnh hưởng quyền tải | `AdminProductsPanel.tsx:348-373` · `lib/productStatus.ts:131-136` | fix S: mặc định "Lưu trữ"; delete khi chưa từng bán |
| PP-08 | Sản phẩm | P1 | data-now | 4 trường tệp số (`cadFileUrl/format/size/thumbnail`) không render/sửa ⇒ publish bị chặn mà không thấy đường sửa | `AdminProductsPanel.tsx:110-137` · `AdminProductEditorForm.tsx:242-271` | add M: khối "Tệp số" read-only |
| PP-09 | Sản phẩm | P1 | data-now | Gán designer bằng ô text UUID ⇒ gõ sai = publish chặn/gán nhầm tác giả | `AdminProductEditorForm.tsx:356-370` | add S: picker từ `designer_profiles` |
| PP-10 | Sản phẩm | P2 | UI-only | Publish = select commit 1 chạm, không undo, target 40px | `adminProductColumns.tsx:136-172,159` | fix S: confirm draft→published + `h-11` |
| PP-11 | Sản phẩm | P2 | UI-only | Không bulk (DataTable đã hỗ trợ) ⇒ gỡ/publish 10 mẫu = 10 lần | `AdminProductsPanel.tsx:467-493` · `ui/DataTable.tsx:258-267` | add M: bulk Publish/Archive/Delete |
| PP-12 | Sản phẩm | P2 | UI-only | DataTable không có card mode ⇒ 390 phải kéo ngang 8 cột | `AdminProductsPanel.tsx:467-493` · `ui/DataTable.tsx:601` | fix M: card ≤640px cho 4 cột chính |
| PP-13 | Sản phẩm | P2 | UI-only | Backdrop/Esc đóng modal không guard dirty ⇒ mất bản nháp | `ui/Modal.tsx:167` · `AdminProductsPanel.tsx:500-520` | fix S: chặn khi dirty + ConfirmDialog |
| PP-14 | Sản phẩm | P2 | UI-only | `tags/supportedMaterials/colors/thumbnailUrl` có trong type, form không có ⇒ không sửa được metadata storefront | `types/index.ts:25-33,43` · `AdminProductEditorForm.tsx:156-371` | add M: 3 trường (schema đã có) |
| PP-15 | Sản phẩm | P2 | UI-only | Không page header/đếm ⇒ không biết còn bao nhiêu sau lọc | `AdminProductsPanel.tsx:346-443` · `AdminDashboardView.tsx:560` | add S: header "n mục (x chờ duyệt)" |
| PP-16 | Sản phẩm | P2 | UI-only | `CATEGORIES` là hằng FE (`@/data/mockData`) ⇒ taxonomy dễ lệch storefront | `AdminProductsPanel.tsx:3,407` · `AdminProductEditorForm.tsx:22,189` | fix S: ghi nguồn; bảng danh mục = DB-later |
| PP-17 | Sản phẩm | P2 | DB-later | Không vết ai publish/đổi giá | `AdminAuditLogPanel` chỉ `setting_audit` (MC-15) · **INFERENCE**: 0 call site audit trong luồng `saveProduct`/publish | DB-later: audit chung |
| PP-18 | Sản phẩm | P2 | UI-only | Empty state luôn "lọc không khớp" ⇒ catalog rỗng bị đọc là còn dữ liệu | `AdminProductsPanel.tsx:486-492` | fix S: rẽ nhánh `products.length===0` |

### 1.7 Đối tác & máy in (15)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| G3-UX-01 | Đối tác | P1 | UI-only | "Đình Chỉ" xưởng ghi DB ngay, không confirm/lý do/audit ⇒ dừng nhầm đối tác đang chạy đơn | `g1:WorkshopsTab.tsx:247-254` · `Group1:362-379` | fix S: ConfirmDialog + ô lý do |
| G3-UX-02 | Đối tác | P1 | UI-only | Lưu đối tác: set state **trước** DB, lỗi không rollback ⇒ màn hình giữ dữ liệu chưa lưu | `Group1:221-235` | fix S: chờ `WriteResult` rồi set state |
| G3-UX-03 | Đối tác | P1 | UI-only | Lỗi tải chỉ toast; bảng rỗng hiện "chưa có đối tác" ⇒ tưởng mất mạng lưới | `Group1:184-196` · `g1:PartnersTab.tsx:39-55` | fix S: `partnersError` + banner + retry |
| MC-04 | Đối tác (Máy in) | P1 | UI-only | Editor máy in thứ 2 ghi fire-and-forget, không toast/rollback ⇒ máy "đã đổi" nhưng không lưu; 2 chuẩn trạng thái | `useCatalogData.ts:325-336` ✔ · `PricingConfigPanel.tsx:788-811` · `g1:FleetTab.tsx:216-238` | fix S: **một** editor (FleetTab) + trả kết quả; gỡ sub-tab 3 pricing |
| G3-FEAT-01 | Đối tác | P1 | data-now | `partner_id` có sẵn nhưng không hiện/không set ⇒ không biết đối tác nào đã onboard, dễ trùng bản ghi | `20260901_baseline_schema.sql:926` · `stores/useWorkshopAdminStore.ts:201-224` · `g1:PartnersTab.tsx:57-72` | add M: cột "Hồ sơ xưởng" + set khi tạo |
| G3-FEAT-02 | Đối tác | P1 | UI-only | KPI không bấm được, không bulk, không tuổi chờ ⇒ 10 xưởng = 10 lần bấm | `g1:WorkshopsTab.tsx:134-272` · `g1:Group1Kpi.tsx:21-29` | add S: KPI→filter + checkbox + "Duyệt đã chọn" |
| G3-FEAT-03 | Đối tác | P1 | data-now | "Xem Đội Máy" mở `printer_fleet` toàn hệ thống; `workshop_machines` không có UI ⇒ chẩn đoán sai xưởng thiếu máy | `g1:WorkshopsTab.tsx:236-246` · `g1:group1Shared.ts:8-12` · `20261010_harden_rls.sql:762-768` | add M: tab "Máy của xưởng" theo `workshop_id` |
| G3-FEAT-04 | Đối tác | P1 | data-now | Không UI sửa/xoá xưởng; `updateWorkshop` chỉ RAM ⇒ sai địa chỉ phải tạo lại | `Group1:274-283,389-423` · `useWorkshopAdminStore.ts:236-245` | add M: modal sửa ghi `workshop_profiles` |
| G3-FEAT-08 | Đối tác | P1 | data-now | Form cho sửa người phụ trách/máy rảnh/queue nhưng `saveWorkshopPartner` bỏ qua; `activePrintersCount` ghi vào `active_jobs_count` | `g1:PartnersTab.tsx:146-223` · `database.ts:852-877` · `mappers.ts:568-572` | fix S: ghi đủ cột hoặc bỏ field; đổi nhãn theo cột thật |
| G3-UX-15 | Đối tác | P2 | UI-only | Mapper null→0 ⇒ "0h hàng đợi"/"0/0 máy" là khẳng định sai | `Group1:597-608` · `mappers.ts:568-573` | fix S: `number \| null` + `—` |
| G3-UX-17 | Đối tác | P2 | UI-only | Mock vẫn gọi Supabase cho workshops/partners/fleet ⇒ demo trông "hỏng" | `useWorkshopAdminStore.ts:150-233` · `Group1:118-200` | fix S: fixture/empty có nhãn demo |
| G3-UX-18 | Đối tác | P2 | UI-only | Tab Group1 chỉ `<button>` + class, thiếu `role/aria-selected` | `g1:Group1Header.tsx:26-79` | fix S: semantics tab |
| G3-UX-19 | Máy in | P2 | UI-only | "Đặt Bận (Printing)" tạo trạng thái in không có job ⇒ KPI công suất sai | `g1:FleetTab.tsx:216-226` | fix S: disable tới khi có dispatcher / ghi "thủ công" |
| G3-UX-20 | Đối tác | P2 | UI-only | Đối tác mới prefill `['FDM','SLA']` = năng lực admin chưa xác nhận | `Group1:202-219` | fix XS: default `[]` |
| G3-FEAT-09 | Máy in | P2 | data-now | Form tạo máy luôn ghi `null` khổ in/model/nozzle dù cột tồn tại ⇒ không tính build volume/cost | `Group1:432-447` · `g1:Group1Modals.tsx:185-254` | add S: 3 ô nullable |

### 1.8 Kho vận (16)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| MC-05 | Kho vận | P1 | UI-only | Toast "Đã thêm/cập nhật" phát **trước** DB; prop khai `void` ⇒ lỗi vẫn đóng modal; mock ra 2 toast mâu thuẫn | `PricingConfigPanel.tsx:53,655,672` ✔ · `accessories/AccessoriesManager.tsx:111-177` · `useCatalogData.ts:284-330` | fix S: await kết quả, chỉ toast khi success |
| G3-UX-05 | Kho vận | P1 | UI-only | Không nhận loading/error ⇒ KPI `0 ₫`/`0 món` hiện như số đo thật khi chưa tải | `AdminDashboardView.tsx:473-487` · `WarehouseInventoryPanel.tsx:55-73,405-470` · `AccessoriesManager.tsx:39-43,473-485` | fix M: truyền `materialsLoading/error`, skeleton + retry |
| G3-UX-13 | Kho vận | P1 | data-now | Lỗi đọc catalog chỉ `console.warn` ⇒ vùng trắng "(0)", không phân biệt chưa tải/lỗi/rỗng | `useCatalogData.ts:256-259` · `pricing/MaterialsSection.tsx:34-135` | fix M: `materialsError` + banner/empty + retry |
| G3-UX-06 | Kho vận | P1 | data-now | "Giá trị tồn kho" = `cost/kg × số cuộn` (thiếu khối lượng cuộn) ⇒ KPI tiền sai | `WarehouseInventoryPanel.tsx:92-98` | fix S: `costPerKg/1000 × spoolWeightGrams × cuộn`; thiếu ⇒ `—` |
| G3-UX-11 | Kho vận | P1 | data-now | Toggle "Đang Dùng" ghi `in_stock = active && stock>0` ⇒ bật không lưu khi tồn 0, reload tắt | `AccessoriesManager.tsx:115-124,329-339` · `database.ts:899` · `mappers.ts:335-337` | fix S: tách `is_active` khỏi `in_stock` (cột) hoặc chặn + giải thích |
| G3-UX-16 | Kho vận | P1 | UI-only | Tab "Tồn Kho Nhựa" + modal thêm cuộn ghi RAM-only, mất khi reload ⇒ mất công nhập | `Group1:466-479` · `useWorkshopAdminStore.ts:266-290` · `g1:MaterialsTab.tsx:55-73` | remove tab + modal |
| G3-FEAT-05 | Kho vận | P1 | UI-only | Danh mục nhựa không search/filter/sort/pagination/empty ⇒ 30+ vật liệu cuộn mắt | `pricing/MaterialsSection.tsx:20-135` | add S: search + filter loại + empty |
| G3-FEAT-06 | Kho vận | P1 | data-now | Bắt buộc 10 số (gồm tồn) dù cột nullable ⇒ ép nhập số giả, vi phạm data-honesty | `PricingConfigPanel.tsx:589-612` · `20260901_baseline_schema.sql:62-77` | fix M: chỉ bắt `name`; cảnh báo (không chặn) ô thiếu |
| G3-UX-07 | Kho vận | P2 | data-now | Tổng phụ kiện `?? 0` cho tồn chưa khai, không cờ ⇒ tổng thấp hơn thực tế mà không báo | `WarehouseInventoryPanel.tsx:109-112` | fix S: `declaredNumber` + cờ incomplete |
| G3-UX-08 | Kho vận | P2 | UI-only | Nhãn "Lọc theo Vị Trí Kệ" ở cấp panel nhưng vật liệu bỏ qua (không có cột) | `WarehouseInventoryPanel.tsx:497-524,170-180` | fix S: chip trong section phụ kiện + "chỉ phụ kiện" |
| G3-UX-09 | Kho vận | P2 | UI-only | Mỗi click ± tồn upsert **toàn bộ** danh mục, không undo ⇒ bấm nhầm +50, N request | `WarehouseInventoryPanel.tsx:136-168` · `useCatalogData.ts:299-307` | fix S: ghi 1 dòng + "Hoàn tác" |
| G3-UX-10 | Kho vận | P2 | UI-only | InfoTip nói tồn "liên kết trực tiếp vào Tool Báo Giá 3D Quoting"; `pricingEngine` không tham chiếu tồn | `WarehouseInventoryPanel.tsx:480-486` · `utils/pricingEngine.ts` | fix XS: sửa text "dùng cho BOM nội bộ" |
| G3-UX-12 | Kho vận | P2 | UI-only | Tạo vật liệu mặc định `inStock=false` ⇒ badge "Tạm hết" dù tồn > 0 | `PricingConfigPanel.tsx:211,650` · `pricing/MaterialsSection.tsx:42-48` | fix S: default `stock>0` hoặc bỏ badge trùng |
| G3-UX-14 | Kho vận | P2 | UI-only | Lộ backtick literal `` `workshop_materials` `` trong UI | `g1:MaterialsTab.tsx:39` | fix XS: bỏ backtick |
| G3-FEAT-07 | Kho vận | P2 | data-now | Không check trùng SKU; ảnh chỉ dán URL; không export | `AccessoriesManager.tsx:132-165` · `accessories/AccessoryFormFields.tsx:232-260` | fix S: check SKU client; upload/unique index = DB-later |
| G3-DB-01 | Kho vận | P2 | DB-later | Không UI tồn theo xưởng (`workshop_materials/accessories`), không audit thay đổi tồn/giá | `20260901_baseline_schema.sql:983-995` · `harden_rls` | DB-later: UI + audit chung |

### 1.9 Giá & báo giá (8)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| MC-01 | Giá & báo giá | **P0** | data-now | Estimator bắt buộc 3 ô (`electricityRatePerKWh`, `laborHourlyRate`, `platformCommissionPercent`) từ `formulaForm`, nhưng UI đánh dấu "đã ngừng dùng"; nguồn thật là `pricing_global_settings` ⇒ `quote-calc` **không bao giờ ra số** (hoặc dùng số legacy lệch phí) | `WorkshopEstimatorBOM.tsx:123-131` ✔ · `PricingConfigPanel.tsx:269-271,289-290,978` ✔ · `pricing/FormulaCoreSections.tsx:45-58,199-210` | fix S–M: truyền `pricing_global_settings` vào estimator; bỏ 3 mục khỏi `unavailableInputs` |
| MC-06 | Giá & báo giá | P1 | UI-only | "Lưu Toàn Bộ Cấu Hình" chỉ lưu công thức, hiện trên **mọi** tab ⇒ sửa mục 0 rồi bấm = mất phần mục 0 | `pricing/PricingHeader.tsx:41-48` · `PricingConfigPanel.tsx:369-390,393-460` | fix S: đổi nhãn "Lưu công thức" hoặc gộp 1 nút lưu cả 2 kho |
| MC-12 | Giá & báo giá | P1 | UI-only | Không dirty state/`beforeunload` + `keepAlive:false` ⇒ rời mục là mất 27 ô công thức, không cảnh báo | `AdminDashboardView.tsx:400-402` · `PricingConfigPanel.tsx:74-133` | fix M: `isSaved` + nhãn "Chưa lưu" + chặn rời |
| MC-25 | Giá & báo giá | P1 | DB-later | Ghi theo **toàn bộ danh sách**, không realtime cho materials/printers/accessories ⇒ 2 admin cùng sửa, lần sau xoá bản ghi người kia | `useCatalogData.ts:188-245,284-336` | DB-later: realtime/version hoặc refetch+diff |
| MC-07 | Giá & báo giá | P2 | UI-only | Reset cờ "đang dùng số mẫu" trước khi biết `success` ⇒ cảnh báo biến mất dù lưu fail | `PricingConfigPanel.tsx:383-389` | fix XS: chỉ reset khi success |
| MC-20 | Giá & báo giá | P2 | UI-only | `{mat.density} g/cm³` in thẳng ⇒ "undefined g/cm³" | `pricing/MaterialsSection.tsx:76` | fix XS: guard như dòng cạnh |
| MC-21 | Giá & báo giá | P2 | UI-only | Text copy là "BẢNG DỰ TOÁN BÁO GIÁ" (có tên khách/hotline); clipboard không await ⇒ báo "Đã sao chép" khi bị chặn | `WorkshopEstimatorBOM.tsx:272-300,320-322` | fix S: tách "báo giá khách"/"nội bộ"; await + báo lỗi |
| MC-24 | Giá & báo giá | P2 | UI-only | `customMarkup` khởi tạo 1 lần từ prop async ⇒ slider kẹp 10% + nhãn `—`; min=10 | `WorkshopEstimatorBOM.tsx:61-64,471-484` | fix S: đồng bộ theo prop/cho nhập số |

### 1.10 Trang chủ & nội dung (3)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| MC-02 | Trang chủ | P1 | UI-only | `siteContent` khởi tạo `DEFAULT_SITE_CONTENT`; save ghi **full object** ⇒ đọc lỗi/chậm mà admin sửa 1 ô rồi Lưu = ghi đè nội dung thật bằng default | `hooks/useSiteSettings.ts:43-45,164-188` · `AdminStorefrontPanel.tsx:51-58,103-141` · `AdminSeoPanel.tsx:18-23,70-86` | fix M: truyền `loading/error`, chặn Lưu tới khi `loaded` |
| MC-19 | Trang chủ | P2 | UI-only | Không validate URL ảnh/canonical/độ dài; 2 toggle cùng màn default ngược nhau | `AdminStorefrontPanel.tsx:992-1003,507-515,931-937` · `AdminSeoPanel.tsx:228-337` | fix M: validate `https://` + length mềm; thống nhất "unset = tắt" |
| MC-22 | Trang chủ | P2 | UI-only | Mock vẫn bật nút Lưu, không banner DEMO; bấm ⇒ toast "KHÔNG lưu được" (Settings làm đúng) | `AdminStorefrontPanel.tsx:103-141,166-182` · `AdminSeoPanel.tsx:70-86` · `hooks/useSiteSettings.ts:31` | fix S: pattern Settings (banner + ẩn nút) |

### 1.11 SEO (4)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| MC-08 | SEO | P1 | UI-only | `SEOHead` hardcode `robots='index, follow'`; `seoRobotsIndex` không consumer ⇒ công tắc chặn index là điều khiển giả | `AdminSeoPanel.tsx:606-620` · `SEOHead.tsx:43` | fix S: truyền cờ vào `SEOHead`, hoặc remove công tắc + ghi rõ |
| MC-11 | SEO | P1 | UI-only | SERP/social chèn nội dung bịa ("VCUBE Việt Nam", path `› quote › 3d-printing`, sitelink, "vcube.vn") ⇒ dạy marketing thấy kết quả không tồn tại | `AdminSeoPanel.tsx:485-528,565-572` vs `:47-63` | fix S: remove mọi chuỗi hardcode → khung "chưa cấu hình" |
| MC-09 | SEO | P2 | UI-only | JSON-LD + `seoKeywords` ghi DB nhưng không render ⇒ admin tưởng có structured data | `AdminSeoPanel.tsx:651-660,282-313` · `HomeView.tsx:346-353` | fix M: nối `SEOHead schema` (validate JSON) hoặc ẩn + ghi rõ |
| MC-10 | SEO | P2 | UI-only | Panel mô tả sitemap "bao gồm toàn bộ trang sản phẩm"; `public/sitemap.xml` có 0 `<url>` | `AdminSeoPanel.tsx:623-637` · `public/sitemap.xml:1-10` | fix S: hiện số URL thật/ngày cập nhật |

### 1.12 Cài đặt hệ thống (2)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| MC-03 | Cài đặt | P1 | UI-only | Hotline/email có 2 nguồn (`site_content` vs `app_settings`) ⇒ sửa Settings xong footer vẫn số cũ, báo giá lệch trang chủ | `AdminSettingsPanel.tsx:341-357` · `AdminStorefrontPanel.tsx:844-866` · `WorkshopEstimatorBOM.tsx:249-252` | fix S: nhãn "nguồn đang dùng" + cảnh báo chéo; 1 nguồn = DB-later |
| MC-18 | Cài đặt | P2 | UI-only | Không nhãn "Chưa lưu", nút Lưu luôn bật, `updatedAt` in ISO thô ⇒ lưu rỗng/ghi audit rỗng | `AdminSettingsPanel.tsx:151-160,176-229,271-279` | fix S: dùng `dirty` đã có + format ngày |

### 1.13 Nhật ký thay đổi (3)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| MC-15 | Nhật ký | P1 | UI-only | Chỉ `setting_audit`; filter chỉ store + key; trần 200; không audit order/payment/publish/payout ⇒ nhãn "thay đổi" hứa quá phạm vi | `AdminAuditLogPanel.tsx:120-141,247-280` · `backend/services/auditLogService.ts:19,68-90` | fix S: filter ngày + người đổi (dữ liệu có) + đổi nhãn "cấu hình"; domain khác = DB-later |
| MC-17 | Nhật ký | P1 | DB-later | `writeSettingAudit` ghi nguyên `old/new` (gồm `bankAccount`, `taxCode`); chỉ UI redact ⇒ PII trong bảng append-only | `backend/services/settingsService.ts:760-780` · `AdminAuditLogPanel.tsx:68-91` | DB-later: redact/encrypt ở tầng ghi + retention; ai đọc được = UNKNOWN |
| MC-16 | Nhật ký | P2 | UI-only | Join `user_profiles` lỗi ⇒ `throw`, panel báo "Không tải được tên" và **không** hiện bản ghi nào | `auditLogService.ts:100-121` | fix S: fallback rows với `changedByName=null` |

### 1.14 QA-only — mật độ & target (2, từ A4 runtime)

| ID | Nav đích | Sev | Tag | Impact | Evidence | Fix |
|---|---|---|---|---|---|---|
| UX-01 | Nav/cross (mobile) | P2 | UI-only | **32** nút/chip cao 31–34px ở 390 trên 5 mục (chip kỳ Overview; tab Customers/Designers/Partners/Machines) — dưới 44px ⇒ khó bấm, dễ chạm nhầm | `QA.md` §1/§2 · `evidence/admin-matrix.json` (`smallButtonSamples`) | fix S: `min-h-11` cho chip/tab ở mobile; giữ 36px cho 768/1440 |
| UX-02 | Nav/cross (desktop) | P2 | UI-only | Bảng vẫn **cuộn trong container ở 1440** (products 1283/1134 · hardware 1344/1134 · partners 1217/1132 · inventory 1205/1132) ⇒ cột “Thao tác” bị cắt (nút Giảm tải/Sửa) | `QA.md` §2 · `evidence/03-…png` · `admin-matrix.json` (`tablesScrolling`) | fix S–M: sticky cột thao tác + column visibility; card mode ≤768 = PP-12 (khác phạm vi) |

---

## 2. Mẫu lặp (9 pattern — fix một lần, hết nhiều finding)

| Pattern | Findings | Root cause (1 dòng) | Fix chung |
|---|---|---|---|
| **Toast giả / rollback im lặng** | PP-01, PP-02 (P0) · MC-04, MC-05 · G3-UX-02 · MC-07 | Handler trả `WriteResult` nhưng prop/type khai `void`; panel toast trước `await`; hook rollback rồi tự toast, không reject | Một hợp đồng `Promise<WriteResult>`; panel chỉ toast khi `success`, giữ modal khi lỗi; hook im lặng khi thành công (diệt luôn PP-03) |
| **Lỗi hiện thành rỗng** | G1-CUS-01 · G1-OVW-04 · G3-UX-03 · G3-UX-05 · G3-UX-13 | Panel không nhận `error` (hoặc chỉ toast) ⇒ `[]` = EmptyState "chưa có" | Truyền `loading/error` đã có ở hook; error ⇒ banner + retry, empty chỉ khi `loaded && rỗng` |
| **Trùng panel / trùng nguồn** | MC-13 · MC-04 (+G3-IA-03) · G3-IA-01 · G1-ORD-02 · G3-FEAT-01 · MC-03 · G1-ORD-08 | 1 component nhiều mục nav; 2 editor 1 bảng; 2 bảng cùng chữ "đội máy"; 2 nguồn hotline | 1 mục nav/khu + tab-in-URL; 1 writer/1 editor; nhãn tab nêu rõ bảng nguồn |
| **Thiếu loading/error** | G3-UX-05, G3-UX-13, MC-02, MC-22, G1-OVW-07, G3-UX-17 | Nhận props "đã bù mặc định" hoặc không nhận cờ nào | Dùng pattern đã có (Orders/products/audit/Settings-mock); `0` chỉ khi có dữ liệu |
| **Phá huỷ không confirm/lý do/audit** | G1-CUS-02, G1-CUS-03, G3-UX-01, G1-ORD-09, PP-10, G3-UX-09, PP-07 | Ghi DB ngay từ 1 click, hoặc hard delete | ConfirmDialog + lý do (`orders.notes` đã có) + archive-first; audit = DB-later |
| **Nhãn lệch** | G3-IA-04, X-01, MC-13, DP-08, G1-ORD-04, G3-UX-10, MC-10 | 3 nguồn nhãn (sidebar / tab / banner panel) + enum lộ ra UI | Nhãn chỉ từ `ADMIN_NAV_LAYOUT`; cấm panel tự đặt banner/nhãn cột |
| **Gate subrole theo section** | MC-14 (+ G1-OVW-08, G3-UX-17, G1-CUS-07) | 6 sub-tab trong 1 panel, gate chỉ ở cấp section; live luôn `full` | Gate (section, tab) + nhãn "chỉ mô phỏng"; role thật = DB-later |
| **Nội dung giả / placeholder** | MC-11, MC-08, MC-09, MC-10, DP-03, DP-05, G1-CUS-05, G1-CUS-06, G1-ORD-05, G1-ORD-11, MC-13 (tab 5), G3-UX-16 | UI dựng điều khiển/nội dung không có nguồn hoặc không consumer | Remove trước, thêm lại khi có nguồn; không "làm cho đẹp" placeholder |
| **Không bulk / filter / saved view** | G1-ORD-10, PP-05, PP-11, G1-CUS-08, G3-FEAT-02, G3-FEAT-05, DP-07, MC-15, MC-23 | DataTable có `selectable/bulkActions` nhưng panel không dùng; filter là state local | Bật primitive có sẵn; filter vào URL (`?stage=&q=&tab=`) để share/giữ khi back |

---

## 3. "Do not build" (không xây trong phase này)

| Không xây | Vì sao (evidence) |
|---|---|
| Màn "Đối soát"/settlement, chi trả, kỳ đối soát | Không nguồn: ledger/kỳ chưa có; mục nav hiện là placeholder disabled `AdminSidebar.tsx:10-12,110-115`; `IA-TARGET` §7 DB-later |
| Badge tier / "Thăng Hạng Nhanh" / 3 KPI huy hiệu | Không cột `badge_tier`: store trả lỗi "Cần migration thêm cột" (`useDesignerAdminStore.ts:326-335`); DP-03/DP-05 |
| SERP/social "simulator" có sitelink, path, domain bịa | Chính là MC-11; phải xoá chuỗi hardcode, không mở rộng |
| Editor máy in thứ hai trong pricing (tab 3) | Trùng `printer_fleet`, không toast/rollback (MC-04); đích = 1 editor |
| Bất kỳ link/nav disabled nào (RFQ, "Đối soát", tab chết) | G1-CUS-05, PLACEHOLDER, `IA-TARGET` §9.1 "0 disabled" |
| 3 cột khách không có trong schema (`billing_email`, `preferred_payment_method`, `default_shipping_address`) | G1-CUS-06; baseline `customer_profiles` không có cột |
| Tab "Trạm xưởng & đội máy" / UI "gán máy" cho job | `assigned_printer_id` luôn null, store `workshops` rỗng (G1-ORD-02, G1-ORD-11) |
| Tab "Tồn Kho Nhựa" (RAM) + modal thêm cuộn | Ghi RAM-only, mất khi reload (G3-UX-16) |
| Command palette / global search mới | Nav search đã có nhưng chỉ khớp `label/id/group` (`AdminDashboardView.tsx:291-305`); sửa search khớp nhãn tab trước (R5), đo rồi mới bàn |
| Bất kỳ thay đổi schema/RLS/RPC/migration trong phase này | PLAN §1; 22 finding `data-now` đều chạy trên bảng/cột/RPC đã có |

---

## 4. Top 15 P0/P1 theo impact × effort

`Hạng` = impact ÷ effort (impact: H = chặn việc/sai tiền/sai dữ liệu · M = tốn click/hiểu nhầm).

| # | ID | Sev | Impact | Effort | Làn | Vì sao đứng đây |
|---:|---|---|---|---|---|---|
| 1 | PP-01 | P0 | H | S | **must-fix** | Báo "đã lưu" khi DB từ chối = admin tin dữ liệu sai; 1 hợp đồng hàm |
| 2 | PP-02 | P0 | H | S | **must-fix** | Báo "đã xoá" khi còn hàng; cùng fix với #1 |
| 3 | MC-05 | P1 | H | S | **must-fix** | Cùng cơ chế, phủ vật liệu + phụ kiện (giá vốn/BOM) |
| 4 | MC-04 | P1 | H | S | **must-fix** | Máy in không lưu ⇒ mọi báo giá sau sai; đồng thời gỡ editor trùng |
| 5 | G1-CUS-01 | P1 | H | S | **must-fix** | KYC lỗi = 0 giả ⇒ bỏ sót hồ sơ chờ duyệt |
| 6 | G3-UX-03 | P1 | H | S | **must-fix** | Mất mạng lưới đối tác khỏi màn hình |
| 7 | MC-01 | P0 | H | S–M | **must-fix** | Màn báo giá duy nhất không ra số; 3 field sai nguồn |
| 8 | G1-ORD-01 | P1 | H | S | **must-fix** | Nhãn sai + điều phối lại ⇒ ghi đè xưởng đã gán |
| 9 | G1-CUS-03 | P1 | H | S | **must-fix** | 1 click mất mốc pháp lý NDA |
| 10 | G3-UX-01 | P1 | H | S | **must-fix** | 1 click đình chỉ đối tác đang chạy đơn |
| 11 | MC-06 | P1 | H | S | **must-fix** | Nút "Lưu toàn bộ" làm mất phần mục 0 (VAT/điện/nhân công) |
| 12 | MC-08 | P1 | M | S | **must-fix** | SEO tưởng chặn index; remove hoặc nối 1 dòng |
| 13 | G3-UX-05 | P1 | H | M | **must-fix** | Quyết định nhập hàng trên `0 ₫`/`0 món` giả |
| 14 | DP-01 | P0 | H | S | feature add | Thiếu hẳn action duyệt; cột đã có, workflow kẹt |
| 15 | G3-IA-01 | P1 | H | S | feature add | Hàng đợi duyệt xưởng không có đường vào từ nav |

**Split:** *must fix before any new feature* = #1–13 (sai dữ liệu/sai tiền/mất dữ liệu, đều ≤ M).
*Feature add* = #14–15 (thêm năng lực dùng cột/bảng đã có); chỉ bắt đầu sau khi #1–13 xanh gate.
**Loại khỏi top 15 nhưng nên làm ngay sau:** MC-02 (data-loss M), G3-UX-13, G1-CUS-02, PP-04, G1-OVW-03, MC-12, MC-13.

**QA A4 xác nhận runtime:** #7 (MC-01 — đo được, không chỉ suy luận), #8 (G1-ORD-01), #9 (G1-CUS-02/03 một click),
#14 (DP-01), #15 (G3-IA-01). #1–#6 (hợp đồng ghi / báo lỗi tải) **chưa** kiểm được trong mock — cần force-fail test
`BACKLOG` §5 S1–S3. QA cũng xác nhận “0 lệch nhãn nav↔breadcrumb↔h1”, 7/7 alias, 0 pageerror (`AUDIT-REPORT.md`
§9 NOT RUN: live/RLS, loading/error, toast sau commit, contrast, screen reader).
