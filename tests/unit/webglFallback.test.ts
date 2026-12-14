import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { createWebGLRenderer } from '../../src/frontend/lib/webgl';
import { Viewer3DUnavailable } from '../../src/frontend/ui/Viewer3DUnavailable';

/** Canvas của máy không có WebGL: `getContext` luôn trả `null`. */
const deadCanvas = {
  getContext: () => null,
  addEventListener() {},
  removeEventListener() {},
} as unknown as HTMLCanvasElement;

describe('máy không có WebGL', () => {
  test('createWebGLRenderer trả null thay vì ném lỗi', () => {
    assert.equal(createWebGLRenderer({ canvas: deadCanvas }), null);
  });

  test('khung thay thế nói bằng tiếng Việt và giữ class khung của viewer', () => {
    const html = renderToStaticMarkup(createElement(Viewer3DUnavailable, { className: 'h-96 w-full' }));
    assert.match(html, /Không xem được 3D/);
    assert.match(html, /role="status"/);
    assert.match(html, /h-96 w-full/);
  });

  for (const file of [
    'src/frontend/components/ThreeModelViewer.tsx',
    'src/frontend/components/personalize/PersonalizeModelViewer3D.tsx',
    'src/frontend/components/tool3d/useModelViewerScene.ts',
  ]) {
    test(`${file} chỉ dựng renderer qua createWebGLRenderer`, () => {
      const source = readFileSync(file, 'utf8');
      assert.doesNotMatch(source, /new THREE\.WebGLRenderer/);
      assert.match(source, /createWebGLRenderer\(/);
    });
  }
});
