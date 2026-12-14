/**
 * Unit test — FL-1 `orderMoney` + adapter thanh toán thủ công.
 *
 * Vì sao quan trọng: đây là TIỀN của 3 bên (nền tảng / xưởng / designer). Công thức đã chốt ở
 * `20260901_baseline_schema.sql` §3b; test khoá lại từng con số + quy tắc "thiếu cấu hình ⇒
 * NULL, KHÔNG bịa 0" (`docs/design/data-honesty.md`).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildOrderItemRows,
  computeOrderMoney,
  isOrderAlreadyConfirmed,
  manualPaymentRowId,
  manualPaymentTransactionId,
  orderItemProductId,
} from '../../src/backend/services/orderMoney';
import type { OrderMoneyConfig } from '../../src/backend/services/orderMoney';
import { buildManualPaymentRow, ManualPaymentProvider } from '../../src/backend/integrations/paymentProvider';
import type { Order } from '../../src/types';

const fullConfig = (over: Partial<OrderMoneyConfig> = {}): OrderMoneyConfig => ({
  vatPercent: 8,
  marketplaceFeePercent: 8,
  marketplaceFixedFeeVnd: 5000,
  workshopCommissionPercent: 8,
  defaultDesignerRoyaltyPercent: 10,
  designerRoyaltyById: {},
  designerRoyaltyByName: {},
  ...over,
});

const emptyConfig = (): OrderMoneyConfig => ({
  vatPercent: null,
  marketplaceFeePercent: null,
  marketplaceFixedFeeVnd: null,
  workshopCommissionPercent: null,
  defaultDesignerRoyaltyPercent: null,
  designerRoyaltyById: {},
  designerRoyaltyByName: {},
});

describe('orderMoney — đơn chỉ có hàng IN', () => {
  test('phí nền tảng trên subtotal, payout xưởng + shipping, không royalty', () => {
    const money = computeOrderMoney({
      items: [
        { productId: 'p1', type: 'physical', unitPrice: 250000, quantity: 2 }, // 500.000
        { productId: 'p2', type: 'physical', unitPrice: 100000, quantity: 1 }, // 100.000
      ],
      shippingFee: 30000,
      config: fullConfig(),
    });

    assert.equal(money.subtotalAmount, 600000);
    assert.equal(money.vatPercentSnapshot, 8);
    assert.equal(money.vatAmount, 48000); // 8% × 600.000 (KHÔNG gồm ship)
    assert.equal(money.platformFeePercentSnapshot, 8);
    assert.equal(money.platformFeeAmount, 48000 + 5000); // tổng phí dòng + phí cố định
    // 600.000 − 48.000 + 30.000 = 582.000
    assert.equal(money.workshopPayoutAmount, 582000);
    assert.equal(money.designerPayoutAmount, null, 'đơn không có file số ⇒ payout designer NULL, không phải 0');
    assert.equal(money.items[0].workshopPayoutAmount, 460000); // 500.000 − 40.000
    assert.equal(money.items[1].workshopPayoutAmount, 92000); // 100.000 − 8.000
    assert.deepEqual(money.missingConfig, []);
    assert.equal(money.items[0].fulfillment, 'print');
    assert.equal(money.items[0].designerPayoutAmount, null);
  });

  test('làm tròn về đồng (round half up) ở cấp dòng', () => {
    const money = computeOrderMoney({
      items: [{ productId: 'p1', type: 'physical', unitPrice: 33333, quantity: 3 }], // 99.999
      shippingFee: 0,
      config: fullConfig({ workshopCommissionPercent: 8, marketplaceFixedFeeVnd: null }),
    });
    // 99.999 × 8% = 7.999,92 ⇒ 8.000; payout = 91.999
    assert.equal(money.items[0].lineTotal, 99999);
    assert.equal(money.items[0].platformFeeAmount, 8000);
    assert.equal(money.items[0].workshopPayoutAmount, 91999);
    assert.equal(money.platformFeeAmount, 8000); // fixed null ⇒ coalesce 0 theo công thức
  });
});

describe('orderMoney — đơn TRỘN hàng in + file số', () => {
  test('tách phí/payout đúng từng dòng; % cấp đơn = NULL khi trộn 2 tỉ lệ', () => {
    const money = computeOrderMoney({
      items: [
        { productId: 'print-1', type: 'physical', unitPrice: 500000, quantity: 1 }, // 500.000
        { productId: 'file-1', type: 'digital', unitPrice: 200000, quantity: 1, designerName: 'Tác giả A' },
      ],
      shippingFee: 30000,
      assignedWorkshopId: 'ws-1',
      config: fullConfig({
        workshopCommissionPercent: 10, // xưởng ăn 10%
        marketplaceFeePercent: 8, // file số chịu 8%
        marketplaceFixedFeeVnd: null,
        designerRoyaltyById: { 'user-a': 12 }, // A-7: dòng số có designer_id ⇒ tra theo id
        designerRoyaltyByName: { 'Tác giả A': 12 },
        defaultDesignerRoyaltyPercent: 10,
      }),
      recordedVatAmount: 56000,
      recordedVatRate: 0.08,
      metaByProductId: { 'file-1': { sellerType: 'designer', designerId: 'user-a' } },
    });

    assert.equal(money.subtotalAmount, 700000);
    assert.equal(money.vatAmount, 56000); // số đã ghi trên đơn được ưu tiên
    assert.equal(money.vatPercentSnapshot, 8);

    // Dòng in: 10% × 500.000 = 50.000; payout xưởng dòng = 450.000
    assert.equal(money.items[0].workshopCommissionPercentSnapshot, 10);
    assert.equal(money.items[0].platformFeeAmount, 50000);
    assert.equal(money.items[0].workshopPayoutAmount, 450000);
    assert.equal(money.items[0].workshopId, 'ws-1');

    // Dòng file số: 8% × 200.000 = 16.000; royalty 12% × 200.000 = 24.000
    assert.equal(money.items[1].royaltyPercentSnapshot, 12);
    assert.equal(money.items[1].platformFeeAmount, 16000);
    assert.equal(money.items[1].designerPayoutAmount, 24000);
    assert.equal(money.items[1].sellerType, 'designer');
    assert.equal(money.items[1].designerId, 'user-a');

    // Cấp đơn: tổng phí dòng; payout xưởng = 450.000 + ship 30.000; designer = 24.000
    assert.equal(money.platformFeeAmount, 66000);
    assert.equal(money.platformFeePercentSnapshot, null, 'trộn 2 tỉ lệ ⇒ cấp đơn NULL, dòng giữ số');
    assert.equal(money.workshopPayoutAmount, 480000);
    assert.equal(money.designerPayoutAmount, 24000);
    assert.deepEqual(money.missingConfig, []);
  });
});

describe('orderMoney — thiếu cấu hình ⇒ NULL (KHÔNG bịa 0)', () => {
  test('config rỗng: phí nền tảng/payout xưởng/VAT = null; royalty profile vẫn dùng được', () => {
    const money = computeOrderMoney({
      items: [
        { productId: 'print-1', type: 'physical', unitPrice: 500000, quantity: 1 },
        { productId: 'file-1', type: 'digital', unitPrice: 200000, quantity: 1, designerName: 'Tác giả A' },
      ],
      shippingFee: 30000,
      assignedWorkshopId: 'ws-1',
      config: { ...emptyConfig(), designerRoyaltyByName: { 'Tác giả A': 12 } },
    });

    assert.equal(money.subtotalAmount, 700000);
    assert.equal(money.vatPercentSnapshot, null);
    assert.equal(money.vatAmount, null);
    assert.equal(money.platformFeeAmount, null);
    assert.equal(money.platformFeePercentSnapshot, null);
    assert.equal(money.workshopPayoutAmount, null);
    assert.equal(money.items[0].platformFeeAmount, null);
    assert.equal(money.items[0].workshopPayoutAmount, null);
    assert.equal(money.items[1].platformFeeAmount, null);
    // Royalty đọc từ hồ sơ designer là dữ liệu THẬT ⇒ vẫn tính được dù config rỗng.
    assert.equal(money.items[1].designerPayoutAmount, 24000);
    assert.equal(money.designerPayoutAmount, 24000);

    assert.ok(money.missingConfig.includes('workshop_commission_percent'));
    assert.ok(money.missingConfig.includes('marketplace_fee_percent'));
    assert.ok(money.missingConfig.includes('vat_percent'));
    assert.ok(!money.missingConfig.includes('designer_royalty_percent'));
  });

  test('digital-only, không có royalty ⇒ payout designer = NULL; payout xưởng = NULL', () => {
    const money = computeOrderMoney({
      items: [{ productId: 'file-1', type: 'digital', unitPrice: 150000, quantity: 1 }],
      shippingFee: 0,
      config: fullConfig({ defaultDesignerRoyaltyPercent: null, designerRoyaltyByName: {} }),
    });
    assert.equal(money.items[0].designerPayoutAmount, null);
    assert.equal(money.designerPayoutAmount, null);
    assert.equal(money.workshopPayoutAmount, null, 'đơn không có dòng in ⇒ payout xưởng NULL');
    assert.ok(money.missingConfig.includes('designer_royalty_percent'));
  });
});

describe('orderMoney — idempotency & payload builders', () => {
  test('phát hiện đơn đã xác nhận theo payment_status / transaction / order_items', () => {
    assert.equal(isOrderAlreadyConfirmed({}), false);
    assert.equal(isOrderAlreadyConfirmed({ paymentStatus: 'paid' }), true);
    assert.equal(isOrderAlreadyConfirmed({ isPaid: true }), true);
    assert.equal(isOrderAlreadyConfirmed({ paymentTransactions: [{ status: 'paid' }] }), true);
    assert.equal(isOrderAlreadyConfirmed({ paymentTransactions: [{ status: 'pending' }] }), false);
    // W0 Task 3: order_items là dấu vết trung gian, không chứng minh đã thu tiền.
    assert.equal(isOrderAlreadyConfirmed({ orderItems: [{ id: 'x' }] }), false);
  });

  test('transaction id theo đơn là XÁC ĐỊNH (UNIQUE ⇒ chống ghi trùng)', () => {
    assert.equal(manualPaymentTransactionId('LTX-1'), 'manual_LTX-1');
    assert.equal(manualPaymentRowId('LTX-1'), 'pay_LTX-1');
    assert.equal(manualPaymentTransactionId('LTX-1'), manualPaymentTransactionId('LTX-1'));
  });

  test('buildOrderItemRows map đúng cột DB từ snapshot đã tính', () => {
    const money = computeOrderMoney({
      items: [
        { productId: 'print-1', type: 'physical', unitPrice: 500000, quantity: 1 },
        { productId: 'file-1', type: 'digital', unitPrice: 200000, quantity: 2, designerName: 'A' },
      ],
      shippingFee: 0,
      config: fullConfig({
        workshopCommissionPercent: 10,
        marketplaceFeePercent: 8,
        marketplaceFixedFeeVnd: null,
        designerRoyaltyByName: { A: 12 },
      }),
    });
    const rows = buildOrderItemRows('LTX-1', money, () => 'row-id');
    assert.equal(rows.length, 2);
    assert.equal(rows[0].order_id, 'LTX-1');
    assert.equal(rows[0].seller_type, 'platform');
    assert.equal(rows[0].fulfillment, 'print');
    assert.equal(rows[0].platform_fee_amount, 50000);
    assert.equal(rows[1].seller_type, 'designer');
    assert.equal(rows[1].fulfillment, 'digital');
    assert.equal(rows[1].line_total, 400000);
    assert.equal(rows[1].royalty_percent_snapshot, 12);
    assert.equal(rows[1].designer_payout_amount, 48000);
  });

  test('buildManualPaymentRow: status paid + transaction_id duy nhất theo đơn', () => {
    const row = buildManualPaymentRow({ orderId: 'LTX-9', amount: 123000, note: 'đã nhận', actorId: 'admin-1' });
    assert.equal(row.id, 'pay_LTX-9');
    assert.equal(row.order_id, 'LTX-9');
    assert.equal(row.transaction_id, 'manual_LTX-9');
    assert.equal(row.amount, 123000);
    assert.equal(row.status, 'paid');
    assert.equal((row.payload as Record<string, unknown>).actor_id, 'admin-1');
  });
});

/**
 * P0-9 — DESIGNER ATTRIBUTION.
 * Trước đây `order_items.designer_id` luôn null (orderService hardcode) ⇒ royalty/đối soát
 * không biết trả ai. Test khoá: snapshot designerId trên đơn phải chảy vào dòng `order_items`,
 * thiếu thì NULL (KHÔNG suy từ tên hiển thị), và `products.designer_id` thắng snapshot.
 */
describe('orderMoney — P0-9 designer attribution', () => {
  test('snapshot designerId trên đơn ⇒ order item có designer_id', () => {
    const money = computeOrderMoney({
      items: [
        {
          productId: 'file-1',
          type: 'digital',
          unitPrice: 100000,
          quantity: 1,
          designerName: 'Tác giả A',
          designerId: 'user-a',
        },
      ],
      shippingFee: 0,
      // Không có meta sản phẩm (đơn cũ / sản phẩm bị RLS che) ⇒ fallback snapshot đơn.
      config: fullConfig(),
    });
    assert.equal(money.items[0].designerId, 'user-a');

    const rows = buildOrderItemRows('LTX-9', money, () => 'row-id');
    assert.equal(rows[0].designer_id, 'user-a');
  });

  test('thiếu designerId ở CẢ meta lẫn snapshot ⇒ NULL, không suy từ tên', () => {
    const money = computeOrderMoney({
      items: [{ productId: 'file-1', type: 'digital', unitPrice: 100000, quantity: 1, designerName: 'Tác giả A' }],
      shippingFee: 0,
      config: fullConfig({ designerRoyaltyByName: { 'Tác giả A': 12 } }),
    });
    assert.equal(money.items[0].designerId, null, 'tên trùng khớp royalty KHÔNG được dùng làm id');

    const rows = buildOrderItemRows('LTX-9', money, () => 'row-id');
    assert.equal(rows[0].designer_id, null);
  });

  test('products.designer_id (meta) thắng snapshot designerId của đơn', () => {
    const money = computeOrderMoney({
      items: [{ productId: 'file-1', type: 'digital', unitPrice: 100000, quantity: 1, designerId: 'from-order' }],
      shippingFee: 0,
      config: fullConfig(),
      metaByProductId: { 'file-1': { sellerType: 'designer', designerId: 'from-db' } },
    });
    assert.equal(money.items[0].designerId, 'from-db');
  });

  test('meta sản phẩm có designer_id = NULL ⇒ NULL, KHÔNG lấy snapshot đơn (chống gán bừa)', () => {
    const money = computeOrderMoney({
      items: [{ productId: 'file-1', type: 'digital', unitPrice: 100000, quantity: 1, designerId: 'from-order' }],
      shippingFee: 0,
      config: fullConfig(),
      metaByProductId: { 'file-1': { sellerType: 'platform', designerId: null } },
    });
    assert.equal(money.items[0].designerId, null);
    assert.equal(buildOrderItemRows('LTX-9', money, () => 'row-id')[0].designer_id, null);
  });

  test('dòng IN giữ designer_id = NULL theo công thức §3b (không đổi royalty)', () => {
    const money = computeOrderMoney({
      items: [{ productId: 'print-1', type: 'physical', unitPrice: 200000, quantity: 1, designerId: 'user-a' }],
      shippingFee: 0,
      config: fullConfig(),
    });
    assert.equal(money.items[0].designerId, null);
    assert.equal(money.items[0].designerPayoutAmount, null);
  });
});

/**
 * A-7 — ROYALTY TRA THEO `designer_id`.
 * Công thức % KHÔNG đổi (§3b: royalty = tiền hàng SỐ × royalty_percent/100). Chỉ đổi NGUỒN
 * tra tỉ lệ: id (`designer_profiles.user_id`) thắng tên; không có id mới fallback tên (legacy).
 */
describe('orderMoney — A-7 royalty tra theo designer_id', () => {
  test('có id + có tỉ lệ riêng ⇒ id THẮNG tên', () => {
    const money = computeOrderMoney({
      items: [
        { productId: 'file-1', type: 'digital', unitPrice: 200000, quantity: 1, designerName: 'Tác giả A', designerId: 'user-a' },
      ],
      shippingFee: 0,
      config: fullConfig({
        defaultDesignerRoyaltyPercent: 10,
        designerRoyaltyById: { 'user-a': 15 },
        designerRoyaltyByName: { 'Tác giả A': 12 },
      }),
    });
    assert.equal(money.items[0].royaltyPercentSnapshot, 15);
    assert.equal(money.items[0].designerPayoutAmount, 30000); // 15% × 200.000
    assert.equal(money.designerPayoutAmount, 30000);
  });

  test('có id nhưng KHÔNG có tỉ lệ riêng ⇒ default (không đoán theo tên)', () => {
    const money = computeOrderMoney({
      items: [
        { productId: 'file-1', type: 'digital', unitPrice: 200000, quantity: 1, designerName: 'Tác giả A', designerId: 'user-b' },
      ],
      shippingFee: 0,
      config: fullConfig({
        defaultDesignerRoyaltyPercent: 10,
        designerRoyaltyById: { 'user-a': 15 },
        designerRoyaltyByName: { 'Tác giả A': 12 },
      }),
    });
    assert.equal(money.items[0].designerId, 'user-b');
    assert.equal(money.items[0].royaltyPercentSnapshot, 10);
    assert.equal(money.items[0].designerPayoutAmount, 20000); // 10% × 200.000
  });

  test('KHÔNG có id ⇒ fallback tên như cũ (legacy)', () => {
    const money = computeOrderMoney({
      items: [{ productId: 'file-1', type: 'digital', unitPrice: 200000, quantity: 1, designerName: 'Tác giả A' }],
      shippingFee: 0,
      config: fullConfig({
        defaultDesignerRoyaltyPercent: 10,
        designerRoyaltyById: { 'user-a': 15 },
        designerRoyaltyByName: { 'Tác giả A': 12 },
      }),
    });
    assert.equal(money.items[0].designerId, null);
    assert.equal(money.items[0].royaltyPercentSnapshot, 12);
    assert.equal(money.items[0].designerPayoutAmount, 24000); // 12% × 200.000
  });

  test('id có nhưng không có tỉ lệ riêng VÀ không có default ⇒ NULL (không bịa 0)', () => {
    const money = computeOrderMoney({
      items: [{ productId: 'file-1', type: 'digital', unitPrice: 200000, quantity: 1, designerName: 'Tác giả A', designerId: 'user-b' }],
      shippingFee: 0,
      config: fullConfig({
        defaultDesignerRoyaltyPercent: null,
        designerRoyaltyById: {},
        designerRoyaltyByName: { 'Tác giả A': 12 },
      }),
    });
    assert.equal(money.items[0].royaltyPercentSnapshot, null);
    assert.equal(money.items[0].designerPayoutAmount, null);
    assert.ok(money.missingConfig.includes('designer_royalty_percent'));
  });

  test('dòng IN vẫn 0 payout dù có designer_id trong map tỉ lệ', () => {
    const money = computeOrderMoney({
      items: [
        { productId: 'print-1', type: 'physical', unitPrice: 500000, quantity: 1, designerName: 'Tác giả A', designerId: 'user-a' },
      ],
      shippingFee: 0,
      config: fullConfig({ designerRoyaltyById: { 'user-a': 15 }, designerRoyaltyByName: { 'Tác giả A': 12 } }),
    });
    assert.equal(money.items[0].fulfillment, 'print');
    assert.equal(money.items[0].royaltyPercentSnapshot, null);
    assert.equal(money.items[0].designerPayoutAmount, null);
    assert.equal(money.designerPayoutAmount, null, 'đơn chỉ có hàng in ⇒ payout designer NULL');
  });
});

/** Đơn tối thiểu để test `buildInstructions` (không đụng DB). */
const orderFixture = (over: Partial<Order['payment']> = {}): Order =>
  ({
    id: 'LTX-1',
    orderNumber: '#LAYTR1X-1234',
    date: '2026-10-23T00:00:00.000Z',
    estimatedDelivery: '',
    status: 'pending_payment',
    statusStageIndex: 0,
    items: [],
    shippingAddress: { fullName: 'A', phone: '0900', address: '', city: '', district: '' },
    carrier: { name: '', trackingCode: '' },
    payment: {
      method: 'VietQR Chuyển Khoản',
      paidDate: '',
      subtotalPhysical: 0,
      subtotalDigital: 0,
      shippingFee: 0,
      discount: 0,
      tax: 0,
      total: 250000,
      isPaid: false,
      status: 'awaiting_payment',
      ...over,
    },
  }) as Order;

describe('ManualPaymentProvider — hướng dẫn thanh toán', () => {
  const provider = new ManualPaymentProvider();

  test('đủ cấu hình ⇒ hướng dẫn có số tiền + nội dung CK = mã đơn', () => {
    const info = provider.buildInstructions(orderFixture(), {
      bankName: 'Vietcombank',
      bankAccount: '0123456789',
      accountHolder: 'CONG TY Laytr1x',
    });
    assert.equal(info.configured, true);
    assert.equal(info.amount, 250000);
    assert.equal(info.transferContent, '#LAYTR1X-1234');
    assert.ok(info.lines.some((l) => l.includes('Vietcombank')));
    assert.ok(info.lines.some((l) => l.includes('#LAYTR1X-1234')));
  });

  test('thiếu cấu hình ⇒ configured=false, KHÔNG bịa số tài khoản', () => {
    const info = provider.buildInstructions(orderFixture(), {
      bankName: null,
      bankAccount: '',
      accountHolder: null,
    });
    assert.equal(info.configured, false);
    assert.equal(info.bankName, null);
    assert.equal(info.bankAccount, null);
    assert.ok(info.lines[0].includes('Chưa cấu hình'));
  });
});

/**
 * I-2 — dòng giỏ hàng có id TỔNG HỢP (`cart-…`) và id sản phẩm THẬT ở `productId`.
 * Khoá: attribution/royalty/`order_items.product_id` phải dùng id sản phẩm, không dùng id giỏ.
 */
describe('orderMoney — orderItemProductId (id sản phẩm thật)', () => {
  test('dòng giỏ: `productId` thắng `id` tổng hợp', () => {
    assert.equal(orderItemProductId({ id: 'cart-digital-1', productId: 'prod-1' }), 'prod-1');
  });

  test('thiếu `productId` ⇒ fallback `id` (đơn cũ)', () => {
    assert.equal(orderItemProductId({ id: 'prod-legacy' }), 'prod-legacy');
    assert.equal(orderItemProductId({ id: 'prod-legacy', productId: '  ' }), 'prod-legacy');
  });

  test('meta sản phẩm (designer_id null — admin đã gỡ) thắng snapshot đơn', () => {
    const money = computeOrderMoney({
      items: [
        {
          productId: 'prod-1',
          type: 'digital',
          unitPrice: 100000,
          quantity: 1,
          designerId: 'snapshot-designer',
        },
      ],
      shippingFee: 0,
      config: fullConfig(),
      metaByProductId: { 'prod-1': { designerId: null, sellerType: 'designer' } },
    });
    assert.equal(money.items[0].designerId, null);
  });

  test('designer_id cấu hình trên sản phẩm thắng snapshot đơn', () => {
    const money = computeOrderMoney({
      items: [
        {
          productId: 'prod-1',
          type: 'digital',
          unitPrice: 100000,
          quantity: 1,
          designerId: 'snapshot-designer',
        },
      ],
      shippingFee: 0,
      config: fullConfig({ designerRoyaltyById: { 'db-designer': 20 } }),
      metaByProductId: { 'prod-1': { designerId: 'db-designer', sellerType: 'designer' } },
    });
    assert.equal(money.items[0].designerId, 'db-designer');
    assert.equal(money.items[0].royaltyPercentSnapshot, 20);
  });
});
