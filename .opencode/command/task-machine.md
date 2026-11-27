---
description: Chạy Task Machine N vòng cho plan mock-first (M0–M5), dispatch implementer/reviewer/verifier, chỉ complete khi evidence PASS.
agent: task-machine
---

Chạy **Task Machine** cho VCUBE, tối đa `$ARGUMENTS` vòng; mặc định 3 vòng. Có thể truyền phase
(`M0`, `M1`, `M2`, `M3`, `M4`, `M5`) hoặc task id.

Mỗi vòng:
1. Đọc skill `task-machine` + plan `docs/superpowers/plans/2026-11-16-mock-first-marketplace.md`.
2. `node scripts/task-machine-next.mjs --pretty` (hoặc `--phase <phase>` / `--limit 3`).
3. Với task ready: dispatch đúng agent trong manifest, tối đa 3 task không giao file. Mỗi prompt
   phải self-contained: task id, file độc quyền, forbidden paths, mock constraints, test, acceptance.
4. Dispatch `task-verifier` cho task đã implement:
   `node scripts/task-machine-verify.mjs --task <id>` + browser mock 390/768/1440.
5. Pass → `node scripts/task-machine-next.mjs --complete <id> --evidence .loop/task-machine-evidence/<id>.json`.
   Fail → `--block <id> --reason "..."`; nếu cần hoàn nguyên `--rollback <id>`.
6. Dừng khi hết vòng/phase, gặp blocked, hoặc task cần owner quyết.

Không commit/push, không thêm dependency, không sửa DB/migration/Storage, không gọi Supabase trong mock mode.
Báo cáo cuối (tiếng Việt): task xong, file đã sửa, evidence path, gate/browser, task blocked, task kế tiếp.
