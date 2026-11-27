/**
 * Unit test — M5-01c: hội tụ map nấc→`orders.status` của MOCK (admin) và LAB (xưởng) về đúng
 * chuỗi canonical `STATUS_BY_STAGE_INDEX` (frontend/stores/useProductionStore).
 *
 * Vì sao quan trọng: cùng một đơn từng hiện "nấc 3 Đang in" ở mock admin nhưng "nấc 3 Đang xử lý"
 * ở màn xưởng, và "nấc 6" lệch nhau một nấc — tiến độ khách thấy sai theo actor. Test khoá:
 *   1. Hai map backend (adminOrders + workshop/constants) deep-equal canonical, đúng 8 nấc.
 *   2. Biên nấc 3/4/6 và `stageIndexFromStatus('printing') === 4`.
 *   3. Reducer mock `advanceStage` thật sự ghi `printing` khi 3 → 4 (cần đơn đã trả).
 *   4. Source guard: hai file backend này không gọi Supabase/DB.
 *
 * Giới hạn: kiểm helper + reducer thuần, không render UI/live; browser vẫn cần M5-02.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { STATUS_BY_STAGE_INDEX } from '../../src/frontend/stores/useProductionStore';
import { stageIndexFromStatus } from '../../src/frontend/components/OrderProgress';
import {
  ORDER_STATUS_BY_STAGE,
  advanceStage,
} from '../../src/backend/marketplace/mock/adminOrders';
import { MY_ORDER_STATUS_BY_STAGE } from '../../src/backend/services/workshop/constants';
import { createSeedState } from '../../src/backend/marketplace/mock/store';
import type { DemoRole } from '../../src/types/marketplaceMock';

/** Chuỗi canonical chép tay từ yêu cầu task — KHÔNG lấy từ một trong hai map để so chéo. */
const CANONICAL = [
  'pending_payment',
  'processing',
  'processing',
  'processing',
  'printing',
  'post_processing',
  'packaging',
  'shipping',
];

const ADMIN: DemoRole = 'admin';
const NOW = '2026-11-16T03:00:00.000Z';
const PAID_PRINT_ORDER = 'demo-order-03';

const read = (rel: string): string => readFileSync(join(process.cwd(), rel), 'utf8');

describe('Canonical STATUS_BY_STAGE_INDEX — 8 nấc', () => {
  test('chuỗi canonical đúng hợp đồng 0..7', () => {
    assert.equal(STATUS_BY_STAGE_INDEX.length, 8);
    assert.deepEqual([...STATUS_BY_STAGE_INDEX], CANONICAL);
    assert.equal(STATUS_BY_STAGE_INDEX[3], 'processing');
    assert.equal(STATUS_BY_STAGE_INDEX[4], 'printing');
    assert.equal(STATUS_BY_STAGE_INDEX[6], 'packaging');
  });
});

describe('Hai map backend hội tụ về canonical', () => {
  test('mock adminOrders.ORDER_STATUS_BY_STAGE deep-equal canonical', () => {
    assert.equal(ORDER_STATUS_BY_STAGE.length, 8);
    assert.deepEqual([...ORDER_STATUS_BY_STAGE], CANONICAL);
    assert.equal(ORDER_STATUS_BY_STAGE[3], 'processing');
    assert.equal(ORDER_STATUS_BY_STAGE[4], 'printing');
    assert.equal(ORDER_STATUS_BY_STAGE[6], 'packaging');
  });

  test('lab MY_ORDER_STATUS_BY_STAGE deep-equal canonical', () => {
    assert.equal(MY_ORDER_STATUS_BY_STAGE.length, 8);
    assert.deepEqual(MY_ORDER_STATUS_BY_STAGE, CANONICAL);
    assert.equal(MY_ORDER_STATUS_BY_STAGE[3], 'processing');
    assert.equal(MY_ORDER_STATUS_BY_STAGE[4], 'printing');
    assert.equal(MY_ORDER_STATUS_BY_STAGE[6], 'packaging');
  });

  test('stageIndexFromStatus là nghịch đảo tại các nấc phân biệt được', () => {
    assert.equal(stageIndexFromStatus('printing'), 4);
    assert.equal(stageIndexFromStatus('processing'), 1); // nấc 2/3 thu về 1 (enum DB)
    assert.equal(stageIndexFromStatus('post_processing'), 5);
    assert.equal(stageIndexFromStatus('packaging'), 6);
    assert.equal(stageIndexFromStatus('shipping'), 7);
  });
});

describe('Reducer mock advanceStage ghi đúng status canonical', () => {
  test('nấc 3 → 4 ghi `printing` (đơn đã trả)', () => {
    const seeded = createSeedState();
    const order = seeded.orders.find((item) => item.id === PAID_PRINT_ORDER);
    assert.ok(order, 'seed phải có đơn in demo');
    assert.equal(order.payment.isPaid, true, 'seed của test cần đơn đã trả');

    const state = {
      ...seeded,
      orders: seeded.orders.map((item) =>
        item.id === PAID_PRINT_ORDER
          ? { ...item, statusStageIndex: 3, status: 'processing' as const }
          : item
      ),
    };

    const result = advanceStage(state, ADMIN, PAID_PRINT_ORDER, 4, NOW).value;
    assert.equal(result.statusStageIndex, 4);
    assert.equal(result.status, 'printing');
  });
});

describe('Source guard — map thuần, không DB/Supabase', () => {
  const files = [
    'src/backend/marketplace/mock/adminOrders.ts',
    'src/backend/services/workshop/constants.ts',
  ];

  test('không import/gọi Supabase trong hai file map', () => {
    for (const file of files) {
      const src = read(file);
      assert.ok(
        !/(from|import)\s*\(?\s*['"][^'"]*supabase/i.test(src),
        `${file} không được import Supabase`
      );
      assert.ok(
        !/\bsupabase\s*\.\s*(from|auth|storage|rpc)\b/i.test(src),
        `${file} không được gọi client Supabase`
      );
    }
  });
});
