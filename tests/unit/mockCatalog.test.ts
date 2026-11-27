/**
 * Unit test — selector catalog mock (Task M1-01).
 *
 * Vì sao quan trọng: Home/Explore/PDP ở mock mode đọc đúng danh sách published này. Nếu
 * selector lộ bản nháp, trả sản phẩm không publish, hoặc kéo Supabase/REST vào thì demo
 * sai dữ liệu hoặc phá hợp đồng "mock mode 0 request Supabase".
 *
 * Test thuần: không React, không DOM, không Supabase.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  getMockProduct,
  listPublishedMockProducts,
} from '../../src/backend/marketplace/mock/catalog';

const SOURCE_PATH = join(process.cwd(), 'src', 'backend', 'marketplace', 'mock', 'catalog.ts');

describe('mockCatalog — sản phẩm published', () => {
  test('đúng 6 sản phẩm, tất cả published, id duy nhất, nhãn [DEMO]', () => {
    const products = listPublishedMockProducts();

    assert.equal(products.length, 6);
    assert.ok(products.every((product) => product.status === 'published'));
    assert.ok(products.every((product) => product.name.startsWith('[DEMO]')));
    assert.equal(new Set(products.map((product) => product.id)).size, 6);
  });

  test('seed có 3 digital và 3 print, không sản phẩm nào vừa digital vừa print', () => {
    const products = listPublishedMockProducts();
    const digital = products.filter(
      (product) => product.priceDigital > 0 && product.pricePhysical === 0
    );
    const print = products.filter(
      (product) => product.pricePhysical > 0 && product.priceDigital === 0
    );

    assert.equal(digital.length, 3);
    assert.equal(print.length, 3);
    assert.equal(digital.length + print.length, products.length);
  });

  test('getMockProduct trả đúng sản phẩm theo id', () => {
    for (const product of listPublishedMockProducts()) {
      assert.deepEqual(getMockProduct(product.id), product);
    }
  });

  test('id không tồn tại ⇒ null', () => {
    assert.equal(getMockProduct('demo-product-khong-ton-tai'), null);
    assert.equal(getMockProduct(''), null);
  });

  test('chỉ trả published: bản nháp/lưu trữ không lộ', () => {
    const [published] = listPublishedMockProducts();
    const draft = { ...published, id: 'demo-product-draft', status: 'draft' as const };
    const archived = { ...published, id: 'demo-product-archived', status: 'archived' as const };

    assert.deepEqual(
      listPublishedMockProducts([draft, published, archived]).map((product) => product.id),
      [published.id]
    );
    assert.equal(getMockProduct(draft.id, [draft]), null);
    assert.deepEqual(getMockProduct(published.id, [draft, published]), published);
  });
});

describe('mockCatalog — source guard', () => {
  /** Bỏ comment để chữ trong docblock ("không Supabase…") không tính là import. */
  const stripComments = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  test('không import Supabase/REST/React, không đọc storage/env', () => {
    const source = stripComments(readFileSync(SOURCE_PATH, 'utf8'));

    assert.doesNotMatch(source, /supabase|rest\/v1/i);
    assert.doesNotMatch(source, /from\s+['"]react['"]/);
    assert.doesNotMatch(source, /sessionStorage|localStorage|import\.meta|fetch\(/);
  });
});
