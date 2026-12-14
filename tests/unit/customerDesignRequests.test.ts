/**
 * Unit test — luồng KHÁCH của yêu cầu thiết kế CAD (`customDesignService` + luật hiển thị).
 *
 * Bất biến:
 *   1. chỉ đọc yêu cầu của CHÍNH khách (RLS còn cho designer/admin thấy hàng khác);
 *   2. lỗi tải KHÔNG được biến thành "chưa có yêu cầu";
 *   3. `declined` không hiện thành "Hoàn thành";
 *   4. tên nhà thiết kế không mang hậu tố "(Bạn)" của màn designer;
 *   5. gửi trả lời bị RLS chặn (0 hàng) KHÔNG được báo thành công;
 *   6. giá báo chỉ lấy từ tin nhắn của nhà thiết kế.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://com3-test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'sb_publishable_com3_test';

const { supabase } = await import('../../src/backend/supabase/client');
const { customDesignService } = await import('../../src/backend/services/customDesignService');
const { latestDesignerQuote, designRequestStatus } = await import('../../src/frontend/lib/designRequest');

type Result = { data: unknown; error: { message: string } | null };
type Call = [string, ...unknown[]];

/** Query builder giả: ghi lại lời gọi, trả lần lượt từng kết quả cho mỗi `from()`. */
function stubDb(...results: Result[]): Call[] {
  const calls: Call[] = [];
  (supabase as unknown as { from: (t: string) => unknown }).from = (table: string) => {
    const result = results.shift() ?? { data: null, error: { message: 'unexpected call' } };
    calls.push(['from', table]);
    const builder: Record<string, unknown> = {
      then: (resolve: (r: Result) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject),
    };
    for (const name of ['select', 'eq', 'order', 'update', 'single']) {
      builder[name] = (...args: unknown[]) => {
        calls.push([name, ...args]);
        return builder;
      };
    }
    return builder;
  };
  return calls;
}

const row = (over: Record<string, unknown> = {}) => ({
  id: 'req_1',
  customer_id: 'cus-1',
  designer_id: 'des-1',
  title: 'Vỏ hộp',
  status: 'quoted',
  updated_at: '2026-12-10T08:30:00Z',
  created_at: '2026-12-09T08:30:00Z',
  messages: [
    { id: 'm1', sender: 'client', senderName: 'An', text: 'Cần vỏ hộp', time: '15:00' },
    {
      id: 'm2',
      sender: 'designer',
      senderName: 'Bình (Bạn)',
      text: 'Báo giá',
      time: '16:00',
      quote: { amount: 500000, currency: 'VND', description: 'CAD', status: 'sent' },
    },
  ],
  ...over,
});

describe('customDesignService.listMyRequests', () => {
  test('lọc theo customer_id và giữ thông tin khách cần', async () => {
    const calls = stubDb({ data: [row()], error: null });
    const res = await customDesignService.listMyRequests('cus-1');
    assert.ok(res.success);
    assert.deepEqual(calls.find((c) => c[0] === 'eq'), ['eq', 'customer_id', 'cus-1']);
    const [req] = res.data;
    assert.equal(req.hasDesigner, true);
    assert.equal(req.declined, false);
    assert.equal(req.updatedAt, '2026-12-10T08:30:00Z');
    assert.equal(req.messages[1].senderName, 'Bình');
  });

  test('lỗi DB ⇒ fail, không phải danh sách rỗng', async () => {
    stubDb({ data: null, error: { message: 'permission denied' } });
    const res = await customDesignService.listMyRequests('cus-1');
    assert.equal(res.success, false);
    assert.equal(res.error, 'permission denied');
  });

  test('thiếu uid ⇒ fail, không truy vấn', async () => {
    const calls = stubDb();
    const res = await customDesignService.listMyRequests('');
    assert.equal(res.success, false);
    assert.equal(calls.length, 0);
  });

  test('declined được đánh dấu riêng', async () => {
    stubDb({ data: [row({ status: 'declined', designer_id: null })], error: null });
    const res = await customDesignService.listMyRequests('cus-1');
    assert.ok(res.success);
    assert.equal(res.data[0].declined, true);
    assert.equal(res.data[0].hasDesigner, false);
    assert.equal(designRequestStatus(res.data[0]).label, 'Đã từ chối');
  });
});

describe('customDesignService.appendMessage', () => {
  const message = { id: 'm3', sender: 'client' as const, senderName: 'An', senderInitials: 'AN', time: '17:00', text: 'OK' };

  test('nối vào luồng cũ', async () => {
    const calls = stubDb(
      { data: { messages: [{ id: 'm1' }] }, error: null },
      { data: [{ id: 'req_1' }], error: null },
    );
    const res = await customDesignService.appendMessage('req_1', message);
    assert.equal(res.success, true);
    const update = calls.find((c) => c[0] === 'update')?.[1] as { messages: { id: string }[] };
    assert.deepEqual(update.messages.map((m) => m.id), ['m1', 'm3']);
  });

  test('0 hàng được cập nhật ⇒ không báo thành công', async () => {
    stubDb({ data: { messages: [] }, error: null }, { data: [], error: null });
    const res = await customDesignService.appendMessage('req_1', message);
    assert.equal(res.success, false);
  });
});

describe('latestDesignerQuote', () => {
  const quote = (amount: number) => ({ amount, currency: 'VND', description: '', status: 'sent' as const });
  const msg = (sender: 'client' | 'designer', amount?: number) => ({
    id: String(amount), sender, senderName: '', senderInitials: '', time: '', text: '',
    quote: amount === undefined ? undefined : quote(amount),
  });

  test('lấy báo giá mới nhất của nhà thiết kế, bỏ qua số do phía khách ghi', () => {
    assert.equal(latestDesignerQuote([msg('designer', 1), msg('designer', 2), msg('client', 3)])?.amount, 2);
  });

  test('số tiền 0 hoặc không có báo giá ⇒ null', () => {
    assert.equal(latestDesignerQuote([msg('designer', 0), msg('designer')]), null);
  });
});
