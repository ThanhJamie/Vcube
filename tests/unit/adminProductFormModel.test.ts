/**
 * Unit test — model form sản phẩm admin (PO A-4).
 *
 * Vì sao quan trọng:
 *  1. Mô tả / thông số / nhiều ảnh trước đây KHÔNG có trên form nên admin không thể "cứu"
 *     listing designer trước khi publish. Model phải map đúng các trường mới xuống `Product`.
 *  2. Luật data-honesty: bỏ trống ⇒ rỗng/không khai, không seed giá/ảnh/thông số mẫu.
 *  3. Ô giá xoá trắng = "chưa nhập" (undefined), khác hẳn 0 (0 là kênh không bán).
 *  4. Ảnh: trim + bỏ dòng trống, giữ thứ tự để ảnh đầu là ảnh chính.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  EMPTY_NEW_PRODUCT_FORM,
  EMPTY_PRODUCT_SPECS,
  buildNewProduct,
  normalizeImageUrls,
  normalizeSpecs,
  parseMoneyInput,
  withSpecValue,
} from '../../src/frontend/components/admin/adminProductFormModel';
import type { ProductFormValues } from '../../src/frontend/components/admin/adminProductFormModel';

const filledForm = (overrides: Partial<ProductFormValues> = {}): ProductFormValues & {
  pricePhysical: number;
  priceDigital: number;
} => ({
  ...EMPTY_NEW_PRODUCT_FORM,
  name: '  Khớp nối Coupler 8x8mm  ',
  description: '  In bằng PETG, hướng in đứng.  ',
  images: [' https://cdn.example.com/a.jpg ', '', 'https://cdn.example.com/b.jpg'],
  specs: {
    dimensions: ' 80 × 60 × 40 ',
    weight: '65',
    resolution: '0.2',
    infillDefault: '20',
    technology: 'FDM',
  },
  pricePhysical: 180000,
  priceDigital: 0,
  ...overrides,
});

describe('parseMoneyInput', () => {
  test('ô trống = CHƯA NHẬP (undefined), không phải 0', () => {
    assert.equal(parseMoneyInput(''), undefined);
    assert.equal(parseMoneyInput('   '), undefined);
  });

  test('0 là giá trị THẬT, giữ nguyên 0', () => {
    assert.equal(parseMoneyInput('0'), 0);
  });

  test('số hợp lệ và số âm đi qua nguyên vẹn (validate ở handler lưu)', () => {
    assert.equal(parseMoneyInput('150000'), 150000);
    assert.equal(parseMoneyInput(' -5 '), -5);
    assert.equal(parseMoneyInput('1e3'), 1000);
  });

  test('chuỗi không phải số ⇒ undefined', () => {
    assert.equal(parseMoneyInput('abc'), undefined);
  });
});

describe('normalizeImageUrls', () => {
  test('trim, bỏ dòng trống, giữ thứ tự (ảnh đầu = ảnh chính)', () => {
    assert.deepEqual(
      normalizeImageUrls([' https://a.jpg ', '', '  ', 'https://b.jpg']),
      ['https://a.jpg', 'https://b.jpg'],
    );
  });

  test('không phải mảng ⇒ []', () => {
    assert.deepEqual(normalizeImageUrls(undefined), []);
    assert.deepEqual(normalizeImageUrls('https://a.jpg'), []);
  });
});

describe('normalizeSpecs', () => {
  test('thiếu specs ⇒ mọi trường rỗng, không bịa số đo', () => {
    assert.deepEqual(normalizeSpecs(undefined), EMPTY_PRODUCT_SPECS);
  });

  test('trim giá trị và bỏ giá trị không phải chuỗi', () => {
    assert.deepEqual(
      normalizeSpecs({ dimensions: ' 10 × 20 ', weight: 65 as unknown as string }),
      { ...EMPTY_PRODUCT_SPECS, dimensions: '10 × 20' },
    );
  });
});

describe('withSpecValue', () => {
  test('chỉ đổi một trường, không mutate object gốc', () => {
    const before = { ...EMPTY_PRODUCT_SPECS, weight: '65' };
    const next = withSpecValue(before, 'dimensions', '80 × 60 × 40');
    assert.equal(next.dimensions, '80 × 60 × 40');
    assert.equal(next.weight, '65');
    assert.equal(before.dimensions, '');
  });
});

describe('buildNewProduct', () => {
  test('map mô tả, specs, nhiều ảnh, giá và trạng thái nháp', () => {
    const product = buildNewProduct(filledForm(), 'Đế cao su\nChống trượt', 'prod-1');

    assert.equal(product.id, 'prod-1');
    assert.equal(product.name, 'Khớp nối Coupler 8x8mm');
    assert.equal(product.description, 'In bằng PETG, hướng in đứng.');
    assert.deepEqual(product.images, ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg']);
    assert.deepEqual(product.specs, {
      dimensions: '80 × 60 × 40',
      weight: '65',
      resolution: '0.2',
      infillDefault: '20',
      technology: 'FDM',
    });
    assert.deepEqual(product.features, ['Đế cao su', 'Chống trượt']);
    assert.equal(product.pricePhysical, 180000);
    assert.equal(product.priceDigital, 0);
    assert.equal(product.status, 'draft');
    assert.equal(product.sellerType, 'platform');
    assert.equal(product.productionReadiness, 'ready_to_print');
  });

  test('bỏ trống mô tả/specs/ảnh phụ ⇒ rỗng, không seed dữ liệu mẫu', () => {
    const product = buildNewProduct(
      {
        ...EMPTY_NEW_PRODUCT_FORM,
        name: 'Sản phẩm tối thiểu',
        images: ['https://cdn.example.com/a.jpg'],
        pricePhysical: 1000,
        priceDigital: 0,
      },
      '',
      'prod-2',
    );

    assert.equal(product.description, '');
    assert.deepEqual(product.specs, EMPTY_PRODUCT_SPECS);
    assert.deepEqual(product.features, []);
    assert.deepEqual(product.colors, []);
    assert.deepEqual(product.supportedMaterials, []);
    assert.deepEqual(product.tags, []);
    assert.equal(product.printTime, '');
    assert.equal(product.designer, '');
    assert.equal(product.licenseType, undefined);
  });

  test('giữ nguyên status/giấy phép/bên bán khi admin đã chọn', () => {
    const product = buildNewProduct(
      filledForm({
        status: 'under review',
        licenseType: 'Commercial',
        sellerType: 'designer',
        designerId: ' 11111111-1111-4111-8111-111111111111 ',
      }),
      '',
      'prod-3',
    );

    assert.equal(product.status, 'under review');
    assert.equal(product.licenseType, 'Commercial');
    assert.equal(product.sellerType, 'designer');
    assert.equal(product.designerId, '11111111-1111-4111-8111-111111111111');
  });
});
