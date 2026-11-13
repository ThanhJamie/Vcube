/**
 * Unit test — A-9: map RPC `refund_order` → `RefundOrderResult`.
 *
 * VÌ SAO: `refundOrder` báo "đã hoàn tiền" dựa HOÀN TOÀN vào shape dòng RPC trả về. RPC đổi
 * tên cột / trả object / thiếu `refund_id` mà không ai test ⇒ UI báo hoàn tiền giả.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mapRefundRpcRow } from '../../src/backend/services/orderRefundResult';

describe('mapRefundRpcRow — dòng RPC hợp lệ', () => {
  test('mảng 1 dòng → success + id/amount/files', () => {
    const out = mapRefundRpcRow([{ refund_id: 'r-1', amount: 250000, revoked_files: 2 }]);
    assert.equal(out.success, true);
    assert.equal(out.refundId, 'r-1');
    assert.equal(out.amount, 250000);
    assert.equal(out.revokedFiles, 2);
    assert.equal(out.error, undefined);
  });

  test('object đơn (không bọc mảng) cũng nhận', () => {
    const out = mapRefundRpcRow({ refund_id: 42, amount: '1000', revoked_files: '3' });
    assert.equal(out.success, true);
    assert.equal(out.refundId, '42');
    assert.equal(out.amount, 1000);
    assert.equal(out.revokedFiles, 3);
  });

  test('amount dạng chuỗi số vẫn nhận; amount thiếu ⇒ undefined', () => {
    assert.equal(mapRefundRpcRow([{ refund_id: 'r', amount: '19.5' }]).amount, 19.5);
    const noAmount = mapRefundRpcRow([{ refund_id: 'r' }]);
    assert.equal(noAmount.success, true);
    assert.equal(noAmount.amount, undefined);
    assert.equal(mapRefundRpcRow([{ refund_id: 'r', amount: null }]).amount, undefined);
    assert.equal(mapRefundRpcRow([{ refund_id: 'r', amount: 'abc' }]).amount, undefined);
  });

  test('revoked_files thiếu/0 ⇒ 0, không undefined', () => {
    assert.equal(mapRefundRpcRow([{ refund_id: 'r' }]).revokedFiles, 0);
    assert.equal(mapRefundRpcRow([{ refund_id: 'r', revoked_files: 0 }]).revokedFiles, 0);
    assert.equal(mapRefundRpcRow([{ refund_id: 'r', revoked_files: null }]).revokedFiles, 0);
  });
});

describe('mapRefundRpcRow — KHÔNG báo thành công giả', () => {
  const expected = 'Máy chủ không trả về bản ghi hoàn tiền — chưa thể xác nhận đã hoàn.';

  test('null / undefined / mảng rỗng ⇒ success:false', () => {
    for (const data of [null, undefined, [], [null]]) {
      const out = mapRefundRpcRow(data);
      assert.equal(out.success, false, `data=${JSON.stringify(data)}`);
      assert.equal(out.error, expected);
      assert.equal(out.refundId, undefined);
    }
  });

  test('thiếu refund_id hoặc refund_id null ⇒ success:false', () => {
    for (const row of [{}, { refund_id: null }, { refund_id: undefined, amount: 10 }]) {
      const out = mapRefundRpcRow([row]);
      assert.equal(out.success, false);
      assert.equal(out.error, expected);
    }
  });

  test('success:false không mang amount/refundId dù row có amount', () => {
    const out = mapRefundRpcRow([{ amount: 500000, revoked_files: 4 }]);
    assert.equal(out.success, false);
    assert.equal(out.amount, undefined);
    assert.equal(out.refundId, undefined);
  });
});
