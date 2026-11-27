import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cadToolItems, PROXY_CAPABILITIES, CAD_CAPABILITIES, PROXY_DISABLED_REASONS } from '../../src/frontend/components/tool3d/viewerToolbarModel';

test('proxy: common tools enabled, CAD tools disabled with reasons', () => {
  const items = cadToolItems(PROXY_CAPABILITIES, PROXY_DISABLED_REASONS);
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(byId.capture.enabled, true);
  assert.equal(byId.slicer.enabled, true);
  assert.equal(byId.measure.enabled, false);
  assert.match(byId.measure.reason ?? '', /CAD thật/);
  assert.equal(byId.boundingBox.enabled, false);
  assert.equal(byId.plates.enabled, false);
  assert.equal(byId.fit.enabled, false);
});

test('CAD: every tool enabled and has no reason', () => {
  const items = cadToolItems(CAD_CAPABILITIES, {});
  assert.equal(items.length, 6);
  for (const item of items) {
    assert.equal(item.enabled, true, item.id);
    assert.equal(item.reason, null, item.id);
  }
});

test('labels are Vietnamese and stable', () => {
  const labels = cadToolItems(PROXY_CAPABILITIES, PROXY_DISABLED_REASONS).map((i) => i.label);
  assert.deepEqual(labels, ['Thước cặp', 'Khung bao', 'Bàn in', 'Căn vừa khung', 'Chụp ảnh PNG', 'Cắt lớp']);
});
