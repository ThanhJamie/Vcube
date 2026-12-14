<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# VCUBE Mock-First Marketplace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` or `subagent-driven-development` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Trạng thái (2026-11-16):** kế hoạch chia task. Không sửa DB/migration/Storage trong plan này.
>
> **Cập nhật 2026-12-14:** mock layer **đã implement**: 14 module `src/backend/marketplace/mock/*` / **5.193 dòng**, 38/38 port method, 0 stub. Live adapter vẫn chưa có (`getMarketplace()` ném lỗi khi tắt mock). **31 deep-import `marketplace/mock/*` ở 17 file** vẫn đi vòng port — ratchet chặn là **W0 Task 1** (`docs/superpowers/plans/2026-12-07-w0-money-stock-integrity.md`). Nội dung task bên dưới giữ nguyên làm lịch sử.

**Goal:** Demo được các luồng còn thiếu của marketplace (digital, print RFQ, workshop/QC, admin/finance) bằng mock data có kiểm soát, không phụ thuộc DB hiện tại; DB/data thật chuyển sang phase D riêng.

**Architecture:** Thêm một **MarketplacePort** + **MockMarketplaceAdapter** dùng `sessionStorage`, chọn bằng `VITE_MOCK_MARKETPLACE=true`. Live mode giữ nguyên service Supabase hiện có. UI mới/được sửa gọi port; không gọi Supabase trong mock mode.

**Tech Stack:** React 19, Vite 6, TypeScript 5.8, Zustand 5, react-router 7; **không thêm dependency**. Test bằng `tsx --test` + browser Playwright hiện có.

**Spec:** `docs/review/VCUBE-FULL-REVIEW-HANDOFF-2026-11-16.md` §18–§20; change plan CH0–CH5 (owner cung cấp 2026-11-16).

---

## Global Constraints

- Mock mode chỉ bật khi `VITE_MOCK_MARKETPLACE === 'true'`; mặc định tắt, live mode không đổi hành vi.
- Mock mode **không gọi Supabase** (Auth/PostgREST/RPC/Storage). Kiểm bằng Network tab: 0 request tới Supabase.
- Dữ liệu mock nằm trong `sessionStorage` key `vcube_mock_marketplace_v1`; có nút Reset; mọi item có nhãn `[DEMO]`; không PII, không CAD thật, không tiền thật.
- Không sửa `supabase/migrations/**`, `orderService.ts`, `orderMoney.ts` trong mock phase; 7 file WIP của owner được giữ nguyên.
- UI tiếng Việt; icon qua `<Icon>`; light-only; file ≤ ~800 dòng; không thêm dependency.
- Mọi action demo phải ghi rõ “DEMO”, không hiển thị “đã thanh toán/đã trả/đã giao/QC đạt” nếu mock store chưa có event tương ứng.
- DB/data thật, RLS, Storage, payment provider: **phase D**, không thuộc plan này.

---

## Review Focus

1. **Mode leakage:** mock data/role không xuất hiện khi `VITE_MOCK_MARKETPLACE=false`; live mode không đọc `sessionStorage` mock.
2. **Auth:** mock role switch không cấp quyền DB/live; `RoleGuard` chỉ cho demo trong mock mode; logout/reset xoá mock session.
3. **Money honesty:** mock order chỉ “paid” sau action mock rõ ràng; không dùng `isPaid=true` mặc định; refund mock phải revoke entitlement mock.
4. **Reset/idempotency:** reset đưa store về seed deterministic; create order/payment/quote/refund lặp không tạo bản ghi đôi.
5. **Mobile/private UX:** 390/768/1440 cho Buyer/Designer/Workshop/Admin; empty/loading/error; keyboard/focus.

---

## Execution protocol (áp cho mọi task)

Mỗi task là một chu kỳ nhỏ, không gộp nhiều feature:

1. Viết test pure trong `tests/unit/mock<Area>.test.ts` (hoặc file đã ghi ở task) và **chạy fail**.
2. Implement tối thiểu trong file ownership của task; không chạm file của task khác.
3. Chạy test PASS; chạy `npm run lint`; chạy browser check 390/1440 (thêm 768 ở M5-02).
4. Nếu task có UI: kiểm mock mode **0 request Supabase**, reset, empty/loading/error.
5. Ghi evidence `LOCAL/MOCK`, không gọi DB; commit theo task.

**Type tối thiểu** (định nghĩa ở `src/types/marketplaceMock.ts`, dùng xuyên task):

```ts
export type DemoRole = 'buyer' | 'designer' | 'workshop' | 'admin';
// map: buyer→customer, designer→designer, workshop→lab, admin→admin (chỉ mock, không DB)

export type PrintRfqStatus = 'submitted' | 'quoted' | 'accepted' | 'declined' | 'expired';
export interface PrintRfq { id: string; buyerId: string; fileName: string; fileSize: number; checksum: string; status: PrintRfqStatus; createdAt: string; }
export interface PrintRfqInput { buyerId: string; fileName: string; fileSize: number; checksum: string; note?: string; idempotencyKey: string; }
export interface PrintQuote { id: string; rfqId: string; workshopId: string; version: number; unitPrice: number; totalPrice: number; etaDays: number; expiresAt: string; status: 'active'|'superseded'|'accepted'|'declined'; }
export interface PrintQuoteInput { workshopId: string; unitPrice: number; etaDays: number; expiresAt: string; idempotencyKey: string; }
export interface PrintJob { id: string; rfqId: string; orderId?: string; workshopId: string; status: 'queued'|'accepted'|'printing'|'qc'|'shipped'|'cancelled'; stageIndex: number; acceptedQuoteId?: string; fileVerified: boolean; }
export interface QcInput { result: 'pass'|'fail'; notes: string; proofLabel: string; actor: string; idempotencyKey: string; }
export interface QcRecord { id: string; jobId: string; result: 'pass'|'fail'; notes: string; proofLabel: string; actor: string; createdAt: string; }
export interface ShipInput { carrier: string; trackingCode: string; idempotencyKey: string; }
export interface Shipment { id: string; jobId: string; carrier: string; trackingCode: string; shippedAt: string; }
export interface LedgerEntry { id: string; orderId: string; party: 'buyer'|'designer'|'workshop'|'platform'; kind: 'charge'|'refund'|'payout'|'fee'; amount: number; status: 'pending'|'posted'; idempotencyKey: string; createdAt: string; }
export interface DesignerSale { orderId: string; productId: string; quantity: number; lineTotal: number; royaltyPercent: number; royaltyAmount: number; status: 'pending'|'available'|'paid'; }
export interface LedgerFilter { orderId?: string; party?: LedgerEntry['party']; kind?: LedgerEntry['kind']; }
export interface MockEntitlement { id: string; orderId: string; buyerId: string; productId: string; assetId: string; license: string; version: string; maxDownloads: number; downloadsCount: number; revokedAt: string | null; }
export interface MockActor { id: string; role: DemoRole; displayName: string; }
```

## Task board

| ID | Task | Owner | Depends | File ownership chính | Acceptance ngắn |
|---|---|---|---|---|---|
| **M0-01** | Mock mode + mock auth/role switch | Lead/Platform | — | `src/backend/marketplace/mode.ts`, `AuthContext.tsx`, `App.tsx`, `.env.example` | Flag bật: 4 role demo, **0 Supabase Auth request** (data hooks còn REST đến M1-01); flag tắt: live không đổi |
| **M0-02** | Ports/types/fixtures/store | Lead/Platform | M0-01 | `src/backend/marketplace/**`, `src/types/marketplaceMock.ts` | Seed deterministic; pure reducer tests |
| **M0-03** | Demo reset in existing banner | Admin/UX + Lead | M0-02 | `src/frontend/components/demo/DemoResetButton.tsx`, `DemoRoleSwitcher.tsx` | Reset mock state + reload; không tạo banner thứ hai; chỉ mock mode |
| **M1-01** | Mock catalog + published products | Buyer/Commerce | M0-02 | `useCatalogData.ts`, `src/backend/marketplace/mock/catalog.ts` | Home/Explore/PDP có 6 sản phẩm published mock |
| **M1-02** | Digital PDP/cart/checkout mock | Buyer/Commerce | M1-01 | `CheckoutView.tsx`, `CartView.tsx`, `ProductDetailView.tsx` | Digital order mock paid; không bắt địa chỉ; giá từ mock store |
| **M1-03** | Mock entitlement/library/download | Buyer/Commerce | M1-02 | `AssetLibraryView.tsx`, `deliveryService.ts`, `mock/entitlements.ts` | Buyer A tải file demo; B/refunded không; license/download limit hiển thị đúng |
| **M1-04** | Buyer orders/tracking/guest | Buyer/Commerce | M1-02 | `MyOrdersView.tsx`, `OrderSuccessView.tsx`, `OrderTrackingView.tsx`, `useOrdersData.ts` | Buyer thấy order mock; guest login gate; `/orders` RAM no orders REST |
| **M1-06** | Mock deep-link order lookup + invoice | Buyer/Commerce | M1-04 | `routeWrappers.tsx`, `InvoiceModal.tsx`, `mock/orders.ts` | Deep-link/invoice mock; no `/rest/v1/orders` |
| **M1-05** | Mock settings/pricing/material catalog | Buyer/Commerce | M1-01 | `useSiteSettings.ts`, `useCatalogData.ts`, `useSettings.ts`, `InvoiceModal.tsx`, `CheckoutView.tsx`, `main.tsx`, `mock/settings.ts` | Site/pricing/materials mock; bootstrap/accessor skip; không REST các bảng này |
| **M2-01** | Designer listing/publish/version/license | Designer/Catalog | M0-02 | `DesignerDashboardView.tsx`, `components/designer/**`, `mock/designer.ts` | Publish mock; owner/version/license; A không sửa B |
| **M2-02** | Designer sales/royalty/payout | Designer + Finance | M2-01 | `DesignerOverviewTab.tsx`, `DesignerPayoutsTab.tsx`, `mock/ledger.ts` | Sales/royalty theo mock ledger; pending/available/paid có nhãn |
| **M3-01** | Print RFQ + mock file intake | Buyer/Commerce | M0-02 | `Tool3DView.tsx`, `QuoteSummaryPanel.tsx`, `mock/print.ts` | File metadata lưu mock; F5 còn metadata; quote tạo được |
| **M3-02** | Workshop quote/accept/decline/SLA | Workshop | M3-01 | `WorkshopSettingsView.tsx`, `components/workshop/**`, `LabRoute.tsx`, `mock/print.ts` | Quote N/N+1; accept/decline; expiry; A/B isolated; /lab mock-ready |
| **M3-03** | Print job/QC/proof/shipment | Workshop | M3-02 | `PrintJobDetail.tsx`, `QueueTab.tsx`, `mock/qc.ts` | Stage gate; QC mock persist; ship mock; reload còn record |
| **M4-01** | Admin queues/order detail mock | Admin/UX | M1/M3 | `ports.ts`, `index.ts`, `mock/adminOrders.ts`, `AdminDashboardView.tsx`, `Group0/Group5`, `AdminOrderDetailPanel.tsx` | 4 queue mock; confirm/refund/assign; QC read-only; no DB |
| **M4-02a** | Admin catalog mock | Admin/UX | M1-01/M0-02 | `ports.ts`, `index.ts`, `types/marketplaceMock.ts`, `fixtures.ts`, `store.ts`, `mock/adminCatalog.ts`, `AdminProductsPanel.tsx`, `useCatalogData.ts` | List all status/publish/delete mock; no DB |
| **M4-02b** | Admin designer/KYC mock | Admin/UX | M4-02a | `ports.ts`, `index.ts`, `types/marketplaceMock.ts`, `mock/adminPeople.ts`, 2 store, 2 panel | Royalty/KYC/NDA/promote mock; no DB |
| **M4-03** | Mock finance/ledger/payout/refund | Finance + Admin | M2/M3 | `mock/ledger.ts`, `AdminOrderDetailPanel.tsx`, `DesignerPayoutsTab.tsx` | Full refund mock revoke; payout idempotent; “đã trả” có event |
| **M4-04** | Demo admin subroles | Admin/UX | M4-01 | `mock/roles.ts`, `AdminSidebar.tsx`, `AdminDashboardView.tsx` | Ops/Catalog/Finance/Support chỉ thấy CTA mock đúng; direct URL 403 mock |
| **M5-01** | Data-honesty/UX fixes | Admin/UX + Buyer | M1–M4 | `CheckoutView`, `OrderProgress`, `Group0`, `AdminSettings`, `MyOrders` | Buyer/lab: digital no address; one MES pipeline; toast; 0 vs — |
| **M5-01b** | Admin pipeline/nav single source | Admin/UX | M5-01/M4-04 | `Group5ProductionPanel`, `useProductionStore`, `AdminDashboardView` | Admin 8-stage/nav label cùng nguồn; live unchanged |
| **M5-02** | Responsive/a11y pass | QA + Admin | M1–M4 | chỉ CSS/component nhỏ, không schema | 390/768/1440; 0 tràn/pageerror; focus/keyboard/empty/error |
| **M5-03** | Demo script + QA evidence | QA | M5-01/02 | `docs/demo/MOCK-DEMO-SCRIPT.md`, `tests/unit/**` | Kịch bản 4 actor chạy được; evidence local/mock |

**DB phase D (không làm trong plan này):** D0 schema quote/print/QC/ledger; D1 server pricing/order RPC; D2 Storage/RLS; D3 payment provider; D4 thay `MockMarketplaceAdapter` bằng `SupabaseMarketplaceAdapter`, backfill/migration/release. Contract M0 giữ nguyên để D4 chỉ thay adapter.

### Thứ tự chạy đề xuất

1. **M0-01 → M0-02 → M0-03** (một owner, tuần tự; mở mock mode trước).
2. Sau M0: chạy song song **M1-01**, **M2-01**, **M3-01** (3 owner khác file).
3. **M1-02 → M1-03/M1-04**; **M2-02**; **M3-02 → M3-03**.
4. **M4-01/M4-02** sau khi M1/M2/M3 có mock data; **M4-03/M4-04** sau M4-01.
5. **M5-01/02/03** cuối, QA độc lập; chỉ sau M5 PASS mới mở phase D.

Không dispatch M4 trước khi có mock order/quote/QC; không dispatch hai task cùng file. Nếu cần sửa cross-scope, Lead đổi owner task, không mở PR song song cùng file.

---

## M0 — Mock foundation

### Task M0-01: Mock mode + mock auth/role switch

**Files:**
- Create: `src/backend/marketplace/mode.ts`
- Create: `src/frontend/components/demo/DemoRoleSwitcher.tsx`
- Modify: `src/frontend/context/AuthContext.tsx`
- Modify: `src/App.tsx` (mount switcher/banner)
- Modify: `.env.example` (thêm `VITE_MOCK_MARKETPLACE=false`)

**Interfaces:**
- `export const isMockMarketplace = (): boolean` đọc `import.meta.env.VITE_MOCK_MARKETPLACE === 'true'`.
- `export type DemoRole = 'buyer' | 'designer' | 'workshop' | 'admin'`.
- `switchDemoRole(role: DemoRole): void` chỉ trong mock mode; ghi `sessionStorage['vcube_demo_role']`.
- `AuthContext` mock branch trả profile giả `demo-<role>`; **không** gọi Supabase, **không** cấp quyền live.

**Steps:**
- [ ] Test `tests/unit/marketplaceMode.test.ts`: flag parse; role round-trip; unknown role fallback buyer.
- [ ] Implement mode + mock auth branch; live branch giữ nguyên.
- [ ] Browser: flag true → đổi 4 role, **0 request Supabase Auth** (data hooks còn REST đến M1-01);
  flag false → login page/live như cũ. Không coi REST data còn lại là pass mock đầy đủ.
- [ ] Commit `feat(mock): add mock marketplace mode and role switch`.

### Task M0-02: Ports + fixtures + session store

**Files:**
- Create: `src/backend/marketplace/ports.ts`
- Create: `src/backend/marketplace/mock/fixtures.ts`
- Create: `src/backend/marketplace/mock/store.ts`
- Create: `src/backend/marketplace/index.ts`
- Create: `src/types/marketplaceMock.ts`

**Interfaces (tối thiểu):**
```ts
export interface MarketplacePort {
  catalog: { listPublished(): Promise<Product[]>; get(id: string): Promise<Product | null>; };
  orders: {
    createDigital(input: { productId: string; quantity: number; idempotencyKey: string }): Promise<Order>;
    confirmPayment(orderId: string): Promise<Order>;
    refund(orderId: string, reason: string): Promise<Order>;
    listBuyerOrders(): Promise<Order[]>;
  };
  digital: { listEntitlements(): Promise<DigitalAsset[]>; signDownload(assetId: string): Promise<{ url: string; expiresAt: string }>; };
  designer: { listOwnProducts(designerId: string): Promise<Product[]>; sales(designerId: string): Promise<DesignerSale[]>; };
  print: {
    createRfq(input: PrintRfqInput): Promise<PrintRfq>;
    quote(rfqId: string, input: PrintQuoteInput): Promise<PrintQuote>;
    acceptQuote(rfqId: string, quoteId: string): Promise<void>;
    listJobs(workshopId: string): Promise<PrintJob[]>;
    saveQc(jobId: string, input: QcInput): Promise<QcRecord>;
    ship(jobId: string, input: ShipInput): Promise<Shipment>;
  };
  finance: { ledger(filter?: LedgerFilter): Promise<LedgerEntry[]>; };
  reset(): void;
}
export function getMarketplace(): MarketplacePort;
```
- Mock store: `sessionStorage` key `vcube_mock_marketplace_v1`; seed 6 products (3 digital, 3 print), 2 designers, 2 workshops, 1 admin, buyer/guest fixtures, 4 orders, 2 RFQs, 2 quotes, 1 QC, ledger. **sessionStorage là per-tab:** demo 1 tab + role switch; ghi `shortcut:` trong store, không thêm BroadcastChannel.
- `MockEntitlement` nội bộ (orderId/buyerId/assetId/license/version/maxDownloads/downloadsCount/revokedAt) map sang `DigitalAsset` ở adapter; `DigitalAsset` hiện không có order/buyer/revoke.
- `createDigitalOrder` reducer nhận `idempotencyKey` bắt buộc; port optional/không dedupe nếu thiếu, M1-02 sinh key ổn định.
- Pure reducers: `createDigitalOrder`, `confirmPayment`, `refund`, `acceptQuote`, `advanceStage`, `saveQc`, `ship`, `postLedger` (testable, no React). Không import `orderMoney.ts` (WIP); mock tự tính lineTotal, D4 mới map.
- Không tạo `mock/{catalog,designer,print,qc,ledger}.ts` trong M0-02; các file đó thuộc M1/M2/M3.

**Acceptance:**
- `tests/unit/mockMarketplaceStore.test.ts` PASS: seed deterministic, reset, idempotency (same key/payload), refund revoke, quote N+1 invalidates N, stage gate.
- No Supabase import in `src/backend/marketplace/**` (grep).

### Task M0-03: Demo reset in existing banner

**Files:** `src/frontend/components/demo/DemoResetButton.tsx` (mới), `DemoRoleSwitcher.tsx` (sửa).
- M0-01 đã có banner DEMO + role switcher; **không tạo banner thứ hai**.
- Thêm nút “Đặt lại dữ liệu demo” vào switcher: gọi `getMarketplace().reset()` rồi `window.location.reload()` (giữ role trong sessionStorage).
- Chỉ render khi `isMockMarketplace()`; live không đổi.

---

## M1 — Buyer digital demo

### Task M1-01: Mock catalog
- Modify `useCatalogData.ts`: nếu mock, `getMarketplace().catalog.listPublished()`; giữ live branch.
- Fixtures 6 published products; ảnh dùng placeholder hiện có hoặc `thumbnailUrl=''`, **không thêm ảnh stock**.
- Test: Home/Explore/PDP 390/1440; 0 request Supabase.

### Task M1-02: Digital checkout
- Modify `CheckoutView.tsx`: mock branch gọi `orders.createDigital`; tổng lấy từ port, không từ `item.price`; digital-only **không** required address; guest bị chặn trước pay (C-7 default); success mock order.
- Modify `ProductDetailView`/`CartView` chỉ nếu cần nhãn demo.
- Test: digital order mock paid; reload; total; duplicate click idempotent; no address; no Supabase.

### Task M1-03: Entitlement/library
- Modify `AssetLibraryView.tsx`, `deliveryService.ts`: mock entitlements; download tạo Blob text `DEMO-LICENSE.txt` (không phải CAD thật); license/version/download limit hiển thị; refund revoke -> 404 mock.
- Test: buyer A vs B; refunded; max downloads.

### Task M1-04: Orders/tracking/guest
- Modify `MyOrdersView`, `OrderSuccessView`, `OrderTrackingView`, `useOrdersData.ts`: mock orders; guest login gate; success/tracking đúng; invoice mock chỉ khi có order; empty/error; không gọi `/rest/v1/orders` trong mock.
- Test: buyer sees own only; guest no token path; invoice.

### Task M1-06: Mock deep-link order lookup + invoice
- `routeWrappers.tsx`: mock `OrderSuccessRoute`/`OrderTrackingRoute` resolve order from `orders` prop + `getMockOrderById`/store; skip `OrderService.getOrderDetail`; deep-link demo orders work; unknown shows not-found, not DB error.
- `InvoiceModal.tsx`: mock uses the `order` prop or `getMockOrderById`; skip `getOrderDetail`; no `/rest/v1/orders`.
- `mock/orders.ts`: add pure `getMockOrderById(orders,id)` / `listMockOrders` helper; test.
- Test: deep-link id, guest demo id notice, unknown not-found, invoice mock, no service call.

### Task M1-05: Mock settings/pricing/material catalog
- Modify `useSiteSettings.ts`, `useCatalogData.ts`, `useSettings.ts`, `InvoiceModal.tsx`, `CheckoutView.tsx`, `main.tsx` + `mock/settings.ts`: mock site_content/app_settings/pricing_configs/pricing_global_settings/materials/printers/accessories; `main.tsx` bỏ `bootstrapSettings()` trong mock; `InvoiceModal`/`CheckoutView` dùng fixture thay `getAppSettings` khi mock; live branch nguyên vẹn; không REST các bảng này trong mock.
- Test: Home/PDP/Quote dùng fixture; pricing/VAT/ship defaults; reload/reset deterministic; network 0 request settings tables.

---

## M2 — Designer demo

### Task M2-01: Listing/publish/version/license
- `DesignerDashboardView` + `DesignerModelsManagerTab` + `DesignerUploadWizardTab`: mock port; publish -> status published; version/license; owner A/B; no real upload (use metadata + demo file name). **Bắt buộc ≤800 dòng:** tách presentational table/form sang `DesignerModelsTable.tsx` / `DesignerUploadForm.tsx` nếu cần.
- Test: publish; A cannot edit B; sold asset immutable in mock; `guard-max-lines` PASS.

### Task M2-02: Sales/royalty/payout
- `DesignerOverviewTab`/`DesignerPayoutsTab` + `mock/ledger.ts`: sales from mock order lines; pending/available/paid labels; payout mock creates ledger event; no “paid” without event.
- Test: A vs B; refund reduces; payout idempotent.

---

## M3 — Print RFQ / Workshop / QC demo

### Task M3-01: Print RFQ + file metadata
- `Tool3DView`/`QuoteSummaryPanel`: nút “Gửi yêu cầu báo giá” trong mock; lưu `PrintRfq` metadata (fileName/size/checksum fake) vào store; không upload thật; F5 còn metadata; quote page không tạo payable.
- **Bắt buộc ≤800 dòng:** tách CTA/trạng thái RFQ sang `QuoteRfqDemoBlock.tsx`; Tool3DView/QuoteSummaryPanel không vượt baseline max-lines.
- Test: create RFQ; reload; file metadata; no real file; `check-max-lines` PASS.

### Task M3-02: Quote/accept/decline/SLA
- `WorkshopSettingsView` + `components/workshop/**` + `LabRoute`: quote N (price/ETA/expiry), N+1 invalidates N, accept/decline, reassign, Suspended; mock mode `/lab` vào thẳng MES (không đọc `workshop_profiles` DB); mock roles A/B.
- Test: quote version, expiry, A/B isolation, decline reason; `/lab` mock gate.

### Task M3-03: Print job/QC/proof/shipment
- `PrintJobDetail`, `QueueTab`, `mock/qc.ts`: stage gate (paid+accepted+file verified); QC form -> mock record; proof placeholder; ship -> tracking; reload persists in `sessionStorage` (metadata only, no real photo).
- `Group5ProductionPanel` **không** thuộc task này; Admin/UX đọc mock QC ở M4-01.
- Test: stage skip/lùi; QC reload; ship without QC deny; stock not deducted twice.

---

## M4 — Admin demo

### Task M4-01: Queues/order detail
- `AdminDashboardView`, `Group0`, `Group5`, `AdminOrderDetailPanel` + `mock/adminOrders.ts`: mock list all/queues; confirm/refund/assign mutate mock; 4 queue labels; QC read-only; toast after commit; no DB/Supabase.
- Test: queue counts; confirm/refund; assign; no DB; A/B; reset.

### Task M4-02a: Admin catalog mock
- `AdminProductsPanel`, `useCatalogData` + `mock/adminCatalog.ts`: mock list all statuses (draft/under review/published), publish/delete; published invariant giữ đúng 6; `countDigitalAssets` thay bằng metadata `cadFileUrl`/asset mock; no DB/Supabase.
- Test: list all; publish draft→published; digital thiếu file chặn; delete; non-admin deny; reset deterministic; published vẫn 6.

### Task M4-02b: Admin designer/KYC mock
- `Group2DesignersPanel`, `Group3CustomersPanel`, 2 store + `mock/adminPeople.ts`: mock list/update royalty 5–25, KYC approve/reject, NDA, promote; A/B; no DB/Supabase; no PII; toast sau commit.
- Test: royalty validation; KYC notes; NDA set/clear; promote idempotent; non-admin deny; no fake paid.

### Task M4-03: Finance/ledger/payout/refund
- `mock/ledger.ts`, `AdminOrderDetailPanel`, `DesignerPayoutsTab`: ledger append-only; full refund revoke; payout event; reconciliation labels; partial/mixed disabled.
- Test: refund idempotent; payout idempotent; sums.

### Task M4-04: Demo admin subroles
- `AdminSidebar` + `AdminDashboardView` + mock roles: Ops/Catalog/Finance/Support; only demo claims; nav filters; direct URL 403 mock; live unchanged.
- Test: each role sees allowed CTA; other role direct URL 403 mock.
- Test: each role sees allowed CTA; other role direct URL shows 403 mock.

---

## M5 — UX/QA

### M5-01: Data-honesty/UX fixes
- Digital-only address conditional; one MES pipeline for buyer/lab; toast after commit; invoice/tracking only when writer; labels `—` vs `0`; `download_limit` displayed.
- Test source + browser.

### M5-01b: Admin pipeline/nav single source
- `Group5ProductionPanel` + `useProductionStore` dùng `MES_PIPELINE_STAGES` thay `KANBAN_STAGES` trùng; `AdminDashboardView` nav label "Cài đặt hệ thống" khớp panel; live unchanged.
- Test: 8 labels/nấc cùng nguồn; nav label; `check-max-lines` PASS.

### M5-02: Responsive/a11y
- 390/768/1440 for Buyer/Designer/Workshop/Admin; 0 tràn/pageerror; keyboard/focus; images alt; empty/loading/error.
- Test browser; no private auth (mock role).

### M5-03: Demo script + evidence
- `docs/demo/MOCK-DEMO-SCRIPT.md`: 4 kịch bản; reset; expected screens; known mock limits.
- `tests/unit/mockMarketplaceStore.test.ts` + browser evidence; report `LOCAL/MOCK` only.

---

## DB phase D (separate, not this plan)

| Phase | Nội dung | Gate |
|---|---|---|
| D0 | Schema/RPC/RLS/Storage cho `print_files`, `order_print_files`, `print_quotes`, `qc_records`, `ledger_entries`, `payouts` | DB trắng + migration chain; policy matrix |
| D1 | Server pricing/order contract; một payload; payment/entitlement atomic | T-PRICE/T-MONEY negative PASS |
| D2 | Storage private, signed URL TTL, sold asset guard; role projection | T-FILE/T-ROLE PASS |
| D3 | Payment provider/sandbox, refund/payout idempotency | T-MONEY/PASS staging |
| D4 | Replace `MockMarketplaceAdapter` with `SupabaseMarketplaceAdapter`; backfill/rollout | G3/G4/G5; production only after owner |

**Quy tắc:** mock adapter contract không đổi khi sang D4; UI không sửa nếu contract giữ. DB phase do DB/Security writer duy nhất, không dùng WIP 7 file mù.

---

## Agent ownership / conflict rules

- **Lead/Platform:** M0-01/02/03, `App.tsx`, `AuthContext.tsx`, `src/backend/marketplace/**`; không sửa service DB.
- **Buyer/Commerce:** M1 + M3-01; `CheckoutView`, `CartView`, `ProductDetailView`, `AssetLibraryView`, `MyOrdersView`, `OrderSuccessView`, `OrderTrackingView`, `useCatalogData`, `Tool3DView`, `QuoteSummaryPanel`.
- **Designer/Catalog:** M2; `DesignerDashboardView`, `components/designer/**`.
- **Workshop/Production:** M3-02/03; `WorkshopSettingsView`, `components/workshop/**`, `PrintJobDetail`, `QueueTab`.
- **Admin/UX:** M4 + M5-01/02; `AdminDashboardView`, `components/admin/**`, `Group0/Group5`, `AdminOrderDetailPanel`, `AdminSidebar`.
- **Finance:** M2-02/M4-03 mock ledger, no schema.
- **QA:** M5-03, read-only; không sửa implementation.
- **DB/Security:** phase D only; không sửa mock files.

**Cấm:** hai writer cùng file; sửa `orderService.ts`/`orderMoney.ts`/`supabase/migrations/**` trong mock phase; gọi Supabase trong mock mode; commit/push.

---

## Definition of Done (mock phase)

1. `VITE_MOCK_MARKETPLACE=true`: 4 role demo chạy; 0 Supabase request; reset hoạt động.
2. `VITE_MOCK_MARKETPLACE=false`: live mode không đổi; login/DB như cũ.
3. `npm run lint`, `npm run test:unit`, `npm run build`, `npm run check` PASS (không hồi quy baseline).
4. Browser 390/768/1440 cho 4 actor; 0 pageerror/tràn; empty/loading/error có nhãn đúng.
5. Demo script 4 luồng: digital paid→file; print RFQ→quote→accept→QC→ship; designer sales/payout; admin queue/refund.
6. Không có “đã thanh toán/đã trả/đã giao/QC đạt” nếu mock store chưa có event; mọi item `[DEMO]`.
7. Không sửa DB/migration/WIP 7 file; report `MOCK` rõ, DB phase D tách.
