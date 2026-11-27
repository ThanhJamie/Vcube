/**
 * Stage gate / QC / giao hàng cho job in demo (Task M3-03).
 *
 * 100% thuần: không React, không Supabase/Storage, không clock/random. Nhận
 * `MarketplaceMockState`, trả state mới; UI tự ghi Web Storage qua store M0.
 * Đây là nguồn DUY NHẤT của luật mock M3-03:
 *   - chỉ chuyển nấc khi đơn đã trả + báo giá đã chấp nhận + tệp đã xác minh;
 *   - QC lưu bản ghi (pass/fail + notes + nhãn bằng chứng);
 *   - chỉ ghi nhận giao hàng khi QC GẦN NHẤT đạt; không bịa carrier/tracking.
 */
import type {
  MarketplaceMockState,
  MockIdempotencyKind,
  PrintJob,
  PrintJobStatus,
  QcInput,
  QcRecord,
  ShipInput,
  Shipment,
} from '@/types/marketplaceMock';

export type MockQcErrorCode =
  | 'INVALID_INPUT'
  | 'JOB_NOT_FOUND'
  | 'WORKSHOP_MISMATCH'
  | 'STAGE_GATE'
  | 'JOB_STATE'
  | 'QC_REQUIRED'
  | 'QC_REJECTED'
  | 'ALREADY_SHIPPED'
  | 'IDEMPOTENCY_CONFLICT';

export class MockQcError extends Error {
  readonly code: MockQcErrorCode;

  constructor(code: MockQcErrorCode, message: string) {
    super(message);
    this.name = 'MockQcError';
    this.code = code;
  }
}

export function isMockQcError(error: unknown): error is MockQcError {
  return error instanceof MockQcError;
}

export interface MockQcMutation<T> {
  state: MarketplaceMockState;
  value: T;
}

export interface MockJobActionInput {
  workshopId: string;
  idempotencyKey: string;
}

/** QC demo: `QcInput` + xưởng đang thao tác (chặn xưởng B sửa việc của A). */
export interface MockQcSaveInput extends QcInput {
  workshopId: string;
}

/** Giao hàng demo: `ShipInput` + xưởng đang thao tác. */
export interface MockShipInput extends ShipInput {
  workshopId: string;
}

export type MockGateBlocker = 'payment' | 'quote' | 'file';

/** Cổng chuyển nấc của một job — UI hiện `reasons` đúng điều kiện còn thiếu. */
export interface MockJobGate {
  ready: boolean;
  paid: boolean;
  quoteAccepted: boolean;
  fileVerified: boolean;
  blockers: MockGateBlocker[];
  reasons: string[];
}

const KEY_MIN = 6;
const KEY_MAX = 128;
const QC_STAGE = 3;
const SHIPPED_STAGE = 4;
const STAGE_STATUS: Record<number, PrintJobStatus> = {
  1: 'accepted',
  2: 'printing',
  3: 'qc',
};

function fail(code: MockQcErrorCode, message: string): never {
  throw new MockQcError(code, message);
}

function requireText(value: unknown, code: MockQcErrorCode, message: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(code, message);
  return value.trim();
}

function normalizeKey(value: unknown): string {
  const key = requireText(value, 'INVALID_INPUT', 'idempotencyKey demo không được rỗng.');
  if (key.length < KEY_MIN || key.length > KEY_MAX) {
    fail('INVALID_INPUT', 'idempotencyKey demo phải dài 6–128 ký tự.');
  }
  return key;
}

function assertTime(value: unknown): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    fail('INVALID_INPUT', 'Thời điểm demo không hợp lệ.');
  }
  return value;
}

/** FNV-1a 32-bit → 8 hex. Deterministic (không random, không clock). */
function hash8(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function findJob(state: MarketplaceMockState, jobId: string): PrintJob {
  const job = state.jobs.find((item) => item.id === jobId);
  if (!job) fail('JOB_NOT_FOUND', `Việc in demo không tồn tại: ${jobId}`);
  return job;
}

function assertOwnership(job: PrintJob, workshopId: string): void {
  if (job.workshopId !== workshopId) {
    fail('WORKSHOP_MISMATCH', 'Việc in này không thuộc xưởng đang đăng nhập.');
  }
}

function replay(
  state: MarketplaceMockState,
  key: string,
  kind: MockIdempotencyKind,
  fingerprint: string
): string | null {
  const record = state.idempotency[key];
  if (!record) return null;
  if (record.kind !== kind || record.fingerprint !== fingerprint) {
    fail(
      'IDEMPOTENCY_CONFLICT',
      `xung đột idempotencyKey "${key}": payload khác với lần ghi trước.`
    );
  }
  return record.recordId;
}

function remember(
  state: MarketplaceMockState,
  key: string,
  kind: MockIdempotencyKind,
  recordId: string,
  fingerprint: string
): MarketplaceMockState {
  return {
    ...state,
    idempotency: { ...state.idempotency, [key]: { kind, recordId, fingerprint } },
  };
}

function paymentGate(
  state: MarketplaceMockState,
  job: PrintJob
): { paid: boolean; reason: string | null } {
  if (!job.orderId) {
    return { paid: false, reason: 'Việc in chưa gắn đơn hàng nên chưa xác thực được thanh toán.' };
  }
  const order = state.orders.find((item) => item.id === job.orderId);
  if (!order) {
    return { paid: false, reason: 'Đơn của việc in không có trong dữ liệu demo.' };
  }
  if (order.status === 'cancelled' || order.payment.status === 'refunded') {
    return { paid: false, reason: 'Đơn của việc in đã huỷ hoặc hoàn tiền — không sản xuất tiếp.' };
  }
  if (order.payment.isPaid !== true || order.payment.status !== 'paid') {
    return { paid: false, reason: 'Đơn in chưa thanh toán — chưa chuyển nấc.' };
  }
  return { paid: true, reason: null };
}

function quoteGate(
  state: MarketplaceMockState,
  job: PrintJob
): { accepted: boolean; reason: string | null } {
  if (!job.acceptedQuoteId) {
    return { accepted: false, reason: 'Chưa có báo giá được khách chấp nhận.' };
  }
  const quote = state.quotes.find((item) => item.id === job.acceptedQuoteId);
  if (!quote || quote.rfqId !== job.rfqId || quote.workshopId !== job.workshopId) {
    return { accepted: false, reason: 'Báo giá đã chấp nhận không khớp RFQ/xưởng của việc in.' };
  }
  if (quote.status !== 'accepted') {
    return { accepted: false, reason: 'Báo giá của việc in chưa ở trạng thái được chấp nhận.' };
  }
  return { accepted: true, reason: null };
}

/** Cổng chuyển nấc: paid + acceptedQuote + fileVerified. */
export function mockJobGate(state: MarketplaceMockState, job: PrintJob): MockJobGate {
  const payment = paymentGate(state, job);
  const quote = quoteGate(state, job);
  const fileVerified = job.fileVerified === true;
  const blockers: MockGateBlocker[] = [];
  const reasons: string[] = [];
  if (!payment.paid) {
    blockers.push('payment');
    if (payment.reason) reasons.push(payment.reason);
  }
  if (!quote.accepted) {
    blockers.push('quote');
    if (quote.reason) reasons.push(quote.reason);
  }
  if (!fileVerified) {
    blockers.push('file');
    reasons.push('Tệp in chưa được xác minh.');
  }
  return {
    ready: blockers.length === 0,
    paid: payment.paid,
    quoteAccepted: quote.accepted,
    fileVerified,
    blockers,
    reasons,
  };
}

/**
 * Xác minh METADATA tệp in cho demo (không mở/tải tệp thật). Đây là thao tác duy nhất
 * bật `fileVerified`; không tự chuyển nấc.
 */
export function markMockFileVerified(
  state: MarketplaceMockState,
  jobId: string,
  input: MockJobActionInput,
  _now: string
): MockQcMutation<PrintJob> {
  const key = normalizeKey(input.idempotencyKey);
  const workshopId = requireText(input.workshopId, 'INVALID_INPUT', 'Cần workshopId demo.');
  const job = findJob(state, jobId);
  assertOwnership(job, workshopId);
  const fingerprint = JSON.stringify(['mock-job-verify-file', jobId, workshopId]);
  const replayId = replay(state, key, 'qc', fingerprint);
  if (replayId) return { state, value: findJob(state, replayId) };

  if (job.status === 'cancelled' || job.status === 'shipped') {
    fail('JOB_STATE', 'Việc in đã huỷ hoặc đã giao — không xác minh tệp.');
  }
  if (job.fileVerified) return { state, value: job };

  const nextJob: PrintJob = { ...job, fileVerified: true };
  return {
    state: remember(
      { ...state, jobs: state.jobs.map((item) => (item.id === job.id ? nextJob : item)) },
      key,
      'qc',
      job.id,
      fingerprint
    ),
    value: nextJob,
  };
}

/**
 * Tiến MỘT nấc khi cổng mở. Không lùi/nhảy nấc; nấc 3 = QC, sau đó dùng `shipMockJob`.
 * Idempotent theo key (cùng key không tiến thêm lần nữa).
 */
export function advanceMockJobStage(
  state: MarketplaceMockState,
  jobId: string,
  input: MockJobActionInput,
  now: string
): MockQcMutation<PrintJob> {
  const key = normalizeKey(input.idempotencyKey);
  const workshopId = requireText(input.workshopId, 'INVALID_INPUT', 'Cần workshopId demo.');
  const job = findJob(state, jobId);
  assertOwnership(job, workshopId);
  const fingerprint = JSON.stringify(['mock-job-advance', jobId, workshopId]);
  const replayId = replay(state, key, 'qc', fingerprint);
  if (replayId) return { state, value: findJob(state, replayId) };

  if (job.status === 'cancelled') fail('JOB_STATE', 'Việc in demo đã huỷ — không chuyển nấc.');
  if (job.status === 'shipped' || job.stageIndex >= QC_STAGE) {
    fail('JOB_STATE', 'Việc in đã tới nấc QC — dùng QC/giao hàng thay vì chuyển nấc.');
  }
  const gate = mockJobGate(state, job);
  if (!gate.ready) {
    fail('STAGE_GATE', `Chưa thể chuyển nấc: ${gate.reasons.join(' ')}`);
  }
  assertTime(now);

  const target = job.stageIndex + 1;
  const nextJob: PrintJob = {
    ...job,
    stageIndex: target,
    status: STAGE_STATUS[target] ?? job.status,
  };
  return {
    state: remember(
      { ...state, jobs: state.jobs.map((item) => (item.id === job.id ? nextJob : item)) },
      key,
      'qc',
      job.id,
      fingerprint
    ),
    value: nextJob,
  };
}

/** QC gần nhất của job theo `createdAt`; hoà thời điểm thì bản ghi sau thắng. */
export function latestQcForJob(state: MarketplaceMockState, jobId: string): QcRecord | null {
  let latest: QcRecord | null = null;
  for (const record of state.qcRecords) {
    if (record.jobId !== jobId) continue;
    if (!latest || Date.parse(record.createdAt) >= Date.parse(latest.createdAt)) {
      latest = record;
    }
  }
  return latest;
}

export function shipmentForJob(state: MarketplaceMockState, jobId: string): Shipment | null {
  return state.shipments.find((item) => item.jobId === jobId) ?? null;
}

/** Job của MỘT xưởng — xưởng B không thấy job của A. */
export function listWorkshopJobs(state: MarketplaceMockState, workshopId: string): PrintJob[] {
  const wid = typeof workshopId === 'string' ? workshopId.trim() : '';
  if (!wid) return [];
  return state.jobs.filter((job) => job.workshopId === wid);
}

/**
 * Lưu kết quả QC của job ĐANG ở nấc QC. `proofLabel` chỉ là nhãn văn bản — mock không
 * nhận/lưu ảnh hay tệp bằng chứng thật. Bản ghi mới không chuyển nấc; ship đọc bản gần nhất.
 */
export function saveMockQc(
  state: MarketplaceMockState,
  jobId: string,
  input: MockQcSaveInput,
  now: string
): MockQcMutation<QcRecord> {
  const key = normalizeKey(input.idempotencyKey);
  const workshopId = requireText(input.workshopId, 'INVALID_INPUT', 'QC demo cần workshopId.');
  const job = findJob(state, jobId);
  assertOwnership(job, workshopId);
  if (input.result !== 'pass' && input.result !== 'fail') {
    fail('INVALID_INPUT', 'QC demo chỉ nhận pass/fail.');
  }
  const result = input.result;
  const notes = requireText(input.notes, 'INVALID_INPUT', 'QC demo cần ghi chú.');
  const proofLabel = requireText(
    input.proofLabel,
    'INVALID_INPUT',
    'QC demo cần nhãn bằng chứng (chỉ văn bản, không phải ảnh).'
  );
  const actor = requireText(input.actor, 'INVALID_INPUT', 'QC demo cần actor.');
  const fingerprint = JSON.stringify([
    'mock-qc-save',
    jobId,
    workshopId,
    result,
    notes,
    proofLabel,
    actor,
  ]);
  const replayId = replay(state, key, 'qc', fingerprint);
  if (replayId) {
    const record = state.qcRecords.find((item) => item.id === replayId);
    if (!record) fail('JOB_STATE', `QC demo đã ghi nhưng thiếu bản ghi ${replayId}.`);
    return { state, value: record };
  }
  if (job.status === 'cancelled' || job.status === 'shipped') {
    fail('JOB_STATE', 'Việc in đã huỷ hoặc đã giao — không ghi QC.');
  }
  if (job.stageIndex !== QC_STAGE) {
    fail('JOB_STATE', 'Chỉ ghi QC khi việc in ở nấc QC (3).');
  }
  assertTime(now);

  const record: QcRecord = {
    id: `demo-qc-${hash8(key)}`,
    jobId,
    result,
    notes,
    proofLabel,
    actor,
    createdAt: now,
  };
  return {
    state: remember(
      { ...state, qcRecords: [...state.qcRecords, record] },
      key,
      'qc',
      record.id,
      fingerprint
    ),
    value: record,
  };
}

function isDemoTrackingCode(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const code = value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9-]{5,39}$/.test(code) && /[A-Za-z]/.test(code);
}

/**
 * Ghi nhận giao hàng khi job ở nấc QC và QC GẦN NHẤT đạt. Carrier/tracking do người dùng
 * nhập; không có giá trị mặc định, không sinh mã giả. Cùng key+payload trả lại shipment cũ.
 */
export function shipMockJob(
  state: MarketplaceMockState,
  jobId: string,
  input: MockShipInput,
  now: string
): MockQcMutation<Shipment> {
  const key = normalizeKey(input.idempotencyKey);
  const workshopId = requireText(input.workshopId, 'INVALID_INPUT', 'Giao hàng demo cần workshopId.');
  const job = findJob(state, jobId);
  assertOwnership(job, workshopId);
  const carrier = requireText(
    input.carrier,
    'INVALID_INPUT',
    'Giao hàng demo cần đơn vị vận chuyển do người dùng nhập.'
  );
  if (!isDemoTrackingCode(input.trackingCode)) {
    fail(
      'INVALID_INPUT',
      'Mã theo dõi demo phải 6–40 ký tự, có chữ cái (không nhận dãy số thuần).'
    );
  }
  const trackingCode = input.trackingCode.trim();
  const fingerprint = JSON.stringify(['mock-shipment', jobId, workshopId, carrier, trackingCode]);
  const replayId = replay(state, key, 'shipment', fingerprint);
  if (replayId) {
    const shipment = state.shipments.find((item) => item.id === replayId);
    if (!shipment) fail('JOB_STATE', `Vận chuyển demo đã ghi nhưng thiếu bản ghi ${replayId}.`);
    return { state, value: shipment };
  }
  if (job.status === 'cancelled') fail('JOB_STATE', 'Việc in demo đã huỷ — không giao hàng.');
  if (job.status === 'shipped' || shipmentForJob(state, jobId)) {
    fail('ALREADY_SHIPPED', 'Việc in đã ghi nhận vận chuyển — dùng đúng idempotencyKey để xem lại.');
  }
  if (job.stageIndex < QC_STAGE) {
    fail('JOB_STATE', 'Việc in chưa tới nấc QC — không ghi nhận giao hàng.');
  }
  const latestQc = latestQcForJob(state, jobId);
  if (!latestQc) {
    fail('QC_REQUIRED', 'Cần QC trước khi ghi nhận giao hàng.');
  }
  if (latestQc.result !== 'pass') {
    fail('QC_REJECTED', 'QC gần nhất chưa đạt — không ghi nhận giao hàng.');
  }
  assertTime(now);

  const shipment: Shipment = {
    id: `demo-ship-${hash8(key)}`,
    jobId,
    carrier,
    trackingCode,
    shippedAt: now,
  };
  const nextJob: PrintJob = {
    ...job,
    status: 'shipped',
    stageIndex: Math.max(job.stageIndex, SHIPPED_STAGE),
  };
  return {
    state: remember(
      {
        ...state,
        jobs: state.jobs.map((item) => (item.id === jobId ? nextJob : item)),
        shipments: [...state.shipments, shipment],
      },
      key,
      'shipment',
      shipment.id,
      fingerprint
    ),
    value: shipment,
  };
}
