/**
 * Unit test — A-9: `collectDesignerRoyaltyRates` (royalty % theo `designer_profiles.user_id`).
 *
 * VÌ SAO: `user_id` KHÔNG unique; nếu code lấy hàng cuối cùng thì royalty của designer có 2 hồ
 * sơ lệch tỉ lệ sẽ bị trả SAI mà không ai biết. Luật phải là: chỉ giữ id khi MỌI hàng đồng ý.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { collectDesignerRoyaltyRates } from '../../src/backend/services/designerRoyalty';

describe('collectDesignerRoyaltyRates', () => {
  test('một tỉ lệ duy nhất cho mỗi id ⇒ giữ', () => {
    const out = collectDesignerRoyaltyRates([
      { user_id: 'u-1', royalty_percent: 10 },
      { user_id: 'u-2', royalty_percent: 7.5 },
    ]);
    assert.deepEqual(out, { 'u-1': 10, 'u-2': 7.5 });
  });

  test('hai tỉ lệ KHÁC nhau cho cùng id ⇒ bỏ id đó, không lấy hàng cuối', () => {
    const out = collectDesignerRoyaltyRates([
      { user_id: 'u-1', royalty_percent: 10 },
      { user_id: 'u-1', royalty_percent: 12 },
      { user_id: 'u-2', royalty_percent: 5 },
    ]);
    assert.deepEqual(out, { 'u-2': 5 });
  });

  test('lặp lại CÙNG tỉ lệ ⇒ vẫn giữ (một lần)', () => {
    const out = collectDesignerRoyaltyRates([
      { user_id: 'u-1', royalty_percent: 10 },
      { user_id: 'u-1', royalty_percent: 10 },
      { user_id: 'u-1', royalty_percent: '10' },
    ]);
    assert.deepEqual(out, { 'u-1': 10 });
    assert.equal(Object.keys(out).length, 1);
  });

  test('id rỗng/khoảng trắng và percent null/undefined/NaN bị bỏ qua', () => {
    const out = collectDesignerRoyaltyRates([
      { user_id: '', royalty_percent: 10 },
      { user_id: '   ', royalty_percent: 10 },
      { user_id: null, royalty_percent: 10 },
      { user_id: 'u-null', royalty_percent: null },
      { user_id: 'u-undef', royalty_percent: undefined },
      { user_id: 'u-nan', royalty_percent: 'abc' },
      null,
      'not-an-object',
      { user_id: 'u-ok', royalty_percent: 8 },
    ]);
    assert.deepEqual(out, { 'u-ok': 8 });
  });

  test('id được trim trước khi gộp', () => {
    const out = collectDesignerRoyaltyRates([
      { user_id: ' u-1 ', royalty_percent: 10 },
      { user_id: 'u-1', royalty_percent: 10 },
    ]);
    assert.deepEqual(out, { 'u-1': 10 });
  });

  test('mảng rỗng ⇒ {}', () => {
    assert.deepEqual(collectDesignerRoyaltyRates([]), {});
  });
});
