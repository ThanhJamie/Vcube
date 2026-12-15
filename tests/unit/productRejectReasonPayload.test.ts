/** `reject_reason` chỉ được ghi khi `Product.rejectReason` được truyền rõ ràng (undefined = giữ nguyên). */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildProductRowPayload } from '../../src/backend/supabase/database';
import type { Product } from '../../src/types';

const base = { id: 'p1', name: 'A', category: 'x', status: 'draft' } as unknown as Product;

describe('buildProductRowPayload — reject_reason', () => {
  test('không truyền ⇒ không có khoá (không xoá lý do đã lưu)', () => {
    assert.equal('reject_reason' in buildProductRowPayload(base), false);
  });
  test('chuỗi ⇒ ghi, cắt 500 ký tự', () => {
    assert.equal(buildProductRowPayload({ ...base, rejectReason: 'Ảnh mờ' }).reject_reason, 'Ảnh mờ');
    assert.equal(String(buildProductRowPayload({ ...base, rejectReason: 'a'.repeat(600) }).reject_reason).length, 500);
  });
  test('null ⇒ xoá', () => {
    assert.equal(buildProductRowPayload({ ...base, rejectReason: null }).reject_reason, null);
  });
});
