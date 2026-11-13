// W-14 — dẫn xuất HÀNG ĐỢI dùng chung cho bảng desktop (>=lg/1024) và danh sách card mobile (<lg).
// Chỉ TÍNH trạng thái từ guard sẵn có (`productionRules` + `printFileReadiness`); không giữ state,
// không ghi DB, không nới fail-closed. Một nguồn cho nhãn/khóa ⇒ hai bề mặt không lệch nhau.
import {
  canAcceptJob,
  canAdvanceTo,
  canMarkDelivered,
  canStartPrinting,
  canStartProduction,
  isTerminalOrderStatus,
} from '@frontend/lib/productionRules';
import {
  evaluatePrintFileGate,
  formatPrintFileGateReason,
  printFileGateAppliesTo,
  PRINTING_STAGE_INDEX,
  type PrintFileItemLike,
  type PrintFileRef,
} from '@/lib/printFileReadiness';
import { isPaymentBlocked } from '../PrintJobDetail';
import { MES_PIPELINE_STAGES } from '../../OrderProgress';

/**
 * Kiểu STRUCTURAL của một đơn trong hàng đợi — khai báo cục bộ (như `PrintJobDetail`) để module
 * frontend không import thẳng `backend/services` (gate `check-import-boundaries`).
 * `QueueOrderLike` của service tương thích đầy đủ khi truyền vào.
 */
export interface QueueOrderItem extends PrintFileItemLike {
  id: string;
  name: string;
  type: 'physical' | 'digital' | null;
  quantity: number;
  material: string | null;
  color: string | null;
  dimensions: string | null;
  resolution: string | null;
  infill: string | null;
  layerHeightMm: number | null;
  weightGrams: number | null;
  note: string | null;
  printFile: PrintFileRef | null;
}

export interface QueueOrderLike {
  id: string;
  orderNumber: string;
  date: string | null;
  estimatedDelivery: string;
  status: string;
  statusStageIndex: number | null;
  layerProgress: number | null;
  assignedPrinterId: string | null;
  paymentStatus: string | null;
  customerName: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
  customerNote: string | null;
  items: QueueOrderItem[];
}

export interface QueueFileGate {
  /** `true` chỉ khi MỌI dòng cần in có xác minh máy chủ — fail-closed khi chưa có. */
  ready: boolean;
  applicable: boolean;
  /** Lý do tiếng Việt khi đóng; `null` khi mở. */
  reason: string | null;
}

export function queueFileGate(row: QueueOrderLike): QueueFileGate {
  const gate = evaluatePrintFileGate(row.items);
  return {
    ready: gate.ready,
    applicable: gate.applicable,
    reason: formatPrintFileGateReason(gate),
  };
}

/**
 * Lý do nút "Nhận việc" bị khoá — nêu ĐÚNG điều kiện còn thiếu (thanh toán / trạng thái / nấc).
 * Không dùng `stageIndex = 1` mù: mọi guard đọc nấc hiện tại của chính đơn.
 */
export function acceptBlockedReason(row: QueueOrderLike): string {
  if (isTerminalOrderStatus(row.status)) return 'Đơn đã hoàn tất hoặc đã huỷ — không nhận việc.';
  if (row.statusStageIndex == null) return 'Hệ thống chưa có nấc tiến độ của đơn — không thể nhận việc.';
  if (isPaymentBlocked(row.paymentStatus)) return 'VietQR/chuyển khoản chưa được xác nhận thanh toán — chỉ đơn COD mới được nhận trước khi thu tiền.';
  if (!canStartProduction({ paymentStatus: row.paymentStatus })) return 'Đơn chưa đủ điều kiện thanh toán để bắt đầu in.';
  if (row.statusStageIndex > 1) return 'Đơn đã qua nấc nhận việc (chỉ nhận ở nấc 1–2/8).';
  return 'Chưa đủ điều kiện nhận việc.';
}

export interface QueueRowActions {
  disabled: boolean;
  terminal: boolean;
  canAccept: boolean;
  canConfirmDone: boolean;
  canDeliver: boolean;
}

/** Trạng thái 4 nút hành động — đọc đúng guard hiện có, không tự suy lại điều kiện. */
export function queueRowActions(row: QueueOrderLike, busyOrderId: string): QueueRowActions {
  const stageIndex = row.statusStageIndex;
  const terminal = isTerminalOrderStatus(row.status);
  return {
    disabled: busyOrderId === row.id,
    terminal,
    canAccept: canAcceptJob(row, stageIndex),
    canConfirmDone: !terminal && canStartProduction(row) && canAdvanceTo(stageIndex, 7),
    canDeliver: canMarkDelivered(stageIndex, row.status),
  };
}

export function confirmDoneTitle(row: QueueOrderLike, canConfirmDone: boolean): string {
  if (canConfirmDone) return 'Chuyển nấc 7/8 → 8/8 (Xuất xưởng giao)';
  return isPaymentBlocked(row.paymentStatus)
    ? 'Chưa xác nhận thanh toán (VietQR/chuyển khoản) — chưa được tiến nấc.'
    : 'Chỉ xác nhận khi đơn đang ở nấc 7/8 (Đóng gói) và chưa kết thúc.';
}

export const DELIVER_READY_TITLE = 'Đánh dấu đơn đã giao cho khách';
export const DELIVER_BLOCKED_TITLE =
  'Chỉ đánh dấu đã giao khi đơn ở nấc 8/8 và trạng thái Đang giao.';

/** Vì sao nút nấc bị khoá — chỉ để CHỌN một dòng giải thích, không đổi luật khoá. */
export type QueueStageLockKind = 'payment' | 'print-file' | 'order' | null;

export interface QueueStageButton {
  paidReady: boolean;
  fileReady: boolean;
  locked: boolean;
  title: string;
  /** `null` khi nút mở; nguồn của `title` khi nút khoá (dùng cho note inline dưới cụm nấc). */
  lockKind: QueueStageLockKind;
}

/**
 * Trạng thái một nút nấc (1–8). `fileReady` = kết quả `canStartPrinting(row.items)`.
 * Nấc >= 3 khi chưa verified ⇒ KHÓA (title nêu lý do tệp in), y hệt bảng desktop.
 */
export function queueStageButton(
  row: QueueOrderLike,
  idx: number,
  fileReady: boolean,
  fileGateReason: string | null,
): QueueStageButton {
  const stageIndex = row.statusStageIndex;
  const paidReady = canStartProduction(row);
  // Một nguồn biên "bước vào in": helper của luật, không hardcode số nấc ở UI.
  const enteringPrinting = printFileGateAppliesTo(stageIndex) && idx >= PRINTING_STAGE_INDEX;
  const locked = !paidReady || !canAdvanceTo(stageIndex, idx) || (enteringPrinting && !fileReady);
  const title = !paidReady
    ? 'VietQR/chuyển khoản chưa được xác nhận thanh toán — chưa được tiến nấc (COD được phép).'
    : enteringPrinting && !fileReady
      ? `Chưa bắt đầu in được: ${fileGateReason ?? 'chưa xác minh được tệp in'}. Chỉ được nhận việc/kiểm tra hồ sơ.`
      : locked
        ? `Không lùi/nhảy nấc — chỉ tiến từ nấc ${stageIndex != null ? stageIndex + 1 : '—'} lên nấc kế tiếp`
        : `Đặt nấc ${idx + 1}/8 — ${MES_PIPELINE_STAGES[idx].label}`;
  const lockKind: QueueStageLockKind = !locked
    ? null
    : !paidReady
      ? 'payment'
      : enteringPrinting && !fileReady
        ? 'print-file'
        : 'order';
  return { paidReady, fileReady, locked, title, lockKind };
}

/**
 * Lý do DUY NHẤT để hiện dưới cụm 8 nấc trên cảm ứng (không lặp 8 lần): ưu tiên thanh toán,
 * rồi cổng tệp in. Chỉ trả lời khi khoá do điều kiện nghiệp vụ, bỏ qua khoá "không lùi/nhảy nấc".
 * Câu chữ lấy nguyên văn từ `queueStageButton` — không viết lại lý do ở tầng UI.
 */
export function queueStageLockNote(
  row: QueueOrderLike,
  fileReady: boolean,
  fileGateReason: string | null,
): { kind: 'payment' | 'print-file'; title: string } | null {
  const buttons = MES_PIPELINE_STAGES.map((_, idx) =>
    queueStageButton(row, idx, fileReady, fileGateReason),
  );
  for (const kind of ['payment', 'print-file'] as const) {
    const hit = buttons.find((button) => button.lockKind === kind);
    if (hit) return { kind, title: hit.title };
  }
  return null;
}

/** Cùng bộ lọc với DataTable desktop (mã đơn + tên mặt hàng). */
export function matchesQueueFilter(row: QueueOrderLike, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    row.orderNumber.toLowerCase().includes(q) ||
    row.items.some((it) => it.name.toLowerCase().includes(q))
  );
}
