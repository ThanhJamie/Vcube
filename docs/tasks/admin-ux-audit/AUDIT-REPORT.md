<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->
> **Snapshot lịch sử (audit Admin 2026-11-16/17).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Kế hoạch hiện hành: [W0](../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md). Không sửa số đo lịch sử.

# AUDIT-REPORT — Admin UI/UX & feature audit (`/admin`)

<!-- doc-meta: status=draft; verified=2026-11-17; owner=vcube-admin-ux; scope=A5 synthesis + QA reconciliation (read-only) -->

- **Baseline:** HEAD `261d429` + working tree dirty (2026-11-17). Audit **read-only**: không sửa source/DB, không commit.
- **Nhãn:** **FACT ✔** = đọc trực tiếp source / đo browser hôm nay · **INFERENCE** = suy từ doc/source, chưa chạy ·
  **NOT RUN** = chưa đo. **Browser mock không phải bằng chứng runtime của live.**
- **Nguồn:** `PLAN.md`, `INVENTORY.md` (+`inventory/01..04`), `IA-TARGET.md`, `FINDINGS.md`, `BACKLOG.md`, `QA.md`,
  `AUDIT-LEDGER.md`, `docs/po/marketplace/ADMIN-IA-REVISION.md`.

---

## 1. Executive summary

Audit toàn bộ console `/admin` ở baseline `261d429`: **17 dòng nav = 16 route canonical + 1 mục disabled**
(“Đối soát (sắp có)”, không route/panel), **7 alias**, 23 chuỗi `section`, và browser mock **390/768/1440**
(48 combo route×viewport + 9 ca subrole). Read-only: không chạm source/DB/RLS.

**120 finding inventory → 117 sau dedupe → 120 unique** sau 3 ID QA-only. Cuối: **4 P0 / 51 P1 / 65 P2**;
**91 UI-only / 22 data-now / 7 DB-later**. QA matrix **PASS**: 0 pageerror, 0 console error, 0 tràn trang,
7/7 alias, 0 lệch nhãn nav↔breadcrumb↔h1.

Rủi ro lớn nhất:

1. **UI báo thành công khi ghi thất bại** — PP-01/PP-02 (P0), MC-04, MC-05, G3-UX-02.
2. **Báo giá dự toán không bao giờ ra số** — estimator đọc 3 ô legacy thay vì `pricing_global_settings`:
   MC-01 (P0); QA điền đủ 4 ô tự nhập vẫn toàn `—`.
3. **Hồ sơ designer `Pending` kẹt vĩnh viễn** — không action duyệt/từ chối: DP-01 (P0).
4. **Lỗi tải hiện thành rỗng** ở 5 bề mặt ⇒ bỏ sót việc.
5. **Hàng đợi duyệt `workshop_profiles` không có nhà**: G3-IA-01 / quyết định Q8.
6. **Phá huỷ 1 click** (thu hồi NDA, duyệt KYC, đình chỉ xưởng, lùi nấc).

**IA đích:** 5 nhóm / **12 mục** — 3 gộp, 1 xoá placeholder, 1 đổi nhãn audit-log, **0 thêm**, giữ toàn bộ deep-link.
**Khuyến nghị:** owner chốt 11 quyết định (§7) rồi thi công **first slice 7 việc** (§6) trước mọi feature mới;
IA merge làm một gói với “gỡ sub-tab trùng”; 7 finding DB-later để ngoài phase.

---

## 2. Final counts

### 2.1 Coverage

| Hạng mục | Số | Ghi chú |
|---|---:|---|
| Dòng nav | **17** | 16 bấm được + 1 `disabled` (`ADMIN_NAV_PLACEHOLDER_ID='money-coming-soon'`) |
| Route canonical đo runtime | **16** | 48 combo = 16 × 390/768/1440 |
| Alias phải sống | **7/7** | `queue`, `workshops`, `customers`, `pricing-engine`, `pricing-setup`, `cost-rules`, `group0-overview` |
| Chuỗi `section` hợp lệ sau IA đích | **23** | 16 canonical + 7 alias; 4 mục gộp thành alias→tab |
| Ca subrole mock | **9 combo** | 3 ca × 3 viewport (`catalog→pricing`, `finance→orders`, `ops→users`) + 2 ca bổ sung đo riêng (`support→designers`, `catalog→materials`) |
| Bằng chứng browser | **11 PNG + 2 JSON** | `evidence/admin-matrix.json` (57 bản ghi), `admin-targeted.json` |

### 2.2 Findings — trước / sau QA

| Bước | Findings | P0 | P1 | P2 | UI-only | data-now | DB-later |
|---|---:|---:|---:|---:|---:|---:|---:|
| Inventory 4 file (thô) | 120 | 4 | 54 | 62 | 91 | 22 | 7 |
| Sau dedupe 3 cặp root-cause | **117** | 4 | 51 | 62 | 88 | 22 | 7 |
| + 3 ID QA-only (`IA-01`, `UX-01`, `UX-02`) | **120** | **4** | **51** | **65** | **91** | **22** | **7** |

> 120 → 117 → 120 là **trùng số ngẫu nhiên**: 3 dòng bị gộp (`G3-UX-04`, `G3-IA-03`, `G3-IA-02`), 3 dòng mới từ QA.
> Không double-count: mỗi QA row hoặc map vào ID có sẵn, hoặc thành ID mới (§3).

**4 P0 (đều `data-now`, không cần schema mới):** DP-01 · PP-01 · PP-02 · MC-01.

### 2.3 Claim confirmed / refuted

| Tập claim | Số | Kết quả |
|---|---:|---|
| QA §6 đối chiếu inventory | 13 | **12 XÁC NHẬN · 1 BÁC BỎ** (bảng subrole của inventory 01 §0) |
| QA-A4 row → register | 13 | **10 row trùng** (phủ 12 ID có sẵn) · **3 row mới** · 0 refuted |
| Claim QA không kết luận được | — | toast sau commit, loading/error, live refund gate, contrast, screen reader (§9) |

---

## 3. Reconcile QA với FINDINGS

13 dòng `QA-A4-*` đã map 1-1 vào register; **không dòng nào bị bỏ sót**:

| QA | Sev | Register ID | QA thêm/chốt được gì |
|---|---|---|---|
| QA-A4-01 | P0 | **MC-01** (trùng) | Đo được: 4 ô tự nhập đủ vẫn thiếu “Đơn giá điện / lương KTV / phí Platform (tab 1)” vì 3 ô đó disabled + rỗng; mọi kết quả `—`; **nút sao chép vẫn bật** ⇒ copy bản toàn `—`. |
| QA-A4-02 | P1 | **G1-ORD-01** (trùng) | `demo-order-03` **đã gán** “Xưởng in A” mà card vẫn in badge cứng “Chưa phân bổ”; counter “2 đơn chưa phân bổ” ≠ **3** card. |
| QA-A4-03 | P1 | **G3-IA-01** (trùng) | `/admin/partners` mở tab **“Đối Tác (DB)”**; danh sách duyệt **tới được** qua tab “Danh Sách Xưởng” (2 xưởng, 0 chờ duyệt) nhưng **không có đường từ sidebar**. |
| QA-A4-04 | P0 | **DP-01** (trùng) | Lọc “Chờ duyệt” chỉ còn action “Cấu Hình”; không có Duyệt/Từ chối/Đình chỉ. |
| QA-A4-05 | P1 | **G1-CUS-02 + G1-CUS-03** (1 row ↔ 2 ID) | Duyệt KYC 1 click không ConfirmDialog; “Thu Hồi NDA” cũng không confirm. |
| QA-A4-06 | P1 | **PP-05** (trùng) | Badge sidebar = **7** (tổng) trong khi chỉ **1** `under review`; không chip “Chờ duyệt”. |
| QA-A4-07 | P1 | **MC-13** (trùng; chạm MC-12/DP-06/G3-IA-05) | Cùng `PricingConfigPanel` cho 4 mục nav; h2 + banner trùng; **0/5 route có `?tab=`**; breadcrumb nhóm khác nhau. |
| QA-A4-08 | P1 | **MC-14** (trùng) | Runtime: `catalog` mở `/admin/materials` rồi tab 1 có **55 input + 2 nút “Lưu Toàn Bộ Cấu Hình” bật** ⇒ gate theo section, không theo tab. |
| QA-A4-09 | P2 | **PP-12 + MC-23** (trùng) | Số đo 390: products 1299/356 · partners 1217/354 · inventory 1205/354 · hardware 1360/356 · pricing 600/306; không có card mode. |
| QA-A4-10 | P2 | **UX-01 (mới)** | **32** nút/chip cao 31–34px ở 390 trên 5 mục (chip kỳ Overview; tab Customers/Designers/Partners/Machines) — dưới 44px. |
| QA-A4-11 | P2 | **UX-02 (mới)** | 4 bảng **vẫn cuộn trong container ở 1440**: products 1283/1134 · hardware 1344/1134 · partners 1217/1132 · inventory 1205/1132; cột “Thao tác” bị cắt (nút Giảm tải/Sửa). Khác MC-23 (mobile) và PP-12 (mobile card). |
| QA-A4-12 | P2 | **G1-ORD-04** (trùng) | Nhãn “TỔNG ĐƠN HÀNG ĐỢI **3 jobs**” — tiếng Anh trong UI VI-only, cùng gốc trộn đơn vị `jobs/đơn/máy in`. |
| QA-A4-13 | P2 | **IA-01 (mới)** | Mục disabled vẫn chiếm dòng nav của `full`/`finance` (17 dòng, 16 dùng được) ⇒ dễ đọc thành “finance có màn đối soát”. |

**Final unique = 120.** QA-only IDs (đã thêm vào `FINDINGS.md` §1.1/§1.14):

- **IA-01** P2 UI-only — mục nav disabled chiếm chỗ, không route/không panel. Sửa: xoá khỏi nav (cùng quyết định IA).
- **UX-01** P2 UI-only — 32 target < 44px ở 390. Sửa: `min-h-11` cho chip/tab mobile.
- **UX-02** P2 UI-only — bảng cuộn ở 1440, cột thao tác bị cắt. Sửa: sticky action column + column visibility.

**Không double-count:** QA-A4-05 là 1 row nhưng phủ 2 finding (KYC, NDA) — giữ 2 ID vì fix khác bề mặt;
QA-A4-07 đã nằm trong MC-13 (không tách “0/5 route có `?tab=`” thành ID riêng, vì cùng root cause tab-in-URL).

---

## 4. Refuted / corrected

| # | Claim | Kết quả | Hệ quả |
|---|---|---|---|
| C1 | Inventory **01 §0**: `ops`=overview/orders, `catalog`=overview, `finance`=overview/orders | **BÁC BỎ** — runtime + `roles.ts:46-51` ✔: `ops`=overview/orders/**partners/machines/inventory**; `catalog`=overview/**products/designers/materials/hardware**; `finance`=overview/orders/**pricing/quote-calc/audit-log**; `support`=overview/orders/users. | `FINDINGS.md` MC-14 là bản đúng; inventory 01 §0 chỉ đúng trong phạm vi 3 mục của nó. Không đổi severity. |
| C2 | G1-ORD-05 “QC ghi RAM khiến tưởng đã ghi” | **Làm yếu**: runtime nút “Xác nhận QC Đạt” **disabled** + chú thích “admin chỉ đọc”. | Rủi ro còn lại là **dead handler** trong source (RAM state), không phải UI hứa ghi; giữ P2 DB-later cho model QC thật, fix UI = gỡ nhánh chết. |
| C3 | PP-18 “empty luôn nói lọc không khớp” | **Đúng một nửa**: nhánh lọc đúng (QA gõ `zzz-khong-ton-tai` → thông điệp lọc); nhánh **nguồn rỗng NOT RUN** (mock luôn có dữ liệu). | Giữ P2, chỉ sửa nhánh `products.length===0`; chưa có bằng chứng cho nhánh đó. |
| C4 | G1-ORD-07 “live bấm rồi mới biết bị chặn” | **Không contradiction, chỉ là INFERENCE**: mock đã **ẩn** nút hoàn tiền với đơn chưa trả (DEMO-ORD-0004); rule live **NOT RUN**. | Giữ P2; acceptance phải đo trên live/mock có rule `fullRefundGate`. |
| C5 | MC-23 “bảng cuộn ngang <768” (INFERENCE) | **FACT ở 390** (5 mục) **và mở rộng**: vẫn cuộn ở **1440** ⇒ tách **UX-02** cho desktop. | MC-23 giữ phạm vi mobile; UX-02 mới cho 1440. |
| C6 | QA “0 lệch nhãn” | **Đúng trong phạm vi đã đo** (nav↔breadcrumb↔h1, sau khi bỏ hậu tố badge). | Không phủ nhãn **tab/panel** — G3-IA-04 (4 cặp lệch) và MC-13 vẫn đứng. |
| C7 | Ledger ghi “P1 44? / P2 72?” | **Số cũ, đã reconcile**: 4/51/62 (sau dedupe) → 4/51/65 (sau QA). | Ledger cập nhật ở §10. |
| C8 | MC-22 pattern “Settings mock ẩn nút Lưu” | **XÁC NHẬN** runtime (banner DEMO + không render nút Lưu). | Dùng làm mẫu cho storefront/SEO (P0-10). |

Không có contradiction nào khác giữa 5 doc **sau fix wave 2026-11-17**: mâu thuẫn tab Designers (IA-TARGET 3 tab ↔ BACKLOG từng đề xuất bỏ `withdrawals`/gộp `analytics`) đã chuyển thành **Q11** và giữ 3 tab; 3 P1 `G1-CUS-04`/`PP-04`/`MC-12` đã bổ sung vào BACKLOG §2 (P1-14..16); `PP-17` còn **1 INFERENCE** nên INVENTORY ghi **119/120 + 1 INFERENCE**. Các “lệch” còn lại là **khác phạm vi đo** (mock vs live, nav vs tab nhãn).

---

## 5. IA target summary

**5 nhóm / 12 mục, 0 disabled, 0 thêm mới:**

| Nhóm | Mục |
|---|---|
| Tổng quan | Tổng quan |
| Đơn & khách | Đơn hàng & điều phối · Khách hàng |
| Designer & sản phẩm | Nhà thiết kế & bản quyền · Sản phẩm & catalog |
| Vận hành & định giá | Đối tác & máy in · Kho vận · Giá & báo giá |
| Nội dung & hệ thống | Trang chủ & nội dung · SEO · Cài đặt hệ thống · Nhật ký thay đổi **cấu hình** |

- **3 gộp:** `partners+machines` → “Đối tác & máy in” (2 tab) · `inventory+materials+hardware` → “Kho vận”
  (3 tab) · `pricing+quote-calc` → “Giá & báo giá” (2 tab). Gộp chỉ có nghĩa nếu **gỡ 4–5 sub-tab trùng** trong
  `PricingConfigPanel` (điều kiện hoàn thành, R9).
- **1 xoá:** placeholder “Đối soát (sắp có)” (IA-01). **1 đổi nhãn:** audit-log → “Nhật ký thay đổi cấu hình”
  (đúng phạm vi `setting_audit`).
- **Alias:** 7 alias cũ giữ nguyên hành vi render-tại-chỗ; **4 alias mới do gộp** (`machines`, `materials`,
  `hardware`, `quote-calc`) map → (canonical section, tab mặc định). 23/23 chuỗi `section` phải render.
- **Một nguồn nhãn:** `ADMIN_NAV_LAYOUT` mở rộng `tabs[]`; sidebar/breadcrumb/h1/tab cùng đọc một cấu trúc;
  nav search phải khớp nhãn tab (“nhựa”, “máy in”, “báo giá”) — nếu không, gộp làm khó tìm hơn (R5).
- **Subrole (mock):** gate theo **(section, tab)**; highlight canonical nhưng gate dùng alias gốc; live luôn `full`
  — không quảng cáo là phân quyền.
- **Q8 (owner decision):** `workshop_profiles` (duyệt/đình chỉ xưởng) **không có nhà** trong 12 mục đích
  (Đối tác & máy in chỉ 2 tab). Hai lựa chọn: tab thứ 3 “Xưởng chờ duyệt” **hoặc** card queue trên Tổng quan.
  Không tự thêm mục nav (giữ “0 thêm”). Đây là chặn của P0-06/S5.

---

## 6. First implementation slice (7 việc)

Tất cả `UI-only`/`data-now`, không migration. Đo bằng test/force-fail + browser mock; gate đầy đủ ở `BACKLOG.md` §5.

| # | Việc | Findings | Kết quả mong đợi | Đo (evidence) |
|---|---|---|---|---|
| S1 | Toast truth — sản phẩm | PP-01, PP-02, PP-03 | Không “đã lưu/đã xoá” khi DB từ chối; 1 toast/hành động | Spy `saveProduct/deleteProduct` fail ⇒ 0 toast xanh, 1 toast đỏ, list không đổi, modal mở; happy path 1 toast. *(Hiện **chưa** có bằng chứng runtime — mock không tạo được lỗi ghi.)* |
| S2 | Toast truth — danh mục & máy in | MC-05, MC-04, G3-UX-02 | Cùng hợp đồng ghi; editor `printer_fleet` còn **1** | Fail spy 3 handler ⇒ 0 toast xanh; `grep` chỉ 1 call site `savePrinter` từ UI |
| S3 | Lỗi ≠ rỗng | G1-CUS-01, G3-UX-03, G3-UX-05, G3-UX-13, G1-OVW-04 | 5 bề mặt banner + “Thử lại”; `0`/`—` đúng nghĩa | Force reject fetch ⇒ 5/5 banner+retry, 0 chuỗi “chưa có…”, 0 KPI `0 ₫/0 món` |
| S4 | Dispatcher nói thật | G1-ORD-01, G1-ORD-04 | Nhãn theo xưởng đã gán; metric cùng đơn vị | Seed 1 đơn đã gán ⇒ 0 badge “Chưa phân bổ” sai; counter khớp số card. **Có bằng chứng lỗi hiện tại:** `QA.md` §4 #1 + `01-…png` |
| S5 | Đường vào duyệt xưởng | G3-IA-01 | Từ nav tới hàng đợi `workshop_profiles` ≤ 1 click; alias `workshops` sống | Click sidebar ⇒ thấy danh sách chờ duyệt; back/forward giữ. **Bằng chứng lỗi:** `03/04-…png` |
| S6 | Input báo giá | MC-01 | `quote-calc` ra số khi global settings đủ | Điền đủ mục 0 ⇒ 8 lớp chi phí + 3 chỉ số; danh sách thiếu không còn điện/nhân công/phí. **Bằng chứng lỗi:** `05/06-…png` |
| S7 | Duyệt designer | DP-01 | `Pending` xử lý được, có vết | Duyệt/từ chối → reload còn; thiếu lý do bị chặn; chip “Chờ duyệt” đúng. **Bằng chứng lỗi:** `09-…png` |

**Gate của slice:** `npm run lint` · `build` · `test:unit` · `check` không hồi quy; browser mock 390/768/1440 đi 12 mục +
4 alias mẫu, 0 pageerror/0 tràn ngang; ghi rõ NOT RUN cho live. Không commit trong đợt audit.

---

## 7. Owner decision register (11)

Mỗi quyết định **đổi phạm vi**; không quyết định nào cần schema trong phase này (trừ Q10 nếu chọn “redact sớm”).

| # | Quyết định | Ảnh hưởng | Chặn |
|---|---|---|---|
| Q1 | Gộp Kho vận + gate theo **tab** (cho `catalog` 2 tab danh mục) hay giữ `materials`/`hardware` là mục riêng? | 12 ↔ 13 mục; R2 | IA merge |
| Q2 | Canonical Kho vận: `/admin/inventory` hay `/admin/materials`? | Bookmark + link sidebar | IA merge |
| Q3 | Alias: render tại chỗ (khuyến nghị) hay `redirect replace`? | Back/forward, analytics | IA merge |
| Q4 | “Đối tác & máy in”: nhãn/tab như đề xuất; bỏ badge `printers.length`? | Nav + badge | IA merge |
| Q5 | Trang chủ + SEO: giữ 2 mục (khuyến nghị) hay gộp 1 mục 2 tab? | 12 ↔ 11 mục, tab lồng tab | IA merge |
| Q6 | Nhật ký: “Nhật ký thay đổi cấu hình” hay giữ nhãn cũ + ghi phạm vi trong panel? | Nav/breadcrumb/h1 | IA merge |
| Q7 | Gộp nav + gỡ sub-tab **cùng đợt** hay tách? | R9 — tách thì IA đích không đạt | Lịch thi công |
| **Q8** | **Hàng đợi duyệt `workshop_profiles` ở đâu** (tab thứ 3 “Xưởng chờ duyệt” hay card queue Overview)? | S5/P0-06; thêm **tab** trong mục Đối tác & máy in (không đổi **12 mục nav**) | Slice S5 |
| Q9 | `activePrintersCount → active_jobs_count`: sửa UI theo cột thật hay đổi mapper? | P1-13 | P1 |
| Q10 | MC-17: redact PII ở tầng ghi ngay (DB-later sớm) hay chấp nhận UI-only tới phase schema? | Rủi ro PII `setting_audit` | DB-later boundary |
| **Q11** | **Tab Designers**: giữ 3 tab `designers`/`withdrawals`/`analytics` (IA-TARGET §3.4) hay bỏ `withdrawals` + gộp `analytics`? | §3.4 tab-in-URL + DP-06 | IA merge |

**Ranh giới DB-later (owner chốt):** settlement/chi trả · role nội bộ + RLS · support/case/SLA · audit
order/payment/publish/payout · CMS version/report · invoice/phí · QC/gán máy/refund một phần · realtime kho ·
retention PII. Tất cả **không** lên nav, **không** thiết kế schema trong phase này.

---

## 8. “Do not build” (phase này)

| Không xây | Vì sao (finding/evidence) |
|---|---|
| Màn “Đối soát”/settlement/chi trả/kỳ đối soát | Không nguồn: không route/không panel; placeholder disabled (IA-01, `AdminSidebar.tsx:10-12,110-115`); IA-TARGET §7 |
| Badge tier / “Thăng Hạng Nhanh” / 3 KPI huy hiệu | Không cột `badge_tier` (DP-03, DP-05) |
| SERP/social “simulator” có sitelink/path/domain bịa | Chính là MC-11 — phải xoá chuỗi hardcode, không mở rộng |
| Editor máy in thứ hai trong pricing (tab 3) | Trùng `printer_fleet`, fire-and-forget (MC-04); đích = 1 editor |
| Mọi link/nav disabled (RFQ, “Đối soát”, tab chết) | G1-CUS-05, IA-01; IA đích “0 disabled” |
| 3 cột khách không có trong schema (`billing_email`, `preferred_payment_method`, `default_shipping_address`) | G1-CUS-06; baseline `customer_profiles` không có cột |
| Tab “Trạm xưởng & đội máy” / UI “gán máy” cho job | `assigned_printer_id` luôn null; store `workshops` rỗng (G1-ORD-02, G1-ORD-11) |
| Tab “Tồn Kho Nhựa” (RAM) + modal thêm cuộn | Ghi RAM-only, mất khi reload (G3-UX-16) |
| Command palette / global search mới | Search hiện chỉ khớp label/id/group; phải khớp nhãn tab trước (R5), đo rồi mới bàn |
| Bất kỳ schema/RLS/RPC/migration trong phase | PLAN §1; 22 finding `data-now` chạy trên bảng/cột/RPC đã có |

---

## 9. NOT RUN / residual risk

| # | Chưa đo / rủi ro còn lại | Vì sao | Cách đóng |
|---|---|---|---|
| N1 | **Live DB/RLS/RPC/Storage/realtime** cho 9 nhóm bảng; `setting_audit` ai đọc được | Mock + sessionStorage; không auth thật | Probe riêng trước khi claim “reload còn” (BACKLOG §6.2 #4,#6) |
| N2 | **Loading skeleton / error + retry / empty nguồn rỗng** | Mock đọc tức thời, không tạo được lỗi đọc | Force-fail harness ở S3; screenshot trước/sau |
| N3 | **Toast sau commit live, optimistic/rollback** | Mock không có DB từ chối | Spy/force-fail ở S1–S2 + live smoke sau khi có môi trường |
| N4 | **Refund gate live** (`fullRefundGate`), `confirmManualPayment` so amount | Chỉ thấy nút ẩn/hiện trong mock | Đọc trigger/service + test tiền (P1-02) |
| N5 | **Contrast** | Chỉ quan sát thị giác, chưa đo bằng công cụ | axe/Lighthouse pass trên 12 mục |
| N6 | **Screen reader thật** | Chỉ kiểm `role`/`aria-*`; chưa test AT | 1 phiên NVDA/VoiceOver cho nav + 5 màn chính |
| N7 | **`pricing_global_settings` có legacy value hay null** | Chưa probe DB | Chặn estimate P0-03 |
| N8 | **`verified_status` enum/CHECK; `royalty_percent` 5–25** | Chưa probe DB | Chặn P0-04 (chỉ dùng giá trị đã thấy) |
| N9 | **2 admin cùng sửa danh mục** (MC-25) | Ghi theo toàn danh sách, không realtime | Thiết kế version/refetch+diff ở DB-later |
| N10 | **Rủi ro triển khai IA:** alias→tab sai (R1), mất quyền `catalog` khi gộp (R2), ± tồn nguy hiểm hơn khi dồn 1 màn (R3), search không tìm được từ khoá đã gộp (R5), `h1` mất ngữ cảnh tab cho SR (R6) | Đều đã có giảm thiểu trong IA-TARGET §8 | Test từng alias + heading outline trước khi merge |

Ghi chú phép đo: “0 tràn ngang” là **cấp trang** (`documentElement/body`); tràn **trong container** được ghi riêng
(QA §2, UX-02) — 0 tràn trang **không** đồng nghĩa nội dung không bị cắt.

---

## 10. Links & ledger

| Tài liệu | Vai trò |
|---|---|
| [`PLAN.md`](PLAN.md) | kế hoạch A0–A5, acceptance, ưu tiên dự kiến |
| [`INVENTORY.md`](INVENTORY.md) + [`inventory/01`](inventory/01-overview-orders-customers.md), [`02`](inventory/02-designers-products.md), [`03`](inventory/03-workshops-inventory.md), [`04`](inventory/04-money-content.md) | as-is 16 màn + alias, 120 finding thô |
| [`FINDINGS.md`](FINDINGS.md) | register **120 unique** (luật dedupe, 9 pattern, top 15) |
| [`IA-TARGET.md`](IA-TARGET.md) | nav đích 5/12, alias→tab, subrole, Q1–Q11 |
| [`BACKLOG.md`](BACKLOG.md) | P0/P1/P2, slice 7 việc, UNKNOWN, Q1–Q11 |
| [`QA.md`](QA.md) + [`evidence/`](evidence/) | ma trận browser 390/768/1440, 11 PNG, `admin-matrix.json`, `admin-targeted.json` |
| [`AUDIT-LEDGER.md`](AUDIT-LEDGER.md) | trạng thái đợt audit |
| [`docs/po/marketplace/ADMIN-IA-REVISION.md`](../../po/marketplace/ADMIN-IA-REVISION.md) | nguồn IA A0 (4 queue, 6 nhóm/17 mục) |

**Trạng thái ledger:** A0 ✅ · A1 ✅ (4/4 file, merge xong) · A2 ✅ (IA 5/12) · A3 ✅ (dedupe 117 + slice 7) ·
A4 ✅ (QA PASS, 13 row, 3 ID mới) · **A5 ✅ — báo cáo này** (reconcile QA, final 120) ·
**còn:** independent review → **owner duyệt IA + 11 quyết định** → plan thi công riêng (không code trong audit).
