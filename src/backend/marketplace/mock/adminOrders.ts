/**
 * Admin orders mock (Task M4-01) — 100% THUẦN.
 *
 * Không React, không Supabase/REST/Storage, không clock/random: `now` bơm từ ngoài nên
 * unit-test chạy không cần DOM. Adapter `marketplace/index.ts` giữ cache sessionStorage;
 * file này chỉ là reducer/selector trên `MarketplaceMockState`.
 *
 * LUẬT MOCK
 * ---------
 *  - Chỉ `admin` được đọc/ghi namespace này; vai trò khác ⇒ `forbidden`.
 *  - `confirmPayment`/`refund` tái dùng reducer store M0: ghi mock ledger + cấp/thu hồi
 *    quyền tải; KHÔNG có tiền thật, KHÔNG gọi payment gateway.
 *  - `assignWorkshop` chỉ cho đơn CẦN IN (`hasPrintWorkItem`, không phải đơn tệp số) và chỉ
 *    gán actor demo role `workshop`; đơn terminal/hoàn tiền bị chặn.
 *  - `advanceStage` tiến/lùi ĐÚNG 1 nấc. Vào sản xuất (nấc ≥ 3) đọc mock ledger để xác nhận
 *    đã thu tiền; rời nấc sau QC (nấc 6) đọc mock QC và cần bản ghi GẦN NHẤT đạt. QC là
 *    quyền của xưởng (M3-03) — admin chỉ ĐỌC qua `latestJob`.
 *  - 4 hàng đợi đếm bằng đúng predicate của `@frontend/lib/adminQueues` (một nguồn luật,
 *    không định nghĩa lại tiêu chí ở backend).
 */
import type { Order } from '@/types';
import type {
  OrderDetailResult,
  OrderFileRecord,
  OrderItemRecord,
  PaymentTransactionRecord,
} from '@/types/orderRecords';
import type { LedgerEntry, MarketplaceMockState, DemoRole } from '@/types/marketplaceMock';
import {
  buildAdminQueueCards,
  hasPrintWorkItem,
  type AdminQueueId,
} from '@frontend/lib/adminQueues';
import type {
  AdminOrderJobView,
  AdminOrderQueue,
  AdminOrderWorkshopOption,
} from '../ports';
import { MOCK_ACTORS } from './fixtures';
import { latestQcForJob } from './qc';
import {
  confirmPayment as storeConfirmPayment,
  refund as storeRefund,
  type MutationResult,
} from './store';

export type MockAdminOrdersErrorCode = 'forbidden' | 'not_found' | 'invalid' | 'conflict';

export class MockAdminOrdersError extends Error {
  readonly code: MockAdminOrdersErrorCode;

  constructor(code: MockAdminOrdersErrorCode, message: string) {
    super(message);
    this.name = 'MockAdminOrdersError';
    this.code = code;
  }
}

/** Trạm in demo dùng cho Select phân bổ (actor role `workshop`). */
export const MOCK_WORKSHOP_OPTIONS: readonly AdminOrderWorkshopOption[] = MOCK_ACTORS.filter(
  (actor) => actor.role === 'workshop'
).map((actor) => ({ id: actor.id, name: actor.displayName }));

/**
 * Nấc Kanban 0–7 → `orders.status`. CANONICAL: `STATUS_BY_STAGE_INDEX`
 * (src/frontend/stores/useProductionStore.ts) — nghịch đảo `stageIndexFromStatus`.
 *
 * shortcut: backend không được import frontend (layering) nên chép tay; đổi canonical thì đổi
 * cả `MY_ORDER_STATUS_BY_STAGE` (workshop/constants) và test `mockStatusMapping`.
 */
export const ORDER_STATUS_BY_STAGE: readonly Order['status'][] = [
  'pending_payment',
  'processing',
  'processing',
  'processing',
  'printing',
  'post_processing',
  'packaging',
  'shipping',
];

function requireAdmin(role: DemoRole): void {
  if (role !== 'admin') {
    throw new MockAdminOrdersError(
      'forbidden',
      'Chỉ quản trị viên mới được xử lý đơn hàng (demo).'
    );
  }
}

function requireText(value: unknown, message: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new MockAdminOrdersError('invalid', message);
  }
  return value.trim();
}

function requireNow(value: unknown): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new MockAdminOrdersError('invalid', 'Thời điểm thao tác demo không hợp lệ.');
  }
  return value;
}

function findOrder(state: MarketplaceMockState, orderId: string): Order {
  const order = state.orders.find((item) => item.id === orderId);
  if (!order) throw new MockAdminOrdersError('not_found', `Đơn demo không tồn tại: ${orderId}`);
  return order;
}

function replaceOrder(state: MarketplaceMockState, order: Order): MarketplaceMockState {
  return {
    ...state,
    orders: state.orders.map((item) => (item.id === order.id ? order : item)),
  };
}

/** Tiền thực thu của đơn theo mock ledger (`charge` +, `refund` −, chỉ entry `posted`). */
function netCharge(state: MarketplaceMockState, orderId: string): number {
  return state.ledger
    .filter((entry) => entry.orderId === orderId && entry.status === 'posted')
    .reduce(
      (total, entry) =>
        total +
        (entry.kind === 'charge' ? entry.amount : entry.kind === 'refund' ? -entry.amount : 0),
      0
    );
}

function isTerminal(order: Order): boolean {
  return order.status === 'cancelled' || order.status === 'completed';
}

/** Mọi đơn demo (buyer + guest + đơn gắn job xưởng), mới nhất trước. */
export function listAll(state: MarketplaceMockState, role: DemoRole): Order[] {
  requireAdmin(role);
  return [...state.orders].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

/** 4 hàng đợi dashboard — đếm bằng predicate dùng chung, không tự viết lại luật. */
export function queues(
  state: MarketplaceMockState,
  role: DemoRole,
  now: string
): AdminOrderQueue[] {
  requireAdmin(role);
  const nowMs = Date.parse(requireNow(now));
  return buildAdminQueueCards(state.orders, nowMs, { loaded: true }).map((card) => ({
    id: card.id as AdminQueueId,
    label: card.label,
    count: card.count ?? 0,
    orderIds: card.orderIds,
  }));
}

export function confirmPayment(
  state: MarketplaceMockState,
  role: DemoRole,
  orderId: string,
  now: string
): MutationResult<Order> {
  requireAdmin(role);
  const order = findOrder(state, requireText(orderId, 'Thiếu mã đơn demo.'));
  const at = requireNow(now);
  // Reducer M0 lo phần mock ledger + quyền tải; đã trả rồi thì trả nguyên đơn (idempotent).
  return storeConfirmPayment(state, order.id, at);
}

export function refund(
  state: MarketplaceMockState,
  role: DemoRole,
  orderId: string,
  reason: string,
  now: string
): MutationResult<Order> {
  requireAdmin(role);
  const order = findOrder(state, requireText(orderId, 'Thiếu mã đơn demo.'));
  const why = requireText(reason, 'Cần lý do hoàn tiền demo.');
  // Reducer M0 thu hồi quyền tải + ghi ledger refund; đã hoàn rồi thì idempotent.
  return storeRefund(state, order.id, why, requireNow(now));
}

export function assignWorkshop(
  state: MarketplaceMockState,
  role: DemoRole,
  orderId: string,
  workshopId: string
): MutationResult<Order> {
  requireAdmin(role);
  const order = findOrder(state, requireText(orderId, 'Thiếu mã đơn demo.'));
  const workshop = requireText(workshopId, 'Chọn trạm in trước khi phân bổ (demo).');
  if (isTerminal(order) || order.payment.status === 'refunded') {
    throw new MockAdminOrdersError(
      'conflict',
      'Đơn đã kết thúc hoặc hoàn tiền — không phân bổ lại xưởng.'
    );
  }
  if (!hasPrintWorkItem(order)) {
    throw new MockAdminOrdersError('invalid', 'Đơn chỉ có tệp số — không có việc in để gán xưởng.');
  }
  if (!MOCK_WORKSHOP_OPTIONS.some((option) => option.id === workshop)) {
    throw new MockAdminOrdersError('invalid', `Trạm in demo không tồn tại: ${workshop}`);
  }
  if (order.assignedWorkshopId === workshop) return { state, value: order };
  const updated: Order = { ...order, assignedWorkshopId: workshop };
  return { state: replaceOrder(state, updated), value: updated };
}

/**
 * Tiến/lùi MỘT nấc sản xuất. Cổng đọc mock ledger (đã thu tiền trước nấc 3) và mock QC
 * (rời nấc QC 5 → 6 cần bản ghi QC gần nhất đạt). Admin không ghi QC.
 */
export function advanceStage(
  state: MarketplaceMockState,
  role: DemoRole,
  orderId: string,
  stageIndex: number,
  now: string
): MutationResult<Order> {
  requireAdmin(role);
  const order = findOrder(state, requireText(orderId, 'Thiếu mã đơn demo.'));
  requireNow(now);
  if (isTerminal(order) || order.payment.status === 'refunded') {
    throw new MockAdminOrdersError('conflict', 'Đơn đã kết thúc hoặc hoàn tiền — không chuyển nấc.');
  }
  if (!Number.isInteger(stageIndex) || stageIndex < 0 || stageIndex > ORDER_STATUS_BY_STAGE.length - 1) {
    throw new MockAdminOrdersError('invalid', 'Nấc sản xuất demo phải là số nguyên 0–7.');
  }
  const current = order.statusStageIndex ?? 0;
  if (stageIndex === current) return { state, value: order };
  if (Math.abs(stageIndex - current) !== 1) {
    throw new MockAdminOrdersError('invalid', 'Mỗi lần chỉ tiến/lùi ĐÚNG 1 nấc (demo).');
  }

  if (stageIndex > current) {
    const paid = order.payment.isPaid === true || netCharge(state, order.id) > 0;
    if (stageIndex >= 3 && !paid) {
      throw new MockAdminOrdersError(
        'conflict',
        'Đơn chưa được thu tiền trong mock ledger — chưa vào sản xuất.'
      );
    }
    if (stageIndex > 5) {
      const job = state.jobs.find((item) => item.orderId === order.id);
      const qc = job ? latestQcForJob(state, job.id) : null;
      if (job && (!qc || qc.result !== 'pass')) {
        throw new MockAdminOrdersError(
          'conflict',
          'QC gần nhất chưa đạt hoặc chưa có — không rời nấc QC (demo).'
        );
      }
    }
  }

  const updated: Order = {
    ...order,
    statusStageIndex: stageIndex,
    status: ORDER_STATUS_BY_STAGE[stageIndex],
  };
  return { state: replaceOrder(state, updated), value: updated };
}

function jobForOrder(state: MarketplaceMockState, orderId: string): AdminOrderJobView | null {
  const job = state.jobs.find((item) => item.orderId === orderId);
  if (!job) return null;
  return {
    job,
    latestQc: latestQcForJob(state, job.id),
    shipment: state.shipments.find((item) => item.jobId === job.id) ?? null,
  };
}

/** Job in + QC gần nhất + vận chuyển — CHỈ ĐỌC (admin không ghi QC). */
export function latestJob(
  state: MarketplaceMockState,
  role: DemoRole,
  orderId: string
): AdminOrderJobView | null {
  requireAdmin(role);
  return jobForOrder(state, requireText(orderId, 'Thiếu mã đơn demo.'));
}

export function workshops(role: DemoRole): AdminOrderWorkshopOption[] {
  requireAdmin(role);
  return MOCK_WORKSHOP_OPTIONS.map((option) => ({ ...option }));
}

function toPaymentTransactions(entries: readonly LedgerEntry[]): PaymentTransactionRecord[] {
  return entries.map((entry) => ({
    id: entry.id,
    orderId: entry.orderId,
    transactionId: entry.id,
    amount: entry.amount,
    // Nói thẳng nguồn: mock ledger, KHÔNG phải giao dịch ngân hàng/cổng thanh toán.
    paymentGateway: `mock-ledger:${entry.kind}`,
    payload: { party: entry.party, status: entry.status },
    status: entry.status,
    createdAt: entry.createdAt,
  }));
}

function toOrderItems(order: Order): OrderItemRecord[] {
  return order.items.map((item) => ({
    id: item.id,
    orderId: order.id,
    productId: item.productId ?? '',
    sellerType: item.designerId ? 'designer' : 'platform',
    fulfillment: item.type === 'digital' ? 'digital' : 'print',
    quantity: item.quantity,
    unitPrice: item.price,
    lineTotal: item.price * item.quantity,
    workshopId: null,
    designerId: item.designerId ?? null,
    workshopCommissionPercentSnapshot: null,
    royaltyPercentSnapshot: null,
    workshopPayoutAmount: null,
    designerPayoutAmount: null,
    platformFeeAmount: null,
  }));
}

function toOrderFiles(state: MarketplaceMockState, orderId: string): OrderFileRecord[] {
  return state.entitlements
    .filter((item) => item.orderId === orderId && item.revokedAt === null)
    .map((item) => ({
      id: item.id,
      orderId,
      productId: item.productId,
      // Không có Storage trong mock: path rỗng, UI không được in ra như tệp thật.
      storagePath: '',
      license: item.license,
      createdAt: item.createdAt,
    }));
}

/** Chi tiết đơn cho panel FL-1 ở mock — dựng từ state, mọi phần không có nguồn ghi `—`. */
export function detail(
  state: MarketplaceMockState,
  role: DemoRole,
  orderId: string
): OrderDetailResult {
  requireAdmin(role);
  const order = findOrder(state, requireText(orderId, 'Thiếu mã đơn demo.'));
  const ledger = state.ledger.filter((entry) => entry.orderId === order.id);
  const warnings = [
    'Chế độ DEMO: đơn/dòng tiền/quyền tải đọc từ mock state trong tab — không gọi DB/Supabase, không có tiền thật.',
    'DEMO: "giao dịch" bên dưới là mock ledger (charge/refund), không phải payment_transactions thật.',
  ];
  if (jobForOrder(state, order.id)) {
    warnings.push('DEMO: QC/vận chuyển của job in xem ở khối “QC & vận chuyển demo” (chỉ đọc).');
  }
  return {
    order,
    items: toOrderItems(order),
    paymentTransactions: toPaymentTransactions(ledger),
    files: toOrderFiles(state, order.id),
    sources: {
      order: 'orders_table',
      items: 'orders_json_snapshot',
      payments: ledger.length > 0 ? 'payment_transactions' : 'not_found',
      files: 'order_files',
    },
    warnings,
  };
}
