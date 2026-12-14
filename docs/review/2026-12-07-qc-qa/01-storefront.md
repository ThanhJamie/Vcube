<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# QA — Storefront & Personalization (buyer discovery)

Repo `/home/agent/workspace/Vcube` @ `4d86a17` · dev http://localhost:3000 (live Supabase) · `VITE_MOCK_MARKETPLACE=false`
Owner: qa-storefront · task-5 · READ-ONLY review (no code changed, no DB write).

## 1. Flow inventory (route → component → hook/service → data source)

| Route | Route element | Component | Hook / service | Live source | Mock source |
|---|---|---|---|---|---|
| `/` | `AppRoutes.tsx:149-166` | `HomeView` | `useCatalogData` props | `dbService.getProducts()` → `supabase.from('products').select('*')` (`database.ts:251-272`) | `getMarketplace().catalog.listPublished()` (`index.ts:156-157`) |
| `/explore` | `AppRoutes.tsx:167-183` → `ExploreRoute` (`routeWrappers.tsx:58-92`) | `ExploreView` | `products` prop + `?category/?search/?tag` (`routeWrappers.tsx:70-73`) | same as `/` | same as `/` |
| `/products/:productId` | `AppRoutes.tsx:186-201` → `ProductDetailRoute` (`routeWrappers.tsx:94-212`) | `ProductDetailView` | `products.find()` in RAM (`routeWrappers.tsx:106`) | same as `/`, no per-id fetch | same as `/` |
| `/personalize` | `AppRoutes.tsx:202-217` → `PersonalizeRoute` (`routeWrappers.tsx:214-311`) | `PersonalizeView` (lazy `routeWrappers.tsx:34`) | `products[0]` (`routeWrappers.tsx:229`) | same as `/` | same as `/` |
| `/personalize/:productId` | `AppRoutes.tsx:218-233` → `PersonalizeRoute` | `PersonalizeView` | `products.find(id)` (`routeWrappers.tsx:229`) | same as `/` | same as `/` |
| `/quote` | `AppRoutes.tsx:236-249` (`/tool-3d`→`/quote` `250`) | `Tool3DView` (lazy `AppRoutes.tsx:51`) | `getMarketplace().print.createRfq` (`Tool3DView.tsx:463-466`) | `QuoteSummaryPanel` + `pricing_global_settings` | mock RFQ (`QuoteSummaryPanel.tsx:296`) |

No `QuoteView.tsx` exists — `/quote` is `Tool3DView`. One data path feeds all 5 routes: `useCatalogData` (`hooks/useCatalogData.ts:52`) → `products` prop from `MainApp` (`AppRoutes.tsx:100,153`).

## 2. Step-by-step trace

1. `useCatalogData` starts `products=[]`, `productsLoading=true`, `productsError=false` (`useCatalogData.ts:59-63`).
2. Load waits for auth (`:177-183`), guards double-fetch (`:132-137`) and stale-revision overwrite (`:150`).
3. Branch: `isMockMarketplace()` (`:144-148`) → mock `catalog.listPublished()` (or `admin.catalog.listAll()` when role=admin) vs live `dbService.getProducts()`.
4. Live query has **no status filter** (`database.ts:251-272`) — visibility is decided *only* by RLS `vcube_products_public_read`: `status in ('published','Published')` (`supabase/migrations/20261010_harden_rls.sql:319-321`).
5. Additive designer policy lets an authenticated designer read **own rows in any status** (`supabase/migrations/20261024090000_designer_publish.sql:22-24`).
6. Rows map via `rowToProduct` (`mappers.ts:153-213`); `status` falls back to `'published'` when the column is absent (`mappers.ts:212`).
7. Realtime `public:products` patches state on insert/update/delete (`useCatalogData.ts:186-246`); whole block skipped in mock (`:188`).
8. `/explore` maps URL → `initialCategory/initialSearch/initialTag` (`routeWrappers.tsx:70-89`) and writes filters back (`ExploreView.tsx:249-264`).
9. Explore role/status gate: `catalogProducts` = `isAdmin ? products : published-only` (`ExploreView.tsx:335`), applied again in `filteredProducts` (`:379-384`); counts/price range derive from `catalogProducts` (`:340-369`).
10. Home filter pipeline `displayedProducts` = search + category + tag only (`HomeView.tsx:204-251`) — **no status gate**.
11. PDP resolves in RAM, then loading → error → not-found (`routeWrappers.tsx:106-211`).
12. Personalize resolves `find(id)` or `products[0]`, then loading/error/empty/404 (`routeWrappers.tsx:225-310`).
13. Cart handoff is props-up only: `onAddToCart` (`AppRoutes.tsx:160,177,196,212,228`) → `MainApp.handleAddToCart` (`App.tsx:214`) → `useCartStore.addToCart` (`useCartStore.ts:31`).
14. PDP 3D entry: `ThreeModelViewer` (`ProductDetailView.tsx:5,552`), gallery fallback `:526`.
15. PDP reviews: lazy load on tab open (`ProductDetailView.tsx:206-226`) via `listProductReviews` → **live Supabase only** (`reviewService.ts:50-67`), no mock branch.

## 3. Defects

| ID | Sev | Symptom (user-visible) | Repro | file:line | Root cause | Mock impact | Fix |
|---|---|---|---|---|---|---|---|
| D-01 | **P0** | Live storefront is empty: `/` says "0 bản vẽ", `/explore` shows empty-catalog card, and every `/products/:id` deep link returns "Không tìm thấy bản vẽ CAD này" — although DB has 10 products | default `.env` (`false`), open `/` then `/explore`, then `/products/<any id from DB>` | `database.ts:251-272` + `20261010_harden_rls.sql:319-321`; states `HomeView.tsx:277`, `ExploreView.tsx:475,481` | 9 rows `draft` + 1 `under review`; public-read policy admits only `published`; nothing in the app can publish them | Hidden in mock (6 published fixtures) | S/M (publish or seed data) |
| D-02 | **P1** | Logged-in **designer** sees their own draft/under-review items as normal sellable cards on `/` (price + "Đặt in 3D" reachable), while the same products are missing from `/explore` | login as designer owning a draft; open `/` → draft card listed; open `/explore` → same item absent | `HomeView.tsx:204-251` (no status filter) vs `ExploreView.tsx:335,379-384` (filters) + designer RLS `20261024090000_designer_publish.sql:22-24` | Home filter pipeline never checks `status`; RLS *widens* the row set for its owner | Not reachable in mock: mock storefront path already returns published-only (`index.ts:156-161`) | S |
| D-03 | **P1** | Demo mode is not offline: opening the **Đánh giá** tab on any PDP fires a live Supabase query with a `demo-product-*` id | set `VITE_MOCK_MARKETPLACE=true`, `/products/demo-product-01` → tab "Đánh giá" → network `GET /rest/v1/reviews`; if Supabase is down the tab shows "Không tải được đánh giá sản phẩm" | `ProductDetailView.tsx:206-226` → `reviewService.ts:50-67` | reviews service has no `isMockMarketplace()` branch (unlike catalog `useCatalogData.ts:144-148`) | ⚠️ demo depends on live DB | S |
| D-04 | P2 | `/personalize` (no id) silently opens an arbitrary model (`products[0]`) — user cannot tell which model they are customising, and can never pick another | open `/personalize` on a catalog with >1 product → editor opens on whichever row came back first | `routeWrappers.tsx:229` | fallback `products[0]`; no picker, no "mẫu đang chọn" label | Same, but at least deterministic | S |
| D-05 | P2 | Price filter lies for digital-only products: "Dưới 100k" always matches them (they have `pricePhysical=0`), and `price-asc` always puts them first even when `priceDigital` is e.g. 189.000đ | `/explore` → filter price "Dưới 100k" / sort "Giá tăng dần" → digital-only `demo-product-01` (physical 0, digital 189.000) appears as cheapest | `ExploreView.tsx:435-439,447-449` | filters/sort use `pricePhysical` only, ignoring `priceDigital` | Mock reproduces exactly (fixture `pricePhysical: 0`) | S/M |
| D-06 | P2 | Same search query gives different results on `/` vs `/explore`: Home does not search `supported_materials` | search "PETG" → `/explore` returns models supporting PETG; `/` returns nothing | `HomeView.tsx:207-215` vs `ExploreView.tsx:418-426` | two hand-written filter implementations, already diverging | Mock reproduces | S |
| D-07 | P2 | Unpublished PDP looks like a deleted product: "Không tìm thấy bản vẽ CAD này … có thể đã được lưu trữ hoặc thay đổi mã định danh" — never says "chưa xuất bản" | as designer, open `/products/<own draft id>` → not-found copy | `routeWrappers.tsx:176-211` | route only knows "product not in RAM"; no distinction between deleted, never-existed and not-published | N/A (mock listPublished filters earlier) | S |
| D-08 | P2 | Admin on `/explore` sees drafts/under-review rows mixed with published ones and cards carry no status indicator | login admin → `/explore` → draft rows appear indistinguishable from live products | `ExploreView.tsx:335` (`isAdmin ? products : …`) | admin preview bypasses the published gate without a "nháp/chờ duyệt" badge on the card | mock admin `listAll` branch (`index.ts:146`) | S |
| D-09 | P3 | A `products` row missing `status` would be treated as published on both storefront surfaces | only reproducible with a row without status (schema forbids) | `mappers.ts:212`, `ExploreView.tsx:335,380` | `|| 'published'` / `(p.status || 'published')` fallbacks | N/A | S |
| D-10 | P3 | Empty storefront never distinguishes "DB has no products" from "RLS hides every product" — PM sees a plain empty state with no diagnostic | `/explore` with all-draft DB → only "kho mẫu đang trống" copy | `HomeView.tsx:277`, `ExploreView.tsx:475,481` | `[]` is treated as honest data by design (`useCatalogData.ts:151-152`); no admin-only hint | N/A | S |

## 4. Missing / empty / error states

| Surface | Loading | Error | Empty | Not found | Unpublished |
|---|---|---|---|---|---|
| `/` Home | ✅ skeleton `HomeView.tsx:855` | ✅ `:871` + stale warning `:844` | ✅ `:904-906` | n/a | ❌ no status gate `:204-251` |
| `/explore` | ✅ `ExploreLoadingSkeletons.tsx` (`:22,63,84,112`) via `ExploreView.tsx:472` | ✅ `:473` (+ warning `:474`) | ✅ `ExploreEmptyCatalog.tsx:42` / `ExploreEmptyCatalog.tsx:142` (`ExploreEmptyFilter`) | n/a | ✅ filtered `ExploreView.tsx:335,379-384` |
| `/products/:id` | ✅ `routeWrappers.tsx:122-134` | ✅ `:136-174` (retry + quote CTA) | n/a | ✅ `:176-211` | ❌ shown as "not found" (D-07) |
| `/personalize` | ✅ `:245` | ✅ `:248-271` | ✅ no-id `:275-308` | ✅ `:310` | n/a |
| `/quote` | ✅ panel-level | ✅ pricing-unavailable reasons `QuoteSummaryPanel.tsx:~250-260`; RFQ error toast `QuoteRfqDemoBlock.tsx:42-47` | n/a | n/a | n/a |

Missing: an explicit RLS/permission-denied state on any storefront surface (D-10); a status badge for non-published rows shown to admin (D-08).

## 5. Mock readiness verdict: ⚠️ một phần (storefront data path ✅, PDP reviews ❌)

✅ Evidence that the storefront is already mock-aware: `useCatalogData.ts:144-148` branches list; realtime skipped `:188`; materials/printers/accessories from fixtures `:80-94, :253`; write handlers no-op/fail honestly `:286, :327, :341`; mock fixtures contain 6 `published` + 1 `Under Review` (`mock/fixtures.ts:77,109,141,171,199,227,269`) so Home/Explore/PDP/Personalize render real cards from mock; `getMarketplace()` hard-throws outside mock so live code cannot silently read mock state (`index.ts:380-388`).
⚠️ Gaps: PDP reviews tab calls live Supabase unconditionally (D-03); `/quote` demo RFQ is role-gated to `buyer` (`index.ts:165` `requireActor`) so designer/admin viewers get an error toast; mock storefront path filters `published` while live does not — behaviour differs (D-01/D-02 hide it).
Verdict: runnable end-to-end as buyer demo **only while the live DB is reachable**; not a true offline demo.

## 6. Test coverage gaps

`npm run test:unit` (real run this session): **670 tests / 207 suites / 670 pass / 0 fail**, ~2.66 s, exit 0. (AGENTS.md still claims "71 test" — stale.)
Only 2 of 51 test files reference these views at all: `tests/unit/mockUx.test.ts`, `tests/unit/mockSettings.test.ts` — both are `readFileSync` source-string assertions (`mockUx.test.ts:18,27`), not behaviour. No DOM/render stack in `tests/unit` (`@testing-library`/`react-dom/server` absent) ⇒ **0 render tests** for Home/Explore/PDP/Personalize/Tool3D.
Untested concrete behaviour: Home-vs-Explore status-filter divergence (D-02); PDP view of an unpublished id (D-07); `products[0]` fallback of `/personalize` (D-04); price filter/sort on digital-only rows (D-05); search-field parity (D-06); mock/live branch selection and the `useCatalogData` race guards (`:132-150`); `listProductReviews` in mock mode (D-03).

## 7. Top 5 ưu tiên (must work on mock before DB linking)

1. **P0 D-01** — make live storefront non-empty (publish ≥1 product or seed demo rows); today every buyer entry point dead-ends in an empty state.
2. **P1 D-02** — one visibility rule for the buyer storefront (filter `status==='published'` in Home, or filter once in `useCatalogData` for non-admin and let admin surfaces opt into `listAll`); remove the Home/Explore divergence.
3. **P1 D-03** — route PDP reviews (and any remaining `services/*`) through the marketplace port so mock mode is genuinely 0-network.
4. **D-07/D-04** — honest states: "chưa xuất bản" instead of "không tìm thấy"; explicit model choice on `/personalize` instead of `products[0]`.
5. **Test gap** — add behaviour tests for status filtering + price filter on digital-only rows; current 670 tests exercise none of the 5 storefront views.

**Plan cross-reference** (`docs/superpowers/plans/2026-11-16-mock-first-marketplace.md`): confirmed partly implemented already — `M0-02` (ports/store), `M1-01` (mock catalog + published products), `M1-05` (mock settings/materials) are live in code (`useCatalogData.ts:144-148`, `index.ts:156-161`, `mock/fixtures.ts`). Findings change/qualify: `M1-02` (digital PDP) is *not* complete while reviews still hit Supabase (D-03); `M4-02a` admin catalog exists but storefront surfaces still lack a status indicator (D-08). No task in the plan covers the live-DB-empty storefront (D-01) or the Home status-filter gap (D-02).
