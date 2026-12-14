<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# QA — Admin back-office (`/admin`, `/admin/:section`)

Auditor: repo-auditor · Task-9 · READ-ONLY (no installs, no server changes, no DB writes)
Tree `4d86a17` · dev server http://localhost:3000 · `VITE_MOCK_MARKETPLACE=false`
Reused task-1 truth: storage policies **14** (not 11), routes **32**, several files >800-line convention.

## 1. Section inventory (nav ↔ panel ↔ service ↔ table)

Nav single source = `src/frontend/components/admin/AdminSidebar.tsx` `ADMIN_NAV_LAYOUT` (L76-127) — **not** `shell/navConfig.ts` (only `DESIGNER_NAV` L32 / `LAB_NAV` L12).
6 groups · **16 items + 1 disabled placeholder** (`ADMIN_NAV_PLACEHOLDER_ID` L10) · 7 aliases (`ADMIN_SECTION_ALIASES` L46-54) · `validSections` 23 (`AdminDashboardView.tsx:181-188`).

| Nav id | Panel (lazy, `AdminDashboardView.tsx`) | Service | Table(s) |
|---|---|---|---|
| overview / group0-overview | `Group0OverviewPanel` L34 | read-only props | orders, products, materials, accessories |
| orders / queue | `Group5ProductionPanel` L38 | `dbService.updateOrderStatus`, `orderService.refundOrder` | orders, order_items, order_files, order_refunds |
| users / customers | `Group3CustomersPanel` L36 | `customerProfileService` | customer_profiles, user_profiles, kyc_records |
| designers | `Group2DesignersPanel` L35 | `designerService`, `designerRoyalty` | designer_profiles, designer_payout_info, digital_assets |
| products | `AdminProductsPanel` L44 | `dbService.saveProduct/insertProduct/deleteProduct` | products, digital_assets |
| partners / workshops / machines | `Group1WorkshopsPanel` L35 | `workshopService` | workshop_profiles, workshop_partners, printer_fleet, workshop_machines |
| inventory | `WarehouseInventoryPanel` L58 | `workshopService` (inventory) | workshop_materials, material_inventory_logs |
| materials / hardware / pricing / pricing-engine / pricing-setup / cost-rules / quote-calc | `Group4PricingEnginePanel` L37 | `settingsService.savePricingConfig` | materials, accessories, pricing_configs (view `pricing_config`) |
| storefront | `AdminStorefrontPanel` L47 | `dbService.saveSiteContent` | site_content, app_settings |
| seo | `AdminSeoPanel` L50 | `dbService.saveSiteContent` + `scripts/gen-seo-files.mjs` (build-time) | site_content |
| settings | `AdminSettingsPanel` L53 | `settingsService` | app_settings, setting_audit |
| audit-log | `AdminAuditLogPanel` L62 | `auditLogService` | setting_audit |
| *disabled* `money-coming-soon` | **no panel** (intentional L110-115) | — | — |

**Nav↔panel drift: none in either direction** — every nav item has a tab, every tab id is in `ADMIN_NAV_LAYOUT` + `validSections`. Labels come from one source (`findAdminNavEntry` L182; settings tab reuses it L576). Caveat: `Group4PricingEnginePanel` serves **7 URL sections** (4 aliases + materials/hardware/quote-calc) — intentional, documented L52-88.

## 2. Critical operations trace

**2.1 Publish product** — `AdminProductsPanel` → `AdminProductEditorForm` → `onAddProduct`/`onUpdateProduct` (`AppRoutes.tsx:438,474`) → `useCatalogData.handleUpdateProduct:422` / `handleAddNewProduct` (~L400) → `dbService.saveProduct:297` / `insertProduct:274`.
Pre-write gate: `publishGuardForSave` (`backend/lib/publishGuard.ts:84`) → `publishGuardFailure:30` → `evaluatePublishTransition`. Blocks only **entering** publish when readiness fails; already-published legacy → `console.warn` only (`:46-52`). Panel also pre-validates and shows exact reasons (`AdminProductsPanel.tsx:199-200,271-272`).
DB: `upsert products`; admin via `vcube_products_admin_all` (#3), designer via 4 policies (`20261024090000_designer_publish.sql:22,28,34,41`). **No DB-side readiness enforcement** (`publishGuard.ts:14-20` states the bypass).

**2.2 Refund order** — `AdminOrderDetailPanel` → `RefundOrderDialog` (103 lines; reason required, amount read-only, `submitting` locks both buttons L49-52, no backdrop/Esc close L45-46, explicit "không thể hoàn nguyên" warning L59-68) → `orderService.refundOrder:635` → `supabase.rpc('refund_order'):649`.
DB (`20261113_admin_containment.sql:11-58`, tightened `20261114_w21_containment.sql:275-310`): admin/service only (42501), must be `paid`, **full refund only** `|amount−total|≤0.5` (22023), reason required, one transaction = `payment_status='refunded'` + revoke `order_files` + insert `order_refunds`; retry idempotent, conflict → `23505`. Grants: `revoke … public, anon; grant … authenticated, service_role` (#15:55-58).

**2.3 Change pricing formula** — `Group4PricingEnginePanel` → `PricingConfigPanel` (991 lines) → `onUpdatePricingConfig` → `useSiteSettings.handleUpdatePricingConfig:124` → `savePricingConfigAudited` → `settingsService.savePricingConfig:934` (+ `setting_audit`, cache, realtime). Writes go to **table `pricing_configs`** (`vcube_pricing_configs_admin_write`, #3); `pricing_config` is only the compatibility **view** — reading OK, writing would fail.

**2.4 Edit site content** — `AdminStorefrontPanel`/`AdminSeoPanel` → `buildSiteContentPatch` (`useSiteSettings.ts:~205`) → `handleUpdateSiteContent:164` → `dbService.saveSiteContent` (merged full object, OPS-24). Failure → **rollback** global state + real result (`:190-198`); panel has `beforeunload` dirty guard (`AdminStorefrontPanel.tsx:75`).

**2.5 Advance production stage** — `Group5ProductionPanel.persistStage:297` → client guard `stageMoveOf:299` → `dbService.updateOrderStatus:305` → `orderStatus.updateOrderStatus:51` → `printFileStageGuard:23` (V1 gate: entering printing needs verified print files) → `UPDATE orders:73`. Success → `loadOrders()` re-reads DB, *then* `onUpdateOrderStatus` only syncs RAM (`:313-315`). Failure → real error toast, no state change.
DB (`#15:64-91` `fn_orders_stage_gate`): **no admin bypass** (only `service_role`), no stage skipping (`v_new > v_old+1` → 42501), stage ≥3 requires `paid`, blocks `cod`. Plus `trg_orders_insert_guard` (#16:244-261) and `revoke select,update,delete,references on orders from anon` (#16:237).

## 3. UI ↔ RLS/trigger contract

| Write | UI assumes | DB enforces | Mismatch |
|---|---|---|---|
| publish product | readiness OK ⇒ save works | RLS only (admin-all / designer 4 policies) | **Readiness client-only**; direct PostgREST can publish incomplete product (`publishGuard.ts:14-20`) |
| refund order | full refund + reason | admin-only, paid-only, full-only ±0.5, reason, atomic revoke+ledger, 23505 retry | none material; UI read-only amount matches DB full-only rule |
| pricing formula | optimistic set, then save | `vcube_pricing_configs_admin_write` | **no rollback** on failure (`useSiteSettings.ts:126-129`) → shows unsaved formula |
| site content | patch → merge → save | `site_content` admin write | none — rollback implemented (`:190-198`) |
| advance stage | one step; paid; no COD | same rules in `fn_orders_stage_gate`, no admin bypass | client `stageMoveOf` re-implements DB rule (drift risk); print-file gate client-only (`orderStatus.ts:7-8`) |

## 4. Defects

| ID | Sev | Symptom | Repro | file:line | Root cause | Mock impact | Fix |
|---|---|---|---|---|---|---|---|
| D1 | **P1** | Mock mode dead in 12/16 sections: workshops/machines, inventory, pricing/materials/hardware/quote-calc, audit-log still call live services | `VITE_MOCK_MARKETPLACE=true` → open `/admin/partners`, `/admin/inventory`, `/admin/pricing`, `/admin/audit-log` | `Group1WorkshopsPanel.tsx:3,122,152,187,227` (0 mock refs); `WarehouseInventoryPanel.tsx` (0); `AdminAuditLogPanel.tsx:132`; `PricingConfigPanel.tsx:15`; `WorkshopEstimatorBOM.tsx:4` | panels import `dbService`/`WorkshopService`/`settingsService` directly, no `getMarketplace()` branch | demo breaks or hits live Supabase | M |
| D2 | **P1** | Pricing formula shows SAVED after failed save | edit formula → make save fail (offline/revoke) → UI keeps new numbers | `useSiteSettings.ts:126-129` (`setPricingConfig` before `savePricingConfigAudited`; catch only warns) | optimistic state without rollback (unlike site content `:190-198`) | mock returns `DEMO_READ_ONLY` before set — only live affected | S |
| D3 | **P1 (known)** | Publish-readiness + print-file gates bypassable via direct API | PostgREST `upsert products status=published` missing license; or `UPDATE orders SET status_stage_index=3` | `publishGuard.ts:14-20`; `orderStatus.ts:7-8` | no DB CHECK/trigger (documented BLOCKED_RUNTIME) | mock has its own gates | L |
| D4 | P2 | Stage rule duplicated client + DB, can drift | change `fn_orders_stage_gate`, client message/logic unchanged | `Group5ProductionPanel.tsx:299` vs `20261113_admin_containment.sql:64-91` | two hand-maintained copies | mock uses client copy only | S |
| D5 | P2 | Unsaved pricing edits vanish on section change | type in `/admin/pricing` → click another section → back | `AdminDashboardView.tsx:388-403` (`pricingTab`, `keepAlive:false` L402) | unmount chosen to avoid duplicate DOM ids (comment L400-401); no dirty guard | same | S |
| D6 | P2 | Mock refund reports `revokedFiles: 0` (hardcoded) → misleading "0 files revoked" | mock mode → refund paid order | `AdminOrderDetailPanel.tsx:185` | mock adapter stub returns literal 0 | wrong demo number | S |
| D7 | P2 | Admin surface exceeds repo's ≤~800-line convention | n/a | `Group5ProductionPanel.tsx` **1375**; `PricingConfigPanel.tsx` **991**; `AdminDashboardView.tsx` **759** | never split after Phase 4 | n/a | M |
| D8 | P2 | Adding a nav item needs 3 synchronized lists (nav layout / `validSections` / `tabs`) | add section, forget one → dead nav entry or blank panel | `AdminSidebar.tsx:76-127`; `AdminDashboardView.tsx:181-188,440-551` | no single derived list | n/a | M |
| D9 | P3 | Audit log capped at `AUDIT_LOG_LIMIT`, no pagination — older changes unreachable | audit-log beyond cap | `AdminAuditLogPanel.tsx:30,232` | fixed limit in service | n/a | S |
| D10 | P3 | Production list loads ALL orders client-side, no server range | many orders | `Group5ProductionPanel.tsx:183` (`dbService.getOrders()`, no range) | `getOrders` has no limit/offset | n/a | S |

## 5. Missing states

Mostly good: products has loading skeleton + `error` with "Thử lại" (`AdminProductsPanel.tsx:448-478`); group1 tabs have `Skeleton`/`EmptyState`/error (`group1/WorkshopsTab.tsx:89,97,112`, `PartnersTab` 3, `MaterialsTab` 2, `FleetTab` 2); Group3 6 × EmptyState, Group2 4, inventory 3; audit-log has empty + error (`AdminAuditLogPanel.tsx:200,210,295`); storefront has beforeunload guard.
Gaps: **no RLS-denied vs empty distinction** anywhere (a 42501 renders as generic error/empty, no "bạn không có quyền" branch); D5 unsaved-form loss; D9 truncated log presented as complete history (only a description line, no "xem thêm").

## 6. Mock readiness verdict

**NOT mock-ready — 6 of 16 canonical sections are mock-safe; 12 are live-only.**
Mock-aware: overview (`Group0OverviewPanel` 2 refs), orders/queue (`Group5` 14), users (`Group3` 6), designers (`Group2` 4), products (`AdminProductsPanel` 5), settings (`AdminSettingsPanel` 6) — all branch on `isMockMarketplace()` and call `getMarketplace()` (`backend/marketplace/index.ts`).
Live-only despite mock flag: **partners, workshops, machines, inventory, pricing, pricing-engine, pricing-setup, cost-rules, materials, hardware, quote-calc, audit-log** (D1). Storefront/SEO are write-guarded by the hook (`DEMO_READ_ONLY`) but read live `site_content` props.
No inline `.from('table')` in any admin component (only a comment at `AdminSettingsPanel.tsx:12`) — the service boundary itself holds; the problem is *which* service is called.

## 7. Test gaps

Existing: pure-logic tests only (`adminAuditRedact`, `adminProductFormModel`, `adminQueues`, `productPublish`, `productPublishGuard`, `productionRules`, `orderRefundResult`, `settingsValidators`, `mockAdmin*`).
Missing: **no component/hook tests** (suite is `tsx --test`, pure functions, no DOM): no test for `persistStage`/`stageMoveOf`↔DB-rule parity, `useSiteSettings` rollback (D2), `RefundOrderDialog` submit lock, mock section gating in `isMockAdminSectionAllowed`, or nav↔`validSections` consistency (D8).

## 8. Top 5 priorities

1. **D1** — make admin mock-complete (or mark the 12 sections "live-only" in UI) so demos don't hit production DB.
2. **D2** — rollback `pricingConfig` state on failed save (copy site-content pattern).
3. **D3** — move publish-readiness + print-file gates into DB (CHECK/trigger/RPC) as planned.
4. **D8/D5** — derive nav+sections+tabs from one list; add dirty guard before unmounting pricing.
5. **D4** — single shared stage-transition rule (client imports DB contract test, or read `allowed_order_transitions` RPC).
