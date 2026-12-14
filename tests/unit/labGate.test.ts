/** WS-1 — cổng `/lab`: xưởng bị tạm ngưng KHÔNG được vào bảng điều khiển. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLabGate } from '../../src/frontend/components/workshop/labGate';

const rows = (...statuses: string[]) => statuses.map((verifiedStatus) => ({ verifiedStatus }));

test('Suspended: màn tạm ngưng', () => {
  assert.equal(resolveLabGate(rows('Suspended')), 'suspended');
});

test('một hồ sơ trùng bị Suspended cũng khoá tài khoản', () => {
  assert.equal(resolveLabGate(rows('Verified', 'Suspended')), 'suspended');
  assert.equal(resolveLabGate(rows('Pending', 'Suspended')), 'suspended');
});

test('chưa có hồ sơ hoặc Pending: onboarding', () => {
  assert.equal(resolveLabGate(rows()), 'onboarding');
  assert.equal(resolveLabGate(rows('Pending')), 'onboarding');
});

test('Verified: vào bảng điều khiển', () => {
  assert.equal(resolveLabGate(rows('Verified')), 'ready');
});
