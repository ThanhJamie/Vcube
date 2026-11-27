/**
 * Admin people mock (Task M4-02b) — 100% THUẦN.
 *
 * Không React, không Supabase/REST/Storage, không clock/random: state + `now` được bơm từ
 * ngoài nên unit-test chạy không cần DOM. Adapter `marketplace/index.ts` giữ cache
 * sessionStorage; file này chỉ là reducer/selector.
 *
 * LUẬT MOCK
 * ---------
 *  - Chỉ `admin` được đọc/ghi namespace này; vai trò khác ⇒ `forbidden`.
 *  - Nhà thiết kế seed = 2 actor demo A/B (royalty 15/12, A đã duyệt / B chờ duyệt).
 *    `totalSales` tính từ mock ledger (đơn có net charge > 0, chưa hoàn tiền); `rating`
 *    luôn `null` vì mock không có nguồn đánh giá ⇒ UI hiện '—', không bịa 0.
 *  - Khách hàng/KYC: seed 3 hồ sơ hư cấu (email `@demo.invalid`, không SĐT). `totalOrders`/
 *    `totalSpent` suy từ đơn trong state mỗi lần đọc. KYC chỉ 2 kết quả admin được ghi
 *    (`verified` | `rejected`); từ chối bắt buộc có lý do.
 *  - Slice người dùng là `state.people?` TUỲ CHỌN (lazy seed). State M0–M4-02a không có
 *    slice này vẫn đọc được; reset (reseed) tự trả về seed deterministic.
 *  - `promoteToDesigner` tạo hồ sơ MỚI (`demo-designer-promoted-<uid>`) idempotent theo
 *    uid; KHÔNG đổi role/hồ sơ khách demo (buyer vẫn là buyer).
 */
import type {
  AdminDesignerProfile,
  DemoRole,
  MarketplaceMockState,
  MockCustomerProfile,
  MockPeopleState,
  MockPromotedDesigner,
} from '@/types/marketplaceMock';
import { DEMO_GUEST_ID, DEMO_SEED_TIME } from './fixtures';
import type { MutationResult } from './store';

export const MOCK_ROYALTY_MIN = 5;
export const MOCK_ROYALTY_MAX = 25;
export const MOCK_PROMOTED_ROYALTY = 10;

export type MockAdminPeopleErrorCode = 'forbidden' | 'not_found' | 'invalid';

export class MockAdminPeopleError extends Error {
  readonly code: MockAdminPeopleErrorCode;

  constructor(code: MockAdminPeopleErrorCode, message: string) {
    super(message);
    this.name = 'MockAdminPeopleError';
    this.code = code;
  }
}

function requireAdmin(role: DemoRole): void {
  if (role !== 'admin') {
    throw new MockAdminPeopleError(
      'forbidden',
      'Chỉ quản trị viên mới được quản lý nhà thiết kế/khách hàng (demo).'
    );
  }
}

function requireText(value: unknown, message: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new MockAdminPeopleError('invalid', message);
  }
  return value.trim();
}

function requireId(value: unknown, label: string): string {
  return requireText(value, `Thiếu ${label} của hồ sơ demo.`);
}

/** Seed khách hàng — chỉ email `@demo.invalid`, không SĐT, không giấy tờ thật. */
function seedCustomer(
  input: Pick<MockCustomerProfile, 'uid' | 'profileId' | 'displayName' | 'email'> &
    Partial<MockCustomerProfile>
): MockCustomerProfile {
  return {
    role: 'customer',
    phone: '',
    company: '',
    taxId: '',
    kycStatus: 'unverified',
    notes: '',
    accountStatus: 'active',
    ndaSigned: false,
    ndaSignedAt: null,
    createdAt: DEMO_SEED_TIME,
    ...input,
  };
}

/** Slice people mặc định; deterministic (không clock/random). */
export function createPeopleSeed(): MockPeopleState {
  return {
    customers: [
      seedCustomer({
        uid: 'demo-buyer',
        profileId: 'demo-customer-01',
        displayName: '[DEMO] Khách hàng',
        email: 'buyer@demo.invalid',
        kycStatus: 'pending',
        notes: '',
      }),
      seedCustomer({
        uid: 'demo-customer-company',
        profileId: 'demo-customer-02',
        displayName: '[DEMO] Công ty mẫu',
        email: 'company@demo.invalid',
        company: '[DEMO] Công ty mẫu',
        taxId: 'DEMO-MST-MAU',
        kycStatus: 'verified',
        ndaSigned: true,
        ndaSignedAt: DEMO_SEED_TIME,
      }),
      seedCustomer({
        uid: DEMO_GUEST_ID,
        profileId: 'demo-customer-03',
        displayName: '[DEMO] Khách vãng lai',
        email: 'guest@demo.invalid',
      }),
    ],
    promotedDesigners: [],
  };
}

function isValidPeople(value: unknown): value is MockPeopleState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<MockPeopleState>;
  return Array.isArray(candidate.customers) && Array.isArray(candidate.promotedDesigners);
}

/** Đọc slice people; state cũ/thiếu slice ⇒ seed mới + state mới (không mutate input). */
function ensurePeople(state: MarketplaceMockState): {
  state: MarketplaceMockState;
  people: MockPeopleState;
} {
  if (isValidPeople(state.people)) return { state, people: state.people };
  const people = createPeopleSeed();
  return { state: { ...state, people }, people };
}

/** Net tiền của từng đơn theo mock ledger (charge +, refund −); chỉ entry `posted`. */
function ledgerNetByOrder(state: MarketplaceMockState): Map<string, number> {
  const net = new Map<string, number>();
  for (const entry of state.ledger) {
    if (entry.status !== 'posted') continue;
    const delta =
      entry.kind === 'charge' ? entry.amount : entry.kind === 'refund' ? -entry.amount : 0;
    if (delta === 0) continue;
    net.set(entry.orderId, (net.get(entry.orderId) ?? 0) + delta);
  }
  return net;
}

/** Tổng bán ghi nhận của designer = dòng hàng trong đơn có net charge dương. */
function totalSalesFor(state: MarketplaceMockState, designerId: string): number {
  const net = ledgerNetByOrder(state);
  let total = 0;
  for (const order of state.orders) {
    if ((net.get(order.id) ?? 0) <= 0) continue;
    for (const item of order.items) {
      if (item.designerId === designerId) total += item.price * item.quantity;
    }
  }
  return total;
}

function actorDesignerProfile(
  state: MarketplaceMockState,
  actorId: string,
  displayName: string
): AdminDesignerProfile {
  return {
    id: actorId,
    userId: actorId,
    displayName,
    royaltyPercent: state.royaltyPercentByDesigner[actorId] ?? null,
    // Seed cố định: A đã duyệt, B chờ duyệt (mock không có luồng duyệt designer).
    verifiedStatus: actorId === 'demo-designer-a' ? 'Verified' : 'Pending',
    rating: null,
    totalSales: totalSalesFor(state, actorId),
    createdAt: DEMO_SEED_TIME,
  };
}

function promotedDesignerProfile(
  state: MarketplaceMockState,
  promoted: MockPromotedDesigner
): AdminDesignerProfile {
  return {
    id: promoted.id,
    userId: promoted.userId,
    displayName: promoted.displayName,
    royaltyPercent: promoted.royaltyPercent,
    verifiedStatus: promoted.verifiedStatus,
    rating: null,
    totalSales: totalSalesFor(state, promoted.id),
    createdAt: promoted.createdAt,
  };
}

function orderMetrics(
  state: MarketplaceMockState,
  uid: string
): { totalOrders: number; totalSpent: number } {
  let totalOrders = 0;
  let totalSpent = 0;
  for (const order of state.orders) {
    if (state.orderBuyer[order.id] !== uid) continue;
    totalOrders += 1;
    if (order.payment.isPaid === true && order.payment.status !== 'refunded') {
      totalSpent += order.payment.total;
    }
  }
  return { totalOrders, totalSpent };
}

function customerView(
  state: MarketplaceMockState,
  customer: MockCustomerProfile
): MockCustomerProfile {
  return { ...customer, ...orderMetrics(state, customer.uid) };
}

/** 2 designer actor + hồ sơ thăng cấp; không lộ KYC/NDA của khách. */
export function listDesigners(
  state: MarketplaceMockState,
  role: DemoRole
): MutationResult<AdminDesignerProfile[]> {
  requireAdmin(role);
  const ensured = ensurePeople(state);
  const actors = state.actors.filter((actor) => actor.role === 'designer');
  return {
    state: ensured.state,
    value: [
      ...actors.map((actor) => actorDesignerProfile(state, actor.id, actor.displayName)),
      ...ensured.people.promotedDesigners.map((promoted) =>
        promotedDesignerProfile(state, promoted)
      ),
    ],
  };
}

/** Đổi trần royalty trong 5–25 (số nguyên); ngoài khoảng ⇒ `invalid`, state không đổi. */
export function updateRoyalty(
  state: MarketplaceMockState,
  role: DemoRole,
  designerId: string,
  royaltyPercent: number
): MutationResult<AdminDesignerProfile> {
  requireAdmin(role);
  const id = requireId(designerId, 'id nhà thiết kế');
  if (
    typeof royaltyPercent !== 'number' ||
    !Number.isInteger(royaltyPercent) ||
    royaltyPercent < MOCK_ROYALTY_MIN ||
    royaltyPercent > MOCK_ROYALTY_MAX
  ) {
    throw new MockAdminPeopleError(
      'invalid',
      `Trần hoa hồng demo phải là số nguyên ${MOCK_ROYALTY_MIN}–${MOCK_ROYALTY_MAX}%.`
    );
  }

  const actor = state.actors.find((item) => item.id === id && item.role === 'designer');
  if (actor) {
    const nextState: MarketplaceMockState = {
      ...state,
      royaltyPercentByDesigner: {
        ...state.royaltyPercentByDesigner,
        [id]: royaltyPercent,
      },
    };
    return {
      state: nextState,
      value: actorDesignerProfile(nextState, actor.id, actor.displayName),
    };
  }

  const ensured = ensurePeople(state);
  const promoted = ensured.people.promotedDesigners.find((item) => item.id === id);
  if (!promoted) {
    throw new MockAdminPeopleError('not_found', `Nhà thiết kế demo không tồn tại: ${id}`);
  }
  const updated: MockPromotedDesigner = { ...promoted, royaltyPercent };
  const nextState: MarketplaceMockState = {
    ...ensured.state,
    people: {
      ...ensured.people,
      promotedDesigners: ensured.people.promotedDesigners.map((item) =>
        item.id === updated.id ? updated : item
      ),
    },
  };
  return { state: nextState, value: promotedDesignerProfile(nextState, updated) };
}

/** Danh sách khách hàng/KYC + số đơn/chi tiêu suy từ state. */
export function listCustomers(
  state: MarketplaceMockState,
  role: DemoRole
): MutationResult<MockCustomerProfile[]> {
  requireAdmin(role);
  const ensured = ensurePeople(state);
  return {
    state: ensured.state,
    value: ensured.people.customers.map((customer) => customerView(state, customer)),
  };
}

/** Duyệt/từ chối KYC; từ chối bắt buộc lý do, duyệt giữ ghi chú cũ nếu không truyền. */
export function reviewKyc(
  state: MarketplaceMockState,
  role: DemoRole,
  uid: string,
  status: 'verified' | 'rejected',
  notes?: string
): MutationResult<MockCustomerProfile> {
  requireAdmin(role);
  if (status !== 'verified' && status !== 'rejected') {
    throw new MockAdminPeopleError('invalid', 'Kết quả KYC demo chỉ là verified hoặc rejected.');
  }
  const key = requireId(uid, 'uid khách hàng');
  const ensured = ensurePeople(state);
  const index = ensured.people.customers.findIndex((customer) => customer.uid === key);
  if (index === -1) {
    throw new MockAdminPeopleError('not_found', `Khách hàng demo không tồn tại: ${key}`);
  }
  const current = ensured.people.customers[index];
  const nextNotes = notes === undefined ? current.notes : notes.trim();
  if (status === 'rejected' && !nextNotes) {
    throw new MockAdminPeopleError('invalid', 'Từ chối KYC cần lý do cụ thể (demo).');
  }
  const updated: MockCustomerProfile = { ...current, kycStatus: status, notes: nextNotes };
  const nextState: MarketplaceMockState = {
    ...ensured.state,
    people: {
      ...ensured.people,
      customers: ensured.people.customers.map((customer, customerIndex) =>
        customerIndex === index ? updated : customer
      ),
    },
  };
  return { state: nextState, value: customerView(nextState, updated) };
}

/** Ghi/thu hồi NDA theo `profileId`; thu hồi xoá luôn mốc ký. */
export function setNda(
  state: MarketplaceMockState,
  role: DemoRole,
  customerProfileId: string,
  signed: boolean,
  now: string
): MutationResult<MockCustomerProfile> {
  requireAdmin(role);
  if (typeof signed !== 'boolean') {
    throw new MockAdminPeopleError('invalid', 'Trạng thái NDA demo phải là true/false.');
  }
  const id = requireId(customerProfileId, 'id hồ sơ khách hàng');
  const ensured = ensurePeople(state);
  const index = ensured.people.customers.findIndex((customer) => customer.profileId === id);
  if (index === -1) {
    throw new MockAdminPeopleError('not_found', `Hồ sơ khách hàng demo không tồn tại: ${id}`);
  }
  const current = ensured.people.customers[index];
  const updated: MockCustomerProfile = {
    ...current,
    ndaSigned: signed,
    ndaSignedAt: signed ? requireText(now, 'Thiếu mốc thời gian ký NDA demo.') : null,
  };
  const nextState: MarketplaceMockState = {
    ...ensured.state,
    people: {
      ...ensured.people,
      customers: ensured.people.customers.map((customer, customerIndex) =>
        customerIndex === index ? updated : customer
      ),
    },
  };
  return { state: nextState, value: customerView(nextState, updated) };
}

/**
 * Tạo hồ sơ designer MỚI cho khách demo. Idempotent theo `uid`: gọi lần hai trả đúng hồ
 * sơ cũ, không nhân bản. KHÔNG đổi `user_profiles.role` của khách (demo-buyer vẫn buyer).
 */
export function promoteToDesigner(
  state: MarketplaceMockState,
  role: DemoRole,
  uid: string,
  now: string
): MutationResult<AdminDesignerProfile> {
  requireAdmin(role);
  const key = requireId(uid, 'uid khách hàng');
  const ensured = ensurePeople(state);
  const existing = ensured.people.promotedDesigners.find((item) => item.userId === key);
  if (existing) {
    return { state: ensured.state, value: promotedDesignerProfile(state, existing) };
  }
  const customer = ensured.people.customers.find((item) => item.uid === key);
  if (!customer) {
    throw new MockAdminPeopleError('not_found', `Khách hàng demo không tồn tại: ${key}`);
  }
  const promoted: MockPromotedDesigner = {
    id: `demo-designer-promoted-${key}`,
    userId: key,
    displayName: customer.displayName || customer.email || key,
    royaltyPercent: MOCK_PROMOTED_ROYALTY,
    verifiedStatus: 'Pending',
    createdAt: requireText(now, 'Thiếu mốc thời gian thăng cấp demo.'),
  };
  const nextState: MarketplaceMockState = {
    ...ensured.state,
    people: {
      ...ensured.people,
      promotedDesigners: [...ensured.people.promotedDesigners, promoted],
    },
  };
  return { state: nextState, value: promotedDesignerProfile(nextState, promoted) };
}
