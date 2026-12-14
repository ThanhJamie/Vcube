import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findMockBoundaryViolations, findNewViolations } from '../../scripts/check-mock-boundary.mjs';

const find = (text: string) => findMockBoundaryViolations([{ path: 'a.tsx', text }]);

test('import qua alias @backend/marketplace/mock/* la vi pham', () => {
  const v = find("import { loadMockState } from '@backend/marketplace/mock/store';");
  assert.equal(v.length, 1);
  assert.equal(v[0].specifier, '@backend/marketplace/mock/store');
  assert.equal(v[0].line, 1);
});

test('import tuong doi, nhieu dong va dynamic import deu la vi pham', () => {
  assert.equal(find("import { x } from '../../backend/marketplace/mock/orders';").length, 1);
  const multi = find("import {\n  a,\n} from '@backend/marketplace/mock/orders';");
  assert.equal(multi.length, 1);
  assert.equal(multi[0].line, 3);
  assert.equal(find("const m = await import('@backend/marketplace/mock/store');").length, 1);
});

test('import port la hop le', () => {
  assert.deepEqual(find("import { getMarketplace } from '@backend/marketplace';"), []);
});

test('comment khong tinh, va "/*" trong chuoi khong nuot import phia sau', () => {
  assert.deepEqual(find("// import x from '@backend/marketplace/mock/store'\nconst a = 1;"), []);
  assert.deepEqual(find("/* import x from '@backend/marketplace/mock/store' */"), []);
  assert.equal(find("const a = 'image/*';\nimport x from '@backend/marketplace/mock/store';\n/* c */").length, 1);
});

test('allowlist theo so dem: them import vao file da allowlist van do', () => {
  const two = find("import a from '@backend/marketplace/mock/a';\nimport b from '@backend/marketplace/mock/b';");
  assert.equal(findNewViolations(two, { 'a.tsx': 2 }).length, 0);
  assert.equal(findNewViolations(two, { 'a.tsx': 1 }).length, 1);
  assert.equal(findNewViolations(two, {}).length, 2);
});
