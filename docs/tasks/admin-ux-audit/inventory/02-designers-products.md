<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->
> **Snapshot lịch sử (audit Admin 2026-11-16/17).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Kế hoạch hiện hành: [W0](../../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md). Không sửa số đo lịch sử.

# 02 — Inventory: Designer & sản phẩm (nhóm 2/4)

- **Ngày:** 2026-11-17 · **HEAD:** `261d429` (working tree dirty: `src/App.tsx` sửa)
- **Phạm vi:** 2 mục nav canonical `designers`, `products` (+ tab/modal/action/trạng thái). Không gồm DB/RLS/pricing.
- **Phương pháp:** đọc source + policy/mock; **không chạy browser, không gọi DB live** ⇒ mọi kết luận runtime là NOT RUN.
- **Nguồn chuẩn:** `docs/tasks/admin-ux-audit/PLAN.md` §3/§5, `docs/po/marketplace/ADMIN-IA-REVISION.md` §3 (`Designer & sản phẩm` = khu 2, người phụ trách **Catalog**).
- Nhãn: **FACT** = đọc được trong source/DDL; **INFERENCE** = suy từ code; **NOT RUN** = chưa đo runtime.

## 1. Bản đồ nav

| Mục | Route canonical | Alias | Panel | Tab/view |
|---|---|---|---|---|
| Nhà thiết kế & bản quyền | `/admin/designers` | không có (`ADMIN_SECTION_ALIASES` không chứa `designers`) | `Group2DesignersPanel` (lazy, `AdminDashboardView.tsx:36,450-461`) | `designers` · `withdrawals` · `analytics` (state local `Group2DesignersPanel.tsx:36`) |
| Sản phẩm & catalog | `/admin/products` | không có | `AdminProductsPanel` (lazy, `AdminDashboardView.tsx:44-46,490-508`) | 1 view danh sách + 2 modal (tạo/sửa) |

FACT: mục nav lấy nhãn từ `ADMIN_NAV_LAYOUT` (`AdminSidebar.tsx:88-94`); breadcrumb/h1 dùng `findAdminNavEntry` nên không lệch sidebar (`AdminDashboardView.tsx:269-278`). Legend "1 đường vào canonical" của A0 **đã đúng** cho 2 mục này.

Subrole demo (chỉ mock, `roles.ts:46-51`): `catalog` mở được **cả** `designers` + `products`; `ops`/`finance`/`support` không. Live: một role `admin`, panel **không** tự kiểm quyền — cổng là `RoleGuard` + RLS (FACT `AdminDashboardView.tsx:211-212`).

---

## 2. `designers` — Nhà thiết kế & bản quyền

**1) Route/tab.** Xem §1. Tabs là state React, **không** vào URL ⇒ refresh luôn về tab 1 (FACT `:36`).

**2) Câu hỏi màn hình trả lời / CTA.**
- Câu hỏi (theo IA khu 2): “Ai chờ xác minh; trần hoa hồng/trạng thái hồ sơ ra sao?” — chỉ trả lời được **phần đọc**.
- Primary CTA: **Cấu Hình** trên mỗi card → Modal hoa hồng (± huy hiệu) (`:535-543`, `:690-783`).
- Secondary: **Thăng Hạng Nhanh** (chỉ khi có cột `badge_tier`; baseline không có ⇒ ẩn, `:598-606`), **Tải Lại** (`:412-421`), chip filter (`:343-393`).
- Không có: xác minh/từ chối hồ sơ, tạm đình chỉ, tạo designer, xuất CSV, xoá. Destroy action: **không có** (an toàn, nhưng thiếu nghiệp vụ).

**3) Bảng/cột/filter/search/bulk.**
- Danh sách là **card grid 1–2 cột** (`:478-613`): tên, badge (nếu có), email/SĐT (ghép `user_profiles`), `verified_status`, rating, bio, 3 ô royalty/total_sales/total_royalties_earned, footer ngày gia nhập.
- Filter: badge tier (ẩn khi thiếu cột), `verified_status` **chỉ** `all|Verified|Pending` (`:379-392`) — thiếu `Suspended` dù hàm nhãn có (`:22-29`).
- Search: tên + bio + email (`:125-140`) — **không** tìm theo id, SĐT, portfolio.
- Bulk: không. Sort/pagination: không (grid thường).
- Publish/delete/version/license: **không áp dụng** — màn này không đụng `products`.

**4) Modal/form/validation; toast.**
- Modal chỉ 2 trường: slider `royalty_percent` 5–25 (`:741-750`) + badge tier (`:703-721`).
- Validate: slider client-side; **không** có validate DB-side trong UI; badge chỉ ghi khi cột tồn tại (`:158`, store `:326-335`).
- Toast **sau commit** đúng (`:156-171`); lỗi giữ modal mở (`:160-165`); mock prefix `DEMO —` (`:168-170`).
- Body text cảnh báo “10% chỉ là điểm bắt đầu” khi DB null — đúng data-honesty (`:756-760`).

**5) Trạng thái + số 0 vs `—`.**
- Loading: skeleton khi `isLoading && designers.length===0` (`:432-442`); error: `role="alert"` + Thử lại (`:445-458`); empty: EmptyState + CTA sang tab analytics (`:460-476`); `usersError` banner riêng, không chặn danh sách (`:425-429`).
- `—` dùng đúng cho `royaltyPercent/totalSales/rating/totalRoyaltiesEarned` null (`Group2DesignersPanel.tsx:120-122`).
- **Fake/honest:** 3 KPI `Tác Giả Hàng Đầu / Kỹ Sư CAD / Tác giả tiên phong` **luôn `—`** vì `badge_tier` không có trong baseline (chú thích đúng, `:54-64`, `:294-315`) — trung thực nhưng chiếm 3/6 card; card **Chờ Quyết Toán** hardcode `—` (`:329-335`). Tab **Lệnh Rút Tiền** nêu rõ “chưa có bảng yêu cầu rút tiền” và **không** bịa list (`:617-643`).

**6) Nguồn dữ liệu (live/mock).**
- Live: `designer_profiles` qua `supabase.from(...).select(SAFE_DESIGNER_COLUMNS)` (`useDesignerAdminStore.ts:38-39,270-273`) + `dbService.getUsers()` cho email/SĐT (`Group2DesignersPanel.tsx:87`, `database.ts:569`); payout RPC `admin_get_designer_payout` **có trong store** (`:357-375`) nhưng **panel không gọi**.
- Mock: `getMarketplace().admin.people.listDesigners()` (`store:252` → `mock/adminPeople.ts:223-239`); seed 2 actor (A Verified/B Pending), `rating` luôn `null` (`adminPeople.ts:11-14,165-181`); ghi royalty qua `updateRoyalty` 5–25 (`:242-293`).
- Không đọc PII thật trong audit này (chỉ metadata/cột).

**7) Rủi ro/gap** → bảng §4 (DP-*).

**8) Giữ/gộp/bớt/thêm:** **Giữ** mục nav (thuộc khu 2, không trùng nơi khác) · **Giữ 3 tab** `designers`/`withdrawals`/`analytics` theo IA-TARGET §3.4 (gộp `analytics` vào hồ sơ, bớt `withdrawals` **chỉ là option của Q11**, chưa chốt) · **Thêm** action Duyệt/Từ chối + khối payout + lọc “Chờ duyệt”.

---

## 3. `products` — Sản phẩm & catalog

**1)** Một màn, không tab. Modal Sửa + Modal Thêm (luôn mount, chỉ đổi `open`, `AdminProductsPanel.tsx:500-539`).

**2) Câu hỏi / CTA.** Câu hỏi: “Mẫu nào đang bán/chờ duyệt/nháp; mẫu nào thiếu điều kiện để đăng?” — hiện trả lời được bằng **cột** nhưng không lọc được theo trạng thái. Primary CTA: **Thêm Sản Phẩm Mới** (`:434-441`). Secondary: đổi trạng thái inline (`adminProductColumns.tsx:136-172`), sửa (`:182-191`), xoá (`:192-201`). Destructive: xoá **hard delete** có `ConfirmDialog` tone danger, không lý do/undo (`AdminProductsPanel.tsx:348-373`).

**3) Bảng/cột/filter.**
- 8 cột: Ảnh&SP (kèm designer, badge), SKU, Danh mục, Giá bản in, Giá tệp, Chuẩn sẵn sàng in, Trạng thái (select), Thao tác (`adminProductColumns.tsx:38-204`).
- Filter: search tên/SKU (`:376-393`), danh mục (`:397-413`), chuẩn in (`:416-432`). **Không** có: filter trạng thái, designer, sellerType, ngày, “thiếu điều kiện”. Sort mặc định theo tên (`:473`), phân trang DataTable 20/trang.
- Bulk: DataTable hỗ trợ `selectable/bulkActions` (`ui/DataTable.tsx:258-267`) nhưng panel **không dùng**.
- Publish: select trạng thái + publish guard; version/license: license sửa được trong form; **version/file không có UI**.

**4) Modal/form/validation; toast.**
- Form dùng chung tạo/sửa (`AdminProductEditorForm.tsx`): tên*, SKU, danh mục, mô tả, **nhiều URL ảnh** (`:73-134`), 5 specs, 2 giá, tính năng (chỉ tạo), readiness, trạng thái, license, sellerType, designerId (`:156-371`).
- Validate: tạo chặn thiếu tên/ảnh/giá (`AdminProductsPanel.tsx:151-216`); sửa chặn giá trống & ảnh chính rỗng (`:218-253`); publish chỉ chặn khi **transition** sang published (`:267-277`, lib `src/lib/productPublish.ts:179-197`); cổng `digital_assets` cho kênh tệp (`:110-137`).
- Toast: panel toast **sau** `await` — đúng nguyên tắc, nhưng xem PP-01/PP-02/PP-03.

**5) Trạng thái + 0 vs `—`.**
- `isInitialLoading` → skeleton 6 dòng; lỗi khi đã có dữ liệu → banner “dữ liệu cũ” + Thử lại, **không** xoá bảng; lỗi khi chưa có → DataTable error + retry; empty state empty thật (`:302-313`, `:448-493`).
- Giá `0` là cấu hình thật (kênh không bán) nhưng bảng render `0 ₫` y như “miễn phí” — không phân biệt “không bán kênh này” (`adminProductColumns.tsx:82-94`).
- Fake data: không seed giá/ảnh/specs (`adminProductFormModel.ts:49-76`); SKU trống hiện “Chưa có mã” (`adminProductColumns.tsx:70-74`). **Không** có badge tier giả ở màn này.

**6) Nguồn dữ liệu (live/mock).**
- Đọc: `useCatalogData.loadProducts` → live `dbService.getProducts()` (`useCatalogData.ts:148`, `database.ts:265-271`) = bảng `products`, RLS quyết định hàng; mock `admin.catalog.listAll()` = `products + pendingProducts` (`adminCatalog.ts:69-72`).
- Ghi: `insertProduct` / `saveProduct(previousStatus)` / `deleteProduct` (`database.ts:274-324`) — guard publish **client-side** (`src/lib/productPublish.ts`); mock `update/publish/delete` (`adminCatalog.ts:159/116/212`).
- Cổng tệp số: `digital_assets` (`digitalAssets.ts:23-37`, live) / metadata `cadFileUrl` (mock `adminCatalog.ts:75-83`).
- Danh mục: hằng số FE `CATEGORIES` từ `@/data/mockData` (`AdminProductsPanel.tsx:3,407`; form `:22,189`).
- Subrole: chỉ mock `catalog`/`full` mở được mục (`roles.ts:48`).

**7) Rủi ro/gap** → PP-*.

**8) Giữ/gộp/bớt/thêm:** **Giữ** màn (khu 2) · **Gộp** vào cùng khu với Designers thành “Designer & sản phẩm” đã đúng — không cần đổi nav · **Bớt** không có · **Thêm** filter trạng thái + hàng đợi “Chờ duyệt”, bulk publish/archive, xem tệp số, modal chọn designer.

---

## 4. Findings (evidence `file:line`)

> Actor: `catalog` = admin danh mục, `finance` = kế toán, `designer` = tác giả, `system` = code path.

| ID | actor | Kỳ vọng | evidence path:line | Hỗ trợ (FACT/INFERENCE) | Gap | Impact | Fix | Ước lượng · Tag | Owner |
|---|---|---|---|---|---|---|---|---|---|
| DP-01 | catalog | Duyệt/từ chối hồ sơ designer ngay trên màn | `Group2DesignersPanel.tsx:379-392` (chỉ filter), `:143-148` (modal chỉ royalty/badge); `useDesignerAdminStore.ts:147-150,296-335` (update chỉ 2 cột) | FACT: không có action ghi `verified_status` | Khu 2 hỏi “ai chờ xác minh” nhưng **không xác minh được**; hồ sơ `Pending` kẹt vĩnh viễn | P0 | Thêm action Duyệt/Từ chối (+ lý do khi từ chối) + filter chip “Chờ duyệt” làm saved view; cột đã có trong bảng | data-now · S | vcube-designer |
| DP-02 | finance | Xem thông tin nhận tiền để chi trả | `useDesignerAdminStore.ts:357-375` (RPC `admin_get_designer_payout` có sẵn) — panel không import/gọi: chỉ `Group2DesignersPanel.tsx:39-51` | FACT: hàm tồn tại nhưng 0 call site (grep toàn repo) | Admin không thấy bank/MST dù RPC sẵn; card bank render từ cột đã drop | P1 | Gọi `loadPayoutInfo(id)` khi mở modal + khối “Nhận tiền” (read-only, chỉ admin) | data-now · S | vcube-money |
| DP-03 | catalog | KPI phải dẫn tới hành động | `Group2DesignersPanel.tsx:294-315` (3 card `—` do thiếu `badge_tier`), `:329-335` (Chờ Quyết Toán hardcode `—`) | FACT: 4/6 card không có nguồn hoặc luôn `—` | 4/6 card chiếm chỗ đầu màn, lặp lại thông điệp “không có cột” | P1 | Thu còn 2 card (Tổng, Hoa hồng ghi nhận) + **một** dòng cảnh báo “huy hiệu chưa có nguồn”; bỏ card Chờ Quyết Toán | UI-only · S | vcube-admin-ux |
| DP-04 | catalog | Không hiển thị dữ liệu đã bị drop khỏi schema | `Group2DesignersPanel.tsx:579-589`; `useDesignerAdminStore.ts:59-64,211-215` (`bankName/bankAccount/taxId` luôn `null`) | FACT: T20 đã tách sang `designer_payout_info` | Khối “Bank info” chỉ còn `portfolioUrl`; nhãn gợi ý có bank ⇒ gây hiểu sai | P2 | Xoá nhánh bank/tax, chỉ hiện portfolio; thêm payout ở DP-02 | UI-only · S | vcube-designer |
| DP-05 | catalog | Thao tác đổi hạng có xác nhận/undo | `Group2DesignersPanel.tsx:178-195` (PATCH ngay, toast sau), `:598-606` | INFERENCE: baseline không có cột ⇒ nút ẩn; code chết nếu bật cột | Ghi đè hạng không confirm, không audit | P2 | Bỏ nút khỏi card; đổi hạng qua modal (đã có) + audit sau | UI-only · S | vcube-admin-ux |
| DP-06 | catalog | Deep-link tới tab đang xem | `Group2DesignersPanel.tsx:36,242-276` (state `activeTab`) | FACT: không sync URL | Refresh/share mất tab; breadcrumb chỉ “Nhà thiết kế” | P2 | `?tab=withdrawals` / `?tab=analytics` qua `useSearchParams` như `?queue=` của orders | UI-only · S | vcube-admin-ux |
| DP-07 | catalog | Danh sách 20+ designer dùng được | `Group2DesignersPanel.tsx:478-613` (grid 2 cột, không pagination/sort/selection) | FACT | Danh sách dài phải scroll; không sắp theo doanh số/ngày | P2 | Đổi sang `DataTable` (đã có) hoặc thêm sort + “xem thêm” | UI-only · M | vcube-admin-ux |
| DP-08 | catalog | Nhãn đúng nghĩa cột | `Group2DesignersPanel.tsx:217` (`header: 'total_sales'`), `:569-575` (“Hoa Hồng **Đã Trả**” cho `total_royalties_earned`) | FACT | Enum/tên cột lộ ra UI; “earned” ≠ “đã trả” | P2 | “Doanh số ghi nhận” / “Hoa hồng ghi nhận” | UI-only · S | vcube-designer |
| DP-09 | catalog | Data access qua tầng service | `useDesignerAdminStore.ts:2,270-273` (store gọi `supabase` trực tiếp) | FACT: AGENTS yêu cầu đi qua `src/backend/supabase/*` | Bỏ qua lớp service, khó test/khó chặn lỗi | P2 | Chuyển `listDesignerProfiles()` vào `database.ts`/service rồi store gọi service | UI-only · M | vcube-admin-ux |
| DP-10 | catalog | Điều hướng tab bằng bàn phím/đọc màn hình | `Group2DesignersPanel.tsx:242-276` (`<button>` trơn, không `role="tab"`, `aria-selected`) | FACT | SR không biết tab nào đang chọn | P2 | Dùng `role="tablist"/tab"` + `aria-selected`, hoặc component Tab chung | UI-only · S | vcube-admin-ux |
| DP-11 | catalog | Từ hồ sơ mở được sản phẩm của tác giả | `Group2DesignersPanel.tsx:592-608` (footer chỉ có ngày + thăng hạng); `AdminProductsPanel.tsx:76-78` (filter không có designer) | FACT: không link 2 chiều | Xác minh/duyệt listing của một tác giả phải tự tìm ở màn khác | P2 | Nút “Sản phẩm của tác giả” → `/admin/products?designer=<id>` + filter designer | UI-only · S | vcube-designer |
| PP-01 | catalog | Không báo “đã lưu” khi DB rollback | `AdminProductsPanel.tsx:278-285` (toast thành công sau `await`); `useCatalogData.ts:463-470` (live: rollback + toast lỗi, **không throw**) | FACT | **Báo thành công giả** + đóng modal dù DB từ chối ⇒ admin tưởng đã lưu | P0 | `handleUpdateProduct` trả `WriteResult`/throw; panel chỉ toast khi `success` | data-now · S | vcube-commerce |
| PP-02 | catalog | Không báo “đã xóa” khi DB rollback | `AdminProductsPanel.tsx:366-371`; `useCatalogData.ts:499-507` (fail ⇒ rollback + toast, không throw) | FACT | Toast “Đã xóa sản phẩm” sau khi rollback ⇒ sản phẩm còn nhưng admin tin đã xoá | P0 | Như PP-01 (trả kết quả, không throw ngầm) | data-now · S | vcube-commerce |
| PP-03 | catalog | Một toast cho một hành động | `useCatalogData.ts:418,469,506` (handler toast) + `AdminProductsPanel.tsx:213,284,370` (panel toast) | FACT (live): 2 toast/hành động | Nhiễu, dễ đọc nhầm 2 sự kiện | P1 | Toast chỉ ở panel (sau commit); handler im lặng khi thành công | UI-only · S | vcube-admin-ux |
| PP-04 | catalog | Chống submit trùng | `AdminProductsPanel.tsx:151-216` (không có `isSaving`); `AdminProductEditorForm.tsx:388-395` (nút submit không disable) | FACT (so sánh: designer modal có `isSavingDesigner`) | Double-click ⇒ 2 `prod-<Date.now()>` ⇒ 2 listing trùng | P1 | Thêm state `isSaving` + disable nút trong lúc `await` | UI-only · S | vcube-admin-ux |
| PP-05 | catalog | Thấy ngay danh sách “chờ duyệt” | `AdminProductsPanel.tsx:76-78,294-300,395-432` (không có filter status); badge `AdminSidebar.tsx:129-145` + `AdminDashboardView.tsx:283` = **tổng** products | FACT | Khu 2 hỏi “mẫu nào cần duyệt/gỡ” nhưng phải tự soi từng dòng select | P1 | Chip trạng thái (Chờ duyệt/Nháp/Đang bán) + badge đếm “chờ duyệt” | data-now · S | vcube-designer |
| PP-06 | catalog | Lưu nháp trước, hoàn thiện sau | `AdminProductsPanel.tsx:162-168` (chặn cả khi `status=draft` nếu thiếu URL ảnh) | FACT | Không thể tạo nháp khi chưa có ảnh ⇒ phải bịa URL hoặc bỏ việc | P1 | Chỉ bắt ảnh khi target status = published (guard đã có sẵn) | UI-only · S | vcube-designer |
| PP-07 | catalog | Gỡ bán an toàn thay vì xoá | `AdminProductsPanel.tsx:348-373` + `adminProductColumns.tsx:192-201`; `productStatus.ts:131-136` có `archived` | FACT: chỉ có hard delete | Xoá mất listing/có thể ảnh hưởng quyền tải của người mua | P1 | Mặc định “Lưu trữ”; delete chỉ khi chưa từng bán (kiểm `digital_assets`/order_items) | UI-only · S (audit: DB-later) | vcube-designer |
| PP-08 | catalog | Biết mẫu đã có tệp số / format / version | `AdminProductsPanel.tsx:110-137` (chỉ `countDigitalAssets`); `AdminProductEditorForm.tsx:242-271` (chỉ giá); `types/index.ts:40-43` (`cadFileUrl/cadFormat/fileSizeBytes/thumbnailUrl` có trong type) | FACT: không render/không sửa 4 trường này | Publish bị chặn bởi tệp mà admin không thấy đường sửa; license/version không kiểm soát được | P1 | Khối “Tệp số” read-only (đếm + format + size + link) ở modal; upload/version = DB-later | data-now · M | vcube-designer |
| PP-09 | catalog | Liên kết designer bằng tên, không bằng UUID | `AdminProductEditorForm.tsx:356-370` (input text UUID) | FACT | Gõ sai UUID ⇒ publish bị chặn hoặc gán nhầm tác giả | P1 | Picker từ `designer_profiles` (đã có nguồn); hiển thị tên + id | data-now · S | vcube-designer |
| PP-10 | catalog | Publish là thao tác có xác nhận | `adminProductColumns.tsx:136-172` (select commit ngay), `:159` (`h-10` = 40px) | FACT | Một cú chạm mở bán; không undo; target < 44px trên mobile | P2 | Confirm nhẹ cho transition draft→published, hoặc undo toast; nâng target `h-11` | UI-only · S | vcube-admin-ux |
| PP-11 | catalog | Thao tác hàng loạt | `AdminProductsPanel.tsx:467-493` (không truyền `selectable/bulkActions`), `ui/DataTable.tsx:258-267` (đã hỗ trợ) | FACT | Gỡ/publish 10 mẫu = 10 lần bấm; dễ sót | P2 | Bật selection + bulk Publish/Archive/Delete (dùng đúng guard từng dòng) | UI-only · M | vcube-admin-ux |
| PP-12 | catalog | 390 dùng được không cần kéo ngang 8 cột | `AdminProductsPanel.tsx:467-493`; `ui/DataTable.tsx:601` (`overflow-auto`, không có chế độ card) | FACT (DataTable không đổi layout theo breakpoint) | Mobile: kéo ngang để thấy giá/trạng thái/action | P2 | Chế độ card ≤640px cho 4 cột chính (SP/giá/trạng thái/action) | UI-only · M | vcube-admin-ux |
| PP-13 | catalog | Không mất bản nháp khi đóng modal | `ui/Modal.tsx:167` (`closeOnBackdropClick` mặc định true) + `AdminProductsPanel.tsx:500-520` (không guard dirty) | INFERENCE từ default props | Esc/click nền ⇒ mất toàn bộ form, không cảnh báo | P2 | Chặn backdrop/Esc khi form dirty + ConfirmDialog “Bỏ thay đổi?” | UI-only · S | vcube-admin-ux |
| PP-14 | catalog | Sửa được dữ liệu storefront dùng để lọc | `types/index.ts:25-33,43` (`tags/supportedMaterials/colors/printTime/thumbnailUrl`) — form không có trường: `AdminProductEditorForm.tsx:156-371` | FACT | Listing thiếu tag/vật liệu/thumbnail không sửa được từ admin | P2 | Thêm 3 trường (tags, materials, thumbnail) — schema đã có | UI-only · M | vcube-designer |
| PP-15 | catalog | Màn có tiêu đề + số lượng | `AdminProductsPanel.tsx:346-443` (header chỉ search/filter/CTA); h1 chỉ `sr-only` từ dashboard `AdminDashboardView.tsx:560` | FACT | Không biết đang lọc còn bao nhiêu/không có CTA ngữ cảnh | P2 | `PageHeader` nhẹ: “Sản phẩm & catalog · n mục (x chờ duyệt)” | UI-only · S | vcube-admin-ux |
| PP-16 | catalog | Nhãn danh mục một nguồn | `AdminProductsPanel.tsx:3,407`; `AdminProductEditorForm.tsx:22,189` (`CATEGORIES` từ `@/data/mockData`) | FACT: danh mục là hằng FE, không phải bảng | Đổi taxonomy phải sửa code, dễ lệch storefront/DB | P2 | Ghi rõ nguồn hoặc đọc từ bảng danh mục (DB-later) | UI-only · S | vcube-admin-ux |
| PP-17 | catalog | Có vết ai publish/đổi giá | `AdminAuditLogPanel` chỉ đọc `setting_audit` (ngoài scope file này) — publish/price không ghi audit | INFERENCE (theo `ADMIN-IA-REVISION.md:23`) | Không truy được ai mở bán/đổi giá | P2 | Bảng audit chung + trigger (A1) | DB-later · L | vcube-security |
| PP-18 | catalog | Empty state nói đúng nguyên nhân | `AdminProductsPanel.tsx:486-492` (luôn “Không tìm thấy sản phẩm nào phù hợp”) | FACT: không phân biệt catalog rỗng vs filter rỗng | Catalog 0 hàng vẫn bị nói như “lọc không khớp” ⇒ admin tưởng còn dữ liệu | P2 | Rẽ nhánh: `products.length === 0` ⇒ “Catalog chưa có sản phẩm” + CTA thêm | UI-only · S | vcube-admin-ux |
| X-01 | catalog | Panel không tự đặt tên khác nav | `Group2DesignersPanel.tsx:230-232` (“Quản Trị Nhà Thiết Kế & Bản Quyền”) vs nav `AdminSidebar.tsx:91` | FACT | 2 nhãn cho 1 màn (A0 chỉ hợp nhất sidebar/breadcrumb) | P2 | Dùng `title` từ nav hoặc bỏ h2 trùng | UI-only · S | vcube-admin-ux |

**Tổng:** 30 findings — P0: 3 · P1: 9 · P2: 18. Tag: `UI-only` 22 · `data-now` 7 · `DB-later` 1.

## 5. Candidate keep / merge / remove / add

| Hạng mục | Quyết định | Một dòng lý do |
|---|---|---|
| Nav `designers` | **Giữ** | Khu 2 canonical, không trùng; thiếu action chứ không thiếu màn. |
| Nav `products` | **Giữ** | Là nơi duy nhất publish/giá/ảnh; cần thêm filter trạng thái + bulk. |
| Tab `withdrawals` | **Giữ tạm (Q11)** | Không có bảng/RPC yêu cầu rút tiền ⇒ tab chỉ là banner; bớt tab **chỉ là option Q11**, chưa chốt (IA-TARGET §3.4 giữ 3 tab). |
| Tab `analytics` | **Gộp** | Cùng nguồn `designer_profiles`, không có doanh thu thật ⇒ thêm cột vào danh sách thay vì tab riêng. |
| 3 KPI badge tier + “Chờ Quyết Toán” | **Bớt** | Không có cột/nguồn; 4/6 card luôn `—`. |
| Action “Thăng Hạng Nhanh” | **Bớt** | Đường tắt ghi DB không confirm/audit; modal đã làm được. |
| Action “Duyệt hồ sơ designer” | **Thêm** | Câu hỏi chính của khu 2 hiện không có nút nào trả lời được. |
| Khối “Thông tin nhận tiền” | **Thêm** | RPC `admin_get_designer_payout` đã có, UI chưa nối. |
| Filter trạng thái + chip “Chờ duyệt” (products) | **Thêm** | Hàng đợi duyệt listing hiện không tồn tại trong UI. |
| Bulk publish/archive (products) | **Thêm** | DataTable đã hỗ trợ; catalog làm việc theo lô. |
| Nút “Sản phẩm của tác giả” (designers) | **Thêm** | Nối 2 màn trong cùng khu, giảm 2 lần tìm kiếm thủ công. |

## 6. Chưa đo / chưa kết luận

- **NOT RUN:** browser 390/768/1440 (chưa mở app) ⇒ mọi phán đoán mobile/a11y ở trên là INFERENCE từ class Tailwind/primitive, chưa phải bằng chứng runtime.
- **NOT RUN:** đọc/ghi DB live (`designer_profiles`, `products`, `digital_assets`) — không xác nhận RLS thực tế cho `catalog` role (chỉ có 1 role `admin` live) và không xác nhận `royalty_percent` có CHECK 5–25 ở DB.
- **UNKNOWN:** policy `products` cho admin publish/`designer_id` và trigger `fn_asset_sold` ảnh hưởng delete (cần `docs/security/*` + probe riêng, ngoài scope audit này).
- **UNKNOWN:** `designer_profiles.verified_status` có enum/CHECK giới hạn giá trị không (UI coi `Verified|Pending|Suspended`).
