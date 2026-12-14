/**
 * Fixture settings/pricing/material catalog cho mock mode (Task M1-05).
 *
 * 100% thuần: không React, không Supabase/REST, không env, không storage, không service.
 * Mọi nội dung người đọc được đều mang nhãn `[DEMO]`; số tiền chỉ là số demo, KHÔNG phải
 * cấu hình/giá thật. Live mode không import file này (hook chỉ đọc khi `VITE_MOCK_MARKETPLACE=true`).
 *
 * Vì sao `MockAppSettings` / `MockPricingGlobalSettings` khai lại thay vì `import type`:
 * type gốc nằm ở `backend/supabase/mappers` và `backend/services/settingsService`; verifier của
 * task chặn mọi import `@backend/supabase` trong `src/backend/marketplace/**`. Hook live vẫn
 * gán fixture vào type canonical nên TypeScript báo lỗi ngay nếu shape lệch.
 */
import type {
  AccessoryItem,
  InkiriCostFormulaConfig,
  MaterialProfile,
  PrinterProfile,
  SiteContentConfig,
} from '@/types';
import { DEFAULT_INKIRI_FORMULA_CONFIG, INKIRI_REFERENCE_VALUES } from '@/data/mockData';
import { DEMO_SEED_TIME } from './fixtures';

/** Shape của `AppSettings` (`backend/supabase/mappers.ts`) — xem ghi chú đầu file. */
export interface MockAppSettings {
  id: string;
  legalName: string | null;
  taxCode: string | null;
  invoiceAddress: string | null;
  hotline: string | null;
  contactEmail: string | null;
  bankAccount: string | null;
  bankName: string | null;
  warrantyTerms: string | null;
  depositPolicy: string | null;
  settings: Record<string, unknown>;
  updatedBy: string | null;
  updatedAt: string | null;
}

/** Shape của `PricingGlobalSettings` (`backend/services/settingsService.ts`). */
export interface MockPricingGlobalSettings {
  id: string;
  electricityRateVnd: number | null;
  laborHourlyRateVnd: number | null;
  currency: string;
  marketplaceFeePercent: number | null;
  vatPercent: number | null;
  settings: Record<string, unknown>;
  updatedAt: string | null;
}

/** `site_content` mẫu — mọi nội dung người đọc có nhãn `[DEMO]`. */
export const DEMO_SITE_CONTENT: SiteContentConfig = {
  announcementText: '[DEMO] Miễn phí vận chuyển cho đơn in từ 500.000đ (nội dung demo)',
  announcementActive: true,
  announcementBadge: '[DEMO] ƯU ĐÃI DEMO',
  announcementActionText: '[DEMO] Xem ưu đãi demo',
  announcementActionTag: '[DEMO] DEMO',

  heroBadge: '[DEMO] Laytr1x DEMO // 2026',
  heroHeadline: '[DEMO] CHẾ TÁC CƠ KHÍ IN 3D (DEMO)',
  heroHeadlineLine1: '[DEMO] CHẾ TÁC CƠ KHÍ',
  heroHeadlineHighlight: '[DEMO] IN 3D CHÍNH XÁC',
  heroSubheadline: '[DEMO] Nội dung mẫu cho chế độ demo — không phải nội dung thật.',
  heroCtaQuoteText: '[DEMO] Báo giá file demo',
  heroCtaCatalogText: '[DEMO] Khám phá kho demo',
  heroMetric1Label: '[DEMO] Dung sai',
  heroMetric1Value: '[DEMO] ±0,2 mm',
  heroMetric2Label: '[DEMO] Bàn giao',
  heroMetric2Value: '[DEMO] 3–4 ngày',
  heroMetric3Label: '[DEMO] Tiêu chuẩn',
  heroMetric3Value: '[DEMO] Quy trình mẫu',

  workflowBadge: '[DEMO] QUY TRÌNH DEMO',
  workflowTitle: '[DEMO] Quy trình 3 bước (demo)',
  workflowStep1Title: '[DEMO] Tải lên & khảo sát',
  workflowStep1Desc: '[DEMO] Mô tả bước 1 cho chế độ demo.',
  workflowStep2Title: '[DEMO] Cắt lớp & in',
  workflowStep2Desc: '[DEMO] Mô tả bước 2 cho chế độ demo.',
  workflowStep3Title: '[DEMO] QC & bàn giao',
  workflowStep3Desc: '[DEMO] Mô tả bước 3 cho chế độ demo.',

  estimatorBadge: '[DEMO] Laytr1x DEMO ESTIMATOR',
  estimatorTitle: '[DEMO] Ước tính chi phí in (demo)',
  estimatorSubtitle: '[DEMO] Nội dung mẫu cho bộ ước tính demo.',
  estimatorBenefit1: '[DEMO] Lợi ích mẫu 1',
  estimatorBenefit2: '[DEMO] Lợi ích mẫu 2',
  estimatorCtaText: '[DEMO] Tải file demo để báo giá',

  trustPartnersTitle: '[DEMO] Đối tác demo',
  trustPartnersList: ['[DEMO] Đối tác A', '[DEMO] Đối tác B'],

  toleranceSpec: '[DEMO] ± 0,2 mm (dung sai demo)',
  standardShippingFee: 30000,
  freeShippingThreshold: 500000,
  hotline: '[DEMO] 0000 000 000',
  // `.invalid` là TLD dành riêng cho ví dụ — không phải mailbox thật.
  contactEmail: 'demo@vcube.invalid',
  hanoiWorkshopAddress: '[DEMO] Xưởng Hà Nội — địa chỉ mẫu',
  hcmWorkshopAddress: '[DEMO] Xưởng TP.HCM — địa chỉ mẫu',

  seoTitle: '[DEMO] Laytr1x Marketplace (demo)',
  seoDescription: '[DEMO] Mô tả SEO mẫu cho chế độ demo.',
  seoKeywords: '[DEMO] in 3d demo, marketplace demo',
  seoCanonicalUrl: 'https://demo.vcube.invalid/',
  // Demo không được lên index tìm kiếm.
  seoRobotsIndex: false,

  customIdeaActive: true,
  customIdeaBadge: '[DEMO] Ý TƯỞNG DEMO',
  customIdeaTitle: '[DEMO] Đặt mô hình theo ý tưởng (demo)',
  customIdeaSubtitle: '[DEMO] Nội dung mẫu cho khối ý tưởng demo.',
  customIdeaCtaText: '[DEMO] Gửi ý tưởng demo',
  customIdeaStep1Title: '[DEMO] Bước 1',
  customIdeaStep1Desc: '[DEMO] Mô tả bước 1 của khối ý tưởng demo.',
  customIdeaStep2Title: '[DEMO] Bước 2',
  customIdeaStep2Desc: '[DEMO] Mô tả bước 2 của khối ý tưởng demo.',
  customIdeaStep3Title: '[DEMO] Bước 3',
  customIdeaStep3Desc: '[DEMO] Mô tả bước 3 của khối ý tưởng demo.',
};

/** `app_settings` mẫu. MST/STK là chuỗi `[DEMO]` rõ ràng — không phải định danh tài chính thật. */
export const DEMO_APP_SETTINGS: MockAppSettings = {
  id: 'settings',
  legalName: '[DEMO] Pháp nhân Laytr1x Demo',
  taxCode: '[DEMO] MST-000',
  invoiceAddress: '[DEMO] 1 Đường Mẫu, Hà Nội',
  hotline: '[DEMO] 0000 000 000',
  contactEmail: 'demo@vcube.invalid',
  bankAccount: '[DEMO] STK-000',
  bankName: '[DEMO] Ngân hàng Demo',
  warrantyTerms: '[DEMO] Bảo hành 30 ngày (điều khoản demo)',
  depositPolicy: '[DEMO] Đặt cọc 50% (chính sách demo)',
  settings: {},
  updatedBy: 'demo-admin',
  updatedAt: DEMO_SEED_TIME,
};

/**
 * `pricing_global_settings` mẫu — VAT/điện/nhân công/phí nền tảng lấy từ bộ số tham khảo
 * duy nhất của repo (`INKIRI_REFERENCE_VALUES`) để demo không sinh thêm nguồn số thứ hai.
 */
export const DEMO_PRICING_GLOBAL: MockPricingGlobalSettings = {
  id: 'global',
  electricityRateVnd: INKIRI_REFERENCE_VALUES.global.electricityRateVnd,
  laborHourlyRateVnd: INKIRI_REFERENCE_VALUES.global.laborHourlyRateVnd,
  currency: 'VND',
  marketplaceFeePercent: INKIRI_REFERENCE_VALUES.global.marketplaceFeePercent,
  vatPercent: INKIRI_REFERENCE_VALUES.global.vatPercent,
  settings: {},
  updatedAt: DEMO_SEED_TIME,
};

/** `pricing_configs` mẫu — cùng bộ số tham khảo, KHÔNG phải cấu hình đã được duyệt. */
export const DEMO_PRICING_CONFIG: InkiriCostFormulaConfig = {
  ...DEFAULT_INKIRI_FORMULA_CONFIG,
  // Ngưỡng cảnh báo "đơn lớn": engine bắt buộc có, thiếu thì demo không báo giá được.
  bulkOrderQuantityThreshold: 50,
  bulkOrderAmountThresholdVnd: 15_000_000,
};

/** Danh mục vật liệu demo (đủ tham số để pricing engine tính được trong demo). */
export const DEMO_MATERIALS: MaterialProfile[] = [
  {
    id: 'demo-material-pla',
    name: '[DEMO] PLA Demo',
    brand: '[DEMO] Hãng Demo',
    type: 'FDM',
    density: 1.24,
    strength: '[DEMO] Trung bình',
    heatResistance: '[DEMO] 60°C',
    flexibility: '[DEMO] Thấp',
    costPerKg: 320000,
    pricePerGram: 320,
    unitPriceMultiplier: 1,
    spoolWeightGrams: 1000,
    extruderTempMin: 190,
    extruderTempMax: 220,
    bedTemp: 60,
    colors: ['[DEMO] Trắng', '[DEMO] Đen'],
    desc: '[DEMO] Vật liệu mẫu cho chế độ demo — không phải dữ liệu kho thật.',
    recommendedFor: '[DEMO] Chi tiết cơ khí demo',
    inStock: true,
    stockRollsCount: 4,
    failureExtraPercent: 0,
  },
  {
    id: 'demo-material-petg',
    name: '[DEMO] PETG Demo',
    brand: '[DEMO] Hãng Demo',
    type: 'FDM',
    density: 1.27,
    strength: '[DEMO] Khá',
    heatResistance: '[DEMO] 75°C',
    flexibility: '[DEMO] Trung bình',
    costPerKg: 380000,
    pricePerGram: 380,
    unitPriceMultiplier: 1,
    spoolWeightGrams: 1000,
    extruderTempMin: 230,
    extruderTempMax: 250,
    bedTemp: 80,
    colors: ['[DEMO] Trong'],
    desc: '[DEMO] Vật liệu mẫu cho chế độ demo — không phải dữ liệu kho thật.',
    recommendedFor: '[DEMO] Vỏ hộp demo',
    inStock: true,
    stockRollsCount: 2,
    failureExtraPercent: 2,
  },
  {
    id: 'demo-material-resin',
    name: '[DEMO] Resin Demo',
    brand: '[DEMO] Hãng Demo',
    type: 'SLA',
    density: 1.1,
    strength: '[DEMO] Cao',
    heatResistance: '[DEMO] 90°C',
    flexibility: '[DEMO] Thấp',
    costPerKg: 900000,
    pricePerGram: 900,
    unitPriceMultiplier: 1,
    spoolWeightGrams: 1000,
    colors: ['[DEMO] Xám'],
    desc: '[DEMO] Nhựa resin mẫu cho chế độ demo — không phải dữ liệu kho thật.',
    recommendedFor: '[DEMO] Chi tiết nét mảnh demo',
    inStock: true,
    stockRollsCount: 1,
    failureExtraPercent: 4,
  },
];

/** Hạm đội máy in demo (đủ tham số để pricing engine tính được trong demo). */
export const DEMO_PRINTERS: PrinterProfile[] = [
  {
    id: 'demo-printer-fdm-a',
    name: '[DEMO] Máy FDM A',
    brand: '[DEMO] Hãng Demo',
    model: 'DEMO-FDM-01',
    bedDimensions: { x: 256, y: 256, z: 256 },
    nozzleDiameter: 0.4,
    technology: 'FDM',
    powerKW: 0.35,
    acquisitionCost: 20000000,
    expectedLifetimeHours: 8000,
    consumablesHourlyRate: 1500,
    hourlyRate: null,
    maxPrintSpeedMmS: 300,
    heatedBedMaxTemp: 100,
    hasEnclosure: true,
    hasAMS: false,
    throughputGramsPerHour: 20,
    status: 'Idle',
  },
  {
    id: 'demo-printer-sla-a',
    name: '[DEMO] Máy Resin A',
    brand: '[DEMO] Hãng Demo',
    model: 'DEMO-SLA-01',
    bedDimensions: { x: 143, y: 89, z: 175 },
    nozzleDiameter: null,
    technology: 'SLA',
    powerKW: 0.12,
    acquisitionCost: 15000000,
    expectedLifetimeHours: 6000,
    consumablesHourlyRate: 1200,
    hourlyRate: null,
    maxPrintSpeedMmS: 60,
    hasEnclosure: true,
    hasAMS: false,
    throughputGramsPerHour: 12,
    status: 'Idle',
  },
];

/** Danh mục phụ kiện demo. */
export const DEMO_ACCESSORIES: AccessoryItem[] = [
  {
    id: 'demo-accessory-box',
    name: '[DEMO] Hộp giấy đóng gói',
    nameEn: '[DEMO] Packaging box',
    category: 'packaging',
    unit: 'hộp',
    costPrice: 8000,
    sellingPrice: 12000,
    sku: 'DEMO-BOX-01',
    stockCount: 50,
    lowStockThreshold: 10,
    warehouseLocation: '[DEMO] Kệ A1',
    supplier: '[DEMO] Nhà cung cấp Demo',
    description: '[DEMO] Phụ kiện mẫu cho chế độ demo.',
    isActive: true,
    compatibleWith: ['[DEMO] Đơn in demo'],
  },
  {
    id: 'demo-accessory-magnet',
    name: '[DEMO] Nam châm tròn',
    nameEn: '[DEMO] Round magnet',
    category: 'magnet',
    unit: 'chiếc',
    costPrice: 1500,
    sellingPrice: 2500,
    sku: 'DEMO-MAG-01',
    stockCount: 120,
    lowStockThreshold: 20,
    warehouseLocation: '[DEMO] Kệ B2',
    supplier: '[DEMO] Nhà cung cấp Demo',
    description: '[DEMO] Phụ kiện mẫu cho chế độ demo.',
    isActive: true,
    compatibleWith: ['[DEMO] Vỏ hộp demo'],
  },
];

/**
 * Bản sao JSON-safe — selector không trả object gốc để UI/store không sửa nhầm fixture.
 * `JSON.parse(JSON.stringify())` cũng là phép kiểm JSON-safe ngay tại runtime.
 */
function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function getMockSiteContent(): SiteContentConfig {
  return cloneJson(DEMO_SITE_CONTENT);
}

export function getMockAppSettings(): MockAppSettings {
  return cloneJson(DEMO_APP_SETTINGS);
}

export function getMockPricingGlobal(): MockPricingGlobalSettings {
  return cloneJson(DEMO_PRICING_GLOBAL);
}

export function getMockPricingConfig(): InkiriCostFormulaConfig {
  return cloneJson(DEMO_PRICING_CONFIG);
}

export function listMockMaterials(): MaterialProfile[] {
  return cloneJson(DEMO_MATERIALS);
}

export function listMockPrinters(): PrinterProfile[] {
  return cloneJson(DEMO_PRINTERS);
}

export function listMockAccessories(): AccessoryItem[] {
  return cloneJson(DEMO_ACCESSORIES);
}
