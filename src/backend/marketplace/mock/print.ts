/**
 * Helper RFQ in 3D mock (Task M3-01).
 *
 * 100% thuần: không React, không Supabase/REST/Storage, không clock/random. Chỉ dựng
 * METADATA RFQ từ tệp đã parse trong `/quote`; KHÔNG upload tệp thật, KHÔNG tạo báo giá,
 * KHÔNG tạo đơn payable. Store mock (M0-02) vẫn là bên ghi state + idempotency.
 */
import type {
  MarketplaceMockState,
  PrintJob,
  PrintQuote,
  PrintQuoteInput,
  PrintRfq,
  PrintRfqInput,
} from '@/types/marketplaceMock';

/** Metadata tối thiểu của tệp đã parse — `AnalysisFile` của `/quote` thoả interface này. */
export interface MockRfqFile {
  fileName: string;
  /** `AnalysisFile.fileSize` là chuỗi đã format ("12.3 MB"); nhận thêm số byte trần. */
  fileSize: string | number;
  /** sha256 thật của tệp nếu bộ đọc đã băm — chỉ dùng làm metadata, không upload gì. */
  sha256Hash?: string;
}

const SIZE_UNITS: Record<string, number> = {
  B: 1,
  KB: 1024,
  MB: 1024 * 1024,
  GB: 1024 * 1024 * 1024,
};
const MIN_KEY_LENGTH = 6;
const MAX_KEY_LENGTH = 128;

/** FNV-1a 32-bit → 8 hex. Deterministic (không random, không clock). */
function hash8(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * "12.3 MB" → byte (làm tròn). Không đọc được ⇒ 0 để `buildMockRfqInput` từ chối.
 * shortcut: dung lượng RFQ demo đọc lại từ chuỗi đã format của `AnalysisFile` (lệch vài
 * byte lẻ); nâng cấp khi store cần đúng số byte gốc của tệp.
 */
export function parseMockFileSize(value: string | number): number {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value) : 0;
  const match = /^([\d.,]+)\s*(B|KB|MB|GB)$/i.exec(value.trim());
  if (!match) return 0;
  const amount = Number(match[1].replace(/,/g, '.'));
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * SIZE_UNITS[match[2].toUpperCase()]);
}

/** Khoá idempotency ổn định theo tệp: cùng `fileId` ⇒ cùng khoá (6–128 ký tự). */
export function mockRfqIdempotencyKey(fileId: string): string {
  const value = typeof fileId === 'string' ? fileId.trim() : '';
  if (!value) throw new Error('Tệp demo thiếu id để dựng khoá idempotency.');
  return `demo-rfq-${hash8(value)}${hash8(`vcube:${value}`)}`;
}

/** Checksum demo: ưu tiên sha256 thật đã có, không có ⇒ băm metadata tệp. */
function demoChecksum(file: MockRfqFile, fileSize: number): string {
  const sha = typeof file.sha256Hash === 'string' ? file.sha256Hash.trim() : '';
  if (/^[a-f0-9]{16,64}$/i.test(sha)) return `demo-${sha.slice(0, 32)}`;
  return `demo-${hash8(file.fileName)}${hash8(`${file.fileName}:${fileSize}`)}`;
}

function isDemoChecksum(value: string): boolean {
  return value.length >= 8 && value.length <= 128 && /[a-f]/i.test(value);
}

/**
 * Dựng `PrintRfqInput` cho store mock. Ném lỗi (message tiếng Việt) khi thiếu buyerId,
 * tên tệp, dung lượng ≤ 0, khoá idempotency sai độ dài hoặc checksum không hợp lệ.
 * KHÔNG nhận giá/tiền từ caller: RFQ chỉ là yêu cầu báo giá, chưa có giá.
 */
export function buildMockRfqInput(input: {
  buyerId: string;
  file: MockRfqFile;
  idempotencyKey: string;
  note?: string;
}): PrintRfqInput {
  const buyerId = typeof input.buyerId === 'string' ? input.buyerId.trim() : '';
  if (!buyerId) throw new Error('RFQ demo cần buyerId.');
  const fileName = typeof input.file?.fileName === 'string' ? input.file.fileName.trim() : '';
  if (!fileName) throw new Error('RFQ demo cần tên tệp đã parse.');
  const fileSize = parseMockFileSize(input.file.fileSize);
  if (!Number.isInteger(fileSize) || fileSize <= 0) {
    throw new Error('RFQ demo cần dung lượng tệp lớn hơn 0 byte.');
  }
  const checksum = demoChecksum(input.file, fileSize);
  if (!isDemoChecksum(checksum)) throw new Error('checksum demo không hợp lệ.');

  const key = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.trim() : '';
  if (key.length < MIN_KEY_LENGTH || key.length > MAX_KEY_LENGTH) {
    throw new Error('idempotencyKey demo phải dài 6–128 ký tự.');
  }

  const note = typeof input.note === 'string' && input.note.trim() ? input.note.trim() : undefined;
  return {
    buyerId,
    fileName,
    fileSize,
    checksum,
    idempotencyKey: key,
    ...(note ? { note } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Quote / accept / decline / reassign (Task M3-02)                    */
/* ------------------------------------------------------------------ */

/**
 * Lỗi có mã cho luồng báo giá in demo. UI bắt `MockPrintError` để hiện đúng lý do
 * (không đoán theo chuỗi message) và KHÔNG báo thành công khi reducer từ chối.
 */
export type MockPrintErrorCode =
  | 'INVALID_INPUT'
  | 'RFQ_NOT_FOUND'
  | 'RFQ_CLOSED'
  | 'QUOTE_NOT_FOUND'
  | 'QUOTE_NOT_ACTIVE'
  | 'QUOTE_EXPIRED'
  | 'WORKSHOP_MISMATCH'
  | 'WORKSHOP_SUSPENDED'
  | 'JOB_NOT_FOUND'
  | 'JOB_STATE'
  | 'IDEMPOTENCY_CONFLICT';

export class MockPrintError extends Error {
  readonly code: MockPrintErrorCode;

  constructor(code: MockPrintErrorCode, message: string) {
    super(message);
    this.name = 'MockPrintError';
    this.code = code;
  }
}

export function isMockPrintError(error: unknown): error is MockPrintError {
  return error instanceof MockPrintError;
}

export interface MockPrintMutation<T> {
  state: MarketplaceMockState;
  value: T;
}

export interface MockQuoteInput extends PrintQuoteInput {
  /** `true` = xưởng đang tạm ngưng: KHÔNG báo giá mới, KHÔNG nhận việc. */
  suspended?: boolean;
}

export interface MockDeclineQuoteInput {
  workshopId: string;
  reason: string;
  idempotencyKey: string;
  suspended?: boolean;
}

export interface MockAcceptJobInput {
  workshopId: string;
  idempotencyKey: string;
  suspended?: boolean;
}

export interface MockReassignJobInput {
  fromWorkshopId: string;
  toWorkshopId: string;
  /** Lý do trả việc — chỉ để UI hiển thị, không lưu vào PrintJob (schema M3-03). */
  reason?: string;
  idempotencyKey: string;
}

export interface MockDeclineResult {
  quote: PrintQuote;
  reason: string;
}

/** Một dòng hàng đợi RFQ của CHÍNH xưởng đang xem — không lộ báo giá xưởng khác. */
export interface WorkshopRfqRow {
  rfq: PrintRfq;
  /** Báo giá phiên bản cao nhất của chính xưởng này (kể cả đã bị thay thế). */
  quote: PrintQuote | null;
  quoteExpired: boolean;
  job: PrintJob | null;
  /** RFQ còn cho phép gửi báo giá (kể cả N+1 khi bản cũ hết hạn). */
  openForQuote: boolean;
}

function fail(code: MockPrintErrorCode, message: string): never {
  throw new MockPrintError(code, message);
}

function requireText(value: unknown, code: MockPrintErrorCode, message: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(code, message);
  return value.trim();
}

function normalizeKey(value: unknown): string {
  const key = requireText(value, 'INVALID_INPUT', 'idempotencyKey demo không được rỗng.');
  if (key.length < 6 || key.length > 128) {
    fail('INVALID_INPUT', 'idempotencyKey demo phải dài 6–128 ký tự.');
  }
  return key;
}

/**
 * Ghi nhớ kết quả theo idempotencyKey. Dùng kind `quote` của store M0 vì `MockIdempotencyKind`
 * chưa có kind riêng cho vòng đời báo giá/việc in (không sửa type ngoài ownership M3-02).
 */
function rememberQuoteAction(
  state: MarketplaceMockState,
  key: string,
  recordId: string,
  fingerprint: string
): MarketplaceMockState {
  return {
    ...state,
    idempotency: { ...state.idempotency, [key]: { kind: 'quote', recordId, fingerprint } },
  };
}

function replayQuoteAction(
  state: MarketplaceMockState,
  key: string,
  fingerprint: string
): string | null {
  const record = state.idempotency[key];
  if (!record) return null;
  if (record.kind !== 'quote' || record.fingerprint !== fingerprint) {
    fail(
      'IDEMPOTENCY_CONFLICT',
      `xung đột idempotencyKey "${key}": payload khác với lần ghi trước.`
    );
  }
  return record.recordId;
}

function findRfq(state: MarketplaceMockState, rfqId: string): PrintRfq {
  const rfq = state.rfqs.find((item) => item.id === rfqId);
  if (!rfq) fail('RFQ_NOT_FOUND', `RFQ demo không tồn tại: ${rfqId}`);
  return rfq;
}

function findQuote(state: MarketplaceMockState, rfqId: string, quoteId: string): PrintQuote {
  const quote = state.quotes.find((item) => item.id === quoteId);
  if (!quote || quote.rfqId !== rfqId) {
    fail('QUOTE_NOT_FOUND', `Báo giá demo không thuộc RFQ ${rfqId}: ${quoteId}`);
  }
  return quote;
}

function findJob(state: MarketplaceMockState, jobId: string): PrintJob {
  const job = state.jobs.find((item) => item.id === jobId);
  if (!job) fail('JOB_NOT_FOUND', `Job in demo không tồn tại: ${jobId}`);
  return job;
}

/** Báo giá `active` đã quá `expiresAt` tại thời điểm `now`. */
export function isQuoteExpired(quote: PrintQuote, now: string): boolean {
  if (quote.status !== 'active') return false;
  return Date.parse(now) > Date.parse(quote.expiresAt);
}

function assertFutureExpiry(expiresAt: string, now: string): void {
  if (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.parse(now)) {
    fail('QUOTE_EXPIRED', 'Báo giá demo đã hết hạn: expiresAt phải sau thời điểm hiện tại.');
  }
}

/**
 * Báo giá phiên bản N+1. Bản `active` trước đó của CÙNG RFQ (mọi xưởng) chuyển `superseded`;
 * RFQ `submitted|quoted` → `quoted`. Idempotent theo `idempotencyKey` + payload.
 */
export function quoteRfq(
  state: MarketplaceMockState,
  rfqId: string,
  input: MockQuoteInput,
  now: string
): MockPrintMutation<PrintQuote> {
  const key = normalizeKey(input.idempotencyKey);
  const workshopId = requireText(input.workshopId, 'INVALID_INPUT', 'Báo giá demo cần workshopId.');
  const unitPrice = input.unitPrice;
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    fail('INVALID_INPUT', 'Đơn giá báo giá demo phải là số dương.');
  }
  if (!Number.isInteger(input.etaDays) || input.etaDays < 1 || input.etaDays > 365) {
    fail('INVALID_INPUT', 'ETA báo giá demo phải là số ngày nguyên 1–365.');
  }
  const expiresAt = requireText(input.expiresAt, 'INVALID_INPUT', 'Báo giá demo cần expiresAt.');

  const fingerprint = JSON.stringify([
    'print-quote',
    rfqId,
    workshopId,
    unitPrice,
    input.etaDays,
    expiresAt,
  ]);
  const replayId = replayQuoteAction(state, key, fingerprint);
  if (replayId) {
    const existing = state.quotes.find((item) => item.id === replayId);
    if (!existing) fail('QUOTE_NOT_FOUND', `Báo giá demo đã ghi nhưng thiếu bản ghi ${replayId}.`);
    return { state, value: existing };
  }

  if (input.suspended) {
    fail('WORKSHOP_SUSPENDED', 'Xưởng in đang tạm ngưng — không báo giá mới cho tới khi mở lại.');
  }
  const rfq = findRfq(state, rfqId);
  if (rfq.status !== 'submitted' && rfq.status !== 'quoted') {
    fail('RFQ_CLOSED', `RFQ demo đang "${rfq.status}" — không tạo báo giá mới.`);
  }
  assertFutureExpiry(expiresAt, now);

  const version =
    state.quotes
      .filter((item) => item.rfqId === rfqId)
      .reduce((max, item) => Math.max(max, item.version), 0) + 1;
  const quote: PrintQuote = {
    id: `demo-quote-${hash8(key)}`,
    rfqId,
    workshopId,
    version,
    unitPrice,
    // shortcut: RFQ demo chưa có số lượng chi tiết → totalPrice = unitPrice; store thật ở phase D.
    totalPrice: unitPrice,
    etaDays: input.etaDays,
    expiresAt,
    status: 'active',
  };
  const next = rememberQuoteAction(
    {
      ...state,
      quotes: [
        ...state.quotes.map((item) =>
          item.rfqId === rfqId && item.status === 'active'
            ? { ...item, status: 'superseded' as const }
            : item
        ),
        quote,
      ],
      rfqs: state.rfqs.map((item) =>
        item.id === rfqId ? { ...item, status: 'quoted' as const } : item
      ),
    },
    key,
    quote.id,
    fingerprint
  );
  return { state: next, value: quote };
}

/**
 * Khách chấp nhận ĐÚNG một phiên bản báo giá. Bản `superseded|declined` bị từ chối;
 * bản quá hạn bị từ chối. Chấp nhận xong tạo job `queued` nếu RFQ chưa có job.
 */
export function acceptMockQuote(
  state: MarketplaceMockState,
  rfqId: string,
  quoteId: string,
  input: { idempotencyKey: string },
  now: string
): MockPrintMutation<PrintQuote> {
  const key = normalizeKey(input.idempotencyKey);
  const fingerprint = JSON.stringify(['print-quote-accept', rfqId, quoteId]);
  const replayId = replayQuoteAction(state, key, fingerprint);
  if (replayId) {
    const existing = state.quotes.find((item) => item.id === replayId);
    if (!existing) fail('QUOTE_NOT_FOUND', `Báo giá demo đã ghi nhưng thiếu bản ghi ${replayId}.`);
    return { state, value: existing };
  }

  const rfq = findRfq(state, rfqId);
  const quote = findQuote(state, rfqId, quoteId);
  if (rfq.status === 'declined' || rfq.status === 'expired') {
    fail('RFQ_CLOSED', `RFQ demo đang "${rfq.status}" — không chấp nhận báo giá.`);
  }
  if (quote.status === 'accepted') return { state, value: quote };
  if (quote.status !== 'active') {
    fail('QUOTE_NOT_ACTIVE', 'Báo giá không còn hiệu lực (đã bị thay thế hoặc bị từ chối).');
  }
  if (isQuoteExpired(quote, now)) {
    fail('QUOTE_EXPIRED', 'Báo giá đã hết hạn — không chấp nhận được.');
  }

  const accepted: PrintQuote = { ...quote, status: 'accepted' };
  const existingJob =
    state.jobs.find((item) => item.rfqId === rfqId && item.workshopId === quote.workshopId) ?? null;
  const job: PrintJob = existingJob
    ? { ...existingJob, acceptedQuoteId: quote.id }
    : {
        id: `demo-job-${hash8(`accept:${rfqId}:${quote.id}`)}`,
        rfqId,
        workshopId: quote.workshopId,
        status: 'queued',
        stageIndex: 0,
        acceptedQuoteId: quote.id,
        fileVerified: false,
      };
  const next = rememberQuoteAction(
    {
      ...state,
      quotes: state.quotes.map((item) => {
        if (item.id === accepted.id) return accepted;
        if (item.rfqId === rfqId && item.status === 'active') {
          return { ...item, status: 'superseded' as const };
        }
        return item;
      }),
      rfqs: state.rfqs.map((item) =>
        item.id === rfqId ? { ...item, status: 'accepted' as const } : item
      ),
      jobs: existingJob
        ? state.jobs.map((item) => (item.id === existingJob.id ? job : item))
        : [...state.jobs, job],
    },
    key,
    accepted.id,
    fingerprint
  );
  return { state: next, value: accepted };
}

/**
 * Xưởng từ chối báo giá CỦA MÌNH kèm lý do; RFQ → `declined`. Lý do bắt buộc (typed error)
 * và được trả về cho UI; KHÔNG lưu vào `PrintQuote` vì bảng chưa có cột lý do (phase D).
 */
export function declineQuote(
  state: MarketplaceMockState,
  rfqId: string,
  quoteId: string,
  input: MockDeclineQuoteInput,
  _now: string
): MockPrintMutation<MockDeclineResult> {
  const key = normalizeKey(input.idempotencyKey);
  const workshopId = requireText(input.workshopId, 'INVALID_INPUT', 'Từ chối demo cần workshopId.');
  const reason = requireText(input.reason, 'INVALID_INPUT', 'Cần lý do từ chối báo giá demo.');
  const fingerprint = JSON.stringify(['print-quote-decline', rfqId, quoteId, workshopId, reason]);
  const replayId = replayQuoteAction(state, key, fingerprint);
  if (replayId) {
    const existing = state.quotes.find((item) => item.id === replayId);
    if (!existing) fail('QUOTE_NOT_FOUND', `Báo giá demo đã ghi nhưng thiếu bản ghi ${replayId}.`);
    return { state, value: { quote: existing, reason } };
  }

  findRfq(state, rfqId);
  const quote = findQuote(state, rfqId, quoteId);
  if (quote.workshopId !== workshopId) {
    fail('WORKSHOP_MISMATCH', 'Chỉ xưởng đã gửi báo giá mới được từ chối báo giá đó.');
  }
  if (quote.status === 'declined') return { state, value: { quote, reason } };
  if (quote.status !== 'active') {
    fail('QUOTE_NOT_ACTIVE', 'Báo giá đã bị thay thế/bị chấp nhận — không từ chối được.');
  }

  const declined: PrintQuote = { ...quote, status: 'declined' };
  const next = rememberQuoteAction(
    {
      ...state,
      quotes: state.quotes.map((item) => (item.id === declined.id ? declined : item)),
      rfqs: state.rfqs.map((item) =>
        item.id === rfqId ? { ...item, status: 'declined' as const } : item
      ),
    },
    key,
    declined.id,
    fingerprint
  );
  return { state: next, value: { quote: declined, reason } };
}

/**
 * Xưởng nhận việc in đã có báo giá được chấp nhận. Chỉ job `queued` CỦA CHÍNH xưởng;
 * xưởng tạm ngưng không nhận việc. Trả về job đã `accepted` ở nấc 1.
 */
export function acceptMockJob(
  state: MarketplaceMockState,
  jobId: string,
  input: MockAcceptJobInput,
  _now: string
): MockPrintMutation<PrintJob> {
  const key = normalizeKey(input.idempotencyKey);
  const workshopId = requireText(input.workshopId, 'INVALID_INPUT', 'Nhận việc demo cần workshopId.');
  const fingerprint = JSON.stringify(['print-job-accept', jobId, workshopId]);
  const replayId = replayQuoteAction(state, key, fingerprint);
  if (replayId) {
    const existing = state.jobs.find((item) => item.id === replayId);
    if (!existing) fail('JOB_NOT_FOUND', `Job demo đã ghi nhưng thiếu bản ghi ${replayId}.`);
    return { state, value: existing };
  }

  const job = findJob(state, jobId);
  if (job.workshopId !== workshopId) {
    fail('WORKSHOP_MISMATCH', 'Việc in này không thuộc xưởng đang đăng nhập.');
  }
  if (input.suspended) {
    fail('WORKSHOP_SUSPENDED', 'Xưởng in đang tạm ngưng — không nhận việc mới.');
  }
  if (job.status === 'accepted') return { state, value: job };
  if (job.status !== 'queued') {
    fail('JOB_STATE', `Việc in đang "${job.status}" — chỉ nhận việc khi còn ở hàng đợi.`);
  }
  if (!job.acceptedQuoteId) {
    fail('JOB_STATE', 'Việc in chưa gắn báo giá được chấp nhận — không nhận việc.');
  }
  const quote = state.quotes.find((item) => item.id === job.acceptedQuoteId);
  if (!quote || quote.status !== 'accepted') {
    fail('JOB_STATE', 'Báo giá của việc in chưa được chấp nhận — không nhận việc.');
  }

  const accepted: PrintJob = { ...job, status: 'accepted', stageIndex: Math.max(job.stageIndex, 1) };
  const next = rememberQuoteAction(
    { ...state, jobs: state.jobs.map((item) => (item.id === jobId ? accepted : item)) },
    key,
    accepted.id,
    fingerprint
  );
  return { state: next, value: accepted };
}

/**
 * Trả/chuyển việc in sang xưởng khác trước khi bắt đầu in (stage 0–1). Chỉ xưởng đang giữ
 * job được chuyển; job về `queued` nấc 0 ở xưởng đích. Xưởng tạm ngưng vẫn được trả việc.
 */
export function reassignMockJob(
  state: MarketplaceMockState,
  jobId: string,
  input: MockReassignJobInput,
  _now: string
): MockPrintMutation<PrintJob> {
  const key = normalizeKey(input.idempotencyKey);
  const fromWorkshopId = requireText(
    input.fromWorkshopId,
    'INVALID_INPUT',
    'Chuyển việc demo cần xưởng nguồn.'
  );
  const toWorkshopId = requireText(
    input.toWorkshopId,
    'INVALID_INPUT',
    'Chuyển việc demo cần xưởng đích.'
  );
  if (fromWorkshopId === toWorkshopId) {
    fail('WORKSHOP_MISMATCH', 'Xưởng đích phải khác xưởng đang giữ việc.');
  }
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  const fingerprint = JSON.stringify([
    'print-job-reassign',
    jobId,
    fromWorkshopId,
    toWorkshopId,
    reason,
  ]);
  const replayId = replayQuoteAction(state, key, fingerprint);
  if (replayId) {
    const existing = state.jobs.find((item) => item.id === replayId);
    if (!existing) fail('JOB_NOT_FOUND', `Job demo đã ghi nhưng thiếu bản ghi ${replayId}.`);
    return { state, value: existing };
  }

  const job = findJob(state, jobId);
  if (job.workshopId !== fromWorkshopId) {
    fail('WORKSHOP_MISMATCH', 'Việc in này không thuộc xưởng đang giữ.');
  }
  if (job.status === 'cancelled' || job.status === 'shipped' || job.status === 'printing' || job.status === 'qc') {
    fail('JOB_STATE', 'Việc in đã bắt đầu/đã xong — không chuyển xưởng được.');
  }
  if (job.stageIndex > 1) {
    fail('JOB_STATE', 'Việc in đã qua nấc nhận việc — không chuyển xưởng được.');
  }

  const moved: PrintJob = {
    ...job,
    workshopId: toWorkshopId,
    status: 'queued',
    stageIndex: 0,
    // Xưởng mới phải tự xác minh tệp — không kế thừa xác minh của xưởng cũ.
    fileVerified: false,
  };
  const next = rememberQuoteAction(
    { ...state, jobs: state.jobs.map((item) => (item.id === jobId ? moved : item)) },
    key,
    moved.id,
    fingerprint
  );
  return { state: next, value: moved };
}

/**
 * Hàng đợi RFQ/job của MỘT xưởng. Không trả báo giá của xưởng khác; RFQ đã được xưởng
 * khác nhận/chấp nhận không xuất hiện. RFQ `submitted|quoted` còn mở để gửi báo giá.
 */
export function listWorkshopRfqRows(
  state: MarketplaceMockState,
  workshopId: string,
  now: string
): WorkshopRfqRow[] {
  const wid = typeof workshopId === 'string' ? workshopId.trim() : '';
  if (!wid) return [];

  const rows: WorkshopRfqRow[] = [];
  for (const rfq of state.rfqs) {
    const quote = state.quotes
      .filter((item) => item.rfqId === rfq.id && item.workshopId === wid)
      .reduce<PrintQuote | null>(
        (latest, item) => (!latest || item.version > latest.version ? item : latest),
        null
      );
    const job =
      state.jobs.find((item) => item.rfqId === rfq.id && item.workshopId === wid) ?? null;
    const openForQuote = rfq.status === 'submitted' || rfq.status === 'quoted';
    if (!quote && !job && !openForQuote) continue;
    // Chỉ ẩn khi xưởng này chưa từng dính tới RFQ: báo giá xưởng khác là dữ liệu của họ.
    const otherActiveQuote = state.quotes.some(
      (item) =>
        item.rfqId === rfq.id &&
        item.workshopId !== wid &&
        item.status === 'active' &&
        !isQuoteExpired(item, now)
    );
    if (!quote && !job && otherActiveQuote) continue;
    rows.push({
      rfq,
      quote,
      quoteExpired: quote ? isQuoteExpired(quote, now) : false,
      job,
      openForQuote,
    });
  }
  return rows.sort((a, b) => Date.parse(b.rfq.createdAt) - Date.parse(a.rfq.createdAt));
}

