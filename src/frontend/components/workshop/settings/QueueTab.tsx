// QueueTab — tách từ WorkshopSettingsView.tsx (Phase 4c, block-move verbatim; parent giữ state).
import { useMemo, useState } from 'react';
import { Badge, Button, DataTable, EmptyState, Field, Input, type DataTableColumn, Icon } from '@frontend/ui';
import { formatCurrency, formatDate, formatNumber, EMPTY_VALUE } from '@frontend/lib/format';
import { MES_PIPELINE_STAGES } from '../../OrderProgress';
import { MY_ORDER_STATUS_LABELS, type MyQueueOrder } from '@backend/services/workshopService';
import { isTerminalOrderStatus } from '@frontend/lib/productionRules';
import { PrintJobDetail, MockJobLifecyclePanel, PaymentBadge, isPaymentBlocked } from '../PrintJobDetail';
import { QUEUE_KANBAN_COLUMNS } from './helpers';
import {
  acceptBlockedReason,
  confirmDoneTitle,
  JOB_STATUS_LABELS,
  matchesQueueFilter,
  queueFileGate,
  queueRowActions,
  queueStageButton,
  QUOTE_STATUS_LABELS,
  RFQ_STATUS_LABELS,
  useMockRfqQueue,
  DELIVER_BLOCKED_TITLE,
  DELIVER_READY_TITLE,
} from './queueRowModel';
import { QueueMobileCards } from './QueueMobileCards';
import { useShipmentStep } from './ShipmentStep';
import { useIsDesktop } from './useMediaQuery';
import type { WorkshopSettingsController } from './types';
import { isMockMarketplace } from '@backend/marketplace/mode';



/**
 * Hàng đợi RFQ/báo giá/việc in của xưởng demo A (Task M3-02 + M3-03).
 *
 * State/action quote nằm trong `useMockRfqQueue()` (`queueRowModel.ts`); QC/giao hàng nằm
 * trong `MockJobLifecyclePanel` (`PrintJobDetail.tsx`) qua reducer thuần `mock/qc.ts`.
 * Cả hai đọc/ghi `sessionStorage`, KHÔNG gọi WorkshopService/Supabase/realtime và KHÔNG
 * tạo đơn/thanh toán. Chỉ báo thành công sau khi reducer trả state mới.
 */
const MockRfqQueue: React.FC = () => {
  const [revision, setRevision] = useState(0);
  const [jobNotice, setJobNotice] = useState<string | null>(null);
  return (
    <MockRfqQueueBody
      key={revision}
      jobNotice={jobNotice}
      onJobChanged={(message) => {
        setJobNotice(message);
        // Đọc lại state từ sessionStorage sau QC/giao hàng mà không cần F5.
        setRevision((value) => value + 1);
      }}
    />
  );
};

const MockRfqQueueBody: React.FC<{
  jobNotice: string | null;
  onJobChanged: (message: string) => void;
}> = ({ jobNotice, onJobChanged }) => {
  const {
    workshop,
    rows,
    notice,
    busy,
    form,
    openQuote,
    setForm,
    setField,
    submitForm,
    acceptQuote,
    toggleDecline,
    acceptJob,
    reassignJob,
  } = useMockRfqQueue();

  return (
    <section className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-fg">
          <Icon name="request_quote" className="size-5 text-primary" aria-hidden="true" />
          Hàng đợi báo giá in (DEMO)
        </h2>
        <p className="mt-0.5 text-xs text-fg-subtle">
          Xưởng demo <strong className="text-fg">{workshop.displayName}</strong> (
          <code className="font-mono">{workshop.id}</code>) · dữ liệu trong{' '}
          <code className="font-mono">sessionStorage</code>, không gọi Supabase và không tạo
          đơn/thanh toán. “Chấp nhận” mô phỏng khách chấp nhận đúng phiên bản báo giá.
        </p>
      </div>

      {notice ? (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-md border px-3 py-2 text-sm ${
            notice.tone === 'error'
              ? 'border-danger/40 bg-danger-tint text-danger'
              : 'border-positive/20 bg-positive-tint text-positive'
          }`}
        >
          {notice.text}
        </p>
      ) : null}

      {jobNotice ? (
        <p role="status" className="rounded-md border border-positive/20 bg-positive-tint px-3 py-2 text-sm text-positive">
          {jobNotice}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          live
          icon={<Icon name="request_quote" className="size-5" />}
          title="Chưa có yêu cầu báo giá cho xưởng demo"
          description={`RFQ hoặc việc in được điều phối tới ${workshop.id} sẽ hiện ở đây.`}
        />
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => {
            const quote = row.quote;
            const expired = row.quoteExpired;
            return (
              <li key={row.rfq.id} className="rounded-lg border border-line-subtle bg-surface p-4 shadow-e0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-semibold text-fg">{row.rfq.id}</p>
                    <p className="truncate text-sm font-semibold text-fg">{row.rfq.fileName}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={row.rfq.status === 'accepted' ? 'success' : 'technical'}>
                      {RFQ_STATUS_LABELS[row.rfq.status] ?? row.rfq.status}
                    </Badge>
                    {row.job ? (
                      <Badge variant={row.job.status === 'qc' ? 'warning' : 'neutral'}>
                        {JOB_STATUS_LABELS[row.job.status] ?? row.job.status}
                      </Badge>
                    ) : null}
                  </div>
                </div>
                <p className="mt-2 text-xs text-fg-muted">
                  {formatNumber(row.rfq.fileSize)} B · gửi {formatDate(row.rfq.createdAt)} · khách{' '}
                  <span className="font-mono">{row.rfq.buyerId}</span>
                  {row.job ? (
                    <>
                      {' '}
                      · việc <span className="font-mono">{row.job.id}</span>
                    </>
                  ) : null}
                </p>
                <p className="mt-1 text-xs text-fg">
                  {quote ? (
                    <>
                      <Badge
                        size="sm"
                        variant={
                          expired
                            ? 'warning'
                            : quote.status === 'accepted'
                              ? 'success'
                              : quote.status === 'declined'
                                ? 'danger'
                                : 'info'
                        }
                      >
                        {expired ? 'Đã hết hạn' : QUOTE_STATUS_LABELS[quote.status]}
                      </Badge>{' '}
                      v{quote.version} · {formatCurrency(quote.totalPrice)} · ETA {quote.etaDays}{' '}
                      ngày · hiệu lực đến {formatDate(quote.expiresAt)}
                    </>
                  ) : (
                    'Xưởng này chưa gửi báo giá.'
                  )}
                </p>
                {expired ? (
                  <p className="mt-1 text-xs text-warning">
                    Báo giá quá hạn — không chấp nhận được; gửi báo giá mới để thay thế.
                  </p>
                ) : null}

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {row.openForQuote ? (
                    <Button variant="primary" size="sm" disabled={busy} onClick={() => openQuote(row)}>
                      Báo giá (DEMO)
                    </Button>
                  ) : null}
                  {quote?.status === 'active' ? (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy || expired}
                        title={expired ? 'Báo giá đã hết hạn.' : 'Khách chấp nhận đúng phiên bản này.'}
                        onClick={() => acceptQuote(row)}
                      >
                        Chấp nhận
                      </Button>
                      <Button variant="ghost" size="sm" disabled={busy} onClick={() => toggleDecline(row)}>
                        Từ chối
                      </Button>
                    </>
                  ) : null}
                  {row.job?.status === 'queued' ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy || !row.job.acceptedQuoteId}
                      title={row.job.acceptedQuoteId ? 'Nhận việc in này về xưởng' : 'Chấp nhận báo giá trước khi nhận việc.'}
                      onClick={() => acceptJob(row)}
                    >
                      Nhận việc
                    </Button>
                  ) : null}
                  {row.job?.acceptedQuoteId && (row.job.status === 'queued' || row.job.status === 'accepted') ? (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => reassignJob(row)}>
                      Chuyển xưởng (DEMO)
                    </Button>
                  ) : null}
                </div>

                {form?.rfqId === row.rfq.id ? (
                  <form
                    className="mt-2 flex flex-wrap items-end gap-2 rounded-md border border-line-subtle bg-surface-muted/40 p-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      submitForm(row);
                    }}
                  >
                    {form.kind === 'quote' ? (
                      <>
                        <Field label="Đơn giá (đ)" required>
                          {(control) => (
                            <Input {...control} numeric className="w-32" value={form.price} onChange={(e) => setField('price', e.target.value)} />
                          )}
                        </Field>
                        <Field label="ETA (ngày)" required>
                          {(control) => (
                            <Input {...control} numeric className="w-24" value={form.etaDays} onChange={(e) => setField('etaDays', e.target.value)} />
                          )}
                        </Field>
                        <Field label="Hiệu lực đến" required>
                          {(control) => (
                            <Input {...control} type="date" value={form.expiryDate} onChange={(e) => setField('expiryDate', e.target.value)} />
                          )}
                        </Field>
                      </>
                    ) : (
                      <Field label="Lý do từ chối" required>
                        {(control) => (
                          <Input {...control} value={form.reason} onChange={(e) => setField('reason', e.target.value)} placeholder="Ví dụ: hết vật liệu PETG" />
                        )}
                      </Field>
                    )}
                    <Button type="submit" variant="primary" size="sm" disabled={busy}>
                      {form.kind === 'quote' ? 'Gửi báo giá (DEMO)' : 'Xác nhận từ chối (DEMO)'}
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setForm(null)}>
                      Huỷ
                    </Button>
                  </form>
                ) : null}

                {row.job ? (
                  <MockJobLifecyclePanel jobId={row.job.id} onChanged={onJobChanged} />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export interface QueueTabProps {
  ctl: WorkshopSettingsController;
}

export const QueueTab: React.FC<QueueTabProps> = ({ ctl: rawCtl }) => {
  /** Bước sang nấc giao hàng phải nhập mã vận đơn trước. */
  const { ctl, shipmentDialog } = useShipmentStep(rawCtl);
  const { applyStage, busyOrderId, handleAcceptJob, handleConfirmDone,
    handleMarkDelivered, handleSaveLayerProgress, hasPartner, layerDraft,
    loadQueue, loadingOrders, machines, orders,
    ordersError, partnerId, queueView, setActiveTab,
    setBusyLabel, setLayerDraft, setQueueView } = ctl;

  /** Đơn đang mở phiếu việc — state cục bộ của tab, không đụng controller/URL. */
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const selectedOrder = selectedOrderId ? orders.find((o) => o.id === selectedOrderId) ?? null : undefined;
  /** W-14 P2: chỉ mount MỘT bề mặt (bảng desktop hoặc card mobile) — không còn DOM ẩn trùng
      khiến 2 `PrintJobDetail` cùng tồn tại. State chi tiết nằm ở tab nên resize không mất. */
  const isDesktop = useIsDesktop();
  /** W-01: lọc nhanh đơn còn thiếu hồ sơ tệp in (chưa kết thúc) để xưởng xử lý trước. */
  const [missingOnly, setMissingOnly] = useState(false);
  const missingOrders = orders.filter((o) => !isTerminalOrderStatus(o.status) && !queueFileGate(o).ready);
  const displayOrders = missingOnly ? missingOrders : orders;

const queueColumns = useMemo<DataTableColumn<MyQueueOrder>[]>(
    () => [
      {
        key: 'orderNumber',
        header: 'Đơn hàng',
        render: (row) => (
          <div className="flex flex-col">
            <span className="font-mono text-xs font-semibold text-fg">{row.orderNumber || EMPTY_VALUE}</span>
            <span className="text-xs text-fg-subtle">
              Đặt: {row.date ? formatDate(row.date) : EMPTY_VALUE} · Hạn:{' '}
              {row.estimatedDelivery ? formatDate(row.estimatedDelivery) : EMPTY_VALUE}
            </span>
          </div>
        ),
        value: (row) => row.orderNumber,
      },
      {
        key: 'items',
        wrap: true,
        header: 'Mặt hàng',
        render: (row) =>
          row.items.length === 0 ? (
            <span className="text-fg-subtle">{EMPTY_VALUE}</span>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {row.items.slice(0, 3).map((it) => (
                <li key={it.id || it.name} className="text-xs text-fg">
                  {it.name || EMPTY_VALUE}
                  <span className="text-fg-subtle">
                    {' '}
                    ×{formatNumber(it.quantity)}
                    {it.material ? ` · ${it.material}` : ''}
                  </span>
                </li>
              ))}
              {row.items.length > 3 ? (
                <li className="text-xs text-fg-subtle">+{row.items.length - 3} mặt hàng khác</li>
              ) : null}
            </ul>
          ),
        value: (row) => row.items.map((i) => i.name).join(', '),
      },
      {
        key: 'stage',
        wrap: true,
        header: 'Nấc gia công (8 nấc)',
        render: (row) => {
          const stageIndex = row.statusStageIndex;
          const stage = stageIndex != null ? MES_PIPELINE_STAGES[stageIndex] : null;
          return (
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-fg">
                {stage ? `Nấc ${stageIndex + 1}/8 · ${stage.label}` : `Nấc: ${EMPTY_VALUE} (xưởng chưa báo)`}
              </span>
              <span className="text-xs text-fg-subtle">{MY_ORDER_STATUS_LABELS[row.status] ?? row.status}</span>
            </div>
          );
        },
        value: (row) => (row.statusStageIndex != null ? row.statusStageIndex : -1),
      },
      {
        key: 'payment',
        wrap: true,
        header: 'Thanh toán',
        render: (row) => (
          <div className="flex flex-col items-start gap-1">
            <PaymentBadge status={row.paymentStatus} />
            {isPaymentBlocked(row.paymentStatus) ? (
              <span className="text-xs text-warning">Chưa đối soát — chưa nhận việc</span>
            ) : null}
          </div>
        ),
        value: (row) => row.paymentStatus ?? '',
      },
      {
        key: 'layer',
        header: 'Tiến độ lớp',
        render: (row) => (
          <span className="text-xs tabular-nums text-fg">
            {row.layerProgress != null ? `${formatNumber(row.layerProgress)}%` : EMPTY_VALUE}
          </span>
        ),
        value: (row) => (row.layerProgress != null ? row.layerProgress : -1),
      },
      {
        key: 'actions',
        wrap: true,
        header: 'Cập nhật tiến độ',
        render: (row) => {
          const stageIndex = row.statusStageIndex;
          const { disabled, terminal, canAccept, canConfirmDone, canDeliver } = queueRowActions(row, busyOrderId);
          const fileGate = queueFileGate(row);
          const isOpen = selectedOrderId === row.id;
          return (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-expanded={isOpen}
                  onClick={() => setSelectedOrderId(isOpen ? null : row.id)}
                >
                  {isOpen ? 'Ẩn chi tiết' : 'Chi tiết'}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={disabled || !canAccept}
                  title={canAccept ? 'Nhận việc và chuyển sang nấc kế tiếp' : acceptBlockedReason(row)}
                  onClick={() => handleAcceptJob(row)}
                >
                  Nhận việc
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={disabled || !canConfirmDone}
                  title={confirmDoneTitle(row, canConfirmDone)}
                  onClick={() => handleConfirmDone(row)}
                >
                  Xác nhận hoàn thành
                </Button>
                {!terminal && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disabled || !canDeliver}
                    title={canDeliver ? DELIVER_READY_TITLE : DELIVER_BLOCKED_TITLE}
                    onClick={() => handleMarkDelivered(row)}
                  >
                    Đánh dấu đã giao
                  </Button>
                )}
              </div>
              {terminal ? (
                <p className="text-xs text-fg-subtle">Đơn đã kết thúc — không còn thao tác tiến độ.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-1">
                  {MES_PIPELINE_STAGES.map((stage, idx) => {
                    const { locked, title } = queueStageButton(row, idx, fileGate);
                    return (
                      <button
                        key={stage.id}
                        type="button"
                        disabled={disabled || locked}
                        onClick={() => {
                          setBusyLabel(`Đang ghi nấc ${idx + 1}/8…`);
                          void applyStage(row, idx, stage.shortLabel).finally(() => setBusyLabel(null));
                        }}
                        title={title}
                        aria-label={`Đặt nấc ${idx + 1}/8 — ${stage.label}`}
                        className={`inline-flex items-center justify-center rounded-sm border px-1.5 py-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 max-md:min-h-11 max-md:min-w-11 ${
                          stageIndex === idx
                            ? 'border-primary bg-primary text-primary-fg'
                            : 'border-line-control bg-surface text-fg-muted hover:bg-surface-muted'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="flex items-end gap-1.5">
                <Field label="Tiến độ lớp (%)" hideLabel>
                  {(control) => (
                    <Input
                      {...control}
                      size="sm"
                      numeric
                      className="w-24"
                      value={layerDraft[row.id] ?? ''}
                      onChange={(ev) => setLayerDraft((prev) => ({ ...prev, [row.id]: ev.target.value }))}
                      placeholder="—"
                    />
                  )}
                </Field>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={disabled || terminal}
                  onClick={() => handleSaveLayerProgress(row)}
                >
                  Lưu %
                </Button>
              </div>
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busyOrderId, layerDraft, applyStage, selectedOrderId],
  );

  /** Một nguồn trạng thái rỗng cho cả bảng desktop và danh sách card mobile. */
  const queueEmptyState = hasPartner ? (
    <EmptyState
      live
      icon={<Icon name="clipboard_list" className="size-5" />}
      title="Chưa có đơn nào được giao cho xưởng bạn"
      description={
        `Hệ thống chưa giao đơn nào cho mã đối tác ${partnerId}. Hãy khai báo năng lực ` +
        '(máy in, vật liệu) để sẵn sàng nhận việc, và quay lại đây khi có đơn được điều phối.'
      }
      action={
        <>
          <Button variant="primary" onClick={() => setActiveTab('machines')}>
            Khai báo máy in
          </Button>
          <Button variant="secondary" onClick={() => setActiveTab('materials')}>
            Khai báo vật liệu
          </Button>
        </>
      }
    />
  ) : (
    <EmptyState
      live
      icon={<Icon name="warning" className="size-5" />}
      title="Chưa gắn mã đối tác xưởng"
      description="Hồ sơ xưởng của bạn chưa có partner_id nên không có đơn nào được giao. Hãy nhờ quản trị viên gắn mã đối tác."
      action={
        <Button variant="secondary" onClick={() => setActiveTab('preferences')}>
          Xem cấu hình xưởng
        </Button>
      }
    />
  );

  /**
   * Mock marketplace (Task M3-02): toàn bộ hàng đợi RFQ/báo giá/việc in đọc/ghi trong
   * sessionStorage — không gọi `WorkshopService`/Supabase/realtime. Live mode giữ nguyên.
   */
  if (isMockMarketplace()) return <MockRfqQueue />;

  return (
    <>
<section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-fg">
                  <Icon name="clipboard_list" className="size-5 text-primary" aria-hidden="true" />
                  Hàng đợi việc của xưởng bạn
                </h2>
                <p className="mt-0.5 text-xs text-fg-subtle">
                  Các đơn được giao cho xưởng của bạn. Nấc tiến độ dùng đúng 8 nấc khách nhìn thấy ở trang theo dõi đơn.
                </p>
              </div>
              <div
                role="group"
                aria-label="Kiểu xem hàng đợi"
                className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-muted p-1"
              >
                <button
                  type="button"
                  onClick={() => setQueueView('list')}
                  aria-pressed={queueView === 'list'}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11 motion-reduce:transition-none ${
                    queueView === 'list'
                      ? 'bg-surface font-semibold text-fg shadow-soft'
                      : 'font-medium text-fg-muted hover:text-fg'
                  }`}
                >
                  <Icon name="view_list" className="size-4" aria-hidden="true" /> Danh sách
                </button>
                <button
                  type="button"
                  onClick={() => setMissingOnly((v) => !v)}
                  aria-pressed={missingOnly}
                  title="Chỉ hiện đơn chưa có xác minh tệp in cho mọi dòng cần in"
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11 motion-reduce:transition-none ${
                    missingOnly
                      ? 'bg-warning-tint font-semibold text-warning ring-1 ring-warning/30'
                      : 'font-medium text-fg-muted hover:text-fg'
                  }`}
                >
                  <Icon name="lock" className="size-4" aria-hidden="true" /> Thiếu hồ sơ ({missingOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setQueueView('board')}
                  aria-pressed={queueView === 'board'}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11 motion-reduce:transition-none ${
                    queueView === 'board'
                      ? 'bg-surface font-semibold text-fg shadow-soft'
                      : 'font-medium text-fg-muted hover:text-fg'
                  }`}
                >
                  <Icon name="grid_view" className="size-4" aria-hidden="true" /> Kanban
                </button>
              </div>
            </div>

            {queueView === 'list' && (
            <div className="w-full space-y-3">
              {missingOnly && !ordersError && !loadingOrders && displayOrders.length === 0 ? (
                <EmptyState
                  live
                  icon={<Icon name="check_circle" className="size-5" />}
                  title="Không còn đơn thiếu hồ sơ"
                  description="Mọi đơn đang mở đều đã có xác minh tệp in (hoặc không cần in). Bỏ lọc để xem toàn bộ hàng đợi."
                  action={
                    <Button variant="secondary" onClick={() => setMissingOnly(false)}>
                      Bỏ lọc thiếu hồ sơ
                    </Button>
                  }
                />
              ) : isDesktop ? (
                <>
                  {selectedOrder ? (
                    <PrintJobDetail order={selectedOrder} onClose={() => setSelectedOrderId(null)} />
                  ) : null}
                  {/* >=xl: giữ nguyên DataTable (không hồi quy bảng desktop). */}
                  <DataTable<MyQueueOrder>
                    columns={queueColumns}
                    rows={displayOrders}
                    getRowId={(row) => row.id}
                    caption="Hàng đợi việc được giao cho xưởng"
                    tableLabel="Hàng đợi việc"
                    filterable
                    filterPlaceholder="Tìm theo mã đơn hoặc mặt hàng…"
                    filterFn={matchesQueueFilter}
                    pagination
                    defaultPageSize={10}
                    loading={loadingOrders}
                    onRetry={loadQueue}
                    loadingLabel="Đang tải hàng đợi việc"
                    error={ordersError}
                    errorTitle="Không tải được hàng đợi việc"
                    emptyState={queueEmptyState}
                  />
                </>
              ) : (
                /* <lg (390/768): danh sách CARD — không cần kéo ngang, hành động luôn trong màn.
                   Dùng lg vì 768 vẫn thiếu chỗ cho 6 cột (bảng phải kéo ngang); đúng quy ước
                   "768–1023 là tablet một cột" của repo. */
                <QueueMobileCards
                  orders={displayOrders}
                  loading={loadingOrders}
                  error={ordersError}
                  onRetry={loadQueue}
                  emptyState={queueEmptyState}
                  statusLabel={(status) => MY_ORDER_STATUS_LABELS[status] ?? status}
                  busyOrderId={busyOrderId}
                  layerDraft={layerDraft}
                  setLayerDraft={setLayerDraft}
                  selectedOrderId={selectedOrderId}
                  onToggleDetail={(orderId) =>
                    setSelectedOrderId((current) => (current === orderId ? null : orderId))
                  }
                  onCloseDetail={() => setSelectedOrderId(null)}
                  onAcceptJob={handleAcceptJob}
                  onConfirmDone={handleConfirmDone}
                  onMarkDelivered={handleMarkDelivered}
                  onSaveLayerProgress={handleSaveLayerProgress}
                  onApplyStage={applyStage}
                  setBusyLabel={setBusyLabel}
                />
              )}
            </div>
            )}

            {queueView === 'board' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
                {QUEUE_KANBAN_COLUMNS.map((col) => {
                  const items = displayOrders.filter((o) => {
                    const idx = o.statusStageIndex ?? 0;
                    return idx >= col.min && idx <= col.max;
                  });
                  return (
                    <div key={col.id} className="rounded-lg border border-line-subtle bg-surface-muted/50 p-3">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2 text-xs font-semibold uppercase tracking-wider text-fg-muted">
                          <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${col.dot}`} />
                          <span className="truncate">{col.label}</span>
                        </span>
                        <span className="rounded-sm border border-line bg-surface px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-fg-muted">
                          {items.length}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {items.length === 0 ? (
                          <p className="rounded-md border border-dashed border-line-subtle bg-surface/50 px-3 py-4 text-center text-xs text-fg-subtle">
                            Không có đơn
                          </p>
                        ) : items.map((o) => (
                          <div
                            key={o.id}
                            className="space-y-1 rounded-md border border-line bg-surface p-3 shadow-e0 transition-all duration-300 hover:border-line hover:shadow-e1 motion-reduce:transition-none"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-mono text-xs font-semibold text-fg">{o.orderNumber}</span>
                              {typeof o.layerProgress === 'number' ? (
                                <span className="shrink-0 font-mono text-xs tabular-nums text-info">{o.layerProgress}%</span>
                              ) : null}
                            </div>
                            <PaymentBadge status={o.paymentStatus} />
                            <p className="truncate text-sm text-fg-muted">{o.items[0]?.name || EMPTY_VALUE}</p>
                            <p className="truncate font-mono text-xs text-fg-subtle">
                              {formatNumber(o.items.reduce((s, it) => s + it.quantity, 0))} chi tiết
                              {o.items[0]?.material ? ` · ${o.items[0].material}` : ''}
                            </p>
                            <p className="flex items-center gap-1 truncate text-xs text-fg-subtle">
                              <Icon name="printer" className="size-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
                              {machines.find((m) => m.id === o.assignedPrinterId)?.name || 'Chưa gắn máy'}
                            </p>
                            {o.estimatedDelivery ? (
                              <p className="flex items-center gap-1 truncate text-xs text-fg-subtle">
                                <Icon name="schedule" className="size-3.5 shrink-0" aria-hidden="true" /> Hạn: {formatDate(o.estimatedDelivery)}
                              </p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
      {shipmentDialog}
    </>
  );
};

export default QueueTab;
