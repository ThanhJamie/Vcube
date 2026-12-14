<!-- doc-meta: status=active; verified=2026-12-14; owner=thanh -->
# Review & audit — điểm vào

Index các báo cáo review/audit của VCUBE. Số đo trong báo cáo lịch sử được **giữ nguyên** tại
ngày đo; số hiện hành ghi ở đây để đối chiếu.

**Số hiện hành (2026-12-14, HEAD `4d86a17`):** 16 migration · 33 bảng · 2 view · 97 policy bảng ·
14 policy storage · 32 route · 670 test / 207 suite / 51 file. Nguồn: `AGENTS.md`
§"Số liệu DB thực tế" + `docs/pages/_routes.generated.md`.

## QC/QA 2026-12-07 (HEAD `4d86a17`)

Bộ 9 tài liệu (6 báo cáo vùng + 2 báo cáo tổng hợp + 1 audit docs-code), 6 vùng độc lập;
**72 defect = 5 P0 + 20 P1 + 30 P2 + 17 P3**. 5 P0: C-01, C-02,
C-03 (tiền), W-01 (tồn kho), S-01 (storefront rỗng). Live DB tại thời điểm đo: 0
`payment_transactions`, 0 `order_refunds`, 0 `order_files`, `idempotency_key` NULL 6/6 ⇒ luồng
tiền chưa từng chạy thật.

| File | Nội dung |
|---|---|
| [`00-QC-REPORT.md`](2026-12-07-qc-qa/00-QC-REPORT.md) | Báo cáo QC tổng hợp: baseline gate, registry defect P0/P1, root causes, đề xuất W0–D |
| [`00-ESCALATION.md`](2026-12-07-qc-qa/00-ESCALATION.md) | Báo cáo trình cấp trên: rủi ro theo thiệt hại, 4 quyết định cần duyệt (Q1–Q4) |
| [`01-storefront.md`](2026-12-07-qc-qa/01-storefront.md) | Storefront + Personalize |
| [`02-commerce.md`](2026-12-07-qc-qa/02-commerce.md) | Cart → checkout → order → refund (nặng nhất) |
| [`03-designer.md`](2026-12-07-qc-qa/03-designer.md) | Upload → publish → royalty |
| [`04-workshop.md`](2026-12-07-qc-qa/04-workshop.md) | Workshop / Lab (MES, kho) |
| [`05-admin.md`](2026-12-07-qc-qa/05-admin.md) | Admin back-office |
| [`06-platform.md`](2026-12-07-qc-qa/06-platform.md) | Auth / 3D / mock / hạ tầng |
| [`07-docs-code-audit.md`](2026-12-07-qc-qa/07-docs-code-audit.md) | Audit docs ↔ code: 7 drift số liệu tại 2026-12-07; mục §7 nay là checklist trạng thái |

## Review handoff 2026-11-16

- [`VCUBE-FULL-REVIEW-HANDOFF-2026-11-16.md`](VCUBE-FULL-REVIEW-HANDOFF-2026-11-16.md) — báo cáo
  hiện trạng read-only (HEAD `261d429`): DB/RLS, 4 actor journey, route matrix, action-to-writer,
  giá/tiền; dùng làm đầu vào cho QC 2026-12-07. Số đo là snapshot 2026-11-16.

## Kế hoạch thi công hiện hành

- [`2026-12-07-w0-money-stock-integrity.md`](../superpowers/plans/2026-12-07-w0-money-stock-integrity.md)
  — **W0** (6 task): ratchet mock boundary · idempotency mặc định · confirm nguyên tử · server khoá
  giá in · một writer tồn kho · một luật hiển thị storefront. Trạng thái 2026-12-14: **chưa chạy**.
  Roadmap: W0 → W1 (mock parity) → W2 (data integrity) → W3 (UI honesty) → D (live adapter).

## Docs sync

- [`2026-12-14-docs-sync.md`](2026-12-14-docs-sync.md) — nhật ký đợt rà docs theo code tại HEAD
  `4d86a17`: số đo canonical, file đã sửa, banner snapshot, gate đã chạy, điểm vào W0.

## Quy ước đọc

- Báo cáo ngày nào giữ số đo ngày đó (bằng chứng); không sửa số lịch sử.
- Trước khi trích dẫn số liệu, đối chiếu bảng "Số liệu DB thực tế" trong `AGENTS.md` và
  `docs/pages/_routes.generated.md`.
- QC 2026-12-07 chưa có live adapter; mock mode bật bằng `VITE_MOCK_MARKETPLACE=true` (mặc định tắt).
  **31 deep-import `marketplace/mock/*` ở 17 file** là nợ seam, chặn bởi W0 Task 1.
