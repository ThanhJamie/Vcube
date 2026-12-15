/**
 * adminQueues — 4 hàng đợi việc của console admin (A0, `docs/po/marketplace/ADMIN-IA-REVISION.md` §4).
 *
 * VÌ SAO TÁCH MODULE THUẦN
 * ------------------------
 * Dashboard trước đây là "số liệu" và KPI chính là tổng `payment.total` của MỌI đơn trong kỳ
 * (cộng cả đơn huỷ/chưa thu) ⇒ con số vừa không có định nghĩa, vừa không dẫn tới hành động.
 * Bốn hàng đợi dưới đây thay thế nó. Luật đếm nằm ở đây (không nằm trong component) để
 * unit test khóa được định nghĩa và panel chỉ render.
 *
 * LUẬT ĐẾM (V1 — chỉ dùng dữ liệu đơn đã nạp, KHÔNG tự suy):
 *   - `null` = CHƯA có dữ liệu đơn (mảng rỗng/không truyền) ⇒ UI hiển thị “—”.
 *   - `0` = có dữ liệu đơn nhưng không đơn nào khớp ⇒ UI hiển thị `0` (số 0 thật).
 *   - `{ loaded: true }` = bảng đơn đã tải xong ⇒ mảng rỗng vẫn là `0` (bảng trống thật).
 *   - Đơn `completed`/`cancelled` là terminal ⇒ không vào hàng đợi nào.
 *
 * KHÔNG đọc DB, KHÔNG gọi mạng — chỉ nhận `Order[]` đã nạp.
 */

import type { Order } from '../../types';
import { evaluatePrintFileGate, printFileGateAppliesTo } from '../../lib/printFileReadiness';

export type AdminQueueId =
  | 'awaiting-payment'
  | 'missing-print-file'
  | 'unassigned-workshop'
  | 'overdue-delivery';

export interface AdminQueueDefinition {
  id: AdminQueueId;
  /** Nhãn ngắn, không jargon. */
  label: string;
  /** Một câu nêu RÕ tiêu chí đếm (data-honesty: không hứa, không đoán). */
  description: string;
  /** Tên glyph trong `iconMap` (render qua `<Icon />`). */
  icon: string;
  /** Màn xử lý duy nhất (§IA: chỉ còn MỘT mục đơn canonical). */
  targetSection: 'orders';
  ctaLabel: string;
}

/** Thứ tự cố định = độ ưu tiên xử lý trên dashboard. */
export const ADMIN_QUEUE_DEFINITIONS: readonly AdminQueueDefinition[] = [
  {
    id: 'awaiting-payment',
    label: 'Chờ thanh toán',
    description: 'Đơn VietQR/chuyển khoản chưa ghi nhận tiền — không tính COD.',
    icon: 'payments',
    targetSection: 'orders',
    ctaLabel: 'Mở đơn hàng',
  },
  {
    id: 'missing-print-file',
    label: 'Chưa xác minh tệp in',
    description: 'Đơn đã trả tiền, có dòng cần in nhưng máy chủ chưa xác minh được tệp in.',
    icon: 'upload_file',
    targetSection: 'orders',
    ctaLabel: 'Mở đơn hàng',
  },
  {
    id: 'unassigned-workshop',
    label: 'Chưa gán xưởng',
    description: 'Đơn cần in chưa vào sản xuất và chưa có xưởng nhận.',
    icon: 'engineering',
    targetSection: 'orders',
    ctaLabel: 'Mở đơn hàng',
  },
  {
    id: 'overdue-delivery',
    label: 'Quá hạn giao',
    description: 'Ngày giao dự kiến đã qua, đơn chưa hoàn tất hoặc huỷ.',
    icon: 'local_shipping',
    targetSection: 'orders',
    ctaLabel: 'Mở đơn hàng',
  },
] as const;

export interface AdminQueueCard extends AdminQueueDefinition {
  /** `null` = chưa có dữ liệu đơn (UI: “—”); số = đếm thật (kể cả 0). */
  count: number | null;
  /** Id các đơn khớp — để UI/browser test đối chiếu được CTA mở đúng tập. */
  orderIds: string[];
}

/** `completed`/`cancelled` là terminal: không còn việc để xử lý. */
export function isTerminalOrderStatus(status: string | null | undefined): boolean {
  return status === 'completed' || status === 'cancelled';
}

/** Đơn còn mở (mọi trạng thái trừ terminal). */
export function isOpenOrder(order: Pick<Order, 'status'>): boolean {
  return !isTerminalOrderStatus(order.status);
}

/** Đã ghi nhận thanh toán (không tính đã hoàn tiền). */
function isPaidOrder(order: Pick<Order, 'payment'>): boolean {
  const status = order.payment?.status ?? null;
  if (status === 'refunded') return false;
  return order.payment?.isPaid === true || status === 'paid';
}

function paymentStatusOf(order: Pick<Order, 'payment'>): string | null {
  return order.payment?.status ?? null;
}

/**
 * (a) Chờ thanh toán: `awaiting_payment`/`unpaid` (VietQR, chuyển khoản).
 * COD thu khi giao nên KHÔNG chờ trước; đơn đã trả (kể cả `isPaid` lệch status) cũng bỏ.
 * Đơn cũ thiếu `payment.status` mà còn ở trạng thái `pending_payment` vẫn tính.
 */
export function isAwaitingPayment(order: Pick<Order, 'status' | 'payment'>): boolean {
  if (order.payment?.isPaid === true) return false;
  const status = paymentStatusOf(order);
  if (status === 'cod') return false;
  if (status === 'paid' || status === 'cancelled') return false;
  if (status === 'awaiting_payment' || status === 'unpaid') return true;
  return status === null && order.status === 'pending_payment';
}

/** Có ít nhất một dòng CẦN IN (`digital` = mua tệp số, không phải việc in). */
export function hasPrintWorkItem(order: Pick<Order, 'items'>): boolean {
  return (order.items ?? []).some((item) => item?.type !== 'digital');
}

/**
 * (b) Thiếu hồ sơ tệp in: dùng ĐÚNG cổng dùng chung `evaluatePrintFileGate`.
 * Chỉ xét đơn còn ở bước TRƯỚC khi vào in (`printFileGateAppliesTo`) — đơn đã ở nấc in
 * không bị chặn lại (cùng luật với Kanban/xưởng). Không có xác minh máy chủ (UI không giữ
 * kết quả xác minh) ⇒ fail-closed: dòng cần in được coi là CHƯA xác minh.
 */
export function needsPrintFileVerification(
  order: Pick<Order, 'items' | 'statusStageIndex' | 'printVerification' | 'payment'>,
): boolean {
  // Máy chủ chỉ xác minh tệp của đơn ĐÃ trả tiền; đơn chưa trả chưa thể có kết quả nên không phải
  // "thiếu tệp" (đã nằm ở hàng đợi chờ thanh toán).
  // Đơn COD chưa thu cũng chưa được xác minh; nó bị chặn ở cổng chuyển nấc (cần thu tiền trước khi in).
  if (!isPaidOrder(order)) return false;
  const gate = evaluatePrintFileGate(order.items ?? [], order.printVerification);
  return gate.applicable && !gate.ready && printFileGateAppliesTo(order.statusStageIndex);
}

/**
 * (c) Chưa gán xưởng: đơn cần in, chưa vào sản xuất (nấc ≤ 2) và chưa có `assignedWorkshopId`.
 * Đơn đã ở nấc in trở lên thì xưởng đang làm — không kết luận "chưa gán" từ cột trống.
 */
export function needsWorkshopAssignment(
  order: Pick<Order, 'items' | 'statusStageIndex' | 'assignedWorkshopId'>,
): boolean {
  if (!hasPrintWorkItem(order)) return false;
  if (order.assignedWorkshopId) return false;
  const stage = order.statusStageIndex;
  return stage === null || stage <= 2;
}

/** Ngày giao chỉ có `YYYY-MM-DD` = hạn CUỐI NGÀY; timestamp đầy đủ giữ nguyên. */
function dueTimestamp(value: string | null | undefined): number | null {
  const raw = (value ?? '').trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const endOfDay = Date.parse(`${raw}T23:59:59.999`);
    return Number.isFinite(endOfDay) ? endOfDay : null;
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

/** (d) Quá hạn giao: hạn < now và đơn chưa terminal. Thiếu/không đọc được ngày ⇒ bỏ. */
export function isOverdueDelivery(
  order: Pick<Order, 'estimatedDelivery' | 'status'>,
  now: number = Date.now(),
): boolean {
  if (!isOpenOrder(order)) return false;
  const due = dueTimestamp(order.estimatedDelivery);
  if (due === null) return false;
  return due < now;
}

const QUEUE_PREDICATES: Record<AdminQueueId, (order: Order, now: number) => boolean> = {
  'awaiting-payment': (order) => isAwaitingPayment(order),
  'missing-print-file': (order) => needsPrintFileVerification(order),
  'unassigned-workshop': (order) => needsWorkshopAssignment(order),
  'overdue-delivery': (order, now) => isOverdueDelivery(order, now),
};

/**
 * `?queue=` trên URL → id hàng đợi hợp lệ. Giá trị thiếu/lạ ⇒ `null` (KHÔNG lọc gì),
 * để link cũ hoặc gõ tay không làm danh sách trống vô cớ.
 */
export function parseAdminQueueId(raw: string | null | undefined): AdminQueueId | null {
  const value = (raw ?? '').trim();
  return ADMIN_QUEUE_DEFINITIONS.some((definition) => definition.id === value)
    ? (value as AdminQueueId)
    : null;
}

/** Định nghĩa (nhãn + mô tả + icon) của một hàng đợi — panel dùng để render chip lọc. */
export function getAdminQueueDefinition(
  id: AdminQueueId | null | undefined,
): AdminQueueDefinition | null {
  if (!id) return null;
  return ADMIN_QUEUE_DEFINITIONS.find((definition) => definition.id === id) ?? null;
}

/**
 * Đơn khớp MỘT hàng đợi, dùng ĐÚNG predicate của `buildAdminQueueCards` (không định nghĩa lại
 * luật). Đơn terminal (`completed`/`cancelled`) không bao giờ khớp — giống lúc đếm trên
 * dashboard, nên số trên card và số dòng trong danh sách đã lọc luôn cùng một định nghĩa.
 *
 * Trả `[]` khi chưa chọn hàng đợi (caller phân biệt bằng `queueId == null`).
 */
export function filterOrdersByQueue(
  orders: readonly Order[] | null | undefined,
  queueId: AdminQueueId | null | undefined,
  now: number = Date.now(),
): Order[] {
  if (!queueId) return [];
  const predicate = QUEUE_PREDICATES[queueId];
  if (!predicate) return [];
  return (orders ?? []).filter((order) => isOpenOrder(order) && predicate(order, now));
}

/**
 * Tập id đơn khớp hàng đợi — `null` = KHÔNG lọc (khác với tập rỗng = lọc nhưng 0 đơn khớp).
 * Danh sách Kanban/Điều phối dùng hàm này thay vì tự viết lại 4 luật.
 */
export function adminQueueOrderIds(
  orders: readonly Order[] | null | undefined,
  queueId: AdminQueueId | null | undefined,
  now: number = Date.now(),
): ReadonlySet<string> | null {
  if (!queueId) return null;
  return new Set(filterOrdersByQueue(orders, queueId, now).map((order) => order.id));
}

/**
 * Đếm 4 hàng đợi trên cùng một mảng đơn.
 *
 * `loaded` cho caller phân biệt “đã tải xong và bảng đơn RỖNG” (0 thật) với “chưa có dữ liệu”.
 * Bỏ `loaded` ⇒ hành vi cũ: `orders` rỗng/không truyền ⇒ `count = null` (UI “—”), không 0 giả.
 */
export function buildAdminQueueCards(
  orders: readonly Order[] | null | undefined,
  now: number = Date.now(),
  options?: { loaded?: boolean },
): AdminQueueCard[] {
  const hasData =
    options?.loaded === true ||
    (options?.loaded !== false && Array.isArray(orders) && orders.length > 0);
  const openOrders = hasData ? ((orders ?? []) as Order[]).filter(isOpenOrder) : [];

  return ADMIN_QUEUE_DEFINITIONS.map((definition) => {
    if (!hasData) return { ...definition, count: null, orderIds: [] };
    const matched = openOrders.filter((order) => QUEUE_PREDICATES[definition.id](order, now));
    return { ...definition, count: matched.length, orderIds: matched.map((order) => order.id) };
  });
}
