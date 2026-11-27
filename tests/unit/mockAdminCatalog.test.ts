/**
 * Unit test — admin catalog mock (Task M4-02a).
 *
 * Vì sao quan trọng: admin là bên DUYỆT/ĐĂNG BÁN. Nếu mock cho publish sản phẩm tệp số
 * thiếu metadata, để bản chờ duyệt rò ra storefront, hay để vai trò khác ghi danh mục thì
 * demo dạy sai luật của marketplace thật. Test cũng chốt bất biến public catalog:
 * seed luôn có ĐÚNG 6 sản phẩm published; hồ sơ chờ duyệt nằm ngoài danh sách đó.
 *
 * Test thuần: không React/DOM/Supabase; storage bơm từ ngoài (Map).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  countAssets,
  deleteProduct,
  hasFileMetadata,
  listAll,
  MockAdminCatalogError,
  publish,
  update,
  type MockAdminCatalogErrorCode,
} from '../../src/backend/marketplace/mock/adminCatalog';
import {
  createSeedState,
  isMockState,
  loadMockState,
  MOCK_STATE_SCHEMA_VERSION,
  MOCK_STATE_STORAGE_KEY,
  resetMockState,
  type MarketplaceMockState,
  type MockStorage,
} from '../../src/backend/marketplace/mock/store';
import { listPublishedMockProducts } from '../../src/backend/marketplace/mock/catalog';
import type { DemoRole } from '../../src/types/marketplaceMock';

const ADMIN: DemoRole = 'admin';
const REVIEW_ID = 'demo-product-review-01';
const PUBLISHED_IDS = [
  'demo-product-01',
  'demo-product-02',
  'demo-product-03',
  'demo-product-04',
  'demo-product-05',
  'demo-product-06',
];

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: MockStorage & { data: Map<string, string> } = {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
  return storage;
}

function expectCode(code: MockAdminCatalogErrorCode) {
  return (error: unknown) => {
    assert.ok(error instanceof MockAdminCatalogError, `phải là MockAdminCatalogError, nhận: ${error}`);
    assert.equal(error.code, code);
    return true;
  };
}

function cloneReviewAsDraft(seed: MarketplaceMockState, overrides: Record<string, unknown> = {}) {
  const review = seed.pendingProducts.find((product) => product.id === REVIEW_ID);
  assert.ok(review);
  return {
    ...review,
    id: 'demo-product-draft-digital',
    name: '[DEMO] Hồ sơ nháp tệp số',
    status: 'draft' as const,
    ...overrides,
  };
}

describe('adminCatalog — list all statuses', () => {
  test('admin thấy 6 published + 1 hồ sơ chờ duyệt', () => {
    const state = createSeedState();
    const all = listAll(state, ADMIN);

    assert.equal(all.length, 7);
    assert.deepEqual(
      all.filter((product) => product.status === 'published').map((product) => product.id).sort(),
      [...PUBLISHED_IDS].sort()
    );
    const review = all.find((product) => product.id === REVIEW_ID);
    assert.ok(review);
    assert.equal(review.status, 'Under Review');
    assert.match(review.name, /^\[DEMO\]/);
    assert.match(review.cadFileUrl ?? '', /^demo:\/\//);
    assert.ok(hasFileMetadata(review));
  });

  test('public catalog vẫn đúng 6 và không rò hồ sơ chờ duyệt', () => {
    const state = createSeedState();
    const published = listPublishedMockProducts(state.products);

    assert.equal(published.length, 6);
    assert.deepEqual(published.map((product) => product.id).sort(), [...PUBLISHED_IDS].sort());
    assert.equal(published.some((product) => product.id === REVIEW_ID), false);
    assert.equal(state.products.length, 6);
    assert.equal(state.pendingProducts.length, 1);
  });

  test('hai lần seed deepEqual — reset deterministic', () => {
    assert.deepEqual(createSeedState(), createSeedState());
  });
});

describe('adminCatalog — publish', () => {
  test('publish hồ sơ chờ duyệt → published, chuyển sang danh mục công khai', () => {
    const state = createSeedState();
    const result = publish(state, ADMIN, REVIEW_ID);

    assert.equal(result.value.id, REVIEW_ID);
    assert.equal(result.value.status, 'published');
    assert.equal(result.state.pendingProducts.length, 0);
    assert.equal(result.state.products.length, 7);
    assert.equal(
      listPublishedMockProducts(result.state.products).length,
      7,
      'sản phẩm vừa duyệt phải xuất hiện trong catalog công khai'
    );
    // Sáu sản phẩm published ban đầu vẫn còn nguyên.
    assert.deepEqual(
      result.state.products
        .filter((product) => PUBLISHED_IDS.includes(product.id))
        .map((product) => product.id)
        .sort(),
      [...PUBLISHED_IDS].sort()
    );
  });

  test('publish lần hai idempotent — không nhân bản bản ghi', () => {
    const first = publish(createSeedState(), ADMIN, REVIEW_ID);
    const second = publish(first.state, ADMIN, REVIEW_ID);

    assert.deepEqual(second.value, first.value);
    assert.equal(second.state.products.length, 7);
    assert.equal(second.state.pendingProducts.length, 0);
  });

  test('sản phẩm tệp số thiếu metadata bị chặn `missing_asset`, state không đổi', () => {
    const seed = createSeedState();
    const draft = cloneReviewAsDraft(seed, { cadFileUrl: undefined });
    const state = update(seed, ADMIN, draft).state;

    assert.throws(() => publish(state, ADMIN, draft.id), expectCode('missing_asset'));
    assert.equal(state.products.some((product) => product.id === draft.id), true);
    assert.equal(state.products.find((product) => product.id === draft.id)?.status, 'draft');
  });

  test('publish kèm patch lưu luôn phần admin vừa sửa', () => {
    const seed = createSeedState();
    const review = seed.pendingProducts.find((product) => product.id === REVIEW_ID);
    assert.ok(review);

    const result = publish(seed, ADMIN, REVIEW_ID, { ...review, name: '[DEMO] Tên mới sau duyệt' });
    assert.equal(result.value.name, '[DEMO] Tên mới sau duyệt');
    assert.equal(result.value.status, 'published');
  });

  test('publish bản nháp trong products khi đủ metadata', () => {
    const seed = createSeedState();
    const draft = cloneReviewAsDraft(seed);
    const state = update(seed, ADMIN, draft).state;

    const result = publish(state, ADMIN, draft.id);
    assert.equal(result.value.status, 'published');
    assert.equal(result.state.products.length, 7);
    assert.equal(result.state.pendingProducts.length, 1); // hồ sơ review gốc vẫn chờ duyệt
  });

  test('sản phẩm không tồn tại ⇒ not_found', () => {
    assert.throws(
      () => publish(createSeedState(), ADMIN, 'demo-product-khong-ton-tai'),
      expectCode('not_found')
    );
  });
});

describe('adminCatalog — update/upsert', () => {
  test('sửa sản phẩm published, giữ nguyên bản ghi', () => {
    const seed = createSeedState();
    const product = seed.products.find((item) => item.id === 'demo-product-01');
    assert.ok(product);

    const result = update(seed, ADMIN, { ...product, name: '[DEMO] Tên đã sửa' });
    assert.equal(result.value.id, 'demo-product-01');
    assert.equal(result.value.name, '[DEMO] Tên đã sửa');
    assert.equal(
      result.state.products.find((item) => item.id === 'demo-product-01')?.name,
      '[DEMO] Tên đã sửa'
    );
    assert.equal(result.state.products.length, 6);
  });

  test('upsert tạo nháp mới; chuyển sang published vẫn qua cổng metadata', () => {
    const seed = createSeedState();
    const draft = cloneReviewAsDraft(seed, { cadFileUrl: undefined });
    const created = update(seed, ADMIN, draft);

    assert.equal(created.state.products.length, 7);
    assert.equal(created.value.status, 'draft');
    assert.throws(
      () => update(created.state, ADMIN, { ...draft, status: 'published' }),
      expectCode('missing_asset')
    );
  });

  test('sửa hồ sơ chờ duyệt nhưng không publish ⇒ vẫn nằm trong pending', () => {
    const seed = createSeedState();
    const review = seed.pendingProducts.find((product) => product.id === REVIEW_ID);
    assert.ok(review);

    const result = update(seed, ADMIN, { ...review, sku: 'DEMO-REV-0002' });
    assert.equal(result.state.pendingProducts.length, 1);
    assert.equal(result.state.pendingProducts[0]?.sku, 'DEMO-REV-0002');
    assert.equal(result.state.products.length, 6);
  });
});

describe('adminCatalog — delete idempotent', () => {
  test('xoá hồ sơ chờ duyệt rồi xoá lần hai không ném', () => {
    const first = deleteProduct(createSeedState(), ADMIN, REVIEW_ID);
    assert.equal(first.value.deleted, true);
    assert.equal(first.state.pendingProducts.length, 0);
    assert.equal(first.state.products.length, 6);

    const second = deleteProduct(first.state, ADMIN, REVIEW_ID);
    assert.equal(second.value.deleted, false);
    assert.equal(second.value.product, null);
    assert.equal(second.state.products.length, 6);
  });

  test('xoá id không tồn tại là thành công (idempotent)', () => {
    const seed = createSeedState();
    const result = deleteProduct(seed, ADMIN, 'demo-product-khong-ton-tai');
    assert.equal(result.value.deleted, false);
    assert.equal(result.state, seed);
  });

  test('xoá sản phẩm published làm catalog công khai giảm còn 5', () => {
    const result = deleteProduct(createSeedState(), ADMIN, 'demo-product-04');
    assert.equal(result.value.deleted, true);
    assert.equal(listPublishedMockProducts(result.state.products).length, 5);
  });
});

describe('adminCatalog — quyền admin', () => {
  test('vai trò khác admin bị từ chối mọi thao tác đọc/ghi', () => {
    const state = createSeedState();
    const otherRoles = (['buyer', 'designer', 'workshop'] as const).filter(
      (role) => role !== ADMIN
    );

    for (const role of otherRoles) {
      assert.throws(() => listAll(state, role), expectCode('forbidden'));
      assert.throws(
        () => publish(state, role, REVIEW_ID),
        expectCode('forbidden')
      );
      assert.throws(
        () => update(state, role, { ...state.products[0], name: '[DEMO] x' }),
        expectCode('forbidden')
      );
      assert.throws(() => deleteProduct(state, role, REVIEW_ID), expectCode('forbidden'));
    }
  });
});

describe('adminCatalog — metadata tệp số', () => {
  test('countAssets đọc cadFileUrl: 1 cho hồ sơ có tệp demo, 0 cho bản in/không tồn tại', () => {
    const state = createSeedState();
    assert.equal(countAssets(state, REVIEW_ID), 1);
    assert.equal(countAssets(state, 'demo-product-01'), 1); // digital published có metadata demo
    assert.equal(countAssets(state, 'demo-product-04'), 0); // chỉ bán bản in
    assert.equal(countAssets(state, 'demo-product-khong-ton-tai'), 0);
    assert.equal(countAssets(state, ''), 0);
  });
});

describe('adminCatalog — state schema/reset', () => {
  test('schemaVersion đã bump và state cũ bị coi là không hợp lệ', () => {
    const seed = createSeedState();
    assert.equal(MOCK_STATE_SCHEMA_VERSION, 2);
    assert.equal(seed.schemaVersion, 2);
    assert.equal(isMockState(seed), true);
    assert.equal(isMockState({ ...seed, schemaVersion: 1 }), false);
    assert.equal(Array.isArray(seed.pendingProducts), true);
  });

  test('load state schema cũ ⇒ reseed, có lại hồ sơ chờ duyệt', () => {
    const seed = createSeedState();
    const storage = memoryStorage({
      [MOCK_STATE_STORAGE_KEY]: JSON.stringify({ ...seed, schemaVersion: 1 }),
    });
    const loaded = loadMockState(storage);

    assert.equal(loaded.schemaVersion, 2);
    assert.equal(loaded.pendingProducts.length, 1);
    assert.deepEqual(loaded, seed);
  });

  test('reset xoá key mock và trả seed deterministic', () => {
    const storage = memoryStorage({ vc: 'giu-nguyen' });
    const mutated = update(createSeedState(), ADMIN, cloneReviewAsDraft(createSeedState())).state;
    storage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(mutated));

    const reset = resetMockState(storage);
    assert.deepEqual(reset, createSeedState());
    assert.equal(storage.data.has(MOCK_STATE_STORAGE_KEY), false);
    assert.equal(storage.data.get('vc'), 'giu-nguyen');
  });
});

describe('adminCatalog — source guard', () => {
  const stripComments = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  test('module thuần: không Supabase/DB/React/storage/clock/random', () => {
    const source = stripComments(
      readFileSync(
        join(process.cwd(), 'src', 'backend', 'marketplace', 'mock', 'adminCatalog.ts'),
        'utf8'
      )
    );

    assert.doesNotMatch(source, /supabase|dbService|digitalAssets|rest\/v1/i);
    assert.doesNotMatch(source, /from\s+['"]react['"]/);
    assert.doesNotMatch(source, /sessionStorage|localStorage/);
    assert.doesNotMatch(source, /Date\.now|Math\.random/);
  });
});
