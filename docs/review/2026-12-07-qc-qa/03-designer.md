<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# QA-03 — Designer flow: upload → publish → royalty → payout

`task-7` · qa-designer · READ-ONLY audit. Live: `VITE_MOCK_MARKETPLACE=false` (`.env:11`), dev server :3000.
DB now: `designer_profiles`=3, `products`=10 (9 draft / 1 under review), **0 published**.
Gates run: `npm run test:unit` → **670 pass / 0 fail** (incl. mockDesigner, productStatus, productPublish, designerRoyalty, fileStorage).
Method: graphify + code + migrations read. No browser automation in this session → no click-through screenshot evidence; all repros are code-path provable.

## 1. Flow inventory

| # | Surface | Entry | Component | Mutation | DB object |
|---|---|---|---|---|---|
| 1 | `/designer`, `/designer/:tab` | `AppRoutes.tsx:366-411` | `DesignerDashboardShell.tsx:7` → `DesignerDashboardView.tsx:57` | tab = URL param | — |
| 2 | Own listings | `DesignerDashboardView.tsx:199` | `DesignerModelsManagerTab.tsx:247` → `DesignerModelsTable.tsx` | `updateProduct`/`deleteProduct` | `products` |
| 3 | Upload cad | `DesignerUploadWizardTab.tsx:245` | validate → upload → insert | `insertProduct` + `AssetService.createDigitalAsset` | `storage cad-files`, `products`, `digital_assets` |
| 4 | Publish | `DesignerModelsManagerTab.tsx:159` | toggle draft⇄under review | `dbService.saveProduct` (upsert) | `products` |
| 5 | Royalty | `designerRoyalty.ts:8` | `dbService.getDesignerRoyaltyByIds` `database.ts:1159` | read-only | `designer_profiles.royalty_percent` |
| 6 | Payout info | `DesignerPayoutsTab.tsx:96` | `useDesignerAdminStore.ts:377/418` | RPC `get_my_payout_info` / `upsert_my_payout_info` | `designer_payout_info` |
| 7 | KYC | admin only: `Group3CustomersPanel.tsx:174` | `dbService.updateUserKyc` `database.ts:584` | update | `user_profiles.kyc_status` |
| 8 | Mock switch | `mode.ts:43` | `index.ts:380` throws if live | sessionStorage | — |

## 2. Publish state machine

| Actor | From | To | Mechanism | Authorising policy / guard | UI reality |
|---|---|---|---|---|---|
| designer | — | `draft` | `insertProduct` | `vcube_products_designer_insert_pending` #13:27-30 | mock wizard only (`DesignerUploadWizardTab.tsx:335`) |
| designer | — | `under review` | `insertProduct` | same policy (status list includes `'under review'`) | **live wizard** (`:335` → `resolveStoredProductStatus` `productPublish.ts:77`) |
| designer | `draft` ⇄ `under review` | `saveProduct` upsert | `vcube_products_designer_update_pending` #13:33-37 (USING + WITH CHECK) | `DesignerModelsManagerTab.tsx:159`, `productStatus.ts:107` |
| designer | any | `published` | **blocked 42501** | WITH CHECK excludes `published` | no live button — `DesignerModelsTable.tsx:143` is `mockMode &&`; mock DOES allow: `mock/designer.ts:326` |
| designer | `published` | any | **blocked** (USING fails) | #13:33 USING | edit gated `DesignerModelsManagerTab.tsx:88`; **delete NOT gated** `DesignerModelsTable.tsx:172` |
| designer | own non-published | (deleted) | `deleteProduct` | `vcube_products_designer_delete_pending` #13:40-43 | `DesignerModelsTable.tsx:178` |
| admin | draft/under review/pending | `published` | `saveProduct` upsert | `vcube_products_admin_all` #3:323-325 + publish guard (ảnh/giá/license) `publishGuard.ts:33` | `AdminProductEditorForm.tsx:319` |
| admin | `published` | any | upsert | same; guard only warns (`publishGuard.ts:52`) | admin editor |
| public/anon | — | read `published` only | — | `vcube_products_public_read` #3:320-321 (`status in ('published','Published')`) | — |

**FL-2a verdict: HOLDS at DB level.** No designer write can reach `published`; no UI path in live offers it. Royalty self-raise is separately blocked by trigger `fn_protect_designer_profile_privileged_columns` #6:34-37/62-74 (allow-list; `royalty_percent` absent ⇒ 42501).

## 3. Step-by-step trace (live upload → review)

1. `DesignerUploadWizardTab.tsx:258` `validateCadFile` — allowlist ext, size>0, ≤150 MB (`fileStorage.ts:26,75-98`).
2. `:271` blocks if no image (`images.length===0`) — matches publish guard (`productPublish.ts:98`).
3. `:350` `buildCadStoragePath(user.id, name)` → `cad/<uid>/<uuid>/<file>` (`fileStorage.ts:174-186`); policy requires `foldername[1]='cad'`, `[2]=auth.uid()`, no `..`, len≥3 (`20261013110000:61-72`). ⚠️ **replaced by #16** into 4 split policies (`20261114:164-209`) — insert is not the `FOR ALL` one; UPDATE/DELETE additionally guarded by `fn_asset_sold`.
4. `:351` `getCadFileStorage().upload` → Storage error ⇒ real throw (`fileStorage.ts:267-274`).
5. `:358` `onAddNewProduct` → `handleAddNewProductForDesigner` (`DesignerDashboardView.tsx:104`) → `insertProduct` (`useCatalogData.ts:408`). Payload `designer_id` present only because wizard sets `designerId: user.id` (`:293`); `buildProductRowPayload` `database.ts:240`. Missing ⇒ 42501.
6. `:360` product saved → `:364` `AssetService.createDigitalAsset` (policy `vcube_digital_assets_designer_all` = `designer_id = auth.uid()`, `20261010:637-639`).
7. Catch `:388-393`: deletes Storage object; if product already saved it stays ⇒ **orphan product w/ dead file** (D-07).
8. Admin publishes via `saveProduct` (upsert, admin-all) + readiness guard.
9. Designer sees published row via `vcube_products_designer_read_own` (#13:22, all statuses) but cannot mutate it.
10. Buyer purchase → `digital_assets` `storage_path` → `order_files` (`orderService.ts:510-520`); royalty % resolved `database.ts:1159`.

## 4. RLS ↔ UI mismatch list

| # | UI expectation | DB reality | Where |
|---|---|---|---|
| M1 | "Xoá" always shown for own rows; success toast after delete | published/other-owner delete = **0 rows, no error** ⇒ false success | `DesignerModelsTable.tsx:172` · `database.ts:313-325` · `useCatalogData.ts:499-507` |
| M2 | `/designer` shows "no products" when list is empty | RLS `select('*')` may legitimately return 0 (or query may throw) — view has **no loading/error prop** | `AppRoutes.tsx:375-384` (admin routes do pass them: `:426-427`) |
| M3 | KYC approved ⇒ designer looks verified | admin KYC writes `user_profiles.kyc_status`; designer badge/filter reads `designer_profiles.verified_status` (only `promoteUserToDesigner` writes it) | `database.ts:584-596` vs `useDesignerAdminStore.ts:39,217`; `designerService.ts:77` |
| M4 | "Tổng quan" numbers = my studio | `products` prop = all published rows (public read) + own; Overview sums unfiltered | `DesignerOverviewTab.tsx:108-109` |
| M5 | Rows without `designer_id` are mine if name matches | name fallback can claim another author's row ⇒ edit 42501, delete silent 0 | `DesignerModelsManagerTab.tsx:249-258` |
| M6 | Payout save for any designer-role account | `upsert_my_payout_info` raises 42501 if no `designer_profiles` row; also raw "forbidden" text (not mapped) | `20261013090000:159-161` · `useDesignerAdminStore.ts:192-201` |
| M7 | Column-level: client may `select('*')` designer_profiles | SELECT revoked; only 12-column grant ⇒ 42501 on `*` | `20261011090000:6-7` (all current callers are safe: `workshop/designers.ts:21`, `useDesignerAdminStore.ts:39`) |
| M8 | Designer edits own published product | USING fails ⇒ 0 rows + silent (UI edit gate hides it, so latent) | #13:33 |

## 5. Defects

| ID | Sev | Symptom | Repro | file:line | Root cause | Mock impact | Fix |
|---|---|---|---|---|---|---|---|
| D-01 | **P1** | Delete reports success while RLS deleted nothing; row resurrects on refresh | admin publishes designer's product → log in as that designer → `/designer/models` → Xoá → toast "Đã xóa sản phẩm thành công!"; reload row is back | `DesignerModelsTable.tsx:172-180`, `database.ts:313-325`, `useCatalogData.ts:493-507` | `.delete()` not chained with `.select('id')`; 0 affected rows indistinguishable from success; button has no `isDesignerEditableStatus` gate | mock throws `not_editable` (`mock/designer.ts:373`) → mock is honest, live is not ⇒ demo/live divergence | S (add `.select('id')` + length check; disable button by status) |
| D-02 | **P1** | KYC approval never verifies a designer; badge stuck "Pending" | admin → KYC tab → approve a designer → `/admin/designers` still shows Pending; `designer_profiles.verified_status` unchanged | `database.ts:584-596`, `user_profiles` trigger baseline `:1465-1469`, `useDesignerAdminStore.ts:39,217`, `designerService.ts:61-85` | two parallel truth columns, no write bridging them; mock `reviewKyc` writes a third place (`adminPeople.ts:309-340`) | mock approval ≠ live approval surface | M (decide one source; write both or derive) |
| D-03 | **P1** | Mock-first contract drift: `/designer` bypasses `MarketplacePort`, so phase-D live adapter swap cannot replace it | grep `marketplace/mock` in `src/frontend/**` → 15+ hits; designer view imports reducers + sessionStorage directly | `DesignerDashboardView.tsx:15-23,80-102`; `DesignerPayoutsTab.tsx:12-24`; `adminPeople`/`ledger`/`settings`/`print` likewise | port `ports.ts` has only `designer.listOwnProducts/sales` read APIs; mutations were never added, so UI wrote storage itself (self-admitted shortcut `DesignerDashboardView.tsx:96-97`) | HIGH: designer publish/edit/delete + payout exist only as mock-store writes; live path is a *different* code path (`useCatalogData`) with different semantics (D-01) | L (add designer mutations to port; route UI through it) |
| D-04 | P2 | `/designer` cannot distinguish loading / query error / truly empty | throttle network or RLS error → page says "no ấn phẩm" with no retry | `AppRoutes.tsx:375-384` vs `:421-427` | view props lack `productsLoading/productsError` although `useCatalogData` provides them | none (mock always has data) | S |
| D-05 | P2 | Overview totals count other authors' published products | designer A opens Tổng quan → prints/downloads include designer B's catalogue | `DesignerOverviewTab.tsx:108-109`; `DesignerModelsManagerTab.tsx:247` filters but Overview does not | ownership filter applied per-tab instead of once at source | mock state is per-actor so hidden | S |
| D-06 | P2 | Name-based ownership fallback claims legacy rows | give two designers the same `display_name`; rows with `designer_id NULL` appear in both studios | `DesignerModelsManagerTab.tsx:253-257` | fallback matches `products.designer` text to `profile.displayName` | mock has `designerId` on every row ⇒ never exercised | S |
| D-07 | P2 | Upload partial write: `digital_assets` failure leaves product row, deletes file | force asset insert error (e.g. revoke policy) → product exists, file gone, retry creates a duplicate | `DesignerUploadWizardTab.tsx:358-392` | no compensation for step (2) — only `productSaved` guards image cleanup | mock never calls asset service | M (rollback product or defer product write) |
| D-08 | P2 | Payout tab for designer-role without profile: dead-end retry; raw "forbidden" on save | user with role `designer`, no `designer_profiles` row → Quyết toán shows "Tài khoản chưa có hồ sơ nhà thiết kế." + Retry that can never pass | `useDesignerAdminStore.ts:388-394,418-440,192-201`; `20261013090000:159-161` | RPC contract requires profile row; error mapping covers only missing-table case | mock uses actor fixtures ⇒ unreachable | S |
| D-09 | P2 | Royalty is display-only: no UI shows a designer their rate or sales-to-payout math | `/designer` payouts has no royalty %, `/designer/overview` has no real sales | `designerRoyalty.ts:8` used only in `database.ts:1159`; `DesignerPayoutsTab.tsx:424` mock-only ledger | product surface never wired to `royalty_percent` | mock ledger shows royalty; live shows "Chưa nối bảng quyết toán" (`:376`) | M |
| D-10 | P3 | Payout history renders fixture array; empty today, fabricated if populated | set `PAYOUT_TRANSACTIONS` non-empty → live tab shows fake payouts | `DesignerPayoutsTab.tsx:100` + `src/data/mockData.ts:189` | constant import kept in live branch | none | S (delete import) |
| D-11 | P3 | Legacy writer would 42703 + violates no-localStorage rule if ever called | call `workshopService.saveDesignerProfile` → columns `cover_url/social_links/default_royalty_percent/license_mode/badge_tier/payout_bank_info/total_sales_count/total_royalties_earned` don't exist in baseline | `src/backend/services/workshop/designers.ts:88-103`; baseline cols only 15 | dead code; store already documents avoiding it (`useDesignerAdminStore.ts:10-17`) | none | S (delete) |
| D-12 | P3 | Product id `prod-<epoch-ms>` collides in same millisecond | two tabs publish simultaneously | `DesignerUploadWizardTab.tsx:288` | `Date.now()` not unique; `products.id` is text (`baseline:products.id`) | mock uses its own counter | S (`crypto.randomUUID()`) |

## 6. Missing states

- **Loading / error for `/designer` catalogue** — only "empty" (D-04).
- **Submitted-successfully state** after wizard live save: toast says "Sản phẩm đang chờ duyệt", but the row's true status is `under review`; models tab label `Chờ duyệt` — consistent, but there is **no "waiting for admin" explanation/badge on Overview**.
- **Rejected-by-admin state** — `products.status` has no `rejected`; admin can only set `draft`/`archived`. Designer is never told why a submission was declined.
- **Verified/KYC state for designer** — no designer-facing KYC submission UI at all; only admin `user_profiles.kyc_status` (D-02).
- **Payout-ready state** — payouts tab permanently shows "Chưa nối bảng quyết toán" (`DesignerPayoutsTab.tsx:376`); `availableBalance` never passed (`DesignerDashboardView.tsx:272`).
- **Sold-immutable state** — mock implements `sold_immutable` (`mock/designer.ts:256-266`), live has no equivalent guard on `products` edits; only storage `fn_asset_sold` protects the object.

## 7. Mock readiness verdict

**NOT ready to stand in for the live designer flow — mock is a different product.**

- Mock **lets the designer publish themselves** (`mock/designer.ts:326-358`, documented `:11-12`) while live is admin-only. Anyone demoing then going live loses the publish button entirely (it is `mockMode &&` at `DesignerModelsTable.tsx:143`). Acceptable as a demo device, **must be labelled** in the phase-D handoff.
- Mock **owns its own mutation surface**, bypassing `MarketplacePort`: `DesignerDashboardView.tsx:15-23` imports `createProduct/updateProduct/deleteProduct/publishProduct` + `loadMockState/saveMockState` straight into the view, writing sessionStorage at `:94-95`; the port only exposes `designer.listOwnProducts`/`sales` (`ports.ts`). The code itself flags cache staleness (`:96-97`). ⇒ phase D cannot swap one adapter; the designer journey needs a real port API + view refactor (**D-03**, the single largest mock-first debt).
- Mock **is better than live** on delete semantics (throws `not_editable`) — proving D-01 is a live-only bug hidden by the mock.
- What the mock *does* correctly and should be preserved as the contract: ownership check (`requireOwnedProduct:105`), sold immutability (`:153-155`), editable-status gate (`:268-279`), publish readiness (`:337-348`), self-payout ledger without PII (`DesignerPayoutsTab.tsx:424+`).

## 8. Test gaps (670 pass, but)

Covered: `mockDesigner.test.ts`, `productStatus.test.ts`, `productPublish.test.ts`, `productPublishGuard.test.ts`, `designerRoyalty.test.ts`, `fileStorage.test.ts`, `mockLedgerDesigner.test.ts`.
Missing — every live-path bug above is untested:
1. No test for `dbService.deleteProduct` vs 0-affected-rows (D-01) — needs a fake supabase asserting `.select('id')`.
2. No test for `useCatalogData.handleUpdateProduct/handleAddNewProduct/handleDeleteProduct` live branches (mutation + rollback).
3. No test for `useDesignerAdminStore.loadMyPayoutInfo/saveMyPayoutInfo` error mapping incl. `42501`/`forbidden` (D-08).
4. No test for ownership selection in `DesignerModelsManagerTab` (name fallback, D-06).
5. No test asserting KYC write/read column parity (D-02).
6. No contract test that `/designer` UI uses only `MarketplacePort` (D-03) — a grep-based gate would catch the drift.
7. No React render test at all for `DesignerDashboardView` / `DesignerModelsTable` (button gating by status).

## 9. Top 5 priorities

1. **D-01** — stop the false delete success (real data-honesty bug, reachable today after any admin publish). S.
2. **D-03** — extend `MarketplacePort` with designer mutations and route the view through it; otherwise phase D rewrites the whole designer journey. L, schedule before data linking.
3. **D-02** — collapse KYC/verified into one source of truth (designer badge is a trust signal). M.
4. **D-04 + D-09** — surface loading/error on `/designer`, and show the designer their real royalty rate / sales link. S–M.
5. **D-05 + D-06** — filter ownership once, by `designer_id` only; delete the name fallback. S.
