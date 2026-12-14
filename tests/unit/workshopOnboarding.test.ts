/**
 * WS-2 — nộp lại hồ sơ onboarding KHÔNG được nhân bản máy in / vật liệu.
 * Client Supabase giả giữ hàng trong RAM để đếm đúng số hàng sau mỗi lần nộp.
 */
import { describe, test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { supabase } from '../../src/backend/supabase/client';
import {
  findOnboardingProfile,
  saveDeclaredFleet,
} from '../../src/backend/services/workshop/onboarding';

type Row = Record<string, any>;

function fakeDb(t: TestContext, seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = {
    workshop_profiles: [],
    workshop_machines: [],
    workshop_materials: [],
    ...seed,
  };
  /** `insert` = tên hàng bị từ chối; `select` = bảng không đọc được. */
  const failing = { insert: new Set<string>(), select: new Set<string>() };
  let nextId = 0;

  t.mock.method(supabase as any, 'from', (table: string) => {
    const filters: [string, unknown][] = [];
    let op: 'select' | 'insert' | 'update' = 'select';
    let payload: Row = {};
    const run = () => {
      const match = (r: Row) => filters.every(([k, v]) => r[k] === v);
      if (op === 'insert') {
        if (failing.insert.has(payload.name)) return { data: null, error: { message: 'mất mạng' } };
        const row = { id: `row-${++nextId}`, ...payload };
        tables[table].push(row);
        return { data: [{ id: row.id }], error: null };
      }
      if (op === 'update') {
        const hit = tables[table].filter(match);
        hit.forEach((r) => Object.assign(r, payload));
        return { data: hit.map((r) => ({ id: r.id })), error: null };
      }
      if (failing.select.has(table)) return { data: null, error: { message: 'mất mạng' } };
      return { data: tables[table].filter(match).map((r) => ({ ...r })), error: null };
    };
    const query: any = {
      select: () => query,
      order: () => query,
      eq: (k: string, v: unknown) => (filters.push([k, v]), query),
      insert: (p: Row) => ((op = 'insert'), (payload = p), query),
      update: (p: Row) => ((op = 'update'), (payload = p), query),
      then: (resolve: (v: unknown) => unknown) => resolve(run()),
    };
    return query;
  });
  return { tables, failing };
}

const machine = (name: string) => ({
  name,
  technology: 'FDM',
  bedDimensions: { x: 256, y: 256, z: 256 },
  status: 'Free',
  hourlyRate: null,
});
const material = (name: string, color = 'Đen Titan') => ({
  name,
  type: 'PLA',
  color,
  currentStockGrams: 1000,
  lowStockThresholdGrams: 200,
  pricePerKg: 250000,
  stockStatus: 'Tracking',
});

const machines = [machine('X1C #01'), machine('X1C #02')];
const materials = [material('PLA+'), material('PLA+', 'Trắng Sứ')];

describe('saveDeclaredFleet', () => {
  test('nộp hai lần vẫn đúng số hàng', async (t) => {
    const { tables } = fakeDb(t);
    await saveDeclaredFleet('ws1', machines, materials);
    const second = await saveDeclaredFleet('ws1', machines, materials);
    assert.deepEqual(second, { machineFails: 0, materialFails: 0 });
    assert.equal(tables.workshop_machines.length, 2);
    assert.equal(tables.workshop_materials.length, 2);
  });

  test('lần đầu hỏng một phần, nộp lại chỉ bù hàng còn thiếu', async (t) => {
    const { tables, failing } = fakeDb(t);
    failing.insert.add('X1C #02');
    failing.insert.add('PLA+');
    const first = await saveDeclaredFleet('ws1', machines, materials);
    assert.deepEqual(first, { machineFails: 1, materialFails: 2 });
    failing.insert.clear();
    await saveDeclaredFleet('ws1', machines, materials);
    assert.equal(tables.workshop_machines.length, 2);
    assert.equal(tables.workshop_materials.length, 2);
  });

  test('hai máy trùng tên là hai hàng, nộp lại vẫn hai hàng', async (t) => {
    const { tables } = fakeDb(t);
    const twins = [machine('Ender'), machine('Ender')];
    await saveDeclaredFleet('ws1', twins, []);
    await saveDeclaredFleet('ws1', twins, []);
    assert.equal(tables.workshop_machines.length, 2);
    assert.equal(new Set(tables.workshop_machines.map((r) => r.id)).size, 2);
  });

  test('khác hoa thường / khoảng trắng vẫn là cùng một hàng', async (t) => {
    const { tables } = fakeDb(t);
    await saveDeclaredFleet('ws1', [machine('Ender')], [material('PLA+')]);
    await saveDeclaredFleet('ws1', [machine(' ender ')], [material('pla+', 'đen titan')]);
    assert.equal(tables.workshop_machines.length, 1);
    assert.equal(tables.workshop_materials.length, 1);
  });

  test('giữ trạng thái, hãng và đơn giá đã có khi wizard không khai', async (t) => {
    const { tables } = fakeDb(t, {
      workshop_machines: [
        { id: 'm1', workshop_id: 'ws1', name: 'X1C #01', brand: 'Bambu', model: 'X1C', status: 'Busy', hourly_rate: 15000 },
      ],
    });
    await saveDeclaredFleet('ws1', [machine('X1C #01')], []);
    const [row] = tables.workshop_machines;
    assert.equal(row.status, 'Busy');
    assert.equal(row.brand, 'Bambu');
    assert.equal(row.model, 'X1C');
    assert.equal(row.hourly_rate, 15000);
  });

  test('không đọc được hàng hiện có thì KHÔNG chèn mù', async (t) => {
    const { tables, failing } = fakeDb(t);
    failing.select.add('workshop_machines');
    failing.select.add('workshop_materials');
    const res = await saveDeclaredFleet('ws1', machines, materials);
    assert.deepEqual(res, { machineFails: 2, materialFails: 2 });
    assert.equal(tables.workshop_machines.length, 0);
    assert.equal(tables.workshop_materials.length, 0);
  });
});

describe('findOnboardingProfile', () => {
  const profile = (id: string, status: string) => ({ id, user_id: 'u1', verified_status: status });

  test('chưa có hồ sơ: id = null', async (t) => {
    fakeDb(t);
    assert.deepEqual(await findOnboardingProfile('u1'), { id: null });
  });

  test('hồ sơ Pending: dùng lại id', async (t) => {
    fakeDb(t, { workshop_profiles: [profile('p1', 'Pending')] });
    assert.deepEqual(await findOnboardingProfile('u1'), { id: 'p1' });
  });

  test('đọc lỗi: chặn nộp, không tạo hồ sơ thứ hai', async (t) => {
    const { failing } = fakeDb(t);
    failing.select.add('workshop_profiles');
    assert.ok((await findOnboardingProfile('u1')).error);
  });

  for (const status of ['Verified', 'Suspended']) {
    test(`đã có hồ sơ ${status}: chặn nộp`, async (t) => {
      fakeDb(t, { workshop_profiles: [profile('p2', 'Pending'), profile('p1', status)] });
      assert.ok((await findOnboardingProfile('u1')).error);
    });
  }
});
