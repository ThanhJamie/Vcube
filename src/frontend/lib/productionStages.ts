/**
 * Luật nấc sản xuất + nhãn thanh toán của màn đơn hàng admin (hàm thuần).
 */
import type { Order } from '@/types';
import { PRINTING_STAGE_INDEX } from '@/lib/printFileReadiness';
import { MES_PIPELINE_STAGES, type MESStage } from '@frontend/components/OrderProgress';
import {
  canAdvanceTo,
  canRollback,
  canStartProduction,
  isCodPayment,
  isPaidPayment,
  isTerminalOrderStatus,
} from '@frontend/lib/productionRules';

/** Khoá nấc sản xuất admin = id nấc MES (một nguồn với khách/xưởng), không tự đặt lại. */
export type ProductionStageKey = MESStage['id'];

/**
 * Nấc MES 0..7 → `orders.status` THẬT. Nghịch đảo `stageIndexFromStatus` (OrderProgress) ở mọi
 * trạng thái phân biệt được; `processing` gánh nấc 1–3 vì enum DB chỉ có một giá trị đó.
 */
export const STATUS_BY_STAGE_INDEX: readonly Order['status'][] = [
  'pending_payment',
  'processing',
  'processing',
  'processing',
  'printing',
  'post_processing',
  'packaging',
  'shipping',
];

/** 8 nấc sản xuất — nhãn/nấc LẤY NGUYÊN từ `MES_PIPELINE_STAGES`, không tự đặt lại. */
export const PRODUCTION_STAGES = MES_PIPELINE_STAGES.map((stage, index) => ({ ...stage, index }));

/** `null` = đơn chưa có trạng thái thanh toán. */
export interface PaymentState {
  paymentStatus: string | null;
  isPaid: boolean;
}

/** Phần của một đơn mà luật chuyển nấc cần. */
export interface StageState extends PaymentState {
  stageIndex: number;
  orderStatus: Order['status'];
  printFilesReady: boolean;
  printFileBlockReason: string | null;
}

/**
 * Nhãn thanh toán hiển thị trên thẻ đơn/chi tiết.
 *
 * Suy từ `paymentStatus`/`isPaid` THẬT của đơn; thiếu dữ liệu ⇒ nói "chưa rõ", không đoán
 * "đã trả". `className` dùng token màu sẵn có (theme Soft Studio).
 */
export interface PaymentBadgeView {
  label: string;
  className: string;
  detail: string;
}

export function paymentBadgeOf(job: PaymentState): PaymentBadgeView {
  if (isPaidPayment(job)) {
    return { label: 'Đã trả', className: 'bg-positive-tint text-positive border-positive/20', detail: 'Đã ghi nhận thanh toán' };
  }
  if (isCodPayment(job)) {
    return {
      label: 'COD',
      className: 'bg-info-tint text-info border-info/20',
      detail: 'Thu tiền khi giao hàng — chưa thu thì chưa thể chuyển sang in',
    };
  }
  if (job.paymentStatus === 'awaiting_payment') {
    return {
      label: 'Chưa trả (VietQR)',
      className: 'bg-warning-tint text-warning border-warning/20',
      detail: 'VietQR chưa nhận được tiền — chưa thể bắt đầu sản xuất',
    };
  }
  if (job.paymentStatus === 'unpaid') {
    return { label: 'Chưa trả', className: 'bg-warning-tint text-warning border-warning/20', detail: 'Chưa nhận được tiền' };
  }
  if (job.paymentStatus === 'cancelled') {
    return { label: 'Thanh toán đã huỷ', className: 'bg-danger-tint text-danger border-danger/20', detail: 'Giao dịch thanh toán đã bị huỷ' };
  }
  return {
    label: 'Chưa rõ thanh toán',
    className: 'bg-surface-muted text-fg-muted border-line',
    detail: 'Đơn chưa có trạng thái thanh toán trong orders.payment',
  };
}

/** Nhóm thanh toán để lọc danh sách đơn. */
export type PaymentFilterKey = 'paid' | 'cod' | 'unpaid' | 'refunded';

export const PAYMENT_FILTER_OPTIONS: ReadonlyArray<{ value: 'all' | PaymentFilterKey; label: string }> = [
  { value: 'all', label: 'Mọi thanh toán' },
  { value: 'unpaid', label: 'Chưa trả' },
  { value: 'paid', label: 'Đã trả' },
  { value: 'cod', label: 'COD' },
  { value: 'refunded', label: 'Đã hoàn tiền' },
];

/** Thiếu dữ liệu thanh toán ⇒ coi là chưa trả, không đoán đã trả. */
export function paymentFilterKeyOf(job: PaymentState): PaymentFilterKey {
  if (job.paymentStatus === 'refunded') return 'refunded';
  if (isPaidPayment(job)) return 'paid';
  if (isCodPayment(job)) return 'cod';
  return 'unpaid';
}

/** Kết quả kiểm một lần chuyển nấc — một guard duy nhất của màn đơn hàng. */
export interface ProductionStageMove {
  ok: boolean;
  /** Rỗng khi `ok`; khi bị chặn là lý do hiển thị cho admin. */
  reason: string;
}

/**
 * Có được chuyển `job` sang nấc `target` không (dùng `productionRules`, không guard cứng theo
 * phương thức thanh toán).
 */
export function stageMoveOf(
  job: StageState,
  target: number
): ProductionStageMove {
  if (target === job.stageIndex) return { ok: false, reason: 'Đơn đang ở nấc này' };
  if (target > job.stageIndex) {
    if (target > PRODUCTION_STAGES.length - 1) return { ok: false, reason: 'Đã ở nấc cuối (Đang giao)' };
    if (job.orderStatus === 'shipping' || isTerminalOrderStatus(job.orderStatus)) {
      return { ok: false, reason: 'Đơn đã giao/hoàn tất — không tiến nấc' };
    }
    if (!canAdvanceTo(job.stageIndex, target)) return { ok: false, reason: 'Chỉ tiến một nấc mỗi lần' };
    if (job.stageIndex <= 1 && !canStartProduction(job)) {
      const reason =
        job.paymentStatus === 'awaiting_payment'
          ? 'Chưa thanh toán (VietQR)'
          : job.paymentStatus === 'cancelled'
            ? 'Thanh toán đã huỷ'
            : 'Chưa rõ thanh toán';
      return { ok: false, reason };
    }
    // V1 — cùng cổng tệp in với lab: vào nấc in (>= 3) khi chưa xác minh tệp ⇒ chặn.
    if (job.stageIndex < PRINTING_STAGE_INDEX && target >= PRINTING_STAGE_INDEX && !job.printFilesReady) {
      return {
        ok: false,
        reason: job.printFileBlockReason ?? 'Chưa xác minh được tệp in cho mọi dòng cần in',
      };
    }
    return { ok: true, reason: '' };
  }
  if (!canRollback(job.stageIndex, job.orderStatus)) {
    return { ok: false, reason: 'Không lùi nấc từ Đang giao/Hoàn tất/Huỷ' };
  }
  if (target !== job.stageIndex - 1) return { ok: false, reason: 'Chỉ lùi một nấc mỗi lần' };
  return { ok: true, reason: '' };
}
