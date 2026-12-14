<!-- doc-meta: status=active; verified=2026-11-16; owner=lead -->
# Task Machine — mock-first implementation

Bộ máy thi hành plan `docs/superpowers/plans/2026-11-16-mock-first-marketplace.md`.
Mục tiêu: demo 4 actor bằng mock data, **không DB/migration/Storage**, DB/data thật ở phase D riêng.

> **Trạng thái 2026-12-14:** plan mock-first 2026-11-16 đã hoàn tất (14 module / 5.193 dòng; còn
> 31 deep-import/17 file là nợ seam). Kế hoạch thi công hiện hành là **W0 2026-12-07**
> (`docs/superpowers/plans/2026-12-07-w0-money-stock-integrity.md`); Task Machine vẫn dùng được
> cho các task mock-first khác nhưng không thay thế W0.

## Thành phần

| Thành phần | File | Vai trò |
|---|---|---|
| Orchestrator | `.opencode/agent/task-machine.md` | Chọn task, dispatch, nghiệm thu |
| Implementer fallback | `.opencode/agent/task-implementer.md` | Task platform/M0, đúng file |
| Reviewer | `.opencode/agent/task-reviewer.md` | Read-only, kiểm spec/ownership |
| Verifier | `.opencode/agent/task-verifier.md` | Gate offline + browser, evidence |
| Command | `.opencode/command/task-machine.md` | `/task-machine N [phase]` |
| Skill | `.opencode/skills/task-machine/SKILL.md` | Protocol cho agent |
| Manifest | `docs/superpowers/plans/2026-11-16-mock-first-marketplace.tasks.json` | 24 task, dependency, files |
| Runner | `scripts/task-machine-next.mjs` | next/start/complete/block/rollback/status |
| Verifier script | `scripts/task-machine-verify.mjs` | Gate offline + evidence JSON |

## Cách dùng

```bash
node scripts/task-machine-next.mjs --validate
node scripts/task-machine-next.mjs --pretty
node scripts/task-machine-next.mjs --start M0-01
node scripts/task-machine-verify.mjs --task M0-01
node scripts/task-machine-next.mjs --complete M0-01 --evidence .loop/task-machine-evidence/M0-01.json
```

Trong OpenCode: `/task-machine 3` hoặc `/task-machine 2 M0`.

## Trạng thái & an toàn

- State `.loop/task-machine-state.json`; evidence `.loop/task-machine-evidence/`; backup
  `.loop/task-machine-backups/` — đều gitignored.
- `--complete` chỉ nhận evidence `verdict=pass` + mọi command rc=0.
- `--rollback` khôi phục đúng file của task từ backup; không đụng file khác.
- Không commit/push, không thêm dependency, không sửa DB/migration/Storage, không đụng 7 file WIP.
- Gate live (`verify-rls`/`inspect-db`) bị skip trong `task-machine-verify`; browser do verifier
  agent/MCP chạy riêng, ghi `browser=pass` nếu đã đo.

## Phase

- **M0** mock mode/auth/port/fixtures/banner — bắt buộc trước.
- **M1** Buyer digital; **M2** Designer; **M3** Workshop/print/QC — song song sau M0.
- **M4** Admin/finance — sau M1/M3.
- **M5** UX/QA — cuối.
- **D** DB/RLS/Storage/payment thật — plan riêng, chỉ sau M5.
