<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->
> **Snapshot lịch sử (audit Admin 2026-11-16/17).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Kế hoạch hiện hành: [W0](../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md). Không sửa số đo lịch sử.

# Admin UI/UX & Feature Audit Plan

- **Ngày:** 2026-11-17
- **Trạng thái:** DRAFT — chờ owner duyệt trước khi audit
- **Phạm vi:** toàn bộ console `/admin` (nav, 17 mục, panel, tab, bảng, form, modal, action, trạng thái, mobile/a11y). **DB/RLS/RPC: tính sau**, không nằm trong audit này.
- **Ưu tiên:** tính năng phục vụ công việc + UI/UX; không phải redesign thị giác.

## 1. Mục tiêu

Trả lời 4 câu:

1. **Giữ / thêm / bớt / gộp mục nào** trong admin để người vận hành làm việc theo *hàng đợi công việc* thay vì nhớ 17 mục dữ liệu?
2. **Mỗi màn phải trả lời câu hỏi gì**, hành động chính là gì, dữ liệu nào là nguồn duy nhất?
3. **Tính năng nào thiếu** để hoàn thành việc (bulk, filter, saved view, timeline, completeness, export…) — cái nào làm được bằng dữ liệu hiện có, cái nào cần DB?
4. **UI/UX nào chặn người dùng** (390/768, trạng thái rỗng/lỗi, thao tác phá huỷ, nhãn lệch, a11y, mật độ bảng)?

**Không làm trong audit:** DB/migration/RLS, pricing engine, thanh toán thật, redesign v4, thêm dependency.

## 2. Hiện trạng đã biết (baseline 2026-11-17)

- Nav: **6 nhóm / 17 mục** (`AdminSidebar.tsx`), 1 mục disabled “Đối soát (sắp có)”.
- 7 alias route cũ vẫn deep-link (`queue|orders`, `partners|workshops|machines`, `customers|users`, `pricing-*`).
- Dashboard: 4 hàng đợi + 4 StatCard; đã bỏ KPI “doanh thu” chưa định nghĩa.
- Panel: Overview, Orders/Production (Kanban 8 nấc + dispatcher + detail/refund/assign/QC read-only), Customers (KYC/NDA/promote), Designers (royalty/KYC/payout), Products (publish/delete/editor), Partners/Machines/Inventory/Materials/Hardware, Pricing/Quote calc, Storefront/SEO/Settings/Audit.
- Đã có: mock admin subroles (Ops/Catalog/Finance/Support) chỉ UI; audit log chỉ đọc `setting_audit`.
- Tài liệu liên quan: `docs/po/marketplace/ADMIN-IA-REVISION.md` (A0 đã làm), `docs/security/ADMIN-CONTRACTS.md`, `docs/pages/admin-portal.md`.

## 3. Nguyên tắc đánh giá

Mỗi phần tử được chấm 1–5 và gắn nhãn:

| Tiêu chí | Câu hỏi |
|---|---|
| Task fit | Có giúp trả lời “việc tiếp theo là gì” không? |
| Tần suất × tác động | Dùng hằng ngày hay chỉ cấu hình một lần? |
| Trùng lặp / nguồn dữ liệu | Có 2 chỗ cùng chức năng hoặc 2 bảng dễ nhầm? |
| An toàn | Có thao tác phá huỷ thiếu xác nhận/undo/audit? |
| Trung thực dữ liệu | Có số 0/—/“đã lưu” giả hoặc nhãn không đúng nguồn? |
| Mobile/a11y | 390 có dùng được; keyboard/focus/label/contrast? |
| Chi phí | UI-only / cần dữ liệu hiện có / **DB sau** |

Quyết định cho từng phần tử: **Giữ**, **Gộp**, **Đổi nhãn/vị trí**, **Thêm**, **Bớt**, **Hoãn (DB)**.

## 4. Deliverables

1. `docs/tasks/admin-ux-audit/INVENTORY.md` — 17/17 mục + alias + từng tab/action/modal/trạng thái, nguồn dữ liệu, ảnh hưởng.
2. `docs/tasks/admin-ux-audit/FINDINGS.md` — register ID `IA-*`, `FEAT-*`, `UX-*`, `DB-*`; severity P0/P1/P2; evidence `file:line`.
3. `docs/tasks/admin-ux-audit/IA-TARGET.md` — nav đích (giữ/thêm/bớt/gộp), alias, một nguồn nhãn, lý do.
4. `docs/tasks/admin-ux-audit/BACKLOG.md` — backlog P0/P1/P2, impact/effort, tag `UI-only|data-now|DB-later`, acceptance.
5. `docs/tasks/admin-ux-audit/QA.md` — ma trận browser 390/768/1440, role admin/subrole, trạng thái loading/empty/error, kết quả.
6. **Chỉ sau khi owner duyệt IA-TARGET:** plan thi công riêng (writing-plans), không gộp vào audit.

## 5. Các pha

### Pha A0 — Chuẩn bị & bản đồ (0.5 ngày)

- Freeze baseline: commit/HEAD hiện tại, danh sách file admin, route alias, panel lazy.
- Lập bảng 17 mục: nhãn, nhóm, icon, badge, route canonical/alias, panel, tab, quyền subrole.
- Xác nhận câu hỏi audit với owner: mục tiêu ưu tiên (vận hành vs nội dung vs tài chính), người dùng chính.
- **Output:** phần “Map” trong `INVENTORY.md`; không đọc code ngoài admin.

### Pha A1 — Inventory từng mục (2 ngày)

Chia 4 nhóm, mỗi nhóm một bảng:

1. **Tổng quan + Đơn & khách:** Overview, Orders/Production, Customers.
2. **Designer & sản phẩm:** Designers, Products (list/editor/publish/delete).
3. **Xưởng & kho:** Partners, Machines, Inventory, Materials, Hardware.
4. **Tiền & nội dung:** Pricing, Quote calc, Storefront, SEO, Settings, Audit log.

Mỗi mục ghi:
- câu hỏi màn hình trả lời; CTA chính; hành động phụ;
- bảng/cột/filter/search/bulk; modal/form/validation;
- trạng thái loading/empty/error/partial; mobile;
- nguồn dữ liệu (bảng/service/RPC) và nhãn nguồn;
- thao tác phá huỷ + xác nhận/audit;
- tính năng thiếu/ thừa/ trùng.

**Output:** `INVENTORY.md` đủ 17/17, có `file:line` cho claim.

### Pha A2 — IA & luồng công việc (1 ngày)

- So 17 mục hiện tại với 4 hàng đợi + 1 khu quản trị trong `ADMIN-IA-REVISION.md`.
- Kiểm tra alias, canonical, badge, breadcrumb/h1, deep-link.
- Đề xuất nav đích dạng **giả thuyết** (chưa chốt):
  - gộp `partners + machines` → “Đối tác & máy in” (2 tab);
  - gộp `materials + hardware + inventory` → “Kho vận” (3 tab, giữ nhãn nguồn);
  - gộp `pricing + quote-calc` → “Giá & báo giá” (2 tab);
  - bỏ mục disabled “Đối soát (sắp có)” khỏi nav đến khi có màn thật;
  - thêm “Hỗ trợ & khiếu nại” chỉ khi có model DB; không thêm placeholder.
- Mỗi đề xuất ghi: lợi/ hại, ảnh hưởng deep-link, chi phí UI-only.

**Output:** `IA-TARGET.md` + bảng “giữ/gộp/bớt/thêm” có lý do.

### Pha A3 — Đánh giá tính năng (2 ngày)

- Với từng mục: liệt kê tính năng hiện có, tần suất, người dùng, lỗi/thiếu.
- Phân loại:
  - **Giữ:** cần cho việc hằng ngày.
  - **Gộp/đổi vị trí:** trùng chức năng hoặc quá sâu.
  - **Thêm UI-only:** global search/command palette, saved views, filter chips, bulk actions, column visibility, export CSV hiện có, order timeline, product completeness, refund queue read-only, designer payout pending, low-stock view, audit filters.
  - **Bớt/ẩn:** badge tier không có cột DB, placeholder, nút không có nguồn, KPI không định nghĩa.
  - **DB-later:** settlement/reconciliation, internal roles + RLS, support/SLA, audit order/payment/publish/payout, CMS versions, reports, platform fee/invoice.
- Ưu tiên UI/UX trước: mỗi tính năng mới phải gắn câu hỏi “giảm bao nhiêu click / tránh bao nhiêu lỗi?”.

**Output:** `FINDINGS.md` + `BACKLOG.md` nháp.

### Pha A4 — UI/UX heuristics & browser (1.5 ngày)

- 390/768/1440 mỗi mục; bảng → card, nav drawer, action dính đáy.
- Trạng thái: loading skeleton, empty có CTA, error có retry, partial data `—`, không số 0 giả.
- A11y: keyboard tab, focus ring, Esc modal, label form, contrast, `aria-pressed`, target 44px.
- Mật độ: bảng 40–44px, filter/search không nhồi, 1 CTA chính/màn.
- Thao tác phá huỷ: confirm + lý do + toast sau commit; audit nếu có.
- Lỗi thường gặp: nhãn sidebar/breadcrumb lệch, badge sai, deep-link chết, role demo không khớp quyền.

**Output:** `UX-*` findings + `QA.md` ma trận.

### Pha A5 — Tổng hợp & duyệt (0.5 ngày)

- Hợp nhất findings, xếp P0/P1/P2 theo **impact × effort**, tag DB.
- Chốt nav đích + danh sách thêm/bớt/gộp; owner duyệt.
- Tạo plan thi công riêng (không code trong audit).

**Output:** IA-TARGET/BACKLOG final + biên bản duyệt.

## 6. Ưu tiên dự kiến (để owner phản biện)

**P0 — UI/UX, không DB, làm ngay sau audit**
1. Nav đích + một nguồn nhãn + alias/canonical; bỏ placeholder/disabled.
2. Overview 4 hàng đợi: tuổi backlog, owner, next action, CTA đúng filter.
3. Mobile 390/768 cho bảng dispatcher/products/customers; drawer + sticky action.
4. Loading/empty/error/partial `—`/`0` đúng; confirm thao tác phá huỷ; toast sau commit.
5. Search/filter/saved views + bulk actions cho Orders/Products/Customers.
6. Product editor: ảnh thứ 2+, mô tả/specs/license/completeness trước publish (schema hiện có).
7. Bỏ badge tier/placeholder không có nguồn; audit log ghi rõ phạm vi `setting_audit`.

**P1 — dữ liệu hiện có, UI-only**
- Order timeline + refund queue read-only; designer payout pending; workshop capacity; low-stock export; pricing change preview; command palette/keyboard shortcuts.

**P2 — DB sau**
- Đối soát/chi trả; role nội bộ + RLS; support/case/SLA; audit order/payment/publish/payout; CMS version; báo cáo/export lớn; hoá đơn/phí nền tảng.

## 7. Acceptance của audit

- Inventory phủ **17/17 nav + 7 alias + tất cả tab/action/modal**; mỗi claim có `file:line`.
- Mỗi finding có severity, impact, effort, tag `UI-only|data-now|DB-later`, đề xuất giữ/gộp/bớt/thêm.
- IA-TARGET có **một đường vào canonical** cho mỗi khu; deep-link cũ không chết; không placeholder không màn hình.
- Backlog P0/P1/P2 xếp hạng được; P0 không cần DB.
- Browser 390/768/1440 cho 17 mục + subrole: 0 pageerror, 0 tràn; ghi rõ NOT RUN (live auth/DB).
- Không sửa source/DB trong audit; owner duyệt trước khi lập plan thi công.

## 8. Rủi ro

- Audit dễ biến thành “danh sách mong muốn”: mỗi đề xuất phải gắn việc người dùng làm được nhanh hơn/không sai.
- Gộp menu có thể làm mất nhãn nguồn dữ liệu (catalog vs xưởng) — giữ nhãn trong tab.
- Subrole hiện chỉ UI; không được quảng cáo như phân quyền thật.
- DB-later dễ bị kéo vào P0; tag rõ và không lập plan DB trong audit.
