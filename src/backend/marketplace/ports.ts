/**
 * MarketplacePort — hợp đồng DUY NHẤT giữa UI marketplace và backend (Task M0-02).
 *
 * M0-02 implement bằng mock store; phase D4 thay bằng adapter DB thật mà không
 * đổi interface này (UI không phải sửa). Không phụ thuộc service DB/pricing WIP.
 */
import type { DigitalAsset, Order, Product } from '@/types';
import type { OrderDetailResult } from '@/types/orderRecords';
import type { AdminQueueId } from '@frontend/lib/adminQueues';
import type {
  AdminCatalogDeleteResult,
  AdminDesignerProfile,
  DesignerSale,
  LedgerEntry,
  LedgerFilter,
  MockCustomerProfile,
  MockKycReviewResult,
  PrintJob,
  PrintQuote,
  PrintQuoteInput,
  PrintRfq,
  PrintRfqInput,
  QcInput,
  QcRecord,
  ShipInput,
  Shipment,
} from '@/types/marketplaceMock';

export interface CreateDigitalInput {
  productId: string;
  quantity: number;
  idempotencyKey: string;
}

/**
 * Một hàng đợi của dashboard admin. `count` đếm bằng ĐÚNG predicate của
 * `@frontend/lib/adminQueues` (một nguồn luật), không định nghĩa lại.
 */
export interface AdminOrderQueue {
  id: AdminQueueId;
  label: string;
  count: number;
  orderIds: string[];
}

/** Trạm in admin được phép gán trong mock (actor demo role `workshop`). */
export interface AdminOrderWorkshopOption {
  id: string;
  name: string;
}

/** Job in của đơn + QC gần nhất + vận chuyển — CHỈ ĐỌC cho admin. */
export interface AdminOrderJobView {
  job: PrintJob;
  latestQc: QcRecord | null;
  shipment: Shipment | null;
}

export interface MarketplacePort {
  catalog: {
    listPublished(): Promise<Product[]>;
    get(id: string): Promise<Product | null>;
  };
  orders: {
    createDigital(input: CreateDigitalInput): Promise<Order>;
    confirmPayment(orderId: string): Promise<Order>;
    refund(orderId: string, reason: string): Promise<Order>;
    listBuyerOrders(): Promise<Order[]>;
  };
  digital: {
    listEntitlements(): Promise<DigitalAsset[]>;
    signDownload(assetId: string): Promise<{ url: string; expiresAt: string }>;
  };
  designer: {
    listOwnProducts(designerId: string): Promise<Product[]>;
    sales(designerId: string): Promise<DesignerSale[]>;
  };
  print: {
    createRfq(input: PrintRfqInput): Promise<PrintRfq>;
    quote(rfqId: string, input: PrintQuoteInput): Promise<PrintQuote>;
    acceptQuote(rfqId: string, quoteId: string): Promise<void>;
    listJobs(workshopId: string): Promise<PrintJob[]>;
    saveQc(jobId: string, input: QcInput): Promise<QcRecord>;
    ship(jobId: string, input: ShipInput): Promise<Shipment>;
  };
  finance: {
    ledger(filter?: LedgerFilter): Promise<LedgerEntry[]>;
  };
  /**
   * Admin catalog (M4-02a) — additive, không đổi các namespace M0/M1. Chỉ role `admin`
   * (mock) được gọi; live adapter phase D map sang `products` + `digital_assets`.
   */
  admin: {
    catalog: {
      listAll(): Promise<Product[]>;
      /** Upsert: admin tạo mới khi id chưa có, sửa khi đã có. */
      update(product: Product): Promise<Product>;
      /** Chuyển draft/under review → published; `patch` lưu kèm phần vừa sửa. */
      publish(productId: string, patch?: Product): Promise<Product>;
      delete(productId: string): Promise<AdminCatalogDeleteResult>;
      /** Mock thay `countDigitalAssets`: 1 khi có metadata tệp `cadFileUrl`, ngược lại 0. */
      countAssets(productId: string): Promise<number>;
    };
    /**
     * Admin people (M4-02b) — additive. Chỉ role `admin` (mock) được gọi; vai trò khác
     * ném `MockAdminPeopleError('forbidden')`. Live adapter phase D map sang
     * `designer_profiles` / `customer_profiles` / `user_profiles` + RPC.
     */
    people: {
      /** 2 actor demo A/B + hồ sơ đã thăng cấp; `totalSales` tính từ mock ledger. */
      listDesigners(): Promise<AdminDesignerProfile[]>;
      /** 5–25 (số nguyên); ngoài khoảng ⇒ ném lỗi, state không đổi. */
      updateRoyalty(designerId: string, royaltyPercent: number): Promise<AdminDesignerProfile>;
      /** Khách hàng + KYC/NDA; `totalOrders`/`totalSpent` suy từ đơn trong state. */
      listCustomers(): Promise<MockCustomerProfile[]>;
      reviewKyc(
        uid: string,
        status: 'verified' | 'rejected',
        notes?: string
      ): Promise<MockKycReviewResult>;
      /** Ghi NDA theo `customer_profiles.id` giả lập; `signed=false` xoá mốc ký. */
      setNda(customerProfileId: string, signed: boolean): Promise<MockCustomerProfile>;
      /** Tạo hồ sơ designer mới (idempotent theo uid); KHÔNG đổi role khách demo. */
      promoteToDesigner(uid: string): Promise<{ ok: boolean; error?: string }>;
    };
    /**
     * Admin orders (M4-01) — additive. Chỉ role `admin` (mock); buyer/guest/workshop orders
     * đều nằm trong mock state. Không tiền thật: confirm/refund chỉ ghi mock ledger + quyền tải.
     */
    orders: {
      /** Mọi đơn demo (kể cả guest + đơn gắn job xưởng), mới nhất trước. */
      listAll(): Promise<Order[]>;
      /** 4 hàng đợi dashboard (chờ tiền / thiếu tệp in / chưa gán xưởng / quá hạn nếu có due). */
      queues(): Promise<AdminOrderQueue[]>;
      /** Đơn chưa trả → đã trả + mock ledger `charge`; idempotent khi đã trả. */
      confirmPayment(orderId: string): Promise<Order>;
      /** Hoàn toàn bộ: thu hồi quyền tải + mock ledger `refund`; idempotent khi đã hoàn. */
      refund(orderId: string, reason: string): Promise<Order>;
      /** Gán/đổi trạm in cho đơn CẦN IN; chặn đơn tệp số/terminal. */
      assignWorkshop(orderId: string, workshopId: string): Promise<Order>;
      /** Tiến/lùi ĐÚNG 1 nấc; đọc mock ledger (đã trả) + QC (nấc sau QC phải đạt). */
      advanceStage(orderId: string, stageIndex: number): Promise<Order>;
      /** Chi tiết đơn cho `AdminOrderDetailPanel` ở mock — dựng từ state, không DB. */
      detail(orderId: string): Promise<OrderDetailResult>;
      /** Job in + QC gần nhất + shipment; `null` khi đơn không gắn job. CHỈ ĐỌC. */
      latestJob(orderId: string): Promise<AdminOrderJobView | null>;
      /** Trạm in demo có thể gán (actor role `workshop`). */
      workshops(): Promise<AdminOrderWorkshopOption[]>;
    };
  };
  reset(): void;
}
