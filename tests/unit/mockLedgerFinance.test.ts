/**
 * Unit test — mock finance/ledger/refund/payout (Task M4-03).
 *
 * Vì sao quan trọng: admin/designer demo chỉ được thấy tiền đã thu/đã chi khi mock ledger có
 * bút toán tương ứng. Hoàn tiền phải GHI THÊM bút toán (append-only) và điều chỉnh đúng từng
 * dòng; hoàn một phần, đơn trộn kênh, và đơn "tự khai đã trả" không có bút toán thu đều bị khoá.
 * Payout phải idempotent theo idempotencyKey — cùng key = đúng một sự kiện.
 *
 * Test thuần: không React, không DOM, không Supabase/Storage.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import type { Order } from '../../src/types';
import type {
  LedgerEntry,
  MarketplaceMockState,
  MockEntitlement,
} from '../../src/types/marketplaceMock';
import {
  createMockPayout,
  designerLedgerFinance,
  fullRefundGate,
  payoutSummary,
  PAYOUT_HOLD_HOURS,
  summarizeOrderLedger,
} from '../../src/backend/marketplace/mock/ledger';
import { createSeedState, refund } from '../../src/backend/marketplace/mock/store';

const NOW = '2026-11-16T03:00:00.000Z';
const AFTER_HOLD = new Date(
  Date.parse(NOW) + (PAYOUT_HOLD_HOURS + 1) * 60 * 60 * 1000
).toISOString();
const DESIGNER_A = 'demo-designer-a';
const DESIGNER_B = 'demo-designer-b';
const ORDER_ID = 'demo-order-multi';

/** Đơn 2 dòng digital của 2 tác giả khác nhau — cần để chứng minh refund điều chỉnh TỪNG dòng. */
function multiOrder(): Order {
  return {
    id: ORDER_ID,
    orderNumber: 'DEMO-ORD-MULTI',
    date: NOW,
    estimatedDelivery: '',
    status: 'processing',
    statusStageIndex: 1,
    customerType: 'registered',
    assignedWorkshopId: null,
    items: [
      {
        id: 'line-a',
        name: '[DEMO] A',
        designer: '[DEMO] Studio A',
        designerId: DESIGNER_A,
        type: 'digital',
        image: '',
        price: 100000,
        quantity: 1,
        productId: 'demo-product-01',
        license: 'Standard',
        version: 'v1-demo',
      },
      {
        id: 'line-b',
        name: '[DEMO] B',
        designer: '[DEMO] Studio B',
        designerId: DESIGNER_B,
        type: 'digital',
        image: '',
        price: 50000,
        quantity: 1,
        productId: 'demo-product-02',
        license: 'Commercial',
        version: 'v1-demo',
      },
    ],
    shippingAddress: { fullName: '', phone: '', address: '', city: '', district: '' },
    carrier: { name: '', trackingCode: '' },
    payment: {
      method: 'demo',
      paidDate: NOW,
      subtotalPhysical: 0,
      subtotalDigital: 150000,
      shippingFee: 0,
      discount: 0,
      tax: 0,
      total: 150000,
      isPaid: true,
      status: 'paid',
    },
  };
}

function chargeEntry(orderId = ORDER_ID): LedgerEntry {
  return {
    id: 'demo-ledger-charge-multi',
    orderId,
    party: 'buyer',
    kind: 'charge',
    amount: 150000,
    status: 'posted',
    idempotencyKey: 'demo-idem-charge-multi',
    createdAt: NOW,
  };
}

function entitlement(id: string, productId: string): MockEntitlement {
  return {
    id,
    orderId: ORDER_ID,
    buyerId: 'demo-buyer',
    productId,
    assetId: `demo-asset-${productId}`,
    license: 'Personal',
    version: 'v1-demo',
    maxDownloads: 3,
    downloadsCount: 0,
    revokedAt: null,
    createdAt: NOW,
  };
}

function baseState(): MarketplaceMockState {
  return {
    ...createSeedState(),
    orders: [multiOrder()],
    entitlements: [entitlement('demo-ent-a', 'demo-product-01'), entitlement('demo-ent-b', 'demo-product-02')],
    ledger: [chargeEntry()],
  };
}

function financeOf(state: MarketplaceMockState) {
  return summarizeOrderLedger(state.orders[0], state.ledger);
}

describe('mockLedgerFinance — ledger append-only & chia bút toán theo dòng', () => {
  test('charge cấp đơn được chia theo thành tiền từng dòng, tổng dòng khớp bút toán', () => {
    const finance = financeOf(baseState());
    assert.equal(finance.postedCharge, 150000);
    assert.equal(finance.postedRefund, 0);
    assert.equal(finance.netCollected, 150000);
    assert.equal(finance.payoutPaid, 0);
    assert.deepEqual(finance.lines.map((line) => line.charge), [100000, 50000]);
    assert.deepEqual(finance.lines.map((line) => line.lineTotal), [100000, 50000]);
    assert.equal(
      finance.lines.reduce((total, line) => total + line.charge, 0),
      finance.postedCharge
    );
  });

  test('refund GHI THÊM bút toán (charge bất biến); replay không nhân đôi', () => {
    const state = baseState();
    const before = state.ledger[0];
    const first = refund(state, ORDER_ID, 'demo hoàn toàn bộ', NOW);

    assert.equal(first.value.payment.status, 'refunded');
    assert.equal(first.state.ledger.length, state.ledger.length + 1, 'chỉ thêm 1 bút toán refund');
    assert.deepEqual(
      first.state.ledger.find((entry) => entry.id === before.id),
      before,
      'bút toán charge cũ không bị sửa'
    );
    const refundEntry = first.state.ledger[first.state.ledger.length - 1];
    assert.equal(refundEntry.kind, 'refund');
    assert.equal(refundEntry.amount, 150000);
    assert.equal(refundEntry.party, 'buyer');

    const again = refund(first.state, ORDER_ID, 'demo hoàn toàn bộ', NOW);
    assert.equal(again.state.ledger.length, first.state.ledger.length, 'replay không ghi thêm');

    const finance = summarizeOrderLedger(again.value, again.state.ledger);
    assert.deepEqual(finance.lines.map((line) => line.refund), [100000, 50000]);
    assert.equal(finance.netCollected, 0);
  });

  test('hoàn toàn bộ thu hồi quyền tải và trừ đúng royalty từng dòng', () => {
    const result = refund(baseState(), ORDER_ID, 'demo hoàn toàn bộ', NOW);
    assert.ok(
      result.state.entitlements.every((item) => item.revokedAt === NOW),
      'mọi quyền tải của đơn bị thu hồi'
    );

    const a = designerLedgerFinance(result.state, DESIGNER_A);
    const b = designerLedgerFinance(result.state, DESIGNER_B);
    assert.equal(a.refundedLines, 1);
    assert.equal(a.refundedRoyalty, 15000);
    assert.equal(b.refundedLines, 1);
    assert.equal(b.refundedRoyalty, 6000);
    assert.deepEqual(payoutSummary(result.state, DESIGNER_A, AFTER_HOLD), {
      pending: 0,
      available: 0,
      paid: 0,
    });
  });
});

describe('mockLedgerFinance — fullRefundGate (full-only, một kênh)', () => {
  test('đơn đã trả + có bút toán thu ⇒ cho hoàn toàn bộ đúng tổng đơn', () => {
    const state = baseState();
    const decision = fullRefundGate(state.orders[0], financeOf(state));
    assert.equal(decision.allowed, true);
    assert.equal(decision.code, null);
    assert.equal(decision.amount, 150000);
  });

  test('hoàn một phần bị khoá (partial)', () => {
    const state = baseState();
    const decision = fullRefundGate(state.orders[0], financeOf(state), 50000);
    assert.equal(decision.allowed, false);
    assert.equal(decision.code, 'partial');
  });

  test('đơn trộn in + tệp số bị khoá (mixed_channel)', () => {
    const state = baseState();
    const mixed: Order = {
      ...state.orders[0],
      items: [
        ...state.orders[0].items,
        {
          id: 'line-print',
          name: '[DEMO] In',
          designer: '[DEMO] Xưởng in A',
          type: 'physical',
          image: '',
          price: 50000,
          quantity: 1,
          productId: 'demo-product-04',
        },
      ],
    };
    const decision = fullRefundGate(mixed, summarizeOrderLedger(mixed, state.ledger));
    assert.equal(decision.allowed, false);
    assert.equal(decision.code, 'mixed_channel');
  });

  test('đơn chưa trả bị khoá (not_paid)', () => {
    const state = baseState();
    const unpaid: Order = {
      ...state.orders[0],
      payment: { ...state.orders[0].payment, isPaid: false, status: 'unpaid' },
    };
    const decision = fullRefundGate(unpaid, summarizeOrderLedger(unpaid, state.ledger));
    assert.equal(decision.allowed, false);
    assert.equal(decision.code, 'not_paid');
  });

  test('đơn "đã trả" không có bút toán thu bị khoá (no_charge) — không hoàn khống', () => {
    const order = multiOrder();
    const decision = fullRefundGate(order, summarizeOrderLedger(order, []));
    assert.equal(decision.allowed, false);
    assert.equal(decision.code, 'no_charge');
  });

  test('đơn đã hoàn rồi bị khoá (already_refunded); tổng 0 bị khoá (invalid)', () => {
    const refunded = refund(baseState(), ORDER_ID, 'demo', NOW);
    const again = fullRefundGate(refunded.value, summarizeOrderLedger(refunded.value, refunded.state.ledger));
    assert.equal(again.allowed, false);
    assert.equal(again.code, 'already_refunded');

    const zero: Order = {
      ...multiOrder(),
      payment: { ...multiOrder().payment, total: 0 },
    };
    const invalid = fullRefundGate(zero, summarizeOrderLedger(zero, [chargeEntry()]));
    assert.equal(invalid.allowed, false);
    assert.equal(invalid.code, 'invalid');
  });
});

describe('mockLedgerFinance — payout idempotent & "đã trả" chỉ từ ledger', () => {
  test('cùng idempotencyKey ⇒ đúng một sự kiện payout, tổng khớp cột "Đã trả"', () => {
    const state = baseState();
    const first = createMockPayout(state, DESIGNER_A, {
      idempotencyKey: 'test-finance-payout-01',
      now: AFTER_HOLD,
    });
    assert.equal(first.value.amount, 15000);
    assert.equal(first.state.ledger.filter((entry) => entry.kind === 'payout').length, 1);

    const replay = createMockPayout(first.state, DESIGNER_A, {
      idempotencyKey: 'test-finance-payout-01',
      now: AFTER_HOLD,
    });
    assert.deepEqual(replay.value, first.value);
    assert.equal(replay.state.ledger.filter((entry) => entry.kind === 'payout').length, 1);

    const ledger = designerLedgerFinance(first.state, DESIGNER_A);
    assert.equal(ledger.payoutEvents, 1);
    assert.equal(ledger.payoutTotal, 15000);
    assert.equal(payoutSummary(first.state, DESIGNER_A, AFTER_HOLD).paid, 15000);

    const order = first.state.orders[0];
    assert.equal(summarizeOrderLedger(order, first.state.ledger).payoutPaid, 15000);
  });

  test('chưa có sự kiện payout ⇒ chưa "đã trả" (không suy từ số dư)', () => {
    const state = baseState();
    const summary = payoutSummary(state, DESIGNER_A, AFTER_HOLD);
    assert.equal(summary.available, 15000);
    assert.equal(summary.paid, 0);
    const ledger = designerLedgerFinance(state, DESIGNER_A);
    assert.equal(ledger.payoutEvents, 0);
    assert.equal(ledger.payoutTotal, 0);
  });

  test('refund sau payout: tổng đã trả trong ledger giữ nguyên (mock không clawback)', () => {
    const paid = createMockPayout(baseState(), DESIGNER_A, {
      idempotencyKey: 'test-finance-payout-02',
      now: AFTER_HOLD,
    });
    const refunded = refund(paid.state, ORDER_ID, 'demo hoàn sau payout', AFTER_HOLD);

    const ledger = designerLedgerFinance(refunded.state, DESIGNER_A);
    assert.equal(ledger.payoutEvents, 1);
    assert.equal(ledger.payoutTotal, 15000, 'ledger append-only: không xoá/sửa payout cũ');
    assert.equal(ledger.refundedRoyalty, 15000);
    assert.equal(
      payoutSummary(refunded.state, DESIGNER_A, AFTER_HOLD).paid,
      0,
      'dòng bán bị loại khỏi tổng "đã trả"'
    );
  });

  test('payout của A không lẫn sang sổ B', () => {
    const paid = createMockPayout(baseState(), DESIGNER_A, {
      idempotencyKey: 'test-finance-payout-03',
      now: AFTER_HOLD,
    });
    const b = designerLedgerFinance(paid.state, DESIGNER_B);
    assert.equal(b.payoutEvents, 0);
    assert.equal(b.payoutTotal, 0);
    assert.equal(payoutSummary(paid.state, DESIGNER_B, AFTER_HOLD).paid, 0);
  });
});
