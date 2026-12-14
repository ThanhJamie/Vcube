// W-14 — dẫn xuất HÀNG ĐỢI dùng chung cho bảng desktop (>=lg/1024) và danh sách card mobile (<lg).
// Phần đầu chỉ TÍNH trạng thái từ guard sẵn có (`productionRules` + `printFileReadiness`); không
// ghi DB, không nới fail-closed. Phần cuối là view-model DEMO M3-02 (sessionStorage, chỉ mock).
import {
  canAcceptJob,
  canAdvanceTo,
  canMarkDelivered,
  canStartProduction,
  isTerminalOrderStatus,
} from '@frontend/lib/productionRules';
import { formatCurrency } from '@frontend/lib/format';
import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type {
  MarketplaceMockState,
  MockActor,
  PrintJob,
  PrintQuote,
} from '@/types/marketplaceMock';
import { actorForRole } from '@backend/marketplace/mock/fixtures';
import { loadMockState, saveMockState, type MockStorage } from '@backend/marketplace/mock/store';
import {
  acceptMockJob,
  acceptMockQuote,
  declineQuote,
  isMockPrintError,
  listWorkshopRfqRows,
  quoteRfq,
  reassignMockJob,
  type MockPrintMutation,
  type WorkshopRfqRow,
} from '@backend/marketplace/mock/print';

import {
  blocksEnteringPrinting,
  evaluatePrintFileGate,
  type PrintFileVerification,
  formatPrintFileGateReason,
  type PrintFileGate,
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
  printVerification?: PrintFileVerification;
  printFiles?: { productId: string; path: string }[];
}

/** Cổng tệp in của cả đơn — nguyên bản `evaluatePrintFileGate` (fail-closed khi chưa xác minh). */
export function queueFileGate(row: QueueOrderLike): PrintFileGate {
  return evaluatePrintFileGate(row.items, row.printVerification);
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
 * Trạng thái một nút nấc (1–8). `gate` là cổng tệp in của cả đơn (`queueFileGate`).
 * Bước VÀO in khi cổng đóng ⇒ KHÓA, dùng đúng luật `blocksEnteringPrinting`.
 */
export function queueStageButton(
  row: QueueOrderLike,
  idx: number,
  gate: PrintFileGate,
): QueueStageButton {
  const stageIndex = row.statusStageIndex;
  const paidReady = canStartProduction(row);
  // Một nguồn biên "bước vào in": helper của luật, không hardcode số nấc ở UI.
  const blockedByPrintFile = blocksEnteringPrinting(stageIndex, idx, gate);
  const locked = !paidReady || !canAdvanceTo(stageIndex, idx) || blockedByPrintFile;
  const title = !paidReady
    ? 'VietQR/chuyển khoản chưa được xác nhận thanh toán — chưa được tiến nấc (COD được phép).'
    : blockedByPrintFile
      ? `Chưa bắt đầu in được: ${formatPrintFileGateReason(gate) ?? 'chưa xác minh được tệp in'}. Chỉ được nhận việc/kiểm tra hồ sơ.`
      : locked
        ? `Không lùi/nhảy nấc — chỉ tiến từ nấc ${stageIndex != null ? stageIndex + 1 : '—'} lên nấc kế tiếp`
        : `Đặt nấc ${idx + 1}/8 — ${MES_PIPELINE_STAGES[idx].label}`;
  const lockKind: QueueStageLockKind = !locked
    ? null
    : !paidReady
      ? 'payment'
      : blockedByPrintFile
        ? 'print-file'
        : 'order';
  return { paidReady, fileReady: gate.ready, locked, title, lockKind };
}

/**
 * Lý do DUY NHẤT để hiện dưới cụm 8 nấc trên cảm ứng (không lặp 8 lần): ưu tiên thanh toán,
 * rồi cổng tệp in. Chỉ trả lời khi khoá do điều kiện nghiệp vụ, bỏ qua khoá "không lùi/nhảy nấc".
 * Câu chữ lấy nguyên văn từ `queueStageButton` — không viết lại lý do ở tầng UI.
 */
export function queueStageLockNote(
  row: QueueOrderLike,
  gate: PrintFileGate,
): { kind: 'payment' | 'print-file'; title: string } | null {
  const buttons = MES_PIPELINE_STAGES.map((_, idx) => queueStageButton(row, idx, gate));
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

/* ------------------------------------------------------------------ */
/* Mock marketplace M3-02 — view-model cho hàng đợi RFQ/báo giá (DEMO) */
/* ------------------------------------------------------------------ */

/**
 * Hồ sơ xưởng A của mock mode. Không khai kiểu từ `backend/services` (gate import-boundaries);
 * view gán vào `MyWorkshopProfile` bằng structural typing.
 */
export const MOCK_WORKSHOP_PROFILE = {
  id: 'demo-workshop-profile-a',
  userId: 'demo-user',
  partnerId: 'demo-workshop-a',
  workshopName: '[DEMO] Xưởng in A',
  address: '[DEMO] Địa chỉ xưởng mẫu',
  region: 'Bắc',
  verifiedStatus: 'Verified',
  contactPhone: '—',
  contactEmail: 'demo-workshop-a@demo.vcube.local',
  electricityRateOverride: null,
  laborRateOverride: null,
  totalMachines: null,
  activeMachinesNow: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export const RFQ_STATUS_LABELS: Record<string, string> = {
  submitted: 'Chờ báo giá',
  quoted: 'Đã báo giá',
  accepted: 'Đã chấp nhận',
  declined: 'Đã từ chối',
  expired: 'Hết hạn',
};

export const JOB_STATUS_LABELS: Record<PrintJob['status'], string> = {
  queued: 'Chờ nhận việc',
  accepted: 'Đã nhận việc',
  printing: 'Đang in',
  qc: 'Kiểm QC',
  shipped: 'Đã gửi đi',
  cancelled: 'Đã huỷ',
};

export const QUOTE_STATUS_LABELS: Record<PrintQuote['status'], string> = {
  active: 'Đang hiệu lực',
  superseded: 'Đã bị thay thế',
  accepted: 'Đã chấp nhận',
  declined: 'Đã từ chối',
};

function mockTabStorage(): MockStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export interface MockQuoteForm {
  kind: 'quote' | 'decline';
  rfqId: string;
  quoteId: string;
  price: string;
  etaDays: string;
  expiryDate: string;
  reason: string;
}

export interface MockRfqQueueModel {
  workshop: MockActor;
  rows: WorkshopRfqRow[];
  notice: { text: string; tone: 'success' | 'error' } | null;
  busy: boolean;
  form: MockQuoteForm | null;
  targetWorkshopId: string;
  openQuote(row: WorkshopRfqRow): void;
  setForm: Dispatch<SetStateAction<MockQuoteForm | null>>;
  setField(field: keyof MockQuoteForm, value: string): void;
  submitForm(row: WorkshopRfqRow): void;
  acceptQuote(row: WorkshopRfqRow): void;
  toggleDecline(row: WorkshopRfqRow): void;
  acceptJob(row: WorkshopRfqRow): void;
  reassignJob(row: WorkshopRfqRow): void;
}

/**
 * View-model thuần UI cho hàng đợi RFQ demo: đọc/ghi `sessionStorage` qua reducer
 * `mock/print.ts`, KHÔNG gọi WorkshopService/Supabase/realtime và KHÔNG tạo đơn/thanh toán.
 * Chỉ báo thành công sau khi reducer trả state mới; lỗi typed `MockPrintError` hiện mã + message.
 *
 * shortcut: cache state trong `marketplace/index.ts` có thể cũ tới khi F5 (M2-01 gặp cùng
 * giới hạn) — nâng cấp khi port mở mutation decline/reassign/acceptJob.
 */
export function useMockRfqQueue(): MockRfqQueueModel {
  const workshop = actorForRole('workshop');
  const [state, setState] = useState<MarketplaceMockState>(() => loadMockState(mockTabStorage()));
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<MockQuoteForm | null>(null);
  const seq = useRef(0);
  const lock = useRef(false);

  const rows = listWorkshopRfqRows(state, workshop.id, new Date().toISOString());
  const targetWorkshopId =
    workshop.id === 'demo-workshop-a' ? 'demo-workshop-b' : 'demo-workshop-a';
  const now = () => new Date().toISOString();
  const nextKey = (action: string, id: string) => {
    seq.current += 1;
    return `demo-print-${action}-${id}-${seq.current}`;
  };
  const setField = (field: keyof MockQuoteForm, value: string) =>
    setForm((current) => (current ? { ...current, [field]: value } : current));
  const ok = (text: string) => setNotice({ text: `DEMO — ${text}`, tone: 'success' });

  /** Chạy reducer trên state MỚI NHẤT; chỉ ghi state khi reducer không ném lỗi. */
  const run = <T,>(action: (current: MarketplaceMockState) => MockPrintMutation<T>): T | null => {
    // Khoá đồng bộ chặn double-click trước khi `busy` kịp render.
    if (lock.current) return null;
    lock.current = true;
    setBusy(true);
    try {
      const result = action(loadMockState(mockTabStorage()));
      saveMockState(result.state, mockTabStorage());
      setState(result.state);
      return result.value;
    } catch (error) {
      setNotice({
        text: isMockPrintError(error)
          ? `${error.code}: ${error.message}`
          : error instanceof Error
            ? error.message
            : 'Thao tác demo thất bại — dữ liệu chưa đổi.',
        tone: 'error',
      });
      return null;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const openQuote = (row: WorkshopRfqRow) =>
    setForm({
      kind: 'quote',
      rfqId: row.rfq.id,
      quoteId: row.quote?.id ?? '',
      price: row.quote ? String(row.quote.unitPrice) : '',
      etaDays: row.quote ? String(row.quote.etaDays) : '3',
      expiryDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
      reason: '',
    });

  const submitForm = (row: WorkshopRfqRow) => {
    if (!form) return;
    if (form.kind === 'quote') {
      const quote = run((current) =>
        quoteRfq(
          current,
          row.rfq.id,
          {
            workshopId: workshop.id,
            unitPrice: Number(form.price),
            etaDays: Number(form.etaDays),
            expiresAt: form.expiryDate ? `${form.expiryDate}T23:59:59.000Z` : '',
            idempotencyKey: nextKey('quote', row.rfq.id),
          },
          now()
        )
      );
      if (!quote) return;
      setForm(null);
      ok(
        `đã gửi báo giá v${quote.version}: ${formatCurrency(quote.totalPrice)}, ETA ${quote.etaDays} ngày.`
      );
      return;
    }
    const declined = run((current) =>
      declineQuote(
        current,
        row.rfq.id,
        form.quoteId,
        {
          workshopId: workshop.id,
          reason: form.reason,
          idempotencyKey: nextKey('decline', form.quoteId),
        },
        now()
      )
    );
    if (!declined) return;
    setForm(null);
    ok(`đã từ chối báo giá v${declined.quote.version}: ${declined.reason}.`);
  };

  const acceptQuote = (row: WorkshopRfqRow) => {
    if (!row.quote) return;
    const accepted = run((current) =>
      acceptMockQuote(
        current,
        row.rfq.id,
        row.quote!.id,
        { idempotencyKey: nextKey('accept', row.quote!.id) },
        now()
      )
    );
    if (accepted) ok(`đã chấp nhận báo giá v${accepted.version}; việc in chờ xưởng nhận.`);
  };

  const toggleDecline = (row: WorkshopRfqRow) => {
    if (!row.quote) return;
    setForm(
      form?.rfqId === row.rfq.id && form.kind === 'decline'
        ? null
        : {
            kind: 'decline',
            rfqId: row.rfq.id,
            quoteId: row.quote.id,
            price: '',
            etaDays: '',
            expiryDate: '',
            reason: '',
          }
    );
  };

  const acceptJob = (row: WorkshopRfqRow) => {
    if (!row.job) return;
    const job = run((current) =>
      acceptMockJob(
        current,
        row.job!.id,
        { workshopId: workshop.id, idempotencyKey: nextKey('job', row.job!.id) },
        now()
      )
    );
    if (job) ok(`đã nhận việc in ${job.id} (nấc ${job.stageIndex + 1}).`);
  };

  const reassignJob = (row: WorkshopRfqRow) => {
    if (!row.job) return;
    const moved = run((current) =>
      reassignMockJob(
        current,
        row.job!.id,
        {
          fromWorkshopId: workshop.id,
          toWorkshopId: targetWorkshopId,
          reason: '[DEMO] xưởng trả việc',
          idempotencyKey: nextKey('move', row.job!.id),
        },
        now()
      )
    );
    if (moved) ok(`đã chuyển việc in sang ${moved.workshopId}.`);
  };

  return {
    workshop,
    rows,
    notice,
    busy,
    form,
    targetWorkshopId,
    openQuote,
    setForm,
    setField,
    submitForm,
    acceptQuote,
    toggleDecline,
    acceptJob,
    reassignJob,
  };
}
