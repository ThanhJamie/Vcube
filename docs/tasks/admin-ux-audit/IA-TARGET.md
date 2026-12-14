<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->
> **Snapshot lịch sử (audit Admin 2026-11-16/17).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Kế hoạch hiện hành: [W0](../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md). Không sửa số đo lịch sử.

# IA-TARGET — nav đích của console `/admin`

<!-- doc-meta: status=draft; verified=2026-11-17; owner=vcube-admin-ux; scope=IA only (no source/DB change) -->

- **Đầu vào:** `PLAN.md` §2/§5-A2/§6 · `INVENTORY.md` (16 màn + 1 placeholder, 120 findings) ·
  `docs/po/marketplace/ADMIN-IA-REVISION.md` (A0: 6 nhóm/17 dòng, 4 queue) ·
  `AdminSidebar.tsx` · `AdminDashboardView.tsx` · `adminQueues.ts` · `roles.ts`.
- **Nhãn bằng chứng:** **FACT** = đọc trực tiếp source hôm nay · **INFERENCE** = suy từ inventory/source,
  chưa mở lại file · **NOT RUN** = chưa đo browser. **Browser mock không phải bằng chứng runtime.**
- **Không làm trong doc này:** sửa source, đổi route table, migration/RLS/RPC, thêm panel/route mới.

---

## 0. Kết luận ngắn

| Chỉ số | Hiện tại | Đích | Ghi chú |
|---|---:|---:|---|
| Nhóm nav | 6 | **5** | "Tổng quan" vẫn là nhóm 1 mục |
| Dòng nav | 17 (16 bấm được + 1 disabled) | **12** | 0 disabled, 0 mục không route |
| Đường vào mỗi khu dữ liệu | 5 mục dùng chung `PricingConfigPanel`; 3 lối vào tồn kho | **1 mục / 1 khu** | `ADMIN-IA-REVISION` §3 |
| Alias phải còn sống | 7 (+ 16 canonical/legacy) | **nguyên vẹn 23 chuỗi `section`** | §3 |
| Thêm mục mới | — | **0** | "Hỗ trợ & khiếu nại", "Đối soát" = DB-later, **không lên nav** |

**3 gộp · 1 xoá · 1 đổi nhãn · 0 thêm.** Không có migration nào được đề xuất.

---

## 1. Bảng hiện tại → đích (đủ 17 dòng nav)

`Quyết định` ∈ Giữ / Gộp / Xoá / Đổi nhãn. `Route canonical` = URL **sidebar ghi ra** (alias vẫn render được, §3).

| # | Hiện tại (nhãn · nhóm) | Quyết định | Nhãn đích · nhóm đích | Route canonical | Alias giữ nguyên | Lý do (finding) |
|---:|---|---|---|---|---|---|
| 1 | Tổng quan · Tổng quan | **Giữ** | Tổng quan · Tổng quan | `/admin/overview` | `group0-overview` | Là **nhà duy nhất** của 4 queue. Finding OVW-01..04: CTA chung "Xử lý đơn hôm nay" mất filter; card queue thì đã mang `?queue=` (`AdminDashboardView.tsx:345-353`). Sửa nội dung, không đổi IA. |
| 2 | Đơn hàng & điều phối · Đơn & khách | **Giữ** | Đơn hàng & điều phối · Đơn & khách | `/admin/orders` | `queue` (+ `?queue=`) | 3 tab Kanban/Điều phối/Trạm xưởng đang **không vào URL** (ORD-10/12); 4 queue đều trỏ về đây (`adminQueues.ts:38`). Một mục đơn canonical để badge không lệch (IA-02). |
| 3 | Khách hàng · Đơn & khách | **Giữ** | Khách hàng · Đơn & khách | `/admin/users` | `customers` | CUS-01..04 (KYC lỗi → empty giả; NDA thu hồi không confirm). Alias `customers` + `keepAlive` mặc định còn mount trùng 2 instance (G1-CUS-07) — việc sửa panel, không phải IA. |
| 4 | Nhà thiết kế & bản quyền · Designer & sản phẩm | **Giữ** | Nhà thiết kế & bản quyền · Designer & sản phẩm | `/admin/designers` | — | **P0 DP-01**: không có action duyệt ⇒ `Pending` kẹt. IA giữ mục, nhưng đây là lý do nó phải là *hàng đợi hồ sơ*, không phải bảng. 3 tab local không URL (DP-06) ⇒ cùng luật tab-in-URL (§3.3). |
| 5 | Sản phẩm & catalog · Designer & sản phẩm | **Giữ** | Sản phẩm & catalog · Designer & sản phẩm | `/admin/products` | — | **P0 PP-01/PP-02** (toast giả) là bug, không phải IA. PP-05: badge đang đếm **tổng** chứ không phải "chờ duyệt" ⇒ đổi ngữ nghĩa badge (§2.2). |
| 6 | Xưởng in đối tác · Xưởng & sản xuất | **Gộp** | **Đối tác & máy in** · Vận hành & định giá | `/admin/partners` | `workshops` → tab Đối tác | Cùng **một** `Group1WorkshopsPanel` chỉ khác prop `section` (`AdminDashboardView.tsx:359-373`) ⇒ 2 dòng nav cho 1 màn. `workshops` alias đang mở tab `partners`, không mở "danh sách xưởng" (G3-IA-01); 4 tab nội bộ không URL (G3-IA-05). |
| 7 | Máy in nền tảng · Xưởng & sản xuất | **Gộp** (vào #6) | Đối tác & máy in → tab **Máy in nền tảng** | `/admin/partners?tab=machines` | `machines` → tab Máy in | Trùng editor: `FleetTab` vs pricing sub-tab 3 (G3-IA-03). Trùng tên "đội máy" 2 bảng khác nhau: `printer_fleet` vs `workshop_profiles` (G1-ORD-02) ⇒ gộp nav + **một** editor canonical. |
| 8 | Kho xưởng · Xưởng & sản xuất | **Gộp** | **Kho vận** · Vận hành & định giá | `/admin/inventory` | — (xem #9, #10) | 3 lối vào tồn kho (G3-IA-02): nav `inventory`, pricing sub-tab 5, tab "Tồn Kho Nhựa" (RAM-only). Không loading/error ⇒ KPI `0 ₫/0 món` giả (G3-UX-05); ± tồn không undo (G3-UX-09). |
| 9 | Kho catalog · Nhựa & Resin · Xưởng & sản xuất | **Gộp** (vào #8) | Kho vận → tab **Nhựa & Resin** | `/admin/inventory?tab=materials` | `materials` → tab Nhựa & Resin | Sửa **cùng bảng `materials`** mà nav #8 đang hiển thị tồn ⇒ 2 nhãn/1 dữ liệu, 3 nhãn cho 1 màn (MC-13), §3.1.7 "danh mục sửa ở 4 nơi". Không loading/empty, toast trước DB (G3-UX-04/13). |
| 10 | Kho catalog · Phụ kiện · Xưởng & sản xuất | **Gộp** (vào #8) | Kho vận → tab **Phụ kiện** | `/admin/inventory?tab=accessories` | `hardware` → tab Phụ kiện | Cùng bảng `accessories` với nav #8; "Chưa kiểm kê" là nhánh chết, null→0 (G3-UX-11). Nhãn "kho catalog" vs "kho xưởng" chưa phân biệt được vì cùng nguồn. |
| 11 | Công thức giá · Tiền & đối soát | **Gộp** | **Giá & báo giá** · Vận hành & định giá | `/admin/pricing` | `pricing-engine`, `pricing-setup`, `cost-rules` → tab Công thức | Cùng `PricingConfigPanel`; **P0 MC-01**: estimator đọc `formulaForm` thay vì `pricing_global_settings` ⇒ màn này không ra số. Không dirty state + `keepAlive:false` mất form (MC-12). |
| 12 | Báo giá dự toán · Tiền & đối soát | **Gộp** (vào #11) | Giá & báo giá → tab **Báo giá dự toán** | `/admin/pricing?tab=estimator` | `quote-calc` → tab Báo giá | Cùng panel, khác `initialSubTab` (`AdminDashboardView.tsx:76-87`); 2 nhãn nav cho 1 màn (MC-13). 04 gọi `quote-calc` là alias — thực tế là nav canonical (`AdminSidebar.tsx:109`). |
| 13 | **Đối soát (sắp có)** · Tiền & đối soát | **Xoá khỏi nav** | — (DB-later) | **không có** | — | `ADMIN_NAV_PLACEHOLDER_ID` không route/không panel (`AdminSidebar.tsx:10-12,110-115`); chỉ hiện `full`/`finance` và disabled ⇒ đọc thành "finance có màn đối soát" (§3.5). PLAN §6 P0#1. |
| 14 | Trang chủ & nội dung · Nội dung & quản trị | **Giữ** | Trang chủ & nội dung · Nội dung & hệ thống | `/admin/storefront` | — | MC-02/MC-03: chưa tải hiện như đã cấu hình. Giữ riêng vì **không** gộp với SEO: 2 form ghi, 2 dirty/beforeunload, không cùng nhịp (xem §2.2). |
| 15 | SEO · Nội dung & quản trị | **Giữ** | SEO · Nội dung & hệ thống | `/admin/seo` | — | MC-08/MC-11: SERP/social bịa, robots/JSON-LD không consumer. Cùng bảng `site_content` với #14 nhưng khác form; gộp sẽ thành tab lồng tab (4 tab SEO trong 1 tab) — không giảm việc. |
| 16 | Cài đặt hệ thống · Nội dung & quản trị | **Giữ** | Cài đặt hệ thống · Nội dung & hệ thống | `/admin/settings` | — | MC-03/MC-17: không nhãn "Chưa lưu". Mẫu tốt: mock ẩn nút Lưu ⇒ giữ nguyên IA. |
| 17 | Nhật ký thay đổi · Nội dung & quản trị | **Đổi nhãn** | **Nhật ký thay đổi cấu hình** · Nội dung & hệ thống | `/admin/audit-log` | — | Panel **chỉ** đọc `setting_audit` (MC-15/MC-17) ⇒ nhãn cũ hứa quá phạm vi. Đổi nhãn là UI-only; audit order/payment/publish/payout = DB-later (không đổi nav). |

**Thêm:** 0. "Hỗ trợ & khiếu nại" (IA-06) và "Đối soát/chi trả" (IA-05 khu tiền) **chỉ ghi ở §7 DB-later**;
khi chưa có bảng/RPC thì không lên nav (PLAN §5-A2).

---

## 2. Nav đích

### 2.1 Cây nav (5 nhóm / 12 mục)

```
Tổng quan
  └ Tổng quan                          /admin/overview
Đơn & khách
  ├ Đơn hàng & điều phối               /admin/orders
  └ Khách hàng                         /admin/users
Designer & sản phẩm
  ├ Nhà thiết kế & bản quyền           /admin/designers
  └ Sản phẩm & catalog                 /admin/products
Vận hành & định giá
  ├ Đối tác & máy in                   /admin/partners
  ├ Kho vận                            /admin/inventory
  └ Giá & báo giá                      /admin/pricing
Nội dung & hệ thống
  ├ Trang chủ & nội dung               /admin/storefront
  ├ SEO                                /admin/seo
  ├ Cài đặt hệ thống                   /admin/settings
  └ Nhật ký thay đổi cấu hình          /admin/audit-log
```

### 2.2 Tab trong 3 mục gộp (nguồn dữ liệu ghi rõ trong nhãn tab)

| Mục | Tab | Panel tái dùng (không viết lại) | Nguồn dữ liệu | Ghi chú |
|---|---|---|---|---|
| Đối tác & máy in | **Đối tác** | `Group1WorkshopsPanel` tab `partners` | `workshop_partners` | canonical cho `workshops` |
| | **Máy in nền tảng** | `FleetTab` (`printer_fleet`) | `printer_fleet` | **editor duy nhất**; bỏ pricing sub-tab máy in (G3-IA-03) |
| Kho vận | **Nhựa & Resin** | sub-tab `materials` của `PricingConfigPanel` | `materials` (định nghĩa) | tái host, không viết lại |
| | **Phụ kiện** | sub-tab `accessories` | `accessories` | tái host. (Comment `AdminSidebar.tsx:66` ghi `product_accessories` là **sai trong source** — bảng thật là `accessories`; không sửa source trong đợt doc này.) |
| | **Tồn kho & kệ** | `WarehouseInventoryPanel` | `materials` + `accessories` (số lượng) | ± tồn, low-stock, kệ |
| Giá & báo giá | **Công thức** | `PricingConfigPanel` sub-tab `formula` | `pricing_configs`(view) + `pricing_global_settings` | giữ `?tab=formula` |
| | **Báo giá dự toán** | sub-tab `estimator` | form chưa lưu + `app_settings` | đọc **cùng** nguồn đã lưu (MC-01) |

**Hệ quả bắt buộc — nếu không làm thì gộp chỉ là trang trí:** `PricingConfigPanel` hiện có 6 sub-tab, trong đó
`materials`/`accessories`/`machines`/`inventory` **chính là** 4 mục nav vừa gộp (§3.1.1). Đích: phần Giá &
báo giá chỉ còn 2 tab; 4 sub-tab kia **gỡ hoặc trỏ** sang tab canonical. `Group1WorkshopsPanel` tương tự:
tab "Danh Sách Xưởng"/"Tồn Kho Nhựa" (dữ liệu mock/RAM, INFERENCE) không còn là đường vào dữ liệu thật
(G3-IA-01/02) — đích còn 2 tab.

### 2.3 Badge (chỉ số **hành động được**, `data-honesty`)

| Mục | Badge đích | Vì sao đổi |
|---|---|---|
| orders | số đơn mở (giữ) | đã đúng nghĩa "việc đang mở" (`AdminDashboardView.tsx:253`) |
| products | **số chờ duyệt/xuất bản**, `null` nếu chưa có nguồn | PP-05: badge đang đếm tổng catalog, không phải việc |
| inventory (Kho vận) | **số dòng sắp hết** (giữ `lowStockCount`) | tổng số vật liệu/phụ kiện không phải việc; gộp 2 badge đếm danh mục vào 1 badge low-stock |
| partners + machines | **số đối tác chờ duyệt/tạm dừng** nếu có nguồn; **bỏ** badge `fleetBadge` | đếm số máy không phải việc cần làm; `fleetBadge` hôm nay chỉ là `printers.length` (`:288`) |
| designers | **số hồ sơ chờ duyệt** (DB-later nếu chưa có trạng thái đếm được) | DP-01: `Pending` không có action ⇒ badge mới có nghĩa khi có nguồn |
| còn lại | không badge | tránh badge trang trí |

---

## 3. Deep-link / alias

### 3.1 Luật

1. **Không xoá route.** `/admin/:section` vẫn là nguồn sự thật (`AdminDashboardView.tsx:194-202`); 23 chuỗi
   `section` dưới đây **phải render đúng panel + đúng tab**.
2. **Alias → (canonical section, tab mặc định)**, không chỉ → section. Đây là thay đổi cơ chế duy nhất:
   `ADMIN_SECTION_ALIASES` hiện map `section→section` (`AdminSidebar.tsx:46-54`); gộp cần thêm tab.
3. **Highlight theo canonical, quyền theo alias.** `canonicalAdminSection()` dùng cho highlight/breadcrumb;
   `isMockAdminSectionAllowed()` **không** được dùng canonical đã gộp — nếu không `catalog` mất
   `materials` (bị map sang `inventory` mà `catalog` không có) — xem §5 + G3 §3.5/MC-14.
4. **Không redirect im lặng.** Alias render tại chỗ, URL giữ nguyên (bookmark sống), sidebar ghi canonical.
   ép `replace` sang canonical là tuỳ chọn — **câu hỏi #3**.
5. Tab của mục gộp **vào URL** (`?tab=`). Tab nội bộ không vào URL là nguồn của MC-12/13, DP-06, G3-IA-05,
   ORD-10/12.

### 3.2 Bảng alias (đủ 7 alias hiện tại + 4 alias mới do gộp)

| Alias / route cũ | Canonical đích | Tab mặc định | Hành vi |
|---|---|---|---|
| `group0-overview` | `/admin/overview` | — | giữ nguyên |
| `queue` | `/admin/orders` | Kanban | giữ; `?queue=` vẫn thắng (parse độc lập, `adminQueues.ts:178`) |
| `customers` | `/admin/users` | B2B/B2C | giữ nguyên |
| `workshops` | `/admin/partners` | Đối tác | giữ nguyên (đúng như hành vi hôm nay) |
| `pricing-engine` | `/admin/pricing` | Công thức | giữ nguyên |
| `pricing-setup` | `/admin/pricing` | Công thức | giữ nguyên |
| `cost-rules` | `/admin/pricing` | Công thức | giữ nguyên |
| `machines` | `/admin/partners` | **Máy in nền tảng** | **mới** (trước là nav riêng) |
| `materials` | `/admin/inventory` | **Nhựa & Resin** | **mới** (trước là nav riêng) |
| `hardware` | `/admin/inventory` | **Phụ kiện** | **mới** (trước là nav riêng) |
| `quote-calc` | `/admin/pricing` | **Báo giá dự toán** | **mới** (trước là nav riêng) |

### 3.3 Checklist "không chết link" (23 chuỗi `section` phải render)

```
overview · group0-overview · orders · queue · users · customers · designers · products
partners · workshops · machines · inventory · materials · hardware
pricing · pricing-engine · pricing-setup · cost-rules · quote-calc
storefront · seo · settings · audit-log
```

Mỗi dòng phải: (a) render đúng panel; (b) highlight đúng **một** mục sidebar; (c) breadcrumb + `h1` = nhãn
canonical; (d) trang có `?tab=` mở đúng tab; (e) `?tab` lạ ⇒ mở tab mặc định **và hiện tab đang mở**
(không im lặng mở sai editor — xem rủi ro R1).

### 3.4 Tab-in-URL — tối thiểu

| Section | `?tab=` hợp lệ | Mặc định |
|---|---|---|
| `partners` | `partners` \| `machines` | `partners` |
| `inventory` | `materials` \| `accessories` \| `inventory` | `inventory` |
| `pricing` | `formula` \| `estimator` | `formula` |
| `orders` | `kanban` \| `dispatcher` \| `fleet` (+ `queue=`) | `kanban` (cho `queue`) |
| `designers` | `designers` \| `withdrawals` \| `analytics` | `designers` |

---

## 4. Một nguồn nhãn

Hiện tại đã có `ADMIN_NAV_LAYOUT` + `findAdminNavEntry` làm nguồn cho sidebar/breadcrumb/`h1`
(`AdminSidebar.tsx:76-127,182-191`; `AdminDashboardView.tsx:264-278`) — **FACT**. Nhưng tab vẫn tự đặt nhãn
(`pricingTab` label `:388-399`, `workshopsTab` `:359-363`, panel in banner "DANH MỤC & ĐỊNH GIÁ"
`Group4PricingEnginePanel.tsx:37-44`) ⇒ 3 nhãn / 1 màn (MC-13), 4 cặp lệch nav↔tab (G3-IA-04, X-01).

Đích — mở rộng **một** cấu trúc, không thêm file:

```ts
// AdminSidebar.tsx (minh hoạ, không phải code cuối)
{ id: 'inventory', label: 'Kho vận', icon: 'shelves', tabs: [
  { id: 'materials',   label: 'Nhựa & Resin' },
  { id: 'accessories', label: 'Phụ kiện' },
  { id: 'inventory',   label: 'Tồn kho & kệ' },
] }
```

- Sidebar item = `item.label`; breadcrumb nhóm = `group.group`; `h1` = `item.label`;
  tab = `item.tabs[].label`. Panel **không** tự đặt lại nhãn/banner.
- Tab heading là `h2` mang nhãn tab (vì `h1` giờ là nhãn khu, không phải tab).
- `navSearch` hiện chỉ khớp `label/id/group` (`AdminDashboardView.tsx:291-305`) ⇒ phải khớp cả nhãn tab,
  nếu không gõ "nhựa"/"báo giá"/"máy in" sẽ **không tìm thấy** sau khi gộp.
- Alias đang active: breadcrumb/`h1` hiện nhãn canonical + tab hiện tại hiển thị rõ (§3.1 luật 3).

---

## 5. Subrole (mock, UI-only — **không** phải phân quyền)

Live luôn `adminRole='full'` bất kể session (`AdminDashboardView.tsx:179-181` — FACT). Bảng dưới chỉ là
**hiển thị**, không được quảng cáo là cổng DB (PLAN §8).

| Subrole | Mục thấy được (đích) | Mục bị ẩn | Ghi chú |
|---|---|---|---|
| **full** | 12/12 | — | mặc định live |
| **Ops** | overview, orders, partners(**cả 2 tab**), inventory(**tab Tồn kho & kệ**) | users, designers, products, pricing, content | hôm nay `ops` có `partners/machines/inventory` (`roles.ts:47`) ⇒ khớp sau gộp |
| **Catalog** | overview, products, designers, inventory(**chỉ tab Nhựa & Resin + Phụ kiện**) | orders?, users, partners, pricing, content | **cần gate theo tab**; hôm nay `catalog` có `materials/hardware` nhưng **không** `inventory` (§3.5, MC-14) |
| **Finance** | overview, orders, pricing(cả 2 tab), audit-log | users, designers, products, partners, inventory, storefront, seo, settings | giữ như `roles.ts:49` |
| **Support** | overview, orders, users | phần còn lại | giữ như `roles.ts:50` |

Ba hệ quả bắt buộc (nếu bỏ qua thì gộp gây **hồi quy quyền**):

1. **Gate phải theo (section, tab)**, không theo section — chính là fix MC-14. `inventory` phải cho
   `catalog` vào 2 tab danh mục, `ops` vào tab tồn kho; nếu không `catalog` mất quyền sửa `materials`.
2. **Highlight dùng canonical, gate dùng alias gốc** (§3.1 luật 3). Ví dụ `/admin/materials`:
   highlight = Kho vận, gate = `materials` (catalog được), tab = Nhựa & Resin.
3. Mục bị ẩn khi deep-link ⇒ màn 403 mock hiện có (`:208-212`), **không** render panel rỗng.

---

## 6. Queue-first home (4 queue ↔ 5 khu đích)

Nguồn: `adminQueues.ts:43-76` (FACT) — cả 4 queue đều `targetSection: 'orders'`; `0` thật vs `null` = "—"
theo `loaded` (`:230-244`).

| Queue | Đếm gì | Khu đích | CTA đích | Owner |
|---|---|---|---|---|
| `awaiting-payment` | chờ tiền (trừ COD) | **Đơn & khách** (Orders) | `/admin/orders?queue=awaiting-payment` | Finance/Ops |
| `missing-print-file` | thiếu hồ sơ in (fail-closed) | **Đơn & khách** (Orders, cột tệp) | `/admin/orders?queue=missing-print-file` | Ops |
| `unassigned-workshop` | chưa gán xưởng (nấc ≤2) | **Đơn & khách** → chuyển việc sang **Vận hành** (Đối tác) | `/admin/orders?queue=unassigned-workshop` | Ops + Partner ops |
| `overdue-delivery` | quá hạn giao | **Đơn & khách** (Orders) | `/admin/orders?queue=overdue-delivery` | Ops |

**Nơi "việc tiếp theo" sống:**

- **Chỉ Overview** được phép hiển thị số tổng hợp + tuổi backlog. Mỗi card: `count` + `orderIds` + một CTA
  mang `?queue=` (đã có ở `Group0OverviewPanel` → `onNavigateQueue`). CTA chung "Xử lý đơn hôm nay" phải
  **không** còn là đường duy nhất (OVW-01..04).
- **Nav chỉ mang badge hành động** (§2.3). Không có KPI doanh thu (đã bỏ), không thêm "doanh thu" dưới
  dạng khác.
- 4 khu còn lại **không có queue ở V1**: Designer (DP-01 chưa có action duyệt), Kho (low-stock là badge,
  không phải queue), Giá (không phải queue), Nội dung (không phải queue). **Không** dựng card queue giả;
  tương lai gần chỉ thêm khi có predicate + test như `adminQueues.ts`.
- **Đối soát/chi trả**: không có queue, không có CTA, không có mục nav cho tới khi có nguồn (DB-later).

---

## 7. Sổ UI-only vs DB-later

| Thay đổi | Phân loại | Chạm gì | Chi phí |
|---|---|---|---|
| Gộp `partners+machines` | **UI-only** | `ADMIN_NAV_LAYOUT`, alias→tab, tab-in-URL, gỡ pricing sub-tab máy in | S–M |
| Gộp `inventory+materials+hardware` | **UI-only** | nav, alias→tab, tab host tái dùng component, gate theo tab, gỡ 3 sub-tab trùng trong pricing | M |
| Gộp `pricing+quote-calc` | **UI-only** | nav, alias→tab, gỡ 4 sub-tab trùng, sửa nguồn estimator (**P0 MC-01** là fix dữ liệu đọc, không schema) | S–M |
| Xoá "Đối soát (sắp có)" | **UI-only** | bỏ `ADMIN_NAV_PLACEHOLDER_ID` + nhánh `finance` trong `isNavItemAllowed` + type | S |
| Đổi nhãn audit-log | **UI-only** | 1 nhãn nav; nội dung panel không đổi | XS |
| Badge products/designers đúng nghĩa | **data-now/UI-only** | tính từ dữ liệu đã nạp; designers có thể cần trạng thái đếm được (không schema) | S |
| Tab-in-URL cho orders/designers/partners/inventory/pricing | **UI-only** | `useSearchParams` + tab host hiện có | M |
| **Hỗ trợ & khiếu nại / case / SLA** | **DB-later** | cần bảng case + RLS + RPC ⇒ **không lên nav** | — |
| **Đối soát / chi trả / settlement** | **DB-later** | cần kỳ đối soát + ledger ⇒ **không lên nav** | — |
| Role nội bộ + RLS thật | **DB-later** | `user_profiles.role` mở rộng/RLS; hiện chỉ mock UI | — |
| Audit order/payment/publish/payout | **DB-later** | bảng audit chung; nhãn "cấu hình" là mức trung thực hiện tại | — |

**Không đề xuất migration nào.** Mọi dòng UI-only ở trên phải xanh lint/build/check trước khi owner duyệt
bước plan thi công (PLAN §5-A5).

---

## 8. Tradeoff & rủi ro

| ID | Rủi ro | Vì sao thật | Giảm thiểu |
|---|---|---|---|
| **R1** | Alias→tab map sai ⇒ mở **sai editor** trên cùng màn (Nhựa vs Phụ kiện, Công thức vs Báo giá) | 2 bảng khác nhau, cùng panel; gõ sai tab = sửa sai dữ liệu | một hằng map duy nhất + test từng alias (§3.3 e); `?tab` lạ ⇒ tab mặc định **có hiển thị** tab đang mở, không im lặng |
| **R2** | Gộp kho làm **mất quyền** `catalog` nếu gate vẫn theo section | canonical `inventory` không nằm trong `catalog` (`roles.ts:48`) | gate theo (section, tab) — §5; đây cũng là fix MC-14 |
| **R3** | 3 mặt ghi dồn 1 màn ⇒ ± tồn (không undo, G3-UX-09) dễ bấm nhầm hơn | hành động phá huỷ đứng cạnh danh mục | confirm/undo ± tồn **trước hoặc cùng** lần gộp; nếu chưa làm được thì hoãn gộp kho (câu hỏi #1) |
| **R4** | Nhãn tab nguồn bị mất khi gộp ⇒ quay lại lỗi IA-03 | "kho catalog" vs "kho xưởng" là 2 bảng/2 chế độ | nhãn tab nêu rõ nguồn/chế độ (§2.2); banner panel không được tự đặt nhãn khác (§4) |
| **R5** | Nav search không tìm được từ khoá đã bị gộp ("nhựa", "máy in", "báo giá") | search chỉ khớp label/id/group (`:291-305`) | search khớp cả nhãn tab (§4) — nếu không, gộp làm **khó** tìm hơn |
| **R6** | `h1` = nhãn khu ⇒ screen reader mất ngữ cảnh tab | h1 sr-only theo section (`:560`) | tab heading là `h2` mang nhãn tab; test heading outline |
| **R7** | Bỏ badge số máy in có thể bị đọc là "mất dữ liệu" | người dùng quen thấy badge | low-stock badge giữ; ghi trong release note: đếm máy không phải việc |
| **R8** | Xoá placeholder làm khu "Tiền & đối soát" trống → dễ bị thêm lại dưới dạng KPI/nav khác | finance chỉ còn 1 mục giá | đổi tên nhóm thành "Vận hành & định giá", không còn nhóm "Tiền & đối soát"; DB-later ghi ở §7 |
| **R9** | Gộp là **thay đổi lớn hơn nav**: gỡ 5–7 sub-tab trùng | nếu chỉ sửa sidebar thì còn 5 đường vào 1 panel (§3.1.1) | coi "gỡ sub-tab trùng" là **điều kiện hoàn thành**, không phải việc phụ |

**Đánh đổi chấp nhận:** mất khả năng "mỗi bảng một mục menu" (dễ đoán theo đối tượng dữ liệu) để đổi lấy
1 đường vào/khu + tab có URL. Với 12 mục, người vận hành nhớ *khu* thay vì nhớ *bảng* — đúng mục tiêu
`ADMIN-IA-REVISION` §2 IA-01.

---

## 9. Acceptance criteria cho IA đích

**Cấu trúc**
1. Sidebar = **5 nhóm / 12 mục**, 0 `disabled`, 0 mục không route, 0 mục chỉ có ở một subrole mà không có màn.
2. Mỗi khu dữ liệu có **đúng 1** mục nav canonical; không còn 5 mục cùng `PricingConfigPanel`, không còn
   3 lối vào tồn kho, không còn 2 editor `printer_fleet`.
3. 23/23 chuỗi `section` ở §3.3 render đúng panel + đúng tab; 0 link chết.
4. Với mọi section/alias: `sidebar label = breadcrumb item = h1`; tab hiển thị nhãn từ cùng nguồn (§4).

**Hành vi**
5. `?tab=` mở đúng tab cho 5 section ở §3.4; `?tab` lạ ⇒ tab mặc định **và** tab đang mở thấy được.
6. Gate subrole theo (section, tab): `catalog` mở Kho vận → chỉ 2 tab danh mục; `ops` → tab tồn kho;
   deep-link bị cấm ⇒ 403 mock, **không** panel rỗng. Live luôn `full` (không claim DB).
7. Badge: chỉ đếm việc hành động được; `null`/không badge khi 0 hoặc chưa có nguồn; không badge tổng catalog.
8. Overview: 4 card queue, mỗi card 1 CTA mang `?queue=`; count `0` khi có dữ liệu, "—" khi chưa tải;
   không còn "doanh thu"/KPI không định nghĩa.
9. Nav search tìm được: "nhựa", "phụ kiện", "máy in", "báo giá", "đối tác".

**Browser (mock) — 390 / 768 / 1440**
10. 390: drawer mở/đóng, **12/12** mục bấm được, 0 tràn ngang; nhãn dài không cắt mất nghĩa.
11. 768: rail thu gọn đủ 12 icon có `aria-label`/tooltip; mở rộng không nhảy layout.
12. 1440: 5 nhóm, không nhóm nào (trừ Tổng quan) có 1 mục gây thừa khoảng trống bất thường.
13. 0 `pageerror`, 0 console error khi đi qua 12 mục + 4 alias mẫu (`machines`, `materials`,
    `quote-calc`, `queue`); 0 tràn ngang ở cả 3 viewport.
14. Keyboard: mỗi mục nav + tab `Enter/Space` được; focus ring thấy được; Esc đóng drawer.

**Gate**
15. `npm run lint` / `build` / `test:unit` / `check` xanh, không hồi quy baseline (khi làm plan thi công).
16. Không file `supabase/**`, route table, `orderService`, `orderMoney` bị chạm bởi việc IA này.

---

## 10. Câu hỏi cho owner (chỉ câu làm đổi IA)

1. **Q1 — Gộp Kho vận**: đồng ý gate theo **tab** và cho `catalog` vào 2 tab danh mục, hay giữ `materials`/
   `hardware` là mục riêng (2 tab dưới nhóm "Catalog") để không phải đổi gate? — đổi số mục 12 ↔ 13.
2. **Q2 — Canonical của Kho vận**: `/admin/inventory` (giữ URL cũ, nhưng `inventory` đọc là "kho xưởng") hay
   giữ `/admin/materials` làm canonical? — đổi bookmark + link sidebar.
3. **Q3 — Alias**: render tại chỗ (khuyến nghị, bookmark sống) hay `redirect replace` sang canonical? — đổi
   hành vi back/forward và analytics.
4. **Q4 — Đối tác & máy in**: nhãn/tab như đề xuất, và có bỏ badge `printers.length` không? — đổi nav + badge.
5. **Q5 — Trang chủ + SEO**: giữ 2 mục (khuyến nghị) hay gộp thành 1 mục 2 tab? — đổi 12 ↔ 11 mục và tăng
   tab lồng tab.
6. **Q6 — Nhật ký**: chấp nhận nhãn "Nhật ký thay đổi cấu hình" (đúng phạm vi `setting_audit`) hay giữ
   "Nhật ký thay đổi" và ghi rõ phạm vi trong panel? — đổi nhãn nav/breadcrumb/h1.
7. **Q7 — Có làm cùng đợt không**: gộp nav + gỡ sub-tab trùng là 1 gói, hay tách "nav trước, gỡ sub-tab sau"
   (rủi ro R9: nếu tách, IA đích không đạt §9.2)? — đổi phạm vi plan thi công.
8. **Q8 — Hàng đợi duyệt `workshop_profiles` ở đâu** (BACKLOG R2): tab thứ 3 "Xưởng chờ duyệt" trong
   Đối tác & máy in, hay card queue trên Tổng quan? — **không** đổi số mục nav (12) trong cả hai lựa chọn;
   chặn P0-06/S5.
9. **Q9 — `activePrintersCount → active_jobs_count`**: sửa UI theo cột thật hay đổi mapper? — P1-13.
10. **Q10 — MC-17**: redact PII ở tầng ghi ngay (DB-later sớm) hay chấp nhận UI-only tới phase schema? —
    rủi ro PII `setting_audit`.
11. **Q11 — Có gộp tab Designers không**: giữ **3 tab** `designers | withdrawals | analytics` (khuyến nghị:
    `withdrawals` chưa có bảng ⇒ tab mang trạng thái rỗng có nhãn, analytics giữ riêng) hay bỏ `withdrawals`
    + gộp `analytics` vào danh sách? — đổi §3.4 + DP-06; nếu gộp thì phải sửa cả `IA-TARGET` §3.4 lẫn BACKLOG §4.

---

## 11. Doc này không làm gì

- Không sửa `AdminSidebar.tsx`, `AdminDashboardView.tsx`, panel, route, store.
- Không đổi schema/RLS/RPC/Storage; không đề xuất migration.
- Không chốt P0/P1 hay lịch thi công — việc của `BACKLOG.md` + plan riêng **sau khi owner duyệt** (PLAN §4.6).
- Không thay `INVENTORY.md`/`FINDINGS.md`; số `file:line` lấy từ inventory, chỉ các điểm ghi FACT mới được
  mở lại trong phiên này.
