/**
 * Type demo-only cho mock marketplace (Task M0-02).
 *
 * TẤT CẢ dữ liệu ở đây là hư cấu có nhãn `[DEMO]` — không PII, không CAD thật, không tiền thật.
 * Không import file này từ luồng live; adapter mock (`src/backend/marketplace/**`) là nơi duy nhất dùng.
 */
import type { AppUserProfile, Order, Product } from './index';

/**
 * Vai trò demo. Trùng cấu trúc với `DemoRole` của `src/backend/marketplace/mode.ts` (M0-01);
 * mode.ts giữ danh sách runtime, file này giữ hợp đồng type cho port/store.
 */
export type DemoRole = 'buyer' | 'designer' | 'workshop' | 'admin';

export type PrintRfqStatus = 'submitted' | 'quoted' | 'accepted' | 'declined' | 'expired';

export interface PrintRfq {
  id: string;
  buyerId: string;
  fileName: string;
  fileSize: number;
  checksum: string;
  note?: string;
  status: PrintRfqStatus;
  createdAt: string;
}

export interface PrintRfqInput {
  buyerId: string;
  fileName: string;
  fileSize: number;
  checksum: string;
  note?: string;
  idempotencyKey: string;
}

export interface PrintQuote {
  id: string;
  rfqId: string;
  workshopId: string;
  version: number;
  unitPrice: number;
  totalPrice: number;
  etaDays: number;
  expiresAt: string;
  status: 'active' | 'superseded' | 'accepted' | 'declined';
}

export interface PrintQuoteInput {
  workshopId: string;
  unitPrice: number;
  etaDays: number;
  expiresAt: string;
  idempotencyKey: string;
}

export type PrintJobStatus = 'queued' | 'accepted' | 'printing' | 'qc' | 'shipped' | 'cancelled';

export interface PrintJob {
  id: string;
  rfqId: string;
  orderId?: string;
  workshopId: string;
  status: PrintJobStatus;
  stageIndex: number;
  acceptedQuoteId?: string;
  fileVerified: boolean;
}

export interface QcInput {
  result: 'pass' | 'fail';
  notes: string;
  proofLabel: string;
  actor: string;
  idempotencyKey: string;
}

export interface QcRecord {
  id: string;
  jobId: string;
  result: 'pass' | 'fail';
  notes: string;
  proofLabel: string;
  actor: string;
  createdAt: string;
}

export interface ShipInput {
  carrier: string;
  trackingCode: string;
  idempotencyKey: string;
}

export interface Shipment {
  id: string;
  jobId: string;
  carrier: string;
  trackingCode: string;
  shippedAt: string;
}

export interface LedgerEntry {
  id: string;
  orderId: string;
  party: 'buyer' | 'designer' | 'workshop' | 'platform';
  kind: 'charge' | 'refund' | 'payout' | 'fee';
  amount: number;
  status: 'pending' | 'posted';
  idempotencyKey: string;
  createdAt: string;
}

export interface DesignerSale {
  orderId: string;
  productId: string;
  quantity: number;
  lineTotal: number;
  royaltyPercent: number;
  royaltyAmount: number;
  status: 'pending' | 'available' | 'paid';
}

export interface LedgerFilter {
  orderId?: string;
  party?: LedgerEntry['party'];
  kind?: LedgerEntry['kind'];
}

/** Giấy phép demo — khớp union `DigitalAsset['license']` để adapter map không cần cast. */
export type MockLicense = 'Personal' | 'Commercial' | 'Exclusive';

/**
 * Quyền tải nội bộ của mock. `DigitalAsset` hiện không có orderId/buyerId/revokedAt,
 * nên mock giữ bản ghi này rồi adapter (M1-03) mới map sang `DigitalAsset`.
 */
export interface MockEntitlement {
  id: string;
  orderId: string;
  buyerId: string;
  productId: string;
  assetId: string;
  license: MockLicense;
  version: string;
  maxDownloads: number;
  downloadsCount: number;
  revokedAt: string | null;
  createdAt: string;
}

export interface MockActor {
  id: string;
  role: DemoRole;
  displayName: string;
}

export type MockIdempotencyKind = 'digital-order' | 'rfq' | 'quote' | 'qc' | 'shipment' | 'ledger';

export interface MockIdempotencyRecord {
  kind: MockIdempotencyKind;
  recordId: string;
  /** JSON payload đã tạo bản ghi — cùng key khác payload ⇒ xung đột. */
  fingerprint: string;
}

/* --------------------------------------------------------------------------
 * Admin people (M4-02b) — nhà thiết kế / khách hàng / KYC / NDA.
 * Bản ghi suy ra từ actor + ledger + slice `people` (tuỳ chọn). Không PII:
 * email chỉ `@demo.invalid`, không số điện thoại, không số tài khoản.
 * ------------------------------------------------------------------------ */

/** Hồ sơ nhà thiết kế admin thấy — khớp các cột UI `DesignerRow` cần. */
export interface AdminDesignerProfile {
  id: string;
  userId: string | null;
  displayName: string;
  royaltyPercent: number | null;
  verifiedStatus: 'Verified' | 'Pending';
  /** `null` = chưa có dữ liệu đánh giá ⇒ UI hiện '—', không rơi về 0. */
  rating: number | null;
  /** Tổng bán ghi nhận từ mock ledger (đơn đã trả, chưa hoàn). */
  totalSales: number;
  createdAt: string | null;
}

/** Hồ sơ được tạo khi admin thăng cấp một khách hàng lên nhà thiết kế (demo). */
export interface MockPromotedDesigner {
  id: string;
  userId: string;
  displayName: string;
  royaltyPercent: number;
  verifiedStatus: 'Verified' | 'Pending';
  createdAt: string;
}

/**
 * Khách hàng mock + KYC/NDA. Mở rộng `AppUserProfile` để panel KYC dùng lại đúng
 * mapper `toKycRow` của live branch; `totalOrders`/`totalSpent` được tính lại mỗi
 * lần đọc từ đơn trong state (không lưu số cũ).
 */
export interface MockCustomerProfile extends AppUserProfile {
  /** Khoá giả lập của `customer_profiles.id` (NDA ghi theo khoá này). */
  profileId: string;
  /** MST hư cấu — `user_profiles` không có cột này (live lấy từ `customer_profiles`). */
  taxId?: string;
  ndaSigned: boolean;
  ndaSignedAt: string | null;
}

export interface MockPeopleState {
  customers: MockCustomerProfile[];
  promotedDesigners: MockPromotedDesigner[];
}

/** Kết quả ghi KYC — cùng shape `WriteResult` mà panel đang kiểm tra. */
export interface MockKycReviewResult {
  success: boolean;
  error?: string;
}

export interface AdminCatalogDeleteResult {
  deleted: boolean;
  product: Product | null;
}

/**
 * Toàn bộ state mock, JSON-safe (không Date/Map/Set) và nằm trong sessionStorage của tab.
 * `orderBuyer` giữ chủ đơn vì `Order` không có `buyerId`.
 *
 * `pendingProducts` = hồ sơ CHỜ DUYỆT (draft/under review) chưa vào danh mục công khai;
 * `catalog.listPublished` chỉ đọc `products` nên bản chờ duyệt không rò ra storefront.
 */
export interface MarketplaceMockState {
  schemaVersion: number;
  /**
   * M4-02b: slice admin people (KYC/NDA/promoted). TUỲ CHỌN để state cũ (M0–M4-02a)
   * vẫn hợp lệ; `adminPeople` khởi tạo lazily lần đầu dùng. Vì vậy KHÔNG bump
   * `schemaVersion` — field optional, đọc/ghi cùng key `vcube_mock_marketplace_v1`.
   * (store.ts/fixtures.ts thuộc ownership M4-02a nên hằng version không sửa ở đây.)
   */
  people?: MockPeopleState;
  products: Product[];
  pendingProducts: Product[];
  actors: MockActor[];
  royaltyPercentByDesigner: Record<string, number>;
  orderBuyer: Record<string, string>;
  orders: Order[];
  entitlements: MockEntitlement[];
  rfqs: PrintRfq[];
  quotes: PrintQuote[];
  jobs: PrintJob[];
  qcRecords: QcRecord[];
  shipments: Shipment[];
  ledger: LedgerEntry[];
  idempotency: Record<string, MockIdempotencyRecord>;
}
