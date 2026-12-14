/**
 * AD-3: đổi vai trò tài khoản — không tự đổi mình, không gỡ admin cuối, cấp admin phải
 * xác nhận riêng, 0 dòng (RLS) là thất bại, có ghi nhật ký.
 */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { supabase } from '../../src/backend/supabase/client';
import { userRoleService } from '../../src/backend/services/userRoleService';
import { roleConsequences } from '../../src/frontend/components/admin/roles/roleCopy';

type Reply = { data?: any; error?: { message: string } | null };
type Write = { table: string; op: 'update' | 'insert'; payload?: any; filters: [string, unknown][] };

interface World {
  me?: string | null;
  users?: { id: string; role: string; account_status?: string; display_name?: string }[];
  designerProfiles?: { id: string; user_id: string }[];
  replies?: Record<string, Reply>;
}

/** Client giả: đọc theo dữ liệu trong `World`, ghi lại mọi lệnh ghi. */
function fakeSupabase(t: TestContext, world: World) {
  const writes: Write[] = [];
  const me = world.me === undefined ? 'boss' : world.me;
  t.mock.method(supabase.auth as any, 'getSession', async () => ({
    data: { session: me ? { user: { id: me } } : null },
    error: null,
  }));
  t.mock.method(supabase as any, 'from', (table: string) => {
    let op = 'select';
    let payload: any;
    const filters: [string, unknown][] = [];
    const rows = () => {
      const source: any[] =
        table === 'user_profiles'
          ? (world.users ?? [])
          : table === 'designer_profiles'
            ? (world.designerProfiles ?? [])
            : [];
      return source.filter((r) => filters.every(([k, v]) => r[k] === v));
    };
    const run = (): Reply => {
      if (op !== 'select') writes.push({ table, op: op as Write['op'], payload, filters });
      const data =
        op === 'select' ? rows() : [{ id: 'row', ...payload }];
      return { data, error: null, ...world.replies?.[`${table}.${op}`] };
    };
    const query: any = {
      update: (p: unknown) => ((op = 'update'), (payload = p), query),
      insert: (p: unknown) => ((op = 'insert'), (payload = p), query),
      select: () => query,
      eq: (k: string, v: unknown) => (filters.push([k, v]), query),
      limit: () => query,
      maybeSingle: async () => {
        const res = run();
        return { ...res, data: res.data?.[0] ?? null };
      },
      then: (resolve: (v: unknown) => unknown) => resolve(run()),
    };
    return query;
  });
  return writes;
}

const boss = { id: 'boss', role: 'admin', account_status: 'active' };
const cust = { id: 'u1', role: 'customer', account_status: 'active', display_name: 'An' };
const roleWrites = (w: Write[]) => w.filter((x) => x.table === 'user_profiles');
const audits = (w: Write[]) => w.filter((x) => x.table === 'setting_audit');

test('đổi vai trò: ghi user_profiles rồi ghi nhật ký', async (t) => {
  const writes = fakeSupabase(t, { users: [boss, cust] });
  const res = await userRoleService.changeUserRole({ userId: 'u1', newRole: 'lab' });
  assert.equal(res.success, true);
  assert.equal(roleWrites(writes)[0].payload.role, 'lab');
  // Chỉ ghi khi vai trò cũ còn đúng như lúc đọc.
  assert.deepEqual(roleWrites(writes)[0].filters, [['id', 'u1'], ['role', 'customer']]);
  const audit = audits(writes)[0].payload;
  assert.equal(audit.setting_key, 'user_role:u1');
  assert.deepEqual([audit.old_value, audit.new_value], [{ role: 'customer' }, { role: 'lab' }]);
  assert.equal(audit.changed_by, 'boss');
});

for (const [name, world, input, message] of [
  ['tự đổi vai trò', { users: [boss] }, { userId: 'boss', newRole: 'customer' }, /của chính mình/],
  ['chưa đăng nhập', { me: null, users: [boss, cust] }, { userId: 'u1', newRole: 'lab' }, /đăng nhập/],
  ['người gọi không còn là admin', { users: [{ ...boss, role: 'customer' }, cust] }, { userId: 'u1', newRole: 'lab' }, /quản trị viên/],
  ['vai trò lạ', { users: [boss, cust] }, { userId: 'u1', newRole: 'workshop' }, /không hợp lệ/],
  ['không thấy tài khoản', { users: [boss] }, { userId: 'u1', newRole: 'lab' }, /Không tìm thấy/],
  ['vai trò không đổi', { users: [boss, cust] }, { userId: 'u1', newRole: 'customer' }, /đã có vai trò/],
  ['cấp admin thiếu xác nhận', { users: [boss, cust] }, { userId: 'u1', newRole: 'admin' }, /xác nhận/],
  [
    'gỡ admin cuối còn hoạt động',
    { users: [{ ...boss, account_status: 'suspended' }, { id: 'a2', role: 'admin', account_status: 'active' }] },
    { userId: 'a2', newRole: 'customer' },
    /quản trị viên cuối cùng/,
  ],
] as [string, World, any, RegExp][]) {
  test(`từ chối: ${name}, không ghi gì`, async (t) => {
    const writes = fakeSupabase(t, world);
    const res = await userRoleService.changeUserRole(input);
    assert.equal(res.success, false);
    assert.match(res.error ?? '', message);
    assert.equal(writes.length, 0);
  });
}

test('cấp admin đã xác nhận thì ghi được', async (t) => {
  const writes = fakeSupabase(t, { users: [boss, cust] });
  const res = await userRoleService.changeUserRole({ userId: 'u1', newRole: 'admin', confirmAdminGrant: true });
  assert.equal(res.success, true);
  assert.equal(roleWrites(writes)[0].payload.role, 'admin');
});

test('gỡ một admin khi còn admin khác thì được', async (t) => {
  fakeSupabase(t, { users: [boss, { id: 'a2', role: 'admin', account_status: 'active' }] });
  assert.equal((await userRoleService.changeUserRole({ userId: 'a2', newRole: 'customer' })).success, true);
});

test('0 dòng được cập nhật (RLS) là thất bại, không ghi nhật ký', async (t) => {
  const writes = fakeSupabase(t, { users: [boss, cust], replies: { 'user_profiles.update': { data: [] } } });
  const res = await userRoleService.changeUserRole({ userId: 'u1', newRole: 'lab' });
  assert.equal(res.success, false);
  assert.match(res.error ?? '', /Chưa đổi được vai trò/);
  assert.equal(audits(writes).length, 0);
});

test('nhật ký bị từ chối: vai trò đã đổi, báo cảnh báo', async (t) => {
  fakeSupabase(t, { users: [boss, cust], replies: { 'setting_audit.insert': { data: null, error: { message: 'bị chặn' } } } });
  const res = await userRoleService.changeUserRole({ userId: 'u1', newRole: 'lab' });
  assert.equal(res.success, true);
  assert.match(res.success ? (res.warning ?? '') : '', /chưa ghi được nhật ký/);
});

test('designer chưa có hồ sơ thì tạo hồ sơ', async (t) => {
  const writes = fakeSupabase(t, { users: [boss, cust] });
  assert.equal((await userRoleService.changeUserRole({ userId: 'u1', newRole: 'designer' })).success, true);
  const created = writes.find((w) => w.table === 'designer_profiles' && w.op === 'insert');
  assert.equal(created?.payload.display_name, 'An');
});

test('designer đã có hồ sơ thì không đụng hồ sơ (không tự gỡ đình chỉ)', async (t) => {
  const writes = fakeSupabase(t, { users: [boss, cust], designerProfiles: [{ id: 'd1', user_id: 'u1' }] });
  assert.equal((await userRoleService.changeUserRole({ userId: 'u1', newRole: 'designer' })).success, true);
  assert.equal(writes.filter((w) => w.table === 'designer_profiles').length, 0);
});

test('tạo hồ sơ designer lỗi thì báo lỗi một phần, vẫn có nhật ký', async (t) => {
  const writes = fakeSupabase(t, { users: [boss, cust], replies: { 'designer_profiles.insert': { error: { message: 'hỏng' } } } });
  const res = await userRoleService.changeUserRole({ userId: 'u1', newRole: 'designer' });
  assert.equal(res.success, false);
  assert.match(res.error ?? '', /Đã đổi vai trò nhưng/);
  assert.equal(audits(writes).length, 1);
});

test('hệ quả hiển thị: xưởng cần hồ sơ được duyệt; gỡ xưởng không thu hồi đơn đã giao', () => {
  assert.match(roleConsequences('customer', 'lab').join(' '), /hồ sơ xưởng.*duyệt/);
  assert.match(roleConsequences('lab', 'customer').join(' '), /đơn đã giao/);
  assert.match(roleConsequences('customer', 'admin').join(' '), /hoàn tiền/);
  assert.match(roleConsequences('admin', 'customer').join(' '), /Mất toàn bộ quyền quản trị/);
});
