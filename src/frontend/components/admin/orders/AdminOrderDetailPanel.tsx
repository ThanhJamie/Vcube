/**
 * AdminOrderDetailPanel — màn CHI TIẾT ĐƠN cho admin (FL-1).
 *
 * Vai trò:
 * - Đọc đơn + `order_items` + `payment_transactions` + `order_files` từ DB (`OrderService.getOrderDetail`).
 * - Hiển thị: items, snapshot tiền §3b (trước/sau khi chốt), giao dịch thanh toán, file số, timeline trạng thái.
 * - Khối **"Điều kiện sản xuất"**: 3 điều kiện (thanh toán / tệp in / phân xưởng) + 1 câu "việc tiếp theo".
 *   CHỈ ĐỌC — không có nút ghi DB; dùng đúng luật dùng chung `productionRules` + `printFileReadiness`.
 * - Nút **"Xác nhận đã nhận tiền"** → `OrderService.confirmManualPayment` (thủ công; không gateway).
 *
 * LUẬT TRUNG THỰC: trường `null` = CHƯA CHỐT/CHƯA CẤU HÌNH ⇒ render `—`/nhãn "chưa cấu hình".
 * Không hiển thị số 0 thay cho "chưa biết"; không tự coi là đã thanh toán khi DB chưa ghi.
 *
 * Component là NỘI DUNG (không tự bọc `<Modal>`) để nhúng vào modal chi tiết đơn sẵn có của
 * Group5ProductionPanel — không tạo route mới, không đổi layout/màn cũ.
 */
import React, { useCallback, useEffect, useState } from 'react';
import type { Order } from '@/types';
import type { OrderDetailResult } from '@/types/orderRecords';
import { OrderService } from '../../../../backend/services/orderService';
import { getMarketplace } from '../../../../backend/marketplace';
import { isMockMarketplace } from '../../../../backend/marketplace/mode';
import type { AdminOrderJobView } from '../../../../backend/marketplace/ports';
import { fullRefundGate, summarizeOrderLedger, type OrderFinanceSummary } from '../../../../backend/marketplace/mock/ledger';
import { useAuth } from '@frontend/context/AuthContext';
import { Badge, Button, Field, Icon, Input, Money, Select, Skeleton } from '@frontend/ui';
import type { BadgeVariant } from '@frontend/ui';
import { EMPTY_VALUE, formatCurrency, formatDateTime } from '../../../lib/format';
import {
  canStartProduction,
  isCodPayment,
  isPaidPayment,
  isTerminalOrderStatus,
} from '@frontend/lib/productionRules';
import {
  evaluatePrintFileGate,
  formatPrintFileGateReason,
  printFileGateAppliesTo,
} from '@/lib/printFileReadiness';
import { RefundOrderDialog } from './RefundOrderDialog';
import { CustomPrintDownloads } from '../../workshop/CustomPrintDownloads';

interface AdminOrderDetailPanelProps {
  orderId: string;
  onShowToast?: (message: string) => void;
  /** Gọi sau khi xác nhận thành công để panel cha tải lại danh sách đơn. */
  onConfirmed?: (order: Order) => void;
}

const moneyOrDash = (v: number | null | undefined): React.ReactNode =>
  typeof v === 'number' && Number.isFinite(v) ? <Money value={v} size="base" className="text-fg" /> : EMPTY_VALUE;

const percentOrDash = (v: number | null | undefined): string =>
  typeof v === 'number' && Number.isFinite(v) ? `${v}%` : EMPTY_VALUE;

const dateOrDash = (v: string | null | undefined): string => {
  if (!v) return EMPTY_VALUE;
  const formatted = formatDateTime(v);
  return formatted === EMPTY_VALUE ? v : formatted;
};

/** Chuỗi thiếu ⇒ "Chưa có" (khối điều kiện đọc như câu, không dùng `—` trần). */
const textOrMissing = (v: string | null | undefined): string => {
  const value = (v ?? '').trim();
  return value.length > 0 ? value : 'Chưa có';
};

/** Một ô điều kiện: nhãn + badge trạng thái + giải thích (chỉ đọc). */
const ConditionCard: React.FC<{
  icon: string;
  title: string;
  badge: React.ReactNode;
  children: React.ReactNode;
}> = ({ icon, title, badge, children }) => (
  <div className="min-w-0 space-y-1.5 rounded-md border border-line-subtle bg-surface-muted p-3">
    <p className="flex items-center gap-1.5 text-xs font-semibold text-fg-muted">
      <Icon name={icon} size={14} className="shrink-0" aria-hidden="true" />
      <span>{title}</span>
    </p>
    <div className="flex flex-wrap items-center gap-1.5">{badge}</div>
    <div className="space-y-0.5 text-xs leading-relaxed text-fg-muted">{children}</div>
  </div>
);

export const AdminOrderDetailPanel: React.FC<AdminOrderDetailPanelProps> = ({
  orderId,
  onShowToast,
  onConfirmed,
}) => {
  const { user } = useAuth();
  const mockMode = isMockMarketplace();
  const [detail, setDetail] = useState<OrderDetailResult | null>(null);
  const [mockJob, setMockJob] = useState<AdminOrderJobView | null>(null);
  const [mockFinance, setMockFinance] = useState<OrderFinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState('vietqr_manual');
  const [note, setNote] = useState('');
  const [resultNote, setResultNote] = useState<string | null>(null);
  const [resultMissing, setResultMissing] = useState<string[]>([]);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [refundError, setRefundError] = useState<string | null>(null);
  const [refunding, setRefunding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = mockMode
        ? await getMarketplace().admin.orders.detail(orderId)
        : await OrderService.getOrderDetail(orderId);
      setDetail(res);
      setAmountInput(String(res.order.payment?.total ?? ''));
      if (mockMode) setMockJob(await getMarketplace().admin.orders.latestJob(orderId));
      if (mockMode) setMockFinance(summarizeOrderLedger(res.order, await getMarketplace().finance.ledger({ orderId })));
    } catch (err: any) {
      setDetail(null);
      setLoadError(err?.message || (mockMode ? 'Không đọc được chi tiết đơn demo.' : 'Không đọc được chi tiết đơn từ DB.'));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleConfirmPayment = async () => {
    if (!detail) return;
    const amount = Number(amountInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      onShowToast?.('Số tiền xác nhận không hợp lệ — nhập số tiền thực nhận lớn hơn 0.');
      return;
    }
    setSubmitting(true);
    setResultNote(null);
    try {
      const res = mockMode
        ? await getMarketplace().admin.orders.confirmPayment(orderId).then((order) => ({ status: 'confirmed' as const, order, missingConfig: [] as string[], error: undefined }))
        : await OrderService.confirmManualPayment(orderId, { amount, method, note: note.trim() || undefined, actorId: user?.id });
      setResultMissing(res.missingConfig);
      if (res.status === 'confirmed') {
        setResultNote(mockMode ? 'Đã xác nhận thanh toán mock (DEMO) — không có giao dịch thật; đơn chuyển đã trả.' : 'Đã xác nhận thanh toán: đã ghi dòng tiền, giao dịch và cập nhật đơn sang PAID.');
        onShowToast?.(mockMode ? 'Đã xác nhận thanh toán demo (mock state) — không ghi DB.' : 'Đã xác nhận thanh toán — đơn chuyển sang ĐÃ THANH TOÁN.');
        setConfirming(false);
        onConfirmed?.(res.order);
        await load();
      } else if (res.status === 'already_confirmed') {
        setResultNote('Đơn này đã được xác nhận thanh toán trước đó — không ghi thêm giao dịch.');
        setConfirming(false);
        await load();
      } else {
        setResultNote(`Không xác nhận được: ${res.error ?? 'lỗi không xác định'}`);
        onShowToast?.('Xác nhận thanh toán thất bại — xem chi tiết trong panel.');
      }
    } catch (err: any) {
      setResultNote(`Không xác nhận được: ${err?.message || 'lỗi không xác định'}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenRefund = () => {
    setRefundReason('');
    setRefundError(null);
    setRefundOpen(true);
  };

  const handleRefund = async () => {
    if (!detail) return;
    const reason = refundReason.trim();
    if (!reason) {
      setRefundError('Cần ghi lý do hoàn tiền.');
      return;
    }

    setRefunding(true);
    setRefundError(null);
    try {
      // RPC chỉ có nghĩa hoàn toàn bộ: bỏ trống số tiền ⇒ server lấy tổng đơn trong DB.
      const res = mockMode
        ? await getMarketplace().admin.orders.refund(orderId, reason).then((order) => ({ success: true, amount: order.payment.total, revokedFiles: 0, error: undefined }))
        : await OrderService.refundOrder(orderId, undefined, reason);
      if (!res.success) {
        setRefundError(res.error || 'Hoàn tiền thất bại — DB không trả kết quả.');
        onShowToast?.('Hoàn tiền thất bại — xem chi tiết trong hộp thoại.');
        return;
      }
      setRefundOpen(false);
      setResultNote(
        mockMode
          ? 'Đã hoàn tiền mock (DEMO) — thu hồi quyền tải demo; không có tiền thật.'
          : `Đã hoàn toàn bộ ${formatCurrency(res.amount ?? detail.order.payment?.total ?? 0)} — thu hồi quyền tải ${res.revokedFiles ?? 0} tệp số.`
      );
      onShowToast?.(
        mockMode
          ? `Đã hoàn tiền demo cho đơn ${detail.order.orderNumber} (mock state, không ghi DB).`
          : `Đã hoàn tiền đơn ${detail.order.orderNumber} — đã thu hồi ${res.revokedFiles ?? 0} tệp số.`
      );
      await load();
    } catch (err: any) {
      setRefundError(err?.message || 'Hoàn tiền thất bại — lỗi không xác định.');
      onShowToast?.('Hoàn tiền thất bại — xem chi tiết trong hộp thoại.');
    } finally {
      setRefunding(false);
    }
  };

  if (loading && !detail) {
    return (
      <div className="space-y-3" role="status" aria-label="Đang tải chi tiết đơn">
        <Skeleton variant="text" width="16rem" />
        <Skeleton variant="rect" height="7rem" rounded="lg" className="w-full" />
        <Skeleton variant="rect" height="9rem" rounded="lg" className="w-full" />
      </div>
    );
  }

  if (loadError || !detail) {
    return (
      <div className="rounded-lg border border-danger/20 bg-danger-tint p-4 text-xs text-danger space-y-2" role="alert">
        <p className="flex items-center gap-1.5 font-semibold">
          <Icon name="error" size={16} aria-hidden="true" />
          Không đọc được chi tiết đơn
        </p>
        <p className="leading-relaxed">{loadError ?? 'Không tìm thấy đơn hàng.'}</p>
        <Button variant="secondary" size="sm" onClick={() => void load()}>
          Thử lại
        </Button>
      </div>
    );
  }

  const { order } = detail;
  /** Mock: cổng hoàn tiền đọc mock ledger (toàn bộ, một kênh, có bút toán thu). Live: null. */
  const refundGate = mockMode && mockFinance ? fullRefundGate(order, mockFinance) : null;
  const paymentStatus = order.payment?.status ?? null;
  const refunded = paymentStatus === 'refunded';
  // RPC refund chỉ đổi `orders.payment_status` + jsonb `payment.status`; cờ `isPaid` cũ có thể
  // còn true. UI phải ưu tiên `refunded` để không hiển thị "đã thanh toán"/cho hoàn lần 2.
  const isPaid = !refunded && (order.payment?.isPaid === true || paymentStatus === 'paid');
  const money = order.money;
  const hasSnapshot =
    money != null &&
    (money.subtotalAmount !== null ||
      money.platformFeeAmount !== null ||
      money.workshopPayoutAmount !== null ||
      money.designerPayoutAmount !== null);
  const missing: string[] = [];
  if (refunded) missing.push('Đơn đã hoàn tiền — dừng sản xuất, không thu thêm.');
  else if (!isPaid) missing.push('Đơn CHƯA được xác nhận thanh toán.');

  /**
   * ĐIỀU KIỆN SẢN XUẤT — đọc từ đơn đã lưu, dùng đúng luật dùng chung:
   * thanh toán (`productionRules`), tệp in (`printFileReadiness`, fail-closed), phân xưởng (cột đơn).
   */
  const stage = order.statusStageIndex;
  const gateApplies = printFileGateAppliesTo(stage);
  /** `statusStageIndex >= 3` ⇒ đã qua bước vào sản xuất (xem `PRINTING_STAGE_INDEX`). */
  const inProduction = !gateApplies;
  const fileGate = evaluatePrintFileGate(order.items, order.printVerification);
  const gateReason = formatPrintFileGateReason(fileGate);

  const paid = !refunded && isPaidPayment(order);
  const cod = !refunded && isCodPayment(order);
  // Chỉ 5 nhãn, không đoán: đã trả / đã hoàn / COD / chưa trả / chưa rõ.
  const paymentBlocked =
    paymentStatus === 'awaiting_payment' ||
    paymentStatus === 'unpaid' ||
    paymentStatus === 'cancelled';
  const paymentLabel = refunded
    ? 'Đã hoàn tiền'
    : paid
    ? 'Đã trả'
    : cod
    ? 'COD'
    : paymentBlocked
    ? 'Chưa trả'
    : 'Chưa rõ';
  const paymentTone: BadgeVariant = refunded
    ? 'danger'
    : paid
    ? 'success'
    : cod
    ? 'info'
    : paymentBlocked
    ? 'warning'
    : 'neutral';
  const canProduce = !refunded && canStartProduction(order);
  const terminal = isTerminalOrderStatus(order.status);
  const hasWorkshop = Boolean(order.assignedWorkshopId);

  const nextStep: { label: string; tone: BadgeVariant; hint?: string } = (() => {
    if (refunded) {
      return {
        label: 'Đơn đã hoàn tiền — dừng sản xuất',
        tone: 'danger',
        hint: 'Quyền tải tệp số đã bị thu hồi. Không mở sản xuất/giao thêm cho đơn này.',
      };
    }
    if (terminal) {
      return {
        label: 'Đơn đã kết thúc',
        tone: 'neutral',
        hint: `Trạng thái “${order.status}” — không còn bước sản xuất nào cần mở.`,
      };
    }
    if (!canProduce) {
      return {
        label: 'Chờ xác nhận thanh toán/cọc',
        tone: 'warning',
        hint: 'Chưa ghi nhận đủ tiền (VietQR/chuyển khoản) nên chưa mở bước sản xuất.',
      };
    }
    if (order.items.length === 0) {
      return {
        label: 'Đơn chưa có dòng hàng',
        tone: 'warning',
        hint: 'Không có dòng nào để chấm tệp in hay phân xưởng — kiểm lại dữ liệu đơn.',
      };
    }
    if (!fileGate.applicable) {
      return {
        label: 'Không có việc in (đơn tệp số)',
        tone: 'info',
        hint: 'Mọi dòng là tệp số nên không vào hàng đợi in.',
      };
    }
    if (gateApplies && !fileGate.ready) {
      return {
        label: 'Nhận việc để kiểm hồ sơ; chưa bắt đầu in',
        tone: 'warning',
        hint: gateReason ?? undefined,
      };
    }
    if (!inProduction && !hasWorkshop) {
      return {
        label: 'Cần phân xưởng',
        tone: 'warning',
        hint: 'Đã đủ tiền và tệp in nhưng đơn chưa gán xưởng (assigned_workshop_id trống).',
      };
    }
    if (inProduction) {
      return {
        label: 'Đơn đã vào sản xuất — theo dõi ở phiếu việc',
        tone: 'info',
        hint: `Đã qua nấc vào sản xuất (nấc ${(stage ?? 0) + 1}/8).`,
      };
    }
    return { label: 'Có thể bắt đầu sản xuất theo quy trình', tone: 'success' };
  })();

  const fileBadgeLabel = !fileGate.applicable
    ? order.items.length === 0
      ? 'Chưa có dòng hàng'
      : 'Không áp dụng'
    : fileGate.ready
    ? 'Đủ tệp in'
    : gateApplies
    ? 'Chưa xác minh'
    : 'Đã qua bước vào sản xuất';
  const fileBadgeTone: BadgeVariant = !fileGate.applicable
    ? 'neutral'
    : fileGate.ready
    ? 'success'
    : gateApplies
    ? 'warning'
    : 'neutral';
  /** Câu "việc tiếp theo" xuống dòng được ở 390 — không dùng Badge (`whitespace-nowrap`). */
  const nextStepToneClass: Record<BadgeVariant, string> = {
    success: 'text-positive',
    warning: 'text-warning',
    info: 'text-info',
    neutral: 'text-fg-muted',
    danger: 'text-danger',
    technical: 'text-primary',
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Trạng thái + nút xác nhận */}
      <div className="rounded-lg border border-line bg-surface-muted p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={refunded ? 'danger' : isPaid ? 'success' : 'warning'} dot>
              {refunded ? 'ĐÃ HOÀN TIỀN' : isPaid ? 'ĐÃ THANH TOÁN' : 'CHỜ THANH TOÁN'}
            </Badge>
            <Badge variant="neutral">{order.status}</Badge>
            {mockMode && <Badge variant="technical" size="sm">DEMO — mock state</Badge>}
            <span className="text-xs text-fg-muted">
              Tổng đơn: <Money value={order.payment?.total} size="base" className="font-semibold text-fg" />
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void load()} loading={loading} loadingLabel="Đang tải…">
              Làm mới
            </Button>
            {paymentStatus === 'paid' && (
              <Button variant="danger" size="sm" disabled={refundGate !== null && !refundGate.allowed} title={refundGate?.reason ?? undefined} onClick={handleOpenRefund} leadingIcon={<Icon name="payments" size={14} />}>
                Hoàn tiền
              </Button>
            )}
            {!isPaid && !refunded && !confirming && (
              <Button variant="primary" size="sm" onClick={() => setConfirming(true)} leadingIcon={<Icon name="payments" size={14} />}>
                Xác nhận đã nhận tiền
              </Button>
            )}
          </div>
        </div>

        {isPaid && (
          <p className="text-xs text-fg-muted">
            Đã xác nhận lúc <strong className="font-mono text-fg">{dateOrDash(order.payment?.paidDate)}</strong>
            {detail.paymentTransactions.length > 0 && (
              <>
                {' '}
                • Giao dịch: <strong className="font-mono text-fg">{detail.paymentTransactions[0].transactionId}</strong>
              </>
            )}
          </p>
        )}

        {refundGate && !refundGate.allowed && <p className="text-xs text-fg-muted" role="note">Hoàn tiền bị khoá: {refundGate.reason}</p>}

        {confirming && !isPaid && (
          <div className="space-y-3 rounded-md border border-line bg-surface p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Số tiền thực nhận (đ)" required>
                {(control) => (
                  <Input
                    {...control}
                    numeric
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="Số tiền đã nhận"
                  />
                )}
              </Field>
              <Field label="Phương thức">
                {(control) => (
                  <Select {...control} value={method} onChange={(e) => setMethod(e.target.value)}>
                    <option value="vietqr_manual">VietQR / chuyển khoản (thủ công)</option>
                    <option value="bank_transfer">Chuyển khoản ngân hàng</option>
                  </Select>
                )}
              </Field>
              <Field label="Ghi chú đối soát" optionalLabel={null}>
                {(control) => (
                  <Input
                    {...control}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Mã giao dịch ngân hàng / người xác nhận…"
                  />
                )}
              </Field>
            </div>
            {method === 'cod' && (
              <p className="text-xs text-warning">COD chưa bật — chờ chốt chính sách.</p>
            )}
            <p className="text-xs leading-relaxed text-fg-muted">
              Thao tác này ghi <strong>order_items</strong>, <strong>payment_transactions</strong> (status=paid),
              <strong> order_files</strong> cho file số có thật, rồi cập nhật snapshot tiền trên <strong>orders</strong>.
              Không atomic ở client — nếu bước sau lỗi, hệ thống tự hoàn tác các bước trước (chi tiết server-side ở FL-7).
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="md" loading={submitting} loadingLabel="Đang ghi nhận…" onClick={() => void handleConfirmPayment()}>
                Xác nhận đã nhận tiền
              </Button>
              <Button variant="secondary" size="md" onClick={() => setConfirming(false)} disabled={submitting}>
                Huỷ
              </Button>
            </div>
          </div>
        )}

        {resultNote && (
          <p
            className={`rounded-md px-3 py-2 text-xs ${
              resultNote.startsWith('Đã') || resultNote.startsWith('Đơn này')
                ? 'border border-positive/20 bg-positive-tint text-positive'
                : 'border border-danger/20 bg-danger-tint text-danger'
            }`}
            role="status"
          >
            {resultNote}
          </p>
        )}
        {resultMissing.length > 0 && (
          <div className="rounded-md border border-warning/20 bg-warning-tint px-3 py-2 text-xs text-fg-muted">
            <p className="font-semibold text-warning">Một số khoản chưa tính được (thiếu cấu hình — không bịa số):</p>
            <ul className="mt-1 list-disc pl-4 space-y-0.5">
              {resultMissing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Điều kiện sản xuất — 3 điều kiện + 1 câu "việc tiếp theo". CHỈ ĐỌC, không ghi DB. */}
      <div className="rounded-lg border border-line bg-surface p-4 space-y-3" aria-label="Điều kiện sản xuất">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold uppercase tracking-wider text-fg-muted">Điều kiện sản xuất</span>
          <span className="text-xs text-fg-subtle">Chỉ đọc từ đơn đã lưu</span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <ConditionCard
            icon="payments"
            title="Thanh toán"
            badge={<Badge variant={paymentTone} size="sm" dot>{paymentLabel}</Badge>}
          >
            <p>
              Phương thức: <span className="font-mono text-fg">{textOrMissing(order.payment?.method)}</span>
            </p>
            <p>
              DB ghi nhận: <span className="font-mono text-fg">{textOrMissing(paymentStatus)}</span>
            </p>
            {refunded && <p className="text-danger">Đã hoàn tiền — quyền tải tệp số đã bị thu hồi.</p>}
            {paid && (
              <p>
                Xác nhận lúc: <span className="font-mono text-fg">{dateOrDash(order.payment?.paidDate)}</span>
              </p>
            )}
          </ConditionCard>

          <ConditionCard
            icon="upload_file"
            title="Tệp in"
            badge={<Badge variant={fileBadgeTone} size="sm" dot>{fileBadgeLabel}</Badge>}
          >
            {!fileGate.applicable ? (
              <p>
                {order.items.length === 0
                  ? 'Đơn chưa lưu dòng hàng nào nên không có tệp in để kiểm.'
                  : 'Đơn chỉ có tệp số — không có việc in.'}
              </p>
            ) : (
              <>
                {fileGate.ready ? (
                  <p>{fileGate.items.length} dòng cần in · tất cả đã được máy chủ xác minh</p>
                ) : gateApplies ? (
                  <p>
                    {fileGate.items.length} dòng cần in · {fileGate.blocked.length}/{fileGate.items.length} dòng chưa sẵn sàng
                  </p>
                ) : (
                  <p>{fileGate.items.length} dòng cần in · chưa có kết quả xác minh máy chủ</p>
                )}
                {!fileGate.ready &&
                  (gateApplies ? (
                    <p className="text-warning">{gateReason}</p>
                  ) : (
                    <p>
                      Đã qua bước vào sản xuất (nấc {(stage ?? 0) + 1}/8) nên cổng tệp in không chặn lại.
                    </p>
                  ))}
              </>
            )}
            <CustomPrintDownloads items={order.items} />
          </ConditionCard>

          <ConditionCard
            icon="factory"
            title="Phân xưởng"
            badge={
              <Badge variant={hasWorkshop ? 'success' : 'warning'} size="sm" dot>
                {hasWorkshop ? 'Đã gán' : 'Chưa điều phối'}
              </Badge>
            }
          >
            {hasWorkshop ? (
              <p className="break-all font-mono text-fg">{order.assignedWorkshopId}</p>
            ) : (
              <>
                <p>
                  <span className="font-mono">assigned_workshop_id</span> trên đơn: Chưa có.
                </p>
                <p>
                  {inProduction
                    ? 'Đơn đã ở nấc sản xuất nhưng đơn không lưu xưởng — kiểm lại dữ liệu điều phối.'
                    : 'Chưa điều phối xưởng cho đơn này.'}
                </p>
              </>
            )}
          </ConditionCard>
        </div>

        <div className="rounded-md border border-line-subtle bg-surface-muted px-3 py-2">
          <p className="flex flex-wrap items-center gap-1.5 text-xs">
            <Icon name="fact_check" size={14} className="shrink-0 text-fg-muted" aria-hidden="true" />
            <span className="text-fg-muted">Việc tiếp theo:</span>
            <strong className={`font-semibold ${nextStepToneClass[nextStep.tone]}`}>{nextStep.label}</strong>
          </p>
          {nextStep.hint && <p className="mt-1 text-xs leading-relaxed text-fg-subtle">{nextStep.hint}</p>}
        </div>

        {fileGate.applicable && !fileGate.ready && gateApplies && (
          <p className="text-xs leading-relaxed text-fg-subtle">
            Cổng tệp in là <strong>fail-closed</strong>: panel này không giữ kết quả xác minh phía máy chủ, nên dòng
            cần in chỉ được coi là “đủ” khi máy chủ đã xác minh quyền tải — không suy từ tên/đường dẫn tệp.
          </p>
        )}
      </div>

      {mockMode && mockJob && (
        <div className="rounded-lg border border-line bg-surface p-4 space-y-1" aria-label="QC demo chỉ đọc">
          <div className="font-semibold uppercase tracking-wider text-fg-muted">QC &amp; vận chuyển demo (chỉ đọc)</div>
          <p className="text-xs text-fg-muted">
            Job <span className="font-mono text-fg">{mockJob.job.id}</span> · xưởng <span className="font-mono text-fg">{mockJob.job.workshopId}</span> · nấc {mockJob.job.stageIndex + 1}
          </p>
          <p className="text-xs text-fg-muted">
            QC gần nhất: {mockJob.latestQc ? `${mockJob.latestQc.result === 'pass' ? 'ĐẠT' : 'KHÔNG ĐẠT'} — ${mockJob.latestQc.notes}` : 'chưa có bản ghi'}
          </p>
          <p className="text-xs text-fg-subtle">Admin chỉ đọc — ghi QC thuộc xưởng (M3-03).</p>
        </div>
      )}

      {mockFinance && (
        <div className="rounded-lg border border-line bg-surface p-4 space-y-1 text-xs text-fg-muted" aria-label="Đối soát mock ledger">
          <p className="font-semibold uppercase tracking-wider text-fg-muted">Đối soát mock ledger — thu {formatCurrency(mockFinance.postedCharge)} · hoàn {formatCurrency(mockFinance.postedRefund)} · còn {formatCurrency(mockFinance.netCollected)} · payout {formatCurrency(mockFinance.payoutPaid)}</p>
          {mockFinance.lines.map((line) => (
            <p key={line.itemId} className="font-mono">{line.productId ?? line.itemId} · {line.type === 'digital' ? 'tệp số' : 'in 3D'} · thu {formatCurrency(line.charge)} · hoàn {formatCurrency(line.refund)}</p>
          ))}
          <p className="text-fg-subtle">Bút toán cấp đơn chia theo thành tiền từng dòng; hoàn một phần và đơn trộn kênh bị khoá (DEMO).</p>
        </div>
      )}

      {/* Snapshot tiền §3b */}
      <div className="rounded-lg border border-line bg-surface p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold uppercase tracking-wider text-fg-muted">Snapshot tiền (orders §3b)</span>
          {!hasSnapshot && <span className="text-xs text-fg-muted">Chưa chốt — xác nhận thanh toán để tính</span>}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <div className="text-xs text-fg-muted">Tiền hàng (trước thuế)</div>
            <div className="font-mono font-semibold tabular-nums">{moneyOrDash(money?.subtotalAmount)}</div>
          </div>
          <div>
            <div className="text-xs text-fg-muted">VAT ({percentOrDash(money?.vatPercentSnapshot)})</div>
            <div className="font-mono font-semibold tabular-nums">{moneyOrDash(money?.vatAmount)}</div>
          </div>
          <div>
            <div className="text-xs text-fg-muted">Phí nền tảng ({percentOrDash(money?.platformFeePercentSnapshot)})</div>
            <div className="font-mono font-semibold tabular-nums">{moneyOrDash(money?.platformFeeAmount)}</div>
          </div>
          <div>
            <div className="text-xs text-fg-muted">Phí cố định</div>
            <div className="font-mono font-semibold tabular-nums">{moneyOrDash(money?.platformFixedFeeSnapshot)}</div>
          </div>
          <div>
            <div className="text-xs text-fg-muted">Payout xưởng</div>
            <div className="font-mono font-semibold tabular-nums">{moneyOrDash(money?.workshopPayoutAmount)}</div>
            <div className="text-xs text-fg-muted">Trạng thái: {money?.workshopPayoutStatus ?? EMPTY_VALUE}</div>
          </div>
          <div>
            <div className="text-xs text-fg-muted">Payout designer</div>
            <div className="font-mono font-semibold tabular-nums">{moneyOrDash(money?.designerPayoutAmount)}</div>
            <div className="text-xs text-fg-muted">Trạng thái: {money?.designerPayoutStatus ?? EMPTY_VALUE}</div>
          </div>
        </div>
        {money?.platformFeePercentSnapshot === null && money?.platformFeeAmount !== null && (
          <p className="text-xs text-fg-muted">
            Đơn trộn nhiều tỉ lệ phí ⇒ % cấp đơn để trống (số tiền là tổng đúng theo từng dòng bên dưới).
          </p>
        )}
      </div>

      {/* Dòng tiền order_items */}
      <div className="rounded-lg border border-line bg-surface p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold uppercase tracking-wider text-fg-muted">Dòng tiền (order_items)</span>
          <span className="text-xs text-fg-muted">{detail.items.length} dòng · nguồn: {detail.sources.items}</span>
        </div>
        {detail.items.length === 0 ? (
          <p className="text-xs text-fg-muted">
            Chưa có dòng tiền nào được ghi. {detail.warnings[0] ?? 'Bấm “Xác nhận đã nhận tiền” để chốt sau khi đối soát.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="text-fg-muted">
                <tr>
                  <th className="py-1 pr-2 font-semibold">Sản phẩm</th>
                  <th className="py-1 pr-2 font-semibold">Loại</th>
                  <th className="py-1 pr-2 text-right font-semibold">SL</th>
                  <th className="py-1 pr-2 text-right font-semibold">Đơn giá</th>
                  <th className="py-1 pr-2 text-right font-semibold">Thành tiền</th>
                  <th className="py-1 pr-2 text-right font-semibold">Phí nền tảng</th>
                  <th className="py-1 pr-2 text-right font-semibold">Payout xưởng</th>
                  <th className="py-1 text-right font-semibold">Royalty</th>
                </tr>
              </thead>
              <tbody>
                {detail.items.map((it) => (
                  <tr key={it.id} className="border-t border-line-subtle">
                    <td className="py-1.5 pr-2 font-mono text-fg">{it.productId}</td>
                    <td className="py-1.5 pr-2 text-fg-muted">
                      {it.fulfillment === 'digital' ? 'File số' : 'In 3D'} · {it.sellerType}
                    </td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums">{it.quantity}</td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums">{formatCurrency(it.unitPrice)}</td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-fg">{formatCurrency(it.lineTotal)}</td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums">{moneyOrDash(it.platformFeeAmount)}</td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums">{moneyOrDash(it.workshopPayoutAmount)}</td>
                    <td className="py-1.5 text-right font-mono tabular-nums">{moneyOrDash(it.designerPayoutAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Giao dịch + file + timeline */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-line bg-surface p-4 space-y-2">
          <div className="font-semibold uppercase tracking-wider text-fg-muted">Giao dịch thanh toán</div>
          {detail.paymentTransactions.length === 0 ? (
            <p className="text-xs text-fg-muted">Chưa có giao dịch nào (nguồn: {detail.sources.payments}).</p>
          ) : (
            detail.paymentTransactions.map((tx) => (
              <div key={tx.id} className="rounded-md border border-line-subtle bg-surface-muted p-2 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-fg">{tx.transactionId}</span>
                  <Badge variant={tx.status === 'paid' ? 'success' : 'neutral'} size="sm">
                    {tx.status || EMPTY_VALUE}
                  </Badge>
                </div>
                <div className="text-xs text-fg-muted">
                  {formatCurrency(tx.amount)} · {tx.paymentGateway || EMPTY_VALUE} · {dateOrDash(tx.createdAt)}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="rounded-lg border border-line bg-surface p-4 space-y-2">
          <div className="font-semibold uppercase tracking-wider text-fg-muted">File số đã giao</div>
          {detail.files.length === 0 ? (
            <p className="text-xs text-fg-muted">Chưa có file nào (nguồn: {detail.sources.files}).</p>
          ) : (
            detail.files.map((f) => (
              <div key={f.id} className="rounded-md border border-line-subtle bg-surface-muted p-2 text-xs">
                <div className="font-mono text-fg">{f.productId ?? EMPTY_VALUE}</div>
                <div className="text-fg-muted">Giấy phép: {f.license || EMPTY_VALUE}</div>
                {/* KHÔNG in storage_path: chỉ hiển thị sự tồn tại + license. */}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Timeline tối thiểu từ dữ liệu đã có */}
      <div className="rounded-lg border border-line bg-surface p-4 space-y-1">
        <div className="font-semibold uppercase tracking-wider text-fg-muted">Timeline</div>
        <p className="text-xs text-fg-muted">
          Tạo đơn: <strong className="font-mono text-fg">{dateOrDash(order.date)}</strong>
        </p>
        <p className="text-xs text-fg-muted">
          Thanh toán: <strong className="font-mono text-fg">{order.payment?.paidDate ? dateOrDash(order.payment.paidDate) : EMPTY_VALUE}</strong>
        </p>
        <p className="text-xs text-fg-muted">
          Trạng thái hiện tại: <strong className="text-fg">{order.status}</strong> · nấc{' '}
          <strong className="font-mono text-fg">{order.statusStageIndex ?? EMPTY_VALUE}</strong>
        </p>
      </div>

      {detail.warnings.length > 0 && (
        <div className="rounded-md border border-warning/20 bg-warning-tint p-3 text-xs text-fg-muted space-y-1">
          <p className="font-semibold text-warning">Ghi chú dữ liệu (RLS/nguồn):</p>
          {detail.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </div>
      )}

      <RefundOrderDialog
        open={refundOpen}
        orderNumber={order.orderNumber}
        total={order.payment?.total}
        reason={refundReason}
        error={refundError}
        submitting={refunding}
        onReasonChange={(value) => {
          setRefundReason(value);
          setRefundError(null);
        }}
        onClose={() => setRefundOpen(false)}
        onSubmit={() => void handleRefund()}
      />
    </div>
  );
};
