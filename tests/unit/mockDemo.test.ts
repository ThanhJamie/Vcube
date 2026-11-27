/**
 * Unit test — M5-03: kịch bản demo mock 4 actor.
 *
 * Vì sao quan trọng: tài liệu demo dễ trôi khỏi code thật (route đổi, nhãn nút đổi, hoặc vô tình
 * hứa "tiền thật"/dán URL Supabase). Test này khoá:
 *   1. Cấu trúc bắt buộc: 4 actor, route chính, reset, seed, Known limits/NOT RUN.
 *   2. Dữ liệu `[DEMO]` + mốc seed có thật trong fixtures (job-02, 6 published, 4 đơn…).
 *   3. Source guard: không URL Supabase, không PII thật, không câu hứa giao dịch thật.
 *
 * Giới hạn: chỉ đọc văn bản, KHÔNG render browser; browser smoke thuộc verifier/M5-02.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SCRIPT_URL = new URL('../../docs/demo/MOCK-DEMO-SCRIPT.md', import.meta.url);
const script = readFileSync(SCRIPT_URL, 'utf8');
const lines = script.split('\n');

function occurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

function assertIncludesAll(needles: readonly string[]): void {
  for (const needle of needles) {
    assert.ok(script.includes(needle), `kịch bản thiếu: ${needle}`);
  }
}

describe('M5-03 — kịch bản demo mock', () => {
  test('chạy được bằng mock mode và chỉ một tab', () => {
    assertIncludesAll([
      'VITE_MOCK_MARKETPLACE=true npm run dev',
      'http://localhost:3000',
      'một tab',
      'sessionStorage',
      'DEMO',
    ]);
    assert.ok(script.length > 4000, 'kịch bản quá ngắn để chạy được 4 actor');
  });

  test('có đủ 4 actor và cột giới hạn cho từng actor', () => {
    assert.match(script, /## 2\. Buyer/);
    assert.match(script, /## 3\. Designer/);
    assert.match(script, /## 4\. Workshop/);
    assert.match(script, /## 5\. Admin/);
    assert.ok(
      occurrences(script, 'Giới hạn / không phải thật') >= 4,
      'mỗi bảng actor phải có cột giới hạn'
    );
  });

  test('nhắc đủ các route chính của 4 actor', () => {
    assertIncludesAll([
      '/explore',
      '/products/demo-product-03',
      '/cart',
      '/checkout',
      '/orders',
      '/tracking/<orderId>',
      '/assets',
      '/quote',
      '/designer/overview',
      '/designer/models',
      '/designer/payouts',
      '/lab/queue',
      '/admin/overview',
      '/admin/orders',
      '/admin/products',
      '/admin/designers',
      '/admin/customers',
      '/admin/settings',
    ]);
  });

  test('Buyer: catalog 6 published → digital paid → tải 3 lượt → RFQ → tracking', () => {
    assertIncludesAll([
      '6 sản phẩm published',
      '[DEMO] Khớp nối tham số',
      '129.000 ₫',
      '139.320 ₫',
      'payment.tax=0',
      'Mua tệp CAD',
      'TIẾN HÀNH THANH TOÁN',
      'XÁC NHẬN & TẠO ĐƠN DEMO',
      'không cần địa chỉ giao hàng',
      'Thanh toán DEMO — đã xác nhận',
      'DEMO-DH-',
      'Tải Giấy Phép DEMO',
      '0/3',
      '3/3',
      'Đã hết lượt tải',
      'Gửi yêu cầu báo giá (DEMO)',
      'DEMO-LICENSE.txt',
    ]);
  });

  test('Designer: doanh thu/royalty, publish nháp, payout idempotent', () => {
    assertIncludesAll([
      'Doanh thu gộp tệp số (DEMO)',
      'Hoa hồng tác giả (DEMO)',
      'Đăng bán (demo)',
      'Tạo payout DEMO',
      '28.350',
      '15%',
      '12%',
      'idempotent',
      'không upload file thật',
    ]);
  });

  test('Workshop: quote v2/superseded, accept/job, QC fail→pass, ship bằng demo-job-02', () => {
    assertIncludesAll([
      'demo-rfq-01',
      'Báo giá (DEMO)',
      'superseded',
      'Chấp nhận',
      'Nhận việc',
      'demo-job-02',
      'QC chưa đạt',
      'QC đạt',
      'Ghi nhận vận chuyển (DEMO)',
      'DEMO-ABC123',
      'orders.carrier',
    ]);
  });

  test('Admin: 4 hàng đợi, confirm/refund/assign, publish, royalty, KYC/NDA/promote, settings', () => {
    assertIncludesAll([
      'Chờ thanh toán',
      'Chưa xác minh tệp in',
      'Chưa gán xưởng',
      'Quá hạn giao',
      'Chờ thanh toán = 1',
      'Chưa xác minh tệp in = 2',
      'Chưa gán xưởng = 1',
      'Quá hạn giao = 0',
      'Xác nhận đã nhận tiền',
      'Hoàn tiền',
      'Phân bổ',
      '[DEMO] Kẹp giữ cáp (chờ duyệt)',
      'Đang bán',
      'Cấp quyền nhà thiết kế',
      'NDA',
      'KYC',
      'cài đặt đọc từ fixture [DEMO]',
    ]);
  });

  test('Admin subrole: Ops/Catalog/Finance/Support + 403 direct URL', () => {
    assertIncludesAll([
      'DEMO · Vận hành',
      'DEMO · Danh mục',
      'DEMO · Tài chính',
      'DEMO · Hỗ trợ',
      '403 mock',
      'Không có quyền xem mục',
      'vcube_demo_admin_role',
      'không cấp quyền DB',
    ]);
  });

  test('Reset: nút, key sessionStorage, giữ role, per-tab', () => {
    assertIncludesAll([
      'Đặt lại dữ liệu demo',
      'vcube_mock_marketplace_v1',
      'vcube_demo_role',
      'vcube_demo_admin_role',
      'byte-for-byte',
      'per-tab',
    ]);
  });

  test('Seed state khớp fixtures và nhãn [DEMO] xuất hiện đủ', () => {
    assertIncludesAll([
      '4 đơn',
      '2 quyền tải',
      '2 RFQ',
      '2 job in',
      '1 bản ghi QC',
      '0 vận chuyển',
      '4 bút toán ledger',
      'demo-job-01',
      'demo-job-02',
      'demo-order-04',
      'DEMO-ORD-0001',
    ]);
    assert.ok(
      occurrences(script, '[DEMO]') >= 12,
      'dữ liệu demo phải được dán nhãn [DEMO] xuyên suốt'
    );
    for (const heading of ['## 2. Buyer', '## 3. Designer', '## 4. Workshop', '## 5. Admin']) {
      const start = script.indexOf(heading);
      const end = script.indexOf('\n## ', start + heading.length);
      const section = script.slice(start, end === -1 ? script.length : end);
      assert.ok(section.includes('[DEMO]'), `${heading} phải có ít nhất một nhãn [DEMO]`);
    }
  });

  test('Có mục Known limits/NOT RUN với đủ giới hạn đã biết', () => {
    assert.match(script, /## 7\. Known limits \/ NOT RUN/);
    assertIncludesAll([
      'Guest token',
      'VietQR',
      'Upload CAD/Storage',
      'DB/RLS live gates',
      'VAT của đơn demo',
      'Payout xưởng',
      'clawback',
      'So sánh máy',
      'skip link',
      'tabindex="-1"',
      'Một tab',
      'NOT RUN',
    ]);
  });

  test('Source guard: không URL Supabase, không PII thật, không hứa tiền thật', () => {
    assert.ok(!/supabase\.(co|com)/i.test(script), 'không được dán URL Supabase');
    assert.ok(!/postgres(ql)?:\/\//i.test(script), 'không được dán DSN Postgres');
    assert.ok(!/@gmail\.com|@yahoo\.|@outlook\./i.test(script), 'không dùng email PII thật');
    assert.ok(!/\+84/.test(script), 'không dùng số điện thoại thật');

    const urls = script.match(/https?:\/\/[^\s)\]`]+/g) ?? [];
    for (const url of urls) {
      assert.ok(
        url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1'),
        `URL ngoài localhost không được có trong kịch bản: ${url}`
      );
    }

    // Mọi câu nói về tiền/giao dịch thật phải là phủ định hoặc gắn DEMO/mock.
    const moneyClaims = ['tiền thật', 'giao dịch thật', 'thanh toán thật', 'chuyển khoản thật'];
    for (const line of lines) {
      const lower = line.toLowerCase();
      for (const claim of moneyClaims) {
        if (!lower.includes(claim)) continue;
        assert.ok(
          /không|chưa|demo|mock|not run|không phải/.test(lower),
          `dòng hứa giao dịch thật: ${line}`
        );
      }
    }

    assert.ok(!/đã thanh toán thật|đã trả thật|đã giao thật/i.test(script));
  });
});
