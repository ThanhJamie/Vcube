import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { supabase } from '../../src/backend/supabase/client';
import { addMyInventoryLog } from '../../src/backend/services/workshop/inventory';

/** Client giả: ghi lại mọi UPDATE; `stock` là tồn máy chủ SAU khi trigger đã chạy. */
function fakeSupabase(t: TestContext, stock: number) {
  const updates: Record<string, unknown>[] = [];
  t.mock.method(supabase as any, 'from', (table: string) => {
    let result = {
      data: table === 'material_inventory_logs'
        ? [{ id: 'log-1' }]
        : [{ current_stock_grams: stock, low_stock_threshold_grams: 500 }],
      error: null,
    };
    const query: any = {
      insert: () => query,
      select: () => query,
      eq: () => query,
      update: (payload: Record<string, unknown>) => {
        updates.push(payload);
        result = { data: [{ id: 'm1' } as any], error: null };
        return query;
      },
      then: (resolve: (v: unknown) => unknown) => resolve(result),
    };
    return query;
  });
  return updates;
}

const base = { workshopProfileId: 'w1', materialId: 'm1', grams: 100 };

for (const action of ['Import', 'Export'] as const) {
  test(`${action}: trigger la writer duy nhat, service chi doc lai ton`, async (t) => {
    const updates = fakeSupabase(t, 900);
    const res = await addMyInventoryLog({ ...base, action });
    assert.equal(updates.length, 0);
    assert.equal(res.success && res.stockUpdated, true);
    assert.equal(res.success && res.newStockGrams, 900);
  });
}

test('Adjustment: trigger bo qua nen service dat ton theo so dem', async (t) => {
  const updates = fakeSupabase(t, 900);
  const res = await addMyInventoryLog({ ...base, action: 'Adjustment' });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].current_stock_grams, 100);
  assert.equal(res.success && res.newStockGrams, 100);
});
