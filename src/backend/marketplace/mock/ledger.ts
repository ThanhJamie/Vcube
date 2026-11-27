/**
 * Sổ cái royalty/payout của designer cho mock marketplace (Task M2-02) — 100% THUẦN.
 *
 * Không React, không Supabase/REST, không sessionStorage, không clock/random: `now` được
 * bơm từ ngoài nên unit-test không cần DOM, kết quả deterministic.
 *
 * LUẬT MOCK
 * ---------
 *  - Sale = dòng `digital` của đơn ĐÃ THANH TOÁN (`isPaid` + `payment.status = 'paid'`) và
 *    CHƯA hoàn tiền/huỷ. Hoàn tiền ⇒ dòng bán biến mất khỏi mọi tổng (không "đã trả" khống).
 *  - `pending` = hoa hồng còn trong cửa sổ giữ hoàn tiền 24h kể từ `paidDate`; `available` =
 *    đã qua cửa sổ, chưa payout; `paid` CHỈ khi có sự kiện ledger `kind = 'payout'` cho đúng
 *    dòng bán đó. Không suy ra "đã trả" từ số dư hay trạng thái UI.
 *  - Mỗi dòng bán có id ledger payout deterministic theo (designer, order, product) nên
 *    designer A không bao giờ đọc/ghi nhầm payout của B.
 *  - `createMockPayout` idempotent theo `idempotencyKey`: gọi lại cùng key trả đúng batch cũ,
 *    không sinh thêm event; hết balance ⇒ lỗi có type `nothing_available`.
 *  - shortcut: hoàn tiền SAU khi đã payout không clawback trong mock (chỉ giảm tổng `paid` vì
 *    dòng bán bị loại); đối soát/clawback thật thuộc phase D4.
 *
 * M4-03 — ĐỐI SOÁT CẤP ĐƠN
 * -------------------------
 *  - Ledger append-only: hoàn tiền GHI THÊM bút toán `refund`, không sửa `charge` cũ. Chiếu
 *    read-only `summarizeOrderLedger` chia bút toán cấp đơn cho từng dòng theo thành tiền để
 *    admin thấy đúng dòng bị điều chỉnh (refund điều chỉnh từng item).
 *  - Hoàn tiền mock CHỈ toàn bộ (`fullRefundGate`): hoàn một phần và đơn trộn in + tệp số bị
 *    khoá vì luật phân bổ theo kênh chưa chốt (C-11); đơn "đã trả" mà ledger không có bút toán
 *    thu cũng bị khoá (không hoàn khống).
 *  - shortcut: payout XƯỞNG chưa ghi trong mock vì chưa có luật commission (P0 M-01/M-02,
 *    `docs/po/marketplace/MONEY-AND-SETTLEMENT.md` §7); thêm khi PO chốt, không bịa %.
 */
import type { Order } from '@/types';
import type {
  DesignerSale,
  LedgerEntry,
  MarketplaceMockState,
} from '@/types/marketplaceMock';
import type { MutationResult } from './store';

/** Cửa sổ giữ hoàn tiền trước khi royalty thành khả dụng (demo, không phải luật production). */
export const PAYOUT_HOLD_HOURS = 24;

const HOLD_MS = PAYOUT_HOLD_HOURS * 60 * 60 * 1000;
const MIN_KEY_LENGTH = 6;
/** Chừa chỗ cho prefix `payout:<designerId>:` để key ledger ≤ 128 ký tự. */
const MAX_KEY_LENGTH = 80;

export type MockLedgerErrorCode = 'invalid' | 'nothing_available';

export class MockLedgerError extends Error {
  readonly code: MockLedgerErrorCode;

  constructor(code: MockLedgerErrorCode, message: string) {
    super(message);
    this.name = 'MockLedgerError';
    this.code = code;
  }
}

export interface DesignerPayoutSummary {
  pending: number;
  available: number;
  paid: number;
}

export interface MockPayout {
  id: string;
  designerId: string;
  amount: number;
  entryIds: string[];
  orderIds: string[];
  createdAt: string;
}

export interface CreateMockPayoutInput {
  idempotencyKey: string;
  now: string;
}

/** FNV-1a 32-bit → 8 hex. Deterministic, không random. */
function hash8(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function requireDesignerId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new MockLedgerError('invalid', 'Thiếu designerId của tác giả demo.');
  }
  return value.trim();
}

function requireKey(value: unknown): string {
  const key = typeof value === 'string' ? value.trim() : '';
  if (key.length < MIN_KEY_LENGTH || key.length > MAX_KEY_LENGTH) {
    throw new MockLedgerError(
      'invalid',
      `idempotencyKey payout demo phải dài ${MIN_KEY_LENGTH}–${MAX_KEY_LENGTH} ký tự.`
    );
  }
  return key;
}

function requireNow(value: unknown): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new MockLedgerError('invalid', 'Thời điểm ghi sổ cái demo không hợp lệ.');
  }
  return value;
}

/** Key ledger của một batch payout — prefix chứa chủ sở hữu để A/B không lẫn nhau. */
function payoutKeyPrefix(designerId: string): string {
  return `payout:${designerId}:`;
}

/** Id event payout của đúng một dòng bán; dùng để biết dòng đó đã được trả hay chưa. */
function payoutEntryId(designerId: string, orderId: string, productId: string): string {
  return `demo-ledger-payout-${hash8(`${designerId}|${orderId}|${productId}`)}`;
}

function isEarnedOrder(order: Order): boolean {
  return (
    order.payment.isPaid === true &&
    order.payment.status === 'paid' &&
    order.status !== 'cancelled'
  );
}

function saleStatus(
  state: MarketplaceMockState,
  designerId: string,
  order: Order,
  productId: string,
  nowMs: number
): DesignerSale['status'] {
  const paidEntryId = payoutEntryId(designerId, order.id, productId);
  if (state.ledger.some((entry) => entry.id === paidEntryId)) return 'paid';
  const paidMs = Date.parse(order.payment.paidDate);
  if (!Number.isFinite(paidMs)) return 'pending';
  return nowMs - paidMs >= HOLD_MS ? 'available' : 'pending';
}

/**
 * Dòng bán digital của CHÍNH tác giả (đơn đã thanh toán, chưa hoàn tiền). Tác giả khác
 * không thấy dòng nào; designerId rỗng/lạ ⇒ mảng rỗng.
 */
export function listDesignerSales(
  state: MarketplaceMockState,
  designerId: string,
  now: string
): DesignerSale[] {
  const owner = typeof designerId === 'string' ? designerId.trim() : '';
  if (!owner) return [];
  const nowMs = Date.parse(requireNow(now));
  const royaltyPercent = state.royaltyPercentByDesigner[owner] ?? 0;
  const sales: DesignerSale[] = [];
  for (const order of state.orders) {
    if (!isEarnedOrder(order)) continue;
    for (const item of order.items) {
      if (item.type !== 'digital' || item.designerId !== owner || !item.productId) continue;
      const lineTotal = item.price * item.quantity;
      sales.push({
        orderId: order.id,
        productId: item.productId,
        quantity: item.quantity,
        lineTotal,
        royaltyPercent,
        royaltyAmount: Math.round((lineTotal * royaltyPercent) / 100),
        status: saleStatus(state, owner, order, item.productId, nowMs),
      });
    }
  }
  return sales;
}

/** Tổng pending/available/paid của tác giả — suy thẳng từ dòng bán + ledger, không cache. */
export function payoutSummary(
  state: MarketplaceMockState,
  designerId: string,
  now: string
): DesignerPayoutSummary {
  const summary: DesignerPayoutSummary = { pending: 0, available: 0, paid: 0 };
  for (const sale of listDesignerSales(state, designerId, now)) {
    summary[sale.status] += sale.royaltyAmount;
  }
  return summary;
}

function toPayout(designerId: string, entries: LedgerEntry[]): MockPayout {
  const createdAt = entries.reduce(
    (earliest, entry) => (entry.createdAt < earliest ? entry.createdAt : earliest),
    entries[0].createdAt
  );
  return {
    id: `demo-payout-${hash8(entries[0].idempotencyKey)}`,
    designerId,
    amount: entries.reduce((total, entry) => total + entry.amount, 0),
    entryIds: entries.map((entry) => entry.id),
    orderIds: [...new Set(entries.map((entry) => entry.orderId))],
    createdAt,
  };
}

/** Các batch payout đã ghi của tác giả, mới nhất trước — nguồn duy nhất cho "đã trả". */
export function listDesignerPayouts(
  state: MarketplaceMockState,
  designerId: string
): MockPayout[] {
  const owner = typeof designerId === 'string' ? designerId.trim() : '';
  if (!owner) return [];
  const prefix = payoutKeyPrefix(owner);
  const groups = new Map<string, LedgerEntry[]>();
  for (const entry of state.ledger) {
    if (entry.party !== 'designer' || entry.kind !== 'payout') continue;
    if (!entry.idempotencyKey.startsWith(prefix)) continue;
    const group = groups.get(entry.idempotencyKey) ?? [];
    group.push(entry);
    groups.set(entry.idempotencyKey, group);
  }
  return [...groups.values()]
    .map((entries) => toPayout(owner, entries))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Tạo payout demo: ghi MỘT event ledger `payout` cho mỗi dòng bán đang `available`.
 * Không có balance ⇒ `nothing_available`. Cùng `idempotencyKey` ⇒ replay đúng batch cũ.
 */
export function createMockPayout(
  state: MarketplaceMockState,
  designerId: string,
  input: CreateMockPayoutInput
): MutationResult<MockPayout> {
  const owner = requireDesignerId(designerId);
  const key = requireKey(input?.idempotencyKey);
  const now = requireNow(input?.now);
  const ledgerKey = `${payoutKeyPrefix(owner)}${key}`;

  const replayed = state.ledger.filter(
    (entry) =>
      entry.party === 'designer' &&
      entry.kind === 'payout' &&
      entry.idempotencyKey === ledgerKey
  );
  if (replayed.length > 0) return { state, value: toPayout(owner, replayed) };

  const payable = listDesignerSales(state, owner, now).filter(
    (sale) => sale.status === 'available' && sale.royaltyAmount > 0
  );
  if (payable.length === 0) {
    throw new MockLedgerError(
      'nothing_available',
      'Không có hoa hồng khả dụng để tạo payout demo.'
    );
  }

  const knownIds = new Set(state.ledger.map((entry) => entry.id));
  const entries: LedgerEntry[] = payable
    .filter((sale) => !knownIds.has(payoutEntryId(owner, sale.orderId, sale.productId)))
    .map((sale) => ({
      id: payoutEntryId(owner, sale.orderId, sale.productId),
      orderId: sale.orderId,
      party: 'designer',
      kind: 'payout',
      amount: sale.royaltyAmount,
      status: 'posted',
      idempotencyKey: ledgerKey,
      createdAt: now,
    }));

  return {
    state: { ...state, ledger: [...state.ledger, ...entries] },
    value: toPayout(owner, entries),
  };
}

/* --------------------------------------------------------------------------
 * Đối soát cấp đơn (M4-03) — chiếu READ-ONLY trên ledger append-only.
 * ------------------------------------------------------------------------ */

export interface OrderLedgerLine {
  itemId: string;
  productId: string | null;
  type: 'digital' | 'physical';
  lineTotal: number;
  charge: number;
  refund: number;
}

export interface OrderFinanceSummary {
  orderId: string;
  postedCharge: number;
  postedRefund: number;
  netCollected: number;
  payoutPaid: number;
  lines: OrderLedgerLine[];
}

/** Chia một tổng cấp đơn cho các dòng theo thành tiền; dư làm tròn dồn dòng cuối. */
function allocate(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  if (total === 0 || sum <= 0) return weights.map(() => 0);
  const shares = weights.map((weight) => Math.round((total * weight) / sum));
  if (shares.length > 0) {
    shares[shares.length - 1] += total - shares.reduce((acc, share) => acc + share, 0);
  }
  return shares;
}

/**
 * Đối soát một đơn từ bút toán `posted`: KHÔNG sửa ledger, chỉ phân bổ tổng `charge`/`refund`
 * cấp đơn cho từng dòng theo thành tiền (tổng các dòng luôn khớp bút toán gốc).
 */
export function summarizeOrderLedger(
  order: Order,
  entries: readonly LedgerEntry[]
): OrderFinanceSummary {
  const posted = entries.filter(
    (entry) => entry.orderId === order.id && entry.status === 'posted'
  );
  const sumKind = (kind: LedgerEntry['kind']) =>
    posted.filter((entry) => entry.kind === kind).reduce((total, entry) => total + entry.amount, 0);
  const postedCharge = sumKind('charge');
  const postedRefund = sumKind('refund');
  const weights = order.items.map((item) => item.price * item.quantity);
  const charges = allocate(postedCharge, weights);
  const refunds = allocate(postedRefund, weights);
  return {
    orderId: order.id,
    postedCharge,
    postedRefund,
    netCollected: postedCharge - postedRefund,
    payoutPaid: sumKind('payout'),
    lines: order.items.map((item, index) => ({
      itemId: item.id,
      productId: item.productId ?? null,
      type: item.type,
      lineTotal: weights[index],
      charge: charges[index],
      refund: refunds[index],
    })),
  };
}

export type FullRefundBlockCode =
  | 'invalid'
  | 'not_paid'
  | 'no_charge'
  | 'already_refunded'
  | 'partial'
  | 'mixed_channel';

export interface FullRefundDecision {
  allowed: boolean;
  code: FullRefundBlockCode | null;
  reason: string | null;
  amount: number;
}

/**
 * Cổng hoàn tiền DEMO. Chỉ trả `allowed` khi: đơn đã trả, CÓ bút toán thu trong mock ledger,
 * tổng đơn dương, chưa hoàn, không yêu cầu hoàn một phần, và đơn không trộn in + tệp số.
 * `requestedAmount` bỏ trống = hoàn toàn bộ (UI admin luôn gọi không kèm số tiền).
 */
export function fullRefundGate(
  order: Order,
  finance: OrderFinanceSummary,
  requestedAmount?: number
): FullRefundDecision {
  const amount = order.payment.total;
  const block = (code: FullRefundBlockCode, reason: string): FullRefundDecision => ({
    allowed: false,
    code,
    reason,
    amount,
  });
  if (!Number.isFinite(amount) || amount <= 0) {
    return block('invalid', 'Tổng đơn không hợp lệ — không có gì để hoàn.');
  }
  if (order.payment.status === 'refunded' || finance.postedRefund >= amount) {
    return block('already_refunded', 'Đơn đã hoàn toàn bộ — bấm lại không ghi thêm bút toán.');
  }
  if (order.payment.isPaid !== true && order.payment.status !== 'paid') {
    return block('not_paid', 'Đơn chưa thanh toán — chưa có gì để hoàn.');
  }
  if (finance.postedCharge <= 0) {
    return block('no_charge', 'Đơn tự khai đã trả nhưng mock ledger không có bút toán thu — không hoàn khống.');
  }
  if (requestedAmount !== undefined && requestedAmount !== amount) {
    return block('partial', 'Mock chỉ hoàn toàn bộ đúng tổng đơn — không hỗ trợ hoàn một phần.');
  }
  const hasDigital = order.items.some((item) => item.type === 'digital');
  const hasPhysical = order.items.some((item) => item.type === 'physical');
  if (hasDigital && hasPhysical) {
    return block(
      'mixed_channel',
      'Đơn trộn in + tệp số: luật phân bổ hoàn theo kênh chưa chốt (C-11) — tạm khoá.'
    );
  }
  return { allowed: true, code: null, reason: null, amount };
}

export interface DesignerLedgerFinance {
  payoutEvents: number;
  payoutTotal: number;
  refundedLines: number;
  refundedRoyalty: number;
}

/**
 * Đối soát ví tác giả từ ledger: số sự kiện payout + tổng đã chi (nguồn DUY NHẤT của "đã trả"),
 * và phần royalty bị loại do bút toán refund (điều chỉnh từng dòng, không sửa lịch sử).
 */
export function designerLedgerFinance(
  state: MarketplaceMockState,
  designerId: string
): DesignerLedgerFinance {
  const owner = typeof designerId === 'string' ? designerId.trim() : '';
  if (!owner) return { payoutEvents: 0, payoutTotal: 0, refundedLines: 0, refundedRoyalty: 0 };
  const prefix = payoutKeyPrefix(owner);
  const payouts = state.ledger.filter(
    (entry) =>
      entry.party === 'designer' &&
      entry.kind === 'payout' &&
      entry.status === 'posted' &&
      entry.idempotencyKey.startsWith(prefix)
  );
  const royaltyPercent = state.royaltyPercentByDesigner[owner] ?? 0;
  let refundedLines = 0;
  let refundedRoyalty = 0;
  for (const order of state.orders) {
    const refunded = state.ledger.some(
      (entry) =>
        entry.orderId === order.id && entry.kind === 'refund' && entry.status === 'posted'
    );
    if (!refunded) continue;
    for (const item of order.items) {
      if (item.type !== 'digital' || item.designerId !== owner) continue;
      refundedLines += 1;
      refundedRoyalty += Math.round((item.price * item.quantity * royaltyPercent) / 100);
    }
  }
  return {
    payoutEvents: payouts.length,
    payoutTotal: payouts.reduce((total, entry) => total + entry.amount, 0),
    refundedLines,
    refundedRoyalty,
  };
}
