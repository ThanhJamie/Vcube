/**
 * Unit test — mock designer sales/royalty/payout (Task M2-02).
 *
 * Vì sao quan trọng: demo tài chính chỉ được nói "đã trả" khi có sự kiện ledger. Nếu mock
 * suy "đã trả" từ số dư, hoặc để A thấy doanh thu của B, hoặc hoàn tiền không trừ doanh thu
 * thì demo dạy sai luật tiền của marketplace thật.
 *
 * Test thuần: không React, không DOM, không Supabase/Storage.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createMockPayout,
  listDesignerPayouts,
  listDesignerSales,
  MockLedgerError,
  PAYOUT_HOLD_HOURS,
  payoutSummary,
  type MockLedgerErrorCode,
} from '../../src/backend/marketplace/mock/ledger';
import {
  confirmPayment,
  createDigitalOrder,
  createSeedState,
  refund,
} from '../../src/backend/marketplace/mock/store';
import type { MarketplaceMockState } from '../../src/types/marketplaceMock';

const DESIGNER_A = 'demo-designer-a';
const DESIGNER_B = 'demo-designer-b';
const NOW = '2026-11-16T03:00:00.000Z';
const AFTER_HOLD = new Date(
  Date.parse(NOW) + (PAYOUT_HOLD_HOURS + 1) * 60 * 60 * 1000
).toISOString();

function expectCode(code: MockLedgerErrorCode) {
  return (error: unknown) => {
    assert.ok(error instanceof MockLedgerError, `phải là MockLedgerError, nhận: ${error}`);
    assert.equal(error.code, code);
    return true;
  };
}

/** Mua một sản phẩm digital bằng đơn demo đã thanh toán. */
function buyDigital(
  state: MarketplaceMockState,
  productId: string,
  idempotencyKey: string,
  now: string
): { state: MarketplaceMockState; orderId: string } {
  const created = createDigitalOrder(
    state,
    { productId, quantity: 1, buyerId: 'demo-buyer', idempotencyKey },
    now
  );
  const paid = confirmPayment(created.state, created.value.id, now);
  return { state: paid.state, orderId: paid.value.id };
}

describe('mockLedger — cô lập A/B', () => {
  test('A chỉ thấy dòng bán của A; B không thấy dòng nào của A', () => {
    const state = createSeedState();
    const salesA = listDesignerSales(state, DESIGNER_A, NOW);
    const salesB = listDesignerSales(state, DESIGNER_B, NOW);

    assert.equal(salesA.length, 1);
    assert.equal(salesA[0].orderId, 'demo-order-01');
    assert.equal(salesA[0].productId, 'demo-product-01');
    assert.deepEqual(salesB, [], 'đơn của B đã hoàn tiền nên không còn dòng bán');

    const soldB = buyDigital(state, 'demo-product-02', 'test-buy-b-0001', NOW);
    const afterB = listDesignerSales(soldB.state, DESIGNER_B, AFTER_HOLD);
    assert.equal(afterB.length, 1);
    assert.equal(afterB[0].productId, 'demo-product-02');
    assert.ok(
      listDesignerSales(soldB.state, DESIGNER_A, AFTER_HOLD).every(
        (sale) => sale.orderId !== soldB.orderId
      ),
      'A không được thấy đơn của B'
    );
  });

  test('designerId rỗng hoặc tác giả lạ ⇒ không có sale, tổng bằng 0', () => {
    const state = createSeedState();
    assert.deepEqual(listDesignerSales(state, '', NOW), []);
    assert.deepEqual(payoutSummary(state, 'demo-designer-khong-ton-tai', NOW), {
      pending: 0,
      available: 0,
      paid: 0,
    });
  });
});

describe('mockLedger — doanh thu & hoa hồng', () => {
  test('sale seed của A: lineTotal/royalty đúng, chưa payout nên chưa "đã trả"', () => {
    const state = createSeedState();
    const [sale] = listDesignerSales(state, DESIGNER_A, NOW);

    assert.equal(sale.lineTotal, 189000);
    assert.equal(sale.royaltyPercent, 15);
    assert.equal(sale.royaltyAmount, 28350);
    assert.notEqual(sale.status, 'paid');

    const summary = payoutSummary(state, DESIGNER_A, NOW);
    assert.deepEqual(summary, { pending: 0, available: 28350, paid: 0 });
    assert.deepEqual(listDesignerPayouts(state, DESIGNER_A), []);
  });

  test('đơn mới thanh toán nằm pending trong 24h, quá hạn thì thành available', () => {
    const sold = buyDigital(createSeedState(), 'demo-product-03', 'test-buy-a-0001', NOW);

    const fresh = payoutSummary(sold.state, DESIGNER_A, NOW);
    assert.equal(fresh.pending, 19350, '129000 × 15% còn trong cửa sổ giữ');
    assert.equal(fresh.available, 28350, 'chỉ sale seed đã quá 24h');

    const later = payoutSummary(sold.state, DESIGNER_A, AFTER_HOLD);
    assert.equal(later.pending, 0);
    assert.equal(later.available, 47700);
    assert.equal(later.paid, 0);
  });
});

describe('mockLedger — payout idempotent', () => {
  test('tạo payout ghi event cho từng dòng bán, chuyển available → paid', () => {
    const state = createSeedState();
    const before = state.ledger.length;
    const result = createMockPayout(state, DESIGNER_A, {
      idempotencyKey: 'test-payout-0001',
      now: NOW,
    });

    assert.equal(result.value.amount, 28350);
    assert.equal(result.value.orderIds.length, 1);
    assert.equal(result.state.ledger.length, before + 1);
    const event = result.state.ledger.find((entry) => entry.id === result.value.entryIds[0]);
    assert.ok(event);
    assert.equal(event.party, 'designer');
    assert.equal(event.kind, 'payout');
    assert.equal(event.orderId, 'demo-order-01');
    assert.equal(event.amount, 28350);

    assert.deepEqual(payoutSummary(result.state, DESIGNER_A, NOW), {
      pending: 0,
      available: 0,
      paid: 28350,
    });
    assert.equal(listDesignerSales(result.state, DESIGNER_A, NOW)[0].status, 'paid');
    assert.equal(listDesignerPayouts(result.state, DESIGNER_A).length, 1);
  });

  test('gọi lại cùng idempotencyKey không nhân đôi event hay số tiền', () => {
    const first = createMockPayout(createSeedState(), DESIGNER_A, {
      idempotencyKey: 'test-payout-0002',
      now: NOW,
    });
    const second = createMockPayout(first.state, DESIGNER_A, {
      idempotencyKey: 'test-payout-0002',
      now: NOW,
    });

    assert.deepEqual(second.value, first.value);
    assert.equal(second.state.ledger.length, first.state.ledger.length);
    assert.equal(payoutSummary(second.state, DESIGNER_A, NOW).paid, 28350);
    assert.equal(listDesignerPayouts(second.state, DESIGNER_A).length, 1);
  });

  test('hết balance ⇒ nothing_available (không tạo "đã trả" khống)', () => {
    const paid = createMockPayout(createSeedState(), DESIGNER_A, {
      idempotencyKey: 'test-payout-0003',
      now: NOW,
    });

    assert.throws(
      () =>
        createMockPayout(paid.state, DESIGNER_A, {
          idempotencyKey: 'test-payout-0004',
          now: NOW,
        }),
      expectCode('nothing_available')
    );
    assert.equal(paid.state.ledger.filter((entry) => entry.kind === 'payout').length, 1);
  });

  test('payout của A không xuất hiện trong sổ của B', () => {
    const paidA = createMockPayout(createSeedState(), DESIGNER_A, {
      idempotencyKey: 'test-payout-0005',
      now: NOW,
    });

    assert.deepEqual(payoutSummary(paidA.state, DESIGNER_B, NOW), {
      pending: 0,
      available: 0,
      paid: 0,
    });
    assert.deepEqual(listDesignerPayouts(paidA.state, DESIGNER_B), []);
  });

  test('idempotencyKey quá ngắn ⇒ lỗi invalid có type', () => {
    assert.throws(
      () => createMockPayout(createSeedState(), DESIGNER_A, { idempotencyKey: 'abc', now: NOW }),
      expectCode('invalid')
    );
  });
});

describe('mockLedger — hoàn tiền điều chỉnh doanh thu', () => {
  test('hoàn tiền một đơn làm giảm đúng phần royalty của đơn đó', () => {
    const sold = buyDigital(createSeedState(), 'demo-product-03', 'test-buy-a-0002', NOW);
    assert.equal(payoutSummary(sold.state, DESIGNER_A, AFTER_HOLD).available, 47700);

    const refunded = refund(sold.state, sold.orderId, 'demo hoàn tiền', AFTER_HOLD);
    const summary = payoutSummary(refunded.state, DESIGNER_A, AFTER_HOLD);
    assert.deepEqual(summary, { pending: 0, available: 28350, paid: 0 });
    assert.ok(
      listDesignerSales(refunded.state, DESIGNER_A, AFTER_HOLD).every(
        (sale) => sale.orderId !== sold.orderId
      )
    );
  });

  test('hoàn tiền sale seed ⇒ A không còn doanh thu lẫn payout khả dụng', () => {
    const refunded = refund(createSeedState(), 'demo-order-01', 'demo hoàn tiền', NOW);
    assert.deepEqual(payoutSummary(refunded.state, DESIGNER_A, NOW), {
      pending: 0,
      available: 0,
      paid: 0,
    });
  });
});
