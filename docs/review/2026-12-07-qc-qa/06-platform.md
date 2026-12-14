<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# 06 — Platform QA: auth/roles/guards · 3D · settings · mock layer · baseline

**Scope:** A auth/roles/guards · B 3D viewer · C settings/realtime · D mock layer + quality baseline.
**Repo:** `/home/agent/workspace/Vcube` @ `4d86a17` · 2026-12-07 · **READ-ONLY** review (no writes to `src/`, `supabase/`, `scripts/`; no installs; no commits).

### Environment truths
- Dev server `http://localhost:3000` runs **mock mode**: `.env` has `VITE_MOCK_MARKETPLACE=true` + placeholder Supabase URL/key (task-2). **Live Supabase/RLS/auth was not exercised.**
- **No headless browser** (no Playwright/Puppeteer; sandbox `bwrap --unshare-pid`). Everything below is static analysis + HTTP-level evidence — **no UI click-through was performed**; UI-behaviour claims are marked "static".
- SessionStorage mock flag verified in the transformed client module: `"VITE_MOCK_MARKETPLACE":"true"`.

## 1. Role × route matrix

Sources: `src/frontend/routes/AppRoutes.tsx` (routes), `routeWrappers.tsx` (wrappers), `components/RoleGuard.tsx`.
Legend: ✓ allowed · `L` → `/auth/login?redirectTo=…` · `403` = in-app 403 page · `R` = alias redirect.

| Route (AppRoutes) | Guard | anon | buyer | designer | workshop/lab | admin |
|---|---|---|---|---|---|---|
| `/` `:150` | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/explore` `:168` | `ExploreRoute` `wrappers:58` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/products/:productId` `:187` | `ProductDetailRoute` `wrappers:94` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/personalize` `:203`, `/:productId` `:219` | `PersonalizeRoute` `wrappers:214` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/quote` `:237` | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/cart` `:254`, `/checkout` `:267` | — (guest checkout by design) | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/order-success[/:orderId]` `:281/:291` | `OrderSuccessRoute` `wrappers:341` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/tracking[/:orderId]` `:301/:312` | `OrderTrackingRoute` `wrappers:435` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/orders` `:323` | `ProtectedRoute` `wrappers:38` | L | ✓ | ✓ | ✓ | ✓ |
| `/assets` `:341` | `ProtectedRoute` `wrappers:38` | L | ✓ | ✓ | ✓ | ✓ |
| `/account` `:356` | `ProtectedRoute` `wrappers:38` | L | ✓ | ✓ | ✓ | ✓ |
| `/designer[/:tab]` `:367/:390` | `RoleGuard ['designer','admin']` `AppRoutes:369,392` | L | 403 | ✓ | 403 | ✓ |
| `/admin[/:section]` `:417/:453` | `RoleGuard ['admin']` `AppRoutes:419,455` | L | 403 | 403 | 403 | ✓ |
| `/lab[/:tab]` `:492/:493` | `RoleGuard ['lab','workshop','admin']` `AppRoutes:137-143` + `LabRoute` | L | 403 | 403 | ✓ | ✓ |
| `/auth/login` `:496`, `/auth/register` `:498` | public | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/login` `:497` → `/auth/login`; `/register` `:499` → `/auth/register` | alias | R | R | R | R | R |
| `/tool-3d` `:250`→`/quote`; `/my-orders` `:337`→`/orders`; `/library` `:352`→`/assets`; `/profile` `:363`→`/account`; `/creator[/ *]` `:412-413`→`/designer` | redirect | — | — | — | — | — |
| `*` `:502` | `NotFoundView` | ✓ | ✓ | ✓ | ✓ | ✓ |

**Mock-mode override (static):** `AuthContext.tsx:170-174` builds a demo user and stops (no Supabase); `isLoggedIn = Boolean(user && (session \|\| isMockMarketplace()))` → `AuthContext.tsx:597`. So in mock, `L` never happens; guards gate by **demo role**, mapped `buyer→customer, designer→designer, workshop→lab, admin→admin` (`mode.ts:20-27`). Demo switcher renders only in mock (`DemoRoleSwitcher.tsx:29`).

**No route that should be guarded is unguarded.** `/checkout`/`/quote`/`/cart` are intentionally public (guest order flow; guest notice `wrappers:571`).

## 2. Guards trace

- `ProtectedRoute` — `routeWrappers.tsx:38-56`: `loading → PageSkeleton` (`:47`); `!isLoggedIn → <Navigate buildLoginHref(...)>` (`:53`, preserves `redirectTo`); else children.
- `RoleGuard` — `RoleGuard.tsx:26-62`: `loading` → "Đang xác thực phiên…" spinner (`:39-47`); `!isLoggedIn → /auth/login?redirectTo=` (`:50-55`); `isAllowed = allowedRoles.includes(role)` (`:58`); else in-app 403 with role labels (`:60+`).
- `LabRoute` (`components/shell`) is mounted through `RoleGuard` (`AppRoutes.tsx:137-143`).
- Deep-link: `redirectTo` preserved by both guards and re-read by `LoginView.tsx:39-44`.
- Logout: `AuthContext.tsx:554-565` clears `session/user/profile`; mock skips `signOut` (`:556`), live calls it.
- Session expiry (static): live path uses `onAuthStateChange` (`AuthContext.tsx:223`) → `applySession`; not exercisable here (no Supabase, no browser).
- **`isMockMarketplace()` branches outside `marketplace/`: 71 occurrences in 34 files** (`grep -rn 'isMockMarketplace()' src | wc -l`). Behaviour: hooks/stores read fixtures+port instead of services (`useCatalogData.ts:144-148`, `useOrdersData.ts:139`, `useSettings.ts:87,220`, `useSiteSettings.ts:95-98`); services short-circuit live I/O (`deliveryService.ts:22-24`); UI hides live-only controls (`DemoRoleSwitcher.tsx:29`). Risk: 34 files know about mock mode (see D1).

## 3. 3D viewer failure modes

| Mode | Evidence | User impact |
|---|---|---|
| **WebGL context lost** | FSM `'ACTIVE' \| 'CONTEXT_LOST' \| 'RECOVERING'` `modelViewerHelpers.ts:5`; state `ModelViewer3D.tsx:111,331`; passed to chrome `:825-826`; dev simulation `WEBGL_lose_context` `:766-784` | recoverable path exists (static; overlay unverified without browser) |
| **WebGL unavailable at init (no GPU/blocklisted)** | `new THREE.WebGLRenderer` **without try/catch or support check**: `useModelViewerScene.ts:92`, `ThreeModelViewer.tsx:205`, `PersonalizeModelViewer3D.tsx:439`; only boundary is around QuoteSummaryPanel (`Tool3DView.tsx:981-1013`) | **viewer crash (white panel / route subtree) — no fallback UI.** P1 (static) |
| **Corrupt/unsupported file** | `ParseFailurePanel` (`ParseFailurePanel.tsx:10`) rendered at `Tool3DView.tsx:737`, `Tool3DEmptyState.tsx:187`; worker `src/workers/cadParser.worker.ts` | handled: parse-failure panel, no crash (static) |
| **Large file** | Only UI label "(Tối đa 150MB)" `Tool3DUploadStrip.tsx:80`; no programmatic size check found in `Tool3DView`/`Tool3DUploadStrip`/worker | oversized file reaches parser → worker memory/hang risk. P2 |
| **Dispose/leak** | `rendererRef` + dispose paths in `useModelViewerScene.ts`, `ThreeModelViewer.tsx`; `dispose` chunk in build | not measurable without browser — **unverified** |
| **occt-import-js (CAD)** | build warns Node builtins `path`/`crypto` externalized (pre-existing, upstream lib) | no runtime effect seen in build; unverified in browser |

## 4. Settings / realtime

- Mock: static fixtures, no cache/realtime/REST — `useSettings.ts:87,220`; `useSiteSettings.ts:95-98`; `main.tsx` skips `bootstrapSettings` when mock.
- Live: one shared channel for the app — `settingsService.ts:312-326` (`subscribeSettings` refcount + `removeChannel`), `ensureRealtime` `:333-355`; 4 tables (`site_content`, `app_settings`, `pricing_global_settings`, `pricing_configs`) `:328-333`; payload applies cache + `notify()` `:345-352`; `bootstrapSettings` notifies after load `:625-650`.
- **Gap:** `channel.subscribe()` with **no `CHANNEL_ERROR`/`TIMED_OUT`/reconnect handling** → after a network drop the UI can silently serve stale settings with no "cũ/không kết nối" indicator. supabase-js auto-reconnects, but subscription health is never surfaced (P2). Not exercisable here (mock).

## 5. Mock layer completeness — **the key decision table**

`ports.ts` = 152 lines, **38 methods / 10 namespaces**; `index.ts` = 391 lines, all implemented; `mock/` = **14 modules, 5193 lines**; `grep -rniE 'not implemented|TODO|FIXME' src/backend/marketplace/` → **0 hits**.

| # | Port method (`ports.ts`) | Impl (`index.ts`) | Status | Role/behaviour |
|---|---|---|---|---|
| 1 | `catalog.listPublished` `:61` | `:156` | **implemented** | published only |
| 2 | `catalog.get` `:62` | `:158` | **implemented** | published only |
| 3 | `orders.createDigital` `:65` | `:164` | **implemented** | `requireActor('buyer')` `:165` |
| 4 | `orders.confirmPayment` `:66` | `:174` | **implemented** | no actor guard |
| 5 | `orders.refund` `:67` | `:179` | **implemented** | no actor guard |
| 6 | `orders.listBuyerOrders` `:68` | `:184` | **implemented** | admin=all, buyer=own, else `[]` `:186-188` |
| 7 | `digital.listEntitlements` `:71` | `:192` | **implemented** | buyer/admin only `:195` |
| 8 | `digital.signDownload` `:72` | `:200` | **implemented** | buyer; revoked/max-download enforced `:205-210`; data-URI "license" `:228` |
| 9 | `designer.listOwnProducts` `:75` | `:234` | **implemented** | filters by designerId (no actor check) |
| 10 | `designer.sales` `:76` | `:236` | **implemented** | — |
| 11 | `print.createRfq` `:79` | `:239` | **implemented** | `requireActor('buyer')` `:240` |
| 12 | `print.quote` `:80` | `:249` | **implemented** | `requireActor('workshop')` `:250` + workshopId check `:251-256` |
| 13 | `print.acceptQuote` `:81` | `:261` | **implemented** | no actor guard |
| 14 | `print.listJobs` `:82` | `:265` | **implemented** | no actor guard |
| 15 | `print.saveQc` `:83` | `:268` | **implemented** | no actor guard |
| 16 | `print.ship` `:84` | `:272` | **implemented** | no actor guard |
| 17 | `finance.ledger` `:87` | `:279` | **implemented** | filterLedger |
| 18 | `admin.catalog.listAll` `:95` | `:283` | **implemented** | role checked in reducer |
| 19 | `admin.catalog.update` `:97` | `:284` | **implemented** | role checked |
| 20 | `admin.catalog.publish` `:99` | `:289` | **implemented** | role checked |
| 21 | `admin.catalog.delete` `:100` | `:294` | **implemented** | role checked |
| 22 | `admin.catalog.countAssets` `:102` | `:299` | **implemented** | metadata-derived |
| 23 | `admin.people.listDesigners` `:111` | `:302` | **implemented** | role checked |
| 24 | `admin.people.updateRoyalty` `:113` | `:304` | **implemented** | 5–25 validation in reducer |
| 25 | `admin.people.listCustomers` `:115` | `:308` | **implemented** | role checked |
| 26 | `admin.people.reviewKyc` `:116` | `:310` | **implemented** | role checked |
| 27 | `admin.people.setNda` `:122` | `:314` | **implemented** | role checked |
| 28 | `admin.people.promoteToDesigner` `:124` | `:324` | **implemented** | role checked |
| 29 | `admin.orders.listAll` `:132` | `:332` | **implemented** | role checked |
| 30 | `admin.orders.queues` `:134` | `:333` | **implemented** | 4 queues, shared predicate |
| 31 | `admin.orders.confirmPayment` `:136` | `:335` | **implemented** | role checked |
| 32 | `admin.orders.refund` `:138` | `:339` | **implemented** | role checked |
| 33 | `admin.orders.assignWorkshop` `:140` | `:349` | **implemented** | role checked |
| 34 | `admin.orders.advanceStage` `:142` | `:353` | **implemented** | ±1 stage + ledger/QC gates |
| 35 | `admin.orders.detail` `:144` | `:363` | **implemented** | role checked |
| 36 | `admin.orders.latestJob` `:146` | `:365` | **implemented** | role checked |
| 37 | `admin.orders.workshops` `:148` | `:367` | **implemented** | role checked |
| 38 | `reset` `:151` | `:370` | **implemented** | `resetMockState` |

**Verdict on the table: 38/38 implemented — 0 stub, 0 throws-not-implemented, 0 missing.**

**But the UI only partly consumes the port.** `getMarketplace(` → 35 call sites. **31 direct deep imports of `marketplace/mock/*` in 17 files** (bypasses):
`deliveryService.ts:22-24` · `routeWrappers.tsx:25-26` · `Tool3DView.tsx:19-20` · `DesignerDashboardView.tsx:15,22-23` · `CheckoutView.tsx:22-23` · `AssetLibraryView.tsx:8` · `AdminDashboardView.tsx:31` · `useCatalogData.ts:27` · `useSettings.ts:30` · `useSiteSettings.ts:25` · `PrintJobDetail.tsx:4-5,16` · `queueRowModel.ts:19-20,31` · `QuoteSummaryPanel.tsx:17` · `AdminOrderDetailPanel.tsx:24` · `AdminSidebar.tsx:2` · `InvoiceModal.tsx:6-7` · `DesignerPayoutsTab.tsx:12,17,24`.

## 6. Quality baseline (exact)

| Gate | Result | Evidence |
|---|---|---|
| `npm run test:unit` | **670 tests / 207 suites / 670 pass / 0 fail / 0 skipped**, 2.66 s, exit 0 | `.team/test-unit.log`: `ℹ tests 670`, `ℹ pass 670`, `ℹ fail 0` |
| `npm run lint` (`tsc --noEmit`) | **PASS** exit 0, 0 diagnostics | run 2026-12-07T03:13Z |
| `npm run build` | **PASS** exit 0, 2019 modules, 6.95 s, `dist/` 11 MB | `.team/build.log` |
| `npm run check` | **not run** — gate includes live/RLS steps needing Supabase creds (none exist) and it is a read-only review; see §9 note | — |
| i18n VI-only (D0) | **5 violations**, one file: `ExploreView.tsx:53-57` — dead `en:` fields in `PRICE_PRESETS`; no `isVi` anywhere | grep |
| `<Icon>` rule | **PASS** — 0 `from 'lucide-react'` outside `src/frontend/ui/` | grep |
| Light-only | **PASS** — 0 hits `dark:`/`ThemeProvider`/`prefers-color-scheme: dark` | grep |
| Unused deps | **none found** — canvas-confetti 1 use, jszip 1, occt-import-js 1, three 9, lucide 13, zustand 6, react-router-dom 24, @supabase/supabase-js 3 | grep |

**Test-count claim is wrong:** docs say 71 tests; the true count is **670 tests / 207 suites** (the audit's 670 is correct). The "71" figure in `AGENTS.md` §Running is stale.

## 7. Defects

| ID | Sev | Symptom | Repro | file:line | Root cause | Mock impact | Fix |
|---|---|---|---|---|---|---|---|
| D1 | P2 | UI/services deep-import mock internals instead of the port | grep `marketplace/mock` | 31 lines / 17 files (§5) | port not enforced at import boundary | high: phase-D adapter swap touches UI | M |
| D2 | **P1** | Viewer crashes with no fallback when WebGL unavailable | open `/quote` in browser with WebGL disabled (static) | `useModelViewerScene.ts:92`, `ThreeModelViewer.tsx:205`, `PersonalizeModelViewer3D.tsx:439` | renderer constructed unguarded; boundary only around QuoteSummaryPanel `Tool3DView.tsx:981` | same offline | S |
| D3 | P2 | >150 MB file accepted → worker OOM/hang | upload 1 GB STL | `Tool3DUploadStrip.tsx:80` (label only) | size check missing before parse | same | S |
| D4 | P2 | Settings go silently stale after network drop | disconnect, update `site_content` | `settingsService.ts:333-355` | no `CHANNEL_ERROR`/`TIMED_OUT`/reconnect surfacing | mock static (`useSettings.ts:87,220`) | S |
| D5 | P2 | Live marketplace mode is absent — `getMarketplace()` throws | run live (`VITE_MOCK_MARKETPLACE=false`) | `index.ts:380-385` | only mock adapter implemented | expected now; blocks phase D | L |
| D6 | P2 | Mock "auth" is a client-side demo role (sessionStorage) | devtools set `vcube_demo_role=admin` | `mode.ts:36`, `index.ts:111-123` | mock has no server, by design | must never ship to live | — (doc) |
| D7 | P3 | Dead EN strings remain | grep `en:` | `ExploreView.tsx:53-57` | D0 cleanup missed | none | XS |
| D8 | P3 | Docs say 71 tests; actual 670 | `npm run test:unit` | `AGENTS.md` §Running | stale docs | none | XS |
| D9 | P2 | `'workshop'` role accepted by guard but absent from `UserRole` | DB role `workshop` hits `/lab` | `RoleGuard.tsx:6-17` | type not widened | mock maps workshop→lab, hides it | S |
| D10 | P3 | Several mock print actions have no actor guard | switch demo role, call `print.acceptQuote/ship` | `index.ts:261-276` | guards only on `createRfq`/`quote` | demo-only inconsistency | XS |

## 8. Mock readiness verdict

**The mock layer is complete enough to run all 4 demo roles offline — mock-first work can start now.**
Evidence: 38/38 port methods implemented (`ports.ts:59-152` ↔ `index.ts:153-374`), 0 stub/0 not-implemented/0 TODO, 14 modules / 5193 lines, buyer/designer/workshop/admin flows all mapped (`mode.ts:20-27`), no network in mock mode (`index.ts:4-6`).
**Caveat (foundation debt, not a starter blocker):** the port is not a real seam — 31 deep imports in 17 files bypass it, and there is no live adapter (D5). New feature work must go through `getMarketplace()` only; a cleanup item (D1) is required before phase D.

## 9. Top 5 priorities

1. **D2 (P1)** — catch WebGL-renderer creation failure in all 3 viewers and show a "3D không khả dụng" fallback panel (small, prevents a hard crash).
2. **D1 + D5 (foundation)** — enforce port-only imports (lint rule) and add the live adapter before claiming any live-mode readiness.
3. **D3 (P2)** — enforce the documented 150 MB limit before parsing (reject with a clear message).
4. **D4 (P2)** — surface settings realtime health (`CHANNEL_ERROR`/`TIMED_OUT` → "cấu hình có thể cũ" banner + resubscribe).
5. **Quick wins** — D8 fix the 71→670 test count in docs; D7 delete dead `en:` fields; D9 widen `UserRole` with `'workshop'`.

*Not run / not verifiable here: `npm run check` (needs live Supabase + may write gate artifacts; read-only constraint), browser-level flows (no headless browser), RLS/auth live behaviour (no credentials).*
