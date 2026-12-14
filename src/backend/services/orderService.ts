import { Order } from '../../types';
import type {
  ConfirmManualPaymentInput,
  ConfirmManualPaymentResult,
  ConfirmManualPaymentStep,
  OrderDetailResult,
  OrderItemRecord,
} from '../../types/orderRecords';
import { OrderDetailError } from '../../types/orderRecords';
import { supabase } from '../supabase/client';
import { dbService } from '../supabase/database';
import { classifyOrderDetailError } from './orderDetailError';
import { mapRefundRpcRow, type RefundOrderResult } from './orderRefundResult';
import { computeOrderMoney, buildOrderItemRows, buildMoneySnapshot, orderItemProductId } from './orderMoney';
import type { OrderMoneyConfig } from './orderMoney';
import { inAppNotificationProvider } from '../integrations/notificationProvider';

export type OrderStatus = Order['status'];

/**
 * Tham số ghi đơn KHÔNG nằm trong `Order`, vì chúng khác kiểu dữ liệu với thứ `Order` mang:
 *   * `Order.date` là chuỗi HIỂN THỊ ("13/9/2026 14:05") để render;
 *   * `orders.date` là `timestamptz`.
 * Trộn hai thứ này chính là lỗi `22008 date/time field value out of range` ở checkout.
 */
export interface CreateOrderOptions {
  /** `auth.uid()` của người đang đăng nhập; bỏ trống cho khách vãng lai. */
  userId?: string;
  /** ISO-8601 ghi vào `orders.date` (timestamptz). KHÔNG truyền chuỗi hiển thị. */
  createdAtIso?: string;
  /** Xưởng nhận đơn (`orders.assigned_workshop_id`); null/undefined = chưa giao xưởng. */
  assignedWorkshopId?: string | null;
}

export interface GetOrderDetailOptions {
  /**
   * Token tra cứu khách vãng lai (`orders.secure_access_token`). Có token ⇒ đọc được HÀNG
   * `orders` qua RPC SECURITY DEFINER dù không đăng nhập. Không có ⇒ RLS quyết định
   * (chủ đơn/admin).
   */
  token?: string;
}

export type { RefundOrderResult } from './orderRefundResult';

const describeError = (err: unknown): string =>
  err instanceof Error ? err.message : typeof err === 'string' ? err : JSON.stringify(err);

export class OrderService {
  /** Serialize confirm theo orderId trong CÙNG tab (double-click) — chống ghi trùng dòng tiền. */
  private static confirmInFlight = new Map<string, Promise<ConfirmManualPaymentResult>>();

  /**
   * Tạo đơn THẬT trong Supabase.
   *
   * NÉM LỖI nếu DB từ chối. Người gọi (CheckoutView) chỉ được hiện màn hình thành công
   * khi hàm này trả về bình thường — đơn chỉ tồn tại khi DB đã nhận
   * (`docs/design/data-honesty.md` OT-03).
   */
  static async createOrder(orderData: Omit<Order, 'id'>, options: CreateOrderOptions = {}): Promise<Order> {
    const newOrder: Order = {
      ...orderData,
      id: `LTX-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`,
    };

    const result = await dbService.saveOrder(newOrder, options.userId, {
      createdAtIso: options.createdAtIso,
      assignedWorkshopId: options.assignedWorkshopId ?? null,
    });

    if (!result.success) {
      throw new Error(result.error || 'Không lưu được đơn hàng vào cơ sở dữ liệu.');
    }
    return newOrder;
  }

  static async getOrdersByCustomer(email: string): Promise<Order[]> {
    return await dbService.getOrders(email);
  }

  static async updateOrderStatus(orderId: string, status: OrderStatus, stageIndex?: number, notes?: string): Promise<boolean> {
    const stageMap: Record<OrderStatus, number> = {
      pending_payment: 0,
      processing: 1,
      printing: 2,
      post_processing: 3,
      packaging: 4,
      shipping: 5,
      completed: 6,
      cancelled: 7,
    };
    const resolvedStage = stageIndex ?? stageMap[status] ?? 1;
    const res = await dbService.updateOrderStatus(orderId, resolvedStage, status, notes);
    return res.success;
  }

  // ==========================================================================
  // FL-1 — ĐỌC CHI TIẾT ĐƠN TỪ DB (bền qua F5) + XÁC NHẬN THANH TOÁN THỦ CÔNG
  // ==========================================================================

  /**
   * Đọc đơn + dòng tiền + giao dịch + file từ DB.
   *
   * NGUỒN THEO RLS (không cố vượt):
   * - Chủ đơn/admin: đọc `orders` + `order_items` + `payment_transactions` + `order_files`.
   * - Khách vãng lai có token: chỉ đọc được HÀNG `orders` qua RPC `get_order_by_guest_token`;
   *   các bảng con không có policy anon ⇒ trả rỗng + `sources.*='unavailable_rls'` + warning,
   *   KHÔNG bịa "đơn không có hàng".
   *
   * NÉM `OrderDetailError` (có `code`) khi không resolve được đơn:
   *   * `not_found` — DB trả về "không có hàng" (sai id / sai token), KHÔNG có lỗi đọc;
   *   * `network` / `forbidden` / `unknown` — lỗi khi đọc (mạng, RLS/quyền, còn lại).
   * UI dùng `code` để chọn màn "không tìm thấy" hay màn "không tải được + Thử lại".
   */
  static async getOrderDetail(orderId: string, options: GetOrderDetailOptions = {}): Promise<OrderDetailResult> {
    if (!orderId) throw new OrderDetailError('not_found', 'Không tìm thấy đơn hàng.');

    const warnings: string[] = [];
    let order: Order | null = null;
    let orderSource: OrderDetailResult['sources']['order'] = 'orders_table';
    /** Lỗi đọc thật (nếu có) — dùng để phân loại khi không resolve được đơn. */
    let readError: unknown = null;

    try {
      order = await dbService.getOrderById(orderId);
    } catch (err) {
      // Không có quyền đọc bảng (anon) — thử token nếu có.
      readError = err;
      warnings.push(`Không đọc được orders qua RLS: ${describeError(err)}`);
    }

    if (!order && options.token && options.token.trim().length >= 12) {
      try {
        order = await dbService.getOrderByToken(orderId, options.token.trim());
        if (order) orderSource = 'guest_token';
      } catch (err) {
        if (!readError) readError = err;
        warnings.push(`Không tra cứu được đơn bằng token: ${describeError(err)}`);
      }
    }

    // KHÔNG nuốt lỗi đọc thành "không tìm thấy": không đọc được thì báo đúng loại lỗi.
    if (!order) {
      if (readError) {
        throw new OrderDetailError(classifyOrderDetailError(readError), `Không tải được đơn hàng: ${describeError(readError)}`, {
          cause: readError,
          warnings,
        });
      }
      throw new OrderDetailError('not_found', 'Không tìm thấy đơn hàng.', { warnings });
    }

    const [itemsRes, paymentsRes, filesRes] = await Promise.allSettled([
      dbService.getOrderItems(orderId),
      dbService.getPaymentTransactions(orderId),
      dbService.getOrderFiles(orderId),
    ]);

    let items: OrderItemRecord[] = [];
    let itemsSource: OrderDetailResult['sources']['items'] = 'order_items';
    if (itemsRes.status === 'fulfilled') {
      items = itemsRes.value;
    } else {
      itemsSource = orderSource === 'guest_token' ? 'unavailable_rls' : 'not_found';
      warnings.push(
        orderSource === 'guest_token'
          ? 'Đơn khách vãng lai: dòng tiền chi tiết (order_items) không đọc được bằng token — hiển thị từ snapshot `orders.items`.'
          : `Không đọc được order_items: ${describeError(itemsRes.reason)}`
      );
    }
    if (items.length === 0 && (order.items?.length ?? 0) > 0 && itemsSource === 'order_items') {
      itemsSource = 'orders_json_snapshot';
    }

    const payments = paymentsRes.status === 'fulfilled' ? paymentsRes.value : [];
    const paymentsSource: OrderDetailResult['sources']['payments'] =
      paymentsRes.status === 'fulfilled' ? 'payment_transactions' : 'unavailable_rls';
    if (paymentsRes.status === 'rejected') {
      warnings.push('Không đọc được giao dịch thanh toán (RLS/không có quyền).');
    }

    const files = filesRes.status === 'fulfilled' ? filesRes.value : [];
    const filesSource: OrderDetailResult['sources']['files'] =
      filesRes.status === 'fulfilled' ? 'order_files' : 'unavailable_rls';
    if (filesRes.status === 'rejected') {
      warnings.push('Không đọc được danh sách file của đơn (RLS/không có quyền).');
    }

    return {
      order,
      items,
      paymentTransactions: payments,
      files,
      sources: { order: orderSource, items: itemsSource, payments: paymentsSource, files: filesSource },
      warnings: Array.from(new Set(warnings)),
    };
  }

  /** Đọc cấu hình tiền + metadata sản phẩm cho snapshot. `null` = chưa cấu hình (không bịa). */
  private static async loadMoneyConfig(order: Order): Promise<{
    config: OrderMoneyConfig;
    metaByProductId: Record<string, { sellerType: 'platform' | 'designer' | null; designerId: string | null }>;
    notes: string[];
  }> {
    const notes: string[] = [];
    // P0-9: tra CẢ `id` (id dòng giỏ `cart-*`, đơn cũ) lẫn `productId` (id sản phẩm thật),
    // để `products.designer_id` là nguồn attribution chính; thiếu thì fallback snapshot đơn.
    const productIds = Array.from(
      new Set(order.items.flatMap((i) => [i.id, i.productId]).filter((v): v is string => Boolean(v)))
    );

    const [globalRes, pricingRes, productsRes] = await Promise.allSettled([
      dbService.getPricingGlobalMoneyConfig(),
      dbService.getPricingConfig(),
      dbService.getProductsByIds(productIds),
    ]);

    const global =
      globalRes.status === 'fulfilled'
        ? globalRes.value
        : {
            vatPercent: null,
            marketplaceFeePercent: null,
            marketplaceFixedFeeVnd: null,
            defaultWorkshopCommissionPercent: null,
          };
    if (globalRes.status === 'rejected') {
      notes.push(`Không đọc được pricing_global_settings: ${describeError(globalRes.reason)}`);
    }

    const pricing = pricingRes.status === 'fulfilled' && pricingRes.value ? pricingRes.value : null;
    if (!pricing) notes.push('Chưa cấu hình pricing_configs (không có royalty mặc định).');

    const products = productsRes.status === 'fulfilled' ? productsRes.value : [];

    const metaByProductId: Record<string, { sellerType: 'platform' | 'designer' | null; designerId: string | null }> = {};
    // P0-9: hàng `products` là nguồn THẬT và thắng snapshot — kể cả khi `designer_id` của
    // sản phẩm là NULL (admin đã gỡ liên kết). Chỉ khi KHÔNG đọc được sản phẩm (đã xoá/RLS che)
    // mới fallback `orders.items[].designerId`; không có ở cả hai ⇒ null.
    for (const p of products) {
      metaByProductId[p.id] = { sellerType: p.sellerType ?? null, designerId: p.designerId ?? null };
    }
    for (const item of order.items) {
      const productId = orderItemProductId(item);
      if (!productId || metaByProductId[productId]) continue;
      metaByProductId[productId] = { sellerType: null, designerId: item.designerId ?? null };
    }

    // P0-9: dòng FILE SỐ không resolve được chủ sở hữu ⇒ nói rõ để admin biết royalty
    // không gắn được designer. Chỉ ghi cảnh báo — KHÔNG suy id từ tên, KHÔNG tự gán.
    const digitalWithoutDesigner = order.items.filter((i) => {
      if (i.type !== 'digital') return false;
      const meta = metaByProductId[orderItemProductId(i)];
      return !(meta ? meta.designerId ?? null : i.designerId ?? null);
    });
    if (digitalWithoutDesigner.length > 0) {
      notes.push(
        `Dòng file số chưa có designer_id (${digitalWithoutDesigner.map((i) => i.name).join(', ')}) — royalty sẽ không gắn được designer.`
      );
    }

    // Chiết khấu xưởng: terms riêng của xưởng được gán → default toàn hệ thống.
    let workshopCommissionPercent: number | null = null;
    if (order.assignedWorkshopId) {
      workshopCommissionPercent = await dbService.getWorkshopCommissionPercent(order.assignedWorkshopId);
    }
    if (workshopCommissionPercent === null) {
      workshopCommissionPercent = global.defaultWorkshopCommissionPercent;
      if (workshopCommissionPercent === null) {
        notes.push(
          'Chưa cấu hình % chiết khấu xưởng (workshop_commission_terms / default_workshop_commission_percent) — payout xưởng để trống.'
        );
      }
    }

    // A-7: royalty tra theo `designer_id` (nguồn chính, GIỮ NGUYÊN công thức %).
    // Id lấy đúng như attribution đã resolve ở trên: `products.designer_id` → snapshot đơn.
    const designerIds = Array.from(
      new Set(
        order.items
          .filter((i) => i.type === 'digital')
          .map((i) => {
            const meta = metaByProductId[orderItemProductId(i)];
            return (meta ? meta.designerId ?? null : i.designerId ?? null) ?? '';
          })
          .filter(Boolean)
      )
    );
    let designerRoyaltyById: Record<string, number> = {};
    if (designerIds.length > 0) {
      try {
        designerRoyaltyById = await dbService.getDesignerRoyaltyByIds(designerIds);
      } catch (err) {
        notes.push(
          `Không đọc được royalty designer theo designer_id: ${describeError(err)} — dùng tỉ lệ mặc định.`
        );
      }
    }

    // Royalty theo tên designer (legacy: CHỈ dòng không có designer_id) — giữ làm fallback.
    const designerNames = Array.from(new Set(order.items.map((i) => (i.designer ?? '').trim()).filter(Boolean)));
    let designerRoyaltyByName: Record<string, number> = {};
    try {
      designerRoyaltyByName = await dbService.getDesignerRoyaltyByNames(designerNames);
    } catch (err) {
      notes.push(`Không đọc được royalty designer: ${describeError(err)}`);
    }

    return {
      config: {
        vatPercent: global.vatPercent,
        marketplaceFeePercent: global.marketplaceFeePercent,
        marketplaceFixedFeeVnd: global.marketplaceFixedFeeVnd,
        workshopCommissionPercent,
        defaultDesignerRoyaltyPercent:
          typeof pricing?.designerRoyaltyPercent === 'number' && Number.isFinite(pricing.designerRoyaltyPercent)
            ? pricing.designerRoyaltyPercent
            : null,
        designerRoyaltyById,
        designerRoyaltyByName,
      },
      metaByProductId,
      notes,
    };
  }

  /**
   * ADMIN xác nhận "đã nhận tiền" cho một đơn (thủ công — không gateway).
   *
   * Client đọc đơn + cấu hình và tính snapshot tiền (`orderMoney`); việc GHI nằm trọn trong RPC
   * `confirm_manual_payment` (một transaction, khoá dòng đơn, gọi lại/đồng thời ⇒
   * `already_confirmed`). ⚠️ RPC phải được áp lên DB TRƯỚC khi deploy bản client này —
   * chưa áp thì mọi lần xác nhận trả `failed`.
   *
   * RLS: RPC tự kiểm `is_admin()`; gọi bằng khách ⇒ DB từ chối và trả `failed`.
   */
  static async confirmManualPayment(
    orderId: string,
    input: ConfirmManualPaymentInput = {}
  ): Promise<ConfirmManualPaymentResult> {
    const existing = OrderService.confirmInFlight.get(orderId);
    if (existing) return existing;
    const run = OrderService.confirmManualPaymentInternal(orderId, input).finally(() => {
      OrderService.confirmInFlight.delete(orderId);
    });
    OrderService.confirmInFlight.set(orderId, run);
    return run;
  }

  private static async confirmManualPaymentInternal(
    orderId: string,
    input: ConfirmManualPaymentInput
  ): Promise<ConfirmManualPaymentResult> {
    const steps: ConfirmManualPaymentStep[] = [];
    const push = (step: ConfirmManualPaymentStep['step'], ok: boolean, detail?: string) =>
      steps.push({ step, ok, detail });

    // (1) Đọc đơn
    let order: Order;
    try {
      const loaded = await dbService.getOrderById(orderId);
      if (!loaded) throw new Error('Không tìm thấy đơn hàng.');
      order = loaded;
      push('load_order', true);
    } catch (err) {
      return {
        status: 'failed',
        order: { id: orderId } as Order,
        items: [],
        payments: [],
        files: [],
        steps,
        missingConfig: [],
        error: `Không tải được đơn hàng: ${describeError(err)}`,
      };
    }

    // (1b) Đã `paid` theo cột `payment_status` ⇒ khỏi tính tiền. Mọi trường hợp khác do RPC
    // quyết định dưới khoá dòng đơn (`payment.isPaid` do client khai nên không dùng ở đây).
    const alreadyConfirmed = async (): Promise<ConfirmManualPaymentResult> => {
      push('already_confirmed', true, 'Đơn đã được xác nhận thanh toán trước đó — không ghi thêm.');
      const detail = await OrderService.getOrderDetail(orderId).catch(() => null);
      return {
        status: 'already_confirmed',
        order: detail?.order ?? order,
        items: detail?.items ?? [],
        payments: detail?.paymentTransactions ?? [],
        files: detail?.files ?? [],
        steps,
        missingConfig: [],
      };
    };
    if (order.payment?.status === 'paid') return alreadyConfirmed();

    // (2) Cấu hình + tính tiền
    let moneyBundle: Awaited<ReturnType<typeof OrderService.loadMoneyConfig>>;
    try {
      moneyBundle = await OrderService.loadMoneyConfig(order);
    } catch (err) {
      push('compute_money', false, describeError(err));
      return {
        status: 'failed',
        order,
        items: [],
        payments: [],
        files: [],
        steps,
        missingConfig: [],
        error: `Không đọc được cấu hình để tính tiền: ${describeError(err)}`,
      };
    }

    const amount =
      typeof input.amount === 'number' && Number.isFinite(input.amount) ? input.amount : order.payment?.total;

    const money = computeOrderMoney({
      items: order.items.map((i) => ({
        productId: orderItemProductId(i),
        type: i.type,
        unitPrice: i.price,
        quantity: i.quantity,
        designerName: i.designer,
        designerId: i.designerId ?? null,
      })),
      shippingFee: order.payment?.shippingFee ?? 0,
      assignedWorkshopId: order.assignedWorkshopId ?? null,
      config: moneyBundle.config,
      metaByProductId: moneyBundle.metaByProductId,
      recordedVatAmount: order.payment?.tax ?? null,
      recordedVatRate: order.payment?.vatRate ?? null,
    });
    push(
      'compute_money',
      true,
      `subtotal=${money.subtotalAmount}; missing=[${money.missingConfig.join(',')}]`
    );

    const missingConfig = Array.from(new Set([...moneyBundle.notes, ...money.missingConfig]));
    const createdAtIso = new Date().toISOString();

    // (3) Một RPC = một transaction: order_items + payment_transactions + orders + order_files.
    // Lỗi (kể cả SQL chưa áp) ⇒ `failed`, KHÔNG có đường ghi nhiều bước dự phòng.
    let outcome: string;
    try {
      const { data, error } = await supabase.rpc('confirm_manual_payment', {
        p_order_id: orderId,
        p_amount: typeof amount === 'number' && Number.isFinite(amount) ? amount : money.subtotalAmount,
        p_method: input.method ?? 'vietqr_manual',
        p_note: input.note ?? null,
        p_items: buildOrderItemRows(orderId, money, () => crypto.randomUUID()),
        p_snapshot: buildMoneySnapshot(money),
      });
      if (error) throw new Error(error.message);
      outcome = String((data as { status?: unknown } | null)?.status ?? '');
      if (outcome !== 'confirmed' && outcome !== 'already_confirmed') {
        throw new Error('Máy chủ không trả kết quả xác nhận.');
      }
    } catch (err) {
      push('update_order', false, describeError(err));
      return {
        status: 'failed',
        order,
        items: [],
        payments: [],
        files: [],
        steps,
        missingConfig,
        error: `Không xác nhận được thanh toán: ${describeError(err)}`,
      };
    }
    if (outcome === 'already_confirmed') return alreadyConfirmed();
    push('insert_order_items', true, `${money.items.length} dòng`);
    push('insert_payment_transaction', true);
    push('insert_order_files', true);
    push('update_order', true);

    // (4) Đọc lại từ DB + thông báo in-app. Đã commit rồi ⇒ đọc lỗi KHÔNG được báo thất bại.
    const detail = await OrderService.getOrderDetail(orderId).catch(() => null);
    const fileNotes: string[] = detail
      ? order.items
          .filter((i) => i.type === 'digital' && !detail.files.some((f) => f.productId === orderItemProductId(i)))
          .map((i) => `Sản phẩm "${i.name}" chưa được cấp tệp số (chưa có tệp đúng chủ sản phẩm, hoặc giá tệp chưa được máy chủ chốt).`)
      : ['Đã xác nhận nhưng chưa đọc lại được đơn — tải lại để xem dòng tiền và tệp.'];
    const orderNumber = detail?.order.orderNumber ?? order.orderNumber;
    await inAppNotificationProvider.send({
      type: 'payment_confirmed',
      orderId,
      title: `Đã xác nhận thanh toán đơn ${orderNumber}`,
      data: { amount: amount ?? null, method: input.method ?? 'manual', actorId: input.actorId ?? null },
      createdAtIso,
    });

    return {
      status: 'confirmed',
      order: detail?.order ?? { ...order, payment: { ...order.payment, status: 'paid', isPaid: true, paidDate: createdAtIso } },
      items: detail?.items ?? [],
      payments: detail?.paymentTransactions ?? [],
      files: detail?.files ?? [],
      steps,
      missingConfig: Array.from(new Set([...missingConfig, ...fileNotes])),
    };
  }

  /**
   * ADMIN hoàn tiền một đơn ĐÃ THANH TOÁN qua RPC `refund_order` (SECURITY DEFINER).
   *
   * RPC làm toàn bộ trong MỘT transaction: đổi `orders.payment_status='refunded'`, thu hồi
   * quyền tải (`order_files.revoked_at/revoked_reason`) và ghi sổ `order_refunds`.
   * Client KHÔNG tự cập nhật từng bảng — chỉ gọi RPC rồi đọc lại đơn từ DB.
   *
   * KHÔNG báo thành công khi RPC lỗi/không trả bản ghi: `success=false` kèm `error`.
   *
   * `reason` THỰC TẾ BẮT BUỘC (RPC `refund_order` từ chối lý do rỗng) — tham số vẫn để optional
   * chỉ vì tương thích chữ ký cũ; gọi thiếu lý do luôn trả `success=false`.
   */
  static async refundOrder(orderId: string, amount?: number, reason?: string): Promise<RefundOrderResult> {
    const cleanOrderId = (orderId ?? '').trim();
    const cleanReason = (reason ?? '').trim();
    if (!cleanOrderId) {
      return { success: false, error: 'Thiếu mã đơn hàng để hoàn tiền.' };
    }
    if (!cleanReason) {
      return { success: false, error: 'Cần ghi lý do hoàn tiền.' };
    }
    if (amount !== undefined && (!Number.isFinite(amount) || amount <= 0)) {
      return { success: false, error: 'Số tiền hoàn không hợp lệ — phải lớn hơn 0.' };
    }

    try {
      const { data, error } = await supabase.rpc('refund_order', {
        p_order_id: cleanOrderId,
        p_amount: amount ?? null,
        p_reason: cleanReason,
      });

      if (error) {
        const message =
          typeof (error as { message?: unknown }).message === 'string' &&
          (error as { message: string }).message.trim()
            ? (error as { message: string }).message
            : describeError(error);
        return { success: false, error: message };
      }

      return mapRefundRpcRow(data);
    } catch (err) {
      return { success: false, error: describeError(err) };
    }
  }
}
