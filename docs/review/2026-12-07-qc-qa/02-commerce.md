<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# QA — Commerce / money integrity (`/cart` → `/checkout` → `/order-success` → `/tracking` → `/orders`)

Repo `/home/agent/workspace/Vcube` @ `4d86a17` · Node 24.23 · dev http://localhost:3000 (live Supabase, `VITE_MOCK_MARKETPLACE=false`, `VITE_ATOMIC_ORDER` **unset** ⇒ legacy write path)
Owner: qa-commerce · task-6 · READ-ONLY review (không sửa code, không ghi DB, không commit).

**Phương pháp:** đọc code + `file:line`; đối chiếu client ↔ `supabase/migrations/`; query Supabase live (MCP, SELECT-only) để lấy số thật; `npm run test:unit` thật. Không có headless browser ⇒ mọi phát biểu về render là suy luận từ code (đánh dấu *static*).

> **Câu chốt:** luồng tiền chạy được, nhưng **máy chủ không sở hữu con số tiền**. `orders.total_amount`, `orders.payment` (jsonb) và `orders.items[].price` đều do trình duyệt khai; DB chỉ kiểm giá **kệnh tệp số**, **kệnh in không kiểm gì**. DB không có `CHECK`/trigger nào buộc `total_amount` bằng tổng dòng. Hệ quả: 3 con số tiền cho cùng một đơn (jsonb / cột snapshot / `payment_transactions.amount`) và không có bước đối soát nào.

---

## 1. Flow inventory

| Route | Element | Component | Write/read chính | Nguồn live | Nguồn mock |
|---|---|---|---|---|---|
| `/cart` | `AppRoutes.tsx:254-266` | `CartView.tsx` | `useCartStore` + `computeShippingFee` + `computeVat` | `site_content` (ship), `pricing_global_settings` (VAT) | `DEMO_APP_SETTINGS` / `DEMO_PRICING_CONFIG` (`useSettings.ts:75,165,211`) |
| `/checkout` | `AppRoutes.tsx:267-280` | `CheckoutView.tsx` | `getOrderGateway().createOrder` → `saveOrder`/`create_order_atomic`; `finalize_digital_delivery` | `orders` INSERT (client payload) | `getMarketplace().orders.createDigital` + `confirmPayment` (`CheckoutView.tsx:168-191`) |
| `/order-success`, `/order-success/:orderId` | `AppRoutes.tsx:281-300` | `OrderSuccessView.tsx` | đọc `orders` (prop/DB), `InvoiceModal` | `orders` + `orders.payment` jsonb | `resolveMockOrderById` (`mock/orders.ts:122-130`) |
| `/tracking`, `/tracking/:orderId` | `AppRoutes.tsx:301-322` | `OrderTrackingView.tsx` | `OrderService.getOrderDetail` / token RPC | `orders` + `order_items` + `order_files` | mock state |
| `/orders` | `AppRoutes.tsx:323-336` | `MyOrdersView.tsx` | `useOrdersData` | `dbService.getOrders(email)` | `listBuyerOrders` (`mock/store.ts:750`) |
| `/my-orders` | `AppRoutes.tsx:337` | — | **redirect** `/orders` | — | — |

Phụ trợ tiền: `src/utils/pricingEngine.ts` (giá 1 chi tiết in, dùng **trước** khi vào giỏ), `src/backend/services/orderMoney.ts` (chia 3 bên khi admin xác nhận tiền), `orderGateway.ts` (ranh giới ghi), `orderRefundResult.ts` (map hàng RPC refund), `designerRoyalty.ts` (gộp royalty theo `designer_id`), `src/frontend/lib/vat.ts` (VAT 1 nguồn).

---

## 2. Money map (công thức → file:line → ai tin)

| # | Con số | Công thức / nguồn | file:line | DB có tính lại? |
|---|---|---|---|---|
| M1 | `line_total` (giỏ) | `price × quantity` | `CheckoutView.tsx:130-132`; `CartView.tsx:51-53` | ❌ chỉ với tệp số (xem M10). Kệnh in: **không** |
| M2 | `shipping_fee` | `subtotalPhysical >= freeThreshold ? 0 : standardFee` (mặc định 30000 / 300000) | `database.ts:38-56`; gọi `CheckoutView.tsx:135` | ❌ client khai, DB chỉ lưu |
| M3 | `discount` | store Zustand (`appliedDiscount`), **không có nguồn server** (promo đã tắt: `CartView.tsx:30-32`) | `useCartStore.ts:13`; `CheckoutView.tsx:140,276` | ❌ DB **không có cột discount** |
| M4 | `taxable` (VAT base) | `max(0, subtotal + shippingFee − discount)` ⇒ **VAT tính trên phí ship, đã gồm tệp số** | `CheckoutView.tsx:140-141`; lặp lại `CartView.tsx:65-66`, `CartDrawer.tsx:100` | ❌ |
| M5 | `vat_amount` | `round(taxable × rate)`; `rate` = `pricing_global_settings.vat_percent/100`, `null` = chưa cấu hình (ẩn dòng) | `vat.ts:60-69`, `vat.ts:48-52`; `CheckoutView.tsx:76-77` | ⚠️ chỉ ghi snapshot khi admin confirm; nguồn ưu tiên là `payment.tax` client (§4) |
| M6 | `total` | `vat ? vat.total : taxable` | `CheckoutView.tsx:142` → `payment.total` (`:281`) | ⚠️ `orders.total_amount` **= đúng số client gửi** (`database.ts:349,389`; `orderGateway.ts:182`; `create_order_atomic` #14:193) |
| M7 | phí nền tảng **dòng in** | `lineTotal × workshopCommissionPercent/100` (= chiết khấu xưởng) | `orderMoney.ts:148-152` | ✅ tính lại ở server **nhưng từ `order.items[].price` client** (`orderService.ts:435-450`) |
| M8 | phí nền tảng **dòng số** | `lineTotal × marketplaceFeePercent/100` | `orderMoney.ts:190-194` | ✅ như trên |
| M9 | phí nền tảng **cấp đơn** | `Σ fee dòng + marketplaceFixedFeeVnd`; mọi dòng phải tính được, nếu không ⇒ `null` | `orderMoney.ts:233-239` | ✅ |
| M10 | payout xưởng | `Σ(print line − phí) + shipping_fee` | `orderMoney.ts:250-254` | ✅ (nhưng chỉ ghi lúc confirm, xem C-05) |
| M11 | payout designer | `Σ(digital line × royalty)`; royalty: `designer_id` → tên → default | `orderMoney.ts:175-193`, `:256-261`; nguồn % `orderService.ts:279-322` | ✅ |
| M12 | `payment_transactions.amount` | admin nhập tay (prefill = `payment.total`), RPC = `orders.total_amount` | `AdminOrderDetailPanel.tsx:116,133-143`; `orderService.ts:432-433,484-491`; #14:384 | ❌ không đối soát `amount` với đơn |
| M13 | hoàn tiền | **toàn phần**, `= orders.total_amount` (±0.5), không hỗ trợ hoàn một phần | #16:296-300 (`refund_order`) | ✅ DB tự quyết — nhưng trên số **client khai** |
| M14 | giá tệp số (server) | so `items[].price` với `products.price_digital`, lệch > 0.5 ⇒ `22023` | #16:11-40 (`fn_orders_digital_price`) | ✅ **chỉ tệp số**; sản phẩm thiếu `price_digital` ⇒ bỏ kiểm (fail-open) |
| M15 | giá tệp số (`order_items`) | trigger **ghi đè** `unit_price = price_digital`, `line_total = price × qty` | #14:1093-1115 | ✅ |
| M16 | giá **kệnh in** (server) | — | **không tồn tại.** `price_physical` chỉ được khai (`20260901:32`), không hàm/trigger/RPC nào đọc | ❌ **không kiểm** |
| M17 | hiển thị hoá đơn | đọc thẳng `orders.payment` jsonb: `subtotalPhysical/Digital`, `discount`, `shippingFee`, `tax`, `total` | `InvoiceModal.tsx:233-238,421-446`; mapper `mappers.ts:382-383` | ❌ không đọc cột `subtotal_amount/vat_amount` |
| M18 | hiển thị admin | đọc **cột** `subtotal_amount/vat_amount/platform_fee_amount/...` | `mappers.ts:739-746`; `AdminOrderDetailPanel.tsx:245-251` | ✅ (nhưng xem C-04: 2 màn hình 2 số) |
| M19 | idempotency | `crypto.randomUUID()` giữ trong `useRef`, chỉ RPC dùng | `CheckoutView.tsx:158-163,306-310`; `orderGateway.ts:198-204` | ⚠️ legacy **bỏ qua khoá** (`orderGateway.ts:99-101`) |
| M20 | VAT nhãn "chưa cấu hình" | `vat_percent = null` ⇒ ẩn dòng + nói rõ đường dẫn cấu hình | `vat.ts:85-95` | ✅ trung thực |

**Kết luận money map:** server chỉ có **một** chốt giá thật (M14/M15, tệp số). Mọi con số còn lại — kể cả tổng tiền, phí ship, VAT, và **giá in** — được trình duyệt khai rồi DB lưu nguyên. `order_items` (nơi duy nhất DB tự tính lại lúc confirm) lại được tính từ chính `orders.items` do client gửi.

---

## 3. State machine — implemented vs DB-enforced

**Implemented (TS/UI):**

| Thứ | Giá trị | file:line |
|---|---|---|
| `Order['status']` | `pending_payment, processing, printing, post_processing, packaging, shipping, completed, cancelled` | `types/index.ts:86` |
| `status_stage_index` | 0..7 = 8 nấc MES | `OrderProgress.tsx:13-21`; `useProductionStore.ts:21-30` |
| `OrderPaymentStatus` | `awaiting_payment, paid, cod, cancelled, unpaid, refunded` | `types/index.ts:79` |
| Gate client (1 nấc, đã trả, COD) | `stageMoveOf` | `useProductionStore.ts:240-270` |
| Gate client (tệp in) | `printFileStageGuard` (đọc `orders.items` từ DB) | `orderStatus.ts:23-49` |
| Mapping chết | `cancelled → stage 7` (nấc cuối "Xuất xưởng giao") | `orderService.ts:83-92` — **0 caller** |

**Enforced (DB):**

| Luật | file:line | Ghi chú |
|---|---|---|
| `payment_status` ∈ 6 giá trị (có `refunded`) | #14:949-952 | drop + add + `validate` (bản `20261012100000:29-30` thiếu `refunded` — đã được #14 sửa) |
| `status` ∈ 8 giá trị, `stage_index` 0..7 | `20261012100000:44-80`; `20260901` §3c | — |
| INSERT không được `paid`, không được `stage > 0` | #16:244-261 (`fn_orders_insert_guard`) | ✅ chặn tự nhận "đã trả" lúc tạo đơn |
| UPDATE: tiến **tối đa 1 nấc**; vào nấc ≥3 phải `paid` và không COD; `service_role` bypass | #15:64-90 (`fn_orders_stage_gate`) | ✅ |
| `refunded ⇒ payment.isPaid=false` | #14:1034-1047 | ✅ |
| `pricing_source` ∈ server/mixed/legacy khi đổi `items` | #16:11-40 | ✅ tệp số |
| Guest insert: token ≥12, email, `status='pending_payment'`, `stage=0`, `payment_status ∈ (awaiting_payment,cod)`, `not paid` | #14:780-796 | ✅ đúng 7 điều kiện |
| Xưởng chỉ được đổi `status, status_stage_index, layer_progress, updated_at` | `20261010:926-1000` | ✅ chặn sửa tiền |
| `allowed_order_transitions()` (advisory, admin-only) | #15:95-131 | **không được UI nào gọi** |
| `order_items.quantity >= 1` | `20260901` §order_items | ✅ |
| `order_items.product_id` FK? | **KHÔNG** — `text not null` không references | live: 2/3 dòng số trỏ sản phẩm **không tồn tại** |

**Lệch giữa hai bên:**

| Loại | Cụ thể |
|---|---|
| DB cho phép, UI cấm | **xưởng in PATCH `status='cancelled'`/`'completed'`** ở bất kỳ nấc nào (cột `status` nằm trong allowlist `20261010:957`), trong khi UI chỉ cho tiến 1 nấc và không có nút cancel. Stage gate **không** ràng buộc `status ↔ stage`. |
| DB cho phép, UI cấm | Set `status='completed'` khi `stage_index=0`; set `layer_progress` tuỳ ý (chỉ `stage>=6` mới bị client ép 100 — `orderStatus.ts:69-71`). |
| UI render được, DB cấm | Đường chết `OrderService.updateOrderStatus('cancelled')` ⇒ ép stage 7 ⇒ jump 0→7 ⇒ `42501` (nếu ai đó nối lại hàm này). |
| UI cấm, DB cũng không có | nấc 1–2 **không cần** đã trả (đúng thiết kế: sản xuất bắt đầu nấc 3), nhưng không có luật "completed phải sau shipping", "cancelled phải có lý do/hoàn tiền". |
| Trạng thái không tồn tại | không có `partial_paid`, `disputed`, `expired`; đơn chờ thanh toán **không bao giờ tự hết hạn**. |

**Drift dữ liệu thật:** `orders.payment_status` (cột) ≠ `orders.payment->>'status'` (jsonb) trên 2/6 hàng live (`unpaid` vs `awaiting_payment`/`cod`). UI đọc **cột** (`mappers.ts:418-419`), gate DB đọc **cột**, nhưng hoá đơn đọc **jsonb** (`InvoiceModal.tsx:237-238`) ⇒ cùng 1 đơn có thể hiện "chưa trả" ở danh sách và "chờ chuyển khoản" trên hoá đơn.

---

## 4. Step-by-step trace (kèm phép tính & số live)

**(a) `/cart` — `CartView.tsx`**
`subtotal = Σ price×qty` (`:51-53`) → `shippingFee = computeShippingFee(subtotalPhysical, hasPhysical, siteContent)` (`:56`) → `taxable = max(0, subtotal + shipping − discount)` (`:65`) → `vat = computeVat(taxable, rate)` (`:66`) → `total = vat ? vat.total : taxable` (`:67`). Discount bị **gỡ** khi mở giỏ (`:90-100`) — nhưng chỉ ở màn này (C-10).

**(b) `/checkout` — `CheckoutView.tsx`**
Tính lại y hệt bằng **prop `cart`** (`:130-142`); VAT rate qua React Query (`:76-77`). Bấm submit:
1. `isProcessing` chặn double-click (`:146-147`).
2. Sinh `idempotencyKey` **một lần** (`:158-163`).
3. Build `newOrder` với `payment: { subtotalPhysical, subtotalDigital, shippingFee, discount, tax, vatRate, total, isPaid:false, status:'awaiting_payment' }` (`:269-284`); `method` là chuỗi hiển thị (`'VietQR Chuyển Khoản'`), COD bị quy về VietQR (`:207-210`).
4. Ghi DB qua `getOrderGateway()` (`:306-310`).
5. Nếu có dòng số: gọi `finalizeOrderDelivery` (best-effort, `:317-335`) — **luôn 0 tệp** vì đơn chưa `paid` (#16:90).

**Nhánh ghi thật (mặc định = legacy, vì `VITE_ATOMIC_ORDER` không set):**
`LegacyOrderGateway.createOrder` (`orderGateway.ts:93-102`) → `OrderService.createOrder` (`orderService.ts:61-76`) → id **mới** `VCB-<base36>-<4 số>` → `dbService.saveOrder` INSERT (`database.ts:331-410`): `total_amount = payment.total` (`:349,389`), `shipping_fee` (`:350,390`), `items = order.items` (`:400`), `payment` jsonb (`:403`), `payment_status = payment.status` (`:399`). Idempotency key **không được gửi** và **không được lưu** (live: `idempotency_key IS NULL` trên **6/6** đơn).

**Nhánh RPC (khi bật cờ):** `buildOrderPayload` (`orderGateway.ts:167-194`) → `create_order_atomic` (#14:77-288): server ép `status='pending_payment'`, `stage=0`, `payment_status` chỉ nhận `awaiting_payment|cod|unpaid`, sinh `secure_access_token` (#14:166), **nhưng `total_amount` lấy nguyên từ payload** (#14:193) và `items` (#14:198). `p_items` luôn `[]` (`orderGateway.ts:202`, CheckoutView không truyền `orderItems`) ⇒ **không có `order_items` lúc tạo đơn**.

**(c) `/order-success` + hoá đơn** — `InvoiceModal.tsx:233-238,421-446` in `payment.subtotalPhysical/Digital`, `discount`, `shippingFee`, `tax`, `total` từ **jsonb client**; không đọc `subtotal_amount/vat_amount`. Số live kiểm chứng công thức VAT: đơn `VCB-MU3KGXK5-9945` có `total=457920`, `shipping_fee=30000`, `pay_tax=33920` ⇒ taxable `424000 × 8% = 33920` ✓ (**VAT có tính trên phí ship**).

**(d) Admin xác nhận tiền** — `AdminOrderDetailPanel.tsx:131-164`: amount prefill = `order.payment.total` (`:116`), validate `> 0` (`:133-137`), gọi `OrderService.confirmManualPayment` (`:143`). Hàm này (`orderService.ts:342-621`) **không atomic**:
`(1)` idempotency theo `isOrderAlreadyConfirmed` (`:389-408`) → `(2)` `computeOrderMoney` từ `order.items[].price` + `payment.shippingFee` + `payment.tax/vatRate` (`:432-450`) → `(3a)` **INSERT `order_items`** (`:464-481`) → `(3b)` INSERT `payment_transactions.amount = input.amount` (`:483-508`) → `(3c)` INSERT `order_files` (`:510-556`) → `(4)` UPDATE `orders` ghi `subtotal_amount/vat_amount/platform_fee_amount/workshop_payout_amount/designer_payout_amount` + `paid` (`:558-582`) — **`total_amount` không được ghi lại**, `payment.total` jsonb cũng không đổi.
`updateOrderPaymentSnapshot` chỉ là `update({...patch})` (`database.ts:1063-1074`) ⇒ patch không có `total_amount` thì cột giữ số client.

**(e) `/tracking` + `/orders`** — `getOrderDetail` (`orderService.ts:116-198`) đọc `orders` → `order_items` → `payment_transactions` → `order_files`, ghi rõ `sources.items = order_items | orders_json_snapshot | unavailable_rls` (`types/orderRecords.ts:119`) ⇒ **không bịa** dòng tiền. Stage/`payment.status` lấy từ `orders` (cột), nên đơn cũ hiện đúng drift ở (d).

**(f) Hoàn tiền** — `refund_order` (#16:267-311): chỉ `paid`, bắt buộc lý do, **chỉ toàn phần** theo `orders.total_amount` (#16:296-300), thu hồi `order_files.revoked_at` (#16:306-307), ghi `order_refunds`. Idempotent khi retry cùng amount; amount khác ⇒ `23505` (#16:280-291). Không so với `payment_transactions`.

**Số liệu live (SELECT-only, 2026-12-07):**

| Đo | Giá trị | Ý nghĩa |
|---|---:|---|
| `orders` | **6** | 4 seed `DEMO-O0x` + 2 đơn thật `VCB-…` (2026-09) |
| `order_items` | **8** | chỉ 4 đơn seed; 2 đơn thật **0 dòng** |
| `payment_transactions` | **0** | **chưa từng chạy confirm trên DB này** |
| `order_refunds` | **0** | chưa từng refund |
| `order_files` | **0** | chưa từng cấp tệp số |
| `idempotency_key` | 6/6 **NULL** | xác nhận legacy path không idempotent |
| dòng số trỏ sản phẩm không tồn tại | **2/3** (`DEMO-P03`, `DEMO-P06`) | `order_items.product_id` không FK |
| đơn `paid` mà có tệp số | **2** (`DEMO-O03/O04`) → 0 `order_files` | `pricing_source='legacy'` chặn cấp tệp (#16:93) |
| VAT seed vs app | seed = 8% × subtotal; app = 8% × (subtotal+ship) | 2 quy tắc VAT trong cùng 1 DB |

⇒ **Luồng tiền end-to-end chưa có bằng chứng live nào**: 0 giao dịch, 0 hoàn tiền, 0 tệp. Mọi kết luận về confirm/refund dưới đây là *static + migration*.

---

## 5. Defects table

| ID | Sev | Symptom | Repro | file:line | Root cause | Mock impact | Fix |
|---|---|---|---|---|---|---|---|
| **C-01** | **P0** | Giá **kệnh in** và tổng đơn do client khai, DB không kiểm. Đơn in 1 đồng vẫn tạo được; admin confirm ghi nhận đúng 1 đồng; refund trả đúng 1 đồng | Gọi `POST /rest/v1/orders` (anon key có trong bundle) với `items:[{type:'physical',price:1,quantity:1}]`, `total_amount:1`, `payment_status:'awaiting_payment'` → 201. Hoặc sửa `price` trong localStorage/state trước khi submit | `CheckoutView.tsx:130-142,269-284`; `database.ts:349-350,389-403`; `orderGateway.ts:182-189`; #14:193; #16:22-26 (bỏ qua dòng không phải `digital`); **không hàm nào đọc `price_physical`** (`20260901:32`) | Không có trigger/RPC đối chiếu giá in với sản phẩm (F3 "cần quote" bị hoãn, nhưng đã ship production) | Mock **an toàn hơn live**: `buildMockDigitalCheckout` lấy `product.priceDigital`, bỏ `price` trong cart (`mock/orders.ts:59-99`); mock chưa nhận đơn in nên không lộ lỗ | **M** — thêm trigger `fn_orders_print_price` (đối chiếu `products.price_physical` hoặc snapshot quote) + `total_amount` recompute |
| **C-02** | **P0** | Retry sau lỗi mạng tạo **đơn thứ hai** (không idempotent ở đường mặc định). Hai đơn cùng hàng, cùng tiền | Chặn response lần 1 (timeout) → toast lỗi → bấm lại: 2 dòng `orders` khác `id`, `order_number` khác | `orderGateway.ts:93-102` (legacy bỏ `idempotencyKey`), `orderService.ts:61-76` (id mới mỗi lần), `CheckoutView.tsx:158-163,306-310` | Flag `VITE_ATOMIC_ORDER` mặc định **tắt** ⇒ chỉ RPC idempotent; legacy INSERT id ngẫu nhiên | Mock idempotent thật: khoá deterministic, 1 đơn khi submit 2 lần (`mockOrders.test.ts`, `mock/store.ts:252-268`) | **S** — bật RPC mặc định, hoặc truyền + lưu `idempotency_key` cho legacy (thêm cột đã có) |
| **C-03** | **P0** | Đóng tab/network chết giữa bước `(3a)` và `(3b)`: đơn còn `awaiting_payment` nhưng **đã có `order_items`** ⇒ mọi lần confirm sau trả `already_confirmed` ⇒ **kẹt vĩnh viễn**, không có snapshot tiền, không cấp tệp, không ai xác nhận được | Bấm xác nhận → kill tab đúng lúc (hoặc chặn request `payment_transactions`) → mở lại admin: "Đơn này đã được xác nhận thanh toán trước đó" | `orderService.ts:464-481` → `:483-508` (2 bước, compensation chỉ chạy khi hàm còn sống `:494-496`); `orderMoney.ts:282-292` (`orderItems.length > 0 ⇒ confirmed`) | Idempotency suy từ **dấu vết trung gian** (`order_items`) chứ không từ `paid`/`payment_transactions`; confirm không atomic | Mock confirm = 1 reducer nguyên tử (`mock/store.ts:334-391`) ⇒ không tái hiện được | **S** — `isOrderAlreadyConfirmed` chỉ tin `paid`/tx; hoặc chuyển sang `confirm_payment_atomic` |
| **C-04** | **P1** | **3 con số tiền / 1 đơn**: hoá đơn (`payment.*` jsonb) ≠ cột snapshot (`subtotal_amount`,`vat_amount`) ≠ `payment_transactions.amount`; không có bước đối soát. VAT còn 2 công thức: checkout `8% × (subtotal+ship−discount)` vs DB `8% × subtotal` khi `payment.tax` vắng; seed `DEMO-O0x` dùng subtotal-only | Mở 1 đơn ở hoá đơn và ở `AdminOrderDetailPanel` → 2 nguồn; xoá `payment.tax` rồi confirm → `vat_amount` = 8%×subtotal (thiếu ship); xem 4 đơn seed: `vat = 8%×subtotal`, còn đơn live `pay_tax = 8%×(subtotal+ship)` | `InvoiceModal.tsx:233-238,421-446`; `mappers.ts:382-383,739-746`; `CheckoutView.tsx:140-142`; `orderMoney.ts:218-230`; `vat.ts:55-69`; live: `DEMO-O01..04` vs `VCB-MU3KGXK5` | Không có cột `discount_amount`; VAT base không được chốt 1 nơi; hoá đơn không đọc cột đã đối soát | Mock: `tax: 0`, không ship/discount ⇒ demo không bao giờ lộ 2 công thức VAT | **S** — 1 hàm `computeVat` dùng chung client+DB-verify, thêm cột `discount_amount`, invoice đọc cột |
| **C-05** | **P1** | Snapshot payout **chỉ ghi 1 lần** lúc confirm. Admin confirm trước khi gán xưởng ⇒ `workshop_payout_amount = NULL` **vĩnh viễn** (không re-confirm được vì `already_confirmed`) | Đơn chưa `assigned_workshop_id`, commission default = NULL → confirm → cột payout NULL; gán xưởng sau → vẫn NULL | `orderService.ts:565-582` (writer duy nhất); `orderMoney.ts:148-152,250-254`; `orderService.ts:264-275` (fallback) | Snapshot không có đường tính lại; không có RPC `recompute_order_money` | Mock ledger tính lại theo dòng tại chỗ (`mockAdminOrders.ts:118-128`) | **S** — cho phép recompute snapshot khi đổi xưởng (admin-only) |
| **C-06** | **P1** | Submit được **khi VAT đang tải hoặc lỗi** ⇒ đơn thiếu VAT, không sửa được (payment snapshot bất biến) | Throttle `pricing_global_settings` mạng chậm/lỗi → bấm xác nhận ngay | `CheckoutView.tsx:79` (`vatPending` chỉ để hiển thị), `:141-142`, `:1029-1040` (nút submit không phụ thuộc `vatPending`/`pricingError`) | Thiếu gate "chưa cấu hình xong VAT thì không cho chốt tiền" | Mock đọc fixture đồng bộ ⇒ không lộ | **XS** — `disabled={vatPending}` + chặn khi `pricingError` |
| **C-07** | **P1** | Hoàn tiền neo vào `orders.total_amount` (client khai), **không** vào tiền thực nhận | Admin nhập 100.000 cho đơn 1.000.000 (nhập tay) → refund toàn phần ⇒ trả 1.000.000 | #16:296-300; #14:384; `orderService.ts:432-433,484-491` | Không so `payment_transactions.amount` với `total_amount`; refund không có "số đã thu" | Mock chặt hơn: refund theo `payment.total`, chặn partial (`mockLedgerFinance.test.ts`, `mock/store.ts:393-429`) | **S** — refund = `Σ posted charge`; confirm phải khớp `total_amount` hoặc tạo bản ghi chênh lệch |
| **C-08** | **P1** | Xưởng in tự đổi `status` sang `cancelled`/`completed` (DB cho phép) — UI không mở đường này | Lab PATCH `orders` `{status:'cancelled'}` trên đơn được giao (RLS `vcube_orders_workshop_update_progress`) | `20261010:811-822` + allowlist cột `20261010:957`; #15:64-90 (chỉ kiểm `status_stage_index`) | Stage gate không ràng buộc `status ↔ stage`; `status` nằm trong 4 cột xưởng được sửa | Mock `advanceStage` chặn terminal + 1 nấc (`mockAdminOrders.ts:196-256`) | **S** — thêm luật `status ↔ stage` + cấm xưởng đổi `cancelled` |
| **C-09** | **P1** | Đơn **đã trả** + có tệp số nhưng **không bao giờ** cấp được tệp: `pricing_source='legacy'` (đơn trước #16) và không có backfill | `DEMO-O03/O04`: `paid`, 2 dòng số, `pricing_source='legacy'`, `order_files = 0`; gọi `finalize_digital_delivery` → 0 dòng | #16:93-95 (gate), #16:11-40 (chỉ set khi insert/đổi `items`), không migration backfill | Fail-closed đúng hướng nhưng không có đường chuyển dữ liệu cũ | Mock cấp entitlement ngay khi confirm ⇒ demo "đẹp" hơn live | **S** — RPC admin re-evaluate `pricing_source` + backfill |
| **C-10** | **P2** | Discount cũ trong `localStorage` vẫn được trừ tiền nếu vào **thẳng** `/checkout` (cleanup chỉ ở `/cart`) | DevTools: `localStorage.vcube_cart_store.appliedDiscount = 999999` → mở `/checkout` | `CartView.tsx:90-100` (cleanup); `CheckoutView.tsx:53,140,276` (tin prop); `AppRoutes.tsx:271`; `useAppNavigation.ts:164-166` | Validate nằm ở 1 view; store persist; client tự đặt được | Mock bỏ qua discount hoàn toàn | **XS** — clamp `0` + xoá hẳn field khỏi store |
| **C-11** | **P2** | Khách vãng lai mua tệp số: đã trả nhưng **không tải được** cho tới khi "claim" đơn vào tài khoản | Mua guest → `/assets` rỗng (RPC `get_my_order_files` chỉ `o.user_id = auth.uid()`) | #14:840-841; #16:77-86 (chỉ đọc file khi là chủ/admin); `deliveryService.ts:208-230` | Quyền đọc tệp gắn `auth.uid`, token chỉ mở hàng `orders` | Mock buyer luôn là actor demo ⇒ không lộ | **M** — RPC đọc tệp theo token (đã có tiền lệ `finalize`), kèm UI nhắc claim |
| **C-12** | **P2** | `order_number` client sinh **4 số** (`#VCUBE-1000..9999`, 9000 giá trị) + UNIQUE; legacy không renumber ⇒ đơn thứ N có ~N/9000 xác suất fail cứng | Tạo 1000 đơn → ~11% lần bấm bị "trùng mã đơn" | `CheckoutView.tsx:154,215`; `saveOrder` INSERT (`database.ts:373-410`); RPC mới renumber (#14:160-163,279-283) | Mã đơn do client; chỉ RPC có retry | Mock dùng hash 8 hex (`mock/store.ts:293`) | **S** — bỏ `order_number` khỏi payload, để server sinh |
| **C-13** | **P2** | Số lượng không có trần: stepper cộng vô hạn; `mergeGuestCart` cộng dồn; tệp số có thể >1 (mua 3 bản 1 file) | Bấm `+` 1000 lần; hoặc merge giỏ guest 2 lần; seed `DEMO-O03` có dòng số `qty=3` | `CartView.tsx:362`; `ProductDetailView.tsx:701`; `useCartStore.ts:62-75`; #14:1106 (`line_total = price×qty`) | Không clamp qty cho tệp số; không max cho in | Mock chặn 1..99 (`mock/orders.ts:84-86`) | **XS** — clamp `qty=1` cho digital, max hợp lý cho in |
| **C-14** | **P3** | `OrderService.updateOrderStatus` map `cancelled → stage 7` (nấc "Xuất xưởng giao") — nếu nối lại sẽ vừa sai ngữ nghĩa vừa bị gate chặn `42501` | Grep: 0 caller | `orderService.ts:83-92`; `OrderProgress.tsx:13-21` | Dead code để lại mapping cũ | — | **XS** — xoá hàm |
| **C-15** | **P3** | 2 đơn live có `payment_status='unpaid'` nhưng `payment->>'status'='awaiting_payment'/'cod'` (drift 2 biểu diễn) | `select payment_status, payment->>'status' from orders` | `database.ts:399`; `mappers.ts:418-419`; `InvoiceModal.tsx:237-238` | Cột và jsonb cùng tồn tại, không trigger đồng bộ | — | **S** — 1 nguồn (`payment_status`), jsonb chỉ để render |
| **C-16** | **P3** | Dữ liệu seed `DEMO-O0x` dùng VAT trên **subtotal** (8%×250000=20000) trong khi app tính VAT trên **subtotal+ship** ⇒ demo dạy sai quy tắc thuế | So `DEMO-O01` (`vat=20000`, ship 30000) với `VCB-MU3KGXK5` (`tax=33920` = 8%×(394000+30000)) | seed `scripts/seed-sample-data.mjs`; `CheckoutView.tsx:140-141` | Seed viết tay, không dùng `computeVat` | Mock `tax:0` cũng khác | **XS** — seed dùng cùng công thức |

**Tổng: P0 = 3 · P1 = 6 · P2 = 4 · P3 = 3 (16 defect).**

---

## 6. Missing / empty / error states

| Trạng thái | Hiện tại | Đánh giá |
|---|---|---|
| `/cart` rỗng | `CartView.tsx:100-110` `EmptyState` + 2 CTA | ✅ |
| `/checkout` rỗng | `CheckoutView.tsx:481-482` → `CheckoutEmptyState` | ✅ |
| Giỏ toàn tệp số | ship = 0 (`database.ts:52`), không bắt địa chỉ | ✅ |
| Đơn ghi DB thất bại | khối `role="alert"` "ĐƠN HÀNG CHƯA ĐƯỢC TẠO" + nguyên văn lỗi (`CheckoutView.tsx:1010-1028`) | ✅ trung thực (OT-03) |
| Tạo tệp số lỗi sau khi tạo đơn | toast "Đơn đã tạo, nhưng chưa cấp được tệp" (`:322-334`) | ✅ |
| VAT chưa cấu hình | ẩn dòng + `vatNotConfiguredLabel()` (`vat.ts:85-87`) | ✅ |
| VAT đang tải | "Đang đọc cấu hình VAT…" (`:979`) nhưng **vẫn submit được** | ❌ C-06 |
| Không tìm thấy đơn (tracking) | `OrderDetailError` phân loại `not_found/network/forbidden` (`orderDetailError.ts`, test `orderDetailError.test.ts`) | ✅ |
| Đơn guest mất token | **không có cứu**: token chỉ hiện 1 lần (`CheckoutView.tsx:443-448`), không tra theo email | ⚠️ P2 vận hành |
| Khách tự huỷ đơn | **không có UI/không có RPC** (chỉ admin refund) | ⚠️ thiếu tính năng |
| Đơn chờ thanh toán quá hạn | không có `expired`, không job dọn | ⚠️ |
| Refund một phần | RPC chặn cứng (#16:295-298) — đúng thiết kế nhưng UI không nói trước khi bấm | ⚠️ copy |
| Xác nhận tiền sai số | UI chỉ validate `> 0` (`AdminOrderDetailPanel.tsx:133-137`); không so tổng đơn | ❌ C-07 |
| Hoá đơn đơn refunded | dùng `payment.status` (jsonb) → hiển thị theo ngày hoàn | ⚠️ *static* |
| Mock giỏ có hàng in | chặn trước khi bấm bằng `role="alert"` (`CheckoutView.tsx:1000-1008`) | ✅ trung thực |

---

## 7. Mock readiness verdict — ⚠️ (trung thực nhưng **không** money-faithful)

**✅ Điểm tốt (đã kiểm code + test):**
- Mock **không tin `price` trong giỏ**: tổng tính lại từ `product.priceDigital` (`mock/orders.ts:59-99`, test `mockOrders.test.ts` "total = product.priceDigital * quantity (bỏ qua price trong cart)"). ⇒ mock **an toàn hơn live** ở đúng chỗ live hỏng (C-01).
- Đơn mới **không** tự nhận đã trả: `status:'unpaid'`, không `isPaid`/`paidDate` (`mock/store.ts:305-315`); chỉ `confirmPayment` mới set paid (`:334-351`).
- Có ledger thật (append-only, idempotent theo key) + refund ghi bút toán âm, thu hồi entitlement (`mock/store.ts:393-429`; `mockLedgerFinance.test.ts` 13 test).
- Gate xưởng mô phỏng đúng: 1 nấc, nấc ≥3 cần đã thu tiền (đọc ledger), rời QC cần QC pass (`mockAdminOrders.ts:196-256`).
- Nhãn DEMO rõ ở checkout/success (`CheckoutView.tsx:381-406`), toast "không có giao dịch thật".

**❌ Chặn "mock-first" cho commerce:**
1. **Chỉ hỗ trợ 1 tệp số** (`buildMockDigitalCheckout`); giỏ in/mixed bị từ chối (`MOCK_DIGITAL_ONLY_MESSAGE`, `mock/orders.ts:74-76`) ⇒ **M3 (đơn in/mixed) chưa có mock** — đúng lúc live đang thiếu kiểm giá in (C-01).
2. **Mock money ≠ live money**: mock bỏ VAT, ship, discount (`mock/store.ts:305-315` chỉ `total = lineTotal`) trong khi live +VAT 8% +ship 30k ⇒ demo và production ra 2 tổng khác nhau cho cùng 1 file (vd 220.000 vs 269.600).
3. **Mock tự "trả tiền" ngay trong checkout** (`CheckoutView.tsx:177-183`: create → confirm → báo paid). Có nhãn DEMO nhưng vẫn là `paid` do UI điều khiển, không phải cổng — nếu nhãn bị bỏ/che, demo sẽ nói dối.
4. **State machine lệch**: mock refund đặt `status='cancelled'` (`mock/store.ts:406-410`) còn live giữ `status` (chỉ `payment_status='refunded'`, #16:303-305) ⇒ 2 luồng khác nhau cho cùng hành động.
5. Không mô phỏng được: confirm fail giữa đường (C-03), trùng mã đơn (C-12), guest không tải được tệp (C-11), VAT chưa cấu hình (C-06).

**Kết luận:** mock commerce **đủ để trình diễn luồng digital happy-path** và số tiền của nó *trung thực trong phạm vi nó mô phỏng* (không bịa paid, không tin giá client). Nhưng nó **không phải hợp đồng tiền của live** (thiếu VAT/ship/discount, auto-paid trong checkout), và **không có mock cho kênh in** — nơi có lỗ P0 thật. Nếu dùng mock làm "chuẩn" để nối DB, phải sửa 1–3 trước.

> Ghi chú liên vùng (không phải phạm vi task-6): mock hiện **không có live adapter** — `marketplace/index.ts:381-385` ném lỗi khi tắt mock; nhiều UI import thẳng `marketplace/mock/*`. Xem `00-QC-REPORT.md` §2 (platform).

---

## 8. Test coverage gaps

**Đo thật:** `npm run test:unit` → **670 test / 207 suite / 670 pass / 0 fail / 2,795 s**.

| Vùng | Test | Trạng thái |
|---|---|---|
| `pricingEngine` | 19 | ✅ hằng số công thức (điện, nhân công, gói, rounding 1.000đ, thiếu config ⇒ chặn) |
| `vat` | 8 | ✅ rate null/0, round, chặn âm — **không** test VAT trên phí ship |
| `orderMoney` | 25 | ✅ 3-bên chia tiền, rounding từng dòng, null-honesty, royalty id/name/default, idempotency, `buildOrderItemRows` |
| `mappers` | 22 | ✅ map hàng → domain |
| `orderRefundResult` | 7 | ✅ map hàng RPC |
| `designerRoyalty` | 6 | ✅ gộp id trùng/lệch |
| `paymentMethods` | 8 | ✅ VNPAY/COD/VietQR + readiness 2/3 |
| `mock*` | ~150 | ✅ orders, ledger, entitlements, status mapping, admin queues… |

**Không có test (khoảng trống thật):**

| Thiếu | Vì sao quan trọng |
|---|---|
| `CheckoutView` tổng tiền (subtotal/ship/discount/VAT/total) | Không test nào khoá công thức đang chạy thật ⇒ C-04/C-06 không bị bắt |
| `OrderService.createOrder` / `confirmManualPayment` | Chính là nơi C-03/C-05/C-07 sinh ra; **0 test**, cần DB |
| `orderGateway` payload & cờ `VITE_ATOMIC_ORDER` | C-02 nằm ở đây; không test cả 2 nhánh |
| SQL: `create_order_atomic`, `confirm_payment_atomic`, `fn_orders_stage_gate`, `refund_order`, `fn_orders_digital_price` | Không có test SQL/harness nào; live DB chứng minh: `payments=0`, `refunds=0` ⇒ **chưa từng chạy** |
| `InvoiceModal` render từ jsonb | C-04 |
| Discount cleanup / direct-`/checkout` | C-10 |
| Guest file entitlement (`get_my_order_files` + token) | C-11 |
| Không có E2E UI nào | Toàn bộ phát biểu về render là *static* |

**Khuyến nghị:** thêm 3 unit test thuần (không cần DB) là bắt được ngay: (1) `checkoutTotals(items, ship, discount, vatRate)` tách thành hàm thuần + test; (2) `isOrderAlreadyConfirmed` chỉ tin `paid`/tx (C-03); (3) `buildOrderPayload` map `total_amount = Σ line` (C-01 server-side expectation).

---

## 9. Top 5 priorities (mock-first)

1. **Khoá giá phía server cho kệnh in (C-01)** — P0, chặn nối DB. Thêm `fn_orders_print_price` (đối chiếu `products.price_physical` / snapshot quote, giống `fn_orders_digital_price`) + recompute `total_amount` trong `create_order_atomic`. Trước khi làm M3 (mock đơn in), **mock cũng phải** lấy giá từ product thay vì cart — hiện mock chưa có đơn in nên sẽ "học" đúng thói quen nếu không siết.
2. **Idempotency ở đường mặc định (C-02)** — P0. Bật `VITE_ATOMIC_ORDER=true` (đã có RPC), hoặc tối thiểu gửi + lưu `idempotency_key` cho legacy và tái dùng `id`. Mock đã idempotent ⇒ mock-first không bị ảnh hưởng.
3. **Confirm nguyên tử + idempotency đúng dấu vết (C-03, C-05)** — P0/P1. Chuyển admin confirm sang `confirm_payment_atomic` (đã có, nhưng **chưa UI nào gọi**), ghi `order_items` **trong cùng transaction**, và cho phép recompute snapshot khi gán xưởng sau. Mock confirm là 1 reducer ⇒ mock đã đúng mô hình này.
4. **Một nguồn tiền cho hoá đơn + hoàn tiền (C-04, C-07)** — P1. Hoá đơn đọc cột snapshot (không đọc jsonb client), thêm `discount_amount`, refund = `Σ payment_transactions posted`, confirm chặn lệch `amount` vs `total_amount`. Cần chốt 1 công thức VAT (đang 2: subtotal+ship vs subtotal) — đây là câu hỏi **cần PO/lead quyết**, không tự chọn.
5. **VAT readiness + backfill pricing_source (C-06, C-09)** — P1. Chặn submit khi `vatPending`/`pricingError`; thêm RPC admin re-evaluate `pricing_source` để các đơn `paid` cũ (live: 2) có thể nhận tệp. Trong mock: thêm nhánh "VAT chưa cấu hình" và "chưa cấp tệp" để demo dạy đúng trạng thái thay vì luôn thành công.

---

### Phụ lục — bằng chứng live (SELECT-only)

```
orders=6 · order_items=8 · payment_transactions=0 · order_refunds=0 · order_files=0
idempotency_key NOT NULL: 0/6
digital order_items trỏ product không tồn tại: 2/3 (DEMO-P03, DEMO-P06)
paid + digital: DEMO-O03 (qty 3), DEMO-O04 (price_digital 220000) → order_files=0, pricing_source='legacy'
VAT app:  VCB-MU3KGXK5 total 457920 = subtotal 394000 + ship 30000 + tax 33920 (8% × 424000)
VAT seed: DEMO-O01 vat 20000 = 8% × 250000 (KHÔNG tính ship)
orders.payment_status ≠ payment->>'status': 2/6 (unpaid vs awaiting_payment/cod)
```
