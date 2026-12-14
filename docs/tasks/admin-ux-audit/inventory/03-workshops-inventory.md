<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->
> **Snapshot lịch sử (audit Admin 2026-11-16/17).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Kế hoạch hiện hành: [W0](../../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md). Không sửa số đo lịch sử.

# 03 — Xưởng & kho: Partners · Machines · Inventory · Materials · Hardware

- **Ngày:** 2026-11-17 · **Nhóm:** 3/4 (PLAN §5 A1) · **Trạng thái:** DRAFT chờ owner duyệt
- **Phạm vi:** 5 mục nav (`partners`, `machines`, `inventory`, `materials`, `hardware`) + 2 alias liên quan
  (`workshops`, `pricing`-family chỉ ở phần nguồn dữ liệu), 4 tab của `Group1WorkshopsPanel`,
  `WarehouseInventoryPanel`, `AccessoriesManager`, `MaterialsSection`.
- **Không làm:** DB/migration/RLS, sửa source, chạy browser live. Kết luận UI đọc từ source;
  hành vi runtime có dữ liệu thật = **NOT RUN** (xem §8).
- **Nhãn:** **FACT** = đọc được trong source/DDL; **INFERENCE** = suy luận có căn cứ nhưng chưa chạy;
  **NOT RUN** = chưa kiểm chứng.
- **Nguồn chuẩn:** `docs/tasks/admin-ux-audit/PLAN.md` §3/§5, `docs/po/marketplace/ADMIN-IA-REVISION.md`
  §2 IA-03/IA-07, `docs/design/data-honesty.md`, `src/frontend/components/admin/AdminSidebar.tsx`.

---

## 0. Map — một mục nav mở ra cái gì

| Nav (sidebar:line) | Route canonical | Alias còn sống | Panel | Tab mặc định | Nguồn bảng |
|---|---|---|---|---|---|
| `partners` — “Xưởng in đối tác” (AdminSidebar:98) | `/admin/partners` | `/admin/workshops` → canonical `partners` (AdminSidebar:48) | `Group1WorkshopsPanel` section=`partners` (AdminDashboardView:359-373,445-447) | **`partners`** = tab “Đối Tác (DB)” (`workshop_partners`), KHÔNG phải danh sách xưởng | `workshop_partners` |
| `machines` — “Máy in nền tảng” (AdminSidebar:99) | `/admin/machines` | — (`workshops` là alias của `partners`, không phải machines) | cùng panel, section=`machines` | `fleet` = “Đội Máy” | `printer_fleet` |
| `inventory` — “Kho xưởng” (AdminSidebar:100) | `/admin/inventory` | — | `WarehouseInventoryPanel` (AdminDashboardView:473-487) | 1 màn, 2 bảng | `materials` + `accessories` |
| `materials` — “Kho catalog · Nhựa & Resin” (AdminSidebar:101) | `/admin/materials` | `pricing`, `pricing-engine`, `pricing-setup`, `cost-rules` cùng panel (AdminDashboardView:76-89,468) | `Group4PricingEnginePanel` → `PricingConfigPanel` sub-tab `materials` | tab 2 “Nhựa In & Resin” | `materials` |
| `hardware` — “Kho catalog · Phụ kiện” (AdminSidebar:102) | `/admin/hardware` | như trên | cùng `PricingConfigPanel` sub-tab `accessories` | tab 4 “Phụ Kiện & Đóng Gói” | `accessories` |

**FACT — 4 điểm vào cho 3 khái niệm “kho”/“xưởng” khác nhau:**
`workshop_profiles` (xưởng có tài khoản, có duyệt) · `workshop_partners` (đối tác, không nối tới xưởng trong UI) ·
`printer_fleet` (máy toàn hệ thống, không có `workshop_id`) · `workshop_machines` (máy theo xưởng — **không có UI admin**).
Nguồn: `supabase/migrations/20260901_baseline_schema.sql:82-104,128-150,923-951`;
`Group1WorkshopsPanel.tsx:91-107`.

**FACT — alias `workshops` bị “nuốt” khỏi sidebar:** `ADMIN_SECTION_ALIASES.workshops = 'partners'`
(AdminSidebar:48) nhưng `tabFromSection('partners')` trả tab `partners`, còn tab `workshops`
(danh sách xưởng + nút duyệt/đình chỉ) chỉ mở bằng URL `/admin/workshops` hoặc bấm tab trong panel
(`Group1WorkshopsPanel.tsx:56-64`, `Group1Header.tsx:26-36`). Người dùng sidebar không có đường vào
danh sách xưởng đang chờ duyệt ngoài việc bấm tab phụ.

---

## 1. Partners — “Xưởng in đối tác” (`/admin/partners`)

| # | Hạng mục | Ghi nhận |
|---|---|---|
| 1 | Route / panel / tab | `/admin/partners` (+ `/admin/workshops`); `Group1WorkshopsPanel` 4 tab: “Danh Sách Xưởng”, “Đội Máy”, “Tồn Kho Nhựa”, “Đối Tác (DB)” (`Group1Header.tsx:26-79`). Mở bằng nav = tab “Đối Tác (DB)”. |
| 2 | Câu hỏi màn hình trả lời | Tab partners: “Đối tác xưởng nào đang active/bận, liên hệ ai, công nghệ gì, SLA bao nhiêu?”. Tab workshops: “Xưởng nào chờ duyệt / bị đình chỉ?”. **Hai câu hỏi một mục nav.** Primary CTA tab partners: “Thêm Đối Tác” (`PartnersTab.tsx:27-34`); secondary “Tải Lại” (17-25). Destructive: nút hàng “Giảm tải/Nhận đơn” (đổi status, 626-643), “Sửa”. Không có xoá đối tác. |
| 3 | Bảng / filter / search / bulk | `DataTable` 7 cột: Đối tác/Địa chỉ, Vùng, Liên hệ, Công nghệ, Máy/Hàng đợi, SLA, Trạng thái, Thao tác (`Group1WorkshopsPanel.tsx:562-645`). Không search, không filter, không sort mặc định theo tên (`PartnersTab.tsx:64`), không bulk. `activePrintersCount`/`availablePrintersCount`/`slaRating`/`currentQueueLength` khai `number` bắt buộc nên mapper quy NULL→0 (`mappers.ts:550-579`) — không có chỗ cho “chưa khai”. |
| 4 | Modal / form / validation | Modal thêm–sửa (`PartnersTab.tsx:77-267`): tên + địa chỉ `required` (89-99,134-144), vùng/trạng thái select, người phụ trách/điện thoại/email, 3 ô số (máy chạy/máy rảnh/SLA 0–5), checkbox công nghệ, nút “Lưu Vào Supabase”. Không trim tên khi lưu; email chỉ `type=email`; không check trùng tên/mã. **Toast sau commit:** `persistPartner` cập nhật state TRƯỚC rồi mới gọi DB (`Group1WorkshopsPanel.tsx:221-235`); lỗi chỉ toast, **không rollback** ⇒ màn hình giữ giá trị chưa lưu. |
| 5 | Trạng thái | Loading: `DataTable loading` khi rỗng (`PartnersTab.tsx:61`). Empty: “Chưa có đối tác xưởng nào” (39-55). **Lỗi tải: chỉ toast**, `partners` giữ `[]` ⇒ hiện empty state như thể bảng rỗng (`Group1WorkshopsPanel.tsx:184-196`). Partial: số 0 giả từ mapper; queue hiện `0h` (598-606). |
| 6 | Nguồn dữ liệu / mock / subrole | `dbService.getWorkshopPartners()` / `saveWorkshopPartner()` → `public.workshop_partners` (`database.ts:828-877`); RLS: public read + admin manage (`20261010_harden_rls.sql:186-188,264-266,308`). **Live-only**, không nhánh mock. Subrole DEMO: chỉ `ops` + `full` thấy mục (`mock/roles.ts:46-51`); mọi role khác bị 403 mock. |
| 7 | Rủi ro / gap | Xem bảng §6: `G3-UX-01..03`, `G3-FEAT-08`, `G3-DB-01`. |
| 8 | Kết luận | **Đổi nhãn + đổi tab mặc định**: “Xưởng & đối tác”, mở tab `workshops` (duyệt) trước; giữ tab đối tác làm phụ. |

---

## 2. Machines — “Máy in nền tảng” (`/admin/machines`)

| # | Hạng mục | Ghi nhận |
|---|---|---|
| 1 | Route / panel / tab | `/admin/machines` → cùng `Group1WorkshopsPanel`, tab `fleet` (“Đội Máy”). Cùng bảng `printer_fleet` còn có tab 3 “Đội Máy In” trong `PricingConfigPanel` (`PricingHeader.tsx:163-178`). |
| 2 | Câu hỏi / CTA | “Máy nào rảnh/đang in/bảo trì, chi phí vận hành/giờ bao nhiêu?” Primary “Biên Chế Máy Mới” (`FleetTab.tsx:53-60`); secondary “Tải Lại” (43-51). Row actions: “Đặt Rảnh/Bận” (216-226), icon chuyển bảo trì (227-238). Không xoá máy (chỉ xoá được ở tab pricing, có confirm — `PricingConfigPanel.tsx:920-934`). |
| 3 | Bảng / filter | Card grid, không phải bảng. Filter chỉ theo trạng thái (Rảnh/Đang In/Bảo Trì, `FleetTab.tsx:14-35`); **không search theo tên/hãng**, không sort, không bulk. Số nullable: `power_kw`/`acquisition_cost`/`expected_lifetime_hours`/`bed_dimensions` (`mappers.ts:271-305`) — UI hiện `—` đúng (FleetTab:174-207). |
| 4 | Modal / validation | `AddMachineModal` (`Group1Modals.tsx:149-275`): tên bắt buộc; hãng, công nghệ, kW, giá mua, tuổi thọ — ô số để trống ⇒ NULL (207-252). **Không có ô khổ in / model / nozzle** dù cột tồn tại (`Group1WorkshopsPanel.tsx:432-447` luôn ghi `bedDimensions:null`). Toast chỉ sau DB xác nhận + đọc lại danh sách (`Group1WorkshopsPanel.tsx:151-164`). |
| 5 | Trạng thái | Loading / lỗi có retry / empty có CTA — đủ 3 trạng thái, số KPI `…`/`—` đúng (`FleetTab.tsx:64-109`, `Group1Kpi.tsx:31-61`). Giá điện chưa cấu hình ⇒ `—` + chú thích nguồn (`FleetTab.tsx:200-206`). **Không có đường ghi “đang in” từ job** — trạng thái do người bấm tay (211-238). |
| 6 | Nguồn / mock / subrole | `dbService.getPrinters()`/`savePrinter()` → `printer_fleet` (`database.ts:644-681`); policy public read + admin write (`harden_rls:186-187`). Panel bỏ prop `printers` để phân biệt rỗng/lỗi (Group1WorkshopsPanel:101-107). Đường thứ hai: pricing sub-tab 3 → `onUpdatePrinters` → `handleUpdatePrinters` ghi từng máy **fire-and-forget, không toast** (`useCatalogData.ts:325-336`). Subrole `ops`/`full`. |
| 7 | Rủi ro / gap | `G3-IA-03`, `G3-UX-19`, `G3-FEAT-09`, `G3-FEAT-03`. |
| 8 | Kết luận | **Gộp vào “Xưởng & máy” làm tab “Máy in”**; bỏ tab 3 khỏi pricing để chỉ còn một hợp đồng lưu; khi có job dispatch thì trạng thái máy phải do job quyết định. |

---

## 3. Inventory — “Kho xưởng” (`/admin/inventory`)

| # | Hạng mục | Ghi nhận |
|---|---|---|
| 1 | Route / panel / tab | `/admin/inventory` → `WarehouseInventoryPanel` (AdminDashboardView:473-487). Cùng component còn là sub-tab 5 “Kho & Vị trí Kệ” trong pricing (`PricingHeader.tsx:197-212`, `PricingConfigPanel.tsx:958-969`) — hai điểm vào, **một màn**. Tab nội bộ: Tất cả / Nhựa / Phụ kiện / Sắp hết (`WarehouseInventoryPanel.tsx:528-550`) + chip vị trí kệ (497-524). |
| 2 | Câu hỏi / CTA | “Tồn kho hiện tại bao nhiêu cuộn/món, giá trị bao nhiêu, mặt hàng nào sắp hết?” **Không có CTA chính** (không thêm/sửa/xuất); chỉ nút ± tồn theo dòng: vật liệu −1/+1/+5 (272-287), phụ kiện −10/+10/+50 (382-398). Không thao tác phá huỷ. |
| 3 | Bảng / filter / search / bulk | 2 `DataTable` (vật liệu 7 cột; phụ kiện 7 cột), search chung theo tên/SKU/vị trí (552-568), filter tab + chip vị trí. **Không bulk, không export, không sửa/xoá.** Nullable: `stock_rolls_count`, `cost_per_kg`, `price_per_gram` (materials:57-80); `low_stock_threshold` (accessories:117) — `null` hiện `—` đúng (19-20,230-249). |
| 4 | Modal / form | Không có modal. `±` ghi ngay cả danh mục qua `onUpdateMaterials` (136-152) / `onUpdateAccessories` (155-168); toast sau kết quả; hook rollback khi lỗi (`useCatalogData.ts:284-376`). |
| 5 | Trạng thái | **Không có loading/error/retry** — component chỉ nhận mảng (`55-73`). Lần đầu tải: KPI hiện `0 ₫`, `0 món`, “0 mặt hàng sắp hết” như số đo thật (405-470). 0 vs —: theo dòng đúng; tổng phụ kiện dùng `?? 0` (109-112). Ngưỡng sắp hết: vật liệu hằng số `3` cuộn (23,43-46), phụ kiện ngưỡng riêng (49-53). |
| 6 | Nguồn / mock / subrole | Props `materials`/`accessories` từ `useCatalogData` (`AppRoutes.tsx:433-435,442-444`) → `dbService.getMaterials/getAccessories` → `materials` / `accessories`; ghi `saveMaterial`/`saveAccessory` (full upsert + delete diff). Mock: fixture, ghi bị chặn (`useCatalogData.ts:286-289,340-344`). Subrole `ops` (nav inventory); `catalog` **không** mở được dù cùng dữ liệu catalog — mâu thuẫn phân vai. |
| 7 | Rủi ro / gap | `G3-IA-02`, `G3-UX-05..10`, `G3-FEAT-04`. |
| 8 | Kết luận | **Giữ làm màn “Kho vận” duy nhất**, gộp CRUD materials/hardware vào đây; bỏ sub-tab 5 của pricing và tab “Tồn Kho Nhựa” của Group1. Nhãn phải nói rõ nguồn: “Tồn kho catalog (dùng cho báo giá nội bộ)”. |

---

## 4. Materials — “Kho catalog · Nhựa & Resin” (`/admin/materials`)

| # | Hạng mục | Ghi nhận |
|---|---|---|
| 1 | Route / panel / tab | `/admin/materials` → `Group4PricingEnginePanel` → `PricingConfigPanel` với `initialSubTab='materials'` (AdminDashboardView:76-89,388-417). Panel mở ra **6 sub-tab định giá** (`PricingHeader.tsx:124-230`); tab 2 là danh mục nhựa. URL không đổi khi bấm sang tab 1/3/5/6. |
| 2 | Câu hỏi / CTA | “Danh mục nhựa/resin nào đang bán, giá vốn/giá bán, thông số in, còn cuộn nào?” **Primary CTA hiển thị là “Lưu Toàn Bộ Cấu Hình”** (lưu công thức giá — `PricingHeader.tsx:41-48`), không phải lưu vật liệu; CTA đúng việc nằm trong tab: “Thêm Vật Liệu Mới” (`MaterialsSection.tsx:25-31`). Destructive: xoá từng card có `ConfirmDialog` (PricingConfigPanel:905-919) nhưng chặn khi chỉ còn 1 vật liệu (678-684). |
| 3 | Bảng / filter / search / bulk | **Card grid, không bảng** (`MaterialsSection.tsx:34-135`): không search, không filter loại/nhà, không sort, không phân trang, không bulk. Giá: `costPerKg` hoặc suy từ `pricePerGram×1000`, thiếu ⇒ `—` (55-60); tồn hiện trong badge “Còn hàng (n cuộn)” nhưng không sửa được tại đây. |
| 4 | Modal / form / validation | `MaterialEditorModal` 15 ô (`MaterialsSection.tsx:164-517`). Validation **bắt buộc đủ 10 số**: density, costPerKg, pricePerGram, unitPriceMultiplier, spoolWeight, 2 nhiệt độ đùn, bedTemp, tồn kho (`PricingConfigPanel.tsx:589-612`); thiếu ⇒ chặn lưu + toast “còn N ô chưa cấu hình” (627-628,668-669). Trái với cột nullable của `materials` (schema:62-77): không thể lưu “chưa khai”. Toast “Đã thêm/cập nhật” phát **ngay sau khi gọi** handler, trước khi DB trả (`655-658,672-675`). |
| 5 | Trạng thái | **Không có loading/error/empty/retry**: `materials.map` rỗng ⇒ vùng trắng dưới header “(0)” (`MaterialsSection.tsx:34-135`). Lỗi đọc catalog chỉ `console.warn` (`useCatalogData.ts:256-259`) nên không phân biệt “chưa tải”, “lỗi”, “chưa có”. `inStock` mặc định `false` khi tạo (`PricingConfigPanel.tsx:211`) ⇒ badge “Tạm hết” dù vừa khai tồn (`MaterialsSection.tsx:42-48`). |
| 6 | Nguồn / mock / subrole | `materials` table, `dbService.saveMaterial/deleteMaterial` (database.ts:609-637,924-936). Subrole `catalog` + `full`; nhưng cùng màn hình chứa tab công thức giá (finance) và đội máy — `catalog` **thấy và lưu được** công thức/giá dù nav finance-only (`roles.ts:46-51`; `AdminDashboardView.tsx:388-417`). |
| 7 | Rủi ro / gap | `G3-IA-04`, `G3-UX-04`, `G3-UX-12..13`, `G3-FEAT-05..06`. |
| 8 | Kết luận | **Tách khỏi panel định giá**: đưa tab “Nhựa & Resin” vào màn Kho vận; pricing chỉ giữ liên kết “mở danh mục”. Giữ nhãn nguồn “catalog”. |

---

## 5. Hardware — “Kho catalog · Phụ kiện” (`/admin/hardware`)

| # | Hạng mục | Ghi nhận |
|---|---|---|
| 1 | Route / panel / tab | `/admin/hardware` → `PricingConfigPanel` sub-tab 4 → `AccessoriesManager` (`AdminDashboardView.tsx:85,388-417`; `PricingConfigPanel.tsx:947-956`). |
| 2 | Câu hỏi / CTA | “Phụ kiện/bao bì nào đang dùng, giá vốn–giá bán, còn bao nhiêu, để kệ nào?” Primary “Thêm Phụ Kiện Mới” (`AccessoriesManager.tsx:417-423`). Row: sửa, xoá (có confirm 375-394), toggle “Đang Dùng” (329-339), ± tồn (289-307). |
| 3 | Bảng / filter / search | 8 cột `DataTable` (194-371); search tên/EN/SKU/vị trí (88-95); filter danh mục select kèm count (77-86,450-468). Không bulk, không export, không sort theo tồn. Nullable: `low_stock_threshold` thật; `cost_price`/`price`/`stock_quantity` là `NOT NULL default 0` (schema:114-116) nên “chưa khai” không tồn tại sau mapper (`mappers.ts:309-340`) — badge “Chưa kiểm kê” là nhánh chết. |
| 4 | Modal / form / validation | `AccessoryFormFields` 13 ô dùng chung add/edit (`AccessoryFormFields.tsx:49-293`): tên + SKU bắt buộc, danh mục, ĐVT, kệ, giá vốn/bán, tồn, ngưỡng, NCC, mô tả, URL ảnh, tương thích. Không check trùng SKU; ảnh chỉ dán URL (232-260). `parseNumOrNull` cho phép null nhưng `saveAccessory` ghi `?? 0` (`database.ts:899-901`) ⇒ null thành 0. Toast **ngay** sau gọi handler (111-112,162-164,177,391). |
| 5 | Trạng thái | **Không có prop loading/error**: lần đầu `accessories=[]` ⇒ “Chưa có phụ kiện nào trong cơ sở dữ liệu” (`473-485`) — empty giả; lỗi tải không hiện. 0 vs —: `numText` đúng nhưng dữ liệu không bao giờ null. Low-stock chỉ khi biết cả tồn+ngưỡng (32-37) — đúng. |
| 6 | Nguồn / mock / subrole | `accessories` table (`database.ts:878-922`); dùng cho BOM nội bộ (`WorkshopEstimatorBOM.tsx:145-154,515-543`), **không thấy dùng trong `pricingEngine`** ⇒ câu “liên kết trực tiếp vào Tool Báo Giá 3D Quoting” (WarehouseInventoryPanel:480-486) là INFERENCE quá mức. Subrole `catalog`/`full`. Mock: ghi bị chặn (`useCatalogData.ts:340-344`). |
| 7 | Rủi ro / gap | `G3-IA-02`, `G3-UX-04..05`, `G3-UX-11`, `G3-FEAT-07`. |
| 8 | Kết luận | **Gộp vào “Kho vận” tab “Phụ kiện”**, giữ CRUD; thêm check SKU + upload ảnh sau (data-now), bỏ nhãn “Hardware & Packaging” tiếng Anh trong heading. |

---

## 6. Findings (35)

Cột `ID` gộp `mã · severity · effort · tag`. `S/M` = ≤0,5 ngày / 1–2 ngày UI.

| ID | actor | kỳ vọng | evidence path:line | hỗ trợ | gap | impact | fix | owner |
|---|---|---|---|---|---|---|---|---|
| G3-IA-01 · P1 · S · UI-only | Ops | Bấm “Xưởng in đối tác” thấy danh sách xưởng cần duyệt | `AdminSidebar.tsx:46-54,98`; `Group1WorkshopsPanel.tsx:56-64`; `AdminDashboardView.tsx:184-192` | Alias `workshops` còn sống, tab tồn tại | Route nav mở tab `partners`; tab duyệt chỉ vào bằng URL/tab phụ | Bỏ sót xưởng chờ duyệt; tưởng “đối tác = xưởng” | Đổi canonical: `/admin/partners` mở tab `workshops`; tab đối tác là tab 2 | vcube-admin-ux |
| G3-IA-02 · P1 · S · UI-only | Ops + Catalog | Một màn tồn kho duy nhất | `AdminDashboardView.tsx:473-487`; `PricingHeader.tsx:197-212`; `Group1Header.tsx:48-63`; `MaterialsTab.tsx:37-40` | 2 bảng catalog sẵn có | 3 lối vào (nav inventory, pricing tab 5, Group1 “Tồn Kho Nhựa”); lối thứ 3 chỉ RAM | Sửa sai màn, mất dữ liệu, số không khớp | Giữ 1 màn; pricing/Group1 trỏ link tới đó | vcube-admin-ux |
| G3-IA-03 · P1 · S · UI-only | Ops | Sửa `printer_fleet` ở một nơi | `FleetTab.tsx:216-238`; `PricingConfigPanel.tsx:751-830`; `useCatalogData.ts:325-336` | Cùng một bảng | 2 editor: fleet (chờ DB, toast) vs pricing (fire-and-forget, không toast) | Máy “đã đổi” nhưng không lưu; 2 chuẩn trạng thái | Bỏ tab 3 pricing hoặc chỉ đọc; mọi ghi qua 1 service | vcube-workshop |
| G3-IA-04 · P2 · S · UI-only | Tất cả | Nhãn sidebar = tab = heading | `AdminSidebar.tsx:99-102`; `AdminDashboardView.tsx:476`; `PricingHeader.tsx:14-18`; `Group1Header.tsx:35-73` | Đã có một nguồn nhãn sidebar | “Kho xưởng” vs “Kho vật liệu”; “Máy in nền tảng” vs “Đội Máy”; “Kho catalog” vs “Bảng giá, Nhựa In, Máy In” | Người dùng không chắc đang ở đâu | Dùng `findAdminNavEntry` cho heading panel; sửa nhãn tab theo nav | vcube-admin-ux |
| G3-IA-05 · P2 · S · UI-only | Ops | Nhãn tab không jargon, có URL riêng | `Group1Header.tsx:26-79` | Tab hoạt động | “Đối Tác (DB)”; tab “Tồn Kho Nhựa” không có route/alias | Deep-link không chia sẻ được tab; “DB” vô nghĩa với ops | Bỏ “(DB)”; tab hóa URL (`?tab=fleet`) | vcube-admin-ux |
| G3-UX-01 · P1 · S · UI-only | Ops | Đình chỉ xưởng phải xác nhận + lý do | `WorkshopsTab.tsx:247-254`; `Group1WorkshopsPanel.tsx:362-379` | Có `ConfirmDialog` dùng ở nơi khác | “Đình Chỉ” ghi DB ngay, không confirm/lý do/audit | Dừng nhầm đối tác đang chạy đơn | Bọc `ConfirmDialog` + ô lý do (lưu audit DB-later) | vcube-workshop |
| G3-UX-02 · P1 · S · UI-only | Ops | Lưu đối tác lỗi thì UI hoàn nguyên | `Group1WorkshopsPanel.tsx:221-235` | Toast lỗi có | State cập nhật trước DB, lỗi không rollback | Màn hình hiện dữ liệu chưa lưu; quyết định sai | Chờ `WriteResult` rồi mới set state (như `persistPrinter`) | vcube-workshop |
| G3-UX-03 · P1 · S · UI-only | Ops | Lỗi tải đối tác ≠ “chưa có đối tác” | `Group1WorkshopsPanel.tsx:184-196`; `PartnersTab.tsx:39-55` | Có empty state | Lỗi chỉ toast; bảng rỗng hiện “chưa có bản ghi” | Tưởng đã mất mạng lưới đối tác | Thêm `partnersError` + banner + “Thử lại” như `WorkshopsTab:95-108` | vcube-workshop |
| G3-UX-04 · P1 · S · UI-only | Catalog | Toast “Đã lưu” chỉ sau DB xác nhận | `PricingConfigPanel.tsx:655-658,672-675,915-917`; `AccessoriesManager.tsx:111-112,162-164,177`; `useCatalogData.ts:317-321,370-374` | Hook đã có `WriteResult` + rollback | Handler prop khai `void`; panel toast ngay | 2 toast mâu thuẫn (“Đã thêm” rồi “đã hoàn tác”) | Panel `await` kết quả; chỉ toast khi `success` | vcube-commerce |
| G3-UX-05 · P1 · M · UI-only | Ops + Catalog | Loading/error thật cho kho & phụ kiện | `AdminDashboardView.tsx:473-487`; `WarehouseInventoryPanel.tsx:55-73,405-470`; `AccessoriesManager.tsx:39-43,473-485` | `useCatalogData` có cờ loaded ref | Không truyền loading/error; KPI `0`/empty giả khi chưa tải | Quyết định nhập hàng trên số 0 giả | Truyền `materialsLoading/error` xuống; skeleton + retry | vcube-workshop |
| G3-UX-06 · P1 · S · data-now | Finance | “Giá trị tồn kho” đúng đơn vị | `WarehouseInventoryPanel.tsx:92-98` | Có `costPerKg` và `stockRollsCount` | `cost/kg × số cuộn` (thiếu khối lượng cuộn) ⇒ giá trị sai | KPI tiền sai, ảnh hưởng quyết định vốn | `costPerKg/1000 × spoolWeightGrams × cuộn`; thiếu spool weight ⇒ `—` | vcube-commerce |
| G3-UX-07 · P2 · S · data-now | Ops | Tổng phụ kiện cũng cảnh báo “thiếu” | `WarehouseInventoryPanel.tsx:109-112` | Vật liệu đã có cờ `incomplete` | `?? 0` cho tồn chưa khai, không cờ | Tổng thấp hơn thực tế mà không báo | Dùng `declaredNumber` + `accessoryCountIncomplete` | vcube-commerce |
| G3-UX-08 · P2 · S · UI-only | Ops | Filter vị trí áp đúng phạm vi | `WarehouseInventoryPanel.tsx:497-524` vs `170-180` | Chip hoạt động với phụ kiện | Nhãn “Lọc theo Vị Trí Kệ” đặt cấp panel nhưng vật liệu bỏ qua (không có cột) | Tưởng đã lọc cả kho | Đặt chip trong section phụ kiện; ghi rõ “chỉ phụ kiện” | vcube-admin-ux |
| G3-UX-09 · P2 · S · UI-only | Ops | ± tồn có xác nhận/undo, 1 request | `WarehouseInventoryPanel.tsx:136-168`; `useCatalogData.ts:299-307` | Hook rollback khi lỗi | Mỗi click upsert **toàn bộ** danh mục; không confirm/undo | Bấm nhầm +50; N request/lần | Ghi 1 dòng (`update where id`) hoặc debounce + “Hoàn tác” | vcube-commerce |
| G3-UX-10 · P2 · S · UI-only | PO | Không quảng cáo liên kết chưa có | `WarehouseInventoryPanel.tsx:480-486`; `src/utils/pricingEngine.ts` (không tham chiếu tồn) | BOM nội bộ có dùng tồn (`WorkshopEstimatorBOM.tsx:145`) | InfoTip nói tồn “liên kết trực tiếp vào Tool Báo Giá 3D Quoting” | Kỳ vọng sai về chặn bán khi hết hàng | Sửa text: “dùng cho BOM nội bộ; quoting khách chưa chặn tồn” | vcube-po |
| G3-UX-11 · P1 · S · data-now | Catalog | Toggle “Đang Dùng” lưu đúng ý | `AccessoriesManager.tsx:115-124,329-339`; `database.ts:899`; `mappers.ts:335-337` | Có cột `in_stock` | Toggle ghi `in_stock = isActive && stock>0`; stock 0 ⇒ bật không lưu, reload tắt | Trạng thái nhảy lùi, không rõ nguyên nhân | Tách `is_active` khỏi `in_stock`; hoặc chặn toggle khi tồn 0 + giải thích | vcube-security (cột) |
| G3-UX-12 · P2 · S · UI-only | Catalog | Tạo vật liệu có tồn thì “Sẵn sàng bán” | `PricingConfigPanel.tsx:211,650`; `MaterialsSection.tsx:42-48`; `WarehouseInventoryPanel.tsx:251-265` | Checkbox “Đang Có Sẵn Hàng” | Mặc định `inStock=false` ⇒ badge “Tạm hết” dù tồn > 0 | Admin tưởng lỗi, sửa tay từng dòng | Mặc định `inStock = (stock>0)` hoặc bỏ badge trùng | vcube-commerce |
| G3-UX-13 · P1 · M · data-now | Catalog | Catalog lỗi phải hiện lỗi + retry | `useCatalogData.ts:256-259`; `MaterialsSection.tsx:34-135` | Các panel khác đã có pattern lỗi | Lỗi chỉ `console.warn`; materials không empty/error | Danh mục trắng, badge 0, không biết vì sao | Thêm `materialsError` + banner/empty có CTA như `AdminProductsPanel` | vcube-commerce |
| G3-UX-14 · P2 · XS · UI-only | Catalog | Không hiện ký tự markdown | `MaterialsTab.tsx:39` | — | Chuỗi có backtick literal `` `workshop_materials` `` | Text rác trong UI | Bỏ backtick hoặc render `<code>` | vcube-admin-ux |
| G3-UX-15 · P2 · S · UI-only | Ops | Số chưa khai là `—`, không `0h`/`0/0` | `Group1WorkshopsPanel.tsx:597-608`; `mappers.ts:568-573` | Cột có nhánh `—` | Mapper quy null→0; queue hiện `0h`; SLA 0 → `—` | “0 hàng đợi” là khẳng định sai | Nới type `number \| null`, hiện `—` | vcube-evidence |
| G3-UX-16 · P1 · S · UI-only | Ops | Không có CTA ghi dữ liệu sẽ mất | `Group1WorkshopsPanel.tsx:466-479`; `useWorkshopAdminStore.ts:266-290`; `MaterialsTab.tsx:55-73` | Toast nói thật “chỉ RAM” | Tab + modal thêm cuộn vẫn cho thao tác; dữ liệu mất khi reload; không có nguồn `workshop_materials` | Mất công nhập, tưởng đã lưu | Bỏ tab + modal (hoặc chuyển sang Kho vận) | vcube-workshop |
| G3-UX-17 · P2 · S · UI-only | QA | Mock mode không gọi backend | `useWorkshopAdminStore.ts:150-233`; `Group1WorkshopsPanel.tsx:118-200`; `useCatalogData.ts:286-289` | Catalog đã read-only đúng | Workshops/partners/fleet vẫn gọi Supabase ⇒ lỗi mạng trong demo | Demo trông “hỏng”, test sai | Trả fixture/empty có nhãn demo cho 3 nguồn | vcube-workshop |
| G3-UX-18 · P2 · S · UI-only | QA | Tab bar có semantics | `Group1Header.tsx:26-79` vs `PricingHeader.tsx:124-230` | Pricing đã đúng `role=tablist/tab` | Group1 chỉ `<button>` + class | Screen reader không biết tab nào chọn | Thêm `role`, `aria-selected`, `aria-controls` | vcube-admin-ux |
| G3-UX-19 · P2 · S · UI-only | Ops | “Đang in” phải do job quyết định | `FleetTab.tsx:216-226` | Có nguồn job ở production panel | Nút “Đặt Bận (Printing)” tạo trạng thái in không có job | KPI công suất sai | Disable khi chưa có dispatcher; hoặc ghi chú “thủ công” | vcube-workshop |
| G3-UX-20 · P2 · XS · UI-only | Ops | Không prefill năng lực chưa chọn | `Group1WorkshopsPanel.tsx:202-219` | — | Đối tác mới mặc định `['FDM','SLA']` | Ghi năng lực admin chưa xác nhận | Default `[]` | vcube-workshop |
| G3-FEAT-01 · P1 · M · data-now | Ops | Thấy đối tác ↔ xưởng liên kết | `20260901_baseline_schema.sql:926` (`partner_id`); `useWorkshopAdminStore.ts:201-224`; `PartnersTab.tsx:57-72` | Cột `partner_id` có sẵn, admin RLS có | Không hiển thị, `addWorkshop` không set `partner_id` | Không biết đối tác nào đã onboard; trùng bản ghi | Cột “Hồ sơ xưởng” trong bảng đối tác + set `partner_id` khi tạo | vcube-workshop |
| G3-FEAT-02 · P1 · S · UI-only | Ops | Duyệt nhanh nhiều xưởng, thấy tuổi chờ | `WorkshopsTab.tsx:134-272`; `Group1Kpi.tsx:21-29` | Filter “Chờ duyệt” có | KPI không bấm được; không bulk; không cột ngày tạo/tuổi | Xử lý 10 xưởng = 10 lần bấm, dễ bỏ sót | KPI link tới filter; thêm checkbox + “Duyệt đã chọn” | vcube-admin-ux |
| G3-FEAT-03 · P1 · M · data-now | Partner ops | Xem/duyệt máy **theo xưởng** | `WorkshopsTab.tsx:236-246`; `group1Shared.ts:8-12`; `harden_rls:762-768` | `workshop_machines` + policy admin sẵn | Nút “Xem Đội Máy” mở `printer_fleet` toàn hệ thống; không có UI `workshop_machines` | Chẩn đoán sai xưởng thiếu máy | Tab “Máy của xưởng” đọc `workshop_machines` theo `workshop_id` | vcube-workshop |
| G3-FEAT-04 · P1 · S · data-now | Ops | Sửa/xoá xưởng sau khi tạo | `Group1WorkshopsPanel.tsx:274-283,389-423`; `useWorkshopAdminStore.ts:236-245` | Store có `updateWorkshop/deleteWorkshop` (chỉ RAM) | Không có UI sửa/xoá; `updateWorkshop` không ghi DB | Sai địa chỉ/đơn giá phải tạo lại | Thêm modal sửa ghi `workshop_profiles` (cột an toàn) | vcube-workshop |
| G3-FEAT-05 · P1 · S · UI-only | Catalog | Tìm/lọc danh mục nhựa | `MaterialsSection.tsx:20-135` | Cùng repo có `DataTable` filter pattern | Không search/filter/sort/pagination/empty | 30+ vật liệu phải cuộn mắt | Thêm search + filter loại + empty state | vcube-commerce |
| G3-FEAT-06 · P1 · M · data-now | Catalog | Lưu được “chưa khai” đúng schema | `PricingConfigPanel.tsx:589-612`; `20260901_baseline_schema.sql:62-77` | Cột nullable, UI có `—` | Bắt buộc 10 số gồm tồn ⇒ ép nhập số giả | Vi phạm data-honesty, dữ liệu rác | Chỉ bắt `name`; cảnh báo (không chặn) ô thiếu cho tính giá | vcube-po |
| G3-FEAT-07 · P2 · S · data-now | Catalog | SKU duy nhất, ảnh thật | `AccessoriesManager.tsx:132-165`; `AccessoryFormFields.tsx:232-260`; schema `accessories:108` | — | Không check trùng SKU; ảnh chỉ URL; không export | Trùng mã khi nhập kho; ảnh ngoài domain | Check SKU client + unique index (DB-later); upload Storage | vcube-commerce |
| G3-FEAT-08 · P1 · S · data-now | Ops | Field sửa được thì phải lưu được | `PartnersTab.tsx:146-223`; `database.ts:852-877`; `mappers.ts:568-572` | Cột DB có | Form cho sửa người phụ trách/máy rảnh/queue nhưng `saveWorkshopPartner` bỏ qua; `activePrintersCount` ghi vào `active_jobs_count` (nghĩa khác) | Admin sửa xong reload mất; số “máy” thực là “job” | Ghi đủ cột hoặc bỏ field; đổi nhãn theo cột thật | vcube-security |
| G3-FEAT-09 · P2 · S · data-now | Ops | Khai đủ thông số máy | `Group1WorkshopsPanel.tsx:432-447`; `Group1Modals.tsx:185-254` | `printer_fleet` có `bed_dimensions/model/nozzle` | Form tạo máy luôn ghi `null` khổ in/model/nozzle | Không tính được build volume/cost chính xác | Thêm 3 ô (nullable) vào modal | vcube-workshop |
| G3-DB-01 · P2 · M · DB-later | PO | Tồn kho theo xưởng + audit | `20260901_baseline_schema.sql:983-995` (`workshop_accessories`), `workshop_materials`; chưa có audit stock/price | Bảng có sẵn | Không UI; không audit thay đổi tồn/giá; role nội bộ chỉ UI | Không truy được ai sửa tồn/giá | Thiết kế UI `workshop_materials` + bảng audit chung (A1/A2) | vcube-po |

---

## 7. Candidate keep / merge / remove / add

| Mục | Quyết định | Một dòng lý do |
|---|---|---|
| `partners` | **Giữ + đổi phạm vi** | Đổi thành “Xưởng & đối tác”, mở tab danh sách xưởng (duyệt) trước; tab `workshop_partners` là tab 2. |
| `machines` | **Gộp** vào `partners` thành tab “Máy in” | Cùng một bảng `printer_fleet`, cùng người dùng ops; giảm 1 mục nav và 1 editor trùng. |
| `inventory` | **Giữ, thành màn “Kho vận” duy nhất** | Nơi duy nhất được +/- tồn; gộp CRUD danh mục vào đây thay vì pricing. |
| `materials` | **Gộp** vào Kho vận, tab “Nhựa & Resin” | Panel hiện tại là màn định giá; CTA chính “Lưu công thức” không thuộc việc danh mục. |
| `hardware` | **Gộp** vào Kho vận, tab “Phụ kiện” | Trùng dữ liệu tồn kho với màn inventory; chỉ cần 1 bảng + 1 modal. |
| — | **Bớt** tab “Tồn Kho Nhựa” của Group1 + sub-tab 5 của pricing | Cùng chức năng, một cái ghi RAM, một cái trùng đường vào. |
| — | **Thêm** “Máy của xưởng” (workshop_machines), “Chờ duyệt xưởng” trên dashboard, export low-stock | Dữ liệu + policy đã có; giảm click và bỏ sót. |

Kết quả nav nhóm “Xưởng & sản xuất”: **5 → 2 mục** (“Xưởng & đối tác”, “Kho vận”); nhãn nguồn
(“catalog” vs “xưởng”) giữ trong tab, đúng ràng buộc PLAN §8.

---

## 8. NOT RUN / giới hạn

- **NOT RUN:** browser 390/768/1440 cho 5 mục (không chạy dev server/Playwright trong phiên này);
  không xác nhận tràn ngang, focus, `pageerror`.
- **NOT RUN:** live Supabase (đăng nhập admin thật, RLS thực thi, dữ liệu `workshop_partners`,
  `printer_fleet`, `materials`, `accessories`). Mọi kết luận RLS là đọc migration, chưa probe.
- **INFERENCE:** các phát biểu “quoting khách không dùng tồn” dựa trên grep `pricingEngine` không
  thấy `stock*`; chưa chạy flow báo giá để xác nhận.
- **Không đọc PII:** chỉ đọc tên cột/mapper, không mở bản ghi đối tác/khách thật.
