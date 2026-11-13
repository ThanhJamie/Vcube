/**
 * Unit test — biên "bước vào in" + lưu tiến độ lớp (P1-1/P1-5/P2-3 sau review J).
 *
 * Vì sao quan trọng: `PrintJobDetail` từng báo "cổng đang đóng/không được bắt đầu in" cho cả
 * đơn đã ở nấc 5–7; `handleSaveLayerProgress` từng ghi nấc 4 mặc định khi đơn chưa có nấc.
 * Hai helper dưới đây là nguồn duy nhất cho biên nấc in trong UI.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  canSaveLayerProgress,
  canStartPrinting,
  canStartProduction,
  isPaidPayment,
} from '../../src/frontend/lib/productionRules';
import {
  blocksEnteringPrinting,
  evaluatePrintFileGate,
  printFileGateAppliesTo,
} from '../../src/lib/printFileReadiness';

describe('printFileGateAppliesTo — chỉ áp cho bước vào sản xuất', () => {
  test('chưa có nấc hoặc nấc < 3 ⇒ áp cổng', () => {
    assert.equal(printFileGateAppliesTo(null), true);
    assert.equal(printFileGateAppliesTo(undefined), true);
    assert.equal(printFileGateAppliesTo(0), true);
    assert.equal(printFileGateAppliesTo(2), true);
  });

  test('đã ở nấc in trở lên ⇒ không chặn lại', () => {
    assert.equal(printFileGateAppliesTo(3), false);
    assert.equal(printFileGateAppliesTo(7), false);
  });
});

describe('canSaveLayerProgress — không ghi nấc mặc định', () => {
  test('đơn chưa có nấc ⇒ không lưu %', () => {
    assert.equal(canSaveLayerProgress(null), false);
    assert.equal(canSaveLayerProgress(undefined), false);
  });

  test('nấc hợp lệ 0–7 ⇒ cho lưu %', () => {
    for (const stage of [0, 1, 2, 3, 7]) assert.equal(canSaveLayerProgress(stage), true, `nấc ${stage}`);
  });

  test('giá trị ngoài 0–7 hoặc không nguyên ⇒ từ chối', () => {
    for (const bad of [-1, 8, 1.5, Number.NaN]) {
      assert.equal(canSaveLayerProgress(bad), false, String(bad));
    }
  });
});

describe('isPaidPayment — refunded thắng mọi cờ isPaid còn sót', () => {
  test('payment_status=refunded ⇒ KHÔNG coi là đã trả, kể cả isPaid=true', () => {
    assert.equal(isPaidPayment({ paymentStatus: 'refunded', isPaid: true }), false);
    assert.equal(isPaidPayment({ payment: { status: 'refunded', isPaid: true } }), false);
    assert.equal(canStartProduction({ paymentStatus: 'refunded', isPaid: true }), false);
  });

  test('paid/awaiting vẫn đúng nhánh cũ; COD KHÔNG qua cổng sản xuất (D4)', () => {
    assert.equal(isPaidPayment({ paymentStatus: 'paid' }), true);
    assert.equal(isPaidPayment({ paymentStatus: 'awaiting_payment', isPaid: true }), true);
    assert.equal(isPaidPayment({ paymentStatus: 'unpaid' }), false);
    assert.equal(isPaidPayment({ paymentStatus: 'cod', isPaid: false }), false);
    assert.equal(canStartProduction({ paymentStatus: 'cod', isPaid: false }), false);
  });
});

describe('blocksEnteringPrinting — dùng chung biên nấc', () => {
  const closed = evaluatePrintFileGate([{ id: 'i1', name: 'Trục', type: 'physical' }]);

  test('2→3 khi cổng đóng ⇒ chặn', () => {
    assert.equal(blocksEnteringPrinting(2, 3, closed), true);
  });

  test('0→1 hoặc đã trong sản xuất ⇒ không áp cổng vào', () => {
    assert.equal(blocksEnteringPrinting(0, 1, closed), false);
    assert.equal(blocksEnteringPrinting(3, 4, closed), false);
  });

  test('cổng mở ⇒ không chặn', () => {
    const open = evaluatePrintFileGate(
      [{ id: 'i1', name: 'Trục', type: 'physical', printFile: { source: 'catalog_product', productId: 'p1' } }],
      { verifiedCatalogProductIds: ['p1'] },
    );
    assert.equal(blocksEnteringPrinting(2, 3, open), false);
  });
});

describe('canStartPrinting — không nhận path/productId làm bằng chứng', () => {
  test('path client khai (kể cả verifiedAt) vẫn đóng', () => {
    const items = [{
      id: 'i1',
      name: 'Trục',
      type: 'physical',
      printFile: { source: 'custom_upload' as const, path: 'print/uid/draft/a.stl', verifiedAt: '2026-11-11T00:00:00Z' },
    }];
    assert.equal(canStartPrinting(items), false);
  });

  test('catalog chỉ productId vẫn đóng', () => {
    assert.equal(
      canStartPrinting([{ id: 'i1', name: 'Mẫu', type: 'physical', printFile: { source: 'catalog_product' as const, productId: 'p1' } }]),
      false,
    );
  });

  test('digital-only không phải việc in', () => {
    assert.equal(canStartPrinting([{ id: 'd1', name: 'Tệp CAD', type: 'digital' }]), true);
  });

  test('đơn rỗng hoặc thiếu tệp ⇒ đóng', () => {
    assert.equal(canStartPrinting([]), false);
    assert.equal(canStartPrinting([{ id: 'i1', name: 'Trục', type: 'physical' }]), false);
  });
});
