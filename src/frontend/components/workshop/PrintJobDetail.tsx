import type { BadgeVariant } from '@frontend/ui';
import { PrintFileDownload } from './PrintFileDownload';
import { useRef, useState, type FormEvent } from 'react';
import type { MarketplaceMockState } from '@/types/marketplaceMock';
import { actorForRole } from '@backend/marketplace/mock/fixtures';
import { loadMockState, saveMockState, type MockStorage } from '@backend/marketplace/mock/store';
import {
  advanceMockJobStage,
  isMockQcError,
  latestQcForJob,
  markMockFileVerified,
  mockJobGate,
  saveMockQc,
  shipMockJob,
  shipmentForJob,
  type MockQcMutation,
} from '@backend/marketplace/mock/qc';
import {
  evaluatePrintFile,
  type PrintFileRef,
  evaluatePrintFileGate,
  type PrintFileVerification,
  formatPrintFileGateReason,
  isPrintWorkItem,
  printFileGateAppliesTo,
  printFileDownloadPaths,
} from '@/lib/printFileReadiness';
import { Badge, Button, Card, Field, Icon, Input, Select } from '@frontend/ui';
import { EMPTY_VALUE, formatDate, formatNumber, formatWeight } from '@frontend/lib/format';

/**
 * PrintJobDetail — phiếu việc in của MỘT đơn thuộc xưởng đang đăng nhập.
 *
 * Kiểu dữ liệu khai báo cục bộ (structural) để component frontend không import tầng
 * backend/service; caller `QueueTab` truyền `MyQueueOrder` tương thích.
 */
interface PrintJobItem {
  id: string;
  name: string;
  type?: 'physical' | 'digital' | string;
  quantity: number;
  material?: string | null;
  color?: string | null;
  productId?: string | null;
  dimensions?: string | null;
  resolution?: string | null;
  infill?: string | null;
  layerHeightMm?: number | null;
  weightGrams?: number | null;
  note?: string | null;
  printFile?: PrintFileRef | null;
}
interface PrintJobOrder {
  id: string;
  orderNumber: string;
  date: string | null;
  estimatedDelivery: string;
  status: string;
  statusStageIndex: number | null;
  paymentStatus?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  customerAddress?: string | null;
  customerNote?: string | null;
  items: PrintJobItem[];
  printVerification?: PrintFileVerification;
  printFiles?: { productId: string; path: string }[];
}

const STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Chờ thanh toán',
  processing: 'Đang gia công',
  printing: 'Đang in 3D',
  post_processing: 'Hậu kỳ',
  packaging: 'Đóng gói',
  shipping: 'Đang giao',
  completed: 'Hoàn thành',
  cancelled: 'Đã huỷ',
};

/** Nhãn + sắc badge thanh toán dùng chung cho hàng đợi và phiếu việc. */
export function paymentStatusInfo(status: string | null | undefined): { label: string; variant: BadgeVariant } {
  switch (status) {
    case 'paid':
      return { label: 'Đã trả', variant: 'success' };
    case 'cod':
      return { label: 'COD', variant: 'info' };
    case 'awaiting_payment':
    case 'unpaid':
      return { label: 'Chưa trả', variant: 'warning' };
    case 'cancelled':
      return { label: 'Đã huỷ', variant: 'danger' };
    case 'refunded':
      return { label: 'Đã hoàn tiền', variant: 'danger' };
    default:
      return { label: 'Chưa có dữ liệu', variant: 'neutral' };
  }
}

/** `true` = trạng thái thanh toán chưa cho phép xưởng bắt đầu sản xuất (VietQR/unpaid/refunded). */
export function isPaymentBlocked(status: string | null | undefined): boolean {
  return status === 'awaiting_payment' || status === 'unpaid' || status === 'refunded';
}

export const PaymentBadge: React.FC<{ status: string | null | undefined; className?: string }> = ({
  status,
  className,
}) => {
  const info = paymentStatusInfo(status);
  return (
    <Badge variant={info.variant} size="sm" className={className}>
      Thanh toán: {info.label}
    </Badge>
  );
};

/** Trường thiếu ⇒ "Chưa có" (không dùng `—` trần vì phiếu việc cần câu rõ nghĩa). */
const text = (value: string | number | null | undefined): string => {
  if (value === null || value === undefined) return 'Chưa có';
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : 'Chưa có';
};

const InfoRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="min-w-0">
    <dt className="text-xs font-medium text-fg-muted">{label}</dt>
    <dd className="mt-0.5 break-words text-sm text-fg">{value}</dd>
  </div>
);

const ITEM_FIELDS = (item: PrintJobItem): { label: string; value: string }[] => [
  { label: 'Vật liệu', value: text(item.material) },
  { label: 'Màu', value: text(item.color) },
  { label: 'Kích thước', value: text(item.dimensions) },
  { label: 'Độ phân giải', value: text(item.resolution) },
  { label: 'Độ đặc', value: text(item.infill) },
  {
    label: 'Độ dày lớp',
    value: item.layerHeightMm != null ? `${formatNumber(item.layerHeightMm, { maximumFractionDigits: 2 })} mm` : 'Chưa có',
  },
  { label: 'Khối lượng', value: item.weightGrams != null ? formatWeight(item.weightGrams) : 'Chưa có' },
  { label: 'Mã sản phẩm', value: text(item.productId) },
];

export interface PrintJobDetailProps {
  order: PrintJobOrder;
  onClose: () => void;
}

export const PrintJobDetail: React.FC<PrintJobDetailProps> = ({ order, onClose }) => {
  const stageText =
    order.statusStageIndex != null
      ? `Nấc ${order.statusStageIndex + 1}/8`
      : `Nấc: ${EMPTY_VALUE}`;
  const statusText = STATUS_LABELS[order.status] ?? (order.status || 'Chưa có');
  // V1: cổng tệp in fail-closed — chưa có kết quả xác minh máy chủ thì KHÔNG có dòng nào "đủ".
  const fileGate = evaluatePrintFileGate(order.items, order.printVerification);
  const gateReason = formatPrintFileGateReason(fileGate);
  // Cổng chỉ chặn BƯỚC VÀO in; đơn đã ở nấc in (legacy/direct) không bị báo "không được bắt đầu in".
  const gateApplies = printFileGateAppliesTo(order.statusStageIndex);

  return (
    <Card as="section" padding="lg" className="space-y-4" aria-label="Phiếu việc in">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-subtle pb-3">
        <div className="min-w-0 space-y-1">
          <p className="flex items-center gap-2 text-sm font-bold text-fg">
            <Icon name="description" size={18} className="shrink-0 text-primary" aria-hidden="true" />
            Phiếu việc in
          </p>
          <p className="font-mono text-sm font-semibold text-fg">
            {order.orderNumber || EMPTY_VALUE}
            <span className="ml-2 font-sans text-xs font-normal text-fg-subtle">
              {order.date ? `Đặt: ${formatDate(order.date)}` : 'Chưa có ngày đặt'}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PaymentBadge status={order.paymentStatus} />
          <Badge variant="neutral" size="sm">
            {stageText} · {statusText}
          </Badge>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            leadingIcon={<Icon name="close" size={16} aria-hidden="true" />}
          >
            Đóng
          </Button>
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <InfoRow label="Khách nhận hàng" value={text(order.customerName)} />
        <InfoRow label="Số điện thoại" value={text(order.customerPhone)} />
        <div className="sm:col-span-2">
          <InfoRow label="Địa chỉ giao" value={text(order.customerAddress)} />
        </div>
        <div className="sm:col-span-2">
          <InfoRow label="Ghi chú của khách" value={text(order.customerNote)} />
        </div>
      </dl>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-fg">
          Chi tiết in ({order.items.length} dòng)
        </h3>
        {order.items.length === 0 ? (
          <p className="rounded-md border border-dashed border-line bg-surface-muted px-3 py-4 text-sm text-fg-subtle">
            Đơn chưa lưu dòng hàng nào — xưởng cần đối chiếu với bộ phận điều phối trước khi in.
          </p>
        ) : (
          <ul className="space-y-2">
            {order.items.map((item, index) => {
              const fileState = isPrintWorkItem(item) ? evaluatePrintFile(item, order.printVerification) : null;
              return (
              <li
                key={item.id || `${item.name}-${index}`}
                className="space-y-2 rounded-md border border-line-subtle bg-surface-muted/40 p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 break-words text-sm font-semibold text-fg">{text(item.name)}</p>
                  <Badge variant="technical" size="sm">
                    SL: {formatNumber(item.quantity)}
                  </Badge>
                </div>
                <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {ITEM_FIELDS(item).map((field) => (
                    <InfoRow key={field.label} label={field.label} value={field.value} />
                  ))}
                </dl>
                <p className="text-xs text-fg-muted">
                  Ghi chú dòng hàng: <span className="text-fg">{text(item.note)}</span>
                </p>
                {/* J2-12: xưởng cần thấy THAM CHIẾU tệp để kiểm hồ sơ dù chưa xác minh. */}
                {fileState != null && (item.printFile?.name || item.printFile?.path || item.printFile?.productId) ? (
                  <p className="break-all text-xs text-fg-subtle">
                    Tham chiếu tệp {fileState.ready ? '(đã xác minh)' : '(chưa xác minh)'}:{' '}
                    <span className="font-mono text-fg">
                      {item.printFile.name || item.printFile.path || item.printFile.productId}
                    </span>
                  </p>
                ) : null}
                <p className="text-xs">
                  {fileState == null ? (
                    <span className="text-fg-subtle">Tệp in: không áp dụng (đơn tệp số).</span>
                  ) : fileState.ready ? (
                    <span className="text-positive">
                      Tệp in: đã xác minh{item.printFile?.name ? ` — ${item.printFile.name}` : ''}
                    </span>
                  ) : gateApplies ? (
                    <span className="text-warning">Tệp in: chưa đủ — {fileState.reason}.</span>
                  ) : (
                    <span className="text-fg-muted">
                      Tệp in: chưa có xác minh máy chủ (đơn đã vào sản xuất trước khi có cổng — không chặn lại).
                    </span>
                  )}
                </p>
                {printFileDownloadPaths(item, order.printFiles).map((path) => (
                  <PrintFileDownload key={path} path={path} name={item.printFile?.name} />
                ))}
              </li>
              );
            })}
          </ul>
        )}
      </div>

      {!fileGate.applicable ? (
        <p className="flex items-start gap-2 rounded-md border border-dashed border-line bg-surface-muted p-3 text-xs text-fg-muted">
          <Icon name="info" size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>Đơn không có dòng cần in nên không áp dụng cổng tệp in.</span>
        </p>
      ) : !gateApplies ? (
        <p className="flex items-start gap-2 rounded-md border border-line-subtle bg-surface-muted p-3 text-xs text-fg-muted">
          <Icon name="info" size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            Đơn đã qua bước vào sản xuất nên cổng tệp in không chặn lại. Xưởng vẫn phải đối chiếu
            tệp đúng phiên bản trước khi in.
          </span>
        </p>
      ) : fileGate.ready ? (
        <div className="space-y-1 rounded-md border border-positive/20 bg-positive-tint p-3 text-xs text-fg-muted">
          <p className="font-semibold text-positive">
            Tệp in: đã xác minh đủ {fileGate.items.length}/{fileGate.items.length} dòng cần in.
          </p>
          <p>Việc mở/tải tệp chỉ thực hiện sau khi xưởng được cấp signed URL theo quyền của đơn được phân công.</p>
        </div>
      ) : (
        <div className="space-y-1 rounded-md border border-warning/30 bg-warning-tint p-3 text-xs text-fg-muted">
          <p className="font-semibold text-warning">Tệp in: cổng sản xuất đang đóng.</p>
          <p>{gateReason}.</p>
          <p>
            Xưởng được <strong>nhận việc để kiểm hồ sơ</strong>, nhưng{' '}
            <strong>không được bắt đầu in</strong> cho tới khi máy chủ xác minh đủ tệp của mọi dòng cần in.
          </p>
        </div>
      )}
    </Card>
  );
};

export default PrintJobDetail;

/* ------------------------------------------------------------------ */
/* Mock M3-03 — QC / giao hàng của MỘT job in (DEMO)                    */
/* ------------------------------------------------------------------ */

function mockTabStorage(): MockStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

const GateLine: React.FC<{ ok: boolean; label: string }> = ({ ok, label }) => (
  <li className="flex items-start gap-1.5 text-xs">
    <Icon
      name={ok ? 'check_circle' : 'warning'}
      size={14}
      className={`mt-px shrink-0 ${ok ? 'text-positive' : 'text-warning'}`}
      aria-hidden="true"
    />
    <span className={ok ? 'text-fg-muted' : 'text-fg'}>{label}</span>
  </li>
);

export interface MockJobLifecyclePanelProps {
  jobId: string;
  /** Gọi sau khi ghi mock thành công để hàng đợi đọc lại state (F5 không cần). */
  onChanged?: (message: string) => void;
}

/**
 * QC / giao hàng mock cho một job (Task M3-03).
 *
 * Đọc/ghi `sessionStorage` qua reducer thuần `mock/qc.ts`; KHÔNG gọi WorkshopService,
 * Supabase, Storage hay upload ảnh. `proofLabel` chỉ là nhãn văn bản.
 */
export const MockJobLifecyclePanel: React.FC<MockJobLifecyclePanelProps> = ({
  jobId,
  onChanged,
}) => {
  const workshop = actorForRole('workshop');
  const [state, setState] = useState<MarketplaceMockState>(() => loadMockState(mockTabStorage()));
  const [qcForm, setQcForm] = useState<{ result: 'pass' | 'fail'; notes: string; proofLabel: string }>({
    result: 'pass',
    notes: '',
    proofLabel: '',
  });
  const [shipForm, setShipForm] = useState({ carrier: '', trackingCode: '' });
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const lock = useRef(false);

  const job = state.jobs.find((item) => item.id === jobId) ?? null;
  if (!job) {
    return (
      <p className="mt-2 rounded-md border border-dashed border-line-subtle bg-surface-muted p-3 text-xs text-fg-muted">
        Việc in demo không còn trong dữ liệu phiên này — tải lại trang để seed lại.
      </p>
    );
  }

  const gate = mockJobGate(state, job);
  const latestQc = latestQcForJob(state, job.id);
  const shipment = shipmentForJob(state, job.id);
  const qcHistory = state.qcRecords.filter((item) => item.jobId === job.id).slice().reverse();
  const editable = job.status !== 'cancelled' && job.status !== 'shipped';

  const nextKey = (action: string) => {
    // Panel được remount sau mỗi lần ghi (để hàng đợi đọc state mới), nên counter cục bộ
    // sẽ lặp lại. Ghép thời điểm + random để mỗi lần bấm là một key mới.
    const salt = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return `demo-qc-${action}-${job.id}-${salt}`;
  };
  const now = () => new Date().toISOString();

  /** Chạy reducer trên state MỚI NHẤT; chỉ báo thành công sau khi state đã ghi. */
  const run = <T,>(
    action: (current: MarketplaceMockState) => MockQcMutation<T>,
    describe: (value: T) => string
  ): T | null => {
    if (lock.current) return null;
    lock.current = true;
    try {
      const current = loadMockState(mockTabStorage());
      const result = action(current);
      saveMockState(result.state, mockTabStorage());
      setState(result.state);
      const text = `DEMO — ${describe(result.value)}`;
      setNotice({ tone: 'success', text });
      onChanged?.(text);
      return result.value;
    } catch (error) {
      setNotice({
        tone: 'error',
        text: isMockQcError(error)
          ? `${error.code}: ${error.message}`
          : error instanceof Error
            ? error.message
            : 'Thao tác demo thất bại — dữ liệu chưa đổi.',
      });
      return null;
    } finally {
      lock.current = false;
    }
  };

  const verifyFile = () =>
    run(
      (current) =>
        markMockFileVerified(
          current,
          job.id,
          { workshopId: workshop.id, idempotencyKey: nextKey('verify') },
          now()
        ),
      () => 'đã xác minh metadata tệp in (không mở/tải tệp thật).'
    );

  const advance = () =>
    run(
      (current) =>
        advanceMockJobStage(
          current,
          job.id,
          { workshopId: workshop.id, idempotencyKey: nextKey('advance') },
          now()
        ),
      (next) => `đã chuyển việc in sang nấc ${next.stageIndex + 1}.`
    );

  const submitQc = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const saved = run(
      (current) =>
        saveMockQc(
          current,
          job.id,
          {
            workshopId: workshop.id,
            result: qcForm.result,
            notes: qcForm.notes,
            proofLabel: qcForm.proofLabel,
            actor: workshop.id,
            idempotencyKey: nextKey('save'),
          },
          now()
        ),
      (record) => `đã lưu QC ${record.result === 'pass' ? 'đạt' : 'chưa đạt'} (chỉ bản ghi văn bản).`
    );
    if (saved) setQcForm({ result: 'pass', notes: '', proofLabel: '' });
  };

  const submitShip = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const record = run(
      (current) =>
        shipMockJob(
          current,
          job.id,
          {
            workshopId: workshop.id,
            carrier: shipForm.carrier,
            trackingCode: shipForm.trackingCode,
            idempotencyKey: nextKey('ship'),
          },
          now()
        ),
      (created) => `đã ghi nhận vận chuyển ${created.carrier} · ${created.trackingCode}.`
    );
    if (record) setShipForm({ carrier: '', trackingCode: '' });
  };

  return (
    <div className="mt-3 space-y-3 rounded-md border border-line-subtle bg-surface-muted/30 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-fg-muted">
          <Icon name="fact_check" size={14} aria-hidden="true" />
          Kiểm QC &amp; giao hàng (DEMO)
        </p>
        <Badge
          size="sm"
          variant={
            shipment ? 'success' : latestQc?.result === 'pass' ? 'info' : latestQc ? 'warning' : 'neutral'
          }
        >
          {shipment
            ? 'Đã ghi nhận vận chuyển'
            : latestQc
              ? latestQc.result === 'pass'
                ? 'QC đạt'
                : 'QC chưa đạt'
              : 'Chưa có QC'}
        </Badge>
      </div>
      <p className="text-xs text-fg-subtle">
        Chỉ ghi metadata demo vào sessionStorage — không tải ảnh thật, không tạo vận đơn thật.
      </p>

      {notice ? (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-md border px-2 py-1.5 text-xs ${
            notice.tone === 'error'
              ? 'border-danger/40 bg-danger-tint text-danger'
              : 'border-positive/20 bg-positive-tint text-positive'
          }`}
        >
          {notice.text}
        </p>
      ) : null}

      <ul className="space-y-1">
        <GateLine
          ok={gate.paid}
          label={
            gate.paid
              ? 'Đơn của việc in đã thanh toán.'
              : 'Đơn của việc in chưa thanh toán (hoặc chưa gắn đơn).'
          }
        />
        <GateLine
          ok={gate.quoteAccepted}
          label={
            gate.quoteAccepted
              ? 'Báo giá của xưởng đã được khách chấp nhận.'
              : 'Chưa có báo giá được khách chấp nhận.'
          }
        />
        <GateLine
          ok={gate.fileVerified}
          label={
            gate.fileVerified ? 'Tệp in đã được xác minh.' : 'Tệp in chưa được xác minh.'
          }
        />
      </ul>

      {!gate.ready ? (
        <div className="rounded-md border border-warning/30 bg-warning-tint p-2 text-xs text-fg-muted">
          <p className="font-semibold text-warning">Chưa chuyển nấc được:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {gate.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {editable ? (
        <div className="flex flex-wrap gap-1.5">
          {!job.fileVerified ? (
            <Button variant="secondary" size="sm" onClick={verifyFile}>
              Xác minh tệp (DEMO)
            </Button>
          ) : null}
          {job.stageIndex < 3 ? (
            <Button
              variant="primary"
              size="sm"
              disabled={!gate.ready}
              title={
                gate.ready
                  ? 'Tiến đúng một nấc khi đủ thanh toán + báo giá + tệp in.'
                  : gate.reasons.join(' ')
              }
              onClick={advance}
            >
              Tiến nấc {job.stageIndex + 1} → {job.stageIndex + 2} (DEMO)
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-fg-subtle">
          {job.status === 'shipped'
            ? 'Việc in đã ghi nhận vận chuyển — không sửa QC nữa.'
            : 'Việc in đã huỷ — không thao tác QC/giao hàng.'}
        </p>
      )}

      {job.stageIndex === 3 && editable ? (
        <form
          className="space-y-2 rounded-md border border-line-subtle bg-surface p-2"
          onSubmit={submitQc}
        >
          <p className="text-xs font-semibold text-fg">Biểu mẫu QC (DEMO)</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="Kết quả QC" required>
              {(control) => (
                <Select
                  {...control}
                  value={qcForm.result}
                  onChange={(event) =>
                    setQcForm((current) => ({
                      ...current,
                      result: event.target.value === 'fail' ? 'fail' : 'pass',
                    }))
                  }
                >
                  <option value="pass">Đạt</option>
                  <option value="fail">Chưa đạt</option>
                </Select>
              )}
            </Field>
            <Field
              label="Nhãn bằng chứng"
              required
              hint="Chỉ là nhãn văn bản — không tải ảnh/bằng chứng thật."
            >
              {(control) => (
                <Input
                  {...control}
                  value={qcForm.proofLabel}
                  placeholder="Ví dụ: ảnh chụp bài kiểm tra (demo)"
                  onChange={(event) =>
                    setQcForm((current) => ({ ...current, proofLabel: event.target.value }))
                  }
                />
              )}
            </Field>
          </div>
          <Field label="Ghi chú QC" required>
            {(control) => (
              <Input
                {...control}
                value={qcForm.notes}
                placeholder="Ví dụ: đủ lớp, không cong vênh (demo)"
                onChange={(event) =>
                  setQcForm((current) => ({ ...current, notes: event.target.value }))
                }
              />
            )}
          </Field>
          <Button type="submit" variant="primary" size="sm">
            Lưu QC (DEMO)
          </Button>
        </form>
      ) : null}

      {qcHistory.length > 0 ? (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-fg">Bản ghi QC ({qcHistory.length})</p>
          <ul className="space-y-1">
            {qcHistory.slice(0, 3).map((record) => (
              <li
                key={record.id}
                className="rounded-md border border-line-subtle bg-surface px-2 py-1.5 text-xs text-fg-muted"
              >
                <span className={record.result === 'pass' ? 'font-semibold text-positive' : 'font-semibold text-warning'}>
                  {record.result === 'pass' ? 'QC đạt' : 'QC chưa đạt'}
                </span>
                {' · '}
                {formatDate(record.createdAt)} · {record.proofLabel}
                <span className="block break-words">{record.notes}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {shipment ? (
        <div className="rounded-md border border-positive/20 bg-positive-tint p-2 text-xs text-fg-muted">
          <p className="font-semibold text-positive">Đã ghi nhận vận chuyển (DEMO)</p>
          <p>
            {shipment.carrier} · mã{' '}
            <span className="font-mono text-fg">{shipment.trackingCode}</span> ·{' '}
            {formatDate(shipment.shippedAt)}
          </p>
          <p>Đây là bản ghi demo, không phải vận đơn thật.</p>
        </div>
      ) : editable && job.stageIndex >= 3 && latestQc?.result === 'pass' ? (
        <form
          className="space-y-2 rounded-md border border-line-subtle bg-surface p-2"
          onSubmit={submitShip}
        >
          <p className="text-xs font-semibold text-fg">Ghi nhận giao hàng (DEMO)</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="Đơn vị vận chuyển" required>
              {(control) => (
                <Input
                  {...control}
                  value={shipForm.carrier}
                  placeholder="Ví dụ: GHN (demo)"
                  onChange={(event) =>
                    setShipForm((current) => ({ ...current, carrier: event.target.value }))
                  }
                />
              )}
            </Field>
            <Field label="Mã theo dõi" required hint="6–40 ký tự, có chữ cái.">
              {(control) => (
                <Input
                  {...control}
                  value={shipForm.trackingCode}
                  placeholder="Ví dụ: DEMO-ABC123"
                  onChange={(event) =>
                    setShipForm((current) => ({ ...current, trackingCode: event.target.value }))
                  }
                />
              )}
            </Field>
          </div>
          <Button type="submit" variant="primary" size="sm">
            Ghi nhận vận chuyển (DEMO)
          </Button>
        </form>
      ) : editable && job.stageIndex >= 3 ? (
        <p className="rounded-md border border-dashed border-line-subtle bg-surface-muted p-2 text-xs text-fg-muted">
          {latestQc
            ? 'QC gần nhất chưa đạt — không thể ghi nhận giao hàng.'
            : 'Cần QC đạt trước khi ghi nhận giao hàng.'}
        </p>
      ) : null}
    </div>
  );
};
