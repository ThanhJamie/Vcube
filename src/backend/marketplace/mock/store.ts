/**
 * Store + pure reducer cho mock marketplace (Task M0-02).
 *
 * 100% thuần: không React, không đọc env, không sessionStorage ở module scope.
 * Storage/clock/idempotency key được bơm từ ngoài (test dùng Map; `index.ts` dùng sessionStorage).
 * Data-honesty: đơn mới không có isPaid/paidDate; refund thu hồi entitlement; ship cần QC pass.
 */
import type { Order } from '@/types';
import type {
  DesignerSale,
  LedgerEntry,
  LedgerFilter,
  MarketplaceMockState,
  MockEntitlement,
  MockIdempotencyKind,
  MockLicense,
  PrintJob,
  PrintJobStatus,
  PrintQuote,
  PrintQuoteInput,
  PrintRfq,
  PrintRfqInput,
  QcInput,
  QcRecord,
  ShipInput,
  Shipment,
} from '@/types/marketplaceMock';
import {
  actorForRole,
  createMockSeed,
  DEMO_ASSET_VERSION,
  DEMO_MAX_DOWNLOADS,
} from './fixtures';

export type { MarketplaceMockState } from '@/types/marketplaceMock';

export const MOCK_STATE_SCHEMA_VERSION = 2;
export const MOCK_STATE_STORAGE_KEY = 'vcube_mock_marketplace_v1';

/** Tối thiểu của Web Storage — app dùng sessionStorage (per-tab). shortcut: đa tab cần BroadcastChannel (ngoài M0). */
export interface MockStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface MutationResult<T> {
  state: MarketplaceMockState;
  value: T;
}

export interface CreateDigitalOrderInput {
  productId: string;
  quantity: number;
  buyerId: string;
  idempotencyKey: string;
}

export interface PostLedgerInput {
  orderId: string;
  party: LedgerEntry['party'];
  kind: LedgerEntry['kind'];
  amount: number;
  status?: LedgerEntry['status'];
  idempotencyKey: string;
}

/* Persistence */

export function isMockState(value: unknown): value is MarketplaceMockState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<MarketplaceMockState>;
  const arrays = ['products', 'pendingProducts', 'actors', 'orders', 'entitlements', 'rfqs', 'quotes', 'jobs', 'qcRecords', 'shipments', 'ledger'] as const;
  if (candidate.schemaVersion !== MOCK_STATE_SCHEMA_VERSION) return false;
  if (!arrays.every((key) => Array.isArray(candidate[key]))) return false;
  return (
    !!candidate.idempotency &&
    typeof candidate.idempotency === 'object' &&
    !!candidate.orderBuyer &&
    typeof candidate.orderBuyer === 'object' &&
    !!candidate.royaltyPercentByDesigner &&
    typeof candidate.royaltyPercentByDesigner === 'object'
  );
}

export function createSeedState(): MarketplaceMockState {
  return createMockSeed();
}

function readRaw(storage: MockStorage | null): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(MOCK_STATE_STORAGE_KEY);
  } catch {
    /* ignore: private mode/SSR chặn storage — chạy in-memory */
    return null;
  }
}

/**
 * Đọc state từ storage; JSON hỏng hoặc schema lạ ⇒ reseed (ghi lại seed).
 * Reset KHÔNG dùng hàm này để có thể xoá key sạch.
 */
export function loadMockState(storage: MockStorage | null = null): MarketplaceMockState {
  const raw = readRaw(storage);
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isMockState(parsed)) return parsed;
    } catch {
      /* ignore: JSON hỏng ⇒ reseed bên dưới */
    }
  }
  const seed = createSeedState();
  saveMockState(seed, storage);
  return seed;
}

export function saveMockState(state: MarketplaceMockState, storage: MockStorage | null = null): void {
  if (!storage) return;
  try {
    storage.setItem(MOCK_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore: quota/private mode — state trong bộ nhớ vẫn dùng được cho tab này */
  }
}

/** Reset chỉ xoá key mock; lần đọc sau sẽ seed lại. Không đụng key khác của app. */
export function resetMockState(storage: MockStorage | null = null): MarketplaceMockState {
  if (storage) {
    try {
      storage.removeItem(MOCK_STATE_STORAGE_KEY);
    } catch {
      /* ignore: storage bị chặn — vẫn trả seed mới */
    }
  }
  return createSeedState();
}

/* Nội bộ: hash/idempotency/ledger */

/** FNV-1a 32-bit → 8 hex. Deterministic (không random, không clock). */
function hash8(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function requireText(value: unknown, message: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(message);
  return value.trim();
}

function normalizeKey(value: unknown): string {
  const key = requireText(value, 'idempotencyKey demo không được rỗng.');
  if (key.length < 6 || key.length > 128) {
    throw new Error('idempotencyKey demo phải dài 6–128 ký tự.');
  }
  return key;
}

function replayId(
  state: MarketplaceMockState,
  key: string,
  kind: MockIdempotencyKind,
  fingerprint: string
): string | null {
  const record = state.idempotency[key];
  if (!record) return null;
  if (record.kind !== kind || record.fingerprint !== fingerprint) {
    throw new Error(`xung đột idempotencyKey "${key}": payload khác với lần ghi trước.`);
  }
  return record.recordId;
}

function remember(state: MarketplaceMockState, key: string, kind: MockIdempotencyKind, recordId: string, fingerprint: string): MarketplaceMockState {
  return { ...state, idempotency: { ...state.idempotency, [key]: { kind, recordId, fingerprint } } };
}

function findOrder(state: MarketplaceMockState, orderId: string): Order {
  const order = state.orders.find((item) => item.id === orderId);
  if (!order) throw new Error(`Đơn demo không tồn tại: ${orderId}`);
  return order;
}

function replaceOrder(state: MarketplaceMockState, order: Order): MarketplaceMockState {
  return { ...state, orders: state.orders.map((item) => (item.id === order.id ? order : item)) };
}

function asMockLicense(value: unknown): MockLicense {
  return value === 'Commercial' || value === 'Exclusive' ? value : 'Personal';
}

function assetIdFor(productId: string): string {
  return `demo-asset-${productId}`;
}

function ledgerEntry(state: MarketplaceMockState, input: PostLedgerInput, now: string): { entry: LedgerEntry; fingerprint: string } {
  const key = normalizeKey(input.idempotencyKey);
  const payload = {
    orderId: requireText(input.orderId, 'Ledger cần orderId demo.'),
    party: input.party,
    kind: input.kind,
    amount: input.amount,
    status: input.status ?? 'posted',
  };
  if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
    throw new Error('Số tiền ledger demo phải là số dương.');
  }
  const fingerprint = JSON.stringify(['ledger', payload]);
  const existing = replayId(state, key, 'ledger', fingerprint);
  if (existing) {
    const entry = state.ledger.find((item) => item.id === existing);
    if (!entry) throw new Error(`Ledger demo đã ghi nhưng thiếu bản ghi ${existing}.`);
    return { entry, fingerprint };
  }
  return {
    entry: {
      id: `demo-ledger-${hash8(key)}`,
      orderId: payload.orderId,
      party: payload.party,
      kind: payload.kind,
      amount: payload.amount,
      status: payload.status === 'pending' ? 'pending' : 'posted',
      idempotencyKey: key,
      createdAt: now,
    },
    fingerprint,
  };
}

/** Append-only ledger, idempotent theo `idempotencyKey`. */
export function postLedger(
  state: MarketplaceMockState,
  input: PostLedgerInput,
  now: string
): MutationResult<LedgerEntry> {
  const { entry, fingerprint } = ledgerEntry(state, input, now);
  if (state.ledger.some((item) => item.id === entry.id)) return { state, value: entry };
  const stateWithEntry = { ...state, ledger: [...state.ledger, entry] };
  return {
    state: remember(stateWithEntry, entry.idempotencyKey, 'ledger', entry.id, fingerprint),
    value: entry,
  };
}

/* Reducer: đơn digital */

export function createDigitalOrder(
  state: MarketplaceMockState,
  input: CreateDigitalOrderInput,
  now: string
): MutationResult<Order> {
  const key = normalizeKey(input.idempotencyKey);
  const buyerId = requireText(input.buyerId, 'Đơn demo cần buyerId.');
  const quantity = input.quantity;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    throw new Error('Số lượng phải là số nguyên từ 1 đến 99.');
  }
  const fingerprint = JSON.stringify(['digital-order', buyerId, input.productId, quantity]);
  const existing = replayId(state, key, 'digital-order', fingerprint);
  if (existing) {
    const order = findOrder(state, existing);
    return { state, value: order };
  }

  const product = state.products.find((item) => item.id === input.productId);
  if (!product) throw new Error(`Sản phẩm demo không tồn tại: ${input.productId}`);
  if (!(product.priceDigital > 0)) {
    throw new Error('Chỉ đặt được sản phẩm số (priceDigital > 0) bằng luồng digital demo.');
  }

  const orderId = `demo-ord-${hash8(key)}`;
  const lineTotal = product.priceDigital * quantity;
  const item: Order['items'][number] = {
    id: `demo-line-${hash8(orderId + product.id)}`,
    name: product.name,
    designer: product.designer,
    designerId: product.designerId ?? null,
    type: 'digital',
    image: product.images[0] ?? '',
    price: product.priceDigital,
    quantity,
    productId: product.id,
    license: product.licenseType,
    version: DEMO_ASSET_VERSION,
  };
  const order: Order = {
    id: orderId,
    orderNumber: `DEMO-DH-${hash8(key).toUpperCase()}`,
    date: now,
    estimatedDelivery: '',
    status: 'pending_payment',
    statusStageIndex: 0,
    layerProgress: null,
    timeRemaining: null,
    customerType: 'registered',
    assignedWorkshopId: null,
    items: [item],
    shippingAddress: { fullName: '', phone: '', address: '', city: '', district: '' },
    carrier: { name: '', trackingCode: '' },
    payment: {
      method: '',
      paidDate: '',
      subtotalPhysical: 0,
      subtotalDigital: lineTotal,
      shippingFee: 0,
      discount: 0,
      tax: 0,
      total: lineTotal,
      status: 'unpaid',
    },
  };

  const next = remember(
    {
      ...state,
      orders: [...state.orders, order],
      orderBuyer: { ...state.orderBuyer, [order.id]: buyerId },
    },
    key,
    'digital-order',
    order.id,
    fingerprint
  );
  return { state: next, value: order };
}

/* Reducer: thanh toán/hoàn tiền */

export function confirmPayment(
  state: MarketplaceMockState,
  orderId: string,
  now: string
): MutationResult<Order> {
  const order = findOrder(state, orderId);
  if (order.payment.status === 'refunded' || order.status === 'cancelled') {
    throw new Error('Đơn đã huỷ/hoàn tiền — không xác nhận thanh toán lại.');
  }
  if (order.payment.isPaid === true) return { state, value: order };

  const paid: Order = {
    ...order,
    status: order.status === 'pending_payment' ? 'processing' : order.status,
    statusStageIndex: Math.max(order.statusStageIndex ?? 0, 1),
    payment: { ...order.payment, method: order.payment.method || 'demo', isPaid: true, paidDate: now, status: 'paid' },
  };
  const buyerId = state.orderBuyer[order.id] ?? actorForRole('buyer').id;
  const known = new Set(state.entitlements.filter((item) => item.orderId === order.id).map((item) => item.assetId));
  const created: MockEntitlement[] = [];
  for (const item of paid.items) {
    if (item.type !== 'digital' || !item.productId) continue;
    const assetId = assetIdFor(item.productId);
    if (known.has(assetId)) continue;
    known.add(assetId);
    created.push({
      id: `demo-ent-${hash8(order.id + assetId)}`,
      orderId: order.id,
      buyerId,
      productId: item.productId,
      assetId,
      license: asMockLicense(item.license),
      version: item.version ?? DEMO_ASSET_VERSION,
      maxDownloads: DEMO_MAX_DOWNLOADS,
      downloadsCount: 0,
      revokedAt: null,
      createdAt: now,
    });
  }

  let next: MarketplaceMockState = {
    ...replaceOrder(state, paid),
    entitlements: [...state.entitlements, ...created],
  };
  next = postLedger(
    next,
    {
      orderId: order.id,
      party: 'buyer',
      kind: 'charge',
      amount: paid.payment.total,
      status: 'posted',
      idempotencyKey: `ledger-charge-${order.id}`,
    },
    now
  ).state;
  return { state: next, value: paid };
}

export function refund(
  state: MarketplaceMockState,
  orderId: string,
  reason: string,
  now: string
): MutationResult<Order> {
  requireText(reason, 'Cần lý do hoàn tiền demo.');
  const order = findOrder(state, orderId);
  if (order.payment.status === 'refunded') return { state, value: order };
  if (order.payment.status !== 'paid') {
    throw new Error('Chỉ hoàn tiền đơn đã thanh toán (demo).');
  }

  const refunded: Order = {
    ...order,
    status: 'cancelled',
    payment: { ...order.payment, isPaid: false, status: 'refunded' },
  };
  const nextWithRevoked: MarketplaceMockState = {
    ...replaceOrder(state, refunded),
    entitlements: state.entitlements.map((item) =>
      item.orderId === order.id && item.revokedAt === null ? { ...item, revokedAt: now } : item
    ),
  };
  const next = postLedger(
    nextWithRevoked,
    {
      orderId: order.id,
      party: 'buyer',
      kind: 'refund',
      amount: order.payment.total,
      status: 'posted',
      idempotencyKey: `ledger-refund-${order.id}`,
    },
    now
  ).state;
  return { state: next, value: refunded };
}

/* Reducer: RFQ/quote */

function isDemoChecksum(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const checksum = value.trim();
  return checksum.length >= 8 && checksum.length <= 128 && /[a-f]/i.test(checksum);
}

export function createRfq(
  state: MarketplaceMockState,
  input: PrintRfqInput,
  now: string
): MutationResult<PrintRfq> {
  const key = normalizeKey(input.idempotencyKey);
  const buyerId = requireText(input.buyerId, 'RFQ demo cần buyerId.');
  const fileName = requireText(input.fileName, 'RFQ demo cần tên tệp.');
  if (!Number.isInteger(input.fileSize) || input.fileSize < 0) {
    throw new Error('Dung lượng tệp RFQ demo không hợp lệ.');
  }
  if (!isDemoChecksum(input.checksum)) {
    throw new Error('checksum demo phải 8–128 ký tự và có chữ cái (không nhận dãy số thuần).');
  }
  const note = input.note?.trim() || undefined;
  const fingerprint = JSON.stringify(['rfq', buyerId, fileName, input.fileSize, input.checksum, note]);
  const existing = replayId(state, key, 'rfq', fingerprint);
  if (existing) {
    const rfq = state.rfqs.find((item) => item.id === existing);
    if (!rfq) throw new Error(`RFQ demo đã ghi nhưng thiếu bản ghi ${existing}.`);
    return { state, value: rfq };
  }

  const rfq: PrintRfq = {
    id: `demo-rfq-${hash8(key)}`,
    buyerId,
    fileName,
    fileSize: input.fileSize,
    checksum: input.checksum.trim(),
    note,
    status: 'submitted',
    createdAt: now,
  };
  const next = remember(
    { ...state, rfqs: [...state.rfqs, rfq] },
    key,
    'rfq',
    rfq.id,
    fingerprint
  );
  return { state: next, value: rfq };
}

export function quote(
  state: MarketplaceMockState,
  rfqId: string,
  input: PrintQuoteInput,
  now: string
): MutationResult<PrintQuote> {
  const key = normalizeKey(input.idempotencyKey);
  const rfq = state.rfqs.find((item) => item.id === rfqId);
  if (!rfq) throw new Error(`RFQ demo không tồn tại: ${rfqId}`);
  if (rfq.status !== 'submitted' && rfq.status !== 'quoted') {
    throw new Error(`RFQ demo đang "${rfq.status}" — không tạo báo giá mới.`);
  }
  const workshopId = requireText(input.workshopId, 'Báo giá demo cần workshopId.');
  if (!Number.isFinite(input.unitPrice) || input.unitPrice <= 0) {
    throw new Error('Đơn giá báo giá demo phải là số dương.');
  }
  if (!Number.isInteger(input.etaDays) || input.etaDays < 1 || input.etaDays > 365) {
    throw new Error('ETA báo giá demo phải là số ngày nguyên 1–365.');
  }
  const expiresAt = requireText(input.expiresAt, 'Báo giá demo cần expiresAt.');
  if (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.parse(now)) {
    throw new Error('Báo giá demo đã hết hạn: expiresAt phải sau thời điểm hiện tại.');
  }

  const fingerprint = JSON.stringify(['quote', rfqId, workshopId, input.unitPrice, input.etaDays, expiresAt]);
  const existing = replayId(state, key, 'quote', fingerprint);
  if (existing) {
    const found = state.quotes.find((item) => item.id === existing);
    if (!found) throw new Error(`Báo giá demo đã ghi nhưng thiếu bản ghi ${existing}.`);
    return { state, value: found };
  }

  const version = state.quotes
    .filter((item) => item.rfqId === rfqId)
    .reduce((max, item) => Math.max(max, item.version), 0) + 1;
  const nextQuote: PrintQuote = {
    id: `demo-quote-${hash8(key)}`,
    rfqId,
    workshopId,
    version,
    unitPrice: input.unitPrice,
    // shortcut: RFQ demo chưa có số lượng → totalPrice = unitPrice (1 chi tiết).
    totalPrice: input.unitPrice,
    etaDays: input.etaDays,
    expiresAt,
    status: 'active',
  };
  const next: MarketplaceMockState = remember(
    {
      ...state,
      quotes: [
        ...state.quotes.map((item) =>
          item.rfqId === rfqId && item.status === 'active'
            ? { ...item, status: 'superseded' as const }
            : item
        ),
        nextQuote,
      ],
      rfqs: state.rfqs.map((item) =>
        item.id === rfqId ? { ...item, status: 'quoted' as const } : item
      ),
    },
    key,
    'quote',
    nextQuote.id,
    fingerprint
  );
  return { state: next, value: nextQuote };
}

export function acceptQuote(
  state: MarketplaceMockState,
  rfqId: string,
  quoteId: string,
  now: string
): MutationResult<PrintQuote> {
  const rfq = state.rfqs.find((item) => item.id === rfqId);
  if (!rfq) throw new Error(`RFQ demo không tồn tại: ${rfqId}`);
  const chosen = state.quotes.find((item) => item.id === quoteId);
  if (!chosen || chosen.rfqId !== rfqId) {
    throw new Error(`Báo giá demo không thuộc RFQ ${rfqId}: ${quoteId}`);
  }
  if (chosen.status === 'accepted') return { state, value: chosen };
  if (chosen.status !== 'active') {
    throw new Error('Báo giá không còn hiệu lực (đã bị thay thế/bị từ chối).');
  }
  if (Date.parse(now) > Date.parse(chosen.expiresAt)) {
    throw new Error('Báo giá đã hết hạn — không chấp nhận được.');
  }

  const accepted = { ...chosen, status: 'accepted' as const };
  const next: MarketplaceMockState = {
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
  };
  return { state: next, value: accepted };
}

/* Reducer: stage gate / QC / ship */

const JOB_STATUS_BY_STAGE: Record<number, PrintJobStatus> = { 0: 'queued', 1: 'accepted', 2: 'printing', 3: 'qc', 4: 'shipped' };

function findJob(state: MarketplaceMockState, jobId: string): PrintJob {
  const job = state.jobs.find((item) => item.id === jobId);
  if (!job) throw new Error(`Job in demo không tồn tại: ${jobId}`);
  return job;
}

export function advanceStage(
  state: MarketplaceMockState,
  jobId: string,
  now: string
): MutationResult<PrintJob> {
  const job = findJob(state, jobId);
  if (job.status === 'cancelled') throw new Error('Job in demo đã huỷ — không chuyển nấc.');
  if (job.stageIndex >= 3) {
    throw new Error('Job in demo đã tới nấc QC — dùng ship để ghi nhận giao hàng.');
  }
  if (!job.acceptedQuoteId) {
    throw new Error('Cần báo giá đã được chấp nhận (acceptedQuoteId) trước khi chuyển nấc.');
  }
  if (!job.fileVerified) {
    throw new Error('Cần xác minh tệp (fileVerified) trước khi chuyển nấc.');
  }

  const linkedOrder = job.orderId ? state.orders.find((item) => item.id === job.orderId) : undefined;
  if (job.orderId && !linkedOrder) {
    throw new Error(`Job demo gắn đơn không tồn tại: ${job.orderId}`);
  }
  if (linkedOrder && (linkedOrder.status === 'cancelled' || linkedOrder.payment.status === 'refunded')) {
    throw new Error('Đơn của job đã huỷ hoặc hoàn tiền — không chuyển nấc.');
  }

  const target = job.stageIndex + 1;
  if (target >= 3) {
    if (!linkedOrder) throw new Error('Job in demo chưa gắn đơn — không thể tới nấc QC.');
    if (linkedOrder.payment.isPaid !== true) {
      throw new Error('Đơn in chưa thanh toán — không thể tới nấc QC.');
    }
  }
  if (!Number.isFinite(Date.parse(now))) throw new Error('Thời điểm chuyển nấc không hợp lệ.');

  const nextJob: PrintJob = {
    ...job,
    stageIndex: target,
    status: JOB_STATUS_BY_STAGE[target] ?? job.status,
  };
  return {
    state: { ...state, jobs: state.jobs.map((item) => (item.id === jobId ? nextJob : item)) },
    value: nextJob,
  };
}

export function saveQc(
  state: MarketplaceMockState,
  jobId: string,
  input: QcInput,
  now: string
): MutationResult<QcRecord> {
  const key = normalizeKey(input.idempotencyKey);
  const job = findJob(state, jobId);
  const payload = {
    jobId,
    result: input.result,
    notes: requireText(input.notes, 'QC demo cần ghi chú.'),
    proofLabel: requireText(input.proofLabel, 'QC demo cần nhãn bằng chứng.'),
    actor: requireText(input.actor, 'QC demo cần actor.'),
  };
  if (payload.result !== 'pass' && payload.result !== 'fail') {
    throw new Error('QC demo chỉ nhận pass/fail.');
  }
  const fingerprint = JSON.stringify(['qc', payload]);
  const existing = replayId(state, key, 'qc', fingerprint);
  if (existing) {
    const record = state.qcRecords.find((item) => item.id === existing);
    if (!record) throw new Error(`QC demo đã ghi nhưng thiếu bản ghi ${existing}.`);
    return { state, value: record };
  }
  if (job.status !== 'qc') {
    throw new Error('QC demo chỉ ghi được khi job ở nấc QC (stageIndex 3).');
  }

  const record: QcRecord = {
    id: `demo-qc-${hash8(key)}`,
    jobId,
    result: payload.result,
    notes: payload.notes,
    proofLabel: payload.proofLabel,
    actor: payload.actor,
    createdAt: now,
  };
  const next = remember(
    { ...state, qcRecords: [...state.qcRecords, record] },
    key,
    'qc',
    record.id,
    fingerprint
  );
  return { state: next, value: record };
}

function isDemoTrackingCode(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const code = value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9-]{5,39}$/.test(code) && /[A-Za-z]/.test(code);
}

export function ship(
  state: MarketplaceMockState,
  jobId: string,
  input: ShipInput,
  now: string
): MutationResult<Shipment> {
  const key = normalizeKey(input.idempotencyKey);
  const job = findJob(state, jobId);
  const carrier = requireText(input.carrier, 'Vận chuyển demo cần đơn vị vận chuyển.');
  if (!isDemoTrackingCode(input.trackingCode)) {
    throw new Error('Mã theo dõi demo phải 6–40 ký tự, có chữ cái (không nhận dãy số thuần).');
  }
  const trackingCode = input.trackingCode.trim();
  const fingerprint = JSON.stringify(['shipment', jobId, carrier, trackingCode]);
  const existing = replayId(state, key, 'shipment', fingerprint);
  if (existing) {
    const shipment = state.shipments.find((item) => item.id === existing);
    if (!shipment) throw new Error(`Vận chuyển demo đã ghi nhưng thiếu bản ghi ${existing}.`);
    return { state, value: shipment };
  }
  if (job.status === 'cancelled') throw new Error('Job in demo đã huỷ — không giao hàng.');
  const qcPassed = state.qcRecords.some((item) => item.jobId === jobId && item.result === 'pass');
  if (!qcPassed) throw new Error('Cần QC đạt trước khi ghi nhận vận chuyển.');
  if (job.status === 'shipped') {
    throw new Error('Job demo đã ghi nhận vận chuyển với idempotencyKey khác.');
  }

  const shipment: Shipment = {
    id: `demo-ship-${hash8(key)}`,
    jobId,
    carrier,
    trackingCode,
    shippedAt: now,
  };
  const nextJob: PrintJob = { ...job, status: 'shipped', stageIndex: Math.max(job.stageIndex, 4) };
  const next = remember(
    {
      ...state,
      jobs: state.jobs.map((item) => (item.id === jobId ? nextJob : item)),
      shipments: [...state.shipments, shipment],
    },
    key,
    'shipment',
    shipment.id,
    fingerprint
  );
  return { state: next, value: shipment };
}

/* Selectors */

export function listBuyerOrders(state: MarketplaceMockState, buyerId: string): Order[] {
  return state.orders.filter((order) => state.orderBuyer[order.id] === buyerId);
}

export function listEntitlementsForBuyer(
  state: MarketplaceMockState,
  buyerId: string
): MockEntitlement[] {
  return state.entitlements.filter((item) => item.buyerId === buyerId);
}

export function listDesignerSales(state: MarketplaceMockState, designerId: string): DesignerSale[] {
  const royaltyPercent = state.royaltyPercentByDesigner[designerId] ?? 0;
  const sales: DesignerSale[] = [];
  for (const order of state.orders) {
    if (order.payment.isPaid !== true || order.payment.status === 'refunded') continue;
    for (const item of order.items) {
      if (item.type !== 'digital' || item.designerId !== designerId || !item.productId) continue;
      const lineTotal = item.price * item.quantity;
      sales.push({
        orderId: order.id,
        productId: item.productId,
        quantity: item.quantity,
        lineTotal,
        royaltyPercent,
        royaltyAmount: Math.round((lineTotal * royaltyPercent) / 100),
        status: 'pending',
      });
    }
  }
  return sales;
}

export function filterLedger(
  entries: readonly LedgerEntry[],
  filter: LedgerFilter = {}
): LedgerEntry[] {
  return entries.filter(
    (entry) =>
      (filter.orderId === undefined || entry.orderId === filter.orderId) &&
      (filter.party === undefined || entry.party === filter.party) &&
      (filter.kind === undefined || entry.kind === filter.kind)
  );
}

export function sumLedger(entries: readonly LedgerEntry[]): number {
  return entries.reduce((total, entry) => total + entry.amount, 0);
}
