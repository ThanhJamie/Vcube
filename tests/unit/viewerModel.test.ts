import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewerHudText, slicerLabel } from '../../src/frontend/components/tool3d/modelViewerHelpers';

test('proxy HUD says minh hoạ + display name', () => {
  const hud = viewerHudText({ variant: 'review', displayName: 'Hộp IoT' });
  assert.equal(hud?.badge, 'MÔ HÌNH MINH HOẠ');
  assert.equal(hud?.name, 'Hộp IoT');
});

test('CAD HUD says tệp CAD', () => {
  const hud = viewerHudText({ variant: 'review', displayName: 'part.stl', isCad: true });
  assert.equal(hud?.badge, 'TỆP CAD');
});

test('ambient has no HUD', () => {
  assert.equal(viewerHudText({ variant: 'ambient', displayName: 'x' }), null);
});

test('proxy slicer never claims mm', () => {
  assert.equal(slicerLabel({ isCad: false, percent: 40 }), 'Cắt lớp mô phỏng 40%');
  assert.equal(slicerLabel({ isCad: true, percent: 40 }), 'Lớp in 40%');
});
