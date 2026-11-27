/**
 * Unit test — mock designer listing/publish/version/license (Task M2-01).
 *
 * Vì sao quan trọng: designer là bên tạo ấn phẩm, nên mock phải giữ đúng (1) chủ sở hữu
 * A/B, (2) đăng bán chỉ khi đủ điều kiện, (3) asset đã bán là bất biến. Nếu mock cho A
 * sửa B hoặc đổi giấy phép sau khi bán thì demo dạy sai luật của marketplace thật.
 *
 * Test thuần: không React, không DOM, không Supabase/Storage.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  createProduct,
  deleteProduct,
  getListingSnapshot,
  isProductSold,
  listOwnProducts,
  MockDesignerError,
  publishProduct,
  updateProduct,
  type MockDesignerErrorCode,
} from '../../src/backend/marketplace/mock/designer';
import { createSeedState } from '../../src/backend/marketplace/mock/store';
import { createDigitalOrder, confirmPayment } from '../../src/backend/marketplace/mock/store';
import { DEMO_ASSET_VERSION } from '../../src/backend/marketplace/mock/fixtures';

const DESIGNER_A = 'demo-designer-a';
const DESIGNER_B = 'demo-designer-b';
const NOW = '2026-11-16T03:00:00.000Z';
const SOURCE_PATH = join(process.cwd(), 'src', 'backend', 'marketplace', 'mock', 'designer.ts');

function expectCode(code: MockDesignerErrorCode) {
  return (error: unknown) => {
    assert.ok(error instanceof MockDesignerError, `phải là MockDesignerError, nhận: ${error}`);
    assert.equal(error.code, code);
    return true;
  };
}

/** Mua thử một sản phẩm mock bằng đơn digital đã thanh toán (dùng reducer M0-02). */
function sellOne(state: ReturnType<typeof createSeedState>, productId: string) {
  const order = createDigitalOrder(
    state,
    { productId, quantity: 1, buyerId: 'demo-buyer', idempotencyKey: 'test-sell-0001' },
    NOW
  );
  return confirmPayment(order.state, order.value.id, NOW).state;
}

describe('mockDesigner — danh sách theo chủ sở hữu', () => {
  test('A chỉ thấy ấn phẩm của A; B chỉ thấy của B; không giao nhau', () => {
    const state = createSeedState();
    const ownA = listOwnProducts(state, DESIGNER_A);
    const ownB = listOwnProducts(state, DESIGNER_B);

    assert.deepEqual(ownA.map((product) => product.id).sort(), [
      'demo-product-01',
      'demo-product-03',
    ]);
    assert.deepEqual(ownB.map((product) => product.id), ['demo-product-02']);
    assert.ok(ownA.every((product) => product.designerId === DESIGNER_A));
    assert.ok(ownB.every((product) => product.designerId === DESIGNER_B));
    assert.equal(
      ownA.filter((product) => ownB.some((other) => other.id === product.id)).length,
      0
    );
  });

  test('designerId rỗng hoặc tác giả lạ ⇒ danh sách rỗng, không lộ ấn phẩm', () => {
    const state = createSeedState();
    assert.deepEqual(listOwnProducts(state, ''), []);
    assert.deepEqual(listOwnProducts(state, 'demo-designer-khong-ton-tai'), []);
  });
});

describe('mockDesigner — tạo nháp & đăng bán', () => {
  test('tạo ấn phẩm là draft, đúng chủ, có metadata tệp demo', () => {
    const state = createSeedState();
    const created = createProduct(state, DESIGNER_A, {
      name: '[DEMO] Ấn phẩm thử',
      category: 'mechanical',
      priceDigital: 99000,
      licenseType: 'Standard',
      cadFormat: 'STL',
      fileSizeBytes: 2048,
    });

    assert.equal(created.value.status, 'draft');
    assert.equal(created.value.designerId, DESIGNER_A);
    assert.equal(created.value.cadFormat, 'STL');
    assert.equal(created.value.fileSizeBytes, 2048);
    assert.ok(created.value.name.startsWith('[DEMO]'));
    assert.equal(listOwnProducts(created.state, DESIGNER_B).length, 1);
    assert.ok(
      listOwnProducts(created.state, DESIGNER_A).some((product) => product.id === created.value.id)
    );
  });

  test('publish draft → published; gọi lại idempotent', () => {
    const state = createSeedState();
    const created = createProduct(state, DESIGNER_A, {
      name: '[DEMO] Đăng bán được',
      category: 'tools',
      pricePhysical: 150000,
    });

    const published = publishProduct(created.state, created.value.id, DESIGNER_A);
    assert.equal(published.value.status, 'published');
    assert.equal(
      listOwnProducts(published.state, DESIGNER_A).find((product) => product.id === created.value.id)
        ?.status,
      'published'
    );
    assert.equal(
      publishProduct(published.state, created.value.id, DESIGNER_A).value.status,
      'published'
    );
  });

  test('publish ấn phẩm chưa có giá/giấy phép hợp lệ ⇒ invalid, KHÔNG đổi trạng thái', () => {
    const state = createSeedState();
    const created = createProduct(state, DESIGNER_A, {
      name: '[DEMO] Chưa định giá',
      category: 'mechanical',
    });

    assert.throws(
      () => publishProduct(created.state, created.value.id, DESIGNER_A),
      expectCode('invalid')
    );
    assert.equal(
      listOwnProducts(created.state, DESIGNER_A).find((product) => product.id === created.value.id)
        ?.status,
      'draft'
    );
  });

  test('trạng thái lưu trữ không đăng bán được', () => {
    const state = createSeedState();
    const archived = {
      ...state,
      products: state.products.map((product) =>
        product.id === 'demo-product-03' ? { ...product, status: 'archived' as const } : product
      ),
    };
    assert.throws(
      () => publishProduct(archived, 'demo-product-03', DESIGNER_A),
      expectCode('not_editable')
    );
  });
});

describe('mockDesigner — A không sửa/xoá/đăng bán ấn phẩm của B', () => {
  test('mọi thao tác chéo chủ đều bị từ chối forbidden', () => {
    const state = createSeedState();
    const created = createProduct(state, DESIGNER_A, {
      name: '[DEMO] Của A',
      category: 'iot',
      priceDigital: 50000,
    });

    assert.throws(
      () => publishProduct(created.state, created.value.id, DESIGNER_B),
      expectCode('forbidden')
    );
    assert.throws(
      () => updateProduct(created.state, created.value.id, DESIGNER_B, { name: '[DEMO] B sửa' }),
      expectCode('forbidden')
    );
    assert.throws(
      () => deleteProduct(created.state, created.value.id, DESIGNER_B),
      expectCode('forbidden')
    );
    assert.throws(
      () => getListingSnapshot(created.state, created.value.id, DESIGNER_B),
      expectCode('forbidden')
    );
  });

  test('B không thấy ấn phẩm A vừa tạo', () => {
    const state = createSeedState();
    const created = createProduct(state, DESIGNER_A, {
      name: '[DEMO] Riêng tư',
      category: 'art',
      priceDigital: 10000,
    });
    assert.equal(
      listOwnProducts(created.state, DESIGNER_B).some(
        (product) => product.id === created.value.id
      ),
      false
    );
  });
});

describe('mockDesigner — asset đã bán là bất biến', () => {
  test('seed: ấn phẩm 01 đã bán, 02 đã hoàn tiền nên không còn bán', () => {
    const state = createSeedState();
    assert.equal(isProductSold(state, 'demo-product-01'), true);
    assert.equal(isProductSold(state, 'demo-product-02'), false);
    assert.equal(isProductSold(state, 'demo-product-03'), false);
  });

  test('đổi giấy phép/tệp hoặc xoá ấn phẩm đã bán ⇒ sold_immutable', () => {
    const state = createSeedState();

    assert.throws(
      () => updateProduct(state, 'demo-product-01', DESIGNER_A, { licenseType: 'Exclusive' }),
      expectCode('sold_immutable')
    );
    assert.throws(
      () => updateProduct(state, 'demo-product-01', DESIGNER_A, { cadFormat: 'STEP' }),
      expectCode('sold_immutable')
    );
    assert.throws(
      () => updateProduct(state, 'demo-product-01', DESIGNER_A, { fileSizeBytes: 999 }),
      expectCode('sold_immutable')
    );
    assert.throws(
      () => deleteProduct(state, 'demo-product-01', DESIGNER_A),
      expectCode('sold_immutable')
    );
  });

  test('bán một bản nháp rồi vẫn không đổi được license/file/version', () => {
    const state = createSeedState();
    const created = createProduct(state, DESIGNER_A, {
      name: '[DEMO] Bán khi còn nháp',
      category: 'mechanical',
      priceDigital: 120000,
      licenseType: 'Commercial',
      cadFormat: '3MF',
      fileSizeBytes: 4096,
    });
    const soldState = sellOne(created.state, created.value.id);

    assert.equal(isProductSold(soldState, created.value.id), true);
    assert.deepEqual(getListingSnapshot(soldState, created.value.id, DESIGNER_A), {
      version: DEMO_ASSET_VERSION,
      license: 'Commercial',
      sold: true,
    });
    assert.throws(
      () => updateProduct(soldState, created.value.id, DESIGNER_A, { licenseType: 'Standard' }),
      expectCode('sold_immutable')
    );
    assert.throws(
      () => updateProduct(soldState, created.value.id, DESIGNER_A, { cadFormat: 'STL' }),
      expectCode('sold_immutable')
    );
    assert.throws(
      () => deleteProduct(soldState, created.value.id, DESIGNER_A),
      expectCode('sold_immutable')
    );

    // Trường không thuộc asset vẫn sửa được (sản phẩm còn nháp) — asset giữ nguyên.
    const renamed = updateProduct(soldState, created.value.id, DESIGNER_A, {
      name: '[DEMO] Đổi tên sau khi bán',
    });
    assert.equal(renamed.value.name, '[DEMO] Đổi tên sau khi bán');
    assert.equal(renamed.value.licenseType, 'Commercial');
    assert.equal(renamed.value.cadFormat, '3MF');
    assert.deepEqual(getListingSnapshot(renamed.state, created.value.id, DESIGNER_A), {
      version: DEMO_ASSET_VERSION,
      license: 'Commercial',
      sold: true,
    });
  });
});

describe('mockDesigner — version/giấy phép snapshot', () => {
  test('chưa bán: snapshot lấy giấy phép hiện tại, version demo', () => {
    const state = createSeedState();
    const created = createProduct(state, DESIGNER_A, {
      name: '[DEMO] Snapshot',
      category: 'art',
      priceDigital: 1000,
      licenseType: 'Commercial',
    });

    assert.deepEqual(getListingSnapshot(created.state, created.value.id, DESIGNER_A), {
      version: DEMO_ASSET_VERSION,
      license: 'Commercial',
      sold: false,
    });

    const updated = updateProduct(created.state, created.value.id, DESIGNER_A, {
      licenseType: 'Exclusive',
    });
    assert.equal(getListingSnapshot(updated.state, created.value.id, DESIGNER_A).license, 'Exclusive');
  });

  test('đã bán: snapshot lấy từ dòng đơn (không đổi theo sản phẩm)', () => {
    const state = createSeedState();
    assert.deepEqual(getListingSnapshot(state, 'demo-product-01', DESIGNER_A), {
      version: DEMO_ASSET_VERSION,
      license: 'Standard',
      sold: true,
    });
  });
});

describe('mockDesigner — ràng buộc sửa trạng thái', () => {
  test('không được đặt published qua updateProduct (phải dùng publishProduct)', () => {
    const state = createSeedState();
    const created = createProduct(state, DESIGNER_A, {
      name: '[DEMO] Tự publish lậu',
      category: 'mechanical',
      priceDigital: 10000,
    });
    assert.throws(
      () => updateProduct(created.state, created.value.id, DESIGNER_A, { status: 'published' }),
      expectCode('invalid')
    );
  });

  test('sửa ấn phẩm đã published ⇒ not_editable; ấn phẩm không tồn tại ⇒ not_found', () => {
    const state = createSeedState();
    assert.throws(
      () => updateProduct(state, 'demo-product-01', DESIGNER_A, { name: '[DEMO] X' }),
      expectCode('not_editable')
    );
    assert.throws(
      () => updateProduct(state, 'demo-product-khong-co', DESIGNER_A, { name: '[DEMO] X' }),
      expectCode('not_found')
    );
    assert.throws(
      () => deleteProduct(state, 'demo-product-03', DESIGNER_A),
      expectCode('not_editable')
    );
  });

  test('giá âm / tên rỗng bị từ chối', () => {
    const state = createSeedState();
    const created = createProduct(state, DESIGNER_A, {
      name: '[DEMO] Validate',
      category: 'mechanical',
      priceDigital: 10000,
    });
    assert.throws(
      () => updateProduct(created.state, created.value.id, DESIGNER_A, { priceDigital: -1 }),
      expectCode('invalid')
    );
    assert.throws(
      () => updateProduct(created.state, created.value.id, DESIGNER_A, { name: '  ' }),
      expectCode('invalid')
    );
  });
});

describe('mockDesigner — source guard', () => {
  const stripComments = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  test('không import Supabase/REST/Storage/React, không đọc storage/env', () => {
    const source = stripComments(readFileSync(SOURCE_PATH, 'utf8'));

    assert.doesNotMatch(source, /supabase|rest\/v1/i);
    assert.doesNotMatch(source, /from\s+['"][^'"]*(assetService|fileStorage|productImageService)/);
    assert.doesNotMatch(source, /from\s+['"]react['"]/);
    assert.doesNotMatch(source, /sessionStorage|localStorage|import\.meta/);
  });
});
