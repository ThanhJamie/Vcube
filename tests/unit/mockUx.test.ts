/**
 * Unit test — M5-01: data-honesty/UX fixes (mock phase, live giữ nguyên).
 *
 * Vì sao quan trọng: demo dễ trôi thành "giao diện nói dối" — địa chỉ vật lý cho đơn tệp số,
 * pipeline 8 nấc tự đặt nhãn riêng ở từng màn, toast "đã lưu" khi chưa có writer, hoặc
 * `0` thật bị hiển thị thành `—`. Test này khoá BA thứ:
 *   1. HÀNH VI: nguồn nhãn pipeline (`MES_PIPELINE_STAGES` + `stageIndexFromStatus`).
 *   2. CALL-SITE: MyOrders dùng đúng helper thay vì tự suy nấc/label; đơn digital không đòi
 *      địa chỉ, không hứa tracking khi thiếu mã, bảo hành mock không phải button.
 *   3. THỨ TỰ COMMIT: toast thành công của checkout/admin settings chỉ xuất hiện SAU khi
 *      mock store/DB đã ghi (không có feedback trước commit).
 *
 * Giới hạn đã biết: đây là kiểm tra văn bản + helper thuần, KHÔNG render React; nó không bắt
 * được nhánh được dựng động qua biến. Browser check (M5-02) vẫn là cổng cuối.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  MES_PIPELINE_STAGES,
  mesStage,
  stageIndexFromStatus,
} from '../../src/frontend/components/OrderProgress';

const read = (rel: string): string => readFileSync(join(process.cwd(), rel), 'utf8');

const orderProgressSrc = read('src/frontend/components/OrderProgress.tsx');
const myOrdersSrc = read('src/frontend/views/MyOrdersView.tsx');
const checkoutSrc = read('src/frontend/views/CheckoutView.tsx');
const group0Src = read('src/frontend/components/admin/groups/Group0OverviewPanel.tsx');
const adminSettingsSrc = read('src/frontend/components/admin/AdminSettingsPanel.tsx');

/** Vị trí chuỗi bắt buộc phải có — fail sớm với thông điệp đọc được. */
function indexOrFail(haystack: string, needle: string): number {
  const index = haystack.indexOf(needle);
  assert.ok(index >= 0, `không tìm thấy: ${needle}`);
  return index;
}

describe('pipeline 8 nấc — một nguồn nhãn', () => {
  test('đủ 8 nấc, bước tuần tự, id duy nhất', () => {
    assert.equal(MES_PIPELINE_STAGES.length, 8);
    assert.deepEqual(
      MES_PIPELINE_STAGES.map((stage) => stage.step),
      [1, 2, 3, 4, 5, 6, 7, 8],
    );
    assert.equal(new Set(MES_PIPELINE_STAGES.map((stage) => stage.id)).size, 8);
  });

  test('mesStage trả đúng nhãn dùng chung, id lạ ⇒ null', () => {
    assert.equal(mesStage('printing')?.label, 'Đang in 3D');
    assert.equal(mesStage('qc_check')?.shortLabel, 'Đo kiểm');
    assert.equal(mesStage('post_cure')?.shortLabel, 'Hậu kỳ');
    assert.equal(mesStage('khong-co'), null);
  });

  test('stageIndexFromStatus map trạng thái đã lưu, trạng thái lạ ⇒ null (không đoán)', () => {
    assert.equal(stageIndexFromStatus('pending_payment'), 0);
    assert.equal(stageIndexFromStatus('processing'), 1);
    assert.equal(stageIndexFromStatus('printing'), 4);
    assert.equal(stageIndexFromStatus('post_processing'), 5);
    assert.equal(stageIndexFromStatus('packaging'), 6);
    assert.equal(stageIndexFromStatus('shipping'), 7);
    assert.equal(stageIndexFromStatus('completed'), 7);
    assert.equal(stageIndexFromStatus('khong-co'), null);
  });

  test('MyOrders dùng helper pipeline, không tự suy nấc/label', () => {
    assert.match(myOrdersSrc, /import \{ OrderProgress, mesStage, stageIndexFromStatus \}/);
    assert.ok(myOrdersSrc.includes('ord.statusStageIndex ?? stageIndexFromStatus(ord.status)'));
    assert.ok(myOrdersSrc.includes("stageText('printing')"));
    assert.ok(myOrdersSrc.includes("stageText('post_cure', 'shortLabel')"));
    assert.ok(myOrdersSrc.includes("stageText('qc_check', 'shortLabel')"));
    // Bản đồ ternary cũ (completed?7 : shipping?7 : …) đã bị xoá khỏi call-site.
    assert.ok(!myOrdersSrc.includes("ord.status === 'completed' ? 7"));
    assert.ok(!myOrdersSrc.includes("'Hậu kỳ & QC'"));
  });

  test('OrderProgress không mặc định nấc/tiến độ lớp khi thiếu dữ liệu', () => {
    assert.ok(orderProgressSrc.includes('currentStageIndex: number | null'));
    assert.ok(orderProgressSrc.includes("'Chưa có dữ liệu từ xưởng'"));
    assert.ok(orderProgressSrc.includes('Nấc: — (chưa có dữ liệu từ xưởng)'));
  });
});

describe('MyOrders — digital, bảo hành, tracking, hoá đơn', () => {
  test('đơn chỉ tệp số không hiện/bắt địa chỉ vật lý', () => {
    assert.ok(myOrdersSrc.includes('const isDigitalOnly ='));
    assert.ok(myOrdersSrc.includes('Tệp số — không giao vật lý'));
    // Nhánh địa chỉ chỉ còn ở `else` của isDigitalOnly.
    assert.match(myOrdersSrc, /isDigitalOnly \? \([\s\S]*?Tệp số — không giao vật lý[\s\S]*?\) : \(/);
    // Không còn in địa chỉ trực tiếp mà không kiểm tra đơn số.
    assert.ok(!myOrdersSrc.includes('Giao tới: {ord.shippingAddress.fullName} ('));
  });

  test('đơn tệp số không render dây chuyền in 3D (pipeline chỉ cho đơn in)', () => {
    assert.ok(myOrdersSrc.includes('Đơn tệp số — không qua dây chuyền in 3D'));
    assert.match(myOrdersSrc, /\{isDigitalOnly \? \([\s\S]*?\) : \(\s*<>[\s\S]*?<OrderProgress/);
  });

  test('bảo hành mock là nhãn tĩnh, KHÔNG phải button giả', () => {
    const enabled = myOrdersSrc.match(/Bảo hành — chưa hỗ trợ trong demo/g) ?? [];
    assert.equal(enabled.length, 1);
    assert.match(
      myOrdersSrc,
      /<span[^>]*>\s*<Icon[^>]*\/>\s*Bảo hành — chưa hỗ trợ trong demo/,
    );
    assert.ok(!/<button[^>]*>[^<]*Bảo hành — chưa hỗ trợ/.test(myOrdersSrc));
  });

  test('không hứa hoàn tiền 24h ở danh sách/tracking khách', () => {
    assert.ok(!/24\s?h|24 giờ/i.test(myOrdersSrc));
    assert.ok(!/24\s?h|24 giờ/i.test(orderProgressSrc));
  });

  test('tracking chỉ hứa khi đơn có mã vận đơn thật', () => {
    assert.ok(myOrdersSrc.includes('const hasTrackingCode = Boolean(ord.carrier?.trackingCode);'));
    assert.match(myOrdersSrc, /isShipping\s*\?\s*hasTrackingCode\s*\?/);
    // Hàng header chỉ in hãng/mã khi có mã (không in tên hãng rỗng).
    assert.match(myOrdersSrc, /ord\.carrier\?\.trackingCode\s*\n?\s*\?/);
  });

  test('hoá đơn mở từ đơn đã có trong danh sách (nguồn commit), không dựng mã giả', () => {
    assert.ok(myOrdersSrc.includes('onOpenInvoice(ord)'));
    assert.ok(!myOrdersSrc.includes('HD-LAYTR1X-'));
  });
});

describe('Checkout — digital không địa chỉ, toast sau commit', () => {
  test('mock: cart không có dòng vật lý ⇒ ẩn địa chỉ, không bắt họ tên/SĐT', () => {
    assert.ok(checkoutSrc.includes('const mockNoShipping = mockMode && physicalItems.length === 0;'));
    assert.ok(checkoutSrc.includes('required={!mockNoShipping}'));
    assert.match(checkoutSrc, /\{!mockNoShipping && \(/);
    assert.ok(checkoutSrc.includes("'1. Thông Tin Liên Hệ Nhận Tệp'"));
  });

  test('mock: confirm payment TRƯỚC, kiểm paid TRƯỚC, toast sau cùng', () => {
    const confirmIdx = indexOrFail(
      checkoutSrc,
      'await getMarketplace().orders.confirmPayment',
    );
    const paidCheckIdx = indexOrFail(checkoutSrc, "paid.payment.status !== 'paid'");
    const toastIdx = indexOrFail(
      checkoutSrc,
      'showToast(`Đơn demo ${paid.orderNumber} đã thanh toán DEMO.`',
    );
    assert.ok(confirmIdx < paidCheckIdx, 'phải kiểm paid sau confirmPayment');
    assert.ok(paidCheckIdx < toastIdx, 'toast thành công chỉ sau khi đã xác nhận paid');
  });

  test('nhánh mock return trước gateway DB/live', () => {
    const mockBranchIdx = indexOrFail(checkoutSrc, 'if (mockMode) {');
    const gatewayIdx = indexOrFail(checkoutSrc, 'getOrderGateway().createOrder');
    assert.ok(mockBranchIdx < gatewayIdx);
    assert.ok(!checkoutSrc.slice(mockBranchIdx, gatewayIdx).includes('getOrderGateway('));
  });

  test('live: confetti + success chỉ sau createOrder thành công', () => {
    const createIdx = indexOrFail(checkoutSrc, 'const savedOrder = await getOrderGateway().createOrder');
    const confettiIdx = indexOrFail(checkoutSrc, 'confetti({');
    const completedIdx = indexOrFail(checkoutSrc, 'onOrderCompleted(savedOrder)');
    assert.ok(createIdx < confettiIdx);
    assert.ok(createIdx < completedIdx);
  });
});

describe('Group0 — 4 queue và phân biệt "—" với 0', () => {
  test('4 queue đếm qua module thuần, null ⇒ —, số ⇒ 0 thật', () => {
    assert.ok(group0Src.includes('buildAdminQueueCards'));
    assert.ok(group0Src.includes('card.count === null ? EMPTY_VALUE : card.count'));
    assert.ok(group0Src.includes('ordersUnknownReason'));
  });

  test('đã tải xong mà bảng rỗng vẫn là 0, không phải "—"', () => {
    assert.ok(
      group0Src.includes('const ordersKnown = (!ordersLoading && !ordersError) || orders.length > 0;'),
    );
    assert.ok(group0Src.includes('value={metrics.ordersKnown ? metrics.inProduction : EMPTY_VALUE}'));
  });

  test('không còn KPI doanh thu chưa định nghĩa', () => {
    assert.ok(!/label=["']Doanh thu/.test(group0Src));
    assert.ok(!group0Src.includes('Cơ cấu doanh thu'));
  });
});

describe('AdminSettings — mock chỉ đọc, toast sau commit, nhãn thống nhất', () => {
  test('mock mode không gọi writer app_settings và không hiện nút Lưu', () => {
    assert.ok(adminSettingsSrc.includes('const mockMode = isMockMarketplace();'));
    assert.ok(adminSettingsSrc.includes('Không có thao tác lưu nào được gọi'));
    assert.match(adminSettingsSrc, /\{mockMode \? \([\s\S]*?role="note"[\s\S]*?\) : \(\s*<Button/);
    assert.match(adminSettingsSrc, /const clientErrors = useMemo\(\(\) => \(mockMode \? \{\} : validate\(form\)\)/);
  });

  test('toast "đã lưu" chỉ sau await saveAppSettings thành công', () => {
    const saveIdx = indexOrFail(adminSettingsSrc, 'const result = await saveAppSettings(patch);');
    const failIdx = indexOrFail(adminSettingsSrc, 'if (!result.success || !result.data)');
    const successToastIdx = indexOrFail(
      adminSettingsSrc,
      "'Đã lưu cài đặt hệ thống / pháp lý vào Supabase (bảng app_settings).'",
    );
    assert.ok(saveIdx < failIdx);
    assert.ok(failIdx < successToastIdx);
  });

  test('nhãn panel dùng một cụm "Cài đặt hệ thống / Pháp lý"', () => {
    assert.ok(adminSettingsSrc.includes('CÀI ĐẶT HỆ THỐNG / PHÁP LÝ'));
    assert.ok(adminSettingsSrc.includes("'Cài Đặt Hệ Thống / Pháp Lý'"));
    assert.ok(!adminSettingsSrc.includes('CẤU HÌNH HỆ THỐNG'));
    assert.ok(!adminSettingsSrc.includes('Cài Đặt Pháp Lý & Định Danh'));
  });
});
