<!-- doc-meta: status=active; verified=2026-12-14; owner=thanh -->
# docs/tasks — Kế hoạch thi công (task area)

Thư mục này chứa các **kế hoạch thi công**. Nguồn sự thật cho tài liệu kiến trúc/spec
vẫn là `docs/README.md` → `docs/architecture/`, `docs/pages/`, `docs/database/`, `docs/security/`,
`docs/design/`, `docs/SETUP_RUNBOOK.md`.

## Đang hiệu lực (2026-12-14)

Trạng thái hiện hành do **QC 2026-12-07** quyết định (72 defect = 5 P0 + 20 P1 + 30 P2 + 17 P3;
5 P0: C-01, C-02, C-03 tiền · W-01 tồn kho · S-01 storefront rỗng). Kế hoạch thi công hiện hành là
**W0 plan 2026-12-07**; roadmap 4 đợt + nối DB: **W0 → W1 → W2 → W3 → D**.

| File | Nội dung | Trạng thái |
|---|---|---|
| [`../review/2026-12-07-qc-qa/00-QC-REPORT.md`](../review/2026-12-07-qc-qa/00-QC-REPORT.md) | **QC/QA tổng hợp Wave 1 (2026-12-07, baseline `4d86a17`)**: registry 72 defect khử trùng lặp theo 6 vùng (storefront, commerce, designer, workshop, admin, platform), 5 root cause xuyên suốt, đề xuất chia đợt W0–W3+D. Báo cáo vùng `01-storefront` → `06-platform` cùng thư mục. | **ACTIVE — nguồn sự thật về trạng thái** |
| [`../superpowers/plans/2026-12-07-w0-money-stock-integrity.md`](../superpowers/plans/2026-12-07-w0-money-stock-integrity.md) | **W0 — Khoá tiền & tồn kho (mock-first)**: 6 task — ratchet chặn deep-import mock · idempotency đường ghi đơn mặc định (C-02) · confirm nguyên tử (C-03) · server khoá giá kênh in (C-01) · một writer tồn kho (W-01) · một luật hiển thị storefront (S-01/S-02). Kèm Review Focus 5 input và DoD/no-commit. | **PLANNED — kế hoạch thi công hiện hành** |
| [`ADMIN-MES-DATA-REMEDIATION.md`](./ADMIN-MES-DATA-REMEDIATION.md) | Runbook khắc phục audit 20 ảnh Admin & MES: map từng mục → màn admin/trường cần nhập; tách rõ việc CODE đã sửa vs DỮ LIỆU cần nhập. | **Snapshot 2026-09** — audit IA admin đã đổi; dùng tham khảo dữ liệu |

### Roadmap W0 → W1 → W2 → W3 → D

| Đợt | Nội dung | Defect |
|---|---|---|
| **W0** | Ratchet seam + khoá tiền/tồn kho (6 task) | C-01, C-02, C-03, W-01, S-01/S-02 |
| **W1** | Mock parity: reviews qua port, admin gating 12 section, workshop tab offline, designer mutations vào port, mock money-faithful | S-03, A-01, W-10, D-03, C-04 (mock) |
| **W2** | Data integrity: trừ kho theo transition + idempotent, onboarding upsert, cưỡng chế `Suspended`, policy owner vào chuỗi migration, confirm atomic | W-02…W-06, W-14, C-03 (atomic) |
| **W3** | UI honesty: xoá báo sai, KYC một nguồn, pricing rollback, WebGL fallback, states "chưa xuất bản", VAT readiness, invoice/refund một nguồn | D-01, D-02, A-02, P-01, S-02, C-06, C-07 |
| **D** | Nối DB: `createLivePort()` + swap adapter + backfill `pricing_source` | C-09, D-05, D-01 (platform) |

Số hiện hành (đo 2026-12-14): 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage ·
32 route · 670 test. Nguồn: `AGENTS.md` §"Số liệu DB thực tế" + `docs/pages/_routes.generated.md`.

## Lịch sử / snapshot (không còn là nguồn sự thật)

Các kế hoạch dưới đây vẫn có giá trị tra cứu nhưng **số đo là của ngày ghi trong nhãn**; đọc cùng
nhãn snapshot ở đầu mỗi file.

| File | Nội dung | Nhãn / trạng thái |
|---|---|---|
| [`DRIFT-REMEDIATION-PLAN.md`](./DRIFT-REMEDIATION-PLAN.md) | Gộp 125 mục DOCS-ISSUES về **6 nguyên nhân gốc** (A RLS · B docs-chép-tay · C schema≠UI · D UI-hứa-quá · E di-sản · F chưa-chốt-VI/EN) + lộ trình 4 đợt. | **Snapshot 2026-09-23** — thay thế bởi W0 plan 2026-12-07 |
| [`DRIFT-TASKS.md`](./DRIFT-TASKS.md) | **Task board thực thi (v4)**: template + task theo wave (W0 hotfix P0 → W6 backlog); Executor `SA/H/O`, prod-apply protocol, `coverage.json` (129 ID), broadcast realtime tránh PII. | **Snapshot 2026-09-24** — thay thế bởi W0 plan 2026-12-07 |
| [`DOCS-REVIEW-BACKLOG.md`](./DOCS-REVIEW-BACKLOG.md) | Review độc lập 6 subagent (2026-09-23): lỗi docs, link gãy, tuyên bố chưa kiểm chứng, backlog phát triển. | **Snapshot 2026-09-23** |
| [`DOCS-ISSUES.md`](./DOCS-ISSUES.md) | Sổ đăng ký trạng thái đã xác minh lại (vòng 2, 2026-09-23): 125 mục còn mở (78 CONFIRMED · 17 PARTIAL + 30 vấn đề mới). | **Snapshot 2026-09-23** |
| [`UI-CHROME-REFACTOR-PLAN.md`](./UI-CHROME-REFACTOR-PLAN.md) | Refactor chrome console (sidebar tối + topbar sáng), token additive, xoá dark theme, gate chống nuốt lỗi (W1–W6, T#). | **EXECUTED 2026-09-22 (`4a7eea5`)** — `status=snapshot`; W6 backlog còn lại |
| [`as-is/README.md`](./as-is/README.md) | **AS-IS Inventory (baseline 2026-10-19)**: item + workflow đang có trong code thời điểm đó (DB, service/store/type, route/view/component, 12 workflow, ma trận trạng thái tính năng, nợ kỹ thuật). | **Snapshot 2026-10-19** — giữ số đo gốc |
| [`ui-redesign/PLAN.md`](./ui-redesign/PLAN.md) | Redesign UI/UX "Warm Studio" (AURA): 4 wave, 15 workstream, cross-review R1/R2. | **Snapshot 2026-10-19** — Wave 0–2 xong, Wave 3 dở |
| [`optimization/README.md`](./optimization/README.md) | **Đợt tối ưu 2026-10** (canonical lịch sử): audit as-is, kế hoạch phase, bundle, refactor, dead-code, handoff bằng chứng từng phase. Phase 1–6 **DONE**; Phase 7 feature/data wiring tách plan riêng. | **Snapshot 2026-10-21 — DONE** |
| [`ui-redesign-v3/PLAN.md`](./ui-redesign-v3/PLAN.md) | **UI v3 "Soft Studio"**: audit → plan → phases P1–P9, gate no-regression. | **DONE (2026-10-21)** — snapshot; route/primitive trong file là số đo lúc lập plan |

## Đã gỡ khỏi repo (git history còn lưu)

- `agent_01..agent_05_*.md` — kế hoạch cũ chia 5 subagent (UI/UX, Admin, Supabase, 3D CAD, Orchestrator);
  mô tả mong muốn, không kèm số đo.
- `UI-UX-DEV-PLAN.md` — đã IMPLEMENTED + VERIFIED (2026-09).
- `DESIGN-SYSTEM-DEBT-CLEANUP.md` — đã DONE (debt design-system về 0).
- `UI-REFACTOR-NEXT-STEPS.md` — các việc còn lại đã được gộp vào **W6 backlog** của
  `UI-CHROME-REFACTOR-PLAN.md`; các việc đã xong ghi ở `docs/design/ui-audit-2026-09.md`.

## Nguồn đo & gate

- Đo/backlog: `node scripts/loop-audit.mjs` (`.loop/latest.json`).
- Audit UI/UX: `docs/design/ui-audit-2026-09.md`.
- Gate bắt buộc: xem `AGENTS.md` §"Gate bổ sung" và `docs/design/taste-contract.md` §6.
