import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveEscapeTarget } from '../../src/frontend/components/tool3d/viewerEscape';

test('fullscreen wins over modal', () => {
  assert.equal(resolveEscapeTarget({ isFullscreen: true, hasModal: true }), 'fullscreen');
});
test('modal closes when not fullscreen', () => {
  assert.equal(resolveEscapeTarget({ isFullscreen: false, hasModal: true }), 'modal');
});
test('nothing to close', () => {
  assert.equal(resolveEscapeTarget({ isFullscreen: false, hasModal: false }), 'none');
});
