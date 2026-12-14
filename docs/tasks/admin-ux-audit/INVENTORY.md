<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->
> **Snapshot lịch sử (audit Admin 2026-11-16/17).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Kế hoạch hiện hành: [W0](../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md). Không sửa số đo lịch sử.

# INVENTORY — hợp nhất 4 file A1 (nav 17 · alias 7 · panel/tab/action/trạng thái)

<!-- doc-meta: status=draft; verified=2026-11-17; owner=vcube-evidence; scope=merge A1 (read-only) -->

- **Nguồn hợp nhất:** `inventory/01-overview-orders-customers.md`, `02-designers-products.md`,
  `03-workshops-inventory.md`, `04-money-content.md` + `src/frontend/components/admin/AdminSidebar.tsx`
  (chỉ để đếm 17/17 và alias).
- **Không sửa** 4 file inventory, không sửa source/DB. Không đọc PII/đơn thật.
- **Nhãn:** **FACT** = đọc được trong source / đã tự kiểm ở merge này · **INFERENCE** = suy từ file/source,
  chưa chạy · **NOT RUN** = chưa đo (browser/live DB). **Browser mock không phải bằng chứng runtime.**
- **Baseline:** HEAD `261d429` + working tree dirty (02 §3, 01 §4). Mọi `file:line` dưới đây là **trích từ file
  inventory**; chỉ ~6 điểm được merge này kiểm lại trực tiếp (đánh dấu `✔ verified`).

---

## 1. Coverage — 17 nav + 7 alias

### 1.1 Nav (FACT ✔ verified `AdminSidebar.tsx:76-127`)

Sidebar = **6 nhóm / 16 mục bấm được / +1 mục disabled** (`money-coming-soon`) = **17 dòng nav**. PLAN §2 gọi
"17 mục" theo nghĩa này. Mục 17 không có route, không có panel.

| # | Nav item | Nhóm | Route canonical ← alias | Panel | File/section inventory | Trạng thái |
|---:|---|---|---|---|---|---|
| 1 | Tổng quan | Tổng quan | `/admin/overview` ← `group0-overview` | `Group0OverviewPanel` | 01 §0, §1 | OK |
| 2 | Đơn hàng & điều phối | Đơn & khách | `/admin/orders` ← `queue` | `Group5ProductionPanel` | 01 §0, §2 | OK |
| 3 | Khách hàng | Đơn & khách | `/admin/users` ← `customers` | `Group3CustomersPanel` | 01 §0, §3 | OK |
| 4 | Nhà thiết kế & bản quyền | Designer & sản phẩm | `/admin/designers` | `Group2DesignersPanel` | 02 §1, §2 | OK |
| 5 | Sản phẩm & catalog | Designer & sản phẩm | `/admin/products` | `AdminProductsPanel` | 02 §1, §3 | OK |
| 6 | Xưởng in đối tác | Xưởng & sản xuất | `/admin/partners` ← `workshops` | `Group1WorkshopsPanel` (tab `partners`) | 03 §0, §1 | OK |
| 7 | Máy in nền tảng | Xưởng & sản xuất | `/admin/machines` | `Group1WorkshopsPanel` (tab `fleet`) | 03 §0, §2 | OK |
| 8 | Kho xưởng | Xưởng & sản xuất | `/admin/inventory` | `WarehouseInventoryPanel` | 03 §0, §3 | OK |
| 9 | Kho catalog · Nhựa & Resin | Xưởng & sản xuất | `/admin/materials` | `PricingConfigPanel` (sub-tab `materials`) | 03 §4 · 04 §1 | OK (2 file, owner = 03) |
| 10 | Kho catalog · Phụ kiện | Xưởng & sản xuất | `/admin/hardware` | `PricingConfigPanel` (sub-tab `accessories`) | 03 §5 · 04 §1 | OK (2 file, owner = 03) |
| 11 | Công thức giá | Tiền & đối soát | `/admin/pricing` ← `pricing-engine`, `pricing-setup`, `cost-rules` | `Group4PricingEnginePanel` → `PricingConfigPanel` (`formula`) | 04 §2.1 | OK |
| 12 | Báo giá dự toán | Tiền & đối soát | `/admin/quote-calc` | cùng panel (`estimator`) | 04 §2.2 | OK |
| 13 | **Đối soát (sắp có)** | Tiền & đối soát | **không route, `disabled`** | **không panel** | **— không file nào** | ❌ **MISSING** |
| 14 | Trang chủ & nội dung | Nội dung & quản trị | `/admin/storefront` | `AdminStorefrontPanel` | 04 §2.3 | OK |
| 15 | SEO | Nội dung & quản trị | `/admin/seo` | `AdminSeoPanel` | 04 §2.4 | OK |
| 16 | Cài đặt hệ thống | Nội dung & quản trị | `/admin/settings` | `AdminSettingsPanel` | 04 §2.5 | OK |
| 17 | Nhật ký thay đổi | Nội dung & quản trị | `/admin/audit-log` | `AdminAuditLogPanel` | 04 §2.6 | OK |

**Kết luận coverage:** **16/17** nav có panel được inventory đầy đủ. **Thiếu đúng 1 dòng:** mục 13 —
`ADMIN_NAV_PLACEHOLDER_ID='money-coming-soon'` (`AdminSidebar.tsx:10-12,110-115`), nhãn "Đối soát (sắp có)",
chỉ hiện với `full`/`finance` (`AdminSidebar.tsx:151-155`), `badge=null` (`:167`), **không route, không panel**.
Không file nào ghi nó ⇒ acceptance "17/17" **chưa đạt** theo nghĩa chặt; nếu owner định nghĩa 17 = 16 màn thì đạt.
Không item nào bị lặp trong bảng này.

### 1.2 Alias (FACT ✔ verified `AdminSidebar.tsx:46-54`)

| # | Alias | → canonical | Bằng chứng trong inventory |
|---:|---|---|---|
| 1 | `group0-overview` | `overview` | 01 §0 (map + `AdminSidebar.tsx:46-54`) |
| 2 | `queue` | `orders` | 01 §0, §2.6 |
| 3 | `customers` | `users` | 01 §0, §3.5 |
| 4 | `workshops` | `partners` | 03 §0 (kèm phát hiện alias "nuốt" tab duyệt xưởng) |
| 5 | `pricing-engine` | `pricing` | 04 §1 |
| 6 | `pricing-setup` | `pricing` | 04 §1 |
| 7 | `cost-rules` | `pricing` | 04 §1 |

Alias coverage: **7/7**. Không alias nào thiếu. **Lỗi chéo:** 03 §0 gán `pricing`/`pricing-engine`/`pricing-setup`/
`cost-rules` làm alias của **`materials`** — sai; 3 alias đó canonical về `pricing` (`formula`) theo
`AdminSidebar.tsx:50-52` + `PRICING_INITIAL_SUBTAB` (`AdminDashboardView.tsx:80-83` ✔ verified). 04 đúng ⇒
**03 sai, chốt theo 04** (xem §6).

---

## 2. Tóm tắt từng mục

`CTA` = hành động chính. `States` = loading / empty / error / partial. `Source` = **live** (DB thật) ·
**mock** (fixture) · **read-only**. Subrole theo `roles.ts:46-51` ✔ verified, **chỉ mock, live luôn `full`**
(`AdminDashboardView.tsx:179-181` ✔ verified).

| Nav | Nhóm | Panel · tab | CTA chính | States | Source | Subrole | Finding nổi (P0/P1) |
|---|---|---|---|---|---|---|---|
| Tổng quan | Tổng quan | 1 view · 4 chọn kỳ (`Group0:272-288`) | "Xử lý đơn hôm nay" → `/admin/orders` **mất filter** (`Group0:290-296`) | không skeleton; lỗi chỉ `—` không retry; queue 0 thật; **sản phẩm lỗi ⇒ empty giả** | live props (orders/materials/accessories/printers/products) + mock | full/ops/catalog/finance/support | P1 OVW-01..04 |
| Đơn & điều phối | Đơn & khách | 3 tab: Kanban 8 nấc · Danh sách & điều phối · Trạm xưởng & đội máy | "Tiếp" (thẻ) / "Phân bổ" / "Xác nhận đã nhận tiền" | 4 skeleton cột; banner đỏ + retry; empty tách filter vs queue (tốt); `—` cho trường thiếu cột | live `orders`+`order_items`+`payment_transactions`+`order_files`; mock `admin.orders`; badge từ App prop | full/ops/finance/support | P1 ORD-01..04, ORD-06 |
| Khách hàng | Đơn & khách | 4 tab: B2B/B2C · NDA · RFQ (disabled) · KYC | "Ghi NDA Đã Ký" / "Duyệt" (KYC) | skeleton 2 card; `customer_profiles` lỗi có retry; **KYC lỗi chỉ toast ⇒ empty giả**; KPI `—` | live `customer_profiles`+`user_profiles`; mock | full/support | P1 CUS-01..04 |
| Nhà thiết kế & bản quyền | Designer & sản phẩm | 3 tab local: `designers` · `withdrawals` · `analytics` (**không URL**) | "Cấu Hình" (modal hoa hồng); **không có nút duyệt** | skeleton/alert+retry/empty+CTA đủ; 4/6 KPI luôn `—` (thiếu `badge_tier`) | live `designer_profiles`+`user_profiles`; RPC payout **có nhưng không gọi**; mock `adminPeople` | full/catalog | **P0 DP-01**; P1 DP-02, DP-03 |
| Sản phẩm & catalog | Designer & sản phẩm | 1 màn + 2 modal (luôn mount) | "Thêm Sản Phẩm Mới"; select trạng thái inline | skeleton 6 dòng; lỗi-khi-có-dữ-liệu ⇒ banner "dữ liệu cũ" + retry; empty thật; giá `0 ₫` mơ hồ | live `products`+`digital_assets`; mock `admin.catalog` | full/catalog | **P0 PP-01, PP-02**; P1 PP-03..09 |
| Xưởng in đối tác | Xưởng & sản xuất | 4 tab panel: Danh Sách Xưởng · Đội Máy · Tồn Kho Nhựa · Đối Tác (DB) — **nav mở tab `partners`** | "Thêm Đối Tác" | DataTable loading; **lỗi tải chỉ toast ⇒ empty giả**; null→0 giả (`0h`) | **live-only** `workshop_partners` (không nhánh mock) | full/ops | P1 G3-IA-01, G3-UX-01..03 |
| Máy in nền tảng | Xưởng & sản xuất | 1 grid + modal; **editor thứ 2** ở pricing tab 3 | "Biên Chế Máy Mới" | loading/error+retry/empty+CTA **đủ**; `—` đúng cho cột nullable | live `printer_fleet` (public read/admin write) | full/ops | P1 G3-IA-03; P2 G3-UX-19, G3-FEAT-09 |
| Kho xưởng | Xưởng & sản xuất | 4 tab nội bộ: Tất cả/Nhựa/Phụ kiện/Sắp hết + chip kệ | **không có CTA** — chỉ ± tồn theo dòng | **không loading/error/retry** ⇒ KPI `0 ₫/0 món` giả lúc chưa tải | live `materials`+`accessories` (props); mock chặn ghi | full/ops (**catalog không vào** — xem §3.5) | P1 G3-UX-05, G3-UX-06, G3-IA-02 |
| Kho catalog · Nhựa & Resin | Xưởng & sản xuất | 6 sub-tab pricing; URL **không đổi** | Header "Lưu Toàn Bộ Cấu Hình" (**sai phạm vi**); CTA đúng trong tab: "Thêm Vật Liệu Mới" | **không loading/error/empty** (vùng trắng "(0)"); toast **trước** DB; `inStock=false` mặc định | live `materials`; mock chặn ghi | full/catalog (finance vào cùng panel) | P1 G3-UX-04, G3-UX-13, G3-FEAT-05/06; MC-05 |
| Kho catalog · Phụ kiện | Xưởng & sản xuất | sub-tab 4 `AccessoriesManager` | "Thêm Phụ Kiện Mới" | **không loading/error** ⇒ empty giả; "Chưa kiểm kê" là nhánh chết; null→0 | live `accessories`; mock chặn ghi | full/catalog | P1 G3-UX-11, G3-UX-04 |
| Công thức giá | Tiền & đối soát | 6 tab formula/materials/machines/accessories/inventory/BOM | "Lưu Toàn Bộ Cấu Hình" + "Lưu … Công Thức" | banner `loading/missing/loaded/error`; lỗi đọc **chặn lưu**; **không dirty state**; `keepAlive:false` ⇒ mất form | live `pricing_configs`(view)+`pricing_global_settings`+catalog; mock read fixture | full/finance | **P0 MC-01**; P1 MC-04..06, MC-12..14, MC-25 |
| Báo giá dự toán | Tiền & đối soát | cùng panel, sub-tab 6 | "Sao chép dự toán nội bộ" (**không ghi DB**) | liệt kê từng thông số thiếu; `—` khi thiếu; banner đỏ thiếu tồn phụ kiện | props + **`formulaForm` chưa lưu** + `app_settings`; **không đọc `pricing_global_settings`** | full/finance | **P0 MC-01**; P2 MC-21, MC-24 |
| Trang chủ & nội dung | Nội dung & quản trị | 6 tab form + preview | "Lưu Thay Đổi Ngay" (1 nút cho 6 tab) | **không loading/error** ⇒ form **trông như đã cấu hình**; dirty + `beforeunload` có; mock vẫn bật Lưu | live `site_content`; mock read-only | full | P1 MC-02, MC-03 |
| SEO | Nội dung & quản trị | 4 tab: meta · SERP · social · schema/robots | "Lưu Cấu Hình SEO" (disable khi đã lưu) | `— Chưa cấu hình` đúng; **SERP/social bịa nội dung**; robots/JSON-LD không được consumer đọc | live `site_content.seo_*`; mock | full | P1 MC-08, MC-11 |
| Cài đặt hệ thống | Nội dung & quản trị | 1 màn 2 cột (pháp nhân · liên hệ) | "Lưu Cài Đặt" (**luôn bật**) | validate client + lỗi server gắn ô; **không nhãn "Chưa lưu"**; mock banner + ẩn nút (mẫu tốt) | live `app_settings`; mock | full | P1 MC-03, MC-17 |
| Nhật ký thay đổi | Nội dung & quản trị | 1 bảng + 2 filter + modal | "Làm mới" | skeleton/error+retry; empty tách filter; trần 200 dòng; **chỉ `setting_audit`** | live `setting_audit` + join `user_profiles`; mock honest | full/finance | P1 MC-15, MC-17; P2 MC-16 |
| **Đối soát (sắp có)** | Tiền & đối soát | **không panel** | — | — | — | full/finance (disabled) | ❌ không được inventory |

---

## 3. Tổng hợp chéo nhóm

### 3.1 Panel/nguồn trùng
1. **Một panel, 5 mục nav:** `PricingConfigPanel` đứng sau `pricing` + `quote-calc` + `materials` + `hardware`
   (+3 alias). Khác nhau chỉ ở `initialSubTab` (`AdminDashboardView.tsx:76-89` ✔ verified; 04 §1). Panel tự in
   banner "DANH MỤC & ĐỊNH GIÁ" (`Group4PricingEnginePanel.tsx:37-44`) ⇒ 3 nhãn cho 1 màn (04 MC-13).
2. **Tồn kho 3 lối vào:** nav `inventory` (`AdminDashboardView.tsx:473-487`) · pricing sub-tab 5 "Kho & vị trí kệ"
   · tab "Tồn Kho Nhựa" của Group1 (chỉ RAM) — 03 G3-IA-02, 04 MC-13.
3. **`printer_fleet` 2 editor:** `FleetTab` (chờ DB + toast) vs pricing sub-tab 3 (`handleUpdatePrinters`
   fire-and-forget, không toast — `useCatalogData.ts:325-336`) — 03 G3-IA-03, 04 MC-04.
4. **Hai "Fleet" khác nguồn:** `ProductionFleetTab` (Orders, đọc `workshop_profiles`, luôn rỗng — 01 G1-ORD-02)
   vs `FleetTab` (Máy in, đọc `printer_fleet`, chạy được — 03 §2). Cùng chữ "đội máy", 2 bảng khác nhau.
5. **4 khái niệm xưởng/kho** không nối trong UI: `workshop_profiles` · `workshop_partners` · `printer_fleet` ·
   `workshop_machines` (03 §0, G3-FEAT-01/03).
6. **Liên hệ 2 nguồn:** `site_content` (footer/storefront) vs `app_settings` (báo giá) — 04 MC-03.
7. **Danh mục sửa ở 4 nơi:** pricing sub-tab 2/4 · nav materials/hardware (cùng panel) · inventory (± tồn) ·
   Group1 "Tồn Kho Nhựa" (RAM) — 03 §4/§5.
8. **Đơn hàng 2 nguồn đọc:** panel tự fetch vs badge sidebar lấy prop App — 01 G1-ORD-08; badge products đếm
   **tổng** chứ không phải "chờ duyệt" — 02 PP-05.

### 3.2 Nav/alias không nhất quán
- **16 màn + 1 placeholder disabled**; placeholder chưa vào inventory (§1.1) và PLAN §6 yêu cầu bỏ khỏi nav.
- **Nhãn nav ≠ nhãn tab/panel** (FACT ✔ verified): `Kho xưởng` vs `Kho vật liệu`; `Sản phẩm & catalog` vs
  `Sản phẩm`; `Trang chủ & nội dung` vs `Trang chủ & quảng cáo`; `Nhà thiết kế & bản quyền` vs `Nhà thiết kế`
  (`AdminSidebar.tsx:91-92,100,121` vs `AdminDashboardView.tsx:452,475,492,511`). Trùng 03 G3-IA-04, 02 X-01.
- **`workshops` alias mở tab `partners`**, không mở danh sách xưởng chờ duyệt — 03 G3-IA-01.
- **Alias gán sai chéo file:** 03 gán họ `pricing-*` cho `materials`; nguồn chốt là `pricing` (§1.2).
- **04 gọi `quote-calc` là alias** — thực tế là nav canonical (`AdminSidebar.tsx:109`).
- **Tab không vào URL:** pricing 6 sub-tab (04 MC-12/13), designers 3 tab (02 DP-06), Group1 4 tab (03 G3-IA-05);
  filter/queue không vào URL (01 G1-ORD-12, G1-ORD-10).
- **Breadcrumb nhóm lệch dữ liệu:** `materials`/`hardware` nằm nhóm "Xưởng & sản xuất" nhưng sửa danh mục
  catalog (04 MC-13); banner panel nói "ĐỊNH GIÁ".

### 3.3 Toast / rollback (mẫu lặp 4 nhóm)
- **Đúng (await → toast):** chuyển nấc & phân bổ Orders (01 §2.4), NDA/KYC/promote (01 §3.3), royalty designer
  (02 §2.4), thêm máy (03 §2.4), products ở tầng panel (02 §3.4).
- **Sai — báo thành công khi DB rollback/chưa trả:** PP-01, PP-02 (P0), MC-04, MC-05, G3-UX-02, G3-UX-04.
  Cơ chế chung: handler trả `WriteResult` nhưng prop khai `void`; panel tự toast trước `await`.
- **2 toast cho 1 hành động (live):** PP-03; **mock 2 toast mâu thuẫn** ("Đã thêm" rồi "đã hoàn tác"): MC-05.
- **Reset cờ trước khi biết kết quả:** MC-07 (banner "đang dùng số mẫu" tắt dù lưu fail).
- **Lỗi chỉ toast, không có error state:** G1-CUS-01 (KYC), G3-UX-03 (partners).
- **Rollback đúng nhưng nuốt lỗi:** `useCatalogData.ts:463-470,499-507` (nguồn của PP-01/02).

### 3.4 Loading/error → empty (mẫu lặp)
- **Lỗi hiện như rỗng:** KYC (G1-CUS-01), Overview khối sản phẩm (G1-OVW-04), partners (G3-UX-03), kho/phụ
  kiện (G3-UX-05), catalog materials/hardware (G3-UX-13) — 5 chỗ, 2 nhóm.
- **Chưa tải hiện như đã cấu hình:** Storefront/SEO nhận `DEFAULT_SITE_CONTENT` (MC-02, P1).
- **Chưa tải hiện `0` là số đo:** WarehouseInventoryPanel KPI (G3-UX-05); products empty luôn nói "lọc không
  khớp" dù catalog rỗng (PP-18).
- **Đúng chuẩn:** Orders, products, designers, FleetTab, audit-log, Settings (mock banner).
- **Alias mount trùng:** `users`+`customers` 2 instance do `keepAlive` mặc định (G1-CUS-07); ngược lại
  pricing `keepAlive:false` làm mất form đang sửa (MC-12).

### 3.5 Lỗ hổng gate subrole (chỉ mock)
- Gate theo **section**, không theo tab/hành động: `catalog` mở `materials` rồi bấm tab 1 sửa **công thức giá**;
  `finance` sửa được nhựa/máy in — MC-14 (P1). Nguyên nhân: 6 sub-tab nằm trong 1 panel (✔ verified
  `PRICING_INITIAL_SUBTAB` không phân quyền).
- **Data ownership lệch role:** `inventory` (dữ liệu catalog) chỉ `ops`; `catalog` không vào được — 03 §3.6.
- **Mô tả role trong 01 §0 không khớp `roles.ts:46-51`** (01 chỉ liệt kê trong phạm vi 3 mục của nó nhưng viết
  như toàn cục): `ops` thực tế có thêm `partners/machines/inventory`; `catalog` có `products/designers/materials/hardware`;
  `finance` có `pricing/quote-calc/audit-log`. Xem §6.
- **Live không có cổng:** 1 role `admin`, `adminRole='full'` bất kể session (`AdminDashboardView.tsx:179-181`).
- Placeholder "Đối soát" chỉ hiện `full`/`finance` nhưng **disabled** — dễ đọc thành "finance có màn đối soát".

### 3.6 Thao tác phá huỷ thiếu confirm/lý do/audit
| Hành động | Thiếu gì | Evidence |
|---|---|---|
| "Lùi 1 nấc" (Orders) | confirm + lý do + audit | 01 G1-ORD-09 (`Group5:826-839`) |
| "Thu Hồi NDA" | confirm; ghi DB + xoá `nda_signed_at` ngay | 01 G1-CUS-03 (`Group3:328-350`) |
| Duyệt KYC | confirm; lý do từ chối không bắt buộc + state không reset | 01 G1-CUS-02 |
| "Đình Chỉ" xưởng | confirm + lý do + audit | 03 G3-UX-01 (`WorkshopsTab:247-254`) |
| Xoá sản phẩm | confirm có, nhưng hard delete, không lý do/undo, không archive-first | 02 PP-07 |
| Đổi trạng thái publish (select) | commit ngay 1 chạm, không undo, target 40px | 02 PP-10 |
| "Thăng Hạng Nhanh" designer | PATCH ngay, không confirm (hiện ẩn vì thiếu cột) | 02 DP-05 |
| ± tồn kho | mỗi click upsert cả danh mục, không undo | 03 G3-UX-09 |
| Audit domain | không có audit order/payment/publish/payout | 04 MC-15, 02 PP-17, 03 G3-DB-01 |

---

## 4. Findings tally

### 4.1 Theo file (đếm lại từ bảng, không tin dòng roll-up)

| File | Phạm vi | Findings | P0 | P1 | P2 | UI-only | data-now | DB-later | Ghi chú |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| 01 | 3 nav + 2 alias | 30 | 0 | 13 | 17 | **24** | 3 | 3 | Roll-up ghi UI-only 25 / data-now 2 → **lệch 1** |
| 02 | 2 nav | 30 | 3 | 9 | 18 | 22 | 7 | 1 | Khớp |
| 03 | 5 nav + 2 alias | 35 | 0 | 19 | 16 | 23 | 11 | 1 | Không có dòng tổng tag (merge tự đếm) |
| 04 | 6 nav + 3 alias | 25 | 1 | 13 | 11 | **22** | 1 | 2 | Roll-up ghi UI-only 21 → **lệch 1** |
| **Tổng** | 16 nav | **120** | **4** | **54** | **62** | **91** | **22** | **7** | 4+54+62 = 120 ✓; 91+22+7 = 120 ✓ |

Tag hybrid được tính theo tag **chính**: PP-07 (UI-only, audit DB-later), MC-03/MC-14/MC-15 (UI-only, phần DB
ghi trong ngoặc). Nếu tách hybrid thì DB-later tăng, P0/P1 không đổi.

### 4.2 Toàn bộ P0 (4)

| ID | Nhóm | Actor | Gap | Evidence | Tag |
|---|---|---|---|---|---|
| DP-01 | Designer | catalog | Không có action duyệt/từ chối hồ sơ ⇒ `Pending` kẹt vĩnh viễn | 02 §4 (`Group2DesignersPanel.tsx:379-392`, `:143-148`; `useDesignerAdminStore.ts:147-150`) | data-now |
| PP-01 | Products | catalog | Toast "đã lưu" + đóng modal dù DB rollback | 02 §4 (`AdminProductsPanel.tsx:278-285`; `useCatalogData.ts:463-470`) | data-now |
| PP-02 | Products | catalog | Toast "Đã xóa" sau rollback ⇒ sản phẩm còn nhưng tưởng mất | 02 §4 (`AdminProductsPanel.tsx:366-371`; `useCatalogData.ts:499-507`) | data-now |
| MC-01 | Quote calc | finance/kt xưởng | Estimator đọc `electricityRatePerKWh`/`laborHourlyRate`/`platformCommissionPercent` từ `formulaForm` (3 ô "đã ngừng dùng"), không đọc `pricing_global_settings` ⇒ `quote-calc` không bao giờ ra số | 04 §3 MC-01 — **✔ merge verified**: `WorkshopEstimatorBOM.tsx:123-131` + `PricingConfigPanel.tsx:972-981` (`pricingConfig={formulaForm}`) | data-now |

Cả 4 P0 là **data-now**, không cần schema mới ⇒ khớp ràng buộc PLAN §6 "P0 không cần DB".

### 4.3 P1 lặp lại ≥ 2 nhóm (ưu tiên gộp khi làm `FINDINGS.md`)

| Theme | Findings | Nhóm | Evidence path:line (một dòng mỗi file) |
|---|---|---|---|
| Báo "đã lưu" khi chưa/không lưu được | MC-04, MC-05, G3-UX-02, G3-UX-04 (+P0 PP-01/02) | 2,3,4 | `useCatalogData.ts:325-336` · `PricingConfigPanel.tsx:655-675` · `Group1WorkshopsPanel.tsx:221-235` · `AccessoriesManager.tsx:111-177` |
| Lỗi tải hiện thành empty | G1-CUS-01, G1-OVW-04, G3-UX-03, G3-UX-05, G3-UX-13 | 1,3 | `Group3CustomersPanel.tsx:129-143,1095-1110` · `Group0OverviewPanel.tsx:642-653` · `Group1WorkshopsPanel.tsx:184-196` · `WarehouseInventoryPanel.tsx:55-73` · `useCatalogData.ts:256-259` |
| 2 đường vào 1 màn | G3-IA-02, G3-IA-03, G1-ORD-02, MC-13 | 1,3,4 | `AdminDashboardView.tsx:473-487` · `PricingHeader.tsx:163-178` · `ProductionFleetTab.tsx:32-47` · `Group4PricingEnginePanel.tsx:37-44` |
| Phá huỷ không confirm/lý do | G1-CUS-02, G1-CUS-03, G3-UX-01 | 1,3 | `Group3:188-208,328-350` · `WorkshopsTab.tsx:247-254` |
| Không có hàng đợi/age/owner/filter trạng thái | G1-OVW-03, DP-01, PP-05, G3-FEAT-02 | 1,2,3 | `Group0:322-361` · `Group2DesignersPanel.tsx:379-392` · `AdminProductsPanel.tsx:76-78` · `Group1Kpi.tsx:21-29` |
| Điều khiển / nhãn nói sai dữ liệu | G1-ORD-01, G1-ORD-04, MC-08, MC-11, G3-UX-10 | 1,3,4 | `Group5:380,881-901` · `Group5:379,467-469` · `SEOHead.tsx:43` · `AdminSeoPanel.tsx:485-572` · `WarehouseInventoryPanel.tsx:480-486` |
| Quyền mock theo section, không theo hành động | MC-14 | 4 (+3 §3.6) | `roles.ts:46-51` · `AdminDashboardView.tsx:211-212` |
| Nhãn VI-only/jargon lộ | G1-ORD-04, G3-IA-04, G3-IA-05, DP-08, X-01 | 1,2,3 | `Group5:467-469` · `AdminSidebar.tsx:99-102` vs `AdminDashboardView.tsx:475` ✔ · `Group2DesignersPanel.tsx:217,569-575` |

---

## 5. UNKNOWN / NOT RUN — và phần A4 **phải** đo

| # | Điều chưa biết | Loại | Ai xác nhận |
|---:|---|---|---|
| 1 | 390/768/1440 cho cả 16 màn: tràn ngang, bảng→card, drawer, sticky action | NOT RUN (cả 4 file) | **A4 bắt buộc** |
| 2 | `DataTable` cuộn ngang ở 390 (products PP-12, audit MC-23) | INFERENCE | **A4** |
| 3 | Tab bar 4–6 tab segmented: affordance cuộn, `role=tablist` (DP-10, G3-UX-18), `aria-selected` | INFERENCE | **A4** |
| 4 | Esc/focus trap modal, target 44px (PP-10 `h-10`), keyboard order | INFERENCE | **A4** |
| 5 | Mock mode có gọi backend không (G3-UX-17) — partners/fleet/machines | INFERENCE | **A4** (mock browser + network log) |
| 6 | Mock subrole 403 cho 4 vai trò trên 16 mục (ma trận `roles.ts:46-51`) | INFERENCE (map đọc source) | **A4** |
| 7 | Deep-link alias còn sống: `?queue=`, `/admin/workshops`, `/admin/customers` | NOT RUN | **A4** |
| 8 | `keepAlive` mount trùng `users`+`customers` (G1-CUS-07) | INFERENCE | **A4** (2× request/2 modal) |
| 9 | `pageerror`/console khi mở từng màn | NOT RUN | **A4** |
| 10 | Clipboard copy báo thành công giả trên http/iframe (MC-21) | INFERENCE | **A4** |
| 11 | `pricing_global_settings` có legacy value hay null ⇒ MC-01 có chặn production thật không | NOT RUN (live DB) | DB — **ngoài A4**, cần probe riêng trước khi xếp lịch sửa P0 |
| 12 | RLS live cho `orders/customer_profiles/user_profiles/designer_profiles/products/digital_assets/workshop_*/materials/accessories` dưới role admin | NOT RUN | DB — ngoài scope audit (PLAN §1) |
| 13 | `OrderService.confirmManualPayment` server có so `amount` với tổng (G1-ORD-06) | UNKNOWN | DB/service — cần đọc DDL/trigger |
| 14 | Nút hoàn tiền cho đơn `awaiting_payment` (01 §6) | UNKNOWN | A4 browser |
| 15 | `designer_profiles.verified_status` có CHECK/enum; `royalty_percent` CHECK 5–25 (02 §6) | UNKNOWN | DB |
| 16 | Policy publish admin + `fn_asset_sold` ảnh hưởng delete products (02 §6) | UNKNOWN | DB |
| 17 | Ai đọc được `setting_audit` (MC-17 PII) | INFERENCE (RLS chưa probe) | DB |
| 18 | 2 admin cùng sửa danh mục ⇒ mất bản ghi người kia (MC-25) | INFERENCE | DB/realtime — không thuộc A4 |
| 19 | "Quoting khách không dùng tồn kho" (G3-UX-10, 03 §8) | INFERENCE (grep `pricingEngine`) | A4 (chạy 1 flow báo giá) |
| 20 | Realtime merge hiển thị ở Orders | NOT RUN | A4 (2 tab) |

---

## 6. Chất lượng audit

**Nhất quán cấu trúc:** cả 4 file dùng cùng khung (map → item → trạng thái → nguồn → findings có
`ID/actor/kỳ vọng/evidence/hỗ trợ/gap/impact/fix/owner`). 119/120 findings có cột evidence `file:line`; **PP-17** là INFERENCE (suy từ MC-15, không có dòng nguồn trực tiếp).

**Mâu thuẫn giữa file (báo cả, chưa tự chốt ngoài source):**
1. **Alias của `materials/hardware`** — 03 §0 nói `pricing-engine/pricing-setup/cost-rules` mở cùng panel
   materials; 04 §1 nói chúng canonical về `pricing` (formula). Nguồn (`AdminSidebar.tsx:50-52` +
   `AdminDashboardView.tsx:80-87` ✔ verified) ⇒ **04 đúng, 03 sai**. Trạng thái: **resolved**.
2. **Danh sách quyền subrole** — 01 §0 viết `ops`=overview/orders, `catalog`=overview, `finance`=overview/orders;
   `roles.ts:47-49` ✔ verified có thêm `partners/machines/inventory`, `products/designers/materials/hardware`,
   `pricing/quote-calc/audit-log`. 03/04/02 mô tả đúng. ⇒ **01 chưa đầy đủ trong phạm vi nhóm 1**; nếu đọc toàn
   cục là sai. Trạng thái: **resolved** — banner sửa đã thêm ở 01 §0 (fix wave 2026-11-17); bảng toàn cục đúng ở `FINDINGS` MC-14.
3. **`quote-calc` là alias hay nav** — 04 §5 cuối gọi là alias; `AdminSidebar.tsx:109` là nav canonical.
   Trạng thái: **resolved** (04 nhãn sai).
4. **Nhãn màn vs tab** — không file nào đối chiếu 4 cặp lệch đã ✔ verified ở §3.2; 02 X-01 bắt 1 cặp. Đây là
   **thiếu coverage**, không phải mâu thuẫn.

**Lệch số học (roll-up vs bảng):** 01 tag UI-only 25 vs đếm 24; 04 UI-only 21 vs đếm 22. Severity khớp 100%.
Không đổi kết luận P0/P1.

**Rủi ro lệch dòng (`file:line` drift):** working tree dirty (01 §4, 02 §3) nên số dòng đã trôi. Merge này kiểm 6
điểm và đều còn đúng (`AdminSidebar.tsx:46-54,76-127`; `roles.ts:46-51`; `AdminDashboardView.tsx:76-89,184-192,473-521`;
`WorkshopEstimatorBOM.tsx:123-131`; `PricingConfigPanel.tsx:972-981`). Hai điểm cần cảnh báo:
- 04 §1 dẫn `AdminDashboardView.tsx:490-549` cho storefront/seo/settings/audit, nhưng `490-508` là **products**;
  dải đúng là `509-549` ✔ verified.
- 04 gọi `WorkshopEstimatorBOM.tsx` không kèm thư mục; đường dẫn thật `src/frontend/components/admin/WorkshopEstimatorBOM.tsx`.

**120 findings có evidence-backed không?** Có, **ở mức cấu trúc**: **119/120** có ID + evidence `file:line` + severity (PP-17 là **INFERENCE**, evidence suy từ MC-15); 4 P0 đều
kiểm được (MC-01 ✔ verified trực tiếp; DP-01/PP-01/PP-02 là "không tồn tại call site"/"kết quả bị nuốt" — kiểm
bằng grep được). Nhưng chỉ **6/120** reference được merge này mở lại ⇒ coi là *sample-verified*, phần còn lại
**INFERENCE từ file nguồn**, chưa phải kiểm chứng độc lập.

**Trùng lặp chéo file chưa dedupe:** ít nhất 3 cặp cùng root cause — `MC-05 ↔ G3-UX-04` (handler trả
`WriteResult` nhưng prop `void` ⇒ toast trước commit), `MC-04 ↔ G3-IA-03` (2 editor `printer_fleet`),
`MC-13 ↔ G3-IA-02` (2 màn kho) — cộng 1 phần `MC-13 ↔ G3-IA-04` (nhãn). **INFERENCE:** unique ≈ **116–117**,
không phải 120. `FINDINGS.md` phải gộp trước khi xếp backlog.

---

## 7. Việc còn lại để đóng A1 (không làm trong file này)

1. Thêm dòng 17 ("Đối soát (sắp có)") vào inventory — 1 dòng, hoặc owner chốt lại định nghĩa "17/17" = 16 màn.
2. Sửa 03 §0 (alias họ pricing) + 01 §0 (phạm vi subrole) + 04 §5 (quote-calc là nav) khi owner duyệt.
3. Đưa 20 mục §5 vào `QA.md` (cột "A4" đã đánh dấu).
4. Dedupe 3 cặp findings trước khi lập `FINDINGS.md`/`BACKLOG.md`.
