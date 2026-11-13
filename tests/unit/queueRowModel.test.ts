/**
 * Unit test — ma trận hàng đợi xưởng (W-01/W-14): nút nấc, nút hành động và cổng tệp in.
 *
 * Vì sao quan trọng: bảng desktop và card mobile cùng đọc `queueRowModel`; nếu một bề mặt tự suy
 * lại điều kiện khoá thì hai bên lệch nhau. Test chốt hợp đồng: chỉ tiến 1 nấc, nấc vào in chỉ mở
 * khi cổng tệp in đã xác minh, và lý do khoá thuộc đúng loại (thanh toán / tệp in / thứ tự nấc).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  queueFileGate,
  queueRowActions,
  queueStageButton,
  queueStageLockNote,
  type QueueOrderLike,
} from '../../src/frontend/components/workshop/settings/queueRowModel';
import type { PrintFileGate } from '../../src/lib/printFileReadiness';

const OPEN_GATE: PrintFileGate = { applicable: true, ready: true, reason: null, items: [], blocked: [] };
const CLOSED_GATE: PrintFileGate = {
  applicable: true,
  ready: false,
  reason: 'thiếu tệp in hợp lệ cho 1/1 dòng (Áo mẫu: tệp in chưa được máy chủ xác minh)',
  items: [],
  blocked: [],
};

function makeOrder(overrides: Partial<QueueOrderLike> = {}): QueueOrderLike {
  return {
    id: 'o-1',
    orderNumber: 'VC-0001',
    date: null,
    estimatedDelivery: '',
    status: 'in_production',
    statusStageIndex: 0,
    layerProgress: null,
    assignedPrinterId: null,
    paymentStatus: 'paid',
    customerName: null,
    customerPhone: null,
    customerAddress: null,
    customerNote: null,
    items: [
      {
        id: 'i-1',
        name: 'Áo mẫu',
        type: 'physical',
        quantity: 1,
        material: null,
        color: null,
        dimensions: null,
        resolution: null,
        infill: null,
        layerHeightMm: null,
        weightGrams: null,
        note: null,
        printFile: { source: 'custom_upload', path: 'print/u1/d1/a.stl' },
      },
    ],
    ...overrides,
  };
}

describe('queueStageButton — chỉ tiến một nấc, cổng tệp in chặn bước vào in', () => {
  test('nấc 0 đã trả tiền ⇒ nấc kế tiếp (1) mở', () => {
    const button = queueStageButton(makeOrder({ statusStageIndex: 0 }), 1, CLOSED_GATE);
    assert.equal(button.locked, false);
    assert.equal(button.lockKind, null);
    assert.match(button.title, /Đặt nấc 2\/8/);
  });

  test('nấc 2 đã trả tiền + cổng đóng ⇒ nấc 3 khoá với lý do tệp in', () => {
    const button = queueStageButton(makeOrder({ statusStageIndex: 2 }), 3, CLOSED_GATE);
    assert.equal(button.locked, true);
    assert.equal(button.lockKind, 'print-file');
    assert.match(button.title, /Chưa bắt đầu in được/);
    assert.match(button.title, /tệp in chưa được máy chủ xác minh/);
  });

  test('nấc 2 đã trả tiền + cổng mở ⇒ nấc 3 mở', () => {
    const button = queueStageButton(makeOrder({ statusStageIndex: 2 }), 3, OPEN_GATE);
    assert.equal(button.locked, false);
    assert.equal(button.lockKind, null);
    assert.equal(button.fileReady, true);
  });

  test('nấc 3 đã trả tiền ⇒ nấc 4 mở dù cổng tệp in đóng (không chặn lại đơn đã vào in)', () => {
    const button = queueStageButton(makeOrder({ statusStageIndex: 3 }), 4, CLOSED_GATE);
    assert.equal(button.locked, false);
    assert.equal(button.lockKind, null);
  });

  test('COD ⇒ khoá vì thanh toán, kể cả nấc kế tiếp hợp lệ', () => {
    const button = queueStageButton(makeOrder({ statusStageIndex: 0, paymentStatus: 'cod' }), 1, OPEN_GATE);
    assert.equal(button.locked, true);
    assert.equal(button.lockKind, 'payment');
    assert.match(button.title, /chưa được xác nhận thanh toán/);
  });

  test('refunded ⇒ khoá vì thanh toán', () => {
    const button = queueStageButton(
      makeOrder({ statusStageIndex: 1, paymentStatus: 'refunded' }),
      2,
      OPEN_GATE,
    );
    assert.equal(button.locked, true);
    assert.equal(button.lockKind, 'payment');
  });

  test('nhảy nấc / lùi nấc ⇒ khoá vì thứ tự, không phải vì tệp in', () => {
    const jump = queueStageButton(makeOrder({ statusStageIndex: 1 }), 3, OPEN_GATE);
    assert.equal(jump.locked, true);
    assert.equal(jump.lockKind, 'order');

    const rollback = queueStageButton(makeOrder({ statusStageIndex: 3 }), 2, OPEN_GATE);
    assert.equal(rollback.locked, true);
    assert.equal(rollback.lockKind, 'order');
  });

  test('queueStageLockNote trả đúng lý do ưu tiên: thanh toán trước, rồi tệp in', () => {
    const paidClosed = queueStageLockNote(
      makeOrder({ statusStageIndex: 2, paymentStatus: 'paid' }),
      CLOSED_GATE,
    );
    assert.equal(paidClosed?.kind, 'print-file');

    const codOpen = queueStageLockNote(
      makeOrder({ statusStageIndex: 0, paymentStatus: 'cod' }),
      OPEN_GATE,
    );
    assert.equal(codOpen?.kind, 'payment');

    const free = queueStageLockNote(
      makeOrder({ statusStageIndex: 6, paymentStatus: 'paid' }),
      OPEN_GATE,
    );
    assert.equal(free, null);
  });
});

describe('queueRowActions — 4 nút hành động', () => {
  test('nhận việc ở nấc 0/1 khi đã trả tiền', () => {
    assert.equal(queueRowActions(makeOrder({ statusStageIndex: 0 }), '').canAccept, true);
    assert.equal(queueRowActions(makeOrder({ statusStageIndex: 1 }), '').canAccept, true);
  });

  test('không nhận việc khi terminal / refunded / COD / đã qua nấc 1', () => {
    assert.equal(
      queueRowActions(makeOrder({ statusStageIndex: 0, status: 'completed' }), '').canAccept,
      false,
    );
    assert.equal(
      queueRowActions(makeOrder({ statusStageIndex: 0, paymentStatus: 'refunded' }), '').canAccept,
      false,
    );
    assert.equal(
      queueRowActions(makeOrder({ statusStageIndex: 0, paymentStatus: 'cod' }), '').canAccept,
      false,
    );
    assert.equal(queueRowActions(makeOrder({ statusStageIndex: 2 }), '').canAccept, false);
  });

  test('xác nhận hoàn thành chỉ mở ở nấc 7/8 (stageIndex 6) và đơn đã trả tiền', () => {
    assert.equal(queueRowActions(makeOrder({ statusStageIndex: 6 }), '').canConfirmDone, true);
    assert.equal(queueRowActions(makeOrder({ statusStageIndex: 5 }), '').canConfirmDone, false);
    assert.equal(queueRowActions(makeOrder({ statusStageIndex: 7 }), '').canConfirmDone, false);
    assert.equal(
      queueRowActions(makeOrder({ statusStageIndex: 6, paymentStatus: 'refunded' }), '')
        .canConfirmDone,
      false,
    );
  });

  test('đánh dấu đã giao chỉ ở nấc 8/8 và trạng thái shipping', () => {
    assert.equal(
      queueRowActions(makeOrder({ statusStageIndex: 7, status: 'shipping' }), '').canDeliver,
      true,
    );
    assert.equal(
      queueRowActions(makeOrder({ statusStageIndex: 6, status: 'shipping' }), '').canDeliver,
      false,
    );
    assert.equal(
      queueRowActions(makeOrder({ statusStageIndex: 7, status: 'in_production' }), '').canDeliver,
      false,
    );
  });

  test('đơn đang bận ⇒ mọi nút disabled, cờ terminal phản ánh trạng thái đơn', () => {
    const busy = queueRowActions(makeOrder({ statusStageIndex: 0, status: 'cancelled' }), 'o-1');
    assert.equal(busy.disabled, true);
    assert.equal(busy.terminal, true);
    assert.equal(queueRowActions(makeOrder({ statusStageIndex: 0 }), 'o-2').disabled, false);
  });
});

describe('queueFileGate — fail-closed, không nới cổng', () => {
  test('dòng cần in chưa có xác minh máy chủ ⇒ cổng đóng', () => {
    const gate = queueFileGate(makeOrder());
    assert.equal(gate.applicable, true);
    assert.equal(gate.ready, false);
    assert.ok(gate.reason);
  });

  test('đơn chỉ có dòng số (digital) ⇒ không áp cổng, không chặn nấc in', () => {
    const order = makeOrder({
      items: [
        {
          id: 'i-1',
          name: 'Tệp thiết kế',
          type: 'digital',
          quantity: 1,
          material: null,
          color: null,
          dimensions: null,
          resolution: null,
          infill: null,
          layerHeightMm: null,
          weightGrams: null,
          note: null,
          printFile: null,
        },
      ],
    });
    const gate = queueFileGate(order);
    assert.equal(gate.applicable, false);
    assert.equal(gate.ready, true);
    // Nấc kế tiếp mở; nhảy thẳng tới nấc in chỉ bị khoá vì thứ tự nấc, không phải vì tệp in.
    assert.equal(queueStageButton(order, 1, gate).locked, false);
    assert.equal(queueStageButton(order, 3, gate).lockKind, 'order');
  });
});
