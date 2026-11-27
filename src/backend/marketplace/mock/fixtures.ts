/**
 * Fixture seed cho mock marketplace (Task M0-02).
 *
 * 100% thuần: không React, không đọc env, không sessionStorage/clock. Mọi bản ghi là
 * hư cấu có nhãn `[DEMO]`; không PII thật, không CAD thật, không tiền thật, không số tài khoản.
 * `createMockSeed()` luôn trả object mới, deterministic (không Date.now/random).
 */
import type { Order, Product } from '@/types';
import type {
  DemoRole,
  LedgerEntry,
  MarketplaceMockState,
  MockActor,
  MockEntitlement,
  PrintJob,
  PrintQuote,
  PrintRfq,
  QcRecord,
} from '@/types/marketplaceMock';

/** Nhãn version hư cấu cho mọi entitlement demo. */
export const DEMO_ASSET_VERSION = 'v1.0-demo';
/** Số lượt tải tối đa của một entitlement demo. */
export const DEMO_MAX_DOWNLOADS = 3;
/** Thời điểm seed cố định — mọi test so sánh được, không phụ thuộc đồng hồ máy. */
export const DEMO_SEED_TIME = '2026-11-10T02:00:00.000Z';

export const MOCK_ACTORS: readonly MockActor[] = [
  { id: 'demo-buyer', role: 'buyer', displayName: '[DEMO] Khách hàng' },
  { id: 'demo-designer-a', role: 'designer', displayName: '[DEMO] Studio A' },
  { id: 'demo-designer-b', role: 'designer', displayName: '[DEMO] Studio B' },
  { id: 'demo-workshop-a', role: 'workshop', displayName: '[DEMO] Xưởng in A' },
  { id: 'demo-workshop-b', role: 'workshop', displayName: '[DEMO] Xưởng in B' },
  { id: 'demo-admin', role: 'admin', displayName: '[DEMO] Quản trị' },
];

/** Tỉ lệ royalty demo (chỉ để hiển thị luồng designer; phase D mới có luật thật). */
export const MOCK_ROYALTY_PERCENT: Readonly<Record<string, number>> = {
  'demo-designer-a': 15,
  'demo-designer-b': 12,
};

/** Chủ đơn khách (guest) demo — không phải actor đăng nhập, dùng cho luồng tracking guest. */
export const DEMO_GUEST_ID = 'demo-guest';

export function actorForRole(role: DemoRole): MockActor {
  return MOCK_ACTORS.find((actor) => actor.role === role) ?? MOCK_ACTORS[0];
}

const PRODUCTS: Product[] = [
  {
    id: 'demo-product-01',
    name: '[DEMO] Giá đỡ cảm biến',
    category: 'mechanical',
    designer: '[DEMO] Studio A',
    designerId: 'demo-designer-a',
    pricePhysical: 0,
    priceDigital: 189000,
    images: [],
    description: '[DEMO] Mô hình số dùng cho luồng tải tệp demo — không phải CAD thật.',
    features: [],
    specs: {
      dimensions: '[DEMO] 80 × 60 × 20 mm',
      weight: '—',
      resolution: '0,2 mm',
      infillDefault: '20%',
      technology: 'FDM',
    },
    supportedMaterials: ['PLA'],
    colors: [],
    tags: [],
    rating: 0,
    reviewsCount: 0,
    printsCount: 0,
    printTime: '—',
    licenseType: 'Standard',
    status: 'published',
    cadFormat: 'STL',
    cadFileUrl: 'demo://fixtures/demo-product-01.stl',
    fileSizeBytes: 262144,
    sellerType: 'designer',
  },
  {
    id: 'demo-product-02',
    name: '[DEMO] Vỏ hộp IoT',
    category: 'iot',
    designer: '[DEMO] Studio B',
    designerId: 'demo-designer-b',
    pricePhysical: 0,
    priceDigital: 249000,
    images: [],
    description: '[DEMO] Vỏ hộp số dùng cho luồng giấy phép thương mại demo.',
    features: [],
    specs: {
      dimensions: '[DEMO] 100 × 70 × 35 mm',
      weight: '—',
      resolution: '0,2 mm',
      infillDefault: '20%',
      technology: 'FDM',
    },
    supportedMaterials: ['PETG'],
    colors: [],
    tags: [],
    rating: 0,
    reviewsCount: 0,
    printsCount: 0,
    printTime: '—',
    licenseType: 'Commercial',
    status: 'published',
    cadFormat: 'STEP',
    cadFileUrl: 'demo://fixtures/demo-product-02.step',
    fileSizeBytes: 524288,
    sellerType: 'designer',
  },
  {
    id: 'demo-product-03',
    name: '[DEMO] Khớp nối tham số',
    category: 'architecture',
    designer: '[DEMO] Studio A',
    designerId: 'demo-designer-a',
    pricePhysical: 0,
    priceDigital: 129000,
    images: [],
    description: '[DEMO] Khớp nối số dùng cho demo quyền tải độc quyền.',
    features: [],
    specs: {
      dimensions: '[DEMO] 40 × 40 × 40 mm',
      weight: '—',
      resolution: '0,1 mm',
      infillDefault: '25%',
      technology: 'SLA',
    },
    supportedMaterials: ['Resin'],
    colors: [],
    tags: [],
    rating: 0,
    reviewsCount: 0,
    printsCount: 0,
    printTime: '—',
    licenseType: 'Exclusive',
    status: 'published',
    cadFormat: '3MF',
    cadFileUrl: 'demo://fixtures/demo-product-03.3mf',
    fileSizeBytes: 393216,
    sellerType: 'designer',
  },
  {
    id: 'demo-product-04',
    name: '[DEMO] Đồ gá lắp ráp',
    category: 'tools',
    designer: '[DEMO] Xưởng in A',
    pricePhysical: 320000,
    priceDigital: 0,
    images: [],
    description: '[DEMO] Chi tiết in dùng cho luồng xưởng/QC/vận chuyển demo.',
    features: [],
    specs: {
      dimensions: '[DEMO] 120 × 90 × 30 mm',
      weight: '[DEMO] 85 g',
      resolution: '0,2 mm',
      infillDefault: '20%',
      technology: 'FDM',
    },
    supportedMaterials: ['PLA', 'PETG'],
    colors: [{ name: '[DEMO] Xám', hex: '#9ca3af', available: true }],
    tags: [],
    rating: 0,
    reviewsCount: 0,
    printsCount: 0,
    printTime: '—',
    status: 'published',
    productionReadiness: 'ready_to_print',
    sellerType: 'platform',
  },
  {
    id: 'demo-product-05',
    name: '[DEMO] Hộp bảo vệ mạch',
    category: 'iot',
    designer: '[DEMO] Xưởng in A',
    pricePhysical: 415000,
    priceDigital: 0,
    images: [],
    description: '[DEMO] Chi tiết in dùng cho demo đơn chờ thanh toán.',
    features: [],
    specs: {
      dimensions: '[DEMO] 110 × 80 × 40 mm',
      weight: '[DEMO] 96 g',
      resolution: '0,2 mm',
      infillDefault: '20%',
      technology: 'FDM',
    },
    supportedMaterials: ['PETG'],
    colors: [{ name: '[DEMO] Trắng', hex: '#f3f4f6', available: true }],
    tags: [],
    rating: 0,
    reviewsCount: 0,
    printsCount: 0,
    printTime: '—',
    status: 'published',
    productionReadiness: 'ready_to_print',
    sellerType: 'platform',
  },
  {
    id: 'demo-product-06',
    name: '[DEMO] Mô hình trưng bày',
    category: 'tabletop',
    designer: '[DEMO] Xưởng in B',
    pricePhysical: 275000,
    priceDigital: 0,
    images: [],
    description: '[DEMO] Chi tiết in dùng cho danh mục demo của xưởng B.',
    features: [],
    specs: {
      dimensions: '[DEMO] 70 × 70 × 90 mm',
      weight: '[DEMO] 62 g',
      resolution: '0,1 mm',
      infillDefault: '15%',
      technology: 'SLA',
    },
    supportedMaterials: ['Resin'],
    colors: [],
    tags: [],
    rating: 0,
    reviewsCount: 0,
    printsCount: 0,
    printTime: '—',
    status: 'published',
    productionReadiness: 'ready_to_print',
    sellerType: 'platform',
  },
];

/**
 * Hồ sơ CHỜ DUYỆT (M4-02a) — chưa vào `products` nên storefront không thấy; admin thấy qua
 * `admin.catalog.listAll`. Có `cadFileUrl` demo để luồng publish kênh tệp số đi qua cổng
 * metadata; ảnh là pixel xám 1×1 (placeholder trung thực, không phải ảnh sản phẩm thật).
 */
const DEMO_REVIEW_IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const PENDING_PRODUCTS: Product[] = [
  {
    id: 'demo-product-review-01',
    name: '[DEMO] Kẹp giữ cáp (chờ duyệt)',
    category: 'tools',
    designer: '[DEMO] Studio A',
    designerId: 'demo-designer-a',
    sku: 'DEMO-REV-0001',
    pricePhysical: 0,
    priceDigital: 159000,
    images: [DEMO_REVIEW_IMAGE],
    description: '[DEMO] Hồ sơ chờ admin duyệt — chỉ metadata, không phải CAD thật.',
    features: [],
    specs: {
      dimensions: '[DEMO] 60 × 40 × 15 mm',
      weight: '—',
      resolution: '0,2 mm',
      infillDefault: '20%',
      technology: 'FDM',
    },
    supportedMaterials: ['PETG'],
    colors: [],
    tags: [],
    rating: 0,
    reviewsCount: 0,
    printsCount: 0,
    printTime: '—',
    licenseType: 'Standard',
    status: 'Under Review',
    productionReadiness: 'cad_review_needed',
    cadFormat: 'STL',
    cadFileUrl: 'demo://fixtures/demo-product-review-01.stl',
    fileSizeBytes: 184320,
    sellerType: 'designer',
  },
];

function emptyAddress(): Order['shippingAddress'] {
  return { fullName: '', phone: '', address: '', city: '', district: '' };
}

function printAddress(): Order['shippingAddress'] {
  return {
    fullName: '[DEMO] Người nhận',
    phone: '—',
    email: 'buyer@demo.invalid',
    address: '[DEMO] Địa chỉ mẫu',
    city: '[DEMO] Thành phố mẫu',
    district: '[DEMO] Quận mẫu',
    note: '[DEMO] Ghi chú mẫu',
  };
}

function demoOrder(input: {
  id: string;
  orderNumber: string;
  date: string;
  status: Order['status'];
  statusStageIndex: number;
  items: Order['items'];
  payment: Order['payment'];
  assignedWorkshopId?: string | null;
  shippingAddress?: Order['shippingAddress'];
  customerType?: Order['customerType'];
  secureAccessToken?: string;
}): Order {
  return {
    id: input.id,
    orderNumber: input.orderNumber,
    date: input.date,
    estimatedDelivery: '',
    status: input.status,
    statusStageIndex: input.statusStageIndex,
    layerProgress: null,
    timeRemaining: null,
    customerType: input.customerType ?? 'registered',
    ...(input.secureAccessToken ? { secureAccessToken: input.secureAccessToken } : {}),
    assignedWorkshopId: input.assignedWorkshopId ?? null,
    items: input.items,
    shippingAddress: input.shippingAddress ?? emptyAddress(),
    carrier: { name: '', trackingCode: '' },
    payment: input.payment,
  };
}

export function createMockSeed(): MarketplaceMockState {
  const orders: Order[] = [
    demoOrder({
      id: 'demo-order-01',
      orderNumber: 'DEMO-ORD-0001',
      date: '2026-11-10T02:00:00.000Z',
      status: 'processing',
      statusStageIndex: 1,
      items: [
        {
          id: 'demo-line-01',
          name: '[DEMO] Giá đỡ cảm biến',
          designer: '[DEMO] Studio A',
          designerId: 'demo-designer-a',
          type: 'digital',
          image: '',
          price: 189000,
          quantity: 1,
          productId: 'demo-product-01',
          license: 'Standard',
          version: DEMO_ASSET_VERSION,
        },
      ],
      payment: {
        method: 'demo',
        paidDate: '2026-11-10T02:00:00.000Z',
        subtotalPhysical: 0,
        subtotalDigital: 189000,
        shippingFee: 0,
        discount: 0,
        tax: 0,
        total: 189000,
        isPaid: true,
        status: 'paid',
      },
    }),
    demoOrder({
      id: 'demo-order-02',
      orderNumber: 'DEMO-ORD-0002',
      date: '2026-11-11T02:00:00.000Z',
      status: 'cancelled',
      statusStageIndex: 1,
      items: [
        {
          id: 'demo-line-02',
          name: '[DEMO] Vỏ hộp IoT',
          designer: '[DEMO] Studio B',
          designerId: 'demo-designer-b',
          type: 'digital',
          image: '',
          price: 249000,
          quantity: 1,
          productId: 'demo-product-02',
          license: 'Commercial',
          version: DEMO_ASSET_VERSION,
        },
      ],
      payment: {
        method: 'demo',
        paidDate: '2026-11-11T02:00:00.000Z',
        subtotalPhysical: 0,
        subtotalDigital: 249000,
        shippingFee: 0,
        discount: 0,
        tax: 0,
        total: 249000,
        isPaid: false,
        status: 'refunded',
      },
    }),
    demoOrder({
      id: 'demo-order-03',
      orderNumber: 'DEMO-ORD-0003',
      date: '2026-11-12T02:00:00.000Z',
      status: 'printing',
      statusStageIndex: 2,
      assignedWorkshopId: 'demo-workshop-a',
      shippingAddress: printAddress(),
      items: [
        {
          id: 'demo-line-03',
          name: '[DEMO] Đồ gá lắp ráp',
          designer: '[DEMO] Xưởng in A',
          type: 'physical',
          image: '',
          price: 320000,
          quantity: 1,
          productId: 'demo-product-04',
          dimensions: '[DEMO] 120 × 90 × 30 mm',
          material: 'PLA',
          color: '[DEMO] Xám',
          resolution: '0,2 mm',
          infill: '20%',
          weightGrams: 85,
        },
      ],
      payment: {
        method: 'demo',
        paidDate: '2026-11-12T02:00:00.000Z',
        subtotalPhysical: 320000,
        subtotalDigital: 0,
        shippingFee: 0,
        discount: 0,
        tax: 0,
        total: 320000,
        isPaid: true,
        status: 'paid',
      },
    }),
    demoOrder({
      id: 'demo-order-04',
      orderNumber: 'DEMO-ORD-0004',
      date: '2026-11-14T02:00:00.000Z',
      status: 'pending_payment',
      statusStageIndex: 0,
      customerType: 'guest',
      secureAccessToken: 'DEMO-GUEST-TOKEN-01',
      shippingAddress: printAddress(),
      items: [
        {
          id: 'demo-line-04',
          name: '[DEMO] Hộp bảo vệ mạch',
          designer: '[DEMO] Xưởng in A',
          type: 'physical',
          image: '',
          price: 415000,
          quantity: 1,
          productId: 'demo-product-05',
          dimensions: '[DEMO] 110 × 80 × 40 mm',
          material: 'PETG',
          color: '[DEMO] Trắng',
          resolution: '0,2 mm',
          infill: '20%',
          weightGrams: 96,
        },
      ],
      payment: {
        method: '',
        paidDate: '',
        subtotalPhysical: 415000,
        subtotalDigital: 0,
        shippingFee: 0,
        discount: 0,
        tax: 0,
        total: 415000,
        status: 'unpaid',
      },
    }),
  ];

  const entitlements: MockEntitlement[] = [
    {
      id: 'demo-ent-01',
      orderId: 'demo-order-01',
      buyerId: 'demo-buyer',
      productId: 'demo-product-01',
      assetId: 'demo-asset-product-01',
      license: 'Personal',
      version: DEMO_ASSET_VERSION,
      maxDownloads: DEMO_MAX_DOWNLOADS,
      downloadsCount: 0,
      revokedAt: null,
      createdAt: '2026-11-10T02:00:00.000Z',
    },
    {
      id: 'demo-ent-02',
      orderId: 'demo-order-02',
      buyerId: 'demo-buyer',
      productId: 'demo-product-02',
      assetId: 'demo-asset-product-02',
      license: 'Commercial',
      version: DEMO_ASSET_VERSION,
      maxDownloads: DEMO_MAX_DOWNLOADS,
      downloadsCount: 0,
      revokedAt: '2026-11-12T02:00:00.000Z',
      createdAt: '2026-11-11T02:00:00.000Z',
    },
  ];

  const rfqs: PrintRfq[] = [
    {
      id: 'demo-rfq-01',
      buyerId: 'demo-buyer',
      fileName: '[DEMO] khung-robot.stl',
      fileSize: 1258291,
      checksum: 'demo-checksum-1a2b3c4d',
      note: '[DEMO] Yêu cầu báo giá mẫu',
      status: 'quoted',
      createdAt: '2026-11-12T03:00:00.000Z',
    },
    {
      id: 'demo-rfq-02',
      buyerId: 'demo-buyer',
      fileName: '[DEMO] vo-hop-cam-bien.stl',
      fileSize: 524288,
      checksum: 'demo-checksum-5e6f7a8b',
      note: '[DEMO] Đã chấp nhận báo giá mẫu',
      status: 'accepted',
      createdAt: '2026-11-11T03:00:00.000Z',
    },
  ];

  const quotes: PrintQuote[] = [
    {
      id: 'demo-quote-01',
      rfqId: 'demo-rfq-01',
      workshopId: 'demo-workshop-a',
      version: 1,
      unitPrice: 320000,
      totalPrice: 320000,
      etaDays: 3,
      expiresAt: '2026-12-31T00:00:00.000Z',
      status: 'active',
    },
    {
      id: 'demo-quote-02',
      rfqId: 'demo-rfq-02',
      workshopId: 'demo-workshop-a',
      version: 1,
      unitPrice: 275000,
      totalPrice: 275000,
      etaDays: 4,
      expiresAt: '2026-12-31T00:00:00.000Z',
      status: 'accepted',
    },
  ];

  const jobs: PrintJob[] = [
    {
      id: 'demo-job-01',
      rfqId: 'demo-rfq-01',
      workshopId: 'demo-workshop-a',
      status: 'queued',
      stageIndex: 0,
      fileVerified: false,
    },
    {
      id: 'demo-job-02',
      rfqId: 'demo-rfq-02',
      orderId: 'demo-order-03',
      workshopId: 'demo-workshop-a',
      status: 'qc',
      stageIndex: 3,
      acceptedQuoteId: 'demo-quote-02',
      fileVerified: true,
    },
  ];

  const qcRecords: QcRecord[] = [
    {
      id: 'demo-qc-01',
      jobId: 'demo-job-02',
      result: 'pass',
      notes: '[DEMO] Kiểm tra mẫu đạt (không phải QC thật)',
      proofLabel: '[DEMO] ảnh mẫu',
      actor: 'demo-workshop-a',
      createdAt: '2026-11-13T02:00:00.000Z',
    },
  ];

  const ledger: LedgerEntry[] = [
    {
      id: 'demo-ledger-01',
      orderId: 'demo-order-01',
      party: 'buyer',
      kind: 'charge',
      amount: 189000,
      status: 'posted',
      idempotencyKey: 'demo-idem-charge-order-01',
      createdAt: '2026-11-10T02:00:00.000Z',
    },
    {
      id: 'demo-ledger-02',
      orderId: 'demo-order-02',
      party: 'buyer',
      kind: 'charge',
      amount: 249000,
      status: 'posted',
      idempotencyKey: 'demo-idem-charge-order-02',
      createdAt: '2026-11-11T02:00:00.000Z',
    },
    {
      id: 'demo-ledger-03',
      orderId: 'demo-order-02',
      party: 'buyer',
      kind: 'refund',
      amount: 249000,
      status: 'posted',
      idempotencyKey: 'demo-idem-refund-order-02',
      createdAt: '2026-11-12T02:00:00.000Z',
    },
    {
      id: 'demo-ledger-04',
      orderId: 'demo-order-03',
      party: 'buyer',
      kind: 'charge',
      amount: 320000,
      status: 'posted',
      idempotencyKey: 'demo-idem-charge-order-03',
      createdAt: '2026-11-12T02:00:00.000Z',
    },
  ];

  return {
    schemaVersion: 2,
    products: PRODUCTS.map((product) => ({ ...product })),
    pendingProducts: PENDING_PRODUCTS.map((product) => ({ ...product })),
    actors: MOCK_ACTORS.map((actor) => ({ ...actor })),
    royaltyPercentByDesigner: { ...MOCK_ROYALTY_PERCENT },
    orderBuyer: {
      'demo-order-01': 'demo-buyer',
      'demo-order-02': 'demo-buyer',
      'demo-order-03': 'demo-buyer',
      'demo-order-04': DEMO_GUEST_ID,
    },
    orders,
    entitlements,
    rfqs,
    quotes,
    jobs,
    qcRecords,
    shipments: [],
    ledger,
    idempotency: {},
  };
}
