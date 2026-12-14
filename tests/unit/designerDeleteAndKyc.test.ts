/**
 * DS-1: xoá 0 dòng (RLS chặn) không được báo thành công.
 * DS-2: duyệt/từ chối KYC phải đổi cả `designer_profiles.verified_status`, lỗi nửa chừng phải báo.
 */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { supabase } from '../../src/backend/supabase/client';
import { dbService } from '../../src/backend/supabase/database';
import { designerService } from '../../src/backend/services/designerService';

type Reply = { data?: unknown[] | null; error?: { message: string } | null };
type Write = { table: string; op: 'update' | 'insert' | 'delete'; payload?: any };

/** Client giả: trả lời theo `<bảng>.<thao tác>`; ghi lại mọi lệnh ghi. */
function fakeSupabase(t: TestContext, replies: Record<string, Reply>) {
  const writes: Write[] = [];
  t.mock.method(supabase as any, 'from', (table: string) => {
    let op = 'select';
    const write = (next: Write['op']) => (payload?: unknown) => {
      op = next;
      writes.push({ table, op: next, payload });
      return query;
    };
    const query: any = {
      update: write('update'),
      insert: write('insert'),
      delete: write('delete'),
      select: () => query,
      eq: () => query,
      in: () => query,
      limit: () => query,
      then: (resolve: (v: unknown) => unknown) =>
        resolve({ data: [], error: null, ...replies[`${table}.${op}`] }),
    };
    return query;
  });
  return writes;
}

const one = { data: [{ id: 'row-1' }] };
const designer = (verified_status: string) => ({ data: [{ id: 'd1', verified_status }] });
const designerWrites = (writes: Write[]) => writes.filter((w) => w.table === 'designer_profiles');

test('deleteProduct: 0 dòng bị xoá thì báo lỗi tiếng Việt', async (t) => {
  fakeSupabase(t, { 'products.delete': { data: [] } });
  const res = await dbService.deleteProduct('p1');
  assert.equal(res.success, false);
  assert.match(res.error ?? '', /Chưa xoá được sản phẩm/);
});

test('deleteProduct: xoá được 1 dòng thì thành công', async (t) => {
  fakeSupabase(t, { 'products.delete': one });
  assert.equal((await dbService.deleteProduct('p1')).success, true);
});

for (const [kyc, from, to] of [
  ['verified', 'Pending', 'Verified'],
  ['rejected', 'Verified', 'Pending'],
  ['unverified', 'Verified', 'Pending'],
  ['pending_review', 'Verified', 'Pending'],
] as const) {
  test(`KYC ${kyc}: designer ${from} thành ${to}`, async (t) => {
    const writes = fakeSupabase(t, {
      'designer_profiles.select': designer(from),
      'designer_profiles.update': one,
      'user_profiles.update': one,
    });
    const res = await dbService.updateUserKyc('u1', kyc);
    assert.equal(res.success, true);
    assert.equal(designerWrites(writes)[0]?.payload.verified_status, to);
    assert.equal(writes.find((w) => w.table === 'user_profiles')?.payload.kyc_status, kyc);
  });
}

test('KYC: khách không có hồ sơ designer thì chỉ ghi user_profiles', async (t) => {
  const writes = fakeSupabase(t, { 'user_profiles.update': one });
  assert.equal((await dbService.updateUserKyc('u1', 'verified')).success, true);
  assert.equal(designerWrites(writes).length, 0);
});

test('KYC: không tự gỡ trạng thái đình chỉ của designer', async (t) => {
  const writes = fakeSupabase(t, {
    'designer_profiles.select': designer('Suspended'),
    'user_profiles.update': one,
  });
  assert.equal((await dbService.updateUserKyc('u1', 'verified')).success, true);
  assert.equal(designerWrites(writes).length, 0);
});

for (const [name, replies] of [
  ['đọc hồ sơ designer lỗi', { 'designer_profiles.select': { error: { message: 'mất mạng' } } }],
  ['ghi designer lỗi', {
    'designer_profiles.select': designer('Pending'),
    'designer_profiles.update': { error: { message: 'bị từ chối' } },
  }],
  ['ghi designer 0 dòng', {
    'designer_profiles.select': designer('Pending'),
    'designer_profiles.update': { data: [] },
  }],
] as [string, Record<string, Reply>][]) {
  test(`KYC: ${name} thì báo lỗi và chưa đổi kyc_status`, async (t) => {
    const writes = fakeSupabase(t, { 'user_profiles.update': one, ...replies });
    const res = await dbService.updateUserKyc('u1', 'verified');
    assert.equal(res.success, false);
    assert.equal(writes.filter((w) => w.table === 'user_profiles').length, 0);
  });
}

test('KYC: designer đã đổi mà user_profiles 0 dòng thì báo lỗi một phần', async (t) => {
  fakeSupabase(t, {
    'designer_profiles.select': designer('Pending'),
    'designer_profiles.update': one,
    'user_profiles.update': { data: [] },
  });
  const res = await dbService.updateUserKyc('u1', 'verified');
  assert.equal(res.success, false);
  assert.match(res.error ?? '', /hồ sơ nhà thiết kế đã đổi.*chưa lưu được KYC/i);
});

test('KYC: user_profiles 0 dòng thì không báo thành công', async (t) => {
  fakeSupabase(t, { 'user_profiles.update': { data: [] } });
  assert.equal((await dbService.updateUserKyc('u1', 'verified')).success, false);
});

test('Cấp quyền designer cho người đã xác minh KYC thì hồ sơ là Verified', async (t) => {
  const writes = fakeSupabase(t, {
    'user_profiles.update': { data: [{ id: 'u1', kyc_status: 'verified' }] },
  });
  assert.equal((await designerService.promoteUserToDesigner('u1')).ok, true);
  assert.equal(designerWrites(writes)[0]?.payload.verified_status, 'Verified');
});
