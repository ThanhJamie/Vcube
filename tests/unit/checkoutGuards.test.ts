/**
 * COM-1/COM-2 — CheckoutView phải thật sự dùng hai cổng trên (kiểm tra văn bản, không render).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../src/frontend/views/CheckoutView.tsx', import.meta.url), 'utf8');

test('nut dat hang va ham gui don deu bi khoa khi VAT chua san sang', () => {
  assert.match(src, /disabled=\{!vatReady\}/u);
  assert.match(src, /if \(isProcessing \|\| !vatReady\) return;/u);
});

test('ma don lay tu lan dat hang giu nguyen qua retry, khong sinh lai', () => {
  assert.match(src, /attemptRef\.current \?\?= createCheckoutAttempt\(\)/u);
  assert.match(src, /orderNumber: attempt\.orderNumber,/u);
  assert.doesNotMatch(src, /Math\.random\(\) \* 9000/u);
});
