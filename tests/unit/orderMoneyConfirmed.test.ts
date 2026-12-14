import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOrderAlreadyConfirmed } from '../../src/backend/services/orderMoney';
import { OrderService } from '../../src/backend/services/orderService';
import { dbService } from '../../src/backend/supabase/database';
import { inAppNotificationProvider } from '../../src/backend/integrations/notificationProvider';

test('co order_items nhung chua paid thi KHONG coi la da xac nhan', () => {
  assert.equal(
    isOrderAlreadyConfirmed({ paymentStatus: 'awaiting_payment', orderItems: [{ id: 'i1' }] }),
    false,
  );
});

test('paid hoac co transaction paid thi coi la da xac nhan; pending thi khong', () => {
  assert.equal(isOrderAlreadyConfirmed({ paymentStatus: 'paid' }), true);
  assert.equal(isOrderAlreadyConfirmed({ isPaid: true }), true);
  assert.equal(isOrderAlreadyConfirmed({ paymentTransactions: [{ status: 'paid' }] }), true);
  assert.equal(isOrderAlreadyConfirmed({ paymentTransactions: [{ status: 'pending' }] }), false);
});

/** DB giả: đơn chưa paid, còn 1 dòng `order_items` của lần confirm chết giữa chừng. */
function fakeDb(t: import('node:test').TestContext, opts: { deleteWorks?: boolean; readFails?: boolean } = {}) {
  const state = { items: [{ id: 'stale-1' }] as { id: string }[], inserted: 0 };
  const order = {
    id: 'o1',
    orderNumber: '#1',
    statusStageIndex: 0,
    items: [{ id: 'p1', type: 'physical', name: 'A', price: 100_000, quantity: 1 }],
    payment: { status: 'awaiting_payment', isPaid: false, total: 100_000, shippingFee: 0 },
  };
  const stub = (name: string, fn: (...args: any[]) => unknown) =>
    t.mock.method(dbService as any, name, async (...args: any[]) => fn(...args));

  stub('getOrderById', () => order);
  stub('getOrderItems', () => {
    if (opts.readFails) throw new Error('mất mạng');
    return [...state.items];
  });
  stub('getPaymentTransactions', () => []);
  stub('getOrderFiles', () => []);
  stub('getPricingGlobalMoneyConfig', () => ({
    vatPercent: null,
    marketplaceFeePercent: null,
    marketplaceFixedFeeVnd: null,
    defaultWorkshopCommissionPercent: null,
  }));
  stub('getPricingConfig', () => null);
  stub('getProductsByIds', () => []);
  stub('getDesignerRoyaltyByNames', () => ({}));
  stub('deleteOrderItemsByIds', (ids: string[]) => {
    if (opts.deleteWorks !== false) state.items = state.items.filter((i) => !ids.includes(i.id));
    return { success: true };
  });
  stub('insertOrderItems', (rows: { id: string }[]) => {
    state.inserted += 1;
    state.items.push(...rows.map((r) => ({ id: String(r.id) })));
    return { success: true };
  });
  stub('insertPaymentTransaction', () => ({ success: true }));
  stub('updateOrderPaymentSnapshot', () => ({ success: true }));
  t.mock.method(inAppNotificationProvider as any, 'send', async () => undefined);
  return state;
}

test('confirm lai don do dang van chi con dung mot bo dong tien', async (t) => {
  const state = fakeDb(t);
  const result = await OrderService.confirmManualPayment('o1');
  assert.equal(result.status, 'confirmed');
  assert.equal(state.items.length, 1);
  assert.notEqual(state.items[0].id, 'stale-1');
});

test('khong xoa duoc dong cu (RLS im lang) thi dung, khong chen them', async (t) => {
  const state = fakeDb(t, { deleteWorks: false });
  const result = await OrderService.confirmManualPayment('o1');
  assert.equal(result.status, 'failed');
  assert.equal(state.inserted, 0);
});

test('khong doc duoc trang thai cu thi dung, khong ghi gi', async (t) => {
  const state = fakeDb(t, { readFails: true });
  const result = await OrderService.confirmManualPayment('o1');
  assert.equal(result.status, 'failed');
  assert.equal(state.inserted, 0);
});
