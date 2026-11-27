/**
 * Unit test — admin orders/queues mock (Task M4-01).
 *
 * Vì sao quan trọng: console admin là nơi DUY NHẤT chốt tiền, hoàn tiền và phân xưởng.
 * Mock phải dạy đúng luật: 4 hàng đợi đếm đúng (có guest, không đơn terminal), xác nhận
 * thanh toán ghi mock ledger + quyền tải, hoàn tiền thu hồi quyền tải, phân xưởng chỉ cho
 * đơn cần in, chuyển nấc đọc ledger/QC và QC là chỉ-đọc với admin. Không DB/Supabase.
 *
 * Test thuần: không React/DOM; `now` bơm từ ngoài nên deterministic.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  advanceStage,
  assignWorkshop,
  confirmPayment,
  detail,
  latestJob,
  listAll,
  MockAdminOrdersError,
  queues,
  refund,
  workshops,
  type MockAdminOrdersErrorCode,
} from '../../src/backend/marketplace/mock/adminOrders';
import {
  createDigitalOrder,
  createSeedState,
  type MarketplaceMockState,
} from '../../src/backend/marketplace/mock/store';
import { DEMO_GUEST_ID } from '../../src/backend/marketplace/mock/fixtures';
import type { DemoRole } from '../../src/types/marketplaceMock';

const ADMIN: DemoRole = 'admin';
const NOW = '2026-11-16T03:00:00.000Z';
const UNPAID = 'demo-order-04'; // guest, in, chưa trả, chưa gán xưởng
const PAID_DIGITAL = 'demo-order-01';
const QC_ORDER = 'demo-order-03';

function expectCode(code: MockAdminOrdersErrorCode) {
  return (error: unknown) => {
    assert.ok(
      error instanceof MockAdminOrdersError,
      `phải là MockAdminOrdersError, nhận: ${error}`
    );
    assert.equal(error.code, code);
    return true;
  };
}

function withOrder(
  state: MarketplaceMockState,
  orderId: string,
  patch: Record<string, unknown>
): MarketplaceMockState {
  return {
    ...state,
    orders: state.orders.map((order) => (order.id === orderId ? { ...order, ...patch } : order)),
  };
}

function counts(state: MarketplaceMockState): Record<string, number> {
  return Object.fromEntries(queues(state, ADMIN, NOW).map((queue) => [queue.id, queue.count]));
}

describe('adminOrders — list + 4 hàng đợi', () => {
  test('listAll thấy buyer + guest, mới nhất trước; vai trò khác bị chặn', () => {
    const state = createSeedState();
    const orders = listAll(state, ADMIN);
    assert.deepEqual(
      orders.map((order) => order.id),
      ['demo-order-04', 'demo-order-03', 'demo-order-02', 'demo-order-01']
    );
    const guest = orders.find((order) => order.id === UNPAID);
    assert.ok(guest);
    assert.equal(guest.customerType, 'guest');
    assert.equal(state.orderBuyer[UNPAID], DEMO_GUEST_ID);

    assert.throws(() => listAll(state, 'buyer'), expectCode('forbidden'));
    assert.throws(() => queues(state, 'workshop', NOW), expectCode('forbidden'));
  });

  test('đếm đúng 4 hàng đợi trên seed (chờ tiền / thiếu tệp in / chưa xưởng / quá hạn)', () => {
    const state = createSeedState();
    assert.deepEqual(counts(state), {
      'awaiting-payment': 1,
      'missing-print-file': 2,
      'unassigned-workshop': 1,
      'overdue-delivery': 0,
    });
    const overdue = queues(state, ADMIN, NOW).find((queue) => queue.id === 'overdue-delivery');
    assert.deepEqual(overdue?.orderIds, []);
  });

  test('quá hạn chỉ tính đơn còn mở CÓ ngày giao đã qua', () => {
    const state = createSeedState();
    const due = withOrder(state, UNPAID, { estimatedDelivery: '2026-11-01T00:00:00.000Z' });
    assert.equal(counts(due)['overdue-delivery'], 1);
    const terminal = withOrder(due, UNPAID, { status: 'cancelled' });
    assert.equal(counts(terminal)['overdue-delivery'], 0);
  });

  test('sau khi xác nhận thanh toán, đơn rời hàng đợi chờ tiền', () => {
    const state = createSeedState();
    const next = confirmPayment(state, ADMIN, UNPAID, NOW).state;
    assert.deepEqual(counts(next), {
      'awaiting-payment': 0,
      'missing-print-file': 2,
      'unassigned-workshop': 1,
      'overdue-delivery': 0,
    });
  });
});

describe('adminOrders — xác nhận thanh toán mock', () => {
  test('đơn chưa trả → đã trả + mock ledger charge (không tiền thật)', () => {
    const state = createSeedState();
    const { state: next, value } = confirmPayment(state, ADMIN, UNPAID, NOW);
    assert.equal(value.payment.isPaid, true);
    assert.equal(value.payment.status, 'paid');
    assert.equal(value.payment.paidDate, NOW);
    const charge = next.ledger.filter(
      (entry) => entry.orderId === UNPAID && entry.kind === 'charge'
    );
    assert.equal(charge.length, 1);
    assert.equal(charge[0].amount, value.payment.total);
    // State gốc không bị mutate (reducer thuần).
    assert.equal(
      state.ledger.filter((entry) => entry.orderId === UNPAID && entry.kind === 'charge').length,
      0
    );
  });

  test('idempotent: xác nhận lại không sinh ledger/quyền tải thứ hai', () => {
    const created = createDigitalOrder(
      createSeedState(),
      {
        productId: 'demo-product-01',
        quantity: 1,
        buyerId: 'demo-buyer',
        idempotencyKey: 'demo-test-charge-key',
      },
      NOW
    );
    const first = confirmPayment(created.state, ADMIN, created.value.id, NOW);
    const second = confirmPayment(first.state, ADMIN, created.value.id, NOW);
    assert.equal(
      second.state.ledger.filter((entry) => entry.orderId === created.value.id).length,
      1
    );
    assert.equal(
      second.state.entitlements.filter((entry) => entry.orderId === created.value.id).length,
      1
    );
  });

  test('guest cũng xác nhận được; vai trò buyer/seller bị chặn', () => {
    const state = createSeedState();
    assert.throws(
      () => confirmPayment(state, 'buyer', UNPAID, NOW),
      expectCode('forbidden')
    );
    assert.equal(confirmPayment(state, ADMIN, UNPAID, NOW).value.status, 'processing');
  });
});

describe('adminOrders — hoàn tiền mock', () => {
  test('hoàn toàn bộ: thu hồi quyền tải + ledger refund; bắt buộc lý do', () => {
    const state = createSeedState();
    assert.throws(() => refund(state, ADMIN, PAID_DIGITAL, '  ', NOW), expectCode('invalid'));
    const { state: next, value } = refund(state, ADMIN, PAID_DIGITAL, 'Khách đổi ý', NOW);
    assert.equal(value.status, 'cancelled');
    assert.equal(value.payment.status, 'refunded');
    assert.equal(value.payment.isPaid, false);
    assert.ok(
      next.entitlements
        .filter((entry) => entry.orderId === PAID_DIGITAL)
        .every((entry) => entry.revokedAt === NOW)
    );
    const refunds = next.ledger.filter(
      (entry) => entry.orderId === PAID_DIGITAL && entry.kind === 'refund'
    );
    assert.equal(refunds.length, 1);
    assert.equal(refunds[0].amount, 189000);
    // Quyền tải đã thu hồi ⇒ panel mock không còn liệt kê như "đã giao".
    assert.equal(detail(next, ADMIN, PAID_DIGITAL).files.length, 0);
  });

  test('idempotent: hoàn lần hai không nhân đôi ledger/quyền tải', () => {
    const first = refund(createSeedState(), ADMIN, PAID_DIGITAL, 'Lần một', NOW);
    const second = refund(first.state, ADMIN, PAID_DIGITAL, 'Lần hai', NOW);
    assert.equal(
      second.state.ledger.filter(
        (entry) => entry.orderId === PAID_DIGITAL && entry.kind === 'refund'
      ).length,
      1
    );
  });

  test('chỉ hoàn đơn đã trả; đơn chưa trả bị chặn', () => {
    assert.throws(
      () => refund(createSeedState(), ADMIN, UNPAID, 'Chưa trả', NOW),
      (error: unknown) => error instanceof Error
    );
  });
});

describe('adminOrders — phân bổ xưởng + A/B', () => {
  test('gán xưởng B cho đơn cần in; đơn xưởng A không đổi', () => {
    const state = createSeedState();
    const { value } = assignWorkshop(state, ADMIN, UNPAID, 'demo-workshop-b');
    assert.equal(value.assignedWorkshopId, 'demo-workshop-b');
    assert.equal(
      createSeedState().orders.find((order) => order.id === QC_ORDER)?.assignedWorkshopId,
      'demo-workshop-a'
    );
    assert.equal(counts({ ...state, orders: [value] })['unassigned-workshop'], 0);
  });

  test('cùng xưởng ⇒ idempotent; xưởng lạ/đơn tệp số/đơn terminal bị chặn', () => {
    const state = createSeedState();
    const assigned = assignWorkshop(state, ADMIN, UNPAID, 'demo-workshop-a').state;
    const again = assignWorkshop(assigned, ADMIN, UNPAID, 'demo-workshop-a');
    assert.equal(again.state, assigned);
    assert.throws(
      () => assignWorkshop(state, ADMIN, UNPAID, 'demo-workshop-x'),
      expectCode('invalid')
    );
    assert.throws(
      () => assignWorkshop(state, ADMIN, PAID_DIGITAL, 'demo-workshop-a'),
      expectCode('invalid')
    );
    assert.throws(
      () => assignWorkshop(state, ADMIN, 'demo-order-02', 'demo-workshop-a'),
      expectCode('conflict')
    );
  });

  test('danh sách trạm in là actor demo workshop; vai trò khác bị chặn', () => {
    const options = workshops(ADMIN);
    assert.deepEqual(
      options.map((option) => option.id),
      ['demo-workshop-a', 'demo-workshop-b']
    );
    assert.throws(() => workshops('designer'), expectCode('forbidden'));
  });
});

describe('adminOrders — chuyển nấc đọc ledger + QC (chỉ đọc)', () => {
  test('đơn chưa thu tiền không vào sản xuất; chặn nhảy nấc', () => {
    const state = createSeedState();
    const atStage2 = withOrder(state, UNPAID, { statusStageIndex: 2 });
    assert.throws(() => advanceStage(atStage2, ADMIN, UNPAID, 3, NOW), expectCode('conflict'));
    assert.throws(() => advanceStage(state, ADMIN, UNPAID, 2, NOW), expectCode('invalid'));
    const step = advanceStage(state, ADMIN, UNPAID, 1, NOW).value;
    assert.equal(step.status, 'processing');
    assert.equal(step.statusStageIndex, 1);
    // Lùi 1 nấc được (admin sửa sai), không đổi tiền.
    assert.equal(advanceStage(state, ADMIN, UNPAID, 0, NOW).value.statusStageIndex, 0);
  });

  test('cổng "đã trả" đọc mock ledger, không chỉ cờ payment', () => {
    const state = createSeedState();
    const paidByLedger = withOrder(state, UNPAID, {
      statusStageIndex: 2,
      payment: { ...state.orders.find((order) => order.id === UNPAID)!.payment, isPaid: false, status: 'unpaid' },
    });
    const withCharge: MarketplaceMockState = {
      ...paidByLedger,
      ledger: [
        ...paidByLedger.ledger,
        {
          id: 'demo-test-ledger-charge',
          orderId: UNPAID,
          party: 'buyer',
          kind: 'charge',
          amount: 415000,
          status: 'posted',
          idempotencyKey: 'demo-test-charge',
          createdAt: NOW,
        },
      ],
    };
    assert.equal(advanceStage(withCharge, ADMIN, UNPAID, 3, NOW).value.statusStageIndex, 3);
  });

  test('rời nấc QC cần QC gần nhất ĐẠT — admin chỉ đọc, không ghi', () => {
    const atQc = withOrder(createSeedState(), QC_ORDER, { statusStageIndex: 5 });
    const view = latestJob(atQc, ADMIN, QC_ORDER);
    assert.equal(view?.job.id, 'demo-job-02');
    assert.equal(view?.latestQc?.result, 'pass');
    assert.equal(advanceStage(atQc, ADMIN, QC_ORDER, 6, NOW).value.status, 'packaging');

    const noQc = { ...atQc, qcRecords: [] };
    assert.equal(latestJob(noQc, ADMIN, QC_ORDER)?.latestQc, null);
    assert.throws(() => advanceStage(noQc, ADMIN, QC_ORDER, 6, NOW), expectCode('conflict'));
  });
});

describe('adminOrders — chi tiết mock', () => {
  test('detail dựng từ state, ghi rõ DEMO + QC chỉ đọc, không đổi state', () => {
    const state = createSeedState();
    const snapshot = JSON.stringify(state);
    const result = detail(state, ADMIN, QC_ORDER);
    assert.equal(result.order.id, QC_ORDER);
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].lineTotal, 320000);
    assert.ok(result.warnings.some((line) => line.includes('DEMO')));
    assert.ok(result.warnings.some((line) => line.includes('QC/vận chuyển')));
    assert.equal(latestJob(state, ADMIN, QC_ORDER)?.latestQc?.result, 'pass');
    assert.equal(JSON.stringify(state), snapshot);
  });

  test('đơn không tồn tại ⇒ not_found; vai trò khác ⇒ forbidden', () => {
    const state = createSeedState();
    assert.throws(() => detail(state, ADMIN, 'demo-order-x'), expectCode('not_found'));
    assert.throws(() => detail(state, 'buyer', PAID_DIGITAL), expectCode('forbidden'));
  });
});

describe('adminOrders — module thuần, không DB/Supabase', () => {
  const stripComments = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  test('không Supabase/DB/React/storage/clock/random', () => {
    const source = stripComments(
      readFileSync(
        join(process.cwd(), 'src', 'backend', 'marketplace', 'mock', 'adminOrders.ts'),
        'utf8'
      )
    );
    assert.doesNotMatch(source, /from\s+['"][^'"]*(supabase|services)\//i);
    assert.doesNotMatch(source, /\b(dbService|OrderService)\s*\./);
    assert.doesNotMatch(source, /\bfetch\s*\(/);
    assert.doesNotMatch(source, /from\s+['"]react['"]/);
    assert.doesNotMatch(source, /sessionStorage|localStorage/);
    assert.doesNotMatch(source, /Date\.now|Math\.random/);
  });
});
