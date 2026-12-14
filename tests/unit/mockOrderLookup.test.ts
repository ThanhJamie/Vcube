/**
 * Unit test — tra cứu đơn mock cho deep-link + hoá đơn (Task M1-06).
 *
 * Vì sao quan trọng: `/order-success/:id` và `/tracking/:id` phải mở được đơn demo từ
 * state mock (không gọi `OrderService`/DB = không phát sinh `/rest/v1/orders`), id sai phải
 * là "không tìm thấy" chứ KHÔNG rơi về đơn khác, và đơn khách vãng lai (`demo-order-04`)
 * không được mở khi mock không cấp mã truy cập. Test thuần: không React/DOM/Supabase.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Order } from '../../src/types';
import { createSeedState } from '../../src/backend/marketplace/mock/store';
import {
  findMockOrderById,
  listAllMockOrders,
  resolveMockOrderById,
} from '../../src/backend/marketplace/mock/orders';

const STATE = createSeedState();
const SEED_ORDER_IDS = ['demo-order-01', 'demo-order-02', 'demo-order-03', 'demo-order-04'];

function readSource(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), 'utf8');
}

/** Bỏ comment để câu `OrderService.getOrderDetail` trong ghi chú không bị tính là lời gọi. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

describe('mock/orders.ts — selector deep-link (M1-06)', () => {
  test('listAllMockOrders trả toàn bộ seed, là bản sao (không sửa state)', () => {
    const list = listAllMockOrders(STATE);
    assert.deepEqual(list.map((order) => order.id), SEED_ORDER_IDS);

    list.pop();
    assert.equal(STATE.orders.length, SEED_ORDER_IDS.length);
  });

  test('findMockOrderById: đơn demo đã thanh toán trả đúng số đã ghi, không bịa', () => {
    const order = findMockOrderById('demo-order-01', STATE);
    assert.ok(order);
    assert.equal(order.id, 'demo-order-01');
    assert.equal(order.orderNumber, 'DEMO-ORD-0001');
    assert.equal(order.payment.status, 'paid');
    assert.equal(order.payment.isPaid, true);
    assert.equal(order.payment.total, 189000);
    assert.equal(order.items[0]?.productId, 'demo-product-01');
  });

  test('findMockOrderById: id sai/rỗng ⇒ null, KHÔNG fallback sang đơn khác', () => {
    for (const unknown of ['demo-order-99', 'demo-order-01x', '', '   ', null, undefined]) {
      assert.equal(findMockOrderById(unknown, STATE), null);
    }
  });

  test('findMockOrderById: không truyền state ⇒ đọc seed qua loadMockState()', () => {
    assert.equal(findMockOrderById('demo-order-01')?.id, 'demo-order-01');
  });

  test('đơn khách demo: có secureAccessToken, chưa thanh toán (không fake paid)', () => {
    const guest = findMockOrderById('demo-order-04', STATE);
    assert.ok(guest);
    assert.equal(guest.customerType, 'guest');
    assert.equal(guest.secureAccessToken, 'DEMO-GUEST-TOKEN-01');
    assert.equal(guest.payment.status, 'unpaid');
    assert.equal(guest.payment.isPaid, undefined);
  });

  test('resolveMockOrderById: đơn trên prop orders được ưu tiên hơn bản trong store', () => {
    const onProp: Order = {
      ...(findMockOrderById('demo-order-03', STATE) as Order),
      status: 'cancelled',
    };

    const resolved = resolveMockOrderById([onProp], 'demo-order-03', STATE);

    assert.equal(resolved, onProp);
    assert.equal(resolved?.status, 'cancelled');
  });

  test('resolveMockOrderById: prop thiếu ⇒ đọc store; id lạ ⇒ null; id được trim', () => {
    assert.equal(resolveMockOrderById([], 'demo-order-02', STATE)?.id, 'demo-order-02');
    assert.equal(resolveMockOrderById([], ' demo-order-02 ', STATE)?.id, 'demo-order-02');
    assert.equal(resolveMockOrderById([], 'demo-order-unknown', STATE), null);
    assert.equal(resolveMockOrderById(null, undefined, STATE), null);
  });

  test('hoá đơn mock: số HĐ suy từ đúng đơn tìm thấy', () => {
    const order = findMockOrderById('demo-order-01', STATE) as Order;
    assert.equal(`HD-LAYTR1X-${order.orderNumber.replace('#', '')}`, 'HD-LAYTR1X-DEMO-ORD-0001');
  });
});

describe('M1-06 — mock-only, không gọi service/DB', () => {
  test('mock/orders.ts không import service/DB/fetch', () => {
    const source = readSource('src/backend/marketplace/mock/orders.ts');

    for (const forbidden of ['orderService', 'orderGateway', 'dbService', 'supabase', 'fetch(', 'localStorage', 'sessionStorage']) {
      assert.ok(!source.includes(forbidden), `mock/orders.ts không được chứa "${forbidden}"`);
    }
  });

  test('routeWrappers: mọi getOrderDetail nằm SAU guard mock + dùng helper mock', () => {
    const source = readSource('src/frontend/routes/routeWrappers.tsx');
    assert.ok(source.includes('resolveMockOrderById'));
    // Đơn khách demo phải được chặn bằng notice, không render đơn.
    assert.ok(source.includes("customerType === 'guest'"));
    assert.ok(source.includes('MockGuestOrderNotice'));

    const code = stripComments(source);
    const guard = code.indexOf('if (mockMode)');
    assert.ok(guard >= 0, 'thiếu guard mock trước khi gọi service');

    let call = code.indexOf('OrderService.getOrderDetail');
    assert.ok(call > guard, 'getOrderDetail phải nằm sau guard mock');
    while (call !== -1) {
      assert.ok(call > guard);
      call = code.indexOf('OrderService.getOrderDetail', call + 1);
    }
  });

  test('InvoiceModal: mock dùng mock store/order prop, guard đứng trước getOrderDetail', () => {
    const source = readSource('src/frontend/components/InvoiceModal.tsx');
    assert.ok(source.includes('findMockOrderById'));

    const code = stripComments(source);
    const guard = code.indexOf('if (mockMode)');
    const call = code.indexOf('OrderService.getOrderDetail');
    assert.ok(guard >= 0 && call > guard, 'getOrderDetail phải nằm sau guard mock');
  });
});
