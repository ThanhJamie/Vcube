/**
 * Unit test — fixture settings/pricing/material catalog mock (Task M1-05).
 *
 * Vì sao quan trọng: mock mode phải có site content/app settings/pricing global/formula và
 * materials/printers/accessories để Home/PDP/Quote/Admin chạy mà KHÔNG gọi Supabase. Fixture
 * sai shape hoặc chứa Date/undefined sẽ làm hook/engine vỡ; text thiếu nhãn `[DEMO]` sẽ bị
 * hiểu là dữ liệu thật.
 *
 * Test thuần: không React, không DOM, không Supabase.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  DEMO_ACCESSORIES,
  DEMO_APP_SETTINGS,
  DEMO_MATERIALS,
  DEMO_PRICING_CONFIG,
  DEMO_PRICING_GLOBAL,
  DEMO_PRINTERS,
  DEMO_SITE_CONTENT,
  getMockAppSettings,
  getMockPricingConfig,
  getMockPricingGlobal,
  getMockSiteContent,
  listMockAccessories,
  listMockMaterials,
  listMockPrinters,
} from '../../src/backend/marketplace/mock/settings';

const ROOT = process.cwd();
const MOCK_SOURCE = join(ROOT, 'src', 'backend', 'marketplace', 'mock', 'settings.ts');

/** JSON-safe: chỉ null/boolean/string/số hữu hạn/mảng/object thuần; không Date, undefined, hàm. */
function assertJsonSafe(value: unknown, path = 'root'): void {
  if (value === null) return;
  const type = typeof value;
  if (type === 'number') {
    assert.ok(Number.isFinite(value as number), `${path} phải là số hữu hạn`);
    return;
  }
  if (type === 'string' || type === 'boolean') return;
  assert.ok(type === 'object', `${path} phải là JSON value, nhận ${type}`);
  assert.ok(!(value instanceof Date), `${path} không được là Date`);
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertJsonSafe(item, `${path}[${index}]`));
    return;
  }
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    assert.notEqual(item, undefined, `${path}.${key} không được undefined`);
    assertJsonSafe(item, `${path}.${key}`);
  }
}

function assertRoundTrip(value: unknown, label: string): void {
  assertJsonSafe(value, label);
  assert.deepEqual(JSON.parse(JSON.stringify(value)), value, `${label} phải JSON-safe`);
}

describe('mock/settings — site_content', () => {
  test('có nội dung, nhãn [DEMO], phí ship/ngưỡng freeship là số dương', () => {
    assert.ok(DEMO_SITE_CONTENT.heroHeadline.includes('[DEMO]'));
    assert.ok(DEMO_SITE_CONTENT.heroSubheadline.includes('[DEMO]'));
    assert.ok(DEMO_SITE_CONTENT.announcementText.includes('[DEMO]'));
    assert.ok(DEMO_SITE_CONTENT.hanoiWorkshopAddress.includes('[DEMO]'));
    assert.ok(DEMO_SITE_CONTENT.hcmWorkshopAddress.includes('[DEMO]'));
    assert.equal(typeof DEMO_SITE_CONTENT.announcementActive, 'boolean');

    assert.equal(typeof DEMO_SITE_CONTENT.standardShippingFee, 'number');
    assert.ok((DEMO_SITE_CONTENT.standardShippingFee ?? 0) > 0);
    assert.equal(typeof DEMO_SITE_CONTENT.freeShippingThreshold, 'number');
    assert.ok(
      (DEMO_SITE_CONTENT.freeShippingThreshold ?? 0) > (DEMO_SITE_CONTENT.standardShippingFee ?? 0),
      'ngưỡng freeship phải lớn hơn phí ship'
    );
    assert.equal(DEMO_SITE_CONTENT.seoRobotsIndex, false, 'demo không được index');
    assertRoundTrip(DEMO_SITE_CONTENT, 'site_content');
  });
});

describe('mock/settings — app_settings', () => {
  test('pháp lý/định danh mẫu, không PII thật', () => {
    assert.ok(DEMO_APP_SETTINGS.legalName?.includes('[DEMO]'));
    assert.ok(DEMO_APP_SETTINGS.invoiceAddress?.includes('[DEMO]'));
    assert.ok(DEMO_APP_SETTINGS.bankName?.includes('[DEMO]'));
    // MST/STK cố ý là chuỗi `[DEMO]` — không bịa định danh tài chính thật (check-fabricated).
    assert.ok(DEMO_APP_SETTINGS.taxCode?.includes('[DEMO]'));
    assert.ok(DEMO_APP_SETTINGS.bankAccount?.includes('[DEMO]'));
    assert.match(DEMO_APP_SETTINGS.contactEmail ?? '', /@.*\.invalid$/);
    assert.equal(DEMO_APP_SETTINGS.id, 'settings');
    assertRoundTrip(DEMO_APP_SETTINGS, 'app_settings');
  });
});

describe('mock/settings — pricing global + config', () => {
  test('VAT/điện/nhân công/phí nền tảng/currency có giá trị demo hợp lệ', () => {
    assert.equal(DEMO_PRICING_GLOBAL.currency, 'VND');
    assert.equal(DEMO_PRICING_GLOBAL.vatPercent, 8);
    assert.ok((DEMO_PRICING_GLOBAL.vatPercent ?? -1) >= 0 && (DEMO_PRICING_GLOBAL.vatPercent ?? 99) <= 20);
    assert.ok((DEMO_PRICING_GLOBAL.electricityRateVnd ?? 0) > 0);
    assert.ok((DEMO_PRICING_GLOBAL.laborHourlyRateVnd ?? 0) > 0);
    assert.ok(
      (DEMO_PRICING_GLOBAL.marketplaceFeePercent ?? -1) >= 0 &&
        (DEMO_PRICING_GLOBAL.marketplaceFeePercent ?? 99) <= 30
    );
    assertRoundTrip(DEMO_PRICING_GLOBAL, 'pricing_global_settings');
  });

  test('công thức giá đủ tham số engine đọc + JSON-safe', () => {
    assert.ok(Number.isFinite(DEMO_PRICING_CONFIG.defaultMarkupPercent));
    assert.ok(Number.isFinite(DEMO_PRICING_CONFIG.paymentGatewayFeePercent));
    assert.ok(Number.isFinite(DEMO_PRICING_CONFIG.designerRoyaltyPercent));
    assert.ok(Number.isFinite(DEMO_PRICING_CONFIG.fileReviewLaborMinutes));
    assert.ok(Number.isFinite(DEMO_PRICING_CONFIG.setupLaborMinutes));
    assert.ok(Number.isFinite(DEMO_PRICING_CONFIG.fixedPackagingCost));
    assert.ok(Number.isFinite(DEMO_PRICING_CONFIG.baseFailureReservePercent));
    assert.ok(Array.isArray(DEMO_PRICING_CONFIG.volumeDiscounts));
    assert.ok(DEMO_PRICING_CONFIG.volumeDiscounts.length > 0);
    assertRoundTrip(DEMO_PRICING_CONFIG, 'pricing_configs');
  });
});

describe('mock/settings — materials/printers/accessories', () => {
  test('materials non-empty, id duy nhất, nhãn [DEMO], đủ đơn giá cho engine', () => {
    assert.ok(DEMO_MATERIALS.length >= 2);
    assert.equal(new Set(DEMO_MATERIALS.map((item) => item.id)).size, DEMO_MATERIALS.length);
    for (const material of DEMO_MATERIALS) {
      assert.ok(material.id.startsWith('demo-material-'));
      assert.ok(material.name.includes('[DEMO]'), `${material.id} thiếu nhãn [DEMO]`);
      assert.ok(material.desc.includes('[DEMO]'));
      const hasPerGram = typeof material.pricePerGram === 'number' && material.pricePerGram > 0;
      const hasPerKg = typeof material.costPerKg === 'number' && material.costPerKg > 0;
      assert.ok(hasPerGram || hasPerKg, `${material.id} thiếu đơn giá`);
      assert.ok(Array.isArray(material.colors));
      assertRoundTrip(material, material.id);
    }
  });

  test('printers non-empty, id duy nhất, nhãn [DEMO], khổ bàn/năng suất đo được', () => {
    assert.ok(DEMO_PRINTERS.length >= 2);
    assert.equal(new Set(DEMO_PRINTERS.map((item) => item.id)).size, DEMO_PRINTERS.length);
    for (const printer of DEMO_PRINTERS) {
      assert.ok(printer.id.startsWith('demo-printer-'));
      assert.ok(printer.name.includes('[DEMO]'), `${printer.id} thiếu nhãn [DEMO]`);
      assert.ok(printer.bedDimensions, `${printer.id} thiếu khổ bàn`);
      for (const axis of ['x', 'y', 'z'] as const) {
        assert.ok(Number.isFinite(printer.bedDimensions?.[axis]));
      }
      assert.ok((printer.throughputGramsPerHour ?? 0) > 0);
      assert.ok(['FDM', 'SLA', 'SLS'].includes(printer.technology));
      assertRoundTrip(printer, printer.id);
    }
  });

  test('accessories non-empty, id duy nhất, nhãn [DEMO], giá/tồn kho là số', () => {
    assert.ok(DEMO_ACCESSORIES.length >= 1);
    assert.equal(new Set(DEMO_ACCESSORIES.map((item) => item.id)).size, DEMO_ACCESSORIES.length);
    for (const accessory of DEMO_ACCESSORIES) {
      assert.ok(accessory.id.startsWith('demo-accessory-'));
      assert.ok(accessory.name.includes('[DEMO]'), `${accessory.id} thiếu nhãn [DEMO]`);
      assert.ok(Number.isFinite(accessory.costPrice));
      assert.ok(Number.isFinite(accessory.sellingPrice));
      assert.ok(Number.isFinite(accessory.stockCount));
      assert.ok(accessory.lowStockThreshold === null || Number.isFinite(accessory.lowStockThreshold));
      assertRoundTrip(accessory, accessory.id);
    }
  });
});

describe('mock/settings — selector copy', () => {
  test('selector trả bản sao sâu: sửa kết quả không đổi fixture gốc', () => {
    assert.deepEqual(getMockSiteContent(), DEMO_SITE_CONTENT);
    assert.deepEqual(getMockAppSettings(), DEMO_APP_SETTINGS);
    assert.deepEqual(getMockPricingGlobal(), DEMO_PRICING_GLOBAL);
    assert.deepEqual(getMockPricingConfig(), DEMO_PRICING_CONFIG);
    assert.deepEqual(listMockMaterials(), DEMO_MATERIALS);
    assert.deepEqual(listMockPrinters(), DEMO_PRINTERS);
    assert.deepEqual(listMockAccessories(), DEMO_ACCESSORIES);

    const site = getMockSiteContent();
    site.heroHeadline = 'đã sửa';
    assert.ok(getMockSiteContent().heroHeadline.includes('[DEMO]'));

    const materials = listMockMaterials();
    materials[0].name = 'đã sửa';
    assert.ok(listMockMaterials()[0].name.includes('[DEMO]'));

    assert.notEqual(getMockSiteContent(), DEMO_SITE_CONTENT);
    assert.notEqual(listMockMaterials(), DEMO_MATERIALS);
  });
});

describe('mock/settings — source guard', () => {
  /** Bỏ comment để chữ trong docblock ("không Supabase…") không tính là import. */
  const stripComments = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  test('không Supabase/React/env/storage/mạng', () => {
    const source = stripComments(readFileSync(MOCK_SOURCE, 'utf8'));

    assert.doesNotMatch(source, /supabase|rest\/v1/i);
    assert.doesNotMatch(source, /from\s+['"]react['"]/);
    assert.doesNotMatch(source, /sessionStorage|localStorage|import\.meta|fetch\(/);
    assert.doesNotMatch(source, /@backend\/(supabase|services)/);
  });

  test('hook mock mode trỏ về fixture và có nhánh chặn service', () => {
    const readHook = (file: string) =>
      readFileSync(join(ROOT, 'src', 'frontend', 'hooks', file), 'utf8');

    const site = readHook('useSiteSettings.ts');
    assert.match(site, /isMockMarketplace\(\)/);
    assert.match(site, /DEMO_SITE_CONTENT/);
    assert.match(site, /if \(mockMode\) return;/, 'thiếu guard cho effect settings');

    const catalog = readHook('useCatalogData.ts');
    assert.match(catalog, /listMockMaterials/);
    assert.match(catalog, /listMockPrinters/);
    assert.match(catalog, /listMockAccessories/);
    assert.match(catalog, /if \(mockMode\) return;/, 'thiếu guard cho effect materials/printers/accessories');

    const settings = readHook('useSettings.ts');
    assert.match(settings, /DEMO_PRICING_GLOBAL/);
    assert.match(settings, /DEMO_APP_SETTINGS/);
    assert.match(settings, /DEMO_SITE_CONTENT/);
  });

  test('InvoiceModal/CheckoutView: app_settings mock dùng fixture, không service', () => {
    const invoice = stripComments(
      readFileSync(join(ROOT, 'src', 'frontend', 'components', 'InvoiceModal.tsx'), 'utf8')
    );
    assert.match(invoice, /isMockMarketplace\(\) \? DEMO_APP_SETTINGS/);
    assert.match(invoice, /if \(isMockMarketplace\(\)\) return;/, 'thiếu guard subscribe/getAppSettings');

    const checkout = stripComments(
      readFileSync(join(ROOT, 'src', 'frontend', 'views', 'CheckoutView.tsx'), 'utf8')
    );
    assert.match(checkout, /isMockMarketplace\(\) \? DEMO_APP_SETTINGS/);
    assert.match(checkout, /if \(isMockMarketplace\(\)\) return;/, 'thiếu guard subscribe/getAppSettings');
  });
});
