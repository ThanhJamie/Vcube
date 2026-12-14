import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPubliclyVisible, selectVisibleProducts } from '../../src/frontend/lib/storefrontVisibility';
import { rowToProduct } from '../../src/backend/supabase/mappers';

test('chi published moi hien cho khach', () => {
  assert.equal(isPubliclyVisible({ status: 'published' }), true);
  assert.equal(isPubliclyVisible({ status: 'draft' }), false);
  assert.equal(isPubliclyVisible({ status: 'under review' }), false);
});

test('thieu status KHONG duoc mac dinh la published', () => {
  assert.equal(isPubliclyVisible({ status: undefined }), false);
  assert.equal(isPubliclyVisible(rowToProduct({ id: 'p1' })), false);
});

test('admin thay tat ca, khach chi thay published', () => {
  const rows = [{ status: 'published' }, { status: 'draft' }];
  assert.equal(selectVisibleProducts(rows, { isAdmin: false }).length, 1);
  assert.equal(selectVisibleProducts(rows, { isAdmin: true }).length, 2);
});
