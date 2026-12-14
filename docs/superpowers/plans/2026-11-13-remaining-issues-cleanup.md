<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# Remaining Issues Cleanup Implementation Plan

> **Snapshot 2026-12-14:** plan lịch sử (2026-11-13), giữ nguyên nội dung. Số hiện hành: **16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test**. Riêng câu "8 policy storage trước #16; #16 tách `digital_owner_rw` … ⇒ **11**" ở Review Focus #2 là số đo cũ: migration #16 tách **cả** `digital_owner_rw` **và** `cad_owner_rw`, nên hiện hành là **14**. Nguồn: AGENTS.md §"Số liệu DB thực tế".

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Làm sạch 112 thay đổi còn lại: sửa tài liệu lệch source, nối lại link đã chết trên remote, xác minh chuỗi migration, rồi commit/push theo từng nhóm phụ thuộc — không trộn các luồng công việc.

**Architecture:** Ưu tiên tài liệu trước (để remote không có link 404 và không có claim sai), sau đó chốt schema/migration, rồi commit code theo thứ tự phụ thuộc: order/print core → admin console → designer → workshop → checkout/UI → docs/agents. Mỗi commit là một đơn vị tự build được; push chỉ ở task cuối sau khi `git status` sạch và `npm run check` xanh.

**Tech Stack:** React 19, Vite 6, TypeScript 5.8, Supabase Postgres/RLS, `tsx --test`, Git + `gh` HTTPS credential helper, Supabase CLI/Docker cho blank-DB verification.

**Spec:** `docs/pages/admin-console-deep-dive.md` (§0.2 “Điểm khác biệt”, §10 “Nợ & rủi ro”) + `AGENTS.md` (Definition of Done, migration policy). Đây là plan dọn nợ/commit hygiene, không phải plan phát triển feature mới.

---

## Global Constraints

- Không thêm dependency mới; không đổi hành vi runtime ngoài các thay đổi đã có trong working tree.
- Mỗi commit chỉ chứa **một nhóm công việc**; luôn `git add` đường dẫn cụ thể, **không** `git add -A` / `git add .`.
- Không commit `supabase/legacy/**`, không chạy `docs/security/*.draft.sql`; các file `.draft.sql` chỉ là tài liệu.
- Giữ UI tiếng Việt duy nhất, light-only, icon qua `<Icon>`; không thêm `isVi`/nhánh EN.
- `npm run check` phải không hồi quy baseline trước khi push.
- Không push ở task 1–9; chỉ push ở Task 10 sau khi người dùng xác nhận.
- SSH key hiện không dùng được; push qua HTTPS bằng `git -c credential.helper='!gh auth git-credential' push https://github.com/ThanhJamie/Vcube.git main`.
- Migration phải chạy theo thứ tự tên file; sửa baseline chỉ để sửa thứ tự phụ thuộc, không đổi semantics.
- Mọi doc phải phản ánh source hiện tại; không giữ câu “admin bỏ qua gate”, “confirm_payment_atomic” hoặc “kyc_records” nếu source không còn đúng.

## Pre-commit Gate (chạy trước MỌI commit)

```bash
git diff --cached --check
git diff --cached --name-only
git diff --cached | grep -nE "sb_secret_[A-Za-z0-9]{10,}|eyJ[a-zA-Z0-9_-]{10,}|-----BEGIN (RSA|OPENSSH|PRIVATE)" | head
```

- `git diff --cached --check` rỗng.
- Danh sách staged đúng các path trong task, không có file lạ.
- Không có secret thật trong staged diff.

## Review Focus

Năm failure mode dễ làm hỏng việc commit/push, kèm test tương ứng:

1. **Link chết trên remote, không chết trên máy local** — deep-dive đã push trỏ tới 3 file untracked. Test: `git cat-file -e HEAD:<path>` cho từng target (Task 2).
2. **Doc nói sai source** — admin-portal vẫn mô tả route fallback, payment RPC, admin bypass gate, KYC bảng cũ. Test: grep assertion phải fail trước, pass sau (Task 1).
3. **Chuỗi migration không apply được trên DB trắng** — baseline đã bị reorder, #14–#16 untracked. Test: apply 16 file vào Supabase local/disposable rồi query function/column (Task 3).
4. **Commit nhóm thiếu file phụ thuộc → HEAD không build** — ví dụ admin UI import `printFileReadiness` chưa commit. Test: clean worktree `npm run lint && npm run test:unit && npm run build` sau mỗi commit (Tasks 4–8, Task 10).
5. **Secret/binary lọt vào commit** — test: scan staged diff + untracked files trước mỗi lần commit (Tasks 1–9).

---

## Prerequisites

- [ ] Người dùng đồng ý commit 112 thay đổi còn lại theo các nhóm trong plan này.
- [ ] `.opencode/agent/**` và `.opencode/command/vcube-kickoff.md` là file muốn track (không phải config local tạm).
- [ ] Các file trong `docs/security/applied/**` phản ánh việc đã apply thật; nếu không, sửa status/claim trước khi commit.
- [ ] Có Docker + mạng để chạy Supabase local cho Task 3; nếu không, ghi `NOT RUN — blocked` và không tuyên bố đã verify blank DB.

---

### Task 1: Sửa các claim tài liệu đang lệch source

**Files:**
- Modify: `docs/pages/admin-portal.md:21`, `:37`, `:41`, `:101`, `:120`, `:144`, `:189`, `:214`
- Modify: `AGENTS.md:110`
- Modify: `docs/README.md:83`

**Interfaces:**
- Consumes: source hiện tại của `AdminDashboardView`, `AdminSidebar`, `OrderService`, `Group3CustomersPanel`, `WarehouseInventoryPanel`, `AdminStorefrontPanel`.
- Produces: không có API; chỉ tài liệu đúng.

- [ ] **Step 1: Viết assertion đang fail**

```bash
rg -n "mọi .*:section.*overview|confirm_payment_atomic|Admin hiện \*\*bỏ qua\*\*|kyc_records|workshop_materials|5 tab" docs/pages/admin-portal.md
rg -n "Policy storage.*7\+1" AGENTS.md
rg -n "order_files.*not yet written" docs/README.md
```

Expected: cả 3 lệnh đều in ra match (đang sai).

- [ ] **Step 2: Sửa `docs/pages/admin-portal.md`**

Các thay đổi bắt buộc:
- Dòng 21: `:section` lạ ⇒ **EmptyState “Không tìm thấy mục”**, không redirect về overview.
- Dòng 37: bỏ `confirm_payment_atomic` khỏi luồng admin; ghi `OrderService.confirmManualPayment` (service ghi `order_items`/`payment_transactions`/`order_files` + compensation).
- Dòng 41: bỏ `workshop_machines`/`workshop_materials`/`workshop_accessories` khỏi “bảng chính” của `/admin/partners`; admin UI dùng `workshop_profiles`, `workshop_partners`, `printer_fleet`.
- Dòng 101: bỏ câu “Admin hiện bỏ qua `fn_orders_stage_gate`”; ghi migration #15 đã bỏ bypass, chỉ +1 nấc, nấc ≥3 cần `paid`, chặn COD.
- Dòng 120: thay “gọi `confirm_payment_atomic`” bằng mô tả service ghi bảng + compensation; RPC chỉ còn trong `RpcOrderGateway`.
- Dòng 144: KYC ghi `user_profiles.kyc_status`, không phải `kyc_records`.
- Dòng 189: `/admin/inventory` ghi catalog `materials`/`product_accessories`; không đọc/ghi `workshop_materials`/`material_inventory_logs`.
- Dòng 214: storefront có **6 tab**, bổ sung “Đối Tác & Cơ Sở Xưởng”.

- [ ] **Step 3: Sửa `AGENTS.md:110`**

Ghi đúng: 8 policy storage trước #16; #16 tách `digital_owner_rw` thành 4 policy và thay 1 policy cũ ⇒ **11**. Không giữ “⇒ 7+1”.
*(Correction 2026-12-14: số hiện hành là **14** — #16 tách cả `digital_owner_rw` và `cad_owner_rw`; dòng này giữ làm lịch sử, không dùng để viết docs mới.)*

- [ ] **Step 4: Sửa `docs/README.md:83`**

Ghi đúng: `order_files` được ghi khi `confirmManualPayment` xác nhận đơn có dòng digital + `digital_assets` có asset; không còn “not yet written”.

- [ ] **Step 5: Chạy lại assertion**

```bash
rg -n "mọi .*:section.*overview|confirm_payment_atomic|Admin hiện \*\*bỏ qua\*\*|kyc_records|workshop_materials|5 tab" docs/pages/admin-portal.md
rg -n "Policy storage.*7\+1" AGENTS.md
rg -n "order_files.*not yet written" docs/README.md
```

Expected: không có output.

- [ ] **Step 6: Chạy doc checks**

```bash
node scripts/check-doc-refs.mjs --json
node scripts/check-doc-freshness.mjs
```

Expected: `deadLinks: []`, `deadPaths: []`; freshness chỉ advisory.

- [ ] **Step 7: Commit**

```bash
git add docs/pages/admin-portal.md AGENTS.md docs/README.md
git commit -m "docs: align admin, storage and order-files claims with source"
```

---

### Task 2: Publish 3 tài liệu đang làm link deep-dive chết trên remote

**Files:**
- Add: `docs/po/marketplace/ADMIN-IA-REVISION.md`
- Add: `docs/po/marketplace/MONEY-AND-SETTLEMENT.md`
- Add: `docs/security/ADMIN-CONTRACTS.md`
- Modify: `docs/security/ADMIN-CONTRACTS.md` (stage gate/refund/print-file sections)
- Reference: `docs/pages/admin-console-deep-dive.md:8`

**Interfaces:**
- Consumes: source migration #15/#16 + `OrderService.refundOrder` + print-file draft.
- Produces: 3 target path tồn tại trên HEAD để link deep-dive không 404.

- [ ] **Step 1: Chứng minh link đang chết trên HEAD**

```bash
for f in docs/po/marketplace/ADMIN-IA-REVISION.md docs/po/marketplace/MONEY-AND-SETTLEMENT.md docs/security/ADMIN-CONTRACTS.md; do
  git cat-file -e "HEAD:$f" 2>/dev/null || echo "MISSING ON HEAD: $f"
done
```

Expected: cả 3 dòng `MISSING ON HEAD`.

- [ ] **Step 2: Cập nhật `ADMIN-CONTRACTS.md`**

- §1 Refund: UI **read-only = tổng đơn**, full-only; bỏ câu “đang cho sửa”.
- §2 Stage gate: migration #15 **bỏ bypass admin**; chỉ +1 nấc; nấc ≥3 cần `paid`; COD bị chặn ở nấc ≥3.
- Thêm ghi chú print-file: `print-files` bucket + verification vẫn là **draft**, chưa áp; cổng in fail-closed.

- [ ] **Step 3: Add + commit**

```bash
git add docs/po/marketplace/ADMIN-IA-REVISION.md docs/po/marketplace/MONEY-AND-SETTLEMENT.md docs/security/ADMIN-CONTRACTS.md
git commit -m "docs(po): publish referenced admin, money and contract docs"
```

- [ ] **Step 4: Verify link trên HEAD**

```bash
for f in docs/po/marketplace/ADMIN-IA-REVISION.md docs/po/marketplace/MONEY-AND-SETTLEMENT.md docs/security/ADMIN-CONTRACTS.md; do
  git cat-file -e "HEAD:$f" && echo "OK: $f"
done
node scripts/check-doc-refs.mjs --json
```

Expected: 3 `OK`; `deadLinks: []`, `deadPaths: []`.

---

### Task 3: Chốt chuỗi migration #14–#16 + baseline + seed

**Files:**
- Modify: `supabase/migrations/20260901_baseline_schema.sql` (chỉ reorder dependency)
- Add: `supabase/migrations/20261112_runtime_reconciliation.sql`
- Add: `supabase/migrations/20261113_admin_containment.sql`
- Add: `supabase/migrations/20261114_w21_containment.sql`
- Modify: `scripts/seed-sample-data.mjs`
- Add: `docs/security/applied/2026-11-12-b5-product-images.sql`
- Add: `docs/security/applied/2026-11-12-b6-refund.sql`
- Add: `docs/security/applied/2026-11-12-f0-digital-price.sql`
- Add: `docs/security/applied/2026-11-12-p0-1-p0-3.sql`
- Add: `docs/security/applied/2026-11-12-w1-containment.sql`
- Add: `docs/security/applied/2026-11-12-warranty-scope.sql`
- Add (verification record): docs/security/applied/2026-11-13-migration-chain.md (tạo mới)

**Interfaces:**
- Produces: `refund_order(text,numeric,text)`, `allowed_order_transitions(text)`, `fn_orders_stage_gate` mới, `orders.payment_status/status_stage_index`, `orders.assigned_workshop_id`, policy/trigger #16.
- Consumes: baseline schema + 13 migration hiện có.

- [ ] **Step 1: Static SQL gates**

```bash
node scripts/a8-sql-syntax-check.mjs
node scripts/lint-rls-migration.mjs
node scripts/lint-rls-sources.mjs
```

Expected: exit 0.

- [ ] **Step 2: Apply chuỗi 16 migration trên DB trắng**

Dùng Supabase local trong thư mục tạm (Docker):

```bash
TMP=$(mktemp -d)
REPO_ROOT=$(git rev-parse --show-toplevel)
cd "$TMP"
npx supabase init
mkdir -p supabase/migrations
cp "$REPO_ROOT"/supabase/migrations/*.sql supabase/migrations/
npx supabase start
npx supabase db reset
```

Nếu không có Docker/mạng: ghi `NOT RUN — blocked` vào file verification, không commit claim “đã verify”.

- [ ] **Step 3: Chạy verification SQL trong Supabase Studio (`http://127.0.0.1:54323`)**

```sql
select proname from pg_proc
where proname in ('refund_order','allowed_order_transitions','confirm_payment_atomic','finalize_digital_delivery');

select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'orders'
  and column_name in ('payment_status','status_stage_index','assigned_workshop_id');

select count(*) from pg_policies where schemaname = 'public' and tablename = 'orders';
```

Expected: 4 function; 3 cột; policy `orders` > 0. Ghi output vào docs/security/applied/2026-11-13-migration-chain.md.

- [ ] **Step 4: Cleanup local stack**

```bash
npx supabase stop --no-backup
```

- [ ] **Step 5: Commit schema + evidence**

```bash
git add supabase/migrations/20260901_baseline_schema.sql \
  supabase/migrations/20261112_runtime_reconciliation.sql \
  supabase/migrations/20261113_admin_containment.sql \
  supabase/migrations/20261114_w21_containment.sql \
  scripts/seed-sample-data.mjs \
  docs/security/applied
git commit -m "feat(db): reconcile migration chain 14-16 and reorder baseline"
```

- [ ] **Step 6: Verify commit builds without code changes**

```bash
git worktree add --detach /tmp/vcube-verify-db HEAD
ln -s "$PWD/node_modules" /tmp/vcube-verify-db/node_modules
(cd /tmp/vcube-verify-db && npm run lint && npm run build)
git worktree remove /tmp/vcube-verify-db
```

Expected: PASS. Nếu symlink `node_modules` lỗi, chạy `npm ci` trong worktree.

---

### Task 4: Commit order/print-file core

**Files:**
- Add: `src/lib/printFileReadiness.ts`
- Add: `src/backend/supabase/orderStatus.ts`
- Modify: `src/backend/supabase/database.ts`
- Modify: `src/backend/services/orderMoney.ts`
- Modify: `src/backend/services/orderService.ts`
- Modify: `src/backend/services/workshop/queue.ts`
- Modify: `src/backend/services/workshop/shared.ts`
- Modify: `src/backend/services/workshop/types.ts`
- Modify: `src/frontend/lib/productionRules.ts`
- Modify: `src/types/index.ts`
- Add/modify tests: `tests/unit/orderMoney.test.ts`, `tests/unit/printFileReadiness.test.ts`, `tests/unit/printFileCallSites.test.ts`, `tests/unit/productionRules.test.ts`
- Docs đi kèm: `docs/po/V1-PRIVATE-PRINT-FILES.md`, `docs/po/GROUP-3-PRINT-FILE.md`, `docs/po/MASTER-PLAN-V3.1-STATUS.md`

**Interfaces:**
- Produces: `OrderService.refundOrder(orderId, amount?, reason?): Promise<RefundOrderResult>`; `updateOrderStatus(orderId, stage, status, notes?)`; `PrintFileGate`, `evaluatePrintFileGate`, `printFileGateFields`; `getDesignerRoyaltyByIds(ids)`; `OrderPaymentStatus` thêm `refunded`; `Order.items[].designerId`.
- Consumes: migration #14–#16 (Task 3).

- [ ] **Step 1: Chạy test core (phải pass sau khi stage)**

```bash
npx tsx --test tests/unit/orderMoney.test.ts tests/unit/printFileReadiness.test.ts tests/unit/printFileCallSites.test.ts tests/unit/productionRules.test.ts
```

Expected: PASS.

- [ ] **Step 2: Lint + build**

```bash
npm run lint
npm run build
```

Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/lib/printFileReadiness.ts src/backend/supabase/orderStatus.ts \
  src/backend/supabase/database.ts src/backend/services/orderMoney.ts src/backend/services/orderService.ts \
  src/backend/services/workshop/queue.ts src/backend/services/workshop/shared.ts src/backend/services/workshop/types.ts \
  src/frontend/lib/productionRules.ts src/types/index.ts \
  tests/unit/orderMoney.test.ts tests/unit/printFileReadiness.test.ts tests/unit/printFileCallSites.test.ts tests/unit/productionRules.test.ts \
  docs/po/V1-PRIVATE-PRINT-FILES.md docs/po/GROUP-3-PRINT-FILE.md docs/po/MASTER-PLAN-V3.1-STATUS.md
git commit -m "feat(orders): designer royalty by id, refund RPC and print-file gate"
```

- [ ] **Step 4: Clean-worktree build check**

```bash
git worktree add --detach /tmp/vcube-verify-core HEAD
ln -s "$PWD/node_modules" /tmp/vcube-verify-core/node_modules
(cd /tmp/vcube-verify-core && npm run lint && npm run test:unit && npm run build)
git worktree remove /tmp/vcube-verify-core
```

Expected: PASS; không có import tới file chưa commit.

---

### Task 5: Commit admin console IA + order controls

**Files:**
- Modify: `src/frontend/components/admin/AdminSidebar.tsx`
- Modify: `src/frontend/views/AdminDashboardView.tsx`
- Modify: `src/frontend/routes/AppRoutes.tsx`, `src/frontend/routes/routeWrappers.tsx`
- Modify: `src/frontend/stores/useProductionStore.ts`
- Modify: `src/frontend/components/admin/groups/Group0OverviewPanel.tsx`
- Modify: `src/frontend/components/admin/groups/group1/WorkshopsTab.tsx`
- Modify: `src/frontend/components/admin/groups/Group3CustomersPanel.tsx`
- Modify: `src/frontend/components/admin/groups/Group5ProductionPanel.tsx`
- Modify: `src/frontend/components/admin/AdminProductsPanel.tsx`
- Modify: `src/frontend/components/admin/AdminAuditLogPanel.tsx`
- Modify: `src/frontend/components/admin/WorkshopEstimatorBOM.tsx`
- Modify: `src/frontend/components/admin/pricing/PricingHeader.tsx`
- Modify: `src/frontend/components/admin/orders/AdminOrderDetailPanel.tsx`
- Add: `src/frontend/components/admin/AdminProductEditorForm.tsx`
- Add: `src/frontend/components/admin/adminProductFormModel.ts`
- Add: `src/frontend/components/admin/orders/RefundOrderDialog.tsx`
- Add: `src/frontend/components/admin/orders/ProductionFleetTab.tsx`
- Add: `src/frontend/lib/adminQueues.ts`
- Add: `src/backend/supabase/digitalAssets.ts`
- Modify: `src/lib/productPublish.ts`
- Add/modify tests: `tests/unit/adminQueues.test.ts`, `tests/unit/adminAuditRedact.test.ts`, `tests/unit/adminProductFormModel.test.ts`, `tests/unit/productPublish.test.ts`, `tests/unit/productPublishGuard.test.ts`, `tests/unit/productStatus.test.ts`

**Interfaces:**
- Consumes: `PrintFileGate`/`OrderService.refundOrder` (Task 4), `Product.designerId`, `countDigitalAssets(product.id)`.
- Produces: `buildAdminQueueCards`, `parseAdminQueueId`, `AdminProductEditorForm`, `RefundOrderDialog`, `ProductionFleetTab`.

- [ ] **Step 1: Targeted admin tests**

```bash
npx tsx --test tests/unit/adminQueues.test.ts tests/unit/adminAuditRedact.test.ts tests/unit/adminProductFormModel.test.ts tests/unit/productPublish.test.ts tests/unit/productPublishGuard.test.ts tests/unit/productStatus.test.ts
```

Expected: PASS.

- [ ] **Step 2: Lint + build**

```bash
npm run lint
npm run build
```

Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/frontend/components/admin/AdminSidebar.tsx src/frontend/views/AdminDashboardView.tsx \
  src/frontend/routes/AppRoutes.tsx src/frontend/routes/routeWrappers.tsx src/frontend/stores/useProductionStore.ts \
  src/frontend/components/admin/groups/Group0OverviewPanel.tsx \
  src/frontend/components/admin/groups/group1/WorkshopsTab.tsx \
  src/frontend/components/admin/groups/Group3CustomersPanel.tsx src/frontend/components/admin/groups/Group5ProductionPanel.tsx \
  src/frontend/components/admin/AdminProductsPanel.tsx src/frontend/components/admin/AdminAuditLogPanel.tsx \
  src/frontend/components/admin/WorkshopEstimatorBOM.tsx src/frontend/components/admin/pricing/PricingHeader.tsx \
  src/frontend/components/admin/orders/AdminOrderDetailPanel.tsx \
  src/frontend/components/admin/AdminProductEditorForm.tsx src/frontend/components/admin/adminProductFormModel.ts \
  src/frontend/components/admin/orders/RefundOrderDialog.tsx src/frontend/components/admin/orders/ProductionFleetTab.tsx \
  src/frontend/lib/adminQueues.ts src/backend/supabase/digitalAssets.ts src/lib/productPublish.ts \
  tests/unit/adminQueues.test.ts tests/unit/adminAuditRedact.test.ts tests/unit/adminProductFormModel.test.ts \
  tests/unit/productPublish.test.ts tests/unit/productPublishGuard.test.ts tests/unit/productStatus.test.ts
git commit -m "feat(admin): consolidate IA, work queues and order controls"
```

- [ ] **Step 4: Clean-worktree build check**

```bash
git worktree add --detach /tmp/vcube-verify-admin HEAD
ln -s "$PWD/node_modules" /tmp/vcube-verify-admin/node_modules
(cd /tmp/vcube-verify-admin && npm run lint && npm run test:unit && npm run build)
git worktree remove /tmp/vcube-verify-admin
```

---

### Task 6: Commit designer portal

**Files:**
- Modify: `src/frontend/components/designer/DesignerModelsManagerTab.tsx`
- Modify: `src/frontend/components/designer/DesignerRequestsTab.tsx`
- Modify: `src/frontend/components/designer/DesignerUploadWizardTab.tsx`
- Add: `src/frontend/components/designer/DesignerProjectBrief.tsx`
- Add: `src/backend/services/productImageService.ts`
- Add: `tests/unit/productImageService.test.ts`

**Interfaces:**
- Consumes: `Product.designerId` (Task 4).
- Produces: `DesignerProjectBrief`, `uploadProductImage`, `removeProductImage`.

- [ ] **Step 1: Target test**

```bash
npx tsx --test tests/unit/productImageService.test.ts
```

- [ ] **Step 2: Lint + build**

```bash
npm run lint && npm run build
```

- [ ] **Step 3: Commit**

```bash
git add src/frontend/components/designer/DesignerModelsManagerTab.tsx \
  src/frontend/components/designer/DesignerRequestsTab.tsx \
  src/frontend/components/designer/DesignerUploadWizardTab.tsx \
  src/frontend/components/designer/DesignerProjectBrief.tsx \
  src/backend/services/productImageService.ts tests/unit/productImageService.test.ts
git commit -m "feat(designer): project brief and product image upload"
```

- [ ] **Step 4: Clean-worktree build check**

```bash
git worktree add --detach /tmp/vcube-verify-designer HEAD
ln -s "$PWD/node_modules" /tmp/vcube-verify-designer/node_modules
(cd /tmp/vcube-verify-designer && npm run lint && npm run build)
git worktree remove /tmp/vcube-verify-designer
```

Expected: PASS; không có import tới file chưa commit.

---

### Task 7: Commit workshop queue/mobile

**Files:**
- Modify: `src/frontend/components/workshop/PrintJobDetail.tsx`
- Modify: `src/frontend/components/workshop/settings/QueueTab.tsx`
- Modify: `src/frontend/views/WorkshopSettingsView.tsx`
- Add: `src/frontend/components/workshop/settings/QueueMobileCards.tsx`
- Add: `src/frontend/components/workshop/settings/queueRowModel.ts`
- Add: `src/frontend/components/workshop/settings/useMediaQuery.ts`

**Interfaces:**
- Consumes: `evaluatePrintFileGate`/`PrintFileGate` (Task 4).
- Produces: `QueueMobileCards`, `queueRowModel`, `useIsDesktop`.

- [ ] **Step 1: Lint + build**

```bash
npm run lint && npm run build
```

- [ ] **Step 2: Commit**

```bash
git add src/frontend/components/workshop/PrintJobDetail.tsx \
  src/frontend/components/workshop/settings/QueueTab.tsx src/frontend/views/WorkshopSettingsView.tsx \
  src/frontend/components/workshop/settings/QueueMobileCards.tsx \
  src/frontend/components/workshop/settings/queueRowModel.ts \
  src/frontend/components/workshop/settings/useMediaQuery.ts
git commit -m "feat(workshop): mobile queue cards and print-file gates"
```

- [ ] **Step 3: Clean-worktree build check**

```bash
git worktree add --detach /tmp/vcube-verify-workshop HEAD
ln -s "$PWD/node_modules" /tmp/vcube-verify-workshop/node_modules
(cd /tmp/vcube-verify-workshop && npm run lint && npm run build)
git worktree remove /tmp/vcube-verify-workshop
```

Expected: PASS.

---

### Task 8: Commit checkout/order UI + polish

**Files:**
- Modify: `src/frontend/components/CadQuickViewModal.tsx`
- Modify: `src/frontend/components/ChatSupportModal.tsx`
- Modify: `src/frontend/components/checkout/CheckoutEmptyState.tsx`
- Modify: `src/frontend/components/orders/TransferInstructionsCard.tsx`
- Modify: `src/frontend/ui/InfoTip.tsx`
- Modify: `src/frontend/views/CartView.tsx`
- Modify: `src/frontend/views/CheckoutView.tsx`
- Modify: `src/frontend/views/ExploreView.tsx`
- Modify: `src/frontend/views/HomeView.tsx`
- Modify: `src/frontend/views/LoginView.tsx`
- Modify: `src/frontend/views/MyOrdersView.tsx`
- Modify: `src/frontend/views/OrderSuccessView.tsx`
- Modify: `src/frontend/views/OrderTrackingView.tsx`
- Modify: `src/frontend/views/PersonalizeView.tsx`
- Modify: `src/frontend/views/ProductDetailView.tsx`
- Modify: `src/frontend/views/RegisterView.tsx`
- Modify: `src/index.css`

**Interfaces:**
- Consumes: `OrderPaymentStatus` `refunded` + `TransferInstructions` snapshot (Task 4).
- Produces: không có API mới.

- [ ] **Step 1: Lint + build**

```bash
npm run lint && npm run build
```

Expected: PASS.

- [ ] **Step 2: Commit**

```bash
git add src/frontend/components/CadQuickViewModal.tsx src/frontend/components/ChatSupportModal.tsx \
  src/frontend/components/checkout/CheckoutEmptyState.tsx src/frontend/components/orders/TransferInstructionsCard.tsx \
  src/frontend/ui/InfoTip.tsx src/frontend/views/CartView.tsx src/frontend/views/CheckoutView.tsx \
  src/frontend/views/ExploreView.tsx src/frontend/views/HomeView.tsx src/frontend/views/LoginView.tsx \
  src/frontend/views/MyOrdersView.tsx src/frontend/views/OrderSuccessView.tsx src/frontend/views/OrderTrackingView.tsx \
  src/frontend/views/PersonalizeView.tsx src/frontend/views/ProductDetailView.tsx src/frontend/views/RegisterView.tsx \
  src/index.css
git commit -m "fix(ui): checkout handoff, empty states and accessibility polish"
```

- [ ] **Step 3: Clean-worktree build check**

```bash
git worktree add --detach /tmp/vcube-verify-ui HEAD
ln -s "$PWD/node_modules" /tmp/vcube-verify-ui/node_modules
(cd /tmp/vcube-verify-ui && npm run lint && npm run test:unit && npm run build)
git worktree remove /tmp/vcube-verify-ui
```

Expected: PASS.

---

### Task 9: Commit remaining PO/security docs

**Files:** phần còn lại của `docs/po/**`, `docs/security/**` chưa commit, trừ các file đã ở Task 2/3.

Ví dụ:
- Add: `docs/po/V1-CATALOG-FILE-SOURCE-CONTRACT.md`
- Add: `docs/po/V1-FILE-ACCESS-MATRIX.md`
- Add: `docs/po/V1-NEGATIVE-TEST-PLAN.md`
- Add: `docs/po/V1-ORDER-STATUS-ENFORCEMENT.md`
- Add: `docs/po/V1-QA-MATRIX.md`
- Add: `docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md`
- Add: `docs/po/SEC-GATE-AUDIT-2026-11-11.md`
- Add: `docs/po/marketplace/**` (các file còn lại)
- Add: `docs/security/digital-delivery-guard.draft.sql`
- Add: `docs/security/order-status-enforcement.draft.sql`
- Add: `docs/security/w2-15-permissions.draft.sql`
- Add: `docs/security/migration-reconciliation/**`

**Interfaces:** không có.

- [ ] **Step 1: Kiểm tra không có secret/binary**

```bash
git diff --check
git ls-files --others --exclude-standard -z | xargs -0 grep -nIE "sb_secret_[A-Za-z0-9]{10,}|eyJ[a-zA-Z0-9_-]{10,}|-----BEGIN (RSA|OPENSSH|PRIVATE)" | head
```

Expected: không có secret thật (chỉ có thể là tên biến trong docs).

- [ ] **Step 2: Commit**

```bash
git add docs/po docs/security
git commit -m "docs(po,security): publish V1 evidence, contracts and drafts"
```

- [ ] **Step 3: Doc checks**

```bash
node scripts/check-doc-refs.mjs --json
node scripts/check-doc-freshness.mjs
```

---

### Task 10: Commit agents/architecture/design docs + final gate/push

**Files:**
- Add: `.opencode/agent/**` (10 file)
- Add: `.opencode/command/vcube-kickoff.md`
- Add: `docs/VCUBE-MASTER-CONTEXT.md`
- Add: `docs/architecture/current-architecture.md`
- Add: `docs/design/HALLMARK-UI-BRIEF.md`
- Add: `docs/design/UI-AUDIT-2026-11-12.md`
- Modify: `docs/architecture/system-overview.md`
- Modify: `docs/design/taste-contract.md`
- Modify: `docs/database/digital-delivery.md`
- Modify: `docs/README.md` (link current architecture nếu chưa có)
- Add: `docs/superpowers/plans/2026-11-13-remaining-issues-cleanup.md`
- Verify: `docs/pages/admin-console-deep-dive.md` links.

- [ ] **Step 1: Commit docs/agents**

```bash
git add .opencode docs/VCUBE-MASTER-CONTEXT.md docs/architecture docs/design docs/database/digital-delivery.md docs/README.md docs/superpowers/plans/2026-11-13-remaining-issues-cleanup.md
git commit -m "docs: publish architecture, design and agent references"
```

- [ ] **Step 2: Verify working tree sạch**

```bash
git status --porcelain
```

Expected: không có output.

- [ ] **Step 3: Full gate**

```bash
npm run check
```

Expected: 24/24 gate OK; không hồi quy baseline.

- [ ] **Step 4: Clean-worktree final check**

```bash
git worktree add --detach /tmp/vcube-final HEAD
ln -s "$PWD/node_modules" /tmp/vcube-final/node_modules
(cd /tmp/vcube-final && npm run lint && npm run test:unit && npm run build)
git worktree remove /tmp/vcube-final
```

Expected: PASS.

- [ ] **Step 5: Push (chỉ sau xác nhận người dùng)**

```bash
git -c credential.helper='!gh auth git-credential' push https://github.com/ThanhJamie/Vcube.git main
git -c credential.helper='!gh auth git-credential' fetch https://github.com/ThanhJamie/Vcube.git main:refs/remotes/origin/main
git status -sb
```

Expected: `## main...origin/main` không ahead/behind; `git ls-remote` trả đúng HEAD.

---

## Execution Order & Dependencies

```
Task 1 (docs truth)
  └─ Task 2 (publish reference docs)
       └─ Task 3 (DB migrations)
            └─ Task 4 (order/print core)
                 ├─ Task 5 (admin console)
                 ├─ Task 6 (designer)
                 ├─ Task 7 (workshop queue)
                 └─ Task 8 (checkout/UI)
                      └─ Task 9 (PO/security docs)
                           └─ Task 10 (agents/docs + final push)
```

Không đảo Task 4 lên trước Task 3 nếu chưa commit migration: code working tree vẫn build, nhưng commit core sẽ tham chiếu RPC/column chỉ có trong migration chưa track.

## Definition of Done

- `git status --porcelain` rỗng.
- `main` = `origin/main` (không ahead/behind).
- `npm run check` 24/24 OK.
- `npm run test:unit` 310/310 PASS.
- `npm run build` PASS.
- 3 link trong `docs/pages/admin-console-deep-dive.md` trỏ tới file có trên HEAD.
- `docs/pages/admin-portal.md` không còn 8 claim stale ở Task 1.
- Migration chain #1–#16 apply sạch trên DB trắng **hoặc** file verification ghi rõ `NOT RUN — blocked` (không tuyên bố sai).
- Không có `docs/security/*.draft.sql` hay `supabase/legacy/**` bị chạy/commit nhầm.
