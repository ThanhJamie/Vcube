import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SLICE_PLANE_OFF,
  personalizeDock,
  slicePlaneConstant
} from '../../src/frontend/components/tool3d/viewerToolbarModel';

test('slicer replaces lid dock', () => {
  assert.equal(personalizeDock({ slicerActive: true }), 'slicer');
});
test('lid dock returns when slicer off', () => {
  assert.equal(personalizeDock({ slicerActive: false }), 'lid');
});

test('slicer off uses far plane — no clipping at any rotation', () => {
  assert.equal(slicePlaneConstant({ active: false, percent: 50, minY: 0, maxY: 40 }), SLICE_PLANE_OFF);
});
test('slicer on 50% cuts at bbox midpoint', () => {
  assert.equal(slicePlaneConstant({ active: true, percent: 50, minY: 10, maxY: 50 }), 30);
});
test('slicer on 100% keeps the full model', () => {
  assert.equal(slicePlaneConstant({ active: true, percent: 100, minY: 10, maxY: 50 }), 50);
});
