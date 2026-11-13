// W-14 — danh sách CARD cho hàng đợi việc ở <lg (390/768/1024-): không kéo ngang, mọi nút bấm được.
// Desktop (>=lg) vẫn dùng DataTable trong QueueTab. Không state nghiệp vụ riêng: mọi guard/handler
// nhận từ QueueTab (controller), mọi phép tính nấc/khóa đọc từ `queueRowModel` (một nguồn).
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, EmptyState, Field, Icon, Input, Skeleton } from '@frontend/ui';
import { EMPTY_VALUE, formatDate, formatNumber } from '@frontend/lib/format';
import { canStartPrinting } from '@frontend/lib/productionRules';
import { MES_PIPELINE_STAGES } from '../../OrderProgress';
import { PaymentBadge, PrintJobDetail, isPaymentBlocked } from '../PrintJobDetail';
import {
  acceptBlockedReason,
  confirmDoneTitle,
  matchesQueueFilter,
  queueFileGate,
  queueRowActions,
  queueStageButton,
  queueStageLockNote,
  DELIVER_BLOCKED_TITLE,
  DELIVER_READY_TITLE,
  type QueueOrderLike,
} from './queueRowModel';

const PAGE_SIZE = 10;

export interface QueueMobileCardsProps {
  orders: QueueOrderLike[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  emptyState: ReactNode;
  /** Nhãn trạng thái đơn (QueueTab truyền xuống để file này không import backend/services). */
  statusLabel: (status: string) => string;
  busyOrderId: string;
  layerDraft: Record<string, string>;
  setLayerDraft: (updater: (prev: Record<string, string>) => Record<string, string>) => void;
  selectedOrderId: string | null;
  onToggleDetail: (orderId: string) => void;
  onCloseDetail: () => void;
  onAcceptJob: (row: QueueOrderLike) => void;
  onConfirmDone: (row: QueueOrderLike) => void;
  onMarkDelivered: (row: QueueOrderLike) => void;
  onSaveLayerProgress: (row: QueueOrderLike) => void;
  onApplyStage: (row: QueueOrderLike, stageIndex: number, busyLabel: string) => Promise<void>;
  setBusyLabel: (label: string | null) => void;
}

const TAP = 'min-h-11 w-full';

export const QueueMobileCards: React.FC<QueueMobileCardsProps> = ({
  orders,
  loading,
  error,
  onRetry,
  emptyState,
  statusLabel,
  busyOrderId,
  layerDraft,
  setLayerDraft,
  selectedOrderId,
  onToggleDetail,
  onCloseDetail,
  onAcceptJob,
  onConfirmDone,
  onMarkDelivered,
  onSaveLayerProgress,
  onApplyStage,
  setBusyLabel,
}) => {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const filtered = useMemo(
    () => orders.filter((row) => matchesQueueFilter(row, query)),
    [orders, query],
  );
  const visible = filtered.slice(0, limit);

  if (loading) {
    return (
      <div className="space-y-3" role="status" aria-busy="true">
        <span className="sr-only">Đang tải hàng đợi việc</span>
        {[0, 1].map((key) => (
          <div key={key} className="space-y-3 rounded-lg border border-line-subtle bg-surface p-3">
            <Skeleton variant="text" width="45%" />
            <Skeleton variant="text" lines={2} />
            <Skeleton variant="rect" height="2.75rem" />
            <Skeleton variant="rect" height="2.75rem" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="rounded-lg border border-line-subtle bg-surface p-4">
        <div className="flex items-start gap-2">
          <Icon name="warning" className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-fg">Không tải được hàng đợi việc</p>
            <p className="mt-1 break-words text-xs text-fg-muted">{error}</p>
          </div>
        </div>
        <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          Thử lại
        </Button>
      </div>
    );
  }

  if (orders.length === 0) {
    return <>{emptyState}</>;
  }

  return (
    <div className="space-y-3">
      <Field label="Tìm theo mã đơn hoặc mặt hàng" hideLabel>
        {(control) => (
          <Input
            {...control}
            type="search"
            placeholder="Tìm theo mã đơn hoặc mặt hàng…"
            value={query}
            onChange={(ev) => {
              setQuery(ev.target.value);
              setLimit(PAGE_SIZE);
            }}
          />
        )}
      </Field>

      {filtered.length === 0 ? (
        <EmptyState
          live
          size="sm"
          bordered
          icon={<Icon name="search_off" className="size-5" />}
          title="Không có đơn khớp từ khoá"
          description={`Không đơn nào khớp “${query.trim()}”. Xoá từ khoá để xem lại toàn bộ hàng đợi.`}
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setQuery('');
                setLimit(PAGE_SIZE);
              }}
            >
              Xoá từ khoá
            </Button>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3" aria-label="Hàng đợi việc">
          {visible.map((row) => (
            <li key={row.id} className="space-y-2">
              <QueueMobileCard
                row={row}
                statusLabel={statusLabel}
                busyOrderId={busyOrderId}
                layerDraft={layerDraft}
                setLayerDraft={setLayerDraft}
                isOpen={selectedOrderId === row.id}
                onToggleDetail={() => onToggleDetail(row.id)}
                onAcceptJob={onAcceptJob}
                onConfirmDone={onConfirmDone}
                onMarkDelivered={onMarkDelivered}
                onSaveLayerProgress={onSaveLayerProgress}
                onApplyStage={onApplyStage}
                setBusyLabel={setBusyLabel}
              />
              {selectedOrderId === row.id ? (
                <PrintJobDetail order={row} onClose={onCloseDetail} />
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {filtered.length > 0 ? (
        <p className="text-center text-xs text-fg-subtle">
          Hiển thị {formatNumber(visible.length)}/{formatNumber(filtered.length)} đơn
        </p>
      ) : null}
      {filtered.length > visible.length ? (
        <Button variant="secondary" size="md" fullWidth onClick={() => setLimit((n) => n + PAGE_SIZE)}>
          Xem thêm {formatNumber(Math.min(PAGE_SIZE, filtered.length - visible.length))} đơn
        </Button>
      ) : null}
    </div>
  );
};

interface QueueMobileCardProps {
  row: QueueOrderLike;
  statusLabel: (status: string) => string;
  busyOrderId: string;
  layerDraft: Record<string, string>;
  setLayerDraft: (updater: (prev: Record<string, string>) => Record<string, string>) => void;
  isOpen: boolean;
  onToggleDetail: () => void;
  onAcceptJob: (row: QueueOrderLike) => void;
  onConfirmDone: (row: QueueOrderLike) => void;
  onMarkDelivered: (row: QueueOrderLike) => void;
  onSaveLayerProgress: (row: QueueOrderLike) => void;
  onApplyStage: (row: QueueOrderLike, stageIndex: number, busyLabel: string) => Promise<void>;
  setBusyLabel: (label: string | null) => void;
}

const QueueMobileCard: React.FC<QueueMobileCardProps> = ({
  row,
  statusLabel,
  busyOrderId,
  layerDraft,
  setLayerDraft,
  isOpen,
  onToggleDetail,
  onAcceptJob,
  onConfirmDone,
  onMarkDelivered,
  onSaveLayerProgress,
  onApplyStage,
  setBusyLabel,
}) => {
  const stageIndex = row.statusStageIndex;
  const stage = stageIndex != null ? MES_PIPELINE_STAGES[stageIndex] : null;
  const actions = queueRowActions(row, busyOrderId);
  const gate = queueFileGate(row);
  const fileReady = canStartPrinting(row.items);
  /** Một nguồn cho 8 nút + dòng lý do khoá — cùng hàm `queueStageButton`. */
  const stageButtons = MES_PIPELINE_STAGES.map((mesStage, idx) => ({
    mesStage,
    idx,
    button: queueStageButton(row, idx, fileReady, gate.reason),
  }));
  const lockNote = queueStageLockNote(row, fileReady, gate.reason);
  /** Giá trị đã lưu của đơn (không phải bản nháp trong ô nhập) — không bịa 0 khi chưa báo. */
  const currentLayer =
    row.layerProgress != null ? `${formatNumber(row.layerProgress)}%` : EMPTY_VALUE;

  return (
    <article
      aria-label={`Đơn ${row.orderNumber || EMPTY_VALUE}`}
      className="space-y-3 rounded-lg border border-line-subtle bg-surface p-3 shadow-e0"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-mono text-sm font-semibold text-fg">{row.orderNumber || EMPTY_VALUE}</p>
          <p className="mt-0.5 text-xs text-fg-subtle">
            Đặt: {row.date ? formatDate(row.date) : EMPTY_VALUE} · Hạn:{' '}
            {row.estimatedDelivery ? formatDate(row.estimatedDelivery) : EMPTY_VALUE}
          </p>
        </div>
        <div className="flex min-w-0 shrink-0 flex-col items-end gap-1">
          <PaymentBadge status={row.paymentStatus} />
        </div>
      </div>

      {row.items.length === 0 ? (
        <p className="text-xs text-fg-subtle">{EMPTY_VALUE}</p>
      ) : (
        <ul className="space-y-0.5">
          {row.items.slice(0, 3).map((it) => (
            <li key={it.id || it.name} className="min-w-0 break-words text-xs text-fg">
              {it.name || EMPTY_VALUE}
              <span className="text-fg-subtle">
                {' '}×{formatNumber(it.quantity)}
                {it.material ? ` · ${it.material}` : ''}
              </span>
            </li>
          ))}
          {row.items.length > 3 ? (
            <li className="text-xs text-fg-subtle">+{row.items.length - 3} mặt hàng khác</li>
          ) : null}
        </ul>
      )}

      <div className="space-y-1">
        <p className="text-xs font-medium text-fg">
          {stage
            ? `Nấc ${(stageIndex ?? 0) + 1}/8 · ${stage.label}`
            : `Nấc: ${EMPTY_VALUE} (xưởng chưa báo)`}
        </p>
        <p className="text-xs text-fg-subtle">{statusLabel(row.status)}</p>
      </div>

      {isPaymentBlocked(row.paymentStatus) ? (
        <p className="text-xs text-warning">Chưa đối soát — chưa nhận việc</p>
      ) : null}

      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="ghost"
            size="sm"
            className={TAP}
            aria-expanded={isOpen}
            leadingIcon={<Icon name={isOpen ? 'expand_less' : 'visibility'} size={16} aria-hidden="true" />}
            onClick={onToggleDetail}
          >
            {isOpen ? 'Ẩn chi tiết' : 'Chi tiết'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className={TAP}
            disabled={actions.disabled || !actions.canAccept}
            title={actions.canAccept ? 'Nhận việc và chuyển sang nấc kế tiếp' : acceptBlockedReason(row)}
            leadingIcon={<Icon name="check" size={16} aria-hidden="true" />}
            onClick={() => onAcceptJob(row)}
          >
            Nhận việc
          </Button>
        </div>
        {!actions.terminal && !actions.canAccept ? (
          <p className="text-xs text-fg-subtle">Nhận việc: {acceptBlockedReason(row)}</p>
        ) : null}

        <Button
          variant="primary"
          size="sm"
          fullWidth
          disabled={actions.disabled || !actions.canConfirmDone}
          title={confirmDoneTitle(row, actions.canConfirmDone)}
          leadingIcon={<Icon name="check_circle" size={16} aria-hidden="true" />}
          onClick={() => onConfirmDone(row)}
        >
          Xác nhận hoàn thành
        </Button>
        {!actions.terminal ? (
          <Button
            variant="secondary"
            size="sm"
            fullWidth
            disabled={actions.disabled || !actions.canDeliver}
            title={actions.canDeliver ? DELIVER_READY_TITLE : DELIVER_BLOCKED_TITLE}
            leadingIcon={<Icon name="local_shipping" size={16} aria-hidden="true" />}
            onClick={() => onMarkDelivered(row)}
          >
            Đánh dấu đã giao
          </Button>
        ) : (
          <p className="text-xs text-fg-subtle">Đơn đã kết thúc — không còn thao tác tiến độ.</p>
        )}
      </div>

      {!actions.terminal ? (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-fg">Nấc gia công (8 nấc)</p>
          {/* 4 cột ở <sm rồi 8 cột từ sm: mỗi nút luôn >=44x44px, không tràn ngang ở 390. */}
          <div
            className="grid grid-cols-4 gap-1.5 sm:grid-cols-8 sm:gap-1"
            role="group"
            aria-label="Đặt nấc gia công"
            aria-describedby={lockNote ? `queue-stage-note-${row.id}` : undefined}
          >
            {stageButtons.map(({ mesStage, idx, button }) => (
              <button
                key={mesStage.id}
                type="button"
                disabled={actions.disabled || button.locked}
                aria-label={`Đặt nấc ${idx + 1}/8 — ${mesStage.label}`}
                aria-current={stageIndex === idx ? 'step' : undefined}
                title={button.title}
                onClick={() => {
                  setBusyLabel(`Đang ghi nấc ${idx + 1}/8…`);
                  void onApplyStage(row, idx, `Đang ghi nấc ${idx + 1}/8…`).finally(() => setBusyLabel(null));
                }}
                className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm border px-1 py-0.5 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
                  stageIndex === idx
                    ? 'border-primary bg-primary text-primary-fg'
                    : 'border-line-control bg-surface text-fg-muted hover:bg-surface-muted'
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>
          {/* P2: lý do khoá hiện NGAY trên cảm ứng (không cần hover title) — một dòng duy nhất. */}
          {lockNote ? (
            <p
              id={`queue-stage-note-${row.id}`}
              className="flex items-start gap-1.5 rounded-md border border-warning/30 bg-warning-tint p-2 text-xs text-fg-muted"
            >
              <Icon
                name={lockNote.kind === 'payment' ? 'payments' : 'lock'}
                size={14}
                className="mt-0.5 shrink-0 text-warning"
                aria-hidden="true"
              />
              <span className="min-w-0 break-words">{lockNote.title}</span>
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <span className="text-xs font-medium text-fg">Tiến độ lớp</span>
          <span className="text-xs text-fg-subtle">
            Hiện tại:{' '}
            <span className="font-semibold tabular-nums text-fg">{currentLayer}</span>
          </span>
        </div>
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Field label="Tiến độ lớp (%)" hideLabel>
              {(control) => (
                <Input
                  {...control}
                  size="sm"
                  numeric
                  value={layerDraft[row.id] ?? ''}
                  onChange={(ev) => setLayerDraft((prev) => ({ ...prev, [row.id]: ev.target.value }))}
                  placeholder="—"
                />
              )}
            </Field>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="min-h-11 shrink-0"
            disabled={actions.disabled || actions.terminal}
            onClick={() => onSaveLayerProgress(row)}
          >
            Lưu %
          </Button>
        </div>
      </div>
    </article>
  );
};

export default QueueMobileCards;
