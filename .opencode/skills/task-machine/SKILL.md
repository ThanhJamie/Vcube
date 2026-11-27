---
name: task-machine
description: Chạy plan mock-first theo manifest task: dependency, file ownership, implementer/reviewer/verifier, evidence gate. Dùng khi owner gọi /task-machine hoặc muốn implement plan 2026-11-16-mock-first-marketplace.
---

# Task Machine

## Mục đích

Biến plan `docs/superpowers/plans/2026-11-16-mock-first-marketplace.md` thành các task có
dependency/file ownership rõ ràng, chạy bởi agent, chỉ complete khi có evidence PASS.

## Nguồn sự thật

- Plan: `docs/superpowers/plans/2026-11-16-mock-first-marketplace.md`
- Manifest: `docs/superpowers/plans/2026-11-16-mock-first-marketplace.tasks.json`
- State: `.loop/task-machine-state.json` (gitignored)
- Evidence: `.loop/task-machine-evidence/<task>.json`
- Backup: `.loop/task-machine-backups/<task>/<timestamp>/`

## Lệnh

```bash
node scripts/task-machine-next.mjs --validate
node scripts/task-machine-next.mjs --pretty
node scripts/task-machine-next.mjs --next --limit 3 --phase M0
node scripts/task-machine-next.mjs --start M0-01
node scripts/task-machine-verify.mjs --task M0-01
node scripts/task-machine-next.mjs --complete M0-01 --evidence .loop/task-machine-evidence/M0-01.json
node scripts/task-machine-next.mjs --block M0-01 --reason "..."
node scripts/task-machine-next.mjs --rollback M0-01
node scripts/task-machine-next.mjs --status
```

## Vòng lặp

1. `--pretty` → task ready; tôn trọng dependency + file busy.
2. Dispatch đúng `agent` trong manifest; prompt self-contained; tối đa 3 task không giao file.
3. `task-verifier` chạy `task-machine-verify` + browser mock 390/768/1440.
4. `--complete` chỉ khi evidence `verdict=pass` và mọi command rc=0.
5. Fail: `--block`; hoàn nguyên bằng `--rollback` nếu task đã sửa file.
6. Không nhảy phase; M0 trước, M1/M2/M3 song song sau M0, M4 sau M1/M3, M5 cuối.

## Quy tắc cứng

- Mock-first: không DB/Supabase/RPC/Storage; không sửa `supabase/**`, `src/backend/supabase/**`,
  `orderService.ts`, `orderMoney.ts`, 7 file WIP.
- Không thêm dependency; không commit/push; không đụng `.env`.
- File ownership tuyệt đối; không 2 agent cùng file.
- Không complete nếu không có evidence; không báo “đã xong” từ diff.
- UI: VI-only, `<Icon>`, light-only, 390/768/1440, empty/loading/error.
- M0-01 chỉ cần **0 Supabase Auth request**; data REST còn lại đến M1-01 phải ghi rõ.
- Mock data `[DEMO]`; không PII/CAD/tiền thật; reset hoạt động.
- DB/data thật: phase D riêng, ngoài skill này.

## Agent mapping

| Task prefix | Agent |
|---|---|
| M0, M5-03 | `task-implementer` |
| M1, M3-01 | `vcube-commerce` |
| M2 | `vcube-designer` |
| M3-02/03 | `vcube-workshop` |
| M4, M5-01 | `vcube-admin-ux` |
| M2-02, M4-03 | `vcube-money` |
| Review | `task-reviewer` |
| Verify | `task-verifier` |

Nếu provider overloaded: giảm concurrency, chạy tuần tự, ghi `degraded` trong báo cáo.
