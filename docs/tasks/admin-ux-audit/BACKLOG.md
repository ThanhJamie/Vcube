<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->
> **Snapshot lịch sử (audit Admin 2026-11-16/17).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Kế hoạch hiện hành: [W0](../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md). Không sửa số đo lịch sử.

# BACKLOG — admin `/admin` (P0 → P1 → P2, slice đầu tiên)

<!-- doc-meta: status=draft; verified=2026-11-17; owner=vcube-admin-ux; scope=plan-ready backlog (no source/DB change) -->

- **Đầu vào:** `FINDINGS.md` (**120 unique: 4 P0 / 51 P1 / 65 P2**; 3 ID QA-only `IA-01`, `UX-01`, `UX-02`) ·
  `IA-TARGET.md` (5 nhóm / 12 mục) · `INVENTORY.md` §5 · `QA.md` (A4 PASS, 13 row).
- **QA đã xác nhận runtime:** MC-01 (P0-03), DP-01 (P0-04), G1-ORD-01 (P0-05), G3-IA-01 (P0-06), G1-CUS-02/03 (P0-07).
  **Chưa** xác nhận: P0-01/P0-02 (toast/lỗi tải) — mock không tạo được lỗi ghi/đọc.
- **Không** sửa source/DB, không thêm dependency, không migration. Mọi dòng P0/P1 dưới đây chạy trên bảng/cột/RPC
  **đã có** (22 finding `data-now` + 91 `UI-only`).
- **Không claim gate code.** Lint/build/test:unit/check chưa chạy trong đợt viết doc; browser mock đã đo (**QA PASS**)
  và là baseline “không hồi quy” cho từng slice.
- Effort: **S** ≤ 0,5 ngày · **M** 1–2 ngày · **L** > 2 ngày (1 người, có review).

---

## 0. Thứ tự thi công

1. **P0 slice** (§5) — 7 việc, sửa sai dữ liệu/sai tiền trước mọi tính năng mới.
2. **P0 còn lại** (§1, sau khi slice xanh) — confirm/scope/placeholder/nhãn.
3. **P1 data-now** (§2) — nối dữ liệu đã có (không cột mới).
4. **IA merge** — 1 gói "nav + gỡ sub-tab trùng" (IA-TARGET R9), làm **sau** khi stock-write an toàn (R3).
5. **P2 DB-later** (§3) — chỉ khi owner mở phase schema riêng.

---

## 1. P0 — không đổi DB (must-fix trước feature polish)

Gồm 4 P0 thật + 19 finding P1 + 1 P2 (MC-22) cùng mức thiệt hại (sai dữ liệu/sai tiền/mất dữ liệu), gom thành 10 work item.

| ID | Findings | Việc | Acceptance (đo được) | Effort | Phụ thuộc |
|---|---|---|---|---|---|
| **P0-01** | PP-01, PP-02, MC-04, MC-05, G3-UX-02, PP-03 | Hợp đồng ghi: handler trả `Promise<WriteResult>`, **không** tự toast khi fail, không nuốt lỗi; panel chỉ toast khi `success`, giữ modal/giữ form khi lỗi | Ép DB fail (spy `dbService.*` trả `success:false`) trên 5 bề mặt products/materials/accessories/printers/partners: **0** toast thành công, **1** toast lỗi, state không đổi, modal mở; 1 hành động = 1 toast | M | `useCatalogData.ts:45-46,422-470` phải đổi signature (gọi ở `AppRoutes`/`AdminDashboardView`) |
| **P0-02** | G1-CUS-01, G3-UX-03, G3-UX-05, G3-UX-13, G1-OVW-04 | Lỗi tải ≠ rỗng: truyền `loading/error` đã có xuống 5 bề mặt; error ⇒ banner + "Thử lại"; empty chỉ khi `loaded && rỗng`; KPI `—` khi chưa tải | Force fetch reject: 5/5 hiện banner+retry, **0** chuỗi "chưa có …" , **0** KPI `0 ₫/0 món`; happy path không đổi | M | `useCatalogData` đã có cờ; không cần service mới |
| **P0-03** | MC-01 | Estimator đọc `pricing_global_settings` (điện/nhân công/phí nền tảng), bỏ 3 mục khỏi `unavailableInputs`; 3 ô "đã ngừng dùng" ghi rõ nguồn | Với global settings đã cấu hình: `quote-calc` render 8 lớp chi phí + 3 chỉ số (không còn "thiếu đơn giá điện…"); sửa VAT/điện ở mục 0 ⇒ số báo giá đổi | M | Probe `pricing_global_settings` (**UNKNOWN** — INVENTORY §5 #11) trước khi lịch |
| **P0-04** | DP-01 | Thêm action Duyệt/Từ chối (`verified_status`), lý do bắt buộc khi từ chối, chip "Chờ duyệt" | `Pending → Verified/Suspended` ghi DB, reload còn; reject không lý do bị chặn; filter "Chờ duyệt" trả đúng tập | S | Giá trị enum `verified_status` (**UNKNOWN**) — chỉ dùng giá trị đã thấy trong DB |
| **P0-05** | G1-ORD-01, G1-ORD-04 | Dispatcher: nhãn theo `assignedWorkshopId` (hoặc lọc mặc định đơn chưa gán); metric đổi nhãn "Đơn đang in", bỏ đơn vị "jobs/máy in" | **0** thẻ "Chưa phân bổ" mang `assigned_workshop_id`; lọc mặc định chỉ đơn chưa gán; 3 badge metric cùng đơn vị "đơn" | S | — |
| **P0-06** | G3-IA-01 | Đường vào hàng đợi duyệt xưởng từ nav (tab mặc định hoặc mục/tab riêng theo quyết định R2) | Từ sidebar tới được danh sách `workshop_profiles` chờ duyệt ≤ 1 click; alias `workshops` vẫn sống | S | **Owner decision Q-R2** |
| **P0-07** | G1-CUS-03, G1-CUS-02, G3-UX-01 | Confirm trước 3 thao tác phá huỷ; lý do bắt buộc khi từ chối KYC; reset reason khi đổi hồ sơ | Bấm ra khỏi dialog = **0** ghi DB; NDA revoke nêu rõ mất `nda_signed_at`; 3/3 có confirm | S | — |
| **P0-08** | MC-06 | Đổi phạm vi nút lưu (nhãn "Lưu công thức") hoặc 1 nút lưu cả 2 kho và chỉ hiện ở tab Công thức | Không còn nút hứa "toàn bộ" khi chỉ lưu 1 kho; sửa mục 0 rồi bấm không mất dữ liệu | S | — |
| **P0-09** | MC-08, MC-11 | SEO: nối `robots` vào `SEOHead` **hoặc** bỏ công tắc + ghi rõ; xoá toàn bộ chuỗi SERP/social bịa | `grep` 0 chuỗi bịa ("VCUBE Việt Nam", "› quote ›", "vcube.vn"); robots: 1 trong 2 — có hiệu lực hoặc không còn điều khiển | S | — |
| **P0-10** | MC-02, MC-22 | Storefront/SEO: chặn Lưu tới khi `loaded`, banner khi lỗi; mock ⇒ banner DEMO + ẩn nút Lưu (pattern `AdminSettingsPanel`) | Save bị disable khi chưa load; lỗi đọc ⇒ banner+retry; mock 0 nút Lưu bấm được | M | — |

**Cùng pattern nhưng ngoài P0 slice — đã có dòng riêng ở §2:** G1-CUS-04 (P1-14), PP-04 (P1-15), MC-12 (P1-16).

---

## 2. P1 — data-now + UI-only (bảng/service đã có, không cột mới)

| ID | Findings | Việc | Acceptance | Source ambiguity (cần chốt) | Effort |
|---|---|---|---|---|---|
| P1-01 | G1-ORD-02, G1-ORD-03 | Trạm điều phối lấy từ `workshop_partners` (đã fetch) hoặc bỏ khối gợi ý + tab đội máy | Select trạm có ≥1 option khi có ≥1 đối tác; không còn khối "gợi ý" luôn rỗng | `workshop_profiles` (trạm có tài khoản) vs `workshop_partners` (đối tác) — chỉ `profiles` có `partner_id` | M |
| P1-02 | G1-ORD-06 | Cảnh báo/chặn khi `amount ≠ total`, hiện chênh lệch trước khi xác nhận PAID | Nhập thiếu ⇒ chặn hoặc hiện "thiếu X ₫" + lý do bắt buộc | Server có kiểm amount không = **UNKNOWN** (INVENTORY §5 #13) | S |
| P1-03 | DP-02 | Khối "Nhận tiền" read-only khi mở modal designer (gọi `admin_get_designer_payout`) | Admin thấy bank/MST; `catalog` không thấy (nếu RPC chặn) | RPC trả cột nào + ai được đọc | S |
| P1-04 | PP-05 | Filter trạng thái + chip "Chờ duyệt"; badge sidebar đếm "chờ duyệt/xuất bản" | Lọc 1 click ra đúng tập; badge ≠ tổng catalog; badge `null` khi chưa có nguồn | `status` lowercase DB vs nhãn; nguồn badge (prop App vs panel) | S |
| P1-05 | PP-08 | Khối "Tệp số" read-only (đếm asset, format, size, link) trong modal sửa | Thấy được vì sao publish bị chặn; không upload/version | `digital_assets` vs `cadFormat/fileSizeBytes` trong type | M |
| P1-06 | PP-09 | Picker designer từ `designer_profiles` thay ô UUID | Không còn nhập UUID tay; hiển thị tên + id | — | S |
| P1-07 | G3-UX-06 | Giá trị tồn = `costPerKg/1000 × spoolWeightGrams × cuộn`; thiếu ⇒ `—` | KPI khớp tính tay 1 dòng; không còn giá trị suy từ thiếu khối lượng | Cột khối lượng cuộn có thật trong `materials`? (inventory chỉ thấy `spoolWeight` trong form) | S |
| P1-08 | G3-UX-11 | Chặn toggle "Đang Dùng" khi tồn 0 + giải thích (UI-only); tách `is_active` = DB-later | Toggle không còn nhảy lùi im lặng | Có `is_active` không? nếu không ⇒ chỉ làm nhánh chặn | S |
| P1-09 | G3-FEAT-01 | Cột "Hồ sơ xưởng" trong bảng đối tác + set `partner_id` khi tạo xưởng | Đối tác đã onboard hiện link; không tạo trùng | `partner_id` nullable; workshop tạo từ admin set được? | M |
| P1-10 | G3-FEAT-03 | Tab "Máy của xưởng" đọc `workshop_machines` theo `workshop_id` | Nút "Xem Đội Máy" mở đúng máy của xưởng, không mở `printer_fleet` | Policy admin trên `workshop_machines` (inventory: có) | M |
| P1-11 | G3-FEAT-04 | Modal sửa/xoá xưởng ghi `workshop_profiles` (cột an toàn) | Sửa địa chỉ/giá lưu DB, reload còn; xoá có confirm | Trigger chống sửa cột đặc quyền (`20261010_harden_rls.sql`) — chỉ cột cho phép | M |
| P1-12 | G3-FEAT-06 | Chỉ bắt `name`; ô số thiếu ⇒ cảnh báo (không chặn) + `—` trong tính giá | Tạo được vật liệu "chưa khai"; không ép nhập số giả | Engine cần tối thiểu field nào để không crash? | M |
| P1-13 | G3-FEAT-08 | Ghi đủ cột form đối tác hoặc bỏ field không ghi; đổi nhãn theo cột thật | Mọi field sửa được đều reload còn; nhãn "máy" không trỏ `active_jobs_count` | `activePrintersCount → active_jobs_count` là bug mapper hay cố ý? | S |
| P1-14 | G1-CUS-04 | Tab NDA dùng `filteredCustomers` (hoặc ghi rõ "chưa lọc" cạnh bảng) | Gõ search/lọc loại trên tab NDA ⇒ số dòng đổi đúng; 0 nhãn "đang lọc" sai | — | S |
| P1-15 | PP-04 | `isSaving` quanh `await` tạo listing: disable nút + chặn submit lần 2 | Double-click "Tạo sản phẩm" ⇒ **1** bản ghi, 1 toast; nút disabled tới khi xong | — | S |
| P1-16 | MC-12 | `isSaved`/dirty + nhãn "Chưa lưu" + chặn rời khi `keepAlive:false` (bỏ 27 ô công thức) | Sửa 1 ô công thức rồi rời mục ⇒ có confirm/banner; không mất form im lặng | — | M |

**P2 data-now (cùng bảng — gộp vào việc P1 khi chạm file):** G1-ORD-08 (một nguồn badge/panel) · G3-UX-07 (tổng phụ kiện `null`) · G3-FEAT-07 phần client (check trùng SKU) · G3-FEAT-09 (3 ô nullable khổ in/model/nozzle).

**P2 UI-only mới từ QA (không chặn slice):** **IA-01** bỏ placeholder “Đối soát” (gói IA) · **UX-01** target ≥44px cho
chip/tab ở 390 (32 phần tử 31–34px) · **UX-02** sticky cột “Thao tác” + column visibility cho 4 bảng vẫn cuộn ở 1440.

---

## 3. P2 — DB-later (không thiết kế schema ở đây)

| Chủ đề | Findings | Vì sao cần DB | Owner mở phase riêng khi |
|---|---|---|---|
| Đối soát / settlement / chi trả | (không có màn — placeholder đã bỏ khỏi nav) · G1-CUS-09 | Cần kỳ đối soát + ledger + trạng thái chi trả | Có owner tài chính + câu hỏi "đối soát cái gì" được trả lời |
| Role nội bộ + RLS thật | MC-14, G1-OVW-08, MC-17 (đọc audit) | `user_profiles.role` mở rộng + policy theo hành động | Sau khi UI gate (section,tab) xong |
| Support / case / SLA | (IA-06, không lên nav) | Bảng case + RLS + RPC | Có quy trình CSKH thật |
| Audit domain | PP-17, MC-15, G3-DB-01 | Bảng audit chung + trigger cho order/payment/publish/payout/tồn | Trước khi hứa "nhật ký mọi thay đổi" |
| CMS version / reports | MC-02/MC-03 (1 nguồn liên hệ), export lớn | Version `site_content`, bảng danh mục, báo cáo | Sau khi hết lỗi ghi đè UI |
| Hoá đơn / phí nền tảng | MC-01 (phần phí), G3-DB-01 | Contract phí + invoice | PO chốt royalty-in + phí |
| QC đơn / gán máy / hoàn một phần | G1-ORD-05, G1-ORD-11 | `order_qc`, `assigned_printer_id` có nghĩa, refund một phần | Có model vận hành |
| Realtime/version kho | MC-25 | 3 bảng không realtime, ghi theo toàn danh sách | Trước khi >1 admin sửa danh mục |
| PII trong audit | MC-17 | Redact/encrypt ở tầng ghi + retention | Trước khi audit mở rộng |

**Không làm trong phase này:** migration, RLS, RPC, Stripe/thanh toán thật, redesign v4 (PLAN §1).

---

## 4. Feature add / merge / remove theo 12 mục nav đích

Chỉ liệt kê khi inventory có gap; không thêm mục nav mới (IA-TARGET: **0 thêm**).

| Nav đích | Giữ | Thêm (có gap) | Bớt / Remove | Finding |
|---|---|---|---|---|
| Tổng quan | 4 queue + StatCard | Tuổi backlog + 1–2 mã đơn/card; retry; alert mang `orderId` | Ẩn/scope chọn kỳ khi không áp cho queue | G1-OVW-01..04, G1-OVW-07 |
| Đơn hàng & điều phối | Kanban + Danh sách | Filter/saved view vào URL; bulk phân bổ (P2) | "Trạm xưởng & đội máy" + khối "Gợi ý điều phối" (store rỗng) | G1-ORD-01..04, 10, 11, 12 |
| Khách hàng | B2B/B2C + NDA + KYC | Bulk duyệt KYC/ghi NDA + export | Tab RFQ disabled, 2 KPI luôn `—`, 3 cột không có trong schema | G1-CUS-01..08 |
| Nhà thiết kế | Hồ sơ + modal hoa hồng | Duyệt/Từ chối; khối "Nhận tiền"; link "Sản phẩm của tác giả" | 4/6 KPI; "Thăng Hạng Nhanh"; khối bank đã drop; **giữ 3 tab** `designers`/`withdrawals`/`analytics` (IA-TARGET §3.4) — bỏ `withdrawals`/gộp `analytics` chỉ là option của **Q11**, chưa chốt | DP-01..11, X-01 |
| Sản phẩm & catalog | Bảng + editor | Filter trạng thái + chip "Chờ duyệt"; lưu nháp không cần ảnh; khối tệp số; designer picker; bulk (P2) | Hard delete mặc định (→ lưu trữ); empty state sai nguyên nhân | PP-01..18 |
| Đối tác & máy in (gộp) | 2 tab: Đối tác / Máy in | Cột "Hồ sơ xưởng"; tab "Máy của xưởng"; bulk duyệt + tuổi chờ; 3 ô máy | Editor máy in ở pricing; tab "Tồn Kho Nhựa" RAM; field form không lưu; prefill FDM/SLA | G3-UX-01,02,03,15,17,20, G3-FEAT-01..04, 08, 09, MC-04, G3-IA-01 |
| Kho vận (gộp) | 3 tab: Nhựa & Resin / Phụ kiện / Tồn kho & kệ | Loading/error + retry; ± tồn 1 dòng + hoàn tác; search/filter danh mục; export sắp hết | Sub-tab kho trong pricing; tab "Tồn Kho Nhựa"; InfoTip "quoting dùng tồn" | MC-05, G3-UX-05..14, 16, G3-FEAT-05..07 |
| Giá & báo giá (gộp) | 2 tab: Công thức / Báo giá | Dirty state + "Chưa lưu"; nguồn số trong estimator | 4 sub-tab trùng (materials/machines/accessories/inventory); nút "Lưu toàn bộ" sai phạm vi | MC-01, 06, 07, 12, 20, 21, 24, 25 |
| Trang chủ & nội dung | 6 tab form + preview | Chặn Lưu tới khi loaded; validate URL/length; mock ẩn Lưu | Lưu full-object trên default (sau fix) | MC-02, 19, 22 |
| SEO | 4 tab | (không thêm) — chỉ sửa/hiển thị số thật | SERP/social bịa; robots không consumer; JSON-LD không consumer (nối hoặc ẩn) | MC-08..11 |
| Cài đặt hệ thống | 2 cột | Nhãn "Chưa lưu" + disable Lưu; format `updatedAt` | — | MC-18, MC-03 |
| Nhật ký thay đổi **cấu hình** | Bảng + modal | Filter ngày + người đổi | Nhãn "mọi thay đổi" (hứa quá phạm vi) | MC-15, 16, 17 |

**Ghi chú IA:** gộp chỉ có nghĩa nếu **gỡ sub-tab trùng** trong cùng gói (IA-TARGET R9); stock-write an toàn
(± tồn có confirm/undo) phải xong **trước** khi gộp kho (R3). Search nav phải khớp cả nhãn tab ("nhựa", "máy in",
"báo giá") trước khi gộp (R5).

---

## 5. First implementation slice (7 việc, lên lịch ngay)

Thứ tự theo rủi ro/effort. Tất cả `UI-only` hoặc `data-now`; **không** migration.

| # | Slice | Findings | Kết quả mong đợi | Đo (acceptance) |
|---|---|---|---|---|
| S1 | **Toast truth — sản phẩm** | PP-01, PP-02, PP-03 | Không còn "đã lưu/đã xoá" khi DB từ chối; 1 toast/hành động | Spy `saveProduct/deleteProduct` fail: 0 toast xanh, 1 toast đỏ, danh sách không đổi, modal mở; happy path 1 toast |
| S2 | **Toast truth — danh mục & máy in** | MC-05, MC-04, G3-UX-02 | Cùng hợp đồng; editor `printer_fleet` còn **1** | Fail spy trên 3 handler: 0 toast xanh, state không đổi; `grep` chỉ còn 1 call site `savePrinter` từ UI |
| S3 | **Lỗi ≠ rỗng** | G1-CUS-01, G3-UX-03, G3-UX-05, G3-UX-13, G1-OVW-04 | 5 bề mặt có banner + "Thử lại"; `0`/`—` đúng nghĩa | Force reject fetch: 5/5 banner+retry, 0 chuỗi empty, 0 KPI `0 ₫/0 món`; happy path không đổi |
| S4 | **Dispatcher nói thật** | G1-ORD-01, G1-ORD-04 | Nhãn theo xưởng đã gán; metric cùng đơn vị | Seed 1 đơn đã gán: 0 thẻ "Chưa phân bổ" sai; lọc mặc định chỉ đơn chưa gán; 3 badge đơn vị "đơn" |
| S5 | **Đường vào duyệt xưởng** | G3-IA-01 | Từ nav tới hàng đợi `workshop_profiles` ≤ 1 click, alias `workshops` còn sống | Click sidebar → thấy danh sách chờ duyệt; back/forward + `?tab` giữ tab; 0 link chết |
| S6 | **Input báo giá** | MC-01 | `quote-calc` ra số khi global settings đủ | Điền đủ mục 0 ⇒ 8 lớp chi phí + 3 chỉ số; danh sách thiếu không còn điện/nhân công/phí nền tảng |
| S7 | **Duyệt designer** | DP-01 | `Pending` xử lý được, có vết | Duyệt/từ chối → reload còn; từ chối thiếu lý do bị chặn; chip "Chờ duyệt" đúng |

**Gate cho cả slice (PLAN §7 / AGENTS "Definition of done"):** `npm run lint` · `build` · `test:unit` · `check`
không hồi quy baseline; browser mock **390/768/1440** đi 12 mục + 4 alias mẫu, **0 pageerror, 0 tràn ngang**;
ghi rõ NOT RUN cho live auth/DB. Không commit trong đợt audit — Lead commit theo phase.

**Evidence đã có (QA A4, `QA.md`):** S4 — dispatcher in “Chưa phân bổ” cho đơn đã gán (`01-…png`, counter 2≠3 card).
S5 — `/admin/partners` mặc định tab DB, danh sách duyệt không có đường từ sidebar (`03/04-…png`).
S6 — `quote-calc` điền đủ 4 ô vẫn toàn `—`, nút sao chép vẫn bật (`05/06-…png`).
S7 — designers “Chờ duyệt” chỉ có “Cấu Hình” (`09-…png`). S1–S3 cần **force-fail test** (mock không có DB từ chối).
Matrix nền: 48/48 combo, 7/7 alias, 0 pageerror — dùng làm baseline “không hồi quy” cho cả slice.

---

## 6. Rủi ro / UNKNOWN / quyết định cần owner

### 6.1 Rủi ro thi công (từ IA-TARGET §8 + mới)

| ID | Rủi ro | Giảm thiểu |
|---|---|---|
| R1 | Alias→tab map sai ⇒ mở **sai editor** cùng màn (Nhựa vs Phụ kiện, Công thức vs Báo giá) | 1 hằng map + test từng alias; `?tab` lạ ⇒ tab mặc định **và** hiện tab đang mở |
| **R2** | `workshop_profiles` (duyệt/đình chỉ xưởng) **không có tab** trong 12 mục đích (IA-TARGET chỉ cho partners 2 tab) ⇒ hàng đợi duyệt mất nhà | Owner chốt: tab thứ 3 "Xưởng chờ duyệt" **hoặc** card queue trên Tổng quan; không tự thêm mục nav |
| R3 | Gộp kho khi ± tồn chưa confirm/undo ⇒ bấm nhầm nhiều hơn | Làm P0-02/P1-07/P1-08 + confirm ± tồn **trước** gộp; nếu chưa, hoãn gộp kho |
| R4 | Mất nhãn nguồn (catalog vs xưởng) khi gộp | Nhãn tab nêu nguồn; panel không tự đặt banner (G3-IA-04) |
| R5 | Nav search không tìm được "nhựa"/"máy in"/"báo giá" sau gộp | Search khớp cả nhãn tab trước khi gộp |
| R6 | `h1` = nhãn khu ⇒ SR mất ngữ cảnh tab | Tab heading là `h2`; test heading outline |
| R7 | Bỏ badge số máy in bị đọc là "mất dữ liệu" | Giữ badge low-stock; release note "đếm máy không phải việc" |
| R8 | Xoá placeholder ⇒ khu "Tiền & đối soát" trống, dễ thêm lại dưới dạng KPI | Đổi tên nhóm "Vận hành & định giá"; DB-later ghi §3 |
| R9 | Gộp nav mà không gỡ sub-tab ⇒ vẫn 5 đường vào 1 panel | 1 gói; gỡ sub-tab là điều kiện hoàn thành |

### 6.2 UNKNOWN chặn lịch (từ INVENTORY §5 — phải probe trước khi estimate cứng)

1. `pricing_global_settings` có legacy value hay null ⇒ MC-01 có chặn production thật không (#11) — **chặn P0-03**.
2. `designer_profiles.verified_status` có CHECK/enum gì; `royalty_percent` 5–25 (#15) — **chặn P0-04**.
3. `confirmManualPayment` server có so `amount` với tổng (#13) — đổi mức fix của P1-02.
4. Ai đọc được `setting_audit` (#17) — mức PII của MC-17.
5. Policy publish/delete products + `fn_asset_sold` (#16) — PP-07 archive-first có đủ an toàn không.
6. RLS live cho 9 nhóm bảng (#12) — mọi acceptance "reload còn" chỉ đúng khi RLS cho admin.
7. Browser 390/768/1440 (#1–9) — **đã đo ở mock (QA PASS)**; còn NOT RUN: loading/error/empty nguồn rỗng,
   toast sau commit, refund gate live, contrast, screen reader. Xem `AUDIT-REPORT.md` §9.

### 6.3 Quyết định owner (IA-TARGET §10 + mới)

| # | Câu hỏi | Ảnh hưởng |
|---|---|---|
| Q1 | Gộp Kho vận + gate theo **tab** (cho `catalog` 2 tab danh mục) hay giữ `materials`/`hardware` là mục riêng? | 12 ↔ 13 mục; R2 |
| Q2 | Canonical Kho vận: `/admin/inventory` hay `/admin/materials`? | Bookmark + link sidebar |
| Q3 | Alias: render tại chỗ (khuyến nghị) hay `redirect replace`? | Back/forward, analytics |
| Q4 | "Đối tác & máy in": nhãn/tab như đề xuất; bỏ badge `printers.length`? | Nav + badge |
| Q5 | Trang chủ + SEO: giữ 2 mục hay gộp 1 mục 2 tab? | 12 ↔ 11 mục, tab lồng tab |
| Q6 | Nhật ký: nhãn "Nhật ký thay đổi cấu hình" hay giữ nhãn cũ + ghi phạm vi trong panel? | Nav/breadcrumb/h1 |
| Q7 | Gộp nav + gỡ sub-tab **cùng đợt** hay tách? | R9 — tách thì IA đích không đạt |
| **Q8** | Hàng đợi duyệt `workshop_profiles` ở đâu (R2)? | S5 + P0-06 |
| **Q9** | `activePrintersCount → active_jobs_count`: sửa UI theo cột thật hay đổi mapper? | P1-13 |
| **Q10** | MC-17: redact PII ở tầng ghi ngay (DB-later sớm) hay chấp nhận UI-only tới phase schema? | Rủi ro PII |
| **Q11** | Gộp tab Designers hay giữ 3 tab `designers`/`withdrawals`/`analytics`? (mặc định IA-TARGET: giữ 3) | §3.4 tab-in-URL + DP-06 |
