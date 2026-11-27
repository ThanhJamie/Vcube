/**
 * Unit test — checkout digital mock (Task M1-02).
 *
 * Vì sao quan trọng: checkout demo phải tạo ĐÚNG MỘT đơn từ giá mock (không tin cart), chỉ
 * cho 1 file số, không đòi địa chỉ vật lý, và chỉ báo paid sau khi confirm chạy được. Sai
 * các điều này là demo tạo đơn giả hoặc thu tiền giả — trái data-honesty.
 *
 * Test thuần: không React, không DOM, không Supabase; clock/storage bơm từ ngoài.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { CartItem, Product } from '../../src/types';
import {
  confirmPayment,
  createDigitalOrder,
  createSeedState,
} from '../../src/backend/marketplace/mock/store';
import {
  buildMockDigitalCheckout,
  MOCK_DIGITAL_ONLY_MESSAGE,
  mockCheckoutIdempotencyKey,
} from '../../src/backend/marketplace/mock/orders';

const NOW = '2026-11-16T08:00:00.000Z';
const LATER = '2026-11-16T08:05:00.000Z';
const KEY = mockCheckoutIdempotencyKey('demo-checkout-seed');
const SEED = createSeedState();
const DIGITAL = SEED.products.find((product) => product.priceDigital > 0) as Product;
const PRINT = SEED.products.find((product) => product.pricePhysical > 0) as Product;

function cartItem(product: Product, overrides: Partial<CartItem> = {}): CartItem {
  return {
    id: `cart-${product.id}`,
    productId: product.id,
    type: 'digital',
    name: product.name,
    designer: product.designer,
    image: '',
    price: product.priceDigital,
    quantity: 1,
    ...overrides,
  };
}

describe('mockCheckoutIdempotencyKey — deterministic', () => {
  test('cùng seed ⇒ cùng khoá; seed khác ⇒ khoá khác; dài 6–128 ký tự', () => {
    assert.equal(mockCheckoutIdempotencyKey('seed-a'), mockCheckoutIdempotencyKey('seed-a'));
    assert.notEqual(mockCheckoutIdempotencyKey('seed-a'), mockCheckoutIdempotencyKey('seed-b'));
    const key = mockCheckoutIdempotencyKey('seed-a');
    assert.ok(key.length >= 6 && key.length <= 128);
  });

  test('seed rỗng ⇒ lỗi', () => {
    assert.throws(() => mockCheckoutIdempotencyKey('   '), /Seed khoá idempotency demo/);
  });
});

describe('buildMockDigitalCheckout — trust boundary', () => {
  test('input chỉ gồm productId/quantity/idempotencyKey, không có địa chỉ', () => {
    const checkout = buildMockDigitalCheckout([cartItem(DIGITAL)], DIGITAL, KEY);

    assert.deepEqual(Object.keys(checkout.input).sort(), [
      'idempotencyKey',
      'productId',
      'quantity',
    ]);
    assert.equal(checkout.input.productId, DIGITAL.id);
    assert.equal(checkout.input.idempotencyKey, KEY);
  });

  test('total = product.priceDigital * quantity (bỏ qua price trong cart)', () => {
    const checkout = buildMockDigitalCheckout(
      [cartItem(DIGITAL, { quantity: 3, price: 1 })],
      DIGITAL,
      KEY
    );

    assert.equal(checkout.unitPrice, DIGITAL.priceDigital);
    assert.equal(checkout.total, DIGITAL.priceDigital * 3);
  });

  test('quantity không hợp lệ (0, âm, lẻ, >99) ⇒ lỗi', () => {
    for (const quantity of [0, -1, 1.5, 100]) {
      assert.throws(
        () => buildMockDigitalCheckout([cartItem(DIGITAL, { quantity })], DIGITAL, KEY),
        /Số lượng file demo/
      );
    }
  });

  test('đơn vật lý, 2 file số hoặc mixed ⇒ đúng thông báo M1-02, không tạo đơn', () => {
    const physical = cartItem(PRINT, { type: 'physical', price: PRINT.pricePhysical });
    const twoDigital = [cartItem(DIGITAL), cartItem(DIGITAL, { id: 'cart-second' })];

    for (const cart of [
      [physical],
      twoDigital,
      [cartItem(DIGITAL), physical],
    ]) {
      assert.throws(
        () => buildMockDigitalCheckout(cart, DIGITAL, KEY),
        (err: unknown) => err instanceof Error && err.message === MOCK_DIGITAL_ONLY_MESSAGE
      );
    }
  });

  test('thiếu productId, sản phẩm không tồn tại hoặc không bán file số ⇒ lỗi', () => {
    assert.throws(
      () => buildMockDigitalCheckout([cartItem(DIGITAL, { productId: '' })], DIGITAL, KEY),
      /thiếu productId/
    );
    assert.throws(() => buildMockDigitalCheckout([cartItem(DIGITAL)], null, KEY), /không tồn tại/);
    assert.throws(
      () => buildMockDigitalCheckout([cartItem(PRINT)], PRINT, KEY),
      /không mở bán file số/
    );
  });
});

describe('store mock — đơn digital trả một lần', () => {
  test('sau confirm: paid, tổng từ product, không có địa chỉ vật lý', () => {
    const checkout = buildMockDigitalCheckout([cartItem(DIGITAL, { quantity: 2 })], DIGITAL, KEY);
    const created = createDigitalOrder(
      SEED,
      { ...checkout.input, buyerId: 'demo-buyer' },
      NOW
    );

    assert.equal(created.value.payment.status, 'unpaid');
    assert.equal(created.value.payment.isPaid, undefined);
    assert.deepEqual(created.value.shippingAddress, {
      fullName: '',
      phone: '',
      address: '',
      city: '',
      district: '',
    });

    const paid = confirmPayment(created.state, created.value.id, NOW);

    assert.equal(paid.value.payment.status, 'paid');
    assert.equal(paid.value.payment.isPaid, true);
    assert.equal(paid.value.payment.total, DIGITAL.priceDigital * 2);
    assert.equal(paid.value.payment.subtotalPhysical, 0);
    assert.ok(paid.value.items.every((item) => item.type === 'digital'));
  });

  test('2 lần submit cùng idempotencyKey ⇒ chỉ 1 đơn', () => {
    const checkout = buildMockDigitalCheckout([cartItem(DIGITAL)], DIGITAL, KEY);
    const payload = { ...checkout.input, buyerId: 'demo-buyer' };

    const first = createDigitalOrder(SEED, payload, NOW);
    const second = createDigitalOrder(first.state, payload, LATER);

    assert.equal(first.state.orders.length, SEED.orders.length + 1);
    assert.equal(second.state.orders.length, first.state.orders.length);
    assert.equal(second.value.id, first.value.id);
    assert.equal(second.value.payment.status, 'unpaid');
  });
});

describe('mock/orders.ts — biên mock-only', () => {
  test('không import React/Supabase/service DB', () => {
    const source = readFileSync(
      join(process.cwd(), 'src', 'backend', 'marketplace', 'mock', 'orders.ts'),
      'utf8'
    );

    for (const forbidden of [
      'react',
      'supabase',
      'orderService',
      'orderGateway',
      'dbService',
      'localStorage',
      'sessionStorage',
    ]) {
      assert.ok(!source.includes(forbidden), `orders.ts không được chứa "${forbidden}"`);
    }
  });
});
