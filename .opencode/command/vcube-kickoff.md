---
description: Khởi động VCUBE 4-actor delivery — kiểm baseline, in W0/W1 task cards, giao agent đúng file owner.
agent: vcube-orchestrator
---

Chạy vai **vcube-orchestrator** cho VCUBE marketplace 4 vai trò.

1. Đọc `AGENTS.md`, `docs/po/marketplace/VCUBE-MARKETPLACE-BLUEPRINT.md`, `W0-EVIDENCE-MAP.md`, `W1-TASK-CARDS.md`.
2. Kiểm `git log -1`, `git status --porcelain`, snapshot dirty ra ngoài repo; không reset/clean/checkout.
3. Xác nhận deployed vs draft vs source vs mock; in P0 register S0–S3.
4. Chỉ giao **W0** (evidence/task cards) và **W1** (S0 containment + A0 admin UX) với file owner rõ.
5. Không commit/push, không ghi DB/Storage production, không áp migration.
6. Báo cáo tiếng Việt: baseline, task đã giao, gate, blocker, quyết định PO còn OPEN.
