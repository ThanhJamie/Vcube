import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOrderAlreadyConfirmed } from '../../src/backend/services/orderMoney';
import { OrderService } from '../../src/backend/services/orderService';
import { dbService } from '../../src/backend/supabase/database';
import { supabase } from '../../src/backend/supabase/client';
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

/** DB giả: chỉ có đường ĐỌC; mọi việc ghi phải đi qua MỘT lời gọi RPC. */
function fakeDb(
  t: import('node:test').TestContext,
  opts: { paymentStatus?: string; rpcStatus?: string; rpcError?: string; detailFails?: boolean } = {},
) {
  const calls: { name: string; args: any }[] = [];
  let reads = 0;
  const order = {
    id: 'o1',
    orderNumber: '#1',
    statusStageIndex: 0,
    items: [
      { id: 'p1', productId: 'p1', type: 'physical', name: 'A', price: 100_000, quantity: 1 },
      { id: 'p2', productId: 'p2', type: 'digital', name: 'Tệp B', price: 50_000, quantity: 1 },
    ],
    // `isPaid` do client khai lúc tạo đơn KHÔNG được coi là đã thu tiền.
    payment: { status: opts.paymentStatus ?? 'awaiting_payment', isPaid: true, total: 150_000, shippingFee: 0 },
  };
  const stub = (name: string, fn: (...args: any[]) => unknown) =>
    t.mock.method(dbService as any, name, async (...args: any[]) => fn(...args));

  stub('getOrderById', () => {
    reads += 1;
    if (opts.detailFails && reads > 1) throw new Error('mất mạng');
    return order;
  });
  stub('getOrderItems', () => []);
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
  for (const write of ['insertOrderItems', 'deleteOrderItemsByIds', 'insertPaymentTransaction', 'insertOrderFiles', 'updateOrderPaymentSnapshot']) {
    stub(write, () => assert.fail(`client không được tự ghi: ${write}`));
  }
  t.mock.method(supabase as any, 'rpc', async (name: string, args: any) => {
    calls.push({ name, args });
    if (name !== 'confirm_manual_payment') return { data: null, error: { message: `rpc lạ ${name}` } };
    if (opts.rpcError) return { data: null, error: { message: opts.rpcError } };
    return { data: { status: opts.rpcStatus ?? 'confirmed' }, error: null };
  });
  t.mock.method(inAppNotificationProvider as any, 'send', async () => undefined);
  return calls;
}

test('xac nhan = dung mot RPC, gui du dong tien va snapshot', async (t) => {
  const calls = fakeDb(t);
  const result = await OrderService.confirmManualPayment('o1', { method: 'vietqr', note: 'ok' });
  assert.equal(result.status, 'confirmed');
  assert.equal(calls.length, 1);
  const { args } = calls[0];
  assert.equal(args.p_order_id, 'o1');
  assert.equal(args.p_amount, 150_000);
  assert.equal(args.p_method, 'vietqr');
  assert.equal(args.p_note, 'ok');
  assert.deepEqual(args.p_items.map((r: any) => [r.product_id, r.fulfillment]), [['p1', 'print'], ['p2', 'digital']]);
  assert.equal(args.p_snapshot.subtotal_amount, 150_000);
  assert.equal(args.p_snapshot.platform_fee_amount, null);
  // Không có order_files trả về cho dòng số ⇒ nói rõ, không bịa.
  assert.ok(result.missingConfig.some((note) => note.includes('Tệp B')));
});

test('may chu bao da xac nhan thi tra already_confirmed', async (t) => {
  fakeDb(t, { rpcStatus: 'already_confirmed' });
  assert.equal((await OrderService.confirmManualPayment('o1')).status, 'already_confirmed');
});

test('don da paid thi khong goi RPC', async (t) => {
  const calls = fakeDb(t, { paymentStatus: 'paid' });
  assert.equal((await OrderService.confirmManualPayment('o1')).status, 'already_confirmed');
  assert.equal(calls.length, 0);
});

test('RPC loi (vi du SQL chua ap) thi failed, khong co duong ghi du phong', async (t) => {
  fakeDb(t, { rpcError: 'Could not find the function public.confirm_manual_payment' });
  const result = await OrderService.confirmManualPayment('o1');
  assert.equal(result.status, 'failed');
  assert.match(result.error ?? '', /confirm_manual_payment/);
});

test('RPC xong ma doc lai loi thi van bao confirmed', async (t) => {
  fakeDb(t, { detailFails: true });
  const result = await OrderService.confirmManualPayment('o1');
  assert.equal(result.status, 'confirmed');
  assert.equal(result.order.payment.status, 'paid');
});
