<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# VCUBE — Repo Truth Audit (AGENTS.md / README.md / docs vs actual tree)

> **Cập nhật 2026-12-14:** các drift trong báo cáo này đã được sửa trong đợt docs sync; số hiện hành: 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Báo cáo giữ nguyên số đo tại 2026-12-07 làm bằng chứng.

- **Auditor:** repo-auditor (Task-1)
- **Tree:** `/home/agent/workspace/Vcube` @ `4d86a17` ("chore: snapshot mock marketplace, viewer and admin UX work"), clone of `github.com/ThanhJamie/Vcube.git`
- **Date:** 2026-12-07
- **Mode:** strictly **READ-ONLY**. No project file was modified or created; all writes are `.team/` (this file) and `/tmp/`. `npm install` / `npm run build` / servers were NOT run. `npm run test:unit` was run (read-only, no artifacts).
- **Note:** `graphify` CLI is not installed and `graphify-out/` does not exist, so all measurement used `grep`/`read`/`python3` directly.

## Verdict

**Mostly truthful, with a small set of real drifts.** Of 20 audited numeric/structural claims, **13 are exactly correct**, **7 are drifted** — and one of the drifts (storage policies) is in a **security document** and undercounts by 3. Three of the drift categories are "stale line-count" cosmetic drift, two are structural (routes, UI primitives), one is a phantom-service claim, and one is a security-count error. No committed secrets were found; `.env` is correctly gitignored and untracked; `next` is genuinely gone.

**Severity headline:** the DB schema story (migrations 16 / tables 33 / views 2 / table policies 97 / functions 32 / triggers 14) checks out exactly. The weak spots are **storage policies (14 vs 11)**, **the route table (32 vs "30+7")**, and **stale per-file line counts**.

---

## 1. Confirmed claims — claim | claimed | actual | verdict

| # | Claim (source) | Claimed | Actual (measured) | Verdict |
|---|---|---|---:|---|
| 1 | Migrations (`AGENTS.md:37,77,98`) | 16 | **16** | ✅ OK |
| 2 | Tables (`AGENTS.md:105`) | 33 | **33** (31 baseline + `designer_payout_info` #10 + `order_refunds` #14) | ✅ OK |
| 3 | Views (`AGENTS.md:106`) | 2 | **2** (`pricing_config`, `open_design_requests`) | ✅ OK |
| 4 | Table policies (`AGENTS.md:109`) | 97 | **97** (88 #3 + 4 #10 + 4 #13 + 1 #14) | ✅ OK |
| 5 | Storage policies (`AGENTS.md:110`) | 11 | **14** | ❌ **DRIFT (+3)** |
| 6 | Permanent functions (`AGENTS.md:107`) | 32 | **32** (34 distinct names − 2 temp `_vcube_*` dropped) | ✅ OK |
| 7 | Trigger definition names (`AGENTS.md:108`) | 14 | **14** (17 `create trigger` stmts; 34 runtime instances) | ✅ OK |
| 8 | Routes (`AGENTS.md:30`) | 30 path + 7 redirect | **32 total** = 24 content + 8 redirect | ❌ **DRIFT** |
| 9 | Routes (`AGENTS.md:175`, `docs/README.md:125`) | 30 route | **32** (generated doc header itself says 32) | ❌ **DRIFT** |
| 10 | Zustand stores (`AGENTS.md:34`) | 6 | **6** in `src/frontend/stores/` | ✅ OK |
| 11 | mattpocock skills (`AGENTS.md:52`) | 27 | **27** (`mattpocock-skills.json`), 27 present in 30 dirs = 27 + graphify + task-machine + web-improvement-loop | ✅ OK |
| 12 | `src/App.tsx` lines (`AGENTS.md:29,189`) | 343 | **354** | ❌ **DRIFT (+11)** |
| 13 | `workshopService.ts` lines (`AGENTS.md:36,189`) | 128 | **128** | ✅ OK |
| 14 | `Tool3DView.tsx` lines (`AGENTS.md:189`) | 1057 | **1139** | ❌ **DRIFT (+82)** |
| 15 | `ModelViewer3D.tsx` lines (`AGENTS.md:189`) | 869 | **869** | ✅ OK |
| 16 | `PricingConfigPanel.tsx` lines (`AGENTS.md:189`) | 985 | **991** | ❌ **DRIFT (+6)** |
| 17 | `Group1WorkshopsPanel.tsx` lines (`AGENTS.md:189`) | 755 | **770** | ❌ **DRIFT (+15)** |
| 18 | `WorkshopSettingsView.tsx` lines (`AGENTS.md:189`) | 865 | **882** | ❌ **DRIFT (+17)** |
| 19 | Baseline tables (`AGENTS.md:95` row #2) | 31 | **31** | ✅ OK |
| 20 | Baseline indexes / functions / trigger defs (`AGENTS.md:95`) | 49 / 7 / 5 | **49 / 7 / 5** | ✅ OK |

### Measurement commands (reproducible)

```bash
# migrations
ls supabase/migrations/*.sql | wc -l                                  # 16
# tables (AGENTS.md's own command) — also strips the "if" regex artifact
grep -rhoiE 'create table (if not exists )?(public\.)?[a-z0-9_]+' supabase/migrations/*.sql \
  | sed -E 's/.*[. ]([a-z0-9_]+)$/\1/' | sort -u | grep -vx if | wc -l   # 33
# views / functions / triggers
grep -rniE 'create (or replace )?view ' supabase/migrations/*.sql | wc -l       # 2
grep -rhoiE 'create (or replace )?function (public\.)?[a-z0-9_]+' supabase/migrations/*.sql \
  | sed -E 's/.*function (public\.)?//' | sort -u | wc -l                        # 34 (32 permanent + 2 temp)
grep -rhoiE 'create (or replace )?trigger [a-z0-9_]+' supabase/migrations/*.sql \
  | sed -E 's/.*trigger //' | sort -u | wc -l                                    # 14
# table-policy accounting (88 = 90 v_keep − 2 pricing_config view policies)
grep -c 'perform public\._vcube_make_policy' supabase/migrations/20261010_harden_rls.sql  # 67 call sites
#   → 64 static + 3 loop-source; 64 − 2 pricing_config == 62 effective static
#   → 62 + 22 (v_catalog_read 11×2) + 2 (workshop loop) + 2 (direct DDL) = 88
# storage policies — simulate create/drop in file order, SKIPPING comment lines:
python3 - <<'PY'
import re,glob
st=set()
for f in sorted(glob.glob('supabase/migrations/*.sql')):
    for line in open(f).read().split('\n'):
        if line.strip().startswith('--'): continue
        for m in re.finditer(r'drop policy if exists ([a-z0-9_]+) on storage\.objects', line, re.I): st.discard(m.group(1))
        for m in re.finditer(r'create policy ([a-z0-9_]+) on storage\.objects', line, re.I): st.add(m.group(1))
print(len(st))   # 14
PY
# routes — project's own parser, copy run in /tmp (repo untouched)
cp scripts/gen-routes-doc.mjs /tmp/gen-routes-audit.mjs  # then rewrite root=/…/Vcube, OUT=/tmp/routes-audit-out.md
node /tmp/gen-routes-audit.mjs                          # "Đã parse 32 route"
# line counts (binary splitlines, not wc -l)
python3 -c "import sys;[print(f,len(open(f,'rb').read().splitlines())) for f in ['src/App.tsx','src/backend/services/workshopService.ts','src/frontend/views/Tool3DView.tsx','src/frontend/components/tool3d/ModelViewer3D.tsx','src/frontend/components/admin/PricingConfigPanel.tsx','src/frontend/components/admin/groups/Group1WorkshopsPanel.tsx','src/frontend/views/WorkshopSettingsView.tsx']]"
```

---

## 2. Drift list, ordered by severity

### DRIFT-1 (High — security doc undercounts): storage policies 11 vs actual 14
- **Claim:** `AGENTS.md:110` — "**11** … #16 thay `digital_owner_rw` bằng 4 policy ⇒ 8+4−1 = **11**"; repeated at `AGENTS.md:192`, `docs/README.md:48`, `docs/README.md:59`, `docs/README.md:104`.
- **Actual:** **14**. The arithmetic forgot that migration #16 splits **both** `digital_owner_rw` **and** `cad_owner_rw`:
  - `supabase/migrations/20261114_w21_containment.sql:138` drops `vcube_cad_files_digital_owner_rw` → creates 4 (`:140,:147,:213,:225`).
  - `supabase/migrations/20261114_w21_containment.sql:164` drops `vcube_cad_files_cad_owner_rw` → creates 4 (`:166,:175,:185,:201`).
  - Final 14 names: `product_images_{public_read,admin_write,designer_rw}`, `cad_files_{admin_all,buyer_read,order_files_read}`, `cad_files_digital_owner_{select,insert,update,delete}`, `cad_files_cad_owner_{select,insert,update,delete}`.
- **Why it matters:** this is the number an RLS/security audit trusts ("97 + 11"). The DB is safe; the doc is wrong. The `v_ok` allowlist in the file is now **16** entries (not 7) precisely because both splits were added (`20261010_harden_rls.sql:1120`), so the file itself contradicts the doc.
- **Correct fix:** change 11 → 14 and rewrite the math as `8 + (4−1) + (4−1) = 14`.

### DRIFT-2 (High — structure): route table is 32, not "30 path + 7 redirect"
- **Claim:** `AGENTS.md:30` — "`AppRoutes.tsx` (toàn bộ `<Routes>`: 30 path + 7 redirect)".
- **Actual:** **32 `<Route>` elements**, parsed by the project's own `scripts/gen-routes-doc.mjs`: **24 content routes + 8 redirects** (6 `<Navigate>`: `/tool-3d`, `/my-orders`, `/library`, `/profile`, `/creator`, `/creator/*`; + 2 `AuthAliasRedirect`: `/login`, `/register`).
- **Evidence:** `src/frontend/routes/AppRoutes.tsx:147` (`<Routes>`) … `:503` (`</Routes>`); audit copy of the generator printed `Đã parse 32 route`. Committed `docs/pages/_routes.generated.md:1` itself says `routes: 32`.
- **Same stale "30" in:** `AGENTS.md:175` ("30 route"), `docs/README.md:125` ("**30 route**"), `docs/tasks/ui-redesign-v3/ROUTE-MATRIX.md:2,8`, `docs/tasks/ui-redesign-v3/AUDIT-SUMMARY.md:16,100`, `docs/handoff/qa-browser-01-evidence.md:20,35`. Some are historical docs (harmless), but AGENTS/README are canonical.
- **Correct fix:** 32 total (24 + 8 redirects); update `gen-routes-doc` count prose.

### DRIFT-3 (Medium — docs-as-code broken): generated route doc hash is stale
- **Claim:** DoD #6 (`AGENTS.md:63`): "đổi route ⇒ chạy `node scripts/gen-routes-doc.mjs`"; the generated file carries `source-sha256`.
- **Actual:** `docs/pages/_routes.generated.md:1` says `source-sha256: fc9e62e460e2`; the current `src/frontend/routes/AppRoutes.tsx` hashes to `b0534489351e`.
- **Nuance:** I regenerated to `/tmp` with the repo's own parser: the route table rows are **byte-identical**; only the sha/version line differs. So this is **stale hash, harmless content** — but it means `AppRoutes.tsx` was edited after the last doc generation (`git log`: doc last touched in `ad181c4`, AppRoutes touched later in `7fb0640`, `503fd21`). The `check-doc-freshness.mjs` gate may flag it once run on live CI.
- **Fix:** rerun `node scripts/gen-routes-doc.mjs` (Lead/owner, since this audit is read-only).

### DRIFT-4 (Medium — structure): `src/backend/services` names two services that do not exist
- **Claim:** `AGENTS.md:36` — "`src/backend/services` — pricingService, orderService, catalogService, customDesignService, settingsService".
- **Actual:** **no `pricingService.ts` and no `catalogService.ts`** in `src/backend/services/` (`ls src/backend/services`). Pricing lives in `src/utils/pricingEngine.ts`; catalog reads go through `src/frontend/hooks/useCatalogData.ts` + `src/backend/supabase/database.ts`. The other three claims are correct.
- **Evidence:** `ls src/backend/services/` → `orderService.ts`, `customDesignService.ts`, `settingsService.ts` present; `find src -iname '*pricingService*' -o -iname '*catalogService*'` → empty.
- **Fix:** replace with the real module list (or note pricing/catalog split).

### DRIFT-5 (Medium — structure): "29 UI primitives" vs 23 actual
- **Claim:** `AGENTS.md:33`, `docs/README.md:32` ("29 UI primitives"), `docs/tasks/ui-redesign-v3/PLAN.md:42`, `docs/tasks/world-class/CODE-ARCHITECTURE.md:124`.
- **Actual:** `src/frontend/ui/` holds **23 `.tsx` components** (+ `cn.ts`, `iconMap.ts`, `index.ts` = 26 files total). `ls src/frontend/ui/*.tsx | wc -l` → 23.
- **Fix:** 23 primitives (or state the counting rule if barrels count).

### DRIFT-6..9 (Low — cosmetic, stale line counts in the Phase-4 snapshot)
All at `AGENTS.md:189` (and `AGENTS.md:29`, `docs/README.md:60,97` for App.tsx). Actual measured with `splitlines()`:

| File | Claimed | Actual | Δ |
|---|---:|---:|---:|
| `src/App.tsx` | 343 | **354** | +11 |
| `src/frontend/views/Tool3DView.tsx` | 1057 | **1139** | +82 |
| `src/frontend/components/admin/PricingConfigPanel.tsx` | 985 | **991** | +6 |
| `src/frontend/components/admin/groups/Group1WorkshopsPanel.tsx` | 755 | **770** | +15 |
| `src/frontend/views/WorkshopSettingsView.tsx` | 865 | **882** | +17 |

`ModelViewer3D.tsx` (**869**) and `workshopService.ts` (**128**) are exact. These are "stale-but-harmless" unless the ≤800-line convention is enforced — note **Tool3DView (1139), PricingConfigPanel (991), WorkshopSettingsView (882), ModelViewer3D (869)** all exceed the stated "≤ ~800 dòng" module-size convention (`AGENTS.md:47`). Only Group1WorkshopsPanel (770) is under.

### DRIFT-10 (Low — historical figure): "71 test" vs 670 tests / 51 files
- **Claim:** `AGENTS.md:13` and `AGENTS.md:191` — "**71 test**".
- **Actual:** `npm run test:unit` → **tests 670, suites 207, pass 670, fail 0** (`tests/unit/*.test.ts` = 51 files). 71 was the Phase-6b number for 5 specific files; since then the suite grew ~9×. Not a bug, but the number is stale in two canonical places.

### DRIFT-11 (Low — tooling/config, new fact): skill set undocumented + wrong install path
- **Claim:** `AGENTS.md:53` — "Skill cài ở `~/.agents/skills/` (`redesign-existing-projects`, `design-taste-frontend`, `full-output-enforcement`, `imagegen-frontend-web`)".
- **Actual:** `~/.agents/skills` is **absent**; none of those 4 skill ids exist anywhere in the tree (`find … -name` → empty). Meanwhile the workspace now has a **`.agents/skills/` with 22 external skills** — `brainstorming`, `diagnosing-superpowers`, `dispatching-parallel-agents`, `executing-plans`, `finishing-a-development-branch`, `graphify`, `ponytail`(+6 variants), `receiving-code-review`, `requesting-code-review`, `subagent-driven-development`, `systematic-debugging`, `test-driven-development`, `using-git-worktrees`, `using-superpowers`, `verification-before-completion`, `writing-plans`, `writing-skills` (superpowers + ponytail + graphify sets). `.agents/` is **gitignored** (`git check-ignore .agents/skills` → `.gitignore:32`), so this is a local/tooling fact, **not committed**. AGENTS.md documents neither the path nor this set.

### DRIFT-12 (Low — tooling): graphify knowledge graph absent while AGENTS.md asserts it
- **Claim:** `AGENTS.md:210` — "This project has a knowledge graph at graphify-out/ …"; `:215-220` mandate graphify-first queries.
- **Actual:** **`graphify-out/` does not exist** (`ls graphify-out` → missing); `graphify` CLI is not installed. `.graphifyrc`/`.graphifyignore` exist but there is no graph, no `GRAPH_REPORT.md`, no `wiki/index.md`. The conditional wording at `:215` ("When graphify-out/graph.json exists…") is technically safe, but `:210` is false and the mandated workflow cannot run.

---

## 3. Missing / obsolete docs & referenced-but-missing files

I extracted every `backtick` path in `AGENTS.md`, `README.md`, `docs/README.md` and tested existence.

- **AGENTS.md:** 53 explicit path refs exist; only the `.loop/*` runtime files are absent — **expected** (`AGENTS.md` says `.loop/` is gitignored): `.loop/latest.json`, `.loop/history.jsonl`, `.loop/backups/`, `.loop/po.json`. Not broken links.
- **README.md:** 0 missing explicit paths. **docs/README.md:** 0 missing explicit paths (all markdown link targets resolve).
- **`graphify-out/`** — missing although AGENTS.md asserts it (DRIFT-12).
- **`~/.agents/skills/`** — missing (DRIFT-11); workspace `.agents/skills/` (22, gitignored) is the real location.
- **Docs that are obsolete-by-design (correctly labelled, NOT drift):** `docs/plans/**` — **39 files, all 39 carry the SUPERSEDED banner** (`grep -rl SUPERSEDED docs/plans | wc -l` = 39); `docs/archive/README.md` explicitly says figures are stale. `app/` and `middleware.ts` are **intentionally deleted** and AGENTS.md says so (`AGENTS.md:26`) — their absence is correct.
- **`docs/security/`** contains `rls-policies.md` and `rls-runbook.md` ✓; `supabase/scripts/apply_all_manual.sql` and `bootstrap_admin.sql` both **exist** ✓; `supabase/legacy/` has **6 migrations + README** = 7 entries ✓ (claim "6 migration cũ" correct).
- **Stale duplicates of the same wrong numbers elsewhere** (harmless historical, but they propagate the errors): `docs/po/IMPLEMENTATION-PLAN-V2-2026-11-10.md:29,187,195` (96 policy / 7 storage / 24 functions), `docs/SETUP_RUNBOOK.md:396,537` (32 tables / 92 table + 7 storage policies / 19 functions / 9 triggers), `docs/tasks/world-class/FEATURE-ROADMAP.md:7,74,79` (32 bảng / 30 route). These predate #14–#16.

---

## 4. Dependency health

- **`next` genuinely gone** ✅ — not in `package.json`, not in `package-lock.json`, no `from 'next'` / `next/server` imports anywhere in `src/`, `scripts/`, `tests/`. AGENTS.md's "no Next.js runtime" claim holds (`AGENTS.md:26`).
- **Stale package identity** ❌: `package.json:2` `"name": "react-example"`, `:4` `"version": "0.0.0"` (and mirrored in `package-lock.json:2,8`). Nothing imports a package name, so harmless, but it's clearly an AI-Studio scaffold leftover.
- **Runtime deps used vs declared:** all 13 `dependencies` are imported somewhere (react, react-dom, react-router-dom, @supabase/supabase-js, @tailwindcss/vite, @vitejs/plugin-react, three, zustand, lucide-react, canvas-confetti, jszip, occt-import-js, vite). **No unused runtime dependency, no undeclared third-party import** (only Node builtins like `node:fs`/`node:test` and one regex false-positive `x` from `scripts/check-import-cycles.mjs:115`).
- **`vite` is declared twice** — `package.json:46` (dependencies) **and** `:59` (devDependencies), identical `^6.2.3`. npm tolerates it, but it should be devDependencies only.
- **No `engines` field** (`grep engines package.json` → absent). Local Node is **v24.23.0**, while CI (`.github/workflows/ci.yml:33,100`) pins **node 22**. Vite 6 nominally supports Node 18/20/22; Node 24 works here but is outside Vite 6's tested range — worth pinning `engines.node` and/or bumping CI.
- **Tooling devDeps** (`typescript`, `tsx`, `esbuild`, `tailwindcss`, `@types/*`) are used via scripts/config/tsc — correctly not "unused".
- **Scripts inventory:** `npm run` exposes `dev, build, preview, clean, lint, check, test:unit, test:e2e:api, skills:sync, po:audit, seo:gen, seo:check, machine:next, task:next, task:status, task:verify, guard:*, db:check, db:query, mcp:supabase, catalog:import`. Every script AGENTS.md names exists (`gen-routes-doc.mjs`, `check-icon-library.mjs`, `check-icon-names.mjs`, `loop-audit.mjs`, `machine-next.mjs`, `task-machine-*.mjs`, `seed-sample-data.mjs`, `verify-rls.mjs`, `test-catalog-sync.ts` — all present). `gate-manifest.json` + `docs/tasks/baseline.json` exist.
- **Config truth:** `vercel.json` → `framework: "vite"` ✅ (AGENTS claim holds); `tsconfig.json` excludes **only** `node_modules` and `dist` ✅; `.github/workflows/ci.yml` exists (Node 22, `npm ci`, lint, test, e2e, build); `.vscode/settings.json` present.

## 5. Environment / secrets truth

- **`.env`:** present at repo root but **untracked** and correctly ignored — `git ls-files` does not include it; `.gitignore:13` lists `.env`. It was created during this session (mtime 03:22) and now holds real Supabase creds + PAT per Lead. **It is not, and must not be, committed.**
- `.env.example` + `.env.worktree.example` are tracked **templates** only: `VITE_SUPABASE_URL=https://<project-ref>.supabase.co`, `sb_publishable_…`, `sb_secret_…` are **placeholder-shaped**, and `.env.example:5` says "Sao chép rồi điền giá trị thật".
- **Secret scan — tracked working tree:** the only `sb_secret_`/`sb_publishable_` matches are in `.env.example:13,29`, `.env.worktree.example:23,36` (commented) and two unit tests (`tests/unit/fileStorage.test.ts:19`, `tests/unit/productPublish.test.ts:20`) which assign fake `sb_publishable_…` test strings. **No private keys, AWS keys, GitHub PATs** (`grep -lE 'BEGIN …PRIVATE KEY|AKIA…|ghp_…|sk-…'` → none). **Result: no committed secrets.**
- **Secret scan — git history:** `git log -S` found historical occurrences of `sb_secret_`/`sb_publishable_`/a JWT-looking string, but inspection shows they are docs/template text (e.g. "rotate `sb_secret_…`", allowlist prose) plus an **old hardcoded anon-key fallback** in an earlier `vite.config.ts` (visible in `fcb1a71`… history; anon/publishable keys are public-by-design). **Current** `vite.config.ts` and `src/backend/supabase/client.ts` contain **no hardcoded URL/key** — they read `env.VITE_*`/`process.env.NEXT_PUBLIC_*`. AGENTS claim "Khoá Supabase: đã sửa — không hardcode" holds for HEAD.
- **Legacy env names still supported** ✅: `vite.config.ts` falls back `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `NEXT_PUBLIC_SITE_URL`, matching AGENTS.md's legacy-alias note.
- **Secret-type safety net holds:** `vite.config.ts` throws if `supabaseKey.startsWith('sb_secret_')`.
- **No git credentials embedded** in `git remote -v` (plain HTTPS URL). 937 tracked files.

---

## 6. Other verified-but-notable facts

- `.opencode/`: **30 skill dirs** = 27 mattpocock (manifest `mattpocock-skills.json` lists exactly 27) **+ 3 repo-local** (`graphify`, `task-machine`, `web-improvement-loop`); **16 slash commands** = manifest's 16 ✓.
- `src/frontend/hooks/` = 6 hooks exactly as claimed; `src/frontend/components/shell/` = `AppOverlays`, `DashboardShell`, `DesignerDashboardShell`, `LabDashboardShell`, `LabRoute`, `navConfig`, `screens` ✓ (+ `index.ts`).
- `src/backend/services/workshop/` = **14 modules** exactly as claimed ✓.
- `src/stores` (old) is gone ✓; only `src/frontend/stores` (6) remains.
- One `React.Suspense` wrapping routes lives in `src/App.tsx:273` (range 273–319) — docs/README's "một React.Suspense" is right, but its "9 route không critical + 5 console route" (`docs/README.md:60`) undercounts: `AppRoutes.tsx` has **11 `React.lazy`**, and `AdminDashboardView.tsx` has **12 more** console lazy chunks (32 `React.lazy` total across 5 files).
- `src/frontend/ui/Icon.tsx` + `iconMap.ts` present; `src/workers/cadParser.worker.ts` present ✓.
- `src/frontend/types` does **not** exist (AGENTS.md:33 lists `types` under `src/frontend`); the real folder is `src/types` (also correctly listed at `AGENTS.md:37`). Minor.
- `docs/` has 17 subdirectories; `docs/tasks/optimization/` exists with `README.md`, `PLAN.md`, `AUDIT.md`, `01-pages-features.md`, `03-resources.md`, `RESOURCES.md`, `04-refactor.md`, `DEAD-CODE.md`, `handoff/` ✓.
- `package.json` still uses legacy `NEXT_PUBLIC_*` env names in `vite.config.ts` `define` — intentional compatibility, documented.

## 7. Recommended fixes (smallest change first)

**Trạng thái 2026-12-14** — audit gốc giữ nguyên; checklist dưới đây ghi việc đã xử lý trong đợt docs sync:

1. [x] **`AGENTS.md:110` (+`:192`)**: storage policies **11 → 14**; công thức `8 + (4−1) + (4−1) = 14` (migration #16 tách **cả** `digital_owner_rw` **và** `cad_owner_rw`) — đã sửa 2026-12-14.
2. [x] **`AGENTS.md:30`**: **32 route = 24 màn + 8 redirect**; `AGENTS.md:175` + `docs/README.md:125` cũng đã cập nhật **32**.
3. [x] **`docs/pages/_routes.generated.md`** đã regenerate; `source-sha256` khớp `AppRoutes.tsx` (`b0534489351e`).
4. [x] **`AGENTS.md:36`**: danh sách service thật (17 module; không còn `pricingService`/`catalogService`).
5. [x] **`AGENTS.md:33` + `docs/README.md:32`**: **23 UI primitive `.tsx`**.
6. [x] **`AGENTS.md:189`/`:29` + `docs/README.md:60,97`**: line count hiện hành (App 354, Tool3DView 1139, PricingConfigPanel 991, Group1WorkshopsPanel 770, WorkshopSettingsView 882). **Năm file** vẫn vượt trần ~800 tại HEAD `4d86a17` (`Group5ProductionPanel` 1375, Tool3DView 1139, PricingConfigPanel 991, WorkshopSettingsView 882, ModelViewer3D 869) — là nợ refactor, không phải lỗi docs.
7. [x] **`AGENTS.md:13,191`**: **670 test / 207 suite / 51 file** (đo 2026-12-14).
8. [x] **`AGENTS.md:53`**: vị trí skill thật `.agents/skills/` (22 skill, gitignored); `.opencode/skills/` 30 skill.
9. [x] **`AGENTS.md:210`**: `graphify-out/` đã tồn tại (`graph.json`, `GRAPH_REPORT.md`).
10. [ ] **`package.json`**: `name` vẫn `react-example`, `version` `0.0.0`; `vite` vẫn khai báo ở cả `dependencies` và `devDependencies`; chưa có `engines.node`. Việc code/config, ngoài phạm vi đợt docs sync.

## 8. Method & caveats

- All counts are **static from the migration/code source**; no live DB was queried (Supabase is the dev-server owner's domain and the task forbids servers). Where AGENTS.md itself says "đo trên DB" (functions 32, policies 97), I re-derived the numbers from source and got the same totals — so those claims are consistent with source.
- The `_routes.generated.md` regeneration was run from a **copy in `/tmp`** with `root`/output rewritten to `/tmp`, so the repo was never written to; `git status` remained `?? .team/`, `?? .tools/`.
- `wc -l` vs `splitlines()` differ only for files missing a trailing newline; all audited files end with a newline, so the counts above are exact.
- `git status` after the audit: only untracked `.team/` (this report) and pre-existing `.tools/`.
