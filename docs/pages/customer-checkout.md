<!-- doc-meta: status=active; verified=2026-12-14; owner=thanh -->

# VCUBE Specification: Customer Checkout, Fulfillment & Asset Management

## 1. Scope & Architecture Overview

This specification details the post-discovery transaction lifecycle of VCUBE: shopping cart state synchronization, multi-step customer checkout, corporate VAT invoice requisition, the selectable VietQR transfer flow (VNPAY/COD are rendered but disabled), real-time 8-step MES production tracking, internal invoice generation, tolerance warranty claim intake, and the customer's personal digital CAD asset vault.

### Route & Component Inventory

| Path | Primary Component | Access Control | Primary Engineering Capabilities |
| :--- | :--- | :--- | :--- |
| `/cart` | `CartView.tsx` | Public | Physical vs. Digital separation, dynamic shipping fee calculation, free shipping progress bar, promo code validation, VAT breakdown |
| `Drawer` | `CartDrawer.tsx` | Public | Slide-over drawer mirroring cart state, real-time quantity mutations, direct checkout gateway |
| `/checkout` | `CheckoutView.tsx` | Public / Guest / Auth | Multi-step checkout, PII privacy protection, VietQR / VNPAY / COD payment flows, corporate VAT invoice form, terms acknowledgment |
| `/order-success/:orderId` | `OrderSuccessView.tsx` | Public (resolved from in-memory order list) | Order confirmation, guest tracking token display, invoice modal trigger, production dispatch alert |
| `/tracking` / `/tracking/:orderId`| `OrderTrackingView.tsx` | Public (RPC Token) | Real-time 8-stage MES pipeline (`OrderProgress.tsx`), layer print telemetry, carrier tracking integration |
| `/orders` (alias `/my-orders`) | `MyOrdersView.tsx` | Protected (any authenticated user) | Filterable order history, reorder pipeline, dimensional warranty claim modal (writes `warranty_claims`) |
| `/assets` (alias `/library`) | `AssetLibraryView.tsx` | Protected (any authenticated user) | Personal CAD vault, illustrative 3D block preview, signed download links when `order_files.storage_path` exists (`cad-files` private bucket, 60s TTL) |
| `/account` (alias `/profile`) | `AccountView.tsx` | Protected (any authenticated user) | Profile/password, billing & VAT info (`customer_profiles`), saved quotes, claim guest order |
| `Modal` | `InvoiceModal.tsx` | Opened from any view for the current order | Printable internal GTGT invoice, legal seller metadata from `app_settings`, no tax-authority signature |

---

## 2. `CartView.tsx` & `CartDrawer.tsx` — Cart Management

### 2.1 State Management via `useCartStore`
The cart state is globally managed via Zustand (`src/frontend/stores/useCartStore.ts`) with `localStorage` persistence under the key `vcube_cart_store`.

```typescript
export interface CartItem {
  id: string;
  productId: string;
  type: 'physical' | 'digital';
  name: string;
  designer: string;
  image: string;
  price: number;
  quantity: number;
  material?: string;
  color?: string;
  colorHex?: string;
  dimensions?: string;
  resolution?: string;
  weightGrams?: number | null;
  customText?: string;
  customFont?: string;
  customFontSize?: number;
  uploadedLogoName?: string;
  fileFormat?: string;
  licenseType?: string;
  selectedAccessories?: {
    id: string;
    name: string;
    quantity: number;
    unitPrice: number;
  }[];
}
```

### 2.2 Physical vs. Digital Item Segregation
The cart strictly segregates items based on their operational fulfillment type:
1. **Physical Fabrication Items (`type: 'physical'`)**:
   - Represents physical parts manufactured via 3D printing.
   - Retains parameters: selected material, color finish, layer resolution, custom engraving text (`customText`), optional accessories, and an estimated resin weight (`weightGrams`).
   - Contributes to shipment weight, standard delivery fees, and the free-shipping threshold calculation.
2. **Digital CAD Licenses (`type: 'digital'`)**:
   - Represents non-physical digital assets with a declared `fileFormat` and `licenseType`.
   - Incurs zero shipping cost ($0\text{ VND}$).
   - Grants access to download signed files in the Asset Library once an `order_files` row with a real `storage_path` exists (issued by RPC `finalize_digital_delivery` after payment; read through `get_my_order_files`).

### 2.3 Dynamic Shipping & Free Shipping Threshold
- **Configuration Source**: Managed via `siteContent.freeShippingThreshold` and `siteContent.standardShippingFee` (falling back to `DEFAULT_SALES_RULES`).
- **Shipping Calculation Algorithm (`computeShippingFee`)**:
  $$\text{Shipping Fee} = \begin{cases} 0 & \text{if } \text{physicalItems.length} = 0 \\ 0 & \text{if } \text{subtotalPhysical} \ge \text{freeShippingThreshold} \\ \text{standardShippingFee} & \text{otherwise} \end{cases}$$
- **Visual Progress Bar**: Displays real-time progress toward the free shipping goal:
  $$\text{Progress \%} = \min\left(100, \text{round}\left(\frac{\text{subtotalPhysical}}{\text{freeShippingThreshold}} \times 100\right)\right)$$
  Renders a dynamic message: *"Mua thêm [X] để được MIỄN PHÍ VẬN CHUYỂN toàn quốc!"* or *"Đủ điều kiện MIỄN PHÍ GIAO HÀNG toàn quốc (đơn từ [threshold])!"*.

### 2.4 Data-Honesty Promo Code Validation
In accordance with `docs/design/data-honesty.md`:
- Arbitrary client-side promo codes (e.g. legacy `TECH3D`, `VCUBE10`) have been eliminated.
- If a promo code cannot be verified against an active backend database promotion rule, the system explicitly rejects it with a clear explanation rather than applying an unbacked discount.
- Any legacy unverified discounts remaining in `localStorage` are automatically purged upon opening the cart.

### 2.5 VAT Calculation
- VAT rate is dynamically resolved from `pricing_global_settings.vat_percent` (via `usePricingGlobalSettings()`); there is no hardcoded 8% in the checkout code.
- Prices are quoted net of VAT; the checkout computes VAT as a transparent line item:
  $$\text{VAT Amount} = \text{round}\left((\text{Subtotal} + \text{ShippingFee} - \text{Discount}) \times \frac{\text{vatPercent}}{100}\right)$$
  If `vatPercent` is not configured in the system, the VAT line is omitted with an informative indicator.
- **Hai công thức đang tồn tại (QC C-04, chưa chốt):** checkout tính trên `subtotal + ship − discount`, còn snapshot tiền phía DB (`orderMoney.ts`) khi thiếu `payment.tax` tính `vatPercent × subtotal` (seed/DB dùng 8%, không tính ship). Đây là khác biệt đã đo, **không phải** một công thức duy nhất đã chốt; quyết định Q4 nằm ở [00-ESCALATION.md §6 Q4](../review/2026-12-07-qc-qa/00-ESCALATION.md).

---

## 3. `CheckoutView.tsx` (`/checkout`) — Multi-Step Checkout

### 3.1 Customer Privacy & Form Autofill
- **Zero PII Leaks**: Unauthenticated guest users always receive a blank form. Fabricated mock personas (e.g. "Kỹ Sư Trần Tuấn Anh") are completely prohibited.
- **Authenticated Autofill**: When a user is logged in, values for `fullName`, `phone`, and `email` are pre-populated from `public.user_profiles` (`displayName`, `phone`, `email`).

### 3.2 Payment Flow Implementations

```
                          +-------------------------------+
                          |    CHECKOUT VIEW PAYMENT      |
                          +---------------+---------------+
                                          |
               +--------------------------+--------------------------+
               |                                                     |
               v                                                     v
      +------------------+                            +------------------------------+
      | VietQR (chọn được)|                           | VNPAY / COD (render, disabled)|
      +--------+---------+                            | - VNPAY: chưa nối cổng        |
               |                                      | - COD: tắt trong MVP          |
     Dynamic Bank Info                                +--------------+---------------+
     from app_settings                                               |
     (Bank, Acc, Legal)                                              |
               |                                                     |
               +--------------------------+--------------------------+
                                          |
                                          v
                         +---------------------------------+
                         | getOrderGateway().createOrder() |
                         | - INSERT một dòng 'orders'      |
                         | - Snapshot items: orders.items  |
                         |   (jsonb); order_items ghi khi  |
                         |   admin xác nhận tiền           |
                         | - payment_status awaiting_payment|
                         | - Guest token mint tại          |
                         |   CheckoutView (không phải RPC) |
                         +----------------+----------------+
                                          |
                                          v
                         +---------------------------------+
                         | Navigate: /order-success/:id    |
                         +---------------------------------+
```

#### A. VietQR Dynamic Bank Transfer
- **Only selectable method** (`resolveSelectablePaymentMethod`); bank name, account number, and legal entity name are loaded dynamically from `app_settings` via `settingsService`. Hardcoded bank details are eliminated.
- **Transfer Syntax**: Prompts the user with a standardized reference format: `VCUBE [PHONE]` (order number is not embedded). Transfer details are hidden and an explicit "not configured — contact VCUBE" notice is shown when `app_settings` has no bank data.
- The order is created with `payment_status = 'awaiting_payment'`; only an operator reconciliation moves it to `paid`.

#### B. VNPAY Online Gateway
- Rendered but **disabled** (`VNPAY_NOT_CONNECTED_REASON`): no gateway payload/redirect exists, so the current UI cannot select it or create an order with `payment.method = 'VNPAY QR'`.

#### C. COD (Cash on Delivery)
- Rendered but **disabled** in the MVP (`COD chưa bật — chuyển khoản VietQR`). A legacy `cod` state resolves to `vietqr`, so the order is still created as `awaiting_payment`; the DB stage gate also blocks COD at stage ≥3.

### 3.3 Corporate GTGT Electronic Invoice Requisition
When the customer checks *"Yêu cầu xuất hóa đơn điện tử ... cho Doanh nghiệp / Dự án"*, three fields are collected and appended to the order note:
- **Tên doanh nghiệp / Đơn vị**: Full registered legal corporate name.
- **Mã số thuế (Tax ID)**: Free-text input (no client-side 10/13-digit validation at checkout; tax-code validation lives in the admin settings panel).
- **Địa chỉ đăng ký kinh doanh**: Legal corporate registered address.

The invoice email is the order's delivery email field ("Email nhận file CAD & hóa đơn VAT") in the shipping section, not a separate VAT field.

### 3.4 Engineering Confidentiality & Terms Acknowledgment
Checkout displays an acknowledgment line stating that confirming the order accepts VCUBE's fabrication and commercial-copyright terms; all uploaded 3D CAD files and proprietary specifications are covered by those terms. There is no separate NDA checkbox or mutual-NDA signature step in the checkout form.

### 3.5 Database Transaction Execution
Order persistence runs through `getOrderGateway().createOrder()` (`src/backend/services/orderGateway.ts`). Default (`VITE_ATOMIC_ORDER` unset) is `LegacyOrderGateway` → `OrderService.createOrder()` (`src/backend/services/orderService.ts`) → `dbService.saveOrder()`:
- **INSERT** (not upsert) a single row in `public.orders` with customer ID, shipping address, contact info, total amounts, VAT breakdown, payment metadata, and `orders.items` (the full line-item array as a `jsonb` **snapshot**). Using INSERT keeps guest checkout inside the `vcube_orders_guest_insert` policy.
- `public.order_items` exists (baseline migration `20260901_baseline_schema.sql`); `createOrder` does **not** write it. The normalized money rows are inserted later by `OrderService.confirmManualPayment` when an admin confirms payment (`order_items` → `payment_transactions` → `order_files` → `orders`), using the `orderMoney` snapshot. Reads prefer `order_items`; a guest using the access token cannot read `order_items` under RLS, so `OrderService.getOrderDetail` falls back to the `orders.items` snapshot and records the source/warning instead of pretending the rows are missing.
- Digital delivery is best-effort right after insert: `CheckoutView` calls `finalizeOrderDelivery` → RPC `finalize_digital_delivery`; it returns 0 rows until the order is `paid` (or server/mixed pricing), and creates `order_files` when eligible.
- The guest `secure_access_token` is minted in `CheckoutView` (`sec_<timestamp>_<random>`) and written to `orders.secure_access_token`; `dbService.saveOrder` only falls back to generating one if the field is missing. It is not a cryptographically strong token.
- `OrderService.createOrder` itself only generates the final order id (`VCB-...`) and throws if the DB write fails.
- With `VITE_ATOMIC_ORDER=true`, the gateway calls RPC `create_order_atomic` (idempotent server-side); this flag is **not** enabled by default.

### 3.6 Mock-first checkout (`VITE_MOCK_MARKETPLACE=true`)

Default off; when on, checkout runs a **digital-only demo** for exactly one digital line and no physical items. It calls `getMarketplace().orders.createDigital(...)` then `confirmPayment(...)` on the `MarketplacePort` adapter (state in tab `sessionStorage`) — no `OrderService`/`orderGateway`/`dbService`/Supabase/Storage call. Demo orders have `tax: 0`, `shippingFee: 0`, `discount: 0`, are labelled `DEMO`, and are confirmed once; a cart outside this scope is refused before any order is created. Live mode is unchanged.

---

## 4. `OrderSuccessView.tsx` & `OrderTrackingView.tsx` — Order Tracking & MES Pipeline

### 4.1 `OrderSuccessView.tsx` (`/order-success/:orderId`)
Displayed immediately following order creation:
- Displays order number, creation timestamp, and selected payment method instructions.
- **Guest Order Access Token Badge**: Prominently displays `order.secureAccessToken` with a one-click copy button, instructing guest users to retain the token for status inquiries.
- Action triggers: "THEO DÕI TIẾN ĐỘ ĐƠN HÀNG" (only rendered for orders containing physical items; routes to `/tracking/:orderId`) and "Xem / In hoá đơn" (`onOpenInvoice`). Orders with digital items show a "Mở Kho Tệp CAD" button to `/assets` (or a sign-in prompt for guest orders). There is no "continue shopping" button.

### 4.2 `OrderTrackingView.tsx` (`/tracking` & `/tracking/:orderId`)
Provides real-time visibility into the manufacturing process for both authenticated users and guest shoppers.

#### A. Security Definer RPC Guest Lookup
To prevent enumeration and unauthorized PII leakage:
- Lookup requires both the Order Number and either the associated Customer Phone Number or the `secure_access_token`.
- Traversal executes via the Supabase RPC `get_order_by_guest_token`.
- Identical error feedback is returned whether an order does not exist or the token is incorrect, completely preventing order enumeration attacks.

#### B. The 8-Step Industrial MES Production Pipeline (`OrderProgress.tsx`)
The physical production flow is tracked through 8 discrete operational milestones:

| Step | Stage ID | Stage Name (VI) | `OrderProgress` Description (`desc`) |
| :--- | :--- | :--- | :--- |
| 1 | `placed` | Đã nhận đơn | Hệ thống xác thực |
| 2 | `slicing` | Duyệt file CAD | G-Code & Slicing |
| 3 | `nesting` | Xếp bàn in | Tối ưu layout bàn |
| 4 | `heating` | Gia nhiệt máy | Cân bàn & đùn phôi |
| 5 | `printing` | Đang in 3D | Thiêu kết / Đùn sợi (shows live `layerProgress %` when reported) |
| 6 | `post_cure` | Xử lý bề mặt | Rửa cồn siêu âm & UV |
| 7 | `qc_check` | Đo kiểm QC | Theo thoả thuận |
| 8 | `shipping` | Xuất xưởng giao | VCUBE Express |

The stage list is defined in `MES_PIPELINE_STAGES` (`OrderProgress.tsx`). `currentStageIndex` is 0-based (`null` = workshop has reported no stage, so no node is highlighted). No tolerance figure is advertised for the QC stage.

---

## 5. `MyOrdersView.tsx` (`/orders`, `/my-orders`) — Customer Order Management

### 5.1 Overview & Access Guard
Accessible to any authenticated user (wrapped in `<ProtectedRoute>`, which only checks login — it is not role-scoped). Direct requests to `/my-orders` are permanently redirected to `/orders`.

### 5.2 Filter Tabs & Search
- Tabs: Tất cả đơn, Chờ thanh toán (`pending_payment`), Đang in 3D (`printing`/`processing`), Hậu kỳ & QC (`post_processing`/`packaging`), Đang vận chuyển (`shipping`), Đã hoàn thành (`completed`), Đã hủy (`cancelled`).
- Real-time search across order numbers, item names, materials, and carrier tracking codes.

### 5.3 Order Actions
- **Thanh toán ngay**: For `pending_payment` orders, opens `InvoiceModal`.
- **Theo dõi hành trình / Xem tiến độ**: Routes to `/tracking` with the order.
- **In lại đơn này (`handleReorder`)**: Loads items into `/quote` (dispatched as screen `tool_3d` with `reorderItems`).
- **Hóa đơn VAT**: Opens `InvoiceModal` with recorded tax and payment details.
- **Kiểm tra / Bảo hành (`handleOpenWarranty`)**: Launches the dimensional warranty claim modal; submitting calls `warrantyService.createWarrantyClaim` (see §5.4).

There is no direct CAD-file download action in this view (downloads live in `/assets`).

### 5.4 Tolerance & Quality Warranty Claim Modal (`warrantyModal`)
A `<Modal>` (native `<dialog>`) lets clients record a structured dispute:
- **Issue Classification** (`select`):
  * `tolerance`: "Sai lệch kích thước so với bản vẽ (Tolerance Deviation)".
  * `surface`: "Lỗi bề mặt, tách lớp (Delamination / Layer Separation)".
  * `material`: "Sai chủng loại vật liệu hoặc màu sắc yêu cầu".
  * `strength`: "Độ cứng cơ tính không đạt thông số Datasheet".
- **Measured Deviation Input**: Required free-text caliper measurement (no fixed ±0.10 mm threshold is claimed).
- **Detailed Notes**: Description of the failure and requested remedy.
- **Persisted**: submitting calls `warrantyService.createWarrantyClaim` (`src/backend/services/warrantyService.ts`), which verifies `orders.user_id = auth.uid()` and inserts into `public.warranty_claims` with `status='submitted'`. The claim id shown in the success state is the real DB id. This modal does not upload photos (`photo_paths` stays empty); no claim id is fabricated when the write fails.

---

## 6. `AssetLibraryView.tsx` (`/assets`, `/library`) — Personal CAD Vault

### 6.1 Purpose & Architectural Role
`AssetLibraryView.tsx` acts as the customer's permanent secure digital repository for all purchased 3D CAD models, digital licenses, and engineering drawings.

### 6.2 Filter & Search Capabilities
- Format filters: Tất Cả Định Dạng, STL, 3MF, STEP (no OBJ filter).
- Instant search by model name and designer attribution.

### 6.3 3D Inspection
Clicking "Xem 3D" opens a `Modal` rendering `ThreeModelViewer.tsx`. The viewer shows an **illustrative primitive block** (`modelType`/gear), explicitly labelled "Xem trước dạng khối minh hoạ — không phải hình học thật của file" — it does not load or measure the real mesh.

### 6.4 Secure Signed URL Downloads
- Live mode: `AssetLibraryView` loads the signed-in user's orders (`dbService.getOrders()`), then calls RPC `get_my_order_files(order.id)` (#14) for each order. Each `order_files` row maps to a `DigitalAsset` carrying `storagePath`, format, license, size, download limit and purchase date; rows without a real `storage_path` remain non-downloadable.
- Files live in Supabase Storage under the private bucket `cad-files`; direct public URLs are blocked by storage RLS policies.
- The UI never calls `supabase.storage` directly: `AssetService.createSignedUrl(asset.storagePath)` (`src/backend/services/assetService.ts`) wraps `createSignedUrl` with a strict 60-second TTL (`SIGNED_URL_TTL_SECONDS = 60`).
- `canDownload` is true only when `storagePath` is a non-empty string. When no delivered file has a path, cards show "Chưa hỗ trợ tải trực tiếp" and the view displays an honest notice instead of generating broken or fabricated links.
- Mock mode (`VITE_MOCK_MARKETPLACE=true`): entitlements come from `MarketplacePort` (`listEntitlements`/`signDownload`) and demo downloads use `DEMO_LICENSE_FILE_NAME`; no Storage/RPC call.

---

## 7. `InvoiceModal.tsx` — Electronic GTGT Invoice Specification

### 7.1 Compliance & Architecture
- This is an **internal VCUBE document**, not a tax-authority-issued e-invoice. The modal states that no digital-signature service is integrated, so no e-signature or verification hash is printed ("Hoá đơn điện tử do cơ quan thuế cấp mã sẽ được gửi riêng"). There is no Thông tư 78/Nghị định 123 issuance pipeline in the code.
- **Seller Identity**: Seller legal name, tax code, invoice address, and hotline are resolved dynamically from `app_settings` (`settingsService`); missing values render `—`.
- **Data Honesty Invariant (PC-04)**: The invoice prints only amounts and tax percentages recorded on the order at checkout. It never applies client-side ad-hoc calculations that deviate from the database record; if the order recorded no VAT rate, no VAT line is printed.
- **Print Optimization**: The modal is a native `<dialog>` and printing uses `window.print()`. The global `@media print` rule in `src/index.css` hides `header`, `footer`, `button`, and `.no-print` elements (it does not target modal backdrops specifically).
