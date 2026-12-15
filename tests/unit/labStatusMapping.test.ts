/**
 * Unit test — map nấc→`orders.status` của màn xưởng phải trùng chuỗi canonical
 * `STATUS_BY_STAGE_INDEX` (frontend/lib/productionStages), nếu lệch thì khách thấy tiến độ sai.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { STATUS_BY_STAGE_INDEX } from '../../src/frontend/lib/productionStages';
import { stageIndexFromStatus } from '../../src/frontend/components/OrderProgress';
import { MY_ORDER_STATUS_BY_STAGE } from '../../src/backend/services/workshop/constants';

/** Chép tay, không lấy từ map nào để so chéo. */
const CANONICAL = [
  'pending_payment', 'processing', 'processing', 'processing',
  'printing', 'post_processing', 'packaging', 'shipping',
];

describe('Map nấc → trạng thái', () => {
  test('canonical đúng 8 nấc', () => {
    assert.deepEqual([...STATUS_BY_STAGE_INDEX], CANONICAL);
  });
  test('map của xưởng deep-equal canonical', () => {
    assert.deepEqual([...MY_ORDER_STATUS_BY_STAGE], CANONICAL);
  });
  test('stageIndexFromStatus: printing là nấc 4', () => {
    assert.equal(stageIndexFromStatus('printing'), 4);
  });
});
