<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->
> **Snapshot lịch sử (audit Admin 2026-11-16/17).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Kế hoạch hiện hành: [W0](../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md). Không sửa số đo lịch sử.

# Admin UX Audit — ledger

Plan: docs/tasks/admin-ux-audit/PLAN.md
Baseline: HEAD 261d429 + working tree 2026-11-17 (mock work dirty). Read-only audit; no source/DB changes; no commit.
Scope: 17 nav items, 7 aliases, panels/tabs/actions/states, 390/768/1440, subroles UI-only.

## Progress
- A0: baseline/map (this ledger + plan) — coordinator.
- A1: 4 inventory agents parallel (overview/orders/customers; designers/products; workshops/inventory; money/content).
- A1 review + merge INVENTORY.md.
- A2 IA target (agent).
- A3 findings/backlog (agent).
- A4 browser QA (agent).
- A5 synthesis + independent review.
- Owner approval gate before implementation plan.

## Rulings
- Audit only; DB/RLS/RPC recommendations tagged DB-later, not planned here.
- Agents write only under docs/tasks/admin-ux-audit/; no source edits.
- A1 inventory: 4/4 files complete (120 findings: P0 4, P1 44?, P2 72?). Counts to be reconciled by merger.
- A1 review/merge + A4 browser QA dispatched in parallel.
- A2 IA target: 5 groups / 12 items; 3 merges, remove placeholder, rename audit, 7 aliases + 4 new aliases; 7 owner questions.
- A3 findings/backlog dispatched (dedupe 120, P0/P1/P2, first slice).
- A4 QA browser still running.
- A4 browser QA: PASS as audit evidence. 48/48 canonical route×viewport, 9 subrole cases, 0 pageerror/overflow, 7/7 aliases. Confirmed dispatcher/partners/quote-calc/products/designer/mobile; refuted inventory subrole table.
- A3: 117 unique findings (4 P0/51 P1/62 P2), first slice 7, Q8 workshop approval queue no home.
- A5 synthesis dispatched (AUDIT-REPORT, reconcile QA). Independent review after.
- A5 synthesis done: `AUDIT-REPORT.md`; QA reconciled → **120 unique** (4 P0/51 P1/65 P2; 91/22/7 tags) = 117 + IA-01/UX-01/UX-02. Owner decisions = 11 (Q1–Q11). Independent review + owner approval pending; no source/DB change, no commit.
- A5 review: NEEDS FIXES (doc-only): inventory/01 refuted subrole banner; IA vs BACKLOG Designers tabs; 3 orphaned P1; minor labels/counts/Q8 mirror. **Fix wave applied 2026-11-17** (doc-only, no source/DB, no commit).
- Fix wave applied (doc-only): 3 Important + 13 minors; counts unchanged 120/4/51/65, Q1-Q11. Scoped re-review dispatched.
- A5 re-review: READY FOR OWNER REVIEW. 3 stale strings (10 quyết định/Q1–Q7/P1 header) swept by coordinator; counts unchanged. Audit closed; owner decision gate Q1–Q11 + first slice.
