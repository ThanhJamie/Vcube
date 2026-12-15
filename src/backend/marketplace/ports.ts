/**
 * MarketplacePort — hợp đồng DUY NHẤT giữa UI marketplace và backend (Task M0-02).
 *
 * M0-02 implement bằng mock store; phase D4 thay bằng adapter DB thật mà không
 * đổi interface này (UI không phải sửa). Không phụ thuộc service DB/pricing WIP.
 */
import type { DigitalAsset, Order, Product } from '@/types';
import type {
  AdminCatalogDeleteResult,
  DesignerSale,
  LedgerEntry,
  LedgerFilter,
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
  };
  reset(): void;
}
