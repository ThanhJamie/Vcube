<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->
> **Snapshot lịch sử (audit Admin 2026-11-16/17).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Kế hoạch hiện hành: [W0](../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md). Không sửa số đo lịch sử.

# QA — Admin UI/UX browser matrix (Pha A4)

<!-- doc-meta: status=draft; verified=2026-11-17; owner=vcube-qa; scope=A4 browser evidence -->

- **Ngày:** 2026-11-17 · **HEAD:** `261d429` + working tree dirty (audit không sửa source)
- **Vai trò:** QA độc lập (vcube-qa). Chỉ đọc source, chạy browser; **không** sửa source/DB, **không** commit.
- **Môi trường:** Vite dev server riêng `http://127.0.0.1:3075` + `VITE_MOCK_MARKETPLACE=true`
  (mock marketplace, sessionStorage) · Chromium `${HOME}/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome`
  (Playwright 1.56 `playwright-core`) · vai trò `admin` full + subrole mock `ops/catalog/finance/support`.
- **Không dùng:** Supabase live, auth thật, DB, Storage. Mọi kết luận dưới đây là **runtime mock**;
  nhánh live/RLS vẫn **NOT RUN**.
- **Verdict (bằng chứng audit): `PASS`** — ma trận chạy đủ, 48/48 combo render panel, **0 pageerror**,
  **0 console error**, **0 tràn ngang cấp trang**, **0 lệch nhãn nav/breadcrumb/h1**.
  Verdict này **không** phải chất lượng tính năng: các vi phạm UX ở §5 là bằng chứng cho `FINDINGS.md`.
- **17 mục nav:** 16 route canonical đã đo (48 combo) + 1 mục **disabled** “Đối soát (sắp có)”
  (không có route) đã kiểm riêng ở 390/768/1440 → đúng **17 mục**, 51/51 phủ.

---

## 1. Số liệu tổng

| Hạng mục | Số | Ghi chú |
|---|---:|---|
| Combo route × viewport | **48** | 16 route canonical × 390/768/1440 |
| Combo subrole (403/cho phép) | **9** | 3 ca × 3 viewport (`catalog→pricing`, `finance→orders`, `ops→users`) |
| Kiểm tra mục nav disabled | **3** | 1 × 3 viewport |
| Pageerror | **0** | toàn bộ 48 combo |
| Console error | **0** | toàn bộ 48 combo |
| Tràn ngang cấp trang (`scrollWidth > innerWidth`) | **0** | 48/48 đạt |
| Panel không render | **0** | marker panel riêng cho từng mục |
| Lệch nhãn nav ↔ breadcrumb ↔ h1 | **0** | sau khi bỏ hậu tố badge số (“Đơn hàng & điều phối**3**”) |
| Bảng phải kéo ngang (trong container) | 390: **5** mục · 768: **4** · 1440: **4** | products, partners, inventory, hardware (+pricing ở 390) |
| Nút/chip < 44px ở 390 | **32** phần tử / 5 mục | chip kỳ hạn, tab panel, chip filter (31–34px) |
| Alias còn sống | **7/7** | `queue`, `workshops`, `customers`, `pricing-engine`, `pricing-setup`, `cost-rules`, `group0-overview` |
| Screenshot bằng chứng | **11** | `evidence/*.png` |

**Subrole mock (đo runtime):**

| Ca | Kết quả | Nav nhìn thấy |
|---|---|---|
| `catalog` → `/admin/pricing` | **403 mock** (đúng) | Tổng quan, Designer, Sản phẩm, Kho catalog×2 |
| `ops` → `/admin/users` | **403 mock** (đúng) | Tổng quan, Đơn hàng, Xưởng in đối tác, Máy in, Kho xưởng |
| `support` → `/admin/designers` | **403 mock** (đúng) | Tổng quan, Đơn hàng, Khách hàng |
| `finance` → `/admin/orders` | **cho phép** (đúng) | Tổng quan, Đơn hàng, Công thức giá, Báo giá, Đối soát (disabled), Nhật ký |
| `catalog` → `/admin/materials` | **cho phép** — nhưng mở được **tab 1 công thức giá**: 55 input bật + 2 nút “Lưu Toàn Bộ Cấu Hình” **bật** ⇒ gate theo section, không theo tab (khớp MC-14) | Kho catalog×2 |

---

## 2. Ma trận 16 route × 3 viewport

`OK` = panel render, 0 pageerror, 0 tràn trang, nhãn khớp.
`tbl(n)(scroll)` = n bảng, phải kéo ngang trong container. `tabsN` = thanh sub-tab.
`<44:n` = n nút < 44px **chỉ tính ở 390** (mobile là bề rộng chặn; 768/1440 nút `size="sm"` 36px là thiết kế).

| Route | 390 | 768 | 1440 |
|---|---|---|---|
| `/admin/overview` | `<44:4` (chip kỳ 31px) | OK | OK |
| `/admin/orders` | OK | OK | OK |
| `/admin/users` | `<44:10` (tab 31px) | OK | OK |
| `/admin/designers` | `<44:6` (tab/chip 31px) | OK | OK |
| `/admin/products` | `tbl1(scroll)` 1299/356 | `tbl1(scroll)` 1283/718 | `tbl1(scroll)` 1283/1134 |
| `/admin/partners` | `tbl1(scroll)` + `<44:4` | `tbl1(scroll)` | `tbl1(scroll)` 1217/1132 |
| `/admin/machines` | `<44:8` | OK | OK |
| `/admin/inventory` | `tbl2(scroll)` | `tbl2(scroll)` | `tbl1(scroll)` 1205/1132 |
| `/admin/materials` | `tabs6` | `tabs6` | `tabs6` |
| `/admin/hardware` | `tbl1(scroll), tabs6` | `tbl1(scroll), tabs6` | `tbl1(scroll), tabs6` |
| `/admin/pricing` | `tbl2(scroll), tabs6` | `tbl2, tabs6` | `tbl2, tabs6` |
| `/admin/quote-calc` | `tabs6` | `tabs6` | `tabs6` |
| `/admin/storefront` | OK | OK | OK |
| `/admin/seo` | OK | OK | OK |
| `/admin/settings` | OK | OK | OK |
| `/admin/audit-log` | `role=alert` (demo, có “Thử lại”) | như 390 | như 390 |

Ghi chú đo: 4 bảng vẫn **phải kéo ngang ở 1440** (products 1283 > 1134; hardware 1344 > 1134;
partners 1217 > 1132; inventory 1205 > 1132) — đây là tràn **trong container** (không phải tràn trang),
nên gate “0 tràn ngang” vẫn xanh nhưng người dùng desktop vẫn phải cuộn ngang để thấy cột “Thao tác”.
Ảnh `03-partners-default-tab-partners-db-1440.png` cho thấy nút “Giảm tải/Sửa” bị cắt mép phải.

---

## 3. Trạng thái loading / empty / error

| Trạng thái | Kết quả | Bằng chứng |
|---|---|---|
| Loading skeleton | **NOT RUN** — mock đọc sessionStorage tức thời, chỉ bắt được khung hình đầu chưa mount; không đủ để kết luận | (không có) |
| Empty (lọc không khớp) | **Đạt** | products: gõ `zzz-khong-ton-tai` → “Không tìm thấy sản phẩm nào phù hợp / Thử xoá từ khoá…” |
| Empty (nguồn rỗng thật) | **NOT RUN** — mock luôn có dữ liệu cho products/orders/customers | — |
| Empty/không nguồn (audit log) | Đạt (trung thực) | `role=alert`: “Bản demo không có nhật ký thay đổi (DEMO read-only)” + nút “Thử lại” |
| Error + retry | **NOT RUN** — không tạo được lỗi đọc trong mock (không có request DB) | — |
| Partial `—` | Đạt (quan sát) | quote-calc: `Tổng Giá Vốn (COGS) —`, `Lợi Nhuận Xưởng —`, `Biên Lợi Nhuận —`; xưởng “Nhân công vận hành —/h” |
| DEMO banner + không có nút lưu giả | Đạt | settings: “Chế độ DEMO — cài đặt đọc từ fixture [DEMO], không ghi cơ sở dữ liệu”, **không** render nút Lưu |

---

## 4. Kiểm tra targeted (10 mục theo yêu cầu)

| # | Kiểm tra | Kết quả | Bằng chứng |
|---|---|---|---|
| 1 | `/admin/orders` dispatcher: nhãn “Chưa phân bổ” vs đơn đã gán; detail/confirm/refund/assign; QC read-only | **VI PHẠM.** 3 card, `demo-order-03` **đã gán** `[DEMO] Xưởng in A` nhưng vẫn in badge cứng **“Chưa phân bổ”** trên cùng card có nhãn “Đã có xưởng nhận” + nút “Cập nhật”. Counter “2 đơn chưa phân bổ” ≠ 3 card. Detail mở được; có “Xác nhận đã nhận tiền” (bật), dialog hoàn tiền có nút “Xác nhận hoàn toàn bộ” nhưng **ẩn** với đơn chưa trả (DEMO-ORD-0004); 8 nút nấc (chỉ nấc kế bật); QC “Xác nhận QC Đạt (Pass)” **disabled** + ghi chú “admin chỉ đọc”; Esc đóng modal | `01`, `02`, `admin-targeted.json:ordersDispatcher/ordersDetail`; source `Group5ProductionPanel.tsx:979-981` vs `:1091` |
| 2 | `/admin/partners`: tab nào mở; có tới được danh sách duyệt xưởng | **VI PHẠM IA.** Mở mặc định tab **“Đối Tác (DB)”** (bảng `workshop_partners`), không phải danh sách xưởng chờ duyệt. Danh sách duyệt **tới được** qua tab “Danh Sách Xưởng” (2 xưởng, 0 chờ duyệt), nhưng không có đường vào từ sidebar | `03` (before), `04` (after); `Group1WorkshopsPanel.tsx:56-64` |
| 3 | `/admin/quote-calc`: ra số hay báo thiếu nguồn (MC-01) | **XÁC NHẬN P0.** Điền đủ 4 ô tự nhập (120 g / 3 h / SL 1 / markup 15) vẫn **không ra giá**: danh sách thiếu còn “Đơn giá điện (tab 1)”, “Mức lương kỹ thuật viên (tab 1)”, “Phí Platform (tab 1)” — 3 ô này ở tab 1 **disabled + rỗng**, ghi chú “đã ngừng dùng — nhập ở mục 0”. Mọi ô kết quả `—`. Nút “Sao chép dự toán nội bộ” **vẫn bật** ⇒ copy bản toàn `—` | `05`, `06`; `admin-targeted.json:quoteCalc` |
| 4 | `/admin/products`: filter “Chờ duyệt”; confirm publish/delete | **THIẾU filter trạng thái**: chỉ có search + danh mục + chuẩn in; trạng thái chỉ đổi được bằng `<select>` từng dòng (7 dòng: 6 `published`, 1 `under review`). Không có chip “Chờ duyệt”. Badge sidebar = **7** (tổng) không phải 1 chờ duyệt. Xoá: confirm `alertdialog` “Hành động này không hoàn tác được”, **không ô lý do**, Esc đóng | `admin-targeted.json:products, productsDelete, productsStatus`; `AdminProductsPanel.tsx:76-78` |
| 5 | `/admin/designers`: có action duyệt/từ chối KYC (DP-01) | **XÁC NHẬN thiếu.** Lọc “Chờ duyệt” còn duy nhất action **“Cấu Hình”** (hoa hồng/huy hiệu). Không có nút Duyệt/Từ chối/Đình chỉ; “Đã duyệt/Chờ duyệt” chỉ là chip lọc | `09`; `Group2DesignersPanel.tsx:379-392` |
| 6 | `/admin/customers`: KYC/NDA/promote | Có đủ: tab “Hồ Sơ KYC” (3 hồ sơ, nút `Duyệt` / `Từ chối` / `Hồ sơ`), tab NDA “Ghi NDA Đã Ký” / “Thu Hồi NDA”, “Cấp quyền nhà thiết kế”. **Nhưng**: bấm `Duyệt` **không có ConfirmDialog** — ghi ngay + toast (mock); “Thu Hồi NDA” cũng không confirm | `11`; `admin-targeted.json:customersKyc` |
| 7 | materials/hardware/inventory/pricing/quote-calc: cùng panel/tab? nguồn nhãn | **Cùng một panel** (`PricingConfigPanel` 6 tab) cho `materials` (tab 2), `hardware` (tab 4), `pricing` (tab 1), `quote-calc` (tab 6): h2 trùng “Quản Trị Bảng Giá, Nhựa In, Máy In & Thông Số Tính Phí Xưởng”, banner cứng “DANH MỤC & ĐỊNH GIÁ”. `inventory` là panel **khác** (`WarehouseInventoryPanel`). Sub-tab **không vào URL** (0/5 route có `?tab=`); breadcrumb nhóm khác nhau (“Xưởng & sản xuất” vs “Tiền & đối soát”) ⇒ ≥2 nguồn nhãn cho 1 màn | `06`, `admin-targeted.json:samePanel` |
| 8 | Deep link alias + highlight canonical | **ĐẠT 7/7.** URL alias giữ nguyên, h1/breadcrumb/`aria-current` đều về mục canonical (`/admin/queue`→Đơn hàng & điều phối; `/admin/workshops`→Xưởng in đối tác; `/admin/customers`→Khách hàng; `pricing-*`→Công thức giá tab 1; `group0-overview`→Tổng quan). Không 404 | `admin-targeted.json:aliases` |
| 9 | Subrole: catalog→pricing 403; finance→orders; 403 mock | **ĐẠT** (xem §1). Thêm: `ops→users`, `support→designers` cũng 403; `catalog→materials` mở được cả tab công thức giá (xem §1) | `10`, `admin-matrix.json` (`subrole-403:*`) |
| 10 | Keyboard: Tab nav/bảng, Esc modal/drawer, focus ring | **ĐẠT.** Tab: 12 stop đầu đều `:focus-visible=true` với ring (`boxShadow` 2px `ring-ring`); skip-link “Bỏ qua điều hướng” có outline native. Esc đóng: order detail modal, ConfirmDialog xoá sản phẩm, drawer nav 390 | `admin-targeted.json:focusRing, keyboardMobile`; `08` |

---

## 5. Vi phạm phát hiện (đề xuất sang `FINDINGS.md`)

| ID | Severity | Mô tả (đo được) | Bằng chứng | Tag |
|---|---|---|---|---|
| QA-A4-01 | **P0** | `quote-calc` không thể ra giá: 3 tham số bắt buộc (điện/nhân công/phí Platform) nằm ở ô **disabled + rỗng** của tab 1, estimator đọc đúng 3 ô đó ⇒ sau khi điền đủ ô tự nhập vẫn “còn thiếu”. Nút sao chép vẫn bật | `05`,`06`; `WorkshopEstimatorBOM.tsx:123-131,584`; `PricingConfigPanel.tsx:269-271` | data-now |
| QA-A4-02 | **P1** | Dispatcher in badge “Chưa phân bổ” cứng cho **mọi** card, kể cả đơn đã có xưởng (cùng card hiện “Đã có xưởng nhận” + tên xưởng) ⇒ điều phối lại/ghi đè; counter “2 đơn chưa phân bổ” vs 3 card | `01`; `Group5ProductionPanel.tsx:979-981,1091` | UI-only |
| QA-A4-03 | **P1** | `/admin/partners` mở tab Đối tác (DB) thay vì danh sách xưởng chờ duyệt; sidebar không có đường vào danh sách duyệt | `03`,`04`; `Group1WorkshopsPanel.tsx:56-64` | UI-only |
| QA-A4-04 | **P0** | `/admin/designers` không có action duyệt/từ chối hồ sơ (chỉ “Cấu Hình”) ⇒ hồ sơ Pending kẹt vĩnh viễn | `09`; `Group2DesignersPanel.tsx:379-392` | data-now |
| QA-A4-05 | **P1** | Duyệt KYC 1 click, không confirm/lý do; Thu hồi NDA 1 click (mock) | `11`; `Group3CustomersPanel.tsx:466-481,856-866` | UI-only |
| QA-A4-06 | **P1** | Products: không filter trạng thái/chip “Chờ duyệt”; badge sidebar đếm tổng (7) không phải chờ duyệt (1) | `admin-targeted.json:productsStatus`; `AdminProductsPanel.tsx:76-78`; `AdminDashboardView.tsx:283` | data-now |
| QA-A4-07 | **P1** | Một màn đa nhãn: `materials/hardware/pricing/quote-calc` → cùng panel, banner “DANH MỤC & ĐỊNH GIÁ”, breadcrumb nhóm khác; sub-tab không vào URL (không share/deep-link được; rời mục unmount form) | `06`; `AdminDashboardView.tsx:76-89,388-417`; `PricingConfigPanel.tsx:74-82` | UI-only |
| QA-A4-08 | **P1** | Subrole mock chỉ gate theo section: `catalog` mở `/admin/materials` rồi bấm tab 1 sửa được **công thức giá** (55 input + nút Lưu bật) ⇒ mô phỏng phân quyền sai | §1; `roles.ts:46-51`; `PricingConfigPanel.tsx:938-956` | UI-only |
| QA-A4-09 | **P2** | Mobile 390: 5 mục có bảng phải kéo ngang (products 1299/356, partners 1217/354, inventory 1205/354, hardware 1360/356, pricing 600/306); không có chế độ card | `07`; `ui/DataTable.tsx:601` | UI-only |
| QA-A4-10 | **P2** | 32 nút/chip cao 31–34px ở 390 (chip kỳ Overview, tab Customers/Designers/Partners/Machines) — dưới 44px | `admin-matrix.json` (`smallButtonSamples`) | UI-only |
| QA-A4-11 | **P2** | Bảng vẫn kéo ngang ở 1440 (products 1283/1134, hardware 1344/1134, partners 1217/1132, inventory 1205/1132); cột “Thao tác” bị cắt (nút Giảm tải/Sửa) | `03`; `admin-matrix.json` (`tablesScrolling`) | UI-only |
| QA-A4-12 | **P2** | Nhãn/đơn vị: “TỔNG ĐƠN HÀNG ĐỢI **3 jobs**” (tiếng Anh trong UI VI-only) và “ĐANG CHẠY MÁY **0 máy in**” thực chất đếm **đơn** | `01`; `Group5ProductionPanel.tsx:379,459-479` | UI-only |
| QA-A4-13 | **P2** | Mục nav disabled “Đối soát (sắp có)” vẫn chiếm chỗ trong nav của `full`/`finance` (17 mục, 16 mở được) | §1; `AdminSidebar.tsx:88-127` | UI-only |

Không có vi phạm nào về: pageerror, console error, tràn trang, lệch nhãn sidebar/breadcrumb/h1, alias chết, 403 sai, focus ring, Esc.

---

## 6. Đối chiếu claim trong 4 file inventory

| Claim (inventory) | Kết quả QA |
|---|---|
| Dispatcher gắn “Chưa phân bổ” cho cả đơn đã gán (G1-ORD-01) | **XÁC NHẬN** (ảnh `01`) |
| `partners` mở tab Đối Tác (DB), tab duyệt chỉ vào bằng tab phụ (G3-IA-01) | **XÁC NHẬN** (ảnh `03`,`04`) |
| `quote-calc` không bao giờ ra số vì 3 ô legacy disabled (MC-01) | **XÁC NHẬN** (ảnh `05`,`06`) |
| Products không có filter trạng thái + badge = tổng (PP-05) | **XÁC NHẬN** |
| Designers không có action duyệt/từ chối (DP-01) | **XÁC NHẬN** |
| `materials/hardware/quote-calc` cùng panel, nhiều nguồn nhãn (MC-13) | **XÁC NHẬN** |
| Alias `queue|workshops|customers|pricing-*` còn sống + canonical highlight | **XÁC NHẬN** 7/7 |
| Subrole theo bảng `roles.ts:46-51`: `ops` = overview+orders, `catalog` = overview, `finance` = overview+orders (inventory 01 §0) | **BÁC BỎ.** Runtime + source: `ops` = overview/orders/**partners/machines/inventory**; `catalog` = overview/**products/designers/materials/hardware**; `finance` = overview/orders/**pricing/quote-calc/audit-log**; `support` = overview/orders/users |
| Mobile `DataTable` kéo ngang, tab dài không affordance (PP-12/MC-23) | **XÁC NHẬN** (5 mục 390, ảnh `07`) |
| `audit-log` mock báo “không có nhật ký”, có retry (MC-15 mức UI) | **XÁC NHẬN** |
| Settings mock: banner DEMO + ẩn nút Lưu (MC-22 mẫu tốt) | **XÁC NHẬN** |
| QC “Xác nhận QC Đạt” admin chỉ đọc (G1-ORD-05) | **XÁC NHẬN** — nút disabled + chú thích |
| “Chi tiết đơn có Xác nhận đã nhận tiền / Hoàn tiền” (G1-ORD-06/07) | **XÁC NHẬN** hiện diện (“Xác nhận đã nhận tiền” bật; nút hoàn tiền có trong DOM nhưng ẩn với đơn chưa trả) — chưa đo được gate refund live (mock) |

---

## 7. NOT RUN / giới hạn

- **NOT RUN:** toàn bộ nhánh **live** — Supabase auth thật, RLS/role DB, dữ liệu thật, Storage, realtime.
  Browser mock **không** phải bằng chứng runtime của live.
- **NOT RUN:** loading skeleton, error + retry (không tạo được lỗi đọc trong mock); empty-data thật.
- **NOT RUN:** toast thực tế sau commit live; optimistic/rollback; realtime merge; clipboard permission.
- **NOT RUN:** refund gate điều kiện (chỉ thấy nút, chưa xác nhận rule `fullRefundGate` ở mock).
- **NOT RUN:** contrast đo bằng công cụ (chỉ quan sát thị giác); screen reader thật (chỉ kiểm `role`/`aria-*`).
- **Giới hạn phép đo:** “tràn ngang” tính ở `documentElement/body`; bảng cuộn trong container được ghi riêng (§2),
  nên 0 tràn trang **không** đồng nghĩa nội dung không bị cắt.
- **Giới hạn phép đo:** nhãn active nav chứa hậu tố badge số (`Đơn hàng & điều phối3`); đã chuẩn hoá trước khi so sánh.

---

## 8. Bằng chứng

```
docs/tasks/admin-ux-audit/
├── QA.md
└── evidence/
    ├── admin-matrix.json          # 57 bản ghi: 48 combo + 9 subrole (+ cấu hình đo)
    ├── admin-targeted.json        # 3 pass targeted (dispatcher, partners, quote-calc, products,
    │                              #   designers, customers, samePanel, aliases, subroles, keyboard, mobile)
    ├── 01-orders-dispatcher-assigned-labeled-unassigned-1440.png
    ├── 02-orders-detail-confirm-refund-qc-readonly-1440.png
    ├── 03-partners-default-tab-partners-db-1440.png
    ├── 04-partners-workshops-tab-reachable-1440.png
    ├── 05-quote-calc-no-price-missing-tab1-1440.png
    ├── 06-pricing-legacy-fields-disabled-empty-1440.png
    ├── 07-products-table-horizontal-scroll-390.png
    ├── 08-mobile-nav-drawer-390.png
    ├── 09-designers-pending-no-approve-action-1440.png
    ├── 10-subrole-403-catalog-pricing-390.png
    ├── 11-customers-kyc-one-click-approve-1440.png
    └── scripts/                   # script Playwright dùng lại (mock, không DB)
```

### Chạy lại

```bash
VITE_MOCK_MARKETPLACE=true npx vite --port 3075 --host 127.0.0.1
cd docs/tasks/admin-ux-audit/evidence/scripts
BASE=http://127.0.0.1:3075 node a4-matrix.mjs      # -> a4-admin-matrix.json
BASE=http://127.0.0.1:3075 node a4-targeted.mjs    # pass 1
BASE=http://127.0.0.1:3075 node a4-targeted2.mjs   # pass 2
BASE=http://127.0.0.1:3075 node a4-targeted3.mjs   # pass 3
```

Script cần `playwright-core` + Chromium 1254 (dùng `executablePath` trong script); mặc định xuất ra `/tmp/opencode`.
