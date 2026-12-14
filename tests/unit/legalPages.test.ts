import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PRIVACY_DOCUMENT,
  PRIVACY_PATH,
  TERMS_DOCUMENT,
  TERMS_PATH,
} from '../../src/data/legalContent';

const read = (path: string) => readFileSync(path, 'utf8');

test('route cua hai trang phap ly duoc khai trong AppRoutes', () => {
  const routes = read('src/frontend/routes/AppRoutes.tsx');
  assert.ok(routes.includes(`path="${TERMS_PATH}"`));
  assert.ok(routes.includes(`path="${PRIVACY_PATH}"`));
});

test('dang ky, dat hang va chan trang mo dieu khoan o tab moi (khong mat form)', () => {
  for (const file of [
    'src/frontend/views/RegisterView.tsx',
    'src/frontend/views/CheckoutView.tsx',
    'src/frontend/components/shell/AppOverlays.tsx',
  ]) {
    const source = read(file);
    for (const path of [TERMS_PATH, PRIVACY_PATH]) {
      const tag = source.match(new RegExp(`<Link[^>]*to="${path}"[^>]*>`))?.[0];
      assert.ok(tag, `${file} thieu link ${path}`);
      assert.ok(tag.includes('target="_blank"'), `${file}: ${path} phai mo tab moi`);
    }
  }
});

test('du thao khong tu dat cam ket, lien he hay thoi han', () => {
  const text = JSON.stringify([TERMS_DOCUMENT, PRIVACY_DOCUMENT]);
  assert.doesNotMatch(text, /NDA|cam kết|toàn quốc|ISO|hotline|@|\d{8,}|\d+ (giờ|ngày|tháng|năm)/i);
});
