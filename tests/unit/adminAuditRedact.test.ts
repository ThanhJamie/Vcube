/**
 * Unit test — `redactAudit` (modal chi tiết nhật ký cấu hình).
 *
 * Vì sao quan trọng: `setting_audit` chứa cả số tài khoản, MST, token; modal từng in JSON
 * thô nên bí mật hiện nguyên văn trên màn admin.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { redactAudit } from '../../src/frontend/components/admin/AdminAuditLogPanel';

describe('redactAudit', () => {
  test('ẩn key nhạy cảm ở cấp 1 và 1 cấp lồng, giữ key thường', () => {
    const { value, hidden } = redactAudit({
      bank_account: '0123',
      note: 'giao hàng',
      legal: { tax_id: '0312345678', company: 'Laytr1x' },
    });
    assert.equal(hidden, 2);
    assert.deepEqual(value, {
      bank_account: '••• đã ẩn',
      note: 'giao hàng',
      legal: { tax_id: '••• đã ẩn', company: 'Laytr1x' },
    });
  });

  test('không phải object ⇒ giữ nguyên, 0 ẩn', () => {
    assert.deepEqual(redactAudit('plain'), { value: 'plain', hidden: 0 });
    assert.deepEqual(redactAudit(null), { value: null, hidden: 0 });
  });
});
