<!-- doc-meta: status=active; verified=2026-12-14; owner=lead -->
# W0 — Khoá tiền & tồn kho (Mock-first, trước khi nối DB) Implementation Plan

> **Trạng thái 2026-12-14:** Task **1, 2, 3, 5, 6 đã code xong** (chưa commit, trên HEAD 4d86a17); Task **4 còn chặn**. Unit 690 test PASS, `npm run check` không tệ hơn baseline.
>
> Khác plan: allowlist Task 1 ghi **số vi phạm theo file** (không chỉ tên file); test Task 5 kiểm **hành vi** bằng client giả; Task 6 lọc ở `useCatalogData`/`AppRoutes` nên `HomeView` không phải sửa, mapper đổi mặc định `status` thành `draft`; Task 2 dùng `scripts/db-query.mjs` để xác nhận RPC trên DB thật khớp repo.
>
> Còn lại: (1) áp `create or replace fn_sync_material_on_inventory_log` (nhánh `OutOfStock`) lên DB thật; (2) W2: confirm một transaction — còn kẹt nếu chết sau khi ghi payment, và hai admin confirm cùng lúc có thể để đơn `paid` thiếu `order_items`.
>
> **Fact-check 2026-12-14:** `isAtomicOrderEnabled` ở `src/backend/services/orderGateway.ts:79`; `isOrderAlreadyConfirmed` ở `orderMoney.ts:282`; `addMyInventoryLog` ở `workshop/inventory.ts:140–214` (khối UPDATE 187–201); filter Home ở `HomeView.tsx:204–258`; `scripts/gate-manifest.json` có entry `check-icon-library`; baseline deep-import **31 / 17 file** khớp.

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Biến server thành nguồn sự thật duy nhất cho giá/tiền/tồn kho, và chặn nợ "UI đi vòng qua `MarketplacePort`" — để phase nối DB sau đó chỉ còn việc viết adapter, không phải sửa UI.

**Architecture:** Sửa tại chỗ theo 3 nguyên tắc: (1) luật nghiệp vụ nằm ở DB (trigger/RPC) thay vì client; (2) idempotency dựa trên dấu vết *thanh toán* (`paid`/`payment_transactions`), không dựa trên dấu vết trung gian (`order_items`); (3) mỗi bất biến có **đúng một writer**. Không thêm dependency, không đổi kiến trúc, không thêm service mới.

**Tech Stack:** React 19, Vite 6, TypeScript 5.8, Zustand 5, Supabase (Postgres 15 + RLS + plpgsql), `tsx --test` cho unit test.

**Spec:** [`docs/review/2026-12-07-qc-qa/00-QC-REPORT.md`](../../review/2026-12-07-qc-qa/00-QC-REPORT.md) + [`00-ESCALATION.md`](../../review/2026-12-07-qc-qa/00-ESCALATION.md). Báo cáo vùng: `01-storefront` → `06-platform`. Đây là **W0** trong lộ trình 4 đợt (W0→W1→W2→W3→D).

**Phạm vi W0 (6 task):** C-01, C-02, C-03 (tiền) · W-01 (tồn kho) · S-01/S-02 (hiển thị storefront) · ratchet seam.
**Ngoài phạm vi W0:** mock parity đầy đủ (W1), idempotency trừ kho theo transition (W2), WebGL fallback / KYC / pricing rollback (W3), live adapter (D).

---

> **Đính chính 2026-12-14 (rà lần 2 với code) — đọc trước khi thi công:**
>
> | Task | Plan cũ sai ở đâu | Trạng thái |
> |---|---|---|
> | 3 | Bỏ bằng chứng `order_items` mà không dọn dòng cũ ⇒ confirm lại **nhân đôi** `order_items` (bảng không có unique) | đã sửa trong task |
> | 4 | So `price` với `price_physical` sẽ **từ chối đơn hợp lệ** (giảm số lượng, gói, khắc/logo); tính lại `total_amount` **làm mất VAT** | **CHẶN — chờ owner chốt** |
> | 5 | Trigger kho không xử lý `Adjustment` ⇒ xoá `UPDATE` làm phiếu điều chỉnh **mất tác dụng** | đã sửa trong task |
>
> Thứ tự thi công được ngay: **1 → 2 → 3 → 5 → 6**. Task 4 làm sau khi chốt.

## Global Constraints

- **Không thêm dependency** (kể cả dev). Mọi gate/thư viện dùng thứ đã có.
- **UI tiếng Việt duy nhất.** Không thêm `isVi`, không thêm nhánh EN, không thêm field `en:`.
- **Icon** chỉ qua `<Icon name=…/>`; **cấm** `from 'lucide-react'` ngoài `src/frontend/ui/**`.
- **Light-only.** Không `dark:`, không `ThemeProvider`.
- **File ≤ ~800 dòng.** Không file mới nào vượt 200 dòng trong plan này; file đã vượt trần (`HomeView`, `ExploreView`…) **không được tăng dòng**.
- **Không tạo file migration mới.** Sửa trực tiếp `supabase/migrations/20261114_w21_containment.sql` (đúng quy ước AGENTS.md "sửa trực tiếp chuỗi 16 file"). Mọi thay đổi SQL phải **idempotent** (`create or replace`, `drop ... if exists`).
- **Không commit/push.** Mỗi task kết thúc bằng báo cáo cho Lead; Lead commit theo phase.
- **Secret:** không đưa `SUPABASE_SECRET_KEY` vào bundle/`define`. Không in token ra log.
- **Test chạy offline:** `npm run test:unit` (`tsx --test tests/unit/*.test.ts`) phải xanh trước và sau mỗi task.

## Review Focus

Năm loại input/điều kiện mà spec ngầm yêu cầu nhưng test hiện tại không chạm — mỗi dòng có test ở task tương ứng:

1. **Giá do client gửi sai lệch** (1 đồng, 0 đồng, âm, hoặc `price` ≠ `products.price_physical`) — phải bị **từ chối**, không được "chuẩn hoá im lặng" ⇒ Task 4.
2. **Bấm đặt hàng 2 lần** (double-click, retry sau timeout, mở 2 tab) — phải ra **đúng 1 đơn** ⇒ Task 2.
3. **Đơn có `order_items` nhưng chưa `paid`** (chết giữa 2 pha) — phải **không** bị coi là "đã xác nhận"; phải cho confirm lại ⇒ Task 3.
4. **Phiếu kho Export vượt tồn / tồn = 0 / Import trùng** — tồn phải do **một** writer cập nhật, không âm, không nhân đôi ⇒ Task 5.
5. **Sản phẩm thiếu `status` hoặc `status='draft'` lọt ra storefront** — phải bị ẩn với khách, và **không** được mặc định thành `published` ⇒ Task 6.

---

### Task 1: Ratchet chặn deep-import `marketplace/mock/*`

**Files:**
- Create: `scripts/check-mock-boundary.mjs`
- Create: `scripts/mock-boundary-allowlist.json`
- Create: `tests/unit/mockBoundary.test.ts`
- Modify: `scripts/gate-manifest.json` (thêm gate sau entry `check-icon-library`)

**Interfaces:**
- Consumes: không (script độc lập).
- Produces:
  - `export function findMockBoundaryViolations(files: { path: string; text: string }[]): { path: string; line: number; specifier: string }[]`
  - CLI: `node scripts/check-mock-boundary.mjs [--json] [--root <dir>]` → RC `0` = chỉ có vi phạm trong allowlist, RC `1` = có vi phạm mới.

- [ ] **Step 1: Viết test thất bại**

```ts
// tests/unit/mockBoundary.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findMockBoundaryViolations } from '../../scripts/check-mock-boundary.mjs';

test('import qua alias @backend/marketplace/mock/* la vi pham', () => {
  const v = findMockBoundaryViolations([
    { path: 'a.tsx', text: "import { loadMockState } from '@backend/marketplace/mock/store';" },
  ]);
  assert.equal(v.length, 1);
  assert.equal(v[0].specifier, '@backend/marketplace/mock/store');
  assert.equal(v[0].line, 1);
});

test('import qua duong dan tuong doi la vi pham', () => {
  const v = findMockBoundaryViolations([
    { path: 'b.tsx', text: "import { x } from '../../backend/marketplace/mock/orders';" },
  ]);
  assert.equal(v.length, 1);
});

test('import port la hop le', () => {
  const v = findMockBoundaryViolations([
    { path: 'c.tsx', text: "import { getMarketplace } from '@backend/marketplace';" },
  ]);
  assert.deepEqual(v, []);
});

test('chuoi trong comment khong tinh la vi pham', () => {
  const v = findMockBoundaryViolations([
    { path: 'd.tsx', text: "// vi du: import x from '@backend/marketplace/mock/store'\nconst a = 1;" },
  ]);
  assert.deepEqual(v, []);
});
```

- [ ] **Step 2: Chạy test để thấy FAIL**

Run: `npx tsx --test tests/unit/mockBoundary.test.ts`
Expected: FAIL — `Cannot find module '../../scripts/check-mock-boundary.mjs'`

- [ ] **Step 3: Viết `scripts/check-mock-boundary.mjs`**

Regex chỉ khớp câu lệnh import/require ở đầu dòng (bỏ comment) — không khớp chuỗi nằm trong comment. Đường dẫn vi phạm = bất kỳ specifier kết thúc bằng `marketplace/mock/...` hoặc chứa `/marketplace/mock/`; đường dẫn hợp lệ = `@backend/marketplace` (không có `/mock`). Script đọc allowlist JSON, so sánh theo **path tương đối từ root**; in `--json` dạng `{ violations, allowlisted, newViolations }`.

- [ ] **Step 4: Chạy test và chạy script thật**

Run: `npx tsx --test tests/unit/mockBoundary.test.ts` → Expected: PASS (4 test)
Run: `node scripts/check-mock-boundary.mjs` → Expected: RC `0`, in ra `31 vi phạm đã allowlist / 0 vi phạm mới`
Run: `node scripts/check-mock-boundary.mjs --json` → Expected: JSON có `newViolations: []`

- [ ] **Step 5: Ghi allowlist đường cơ sở (17 file hiện có)**

`scripts/mock-boundary-allowlist.json` chứa **đúng** 17 path đang vi phạm, lấy từ output Step 4 (`deliveryService.ts`, `routeWrappers.tsx`, `Tool3DView.tsx`, `DesignerDashboardView.tsx`, `CheckoutView.tsx`, `AssetLibraryView.tsx`, `AdminDashboardView.tsx`, `useCatalogData.ts`, `useSettings.ts`, `useSiteSettings.ts`, `PrintJobDetail.tsx`, `queueRowModel.ts`, `QuoteSummaryPanel.tsx`, `AdminOrderDetailPanel.tsx`, `AdminSidebar.tsx`, `InvoiceModal.tsx`, `DesignerPayoutsTab.tsx`). Allowlist chỉ được **giảm**, không được tăng: thêm `"ratchet": "chi giam"` vào JSON để người review thấy luật.

- [ ] **Step 6: Gắn vào gate**

Thêm vào `scripts/gate-manifest.json` (sau `check-icon-library`, giữ đúng shape):

```json
{ "id": "check-mock-boundary", "cmd": "node scripts/check-mock-boundary.mjs --json", "offline": true },
```

Run: `npm run check` → Expected: gate mới PASS (không hồi quy baseline khác).
Báo cáo Lead: số vi phạm cơ sở (31), allowlist 17 file, RC của `npm run check`.

---

### Task 2: Idempotency ở đường ghi đơn mặc định (C-02)

**Files:**
- Modify: `src/backend/services/orderGateway.ts` (hàm bật/tắt gateway + `LegacyOrderGateway.createOrder`)
- Create: `tests/unit/orderGatewayAtomicDefault.test.ts`

**Interfaces:**
- Consumes: `create_order_atomic(p_order jsonb, p_items jsonb, p_idempotency_key text)` — **đã tồn tại trên live** (đã xác nhận qua `pg_proc`).
- Produces:
  - `export function isAtomicOrderEnabled(env?: Record<string, unknown>): boolean` — trả `true` khi biến vắng mặt; chỉ `false` khi `String(env.VITE_ATOMIC_ORDER) === 'false'`.
  - `getOrderGateway(): OrderGateway` — mặc định trả `RpcOrderGateway`.
  - `LegacyOrderGateway.createOrder` — **ném** `OrderGatewayError` nếu `options.idempotencyKey` rỗng (không im lặng tạo đơn không khoá).

- [ ] **Step 1: Viết test thất bại**

```ts
// tests/unit/orderGatewayAtomicDefault.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAtomicOrderEnabled } from '../../src/backend/services/orderGateway';

test('mac dinh la atomic khi khong co bien', () => {
  assert.equal(isAtomicOrderEnabled({}), true);
  assert.equal(isAtomicOrderEnabled(undefined), true);
});

test('chi tat khi gia tri dung bang "false"', () => {
  assert.equal(isAtomicOrderEnabled({ VITE_ATOMIC_ORDER: 'false' }), false);
  assert.equal(isAtomicOrderEnabled({ VITE_ATOMIC_ORDER: 'true' }), true);
  assert.equal(isAtomicOrderEnabled({ VITE_ATOMIC_ORDER: '0' }), true);
  assert.equal(isAtomicOrderEnabled({ VITE_ATOMIC_ORDER: '' }), true);
});
```

- [ ] **Step 2: Chạy test để thấy FAIL**

Run: `npx tsx --test tests/unit/orderGatewayAtomicDefault.test.ts`
Expected: FAIL — `isAtomicOrderEnabled` không nhận tham số / trả `false` khi env rỗng.

- [ ] **Step 3: Sửa `orderGateway.ts`**

Đổi `isAtomicOrderEnabled` thành nhận `env` tuỳ chọn (mặc định đọc `import.meta.env` giống `mode.ts:33-36`); mặc định **atomic**. Trong `LegacyOrderGateway.createOrder`, trước khi gọi `OrderService.createOrder`, nếu `!options.idempotencyKey` thì `throw new OrderGatewayError('Đường ghi đơn cũ cần idempotencyKey để retry an toàn. Bật VITE_ATOMIC_ORDER=true hoặc truyền khoá.')`. Cập nhật comment đầu file: mặc định atomic, legacy là opt-out.

- [ ] **Step 4: Chạy test + lint**

Run: `npx tsx --test tests/unit/orderGatewayAtomicDefault.test.ts` → Expected: PASS (2 test)
Run: `npm run lint` → Expected: PASS
Run: `npm run test:unit` → Expected: 670+ test PASS, 0 fail

- [ ] **Step 5: Verify RPC thật trước khi tuyên bố an toàn**

Chạy probe **read-only** (không tạo đơn): trong Supabase MCP hoặc `psql`, kiểm tra function tồn tại + chữ ký:

```sql
select p.proname, pg_get_function_identity_arguments(p.oid)
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname='public' and p.proname in ('create_order_atomic','confirm_payment_atomic');
```

Expected: `create_order_atomic(p_order jsonb, p_items jsonb, p_idempotency_key text)` và `confirm_payment_atomic(p_order_id text, p_ref text)`.
Ghi vào báo cáo: "RPC đã có; chưa chạy end-to-end (sẽ verify ở W2)". **Không** tạo đơn thật trên production.

- [ ] **Step 6: Rollback path**

Ghi rõ trong báo cáo: nếu checkout lỗi sau deploy, đặt `VITE_ATOMIC_ORDER=false` là quay lại legacy (vẫn ném lỗi nếu thiếu khoá — đúng ý đồ). Báo cáo Lead.

---

### Task 3: Confirm nguyên tử — hết đơn kẹt "already_confirmed" (C-03)

**Files:**
- Modify: `src/backend/services/orderMoney.ts` (hàm `isOrderAlreadyConfirmed`)
- Modify: `src/backend/services/orderService.ts` (`confirmManualPayment`: call site duy nhất, **và** dọn `order_items` dở dang trước bước (3a))
- Create: `tests/unit/orderMoneyConfirmed.test.ts`

**Interfaces:**
- Consumes: `confirm_payment_atomic(p_order_id text, p_ref text)` — đã tồn tại trên live.
- Produces: `isOrderAlreadyConfirmed(signals: { paymentStatus?: string|null; isPaid?: boolean|null; paymentTransactions?: { status?: string|null }[]; orderItems?: unknown[] }): boolean`
  - `true` **chỉ khi**: `isPaid === true` **hoặc** `paymentStatus === 'paid'` **hoặc** có transaction `status='paid'`.
  - `orderItems` **không còn** là bằng chứng (giữ field trong type để không phá call site, nhưng bỏ nhánh logic).

- [ ] **Step 1: Viết test thất bại**

```ts
// tests/unit/orderMoneyConfirmed.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOrderAlreadyConfirmed } from '../../src/backend/services/orderMoney';

test('co order_items nhung chua paid thi KHONG coi la da xac nhan', () => {
  assert.equal(
    isOrderAlreadyConfirmed({ paymentStatus: 'awaiting_payment', orderItems: [{ id: 'i1' }] }),
    false
  );
});

test('paid thi coi la da xac nhan', () => {
  assert.equal(isOrderAlreadyConfirmed({ paymentStatus: 'paid' }), true);
  assert.equal(isOrderAlreadyConfirmed({ isPaid: true }), true);
});

test('co transaction paid thi coi la da xac nhan', () => {
  assert.equal(
    isOrderAlreadyConfirmed({ paymentStatus: 'awaiting_payment', paymentTransactions: [{ status: 'paid' }] }),
    true
  );
});

test('transaction pending khong duoc coi la da xac nhan', () => {
  assert.equal(
    isOrderAlreadyConfirmed({ paymentStatus: 'awaiting_payment', paymentTransactions: [{ status: 'pending' }] }),
    false
  );
});
```

- [ ] **Step 2: Chạy test để thấy FAIL**

Run: `npx tsx --test tests/unit/orderMoneyConfirmed.test.ts`
Expected: FAIL ở test 1 và 4 (`orderItems.length > 0` hiện trả `true`).

- [ ] **Step 3: Sửa `orderMoney.ts` và call site**

Bỏ nhánh `if ((signals.orderItems ?? []).length > 0) return true;`. Cập nhật doc comment: "order_items là dấu vết TRUNG GIAN — không dùng làm bằng chứng đã thu tiền; nếu chỉ có order_items thì đơn đang dở, phải cho confirm lại."

Sau đó grep call site (`grep -rn "isOrderAlreadyConfirmed" src/`) và đảm bảo mỗi call site truyền đủ `paymentStatus`/`paymentTransactions`. Nếu call site chỉ có `orderItems` ⇒ sửa để đọc thêm `payment_status` từ row (không đổi chữ ký).

- [ ] **Step 3b: Dọn `order_items` dở dang (BẮT BUỘC, làm cùng Step 3)**

`order_items` không có ràng buộc unique, nên đơn chưa `paid` mà confirm lại sẽ chèn thêm một bộ dòng tiền ⇒ nhân đôi royalty/payout. Trong `confirmManualPayment`, sau bước kiểm tra idempotency và **trước** `insertOrderItems`:

```ts
const stale = await dbService.getOrderItems(orderId); // lỗi ⇒ để ném ra, KHÔNG nuốt
if (stale.length > 0) await dbService.deleteOrderItemsByIds(stale.map((i) => i.id));
```

`deleteOrderItemsByIds` phải xoá được thật (RLS admin); nếu không xoá được thì trả `status: 'failed'`, không chèn tiếp. Nếu bước đọc trạng thái cũ (1b) lỗi thì cũng dừng, không chạy tiếp tới bước xoá. Thêm test cho ca "confirm lại đơn dở ⇒ vẫn đúng một bộ dòng".

- [ ] **Step 4: Chạy test + toàn bộ suite**

Run: `npx tsx --test tests/unit/orderMoneyConfirmed.test.ts` → Expected: PASS (4 test)
Run: `npm run test:unit` → Expected: PASS toàn bộ; nếu có test cũ khẳng định hành vi `orderItems ⇒ true`, sửa test đó theo luật mới và ghi rõ lý do trong báo cáo.

- [ ] **Step 5: Ghi rõ giới hạn còn lại**

Chỉ sửa *phán đoán* idempotency; việc gộp 2 pha confirm thành **một** transaction (`confirm_payment_atomic` đã có nhưng UI chưa gọi) thuộc W2 vì cần verify trên DB thật. Ghi vào báo cáo Lead: "C-03 mới đóng **một** cửa sổ (chết sau `order_items`, trước payment). Cửa sổ thứ hai còn mở: chết sau khi ghi payment (`status='paid'`) nhưng trước khi cập nhật `orders` thì đơn vẫn kẹt; đóng ở W2 bằng confirm một transaction".

---

### Task 4: Server khoá giá kênh in + tính lại `total_amount` (C-01)

> ⛔ **CHẶN (2026-12-14) — KHÔNG chạy các Step bên dưới.** Hai giả định của task này sai với code:
>
> 1. Giá in khách trả **không bằng** `products.price_physical`: PDP cộng phí khắc rồi trừ chiết khấu số lượng (`ProductDetailView.tsx:165-170`); Personalize còn nhân gói economy/express và cộng phí logo (`PersonalizeView.tsx`, `unitBasePrice`). Luật "lệch > 0,5 ⇒ 22023" sẽ chặn đơn hợp lệ.
> 2. `total_amount` app gửi **đã gồm VAT** (`CheckoutView.tsx:71-73`). Công thức `sum + shipping − discount` sẽ xoá mất VAT.
>
> **Owner cần chốt một hướng:**
> - **(a) Giá sàn — đề xuất:** server chỉ từ chối khi đơn giá thấp hơn mức thấp nhất hợp lệ (`price_physical` × (1 − chiết khấu lớn nhất) × (1 − giảm economy)), và `total_amount` không được thấp hơn tổng dòng cộng ship trừ giảm giá. Chặn được đơn 1 đồng, không tính lại tổng. Còn lọt: khai thấp nhưng vẫn trên sàn.
> - **(b) Server tính lại đầy đủ:** client gửi cấu hình (gói, số lượng, khắc, logo), SQL tính lại giá và VAT. Đúng nhất, nhưng phải chép `pricingEngine` sang SQL và cần chốt Q4 (VAT) trước.
> - **(c) Duyệt tay:** đơn in giữ `pricing_source='legacy'`, admin xác nhận giá trước khi thu tiền.
>
> Phần còn lại của task giữ làm tham khảo, phải viết lại sau khi chốt.

**Files:**
- Modify: `supabase/migrations/20261114_w21_containment.sql` (mở rộng `fn_orders_digital_price`, thêm recompute tổng)
- Create: `tests/unit/ordersPrintPriceMigration.test.ts`
- Modify: `docs/database/schema-notes.md` (ghi bất biến mới)

**Interfaces:**
- Consumes: `orders.items` (jsonb), `orders.total_amount`, `products.price_physical`, `products.price_digital`.
- Produces:
  - `public.fn_orders_digital_price()` (giữ tên, mở rộng hành vi) — BEFORE INSERT/UPDATE trên `orders`; với mỗi dòng **không** phải `type='digital'`: tra `products.price_physical` theo `productId`; nếu `price_physical` null/≤0 ⇒ gán `pricing_source='legacy'` và **không** đoán giá; nếu `abs(price - price_physical) > 0.5` ⇒ `raise exception 'Giá kênh in không khớp giá máy chủ.' using errcode = '22023'`.
  - Sau vòng lặp: **không** ghi đè `total_amount` nếu `pricing_source='legacy'`; nếu mọi dòng đều xác thực được thì `new.total_amount := sum(price*quantity) + shipping_fee - discount` (đọc đúng cột đang có; nếu cột discount vắng thì bỏ số hạng đó).

- [ ] **Step 1: Viết test thất bại (SQL-shape, offline)**

```ts
// tests/unit/ordersPrintPriceMigration.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync('supabase/migrations/20261114_w21_containment.sql', 'utf8');

test('trigger xu ly dong khong phai digital thay vi bo qua', () => {
  assert.match(sql, /price_physical/, 'phai tra gia in tu products.price_physical');
});

test('co raise khi gia in lech gia may chu', () => {
  assert.match(sql, /Giá kênh in không khớp giá máy chủ/);
  assert.match(sql, /errcode\s*=\s*'22023'/);
});

test('migration van idempotent', () => {
  assert.match(sql, /create or replace function public\.fn_orders_digital_price/);
});
```

- [ ] **Step 2: Chạy test để thấy FAIL**

Run: `npx tsx --test tests/unit/ordersPrintPriceMigration.test.ts`
Expected: FAIL — chưa có `price_physical` trong file, chưa có message mới.

- [ ] **Step 3: Sửa migration**

Trong `fn_orders_digital_price`, thay nhánh:

```plpgsql
if coalesce(v_item ->> 'type', '') <> 'digital' then
  v_has_other := true;   -- kênh in: chưa ép giá (F3)
  continue;
end if;
```

bằng nhánh tra giá in và raise khi lệch (giữ nguyên hành vi cho dòng `digital`). Cuối vòng lặp, nếu `not v_has_other or <mọi dòng đã xác thực>` thì tính lại `new.total_amount`. Giữ `comment on column ... orders.pricing_source` và cập nhật nội dung cho đúng luật mới.

- [ ] **Step 4: Chạy test + kiểm tra SQL parse**

Run: `npx tsx --test tests/unit/ordersPrintPriceMigration.test.ts` → Expected: PASS (3 test)
Run: `node scripts/a8-sql-syntax-check.mjs` → Expected: PASS (gate hiện có)
Run: `node scripts/lint-rls-migration.mjs` → Expected: PASS

- [ ] **Step 5: Cập nhật docs + ghi rõ chưa apply**

Thêm mục vào `docs/database/schema-notes.md`: "`orders.items` dòng kênh in phải khớp `products.price_physical`; lệch > 0.5 ⇒ 22023. `total_amount` do trigger tính lại khi mọi dòng xác thực được." Ghi rõ migration **chưa apply lên production** — cần Lead duyệt và chạy qua `apply_migration`, kèm probe sau khi apply.

---

### Task 5: Tồn kho chỉ có một writer (W-01)

**Files:**
- Modify: `src/backend/services/workshop/inventory.ts` (hàm `addMyInventoryLog`, dòng 140–214)
- Create: `tests/unit/inventorySingleWriter.test.ts`

**Interfaces:**
- Consumes: trigger `public.fn_sync_material_on_inventory_log()` trên `material_inventory_logs` (`supabase/migrations/20260901_baseline_schema.sql:1482-1515`) — hiện **đã** cộng/trừ `current_stock_grams` khi INSERT.
- Produces: `addMyInventoryLog` giữ nguyên chữ ký và kiểu trả về `{ success: boolean; stockUpdated?: boolean; newStockGrams?: number|null; error?: string }`; với `Import`/`Export` **không** ghi `workshop_materials` (trigger là writer duy nhất), `newStockGrams` lấy từ lần **re-read sau** khi trigger chạy; với `Adjustment` **giữ** `UPDATE` đặt tồn theo số đếm, vì trigger bỏ qua loại này (service là writer duy nhất của nó).

- [ ] **Step 1: Viết test thất bại (ratchet + hành vi thuần)**

```ts
// tests/unit/inventorySingleWriter.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('src/backend/services/workshop/inventory.ts', 'utf8');

test('chi Adjustment moi duoc service update ton (Import/Export do trigger)', () => {
  const updates = src.match(/\.from\('workshop_materials'\)\s*\.update\(/g) ?? [];
  assert.equal(updates.length, 1);
  assert.match(src, /input\.action === 'Adjustment'/);
});

test('sau khi ghi phieu phai doc lai ton tu may chu', () => {
  assert.match(src, /current_stock_grams/);
  assert.match(src, /stockUpdated/);
});
```

- [ ] **Step 2: Chạy test để thấy FAIL**

Run: `npx tsx --test tests/unit/inventorySingleWriter.test.ts`
Expected: FAIL ở test 1 (chưa có nhánh `Adjustment` riêng).

- [ ] **Step 3: Sửa `inventory.ts`**

Đặt khối tính `newStock` + `stockPayload` + `.update(...)` sau `if (input.action === 'Adjustment')` (chỉ còn `newStock = Math.max(0, input.grams)`). Với `Import`/`Export`: chỉ re-select `current_stock_grams` và trả `{ success: true, stockUpdated: true, newStockGrams: current }`; re-select lỗi ⇒ `{ success: true, stockUpdated: false, newStockGrams: null }`. Comment: "Import/Export: trigger là writer duy nhất. Adjustment: trigger bỏ qua, service ghi."

Lưu ý: nhánh `Export` của trigger không bao giờ đặt `OutOfStock` (tồn 0 vẫn là `LowStock`), còn service cũ thì có. Sửa trigger trong `20260901_baseline_schema.sql` ở cùng đợt apply SQL của Task 4, hoặc ghi vào backlog W2.

- [ ] **Step 4: Chạy test + suite**

Run: `npx tsx --test tests/unit/inventorySingleWriter.test.ts` → Expected: PASS (2 test)
Run: `npm run test:unit` → Expected: PASS
Run: `npm run lint` → Expected: PASS

- [ ] **Step 5: Ghi rõ điều chưa kiểm được**

Trigger chạy trên DB thật nên unit test **không** chứng minh được phép tính; cần integration test (W2): Export 100 g từ 1000 g ⇒ **900**. Ghi vào báo cáo Lead + đề xuất `material_inventory_logs` đang 0 hàng nên chưa có dữ liệu nào bị lệch.

---

### Task 6: Một luật hiển thị cho storefront (S-01/S-02)

**Files:**
- Create: `src/frontend/lib/storefrontVisibility.ts`
- Modify: `src/frontend/hooks/useCatalogData.ts` (dùng luật mới, một chỗ)
- Modify: `src/frontend/views/HomeView.tsx:204-258` (bỏ filter trạng thái ngầm, dùng list đã lọc)
- Modify: `src/frontend/views/ExploreView.tsx:335,380` (thay hai chỗ fallback `|| 'published'` bằng luật mới)
- Create: `tests/unit/storefrontVisibility.test.ts`

**Interfaces:**
- Consumes: `Product` từ `@/types`; `isMockMarketplace()` từ `@backend/marketplace/mode`.
- Produces:
  - `export function isPubliclyVisible(product: { status?: string | null }): boolean` → `product.status === 'published'` (**không** fallback `?? 'published'`).
  - `export function selectVisibleProducts<T extends { status?: string | null }>(items: T[], opts: { isAdmin: boolean }): T[]` → `isAdmin ? items : items.filter(isPubliclyVisible)`.

- [ ] **Step 1: Viết test thất bại**

```ts
// tests/unit/storefrontVisibility.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPubliclyVisible, selectVisibleProducts } from '../../src/frontend/lib/storefrontVisibility';

test('chi published moi hien cho khach', () => {
  assert.equal(isPubliclyVisible({ status: 'published' }), true);
  assert.equal(isPubliclyVisible({ status: 'draft' }), false);
  assert.equal(isPubliclyVisible({ status: 'under review' }), false);
});

test('thieu status KHONG duoc mac dinh la published', () => {
  assert.equal(isPubliclyVisible({ status: undefined }), false);
});

test('admin thay tat ca, khach chi thay published', () => {
  const rows = [{ status: 'published' }, { status: 'draft' }];
  assert.equal(selectVisibleProducts(rows, { isAdmin: false }).length, 1);
  assert.equal(selectVisibleProducts(rows, { isAdmin: true }).length, 2);
});
```

- [ ] **Step 2: Chạy test để thấy FAIL**

Run: `npx tsx --test tests/unit/storefrontVisibility.test.ts`
Expected: FAIL — module không tồn tại.

- [ ] **Step 3: Viết module + wire**

Tạo `storefrontVisibility.ts` (~25 dòng, có doc comment nêu rõ "một nguồn luật duy nhất cho storefront"). Trong `useCatalogData.ts`, giữ `products` thô như hiện tại (admin cần) và expose thêm `visibleProducts` = `selectVisibleProducts(products, { isAdmin })`. `HomeView` và `ExploreView` dùng `visibleProducts` thay cho việc tự filter — **bỏ** hệ quả "Home không lọc status". Không đổi API khác của hook.

- [ ] **Step 4: Chạy test + lint + build**

Run: `npx tsx --test tests/unit/storefrontVisibility.test.ts` → Expected: PASS (3 test)
Run: `npm run test:unit` → PASS · `npm run lint` → PASS · `npm run build` → PASS

- [ ] **Step 5: Ghi rõ phần dữ liệu chưa giải quyết**

S-01 ("storefront rỗng") **không** sửa được bằng code: DB có 10 product nhưng 9 `draft` + 1 `under review`. Cần quyết định Q2 của cấp trên:
(a) admin publish 1-3 sản phẩm thật; (b) seed dữ liệu `[DEMO]`; (c) demo bằng mock.
Ghi vào báo cáo Lead **kèm số đo hiện tại** và không tự publish dữ liệu production.

---

## Definition of Done — W0

1. `npm run test:unit` — PASS, có ≥ 5 test file mới của plan này.
2. `npm run lint` — PASS · `npm run build` — PASS.
3. `npm run check` — không hồi quy baseline; gate `check-mock-boundary` mới PASS với 0 vi phạm mới.
4. Không file nào vượt thêm trần 800 dòng, file đã vượt không tăng dòng; không thêm dependency; UI vẫn VI-only.
5. Báo cáo từng task: file đã sửa, lệnh đã chạy + output, điều **chưa** kiểm được, rollback path.
6. **Không commit/push** — Lead commit theo phase.

## Roadmap sau W0 (mỗi đợt viết plan riêng)

| Đợt | Nội dung | Defect |
|---|---|---|
| **W1 — Mock parity** | Reviews qua port; admin gating 12 section; workshop tab không gọi live; designer mutations vào port; mock money-faithful (VAT/ship/discount) | S-03, A-01, W-10, D-03, C-04(mock) |
| **W2 — Data integrity** | Trừ kho theo transition + idempotent; onboarding upsert + `unique(user_id)`; cưỡng chế `Suspended`; policy owner vào chuỗi migration; confirm atomic | W-02, W-03, W-04, W-05, W-06, W-14, C-03(atomic) |
| **W3 — UI honesty** | Xoá báo sai; KYC một nguồn; pricing rollback; WebGL fallback; states "chưa xuất bản"; VAT readiness gate; invoice/refund một nguồn | D-01, D-02, A-02, P-01, S-02(states), C-06, C-07 |
| **D — Nối DB** | `createLivePort()` + swap adapter + backfill `pricing_source` | C-09, D-05, D-01(platform) |
