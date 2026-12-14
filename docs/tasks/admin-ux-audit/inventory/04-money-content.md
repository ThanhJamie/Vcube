<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=audit-a1-money-content -->

> **Snapshot lịch sử (audit Admin 2026-11-16/17).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Kế hoạch hiện hành: [W0](../../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md). Không sửa số đo lịch sử.

# Inventory A1 — nhóm 4: Tiền & nội dung

Phạm vi: 6 mục nav `pricing`, `quote-calc`, `storefront`, `seo`, `settings`, `audit-log` (+ alias `pricing-engine`,
`pricing-setup`, `cost-rules`, `materials`, `hardware` khi chúng mở cùng panel). Read-only: **không** sửa source/DB.

Cách đọc: **FACT** = đọc được trong source/DDL deployed · **INFERENCE** = suy ra từ source nhưng chưa chạy ·
**NOT RUN** = chưa đo (browser/live DB). Browser mock **không** được tính là bằng chứng runtime.

Baseline: `docs/tasks/admin-ux-audit/PLAN.md` §3/§5, `docs/po/marketplace/ADMIN-IA-REVISION.md`,
`src/frontend/components/admin/AdminSidebar.tsx`, `src/frontend/views/AdminDashboardView.tsx`.

---

## 1. Map (FACT)

| Nav | Nhãn sidebar | Route canonical | Alias mở cùng panel | Panel | Tab con |
|---|---|---|---|---|---|
| `pricing` | Công thức giá | `/admin/pricing` | `pricing-engine`, `pricing-setup`, `cost-rules` (đều `initialSubTab=formula`) | `Group4PricingEnginePanel` → `PricingConfigPanel` | 1 Công thức · 2 Nhựa & Resin · 3 Đội máy in · 4 Phụ kiện & Đóng gói · 5 Kho & vị trí kệ · 6 Dự toán BOM |
| `quote-calc` | Báo giá dự toán | `/admin/quote-calc` | — (`initialSubTab=estimator`) | **cùng** `Group4PricingEnginePanel` | nhảy thẳng tab 6; header/tab 1–5 vẫn hiện |
| `materials` (nav nhóm Xưởng) | Kho catalog · Nhựa & Resin | `/admin/materials` | — | **cùng** `Group4PricingEnginePanel` | `materials` |
| `hardware` (nav nhóm Xưởng) | Kho catalog · Phụ kiện | `/admin/hardware` | — | **cùng** `Group4PricingEnginePanel` | `accessories` |
| `storefront` | Trang chủ & nội dung | `/admin/storefront` | — | `AdminStorefrontPanel` (+`StorefrontPreview`) | hero · announcement · workflow · estimator · facilities · customIdea |
| `seo` | SEO | `/admin/seo` | — | `AdminSeoPanel` | meta · serp · social · schema |
| `settings` | Cài đặt hệ thống | `/admin/settings` | — | `AdminSettingsPanel` | không tab (2 cột: pháp nhân / liên hệ & chính sách) |
| `audit-log` | Nhật ký thay đổi | `/admin/audit-log` | — | `AdminAuditLogPanel` | không tab (bảng + filter + modal) |

Bằng chứng map: `AdminSidebar.tsx:46-54` (alias), `:76-127` (layout + nhãn), `:151-171` (lọc theo subrole);
`AdminDashboardView.tsx:76-89` (`PRICING_INITIAL_SUBTAB`), `:184-192` (`validSections`), `:388-417` (pricing tab),
`:490-549` (storefront/seo/settings/audit), `:720-731` (CTA “Báo giá BOM” toàn console).

Ghi chú **FACT**: `quote-calc`, `materials`, `hardware` **không phải màn riêng** — chúng chỉ mở `PricingConfigPanel`
ở sub-tab khác. Panel này có banner cứng “DANH MỤC & ĐỊNH GIÁ” (`Group4PricingEnginePanel.tsx:37-44`), nên nhãn
sidebar/breadcrumb và nhãn trong panel là **hai nguồn** cho cùng một màn.

---

## 2. Inventory từng mục

### 2.1 `pricing` — Công thức giá (+ 3 alias)

1. **Route/panel/tab**: xem §1. Sub-tab là state nội bộ (`PricingConfigPanel.tsx:74-82`), **không** nằm trong URL ⇒
   không deep-link được tới tab 3 (máy in) hay tab 5 (kho); `keepAlive:false` cho cả 7 route con
   (`AdminDashboardView.tsx:400-402`) ⇒ rời mục là **unmount** mọi form dở.
2. **Câu hỏi màn hình trả lời**: “Giá thành một chiếc được cấu tạo từ những biến số nào và đã đủ số để engine tính
   chưa?” CTA chính: **Lưu Toàn Bộ Cấu Hình** (header, mọi tab — `PricingHeader.tsx:41-48`) và
   **Lưu Toàn Bộ Cấu Hình Công Thức** (cuối tab 1 — `pricing/FormulaTab.tsx:32-40`). CTA phụ: **Điền lại gợi ý
   Inkiri** (`PricingHeader.tsx:30-40`) — chỉ điền form, không ghi DB (`PricingConfigPanel.tsx:466-474`).
   Hành động phá huỷ: xoá vật liệu / xoá máy in, đều qua `ConfirmDialog` và chặn khi còn 1 bản ghi
   (`PricingConfigPanel.tsx:678-684, 813-819, 905-934`).
3. **Form/validation/save/dirty/audit**: 2 kho ghi tách rời — `pricing_configs` (formula, `PricingConfigPanel.tsx:85-133,
   369-390`) và `pricing_global_settings` (VAT/điện/nhân công/phí nền tảng, `:139-185, 393-460`).
   Validate cạnh ô: 27 trường bắt buộc công thức (`:268-303`), vật liệu 9 trường (`:589-613`), máy in 10 trường
   (`:722-748`); ô trống = *chưa cấu hình*, không mặc định (`:244-247`). **Không có dirty state** cho công thức:
   không “Chưa lưu”, không chặn rời màn (đối lập với Storefront/SEO có `isSaved`). Audit do service ghi
   (`settingsService.ts:842-884` gọi `auditPatch('pricing_global_settings', …)`), panel không hiển thị audit.
4. **Trạng thái**: đọc — banner theo `dbFormulaState` (`loading|missing|loaded|error`, `PricingConfigPanel.tsx:95-133,
   PricingHeader.tsx:100-121`); lỗi đọc thì **chặn lưu** (`:371-374`). Băng-rôn “đang dùng số mẫu Inkiri” có
   (`PricingHeader.tsx:52-98`). Tab 2/3: card grid (`MaterialsSection.tsx:25-42`), modal thêm/sửa
   (`:130-140`); **không** search/filter/bulk/empty-state riêng (mảng rỗng ⇒ chỉ tiêu đề “(0)”).
5. **Nguồn dữ liệu**: `settingsService` cache ← `pricing_configs` (view `pricing_config`, `security_invoker=true`) và
   `pricing_global_settings`; vật liệu/máy in/phụ kiện ← `useCatalogData` (`materials`, `printer_fleet`, `accessories`,
   `dbService.getMaterials/getPrinters/getAccessories`, `useCatalogData.ts:255-274`). Ghi:
   `handleUpdatePricingConfig` → `savePricingConfig` (`useSiteSettings.ts:124-144`), `handleUpdateMaterials` →
   `dbService.saveMaterial/deleteMaterial` có rollback (`useCatalogData.ts:284-330`), **nhưng**
   `handleUpdatePrinters` chỉ fire-and-forget (`:325-336`). Mock mode: `settings` đọc fixture, ghi bị chặn
   (`useSiteSettings.ts:31,124`), catalog cũng chặn (`useCatalogData.ts:286-289`). Subrole: `finance` mở được,
   `catalog` mở được qua `materials/hardware` (xem MC-14).
6. **Rủi ro chính**: MC-04, MC-05, MC-06, MC-07, MC-12, MC-13, MC-14, MC-19 (một phần), MC-20, MC-25.

### 2.2 `quote-calc` — Báo giá dự toán

1. **Route/panel/tab**: `/admin/quote-calc` → cùng `PricingConfigPanel` với `initialSubTab='estimator'`
   (`AdminDashboardView.tsx:86`); người dùng vẫn thấy header công thức + 6 tab (tab 6 đang chọn).
2. **Câu hỏi**: “Đơn in này (vật liệu × máy × khối lượng × giờ × số lượng) giá xuất xưởng là bao nhiêu, lãi bao nhiêu,
   xuất hoá đơn khách thế nào?” CTA chính: **Sao chép dự toán nội bộ** (`WorkshopEstimatorBOM.tsx:325-332`).
   Không có CTA lưu/tạo báo giá trong DB — màn chỉ tính và copy.
3. **Form/validation**: 9 input tự nhập (`:54-64`), ô trống = chưa cấu hình, không đoán số (`:17-18, 50-53`).
   Không submit/validate form: giá trị chỉ được kiểm qua danh sách “thiếu thông số” (`:113-138`). Không lưu, không
   dirty, không audit (không có ghi DB nào).
4. **Trạng thái**: chưa đủ số ⇒ card cảnh báo liệt kê từng thông số thiếu (`:580-595`) và giá hiện `—`; đủ số ⇒
   bảng 8 lớp chi phí + 3 chỉ số (`:597-768`). Thiếu tồn kho phụ kiện ⇒ banner đỏ (`:501-506, 565-569`).
   Không có loading/error riêng; `app_settings` đọc qua cache, thiếu thì bỏ dòng liên hệ (`:66-79, 249-252`).
5. **Nguồn dữ liệu**: props `materials/printers/accessories` + `pricingConfig` (= **`formulaForm` chưa lưu**,
   `PricingConfigPanel.tsx:972-981`) + `app_settings` (hotline/email/legalName/warranty).
   Gọi `calculateManualInkiriEstimate` (`src/utils/pricingEngine.ts`), **không** đọc `pricing_global_settings`.
   Mock: đọc fixture; copy clipboard vẫn chạy.
6. **Rủi ro chính**: **MC-01 (chặn)** + MC-21, MC-24.

### 2.3 `storefront` — Trang chủ & nội dung

1. **Route/panel/tab**: `/admin/storefront`; 6 tab (`AdminStorefrontPanel.tsx:59`) đều là form cùng một bản ghi
   `site_content`; preview cột phải (`StorefrontPreview.tsx`) cập nhật ngay khi gõ, kể cả chưa lưu.
2. **Câu hỏi**: “Chữ/số nào đang hiện trên trang chủ, và nếu tôi đổi thì khách thấy gì?” CTA chính: **Lưu Thay Đổi
   Ngay** (duy nhất một nút cho cả 6 tab — `:166-182`). Không có CTA phụ, không thao tác phá huỷ.
3. **Form/validation/save/dirty**: chỉ validate 2 thứ — email liên hệ hiển thị được (`:106-110`) và phí ship không âm
   (`:114-125`); **không** validate URL ảnh/canonical, không giới hạn độ dài. Save gửi **patch diff**
   (`buildSiteContentPatch`, `useSiteSettings.ts:203-215`) rồi service merge + ghi **cả object**
   (`useSiteSettings.ts:164-188`). Dirty: `isSaved` + nhãn “Chưa lưu” + `beforeunload` (`:60-77, 166-171`).
   Audit: service `saveSiteContent` → `setting_audit` store `site_content`; panel không hiện audit.
4. **Trạng thái**: **không** có loading/empty/error — panel chỉ nhận `siteContent` đã bù mặc định, nên lúc DB chưa đọc
   xong (hoặc đọc lỗi) form **trông như đã cấu hình** (xem MC-02). Preview có nhãn “Mô phỏng” và chú thích
   “hai trường lưu mà chưa hiển thị” cho badge/CTA thông báo (`StorefrontPreview.tsx:129-134`) — trung thực.
5. **Nguồn dữ liệu**: `site_content` (cột thật + phần lớn trường trong `settings` jsonb —
   `settingsService.ts:888-930`); consumer: `HomeView.tsx:346-353`, `AppOverlays.tsx:66-67,165-166`,
   `Tool3DView.tsx:995-996`. Subrole: chỉ `full` (không có trong `ROLE_SECTIONS`, `roles.ts:46-51`).
6. **Rủi ro chính**: MC-02, MC-03, MC-19, MC-22.

### 2.4 `seo` — SEO

1. **Route/panel/tab**: `/admin/seo`; 4 tab (`AdminSeoPanel.tsx:24`) — meta, SERP simulator, social card, schema/robots.
2. **Câu hỏi**: “Tiêu đề/mô tả/OG có đủ chuẩn để Google và mạng xã hội hiển thị đúng không?” CTA chính:
   **Lưu Cấu Hình SEO** (disabled khi đã lưu — `:119-132`). Không có CTA phụ/phá huỷ.
3. **Form/validation**: chỉ đếm ký tự + tô màu khuyến nghị (`:208-216, 248-256`), **không chặn** lưu khi vượt 65/160
   hay URL sai. JSON-LD là textarea tự do, **không** parse/validate JSON (`:651-657`). Save cùng cơ chế patch như
   Storefront (`:70-86`), dirty + `beforeunload` có (`:26-45`).
4. **Trạng thái**: ô trống hiển thị trống + “— Chưa cấu hình” ở score card (`:373-405`); OG thiếu ⇒ khung trống,
   không gọi ảnh mẫu (`:408-430`) — đúng data-honesty. Nhưng tab SERP/social **bịa nội dung** (MC-11).
5. **Nguồn dữ liệu**: `site_content.seo_*` (map `settingsService.ts:487-494`). Tiêu thụ thật: chỉ `HomeView` →
   `SEOHead` (title/description/og:image/og:url) (`HomeView.tsx:346-353`, `SEOHead.tsx:20-66`).
   `seoRobotsIndex` / `seoStructuredData` / `seoKeywords` **không** được đọc ở đâu (MC-08/MC-09).
   Subrole: chỉ `full`.
6. **Rủi ro chính**: MC-08, MC-09, MC-10, MC-11, MC-19, MC-22.

### 2.5 `settings` — Cài đặt hệ thống

1. **Route/panel/tab**: `/admin/settings`; 1 màn, 2 cột: Pháp nhân & xuất hoá đơn / Liên hệ & chính sách
   (`AdminSettingsPanel.tsx:283-375`).
2. **Câu hỏi**: “Thông tin pháp lý nào sẽ in lên hoá đơn/báo giá và ai là đầu mối liên hệ?” CTA chính: **Lưu Cài Đặt**
   (`:271-279`). Không có CTA phụ.
3. **Form/validation/save/dirty**: validate client đúng luật service cho MST/hotline/email/số TK (`:80-95`), lỗi server
   gắn về ô (`:200-210`); ô trống gửi `null` = chưa cấu hình (`:64-65,185-195`). Save `saveAppSettings` (audit
   `setting_audit` store `app_settings`). **Không có nhãn “Chưa lưu”**, không chặn rời màn; nút Lưu **luôn bật**
   (kể cả khi chưa sửa) — ngược với Storefront/SEO (MC-18). `dirty` chỉ dùng để không ghi đè form đang gõ
   (`:151-160`).
4. **Trạng thái**: dòng status đọc/ghi rõ nguồn (`:220-229`), mock có banner DEMO + **không** render nút Lưu
   (`:262-280`) — mẫu tốt. Lỗi đọc hiển thị nguyên văn nhưng **không** chặn lưu.
5. **Nguồn dữ liệu**: `app_settings` (9 cột, `useSettings.ts:128-131`, `settingsService.ts:809-840`).
   Đây là **nguồn thứ hai** của hotline/email so với `site_content` (MC-03). Subrole: chỉ `full`.
6. **Rủi ro chính**: MC-03, MC-17, MC-18.

### 2.6 `audit-log` — Nhật ký thay đổi

1. **Route/panel/tab**: `/admin/audit-log`; 1 bảng + 2 filter + modal chi tiết (`AdminAuditLogPanel.tsx`).
2. **Câu hỏi**: “Ai đổi cấu hình nào, từ giá trị gì sang gì, lúc nào?” CTA chính: **Làm mới** (`:234-244`);
   hành động phụ: chọn dòng → **Xem** (`:186-196`). Không có thao tác phá huỷ (bảng append-only).
3. **Bảng/filter/validation**: cột thời gian · nguồn · khoá · người đổi · diff rút gọn 44 ký tự · chi tiết
   (`:143-197`); filter **chỉ** `store` (5 giá trị CHECK) + `setting_key` ILIKE, debounce 300 ms (`:120-139, 247-280`).
   Không có filter ngày, không filter người đổi, không phân trang server (trần 200 — `auditLogService.ts:19,68-90`).
   Không có form ghi.
4. **Trạng thái**: loading skeleton + error + retry qua `DataTable` (`:288-302`); empty phân biệt “chưa có bản ghi” và
   “không khớp filter” (`:199-214`); dòng đếm ghi rõ trần (`:282-286`); giá trị nhạy cảm được ẩn ở UI
   (`:68-91`). Mock: báo “Bản demo không có nhật ký” (`useSettings.ts:171-178`) — trung thực.
5. **Nguồn dữ liệu**: `setting_audit` (chỉ đọc) + join `user_profiles(display_name,email)` để có tên
   (`auditLogService.ts:100-121`). **Không** có audit cho order/payment/publish/payout (chỉ `setting_audit`).
   Subrole: `finance` + `full` (`roles.ts:49`).
6. **Rủi ro chính**: MC-15, MC-16, MC-17.

---

## 3. Findings (register)

Cột `gap` mở đầu bằng `P#/effort/tag` (`tag` ∈ `UI-only|data-now|DB-later`). Effort S ≤ nửa ngày, M ≤ 2 ngày, L > 2 ngày.

| ID | actor | Kỳ vọng | Evidence path:line | Hỗ trợ | Gap | Impact | Fix | Owner |
|---|---|---|---|---|---|---|---|---|
| MC-01 | Finance / kỹ thuật xưởng | Bấm Báo giá dự toán và thấy giá khi cấu hình đã đủ | `WorkshopEstimatorBOM.tsx:123-131,174-196`; `pricing/FormulaCoreSections.tsx:45-58,199-210,529-546`; `PricingConfigPanel.tsx:972-981` | FACT | **P0/M/data-now** — estimator bắt buộc `electricityRatePerKWh`, `laborHourlyRate`, `platformCommissionPercent` từ `formulaForm`, nhưng 3 ô này trong UI là `disabled/readOnly` “đã ngừng dùng”; nguồn thật là `pricing_global_settings` (`PricingConfigPanel.tsx:269-271,289-290`). Estimator không nhận `effectivePricingConfig` | Cấu hình mới (3 cột legacy null) ⇒ màn duy nhất của `quote-calc` **không bao giờ ra số**, mà danh sách thiếu lại trỏ về “tab 1” nơi ghi “đừng nhập ở đây”. Có legacy value ⇒ giá dùng số cũ, lệch phí nền tảng so với engine bán hàng | Truyền `pricing_global_settings` (điện/nhân công/phí nền tảng) vào estimator thay 3 field công thức; bỏ 3 mục khỏi `unavailableInputs` | vcube-money |
| MC-02 | Marketing / owner | Form chỉ cho sửa khi đã đọc được dữ liệu thật | `useSiteSettings.ts:43-45,164-188`; `routes/AppRoutes.tsx:432`; `AdminStorefrontPanel.tsx:51-58,103-141`; `AdminSeoPanel.tsx:18-23,70-86` | FACT + INFERENCE | **P1/M/UI-only** — `siteContent` khởi tạo bằng `DEFAULT_SITE_CONTENT`; panel không nhận loading/error; save ghi **full object** merge trên ref đó. INFERENCE: đọc DB lỗi/chậm mà admin sửa 1 ô rồi Lưu ⇒ các ô chưa đọc bị ghi đè bằng nội dung mặc định trong code | Mất nội dung trang chủ/SEO thật, không có cảnh báo, không hoàn tác | Truyền `siteContent` + `loading/error` xuống 2 panel; chặn Lưu đến khi `loaded`; lỗi đọc ⇒ hiện banner + retry | vcube-admin-ux |
| MC-03 | Ops / CSKH | Sửa hotline/email ở một nơi là mọi bề mặt đổi | `AdminSettingsPanel.tsx:341-357` (`app_settings`); `AdminStorefrontPanel.tsx:844-866` (`site_content`); consumer: `HomeView.tsx:1369-1376`, `AppOverlays.tsx:66-67`, `WorkshopEstimatorBOM.tsx:249-252` | FACT | **P1/M/UI-only → DB-later** — 2 cột khác bảng cho cùng một thông tin; storefront/footer đọc `site_content`, báo giá đọc `app_settings` | Sửa “Cài đặt hệ thống” xong footer vẫn số cũ; báo giá gửi khách và trang chủ lệch nhau | Trước mắt: nhãn “nguồn đang dùng” + cảnh báo chéo; sau: chốt 1 nguồn (DB-later) | vcube-po |
| MC-04 | Admin | Lưu máy in chỉ báo thành công khi DB nhận | `useCatalogData.ts:325-336`; `PricingConfigPanel.tsx:788-811` | FACT | **P1/S/UI-only** — `handleUpdatePrinters` fire-and-forget (`.catch(console.warn)`), toast “Đã cập nhật/thêm máy in” báo trước khi DB trả lời | Máy in mới/giá khấu hao không được lưu nhưng admin tưởng đã lưu ⇒ mọi báo giá sau đó sai | Trả `WriteResult` + rollback như `handleUpdateMaterials`; chỉ toast sau `success` | vcube-money |
| MC-05 | Admin | Lỗi ghi vật liệu/phụ kiện thì không báo “đã thêm” | `PricingConfigPanel.tsx:654-658,671-675`; `useCatalogData.ts:284-330` | FACT | **P1/S/UI-only** — handler trả `WriteResult` nhưng chữ ký prop là `void`; panel bỏ qua kết quả, vẫn toast thành công và đóng modal dù state đã rollback | Admin mất dữ liệu vừa nhập (modal đóng) và tin là đã lưu; 2 toast mâu thuẫn ở mock | Await kết quả; lỗi ⇒ giữ modal + hiện lỗi, không toast thành công | vcube-money |
| MC-06 | Ops | “Lưu Toàn Bộ Cấu Hình” lưu đúng những gì nút hứa | `PricingHeader.tsx:41-48`; `PricingConfigPanel.tsx:369-390,393-460` | FACT | **P1/S/UI-only** — nút chỉ gọi `onUpdatePricingConfig` (công thức); VAT/điện/nhân công/phí nền tảng có nút riêng trong mục 0; nút này hiện trên **mọi** sub-tab | Admin sửa mục 0 rồi bấm “Lưu Toàn Bộ” ⇒ mất phần mục 0; đứng ở tab Nhựa bấm nút này ⇒ lỗi validate công thức không liên quan | Đổi nhãn theo phạm vi (“Lưu công thức”), hoặc gộp 1 nút lưu cả 2 kho và chỉ hiện ở tab 1 | vcube-money |
| MC-07 | Finance | Băng-rôn “đang dùng số mẫu” chỉ tắt khi đã lưu thật | `PricingConfigPanel.tsx:383-389` | FACT | **P2/S/UI-only** — `setFormulaIsReference(false)` chạy trước khi kiểm `result.success` | Lưu thất bại nhưng cảnh báo biến mất ⇒ form giữ số Inkiri mà không còn nhãn | Chỉ reset cờ khi `result.success` | vcube-money |
| MC-08 | Marketing | Công tắc robots thực sự đổi hành vi index | `AdminSeoPanel.tsx:606-620`; `SEOHead.tsx:43` | FACT | **P1/S/UI-only** — `SEOHead` hardcode `robots = 'index, follow'`; `seoRobotsIndex` không được đọc ở consumer nào | Công tắc “chặn noindex” là điều khiển giả: admin tưởng đã chặn Google | Hoặc truyền cờ vào `SEOHead`, hoặc bỏ công tắc + ghi rõ chưa hỗ trợ; trạng thái `undefined` phải khác `false` | vcube-admin-ux |
| MC-09 | Marketing | JSON-LD/từ khoá đã lưu là thứ crawler nhận | `AdminSeoPanel.tsx:651-660,282-313`; `HomeView.tsx:346-353`; `SEOHead.tsx:68-80` | FACT | **P2/M/UI-only** — textarea JSON-LD và `seoKeywords` được ghi vào `site_content` nhưng không nơi nào render truyền `schema` từ nội dung này (chỉ `ProductDetailView.tsx:386-` tự dựng schema) | Admin nhập JSON-LD tưởng có structured data; thực tế 0 tác dụng | Nối `seoStructuredData` → `SEOHead schema` (có validate JSON) hoặc ẩn trường + nói rõ | vcube-admin-ux |
| MC-10 | Marketing | Nhãn “Sơ đồ trang tự động” phản ánh đúng file tồn tại | `AdminSeoPanel.tsx:623-637`; `public/sitemap.xml:1-10` | FACT | **P2/S/UI-only** — sitemap production hiện 0 `<url>` (generator chờ domain), panel lại mô tả “bao gồm toàn bộ trang sản phẩm” | Marketing tin sitemap đã phủ sản phẩm; thực tế rỗng | Hiện số URL thật + ngày cập nhật, hoặc nút “chưa sinh — xem runbook” | vcube-admin-ux |
| MC-11 | Marketing | Preview chỉ hiện cái Google/mạng xã hội sẽ nhận từ dữ liệu đã nhập | `AdminSeoPanel.tsx:485-528,565-572` so với `:47-63` | FACT | **P1/S/UI-only** — SERP/social chèn nội dung bịa: “VCUBE Việt Nam”, “Hà Nội & TP.HCM —”, path `› quote › 3d-printing`, 2 sitelink + mô tả vật liệu, “vcube.vn” | Preview đúng data-honesty ở tab 1 nhưng 3 tab còn lại dạy marketing thấy kết quả không tồn tại; tiêu đề trống vẫn hiện link xanh | Bỏ mọi chuỗi hardcode; rỗng thì hiện khung “chưa cấu hình” như tab 1 | vcube-admin-ux |
| MC-12 | Finance | Rời màn khi đang sửa giá phải được cảnh báo | `AdminDashboardView.tsx:400-402`; `PricingConfigPanel.tsx:74-133` (không có `isSaved`) | FACT | **P1/M/UI-only** — không dirty state/`beforeunload`; `keepAlive:false` ⇒ đổi nav là unmount, mất toàn bộ form và **cả** mục 0 | Sửa 27 ô công thức rồi bấm sang mục khác = mất trắng, không cảnh báo | Thêm `isSaved` + nhãn “Chưa lưu” như Storefront; chặn điều hướng trong console khi dirty | vcube-admin-ux |
| MC-13 | Admin | Nhãn nav/breadcrumb/panel khớp nhau và 1 đường vào/màn | `AdminSidebar.tsx:97-116`; `AdminDashboardView.tsx:76-87,388-417`; `Group4PricingEnginePanel.tsx:37-44` | FACT | **P1/M/UI-only** — `materials`,`hardware`,`quote-calc` mở cùng panel có banner “DANH MỤC & ĐỊNH GIÁ”; breadcrumb nhóm là “Xưởng & sản xuất”/“Tiền & đối soát”; tab 5 “Kho & vị trí kệ” trùng màn `/admin/inventory` (`AdminDashboardView.tsx:473-487`) | 3 nhãn cho 1 màn; 2 màn kho; quote-calc mở ra thấy header cấu hình giá | Gộp `pricing+quote-calc` thành 1 mục 2 tab; đưa `materials/hardware` về 1 mục “Kho catalog” (giữ alias); bỏ tab 5 khỏi pricing | vcube-admin-ux |
| MC-14 | Security / Finance | Vai trò demo chỉ sửa được phần của mình | `backend/marketplace/mock/roles.ts:46-51`; `AdminDashboardView.tsx:211-212`; `PricingConfigPanel.tsx:938-956` | FACT | **P1/S/UI-only (DB-later cho role thật)** — gate theo *section*, không theo tab: `catalog` mở `/admin/materials` rồi bấm tab 1 để sửa công thức; `finance` mở tab nhựa/máy in | Mô phỏng quyền tạo cảm giác đã tách nhiệm vụ nhưng vẫn sửa được giá/ danh mục; RLS hiện chỉ có `admin` nên **không** có cổng thật | Ẩn/disable nhóm tab ngoài quyền khi role ≠ `full`, kèm nhãn “chỉ mô phỏng”; A2 mới làm role DB | vcube-security |
| MC-15 | Owner / Finance | Trả lời được “ai đổi giá/đơn này và khi nào” | `AdminAuditLogPanel.tsx:120-141,247-280`; `auditLogService.ts:19,68-90` | FACT | **P1/M/UI-only (phần audit domain: DB-later)** — chỉ `setting_audit`; filter chỉ store + `setting_key`; không filter ngày/người; trần 200 dòng, không tải thêm; không audit order/payment/publish/payout | Không truy được thay đổi ngoài 5 kho cấu hình; điều tra sự cố giá/đơn phải query tay | Thêm filter ngày + người đổi (dữ liệu đã có); đổi nhãn “Nhật ký cấu hình”; audit domain khác để DB-later | vcube-evidence |
| MC-16 | Owner | Lỗi tra tên người đổi không làm mất cả bảng | `auditLogService.ts:100-121` | FACT | **P2/S/UI-only** — lỗi query `user_profiles` `throw` ⇒ panel báo “Không tải được tên người thay đổi” và **không** hiện bản ghi nào | Mất khả năng đọc nhật ký vì lỗi phụ | Fallback: vẫn trả rows với `changedByName=null` + cảnh báo | vcube-evidence |
| MC-17 | Security | Không lưu bank/tax ở dạng đọc được trong audit | `settingsService.ts:760-780`; `AdminAuditLogPanel.tsx:68-91` | FACT + INFERENCE | **P1/M/DB-later** — `writeSettingAudit` ghi nguyên `old_value/new_value` (app_settings gồm `bankAccount`, `taxCode`); chỉ **UI** redact. INFERENCE: ai đọc được `setting_audit` (admin) đọc được số TK | Rò rỉ PII qua nhật ký; không xoá/sửa được (append-only) | Redact ở tầng ghi hoặc cột riêng đã mã hoá; kèm retention | vcube-security |
| MC-18 | Owner | Biết form cài đặt đang có thay đổi chưa lưu | `AdminSettingsPanel.tsx:151-160,176-218,220-229,271-279` | FACT | **P2/S/UI-only** — không nhãn dirty/không chặn rời; nút Lưu luôn bật; `updatedAt` in nguyên ISO | Bấm Lưu khi không sửa (ghi audit rỗng), hoặc rời màn mất chỉnh sửa mà không biết | Dùng `dirty` đã có để hiện nhãn + disable nút; format `updatedAt` | vcube-admin-ux |
| MC-19 | Marketing | Không lưu được dữ liệu không dùng được | `AdminStorefrontPanel.tsx:992-1003,507-515,931-937`; `AdminSeoPanel.tsx:228-236,268-277,318-337` | FACT | **P2/M/UI-only** — không validate URL ảnh/canonical; không giới hạn độ dài title/desc; 2 toggle cùng màn dùng default ngược nhau (`announcementActive` unset = tắt, `customIdeaActive` unset = bật); hotline ở storefront không validate (Settings thì có) | Link ảnh hỏng/SEO quá dài vào DB; admin hiểu sai trạng thái mặc định | Validate `https://` + độ dài mềm; thống nhất “unset” = tắt; dùng chung validator hotline | vcube-admin-ux |
| MC-20 | Admin | Ô thiếu dữ liệu hiện `—`, không hiện `undefined` | `pricing/MaterialsSection.tsx:76` | FACT | **P2/S/UI-only** — `{mat.density} g/cm³` in thẳng giá trị, không qua `isConfiguredNumber` (các dòng dưới đều đã guard) | Bản ghi cũ/thiếu ⇒ “undefined g/cm³” trên card kho | Bọc guard như các dòng cạnh | vcube-admin-ux |
| MC-21 | Kỹ thuật xưởng | Bản copy ra đúng loại tài liệu và chỉ báo copy khi copy được | `WorkshopEstimatorBOM.tsx:272-297,299-300,320-322` | FACT | **P2/S/UI-only** — UI nói “số liệu tham khảo, không phải báo giá chốt”, nhưng text copy là “BẢNG DỰ TOÁN BÁO GIÁ GIA CÔNG” có tên khách + hotline; `navigator.clipboard.writeText` không await/không fallback ⇒ toast “Đã sao chép” kể cả khi bị chặn | Gửi khách bản trông như báo giá chốt; trên http/iframe báo thành công giả | Tách “báo giá khách” vs “dự toán nội bộ” (hoặc đổi tiêu đề text); await clipboard + báo lỗi | vcube-money |
| MC-22 | QA / Admin | Mock không cho bấm Lưu rồi báo lỗi | `AdminStorefrontPanel.tsx:103-141,166-182`; `AdminSeoPanel.tsx:70-86,119-132`; `useSiteSettings.ts:31`; so sánh `AdminSettingsPanel.tsx:262-280` | FACT | **P2/S/UI-only** — mock: nút Lưu vẫn bật, không banner DEMO; bấm ⇒ toast “KHÔNG lưu được: DEMO read-only…”. Settings làm đúng (ẩn nút + banner) | Người xem demo tưởng chức năng hỏng | Dùng chung pattern Settings: mock ⇒ banner + ẩn nút Lưu | vcube-qa |
| MC-23 | QA | 390/768 dùng được bảng/ tab dài | `ui/DataTable.tsx:20-30`; `AdminSeoPanel.tsx:137-193`; `AdminStorefrontPanel.tsx:186-270`; `AdminSidebar.tsx:100-124` | INFERENCE | **P2/M/UI-only** — audit dùng bảng cuộn ngang (không card ở 390); 4–6 tab dạng segmented cuộn ngang không có affordance; nhãn sidebar dài (“Kho catalog · Nhựa & Resin”) | Khó đọc/khó chạm ở 390; dễ bỏ sót tab ngoài viewport | **NOT RUN** — đo ở A4: card-hoá audit ở <768, fade/scroll hint cho tab | vcube-qa |
| MC-24 | Finance | Slider “Hệ số lãi xưởng” phản ánh đúng state | `WorkshopEstimatorBOM.tsx:61-64,471-484` | FACT | **P2/S/UI-only** — `customMarkup` khởi tạo 1 lần từ prop; prop (`formulaForm`) nạp async sau mount ⇒ state `null` nhưng slider kẹp `value=10` + nhãn `—`; min=10 không cho giá trị <10 | Admin thấy “10%” trong khi máy coi là chưa cấu hình, danh sách thiếu nói “ô nhập bên trái” | Đồng bộ khi prop đổi (hoặc lấy trực tiếp từ prop khi chưa sửa); cho phép <10 hoặc đổi sang input số | vcube-money |
| MC-25 | Admin (2 người cùng lúc) | Sửa danh mục giá không xoá việc người khác vừa thêm | `useCatalogData.ts:188-245,284-336` | FACT + INFERENCE | **P1/M/DB-later** — chỉ `products` có realtime; `materials/printer_fleet/accessories` không; handler ghi theo **toàn bộ danh sách** và suy ra “đã xoá” từ snapshot cũ. INFERENCE: 2 admin cùng mở ⇒ lần lưu sau xoá bản ghi của người kia | Mất vật liệu/máy in mới, kèm giá đã cấu hình | Realtime/version cho 3 bảng, hoặc refetch + diff trước khi ghi | vcube-money |

### 3.1 Roll-up

| Sev | ID | Ghi chú |
|---|---|---|
| P0 | MC-01 | Chặn duy nhất: `quote-calc` không ra số |
| P1 | MC-02, 03, 04, 05, 06, 08, 11, 12, 13, 14, 15, 17, 25 | 5 lỗi trung thực dữ liệu khi ghi · 2 nhãn/IA (12,13) · 2 điều khiển giả (08,11) · 1 quyền mock (14) · 1 phạm vi audit (15) · 1 PII (17) · 1 concurrency (25) |
| P2 | MC-07, 09, 10, 16, 18, 19, 20, 21, 22, 23, 24 | Rẻ, làm cùng đợt P1 |

Tag: `UI-only` 21 · `data-now` 1 (MC-01) · `DB-later` 2 (MC-17, MC-25) — cộng phần DB của MC-03/14/15 khi mở role/nguồn thật.

---

## 4. Giữ / gộp / bớt / thêm (đề xuất, chưa chốt)

| Quyết định | Mục | Lý do 1 dòng |
|---|---|---|
| **Giữ** | `pricing` (công thức + 2 kho) | Là nơi duy nhất engine đọc tham số; sửa MC-01/MC-04/05/06/12 là đủ dùng. |
| **Gộp** | `pricing` + `quote-calc` → “Giá & báo giá” (2 tab: Công thức / Dự toán) | Cùng một panel, cùng dữ liệu, 2 mục nav chỉ khác `initialSubTab`; giữ alias `/admin/quote-calc`. |
| **Gộp** | `storefront` + `seo` → “Nội dung web” (2 tab) | Cùng bảng `site_content`, cùng cơ chế patch/dirty/save; đang là 2 form song song dễ lệch (MC-02/03). |
| **Bớt** | tab 5 “Kho & vị trí kệ” trong pricing | Trùng màn `/admin/inventory`; hai chỗ sửa cùng tồn kho. |
| **Đổi nhãn** | `audit-log` → “Nhật ký cấu hình” | Màn chỉ đọc `setting_audit`; nhãn “thay đổi” khiến người dùng chờ audit đơn/thanh toán (MC-15). |
| **Thêm (UI-only)** | nhãn “Chưa lưu” + chặn rời màn ở pricing; banner “nguồn hotline” ở Settings/Storefront; filter ngày + người đổi ở audit | 3 việc rẻ nhất cắt lỗi mất dữ liệu/không truy được thay đổi. |
| **Hoãn (DB-later)** | 1 nguồn liên hệ duy nhất; role nội bộ + RLS; audit order/payment/publish/payout; realtime/version cho kho | Cần schema/contract, không nằm trong đợt UI. |

---

## 5. Giới hạn & NOT RUN

- **NOT RUN**: browser 390/768/1440 cho 6 mục (MC-23 chỉ là suy luận từ class/kích thước); live Supabase
  (`pricing_global_settings` có/không legacy value; `site_content` thật; `setting_audit` thật); clipboard permission.
- **Không đọc** dữ liệu đơn/khách/PII; chỉ đọc policy/schema/luồng service.
- **INFERENCE** đã đánh dấu: MC-02 (kịch bản ghi đè cần DB lỗi), MC-17 (ai đọc được audit), MC-23, MC-25.
- Ngoài phạm vi nhóm 4 (chỉ nêu để tránh trùng): `AccessoriesManager`, `WarehouseInventoryPanel`, `Group0OverviewPanel`.

**Đếm**: 6/6 nav mục + 4 alias (`pricing-engine`, `pricing-setup`, `cost-rules`, `quote-calc`) + 2 route phụ mở cùng
panel (`materials`, `hardware`); **25 findings** (1 P0 · 13 P1 · 11 P2); 16 tab + 3 modal đã liệt kê.
