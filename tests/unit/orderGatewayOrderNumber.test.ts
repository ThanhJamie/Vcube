/** Máy chủ đổi mã đơn khi trùng ⇒ hướng dẫn chuyển khoản hiển thị cho khách phải đổi theo. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { supabase } from '../../src/backend/supabase/client';
import { RpcOrderGateway, type OrderDraft } from '../../src/backend/services/orderGateway';

test('noi dung chuyen khoan theo ma don may chu tra ve', async (t) => {
  t.mock.method(supabase as any, 'rpc', async () => ({
    data: [{ order_id: 'o1', order_number: '#LAYTR1X-222222222222', secure_access_token: 'sec_x' }],
    error: null,
  }));
  const draft = {
    orderNumber: '#LAYTR1X-111111111111',
    items: [],
    shippingAddress: {},
    payment: {
      transferInstructions: {
        transferContent: '#LAYTR1X-111111111111',
        lines: ['Ngân hàng: X', 'Nội dung chuyển khoản: #LAYTR1X-111111111111'],
      },
    },
  } as unknown as OrderDraft;
  const saved = await new RpcOrderGateway().createOrder(draft, { idempotencyKey: 'k'.repeat(16) });
  assert.equal(saved.payment.transferInstructions?.transferContent, '#LAYTR1X-222222222222');
  assert.deepEqual(saved.payment.transferInstructions?.lines, ['Ngân hàng: X', 'Nội dung chuyển khoản: #LAYTR1X-222222222222']);
});
