import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasUploadedPrintItem } from '../../src/frontend/components/checkout/PrintFileNotice';

test('chi dong tep tu tai len moi can canh bao thieu tep', () => {
  assert.equal(hasUploadedPrintItem([{ id: 'custom-quote-1' }]), true);
  assert.equal(hasUploadedPrintItem([{ id: 'custom-cart-1' }, { id: 'prod-1' }]), false);
  assert.equal(hasUploadedPrintItem([]), false);
});
