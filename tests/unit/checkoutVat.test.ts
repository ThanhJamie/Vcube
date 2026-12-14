/**
 * COM-1 — không được đặt đơn khi chưa biết tỉ lệ VAT (đơn thiếu thuế không sửa được).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveCheckoutVat } from '../../src/frontend/lib/checkoutVat';

test('dang tai cau hinh VAT thi chua duoc dat don', () => {
  assert.deepEqual(resolveCheckoutVat({ data: null, loading: true, error: null }), { status: 'pending', rate: null });
});

test('tai loi thi khoa, khong coi la "khong tinh VAT"', () => {
  assert.equal(resolveCheckoutVat({ data: null, loading: false, error: 'mat mang' }).status, 'error');
  // Store khac bao thay doi co the bat lai `loading` trong khi loi van con.
  assert.equal(resolveCheckoutVat({ data: null, loading: true, error: 'mat mang' }).status, 'error');
});

test('tai thanh cong ma khong co ti le la hop le', () => {
  assert.deepEqual(resolveCheckoutVat({ data: null, loading: false, error: null }), { status: 'ready', rate: null });
  assert.deepEqual(resolveCheckoutVat({ data: { vatPercent: null }, loading: false, error: null }), { status: 'ready', rate: null });
});

test('co du lieu thi dung ti le, ke ca khi con loi cu', () => {
  assert.deepEqual(resolveCheckoutVat({ data: { vatPercent: 8 }, loading: false, error: 'cu' }), { status: 'ready', rate: 0.08 });
});

test('thu lai thanh cong mo khoa bang ti le vua doc', () => {
  const failed = { data: null, loading: false, error: 'mat mang' };
  assert.deepEqual(resolveCheckoutVat(failed, { data: { vatPercent: 8 } }), { status: 'ready', rate: 0.08 });
  assert.deepEqual(resolveCheckoutVat(failed, { data: null }), { status: 'ready', rate: null });
});

test('du lieu moi tu realtime thang ket qua thu lai', () => {
  const live = { data: { vatPercent: 10 }, loading: false, error: null };
  assert.equal(resolveCheckoutVat(live, { data: { vatPercent: 8 } }).rate, 0.1);
});
