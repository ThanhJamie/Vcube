import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAtomicOrderEnabled, LegacyOrderGateway, OrderGatewayError } from '../../src/backend/services/orderGateway';

test('mac dinh la atomic khi khong co bien', () => {
  assert.equal(isAtomicOrderEnabled({}), true);
  assert.equal(isAtomicOrderEnabled(undefined), true);
});

test('chi tat khi gia tri dung bang "false"', () => {
  assert.equal(isAtomicOrderEnabled({ VITE_ATOMIC_ORDER: 'false' }), false);
  assert.equal(isAtomicOrderEnabled({ VITE_ATOMIC_ORDER: 'true' }), true);
  assert.equal(isAtomicOrderEnabled({ VITE_ATOMIC_ORDER: '0' }), true);
  assert.equal(isAtomicOrderEnabled({ VITE_ATOMIC_ORDER: '' }), true);
});

test('duong cu tu choi tao don khi thieu khoa idempotency', async () => {
  await assert.rejects(new LegacyOrderGateway().createOrder({} as never), OrderGatewayError);
});
