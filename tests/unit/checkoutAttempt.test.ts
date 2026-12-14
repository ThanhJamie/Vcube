/**
 * COM-2 — mã đơn gần như không thể trùng, và một lần đặt hàng (kể cả bấm lại) chỉ có MỘT mã.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCheckoutAttempt } from '../../src/frontend/lib/checkoutAttempt';
import { RpcOrderGateway, type OrderDraft } from '../../src/backend/services/orderGateway';
import { supabase } from '../../src/backend/supabase/client';

test('ma don 12 chu so, vua noi dung chuyen khoan 25 ky tu', () => {
  const { orderNumber } = createCheckoutAttempt();
  assert.match(orderNumber, /^#LAYTR1X-\d{12}$/u);
  assert.ok(orderNumber.length <= 25);
});

test('khong trung tren 20000 lan sinh; khoa idempotency du dai cho RPC', () => {
  const attempts = Array.from({ length: 20_000 }, createCheckoutAttempt);
  assert.equal(new Set(attempts.map((a) => a.orderNumber)).size, attempts.length);
  assert.equal(new Set(attempts.map((a) => a.idempotencyKey)).size, attempts.length);
  assert.ok(attempts.every((a) => a.idempotencyKey.length >= 16));
});

test('bam lai cung mot lan dat gui cung khoa va cung ma don', async () => {
  const sent: { key: string; number: string }[] = [];
  const original = supabase.rpc;
  // Máy chủ giả: khoá đã có thì trả đơn cũ, như `create_order_atomic`.
  const stored = new Map<string, string>();
  (supabase as any).rpc = async (_fn: string, args: any) => {
    const key = args.p_idempotency_key as string;
    sent.push({ key, number: args.p_order.order_number });
    if (!stored.has(key)) stored.set(key, args.p_order.order_number);
    return { data: [{ order_id: 'ord-1', order_number: stored.get(key), secure_access_token: 'sec_token_1' }], error: null };
  };
  try {
    const attempt = createCheckoutAttempt();
    const draft = { orderNumber: attempt.orderNumber, items: [] } as unknown as OrderDraft;
    const gateway = new RpcOrderGateway();
    const first = await gateway.createOrder(draft, { idempotencyKey: attempt.idempotencyKey });
    const retry = await gateway.createOrder(draft, { idempotencyKey: attempt.idempotencyKey });
    assert.deepEqual(sent[0], sent[1]);
    assert.equal(stored.size, 1);
    assert.equal(retry.orderNumber, first.orderNumber);
    assert.equal(retry.orderNumber, attempt.orderNumber);
  } finally {
    (supabase as any).rpc = original;
  }
});
