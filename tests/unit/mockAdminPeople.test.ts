/**
 * Unit test — admin designer/KYC mock (Task M4-02b).
 *
 * Vì sao quan trọng: admin là bên duyệt KYC, đặt trần hoa hồng và cấp quyền designer.
 * Mock phải dạy đúng luật: royalty chỉ 5–25, từ chối KYC phải có lý do, NDA thu hồi xoá
 * mốc ký, thăng cấp không nhân bản hồ sơ và KHÔNG đổi tài khoản khách demo. Dữ liệu demo
 * không được chứa PII thật.
 *
 * Test thuần: không React/DOM/Supabase; `now` bơm từ ngoài; storage dùng Map.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  createPeopleSeed,
  listCustomers,
  listDesigners,
  MockAdminPeopleError,
  promoteToDesigner,
  reviewKyc,
  setNda,
  updateRoyalty,
  type MockAdminPeopleErrorCode,
} from '../../src/backend/marketplace/mock/adminPeople';
import {
  createSeedState,
  isMockState,
  loadMockState,
  MOCK_STATE_STORAGE_KEY,
  resetMockState,
  type MarketplaceMockState,
  type MockStorage,
} from '../../src/backend/marketplace/mock/store';
import type { DemoRole, MockCustomerProfile } from '../../src/types/marketplaceMock';

const ADMIN: DemoRole = 'admin';
const BUYER_UID = 'demo-buyer';
const BUYER_PROFILE_ID = 'demo-customer-01';
const NOW = '2026-11-16T03:00:00.000Z';

function expectCode(code: MockAdminPeopleErrorCode) {
  return (error: unknown) => {
    assert.ok(
      error instanceof MockAdminPeopleError,
      `phải là MockAdminPeopleError, nhận: ${error}`
    );
    assert.equal(error.code, code);
    return true;
  };
}

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: MockStorage & { data: Map<string, string> } = {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
  return storage;
}

function customerOf(state: MarketplaceMockState, uid: string): MockCustomerProfile {
  const found = listCustomers(state, ADMIN).value.find((customer) => customer.uid === uid);
  assert.ok(found, `thiếu khách demo ${uid}`);
  return found;
}

describe('adminPeople — nhà thiết kế A/B', () => {
  test('seed có đúng 2 designer A/B với royalty 15/12, trạng thái đã duyệt/chờ duyệt', () => {
    const designers = listDesigners(createSeedState(), ADMIN).value;
    assert.equal(designers.length, 2);

    const a = designers.find((designer) => designer.id === 'demo-designer-a');
    const b = designers.find((designer) => designer.id === 'demo-designer-b');
    assert.ok(a && b);
    assert.equal(a.royaltyPercent, 15);
    assert.equal(b.royaltyPercent, 12);
    assert.equal(a.verifiedStatus, 'Verified');
    assert.equal(b.verifiedStatus, 'Pending');
  });

  test('totalSales tính từ mock ledger: A 189.000, B 0 vì đơn đã hoàn tiền', () => {
    const designers = listDesigners(createSeedState(), ADMIN).value;
    assert.equal(designers.find((designer) => designer.id === 'demo-designer-a')?.totalSales, 189000);
    assert.equal(designers.find((designer) => designer.id === 'demo-designer-b')?.totalSales, 0);
  });

  test('rating null (không có nguồn đánh giá) — UI hiện gạch, không bịa 0', () => {
    const designers = listDesigners(createSeedState(), ADMIN).value;
    assert.ok(designers.every((designer) => designer.rating === null));
  });
});

describe('adminPeople — trần hoa hồng 5–25', () => {
  test('nhận biên 5 và 25, ghi vào state', () => {
    const seed = createSeedState();
    const low = updateRoyalty(seed, ADMIN, 'demo-designer-a', 5);
    assert.equal(low.value.royaltyPercent, 5);
    assert.equal(low.state.royaltyPercentByDesigner['demo-designer-a'], 5);

    const high = updateRoyalty(low.state, ADMIN, 'demo-designer-b', 25);
    assert.equal(high.value.royaltyPercent, 25);
    assert.equal(high.state.royaltyPercentByDesigner['demo-designer-b'], 25);
  });

  test('4, 26, 10.5, NaN đều invalid và state không đổi', () => {
    const seed = createSeedState();
    for (const value of [4, 26, 10.5, Number.NaN]) {
      assert.throws(
        () => updateRoyalty(seed, ADMIN, 'demo-designer-a', value),
        expectCode('invalid')
      );
    }
    assert.equal(seed.royaltyPercentByDesigner['demo-designer-a'], 15);
  });

  test('designer không tồn tại ⇒ not_found', () => {
    assert.throws(
      () => updateRoyalty(createSeedState(), ADMIN, 'demo-designer-khong-co', 10),
      expectCode('not_found')
    );
  });

  test('cập nhật được royalty của hồ sơ đã thăng cấp', () => {
    const promoted = promoteToDesigner(createSeedState(), ADMIN, BUYER_UID, NOW);
    const updated = updateRoyalty(promoted.state, ADMIN, promoted.value.id, 20);

    assert.equal(updated.value.royaltyPercent, 20);
    assert.equal(updated.value.id, 'demo-designer-promoted-demo-buyer');
  });
});

describe('adminPeople — khách hàng/KYC', () => {
  test('seed 3 hồ sơ, không PII: email @demo.invalid, không SĐT', () => {
    const customers = listCustomers(createSeedState(), ADMIN).value;
    assert.equal(customers.length, 3);
    assert.ok(customers.every((customer) => customer.email.endsWith('@demo.invalid')));
    assert.ok(customers.every((customer) => !customer.phone));
    assert.ok(customers.every((customer) => !customer.taxId || customer.taxId.startsWith('DEMO-')));
  });

  test('trạng thái KYC seed: buyer chờ duyệt, công ty đã duyệt, khách vãng lai chưa nộp', () => {
    const state = createSeedState();
    assert.equal(customerOf(state, BUYER_UID).kycStatus, 'pending');
    assert.equal(customerOf(state, 'demo-customer-company').kycStatus, 'verified');
    assert.equal(customerOf(state, 'demo-guest').kycStatus, 'unverified');
  });

  test('số đơn/chi tiêu suy từ đơn: buyer 3 đơn / 509.000đ, guest 1 đơn / 0đ', () => {
    const state = createSeedState();
    const buyer = customerOf(state, BUYER_UID);
    assert.equal(buyer.totalOrders, 3);
    assert.equal(buyer.totalSpent, 509000); // 189k digital + 320k in; đơn hoàn tiền bị loại

    const guest = customerOf(state, 'demo-guest');
    assert.equal(guest.totalOrders, 1);
    assert.equal(guest.totalSpent, 0);
  });

  test('duyệt KYC ghi trạng thái + ghi chú, giữ ghi chú cũ khi không truyền', () => {
    const seed = createSeedState();
    const first = reviewKyc(seed, ADMIN, BUYER_UID, 'verified', '  Đã đối chiếu giấy tờ  ');
    assert.equal(first.value.kycStatus, 'verified');
    assert.equal(first.value.notes, 'Đã đối chiếu giấy tờ');

    const second = reviewKyc(first.state, ADMIN, BUYER_UID, 'verified');
    assert.equal(second.value.notes, 'Đã đối chiếu giấy tờ');
  });

  test('từ chối KYC bắt buộc lý do; lý do được lưu', () => {
    const seed = createSeedState();
    assert.throws(
      () => reviewKyc(seed, ADMIN, BUYER_UID, 'rejected', '   '),
      expectCode('invalid')
    );

    const rejected = reviewKyc(seed, ADMIN, BUYER_UID, 'rejected', 'Ảnh CCCD bị mờ');
    assert.equal(rejected.value.kycStatus, 'rejected');
    assert.equal(rejected.value.notes, 'Ảnh CCCD bị mờ');
  });

  test('KYC uid lạ ⇒ not_found; trạng thái ngoài verified/rejected ⇒ invalid', () => {
    assert.throws(
      () => reviewKyc(createSeedState(), ADMIN, 'demo-khong-co', 'verified'),
      expectCode('not_found')
    );
    assert.throws(
      () =>
        reviewKyc(
          createSeedState(),
          ADMIN,
          BUYER_UID,
          'pending' as unknown as 'verified'
        ),
      expectCode('invalid')
    );
  });
});

describe('adminPeople — NDA', () => {
  test('ghi NDA kèm mốc ký, thu hồi xoá mốc ký', () => {
    const seed = createSeedState();
    const signed = setNda(seed, ADMIN, BUYER_PROFILE_ID, true, NOW);
    assert.equal(signed.value.ndaSigned, true);
    assert.equal(signed.value.ndaSignedAt, NOW);

    const revoked = setNda(signed.state, ADMIN, BUYER_PROFILE_ID, false, NOW);
    assert.equal(revoked.value.ndaSigned, false);
    assert.equal(revoked.value.ndaSignedAt, null);
  });

  test('hồ sơ NDA không tồn tại ⇒ not_found', () => {
    assert.throws(
      () => setNda(createSeedState(), ADMIN, 'demo-customer-khong-co', true, NOW),
      expectCode('not_found')
    );
  });
});

describe('adminPeople — thăng cấp designer', () => {
  test('tạo hồ sơ mới idempotent, không đổi tài khoản khách demo', () => {
    const seed = createSeedState();
    const first = promoteToDesigner(seed, ADMIN, BUYER_UID, NOW);
    assert.equal(first.value.id, 'demo-designer-promoted-demo-buyer');
    assert.equal(first.value.userId, BUYER_UID);
    assert.equal(first.value.royaltyPercent, 10);
    assert.equal(first.value.verifiedStatus, 'Pending');
    assert.equal(first.state.people?.promotedDesigners.length, 1);
    assert.equal(listDesigners(first.state, ADMIN).value.length, 3);

    // Demo-buyer vẫn là khách hàng — thăng cấp chỉ tạo hồ sơ designer song song.
    const buyer = first.state.people?.customers.find((customer) => customer.uid === BUYER_UID);
    assert.ok(buyer);
    assert.equal(buyer.role, 'customer');

    const second = promoteToDesigner(first.state, ADMIN, BUYER_UID, NOW);
    assert.equal(second.value.id, first.value.id);
    assert.equal(second.state.people?.promotedDesigners.length, 1);
    assert.equal(listDesigners(second.state, ADMIN).value.length, 3);
  });

  test('khách không tồn tại ⇒ not_found', () => {
    assert.throws(
      () => promoteToDesigner(createSeedState(), ADMIN, 'demo-khong-co', NOW),
      expectCode('not_found')
    );
  });
});

describe('adminPeople — quyền admin', () => {
  test('vai trò khác admin bị từ chối mọi thao tác', () => {
    const state = createSeedState();
    const otherRoles = (['buyer', 'designer', 'workshop'] as const).filter(
      (role) => role !== ADMIN
    );

    for (const role of otherRoles) {
      assert.throws(() => listDesigners(state, role), expectCode('forbidden'));
      assert.throws(
        () => updateRoyalty(state, role, 'demo-designer-a', 10),
        expectCode('forbidden')
      );
      assert.throws(() => listCustomers(state, role), expectCode('forbidden'));
      assert.throws(
        () => reviewKyc(state, role, BUYER_UID, 'verified'),
        expectCode('forbidden')
      );
      assert.throws(
        () => setNda(state, role, BUYER_PROFILE_ID, true, NOW),
        expectCode('forbidden')
      );
      assert.throws(
        () => promoteToDesigner(state, role, BUYER_UID, NOW),
        expectCode('forbidden')
      );
    }
  });
});

describe('adminPeople — state/reset', () => {
  test('slice people là tuỳ chọn: seed M4-02a không có people, đọc lần đầu tự seed', () => {
    const seed = createSeedState();
    assert.equal(seed.people, undefined);
    assert.deepEqual(createPeopleSeed(), createPeopleSeed());

    const listed = listCustomers(seed, ADMIN);
    assert.equal(listed.state.people?.customers.length, 3);
    assert.equal(isMockState(listed.state), true, 'field people optional phải qua type guard');
  });

  test('state có people được lưu/đọc nguyên vẹn trong key v1', () => {
    const storage = memoryStorage();
    const mutated = setNda(createSeedState(), ADMIN, BUYER_PROFILE_ID, true, NOW).state;
    storage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(mutated));

    const loaded = loadMockState(storage);
    assert.equal(loaded.people?.customers.find((c) => c.uid === BUYER_UID)?.ndaSigned, true);
  });

  test('reset trả seed deterministic, bỏ mọi thay đổi people', () => {
    const storage = memoryStorage({ vc: 'giu-nguyen' });
    const mutated = promoteToDesigner(createSeedState(), ADMIN, BUYER_UID, NOW).state;
    storage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(mutated));

    const reset = resetMockState(storage);
    assert.deepEqual(reset, createSeedState());
    assert.equal(reset.people, undefined);
    assert.equal(storage.data.has(MOCK_STATE_STORAGE_KEY), false);
    assert.equal(storage.data.get('vc'), 'giu-nguyen');
  });
});

describe('adminPeople — source guard', () => {
  const stripComments = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  test('module thuần: không Supabase/DB/React/storage/clock/random', () => {
    const source = stripComments(
      readFileSync(
        join(process.cwd(), 'src', 'backend', 'marketplace', 'mock', 'adminPeople.ts'),
        'utf8'
      )
    );

    assert.doesNotMatch(source, /supabase|dbService|designerService|customerProfileService/i);
    assert.doesNotMatch(source, /from\s+['"]react['"]/);
    assert.doesNotMatch(source, /sessionStorage|localStorage/);
    assert.doesNotMatch(source, /Date\.now|Math\.random/);
  });
});
