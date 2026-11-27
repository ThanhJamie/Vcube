/**
 * Unit test — quyền tải file demo (Task M1-03).
 *
 * Vì sao quan trọng: thư viện demo chỉ được cấp tệp cho ĐÚNG người mua còn hiệu lực, giới hạn
 * lượt tải, và mỗi lượt tải phải +1. Sai các điều này là buyer B tải được tài sản của A (rò rỉ)
 * hoặc demo báo "đã tải" trong khi không có quyền — trái data-honesty.
 *
 * Test thuần: không React, không DOM, không Supabase; state + clock bơm từ ngoài.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { MarketplaceMockState } from '../../src/types/marketplaceMock';
import { createSeedState, refund } from '../../src/backend/marketplace/mock/store';
import {
  DEMO_DOWNLOAD_TTL_MS,
  DEMO_LICENSE_FILE_NAME,
  getOwnedEntitlement,
  listBuyerEntitlements,
  MockEntitlementError,
  signDownload,
  type MockEntitlementErrorCode,
} from '../../src/backend/marketplace/mock/entitlements';

const NOW = '2026-11-16T08:00:00.000Z';
const SEED = createSeedState();
const BUYER_A = 'demo-buyer';
const BUYER_B = 'demo-designer-a';
const ACTIVE_ID = 'demo-ent-01';
const REVOKED_ID = 'demo-ent-02';

function expectCode(fn: () => unknown, code: MockEntitlementErrorCode): void {
  assert.throws(
    fn,
    (err: unknown) => err instanceof MockEntitlementError && err.code === code
  );
}

const downloadsOf = (state: MarketplaceMockState, id: string = ACTIVE_ID): number =>
  state.entitlements.find((item) => item.id === id)?.downloadsCount ?? -1;

function decodeDataUrl(url: string): string {
  const comma = url.indexOf(',');
  assert.ok(comma > 0, 'data URL phải có dấu phẩy ngăn header/nội dung');
  return decodeURIComponent(url.slice(comma + 1));
}

describe('listBuyerEntitlements — chỉ quyền còn hiệu lực của đúng buyer', () => {
  test('buyer A thấy demo-ent-01; buyer B và buyer rỗng không thấy gì', () => {
    assert.deepEqual(
      listBuyerEntitlements(SEED, BUYER_A).map((item) => item.id),
      [ACTIVE_ID]
    );
    assert.deepEqual(listBuyerEntitlements(SEED, BUYER_B), []);
    assert.deepEqual(listBuyerEntitlements(SEED, '   '), []);
  });

  test('quyền đã thu hồi (demo-ent-02) không xuất hiện trong thư viện', () => {
    assert.ok(!listBuyerEntitlements(SEED, BUYER_A).some((item) => item.id === REVOKED_ID));
  });
});

describe('signDownload — đúng chủ, +1 lượt, trả giấy phép DEMO', () => {
  test('ký thành công: lượt 1/3, data URL text, TTL tính từ clock bơm vào', () => {
    const result = signDownload(SEED, BUYER_A, ACTIVE_ID, NOW);

    assert.equal(result.value.fileName, DEMO_LICENSE_FILE_NAME);
    assert.equal(DEMO_LICENSE_FILE_NAME, 'DEMO-LICENSE.txt');
    assert.ok(result.value.url.startsWith('data:text/plain;charset=utf-8,'));
    assert.equal(
      result.value.expiresAt,
      new Date(Date.parse(NOW) + DEMO_DOWNLOAD_TTL_MS).toISOString()
    );

    const text = decodeDataUrl(result.value.url);
    assert.match(text, /KHÔNG phải tệp CAD thật/);
    assert.match(text, /Mã quyền: demo-ent-01/);
    assert.match(text, /Giấy phép: Personal · Phiên bản: v1\.0-demo/);
    assert.match(text, /Lượt tải: 1\/3/);

    assert.equal(downloadsOf(result.state), 1);
    // Pure: state đầu vào không bị sửa.
    assert.equal(downloadsOf(SEED), 0);
  });

  test('cùng state + cùng now ⇒ cùng URL (deterministic, không random/wall-clock)', () => {
    const first = signDownload(SEED, BUYER_A, ACTIVE_ID, NOW);
    const second = signDownload(SEED, BUYER_A, ACTIVE_ID, NOW);

    assert.equal(first.value.url, second.value.url);
    // Không cộng dồn 2 lượt cho 1 state: kết quả vẫn là lượt 1.
    assert.equal(downloadsOf(first.state), 1);
    assert.equal(downloadsOf(second.state), 1);

    // Ký tiếp từ state MỚI ⇒ lượt 2 (đúng bộ đếm, không nhảy cóc).
    const third = signDownload(first.state, BUYER_A, ACTIVE_ID, NOW);
    assert.equal(downloadsOf(third.state), 2);
    assert.match(decodeDataUrl(third.value.url), /Lượt tải: 2\/3/);
  });

  test('quyền đã thu hồi/hoàn tiền ⇒ từ chối (revoked), không cấp URL', () => {
    expectCode(
      () => signDownload(SEED, BUYER_A, REVOKED_ID, NOW),
      'revoked'
    );
  });

  test('refund đơn đang hoạt động ⇒ quyền biến mất khỏi list và ký bị từ chối', () => {
    const refunded = refund(SEED, 'demo-order-01', '[DEMO] hoàn tiền test', NOW).state;

    assert.deepEqual(listBuyerEntitlements(refunded, BUYER_A), []);
    expectCode(
      () => signDownload(refunded, BUYER_A, ACTIVE_ID, NOW),
      'revoked'
    );
  });

  test('đơn chưa thanh toán ⇒ quyền không hiệu lực (unpaid), không ký được', () => {
    const unpaid: MarketplaceMockState = {
      ...SEED,
      orders: SEED.orders.map((order) =>
        order.id === 'demo-order-01'
          ? {
              ...order,
              payment: { ...order.payment, isPaid: false, status: 'awaiting_payment' },
            }
          : order
      ),
    };

    assert.deepEqual(listBuyerEntitlements(unpaid, BUYER_A), []);
    expectCode(() => signDownload(unpaid, BUYER_A, ACTIVE_ID, NOW), 'unpaid');
  });

  test('sai chủ ⇒ not-owner; không tồn tại ⇒ not-found; thông điệp không lộ tài sản', () => {
    expectCode(
      () => signDownload(SEED, BUYER_B, ACTIVE_ID, NOW),
      'not-owner'
    );
    expectCode(
      () => signDownload(SEED, BUYER_A, 'demo-ent-khong-ton-tai', NOW),
      'not-found'
    );

    // Cùng một thông điệp cho hai trường hợp — B không xác nhận được tài sản của A tồn tại.
    const messageOf = (fn: () => unknown): string => {
      try {
        fn();
      } catch (err) {
        return err instanceof Error ? err.message : '';
      }
      return '';
    };
    assert.equal(
      messageOf(() => getOwnedEntitlement(SEED, BUYER_B, ACTIVE_ID)),
      messageOf(() => getOwnedEntitlement(SEED, BUYER_A, 'demo-ent-khong-ton-tai'))
    );
  });

  test('giới hạn 3 lượt: ký 3 lần OK, lần thứ 4 bị từ chối (download-limit)', () => {
    let state = SEED;
    for (const expected of [1, 2, 3]) {
      const result = signDownload(state, BUYER_A, ACTIVE_ID, NOW);
      state = result.state;
      assert.equal(downloadsOf(state), expected);
    }

    expectCode(
      () => signDownload(state, BUYER_A, ACTIVE_ID, NOW),
      'download-limit'
    );
    // Từ chối KHÔNG tăng lượt.
    assert.equal(downloadsOf(state), 3);
  });
});

describe('mock/entitlements.ts — biên mock-only', () => {
  test('không import React/Supabase/service DB/browser storage/wall-clock', () => {
    const source = readFileSync(
      join(process.cwd(), 'src', 'backend', 'marketplace', 'mock', 'entitlements.ts'),
      'utf8'
    );

    for (const forbidden of [
      'react',
      'supabase',
      'dbService',
      'orderService',
      'orderGateway',
      'localStorage',
      'sessionStorage',
      'Date.now',
      'Math.random',
    ]) {
      assert.ok(!source.includes(forbidden), `entitlements.ts không được chứa "${forbidden}"`);
    }
  });
});
