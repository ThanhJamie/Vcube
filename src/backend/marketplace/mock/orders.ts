/**
 * Helper checkout digital mock (Task M1-02) + selector tra cứu đơn demo (Task M1-06).
 *
 * 100% thuần: không React, không Supabase/REST, không storage/clock. Đây là cổng kiểm tra
 * trust-boundary của đơn demo: đúng 1 file số, số lượng hợp lệ, giá đọc từ PRODUCT mock
 * (KHÔNG tin `price` trong cart). Store mock (M0-02) vẫn tính lại tổng khi tạo đơn.
 *
 * Selector deep-link đọc state mock (bộ nhớ phiên của tab) qua `loadMockState()` — KHÔNG
 * gọi `OrderService`/DB, để `/order-success/:id` + `/tracking/:id` chạy 0 request orders.
 */
import type { CartItem, Order, Product } from '@/types';
import type { MarketplaceMockState } from '@/types/marketplaceMock';
import type { CreateDigitalInput } from '../ports';
import { loadMockState } from './store';

/** Thông báo duy nhất khi giỏ ngoài phạm vi demo M1-02 — UI hiển thị nguyên văn, không fake đơn. */
export const MOCK_DIGITAL_ONLY_MESSAGE =
  'Demo M1-02 chỉ hỗ trợ 1 file số; đơn in/mixed thuộc M3.';

export interface MockDigitalCheckout {
  input: CreateDigitalInput;
  productId: string;
  name: string;
  quantity: number;
  /** Giá một file lấy từ product mock, KHÔNG lấy từ cart. */
  unitPrice: number;
  total: number;
}

const MIN_KEY_LENGTH = 6;
const MAX_KEY_LENGTH = 128;
const MAX_QUANTITY = 99;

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
 * Khoá idempotency deterministic từ seed: cùng seed ⇒ cùng khoá (24 ký tự, trong 6–128).
 * Checkout truyền `idempotencyKeyRef.current` để retry dùng lại đúng một khoá.
 */
export function mockCheckoutIdempotencyKey(seed: string): string {
  const value = typeof seed === 'string' ? seed.trim() : '';
  if (!value) throw new Error('Seed khoá idempotency demo không được rỗng.');
  return `demo-ck-${hash8(value)}${hash8(`vcube:${value}`)}`;
}

/**
 * Dựng input + tổng hiển thị cho đơn digital demo. Ném lỗi (message tiếng Việt) khi giỏ
 * trống, có dòng vật lý, nhiều hơn 1 file số, thiếu `productId`, sai số lượng hoặc sản phẩm
 * không bán kênh số.
 */
export function buildMockDigitalCheckout(
  cart: readonly CartItem[],
  product: Product | null,
  idempotencyKey: string
): MockDigitalCheckout {
  const key = typeof idempotencyKey === 'string' ? idempotencyKey.trim() : '';
  if (key.length < MIN_KEY_LENGTH || key.length > MAX_KEY_LENGTH) {
    throw new Error('idempotencyKey demo phải dài 6–128 ký tự.');
  }

  const physical = cart.filter((item) => item.type === 'physical');
  const digital = cart.filter((item) => item.type === 'digital');
  if (physical.length === 0 && digital.length === 0) {
    throw new Error('Giỏ demo trống — chưa có file số nào để đặt.');
  }
  if (physical.length > 0 || digital.length !== 1) {
    throw new Error(MOCK_DIGITAL_ONLY_MESSAGE);
  }

  const [item] = digital;
  const productId = item.productId?.trim();
  if (!productId) throw new Error('Dòng giỏ demo thiếu productId — không tạo được đơn số.');
  if (!product || product.id !== productId) {
    throw new Error(`Sản phẩm demo không tồn tại hoặc chưa publish: ${productId}`);
  }
  if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_QUANTITY) {
    throw new Error(`Số lượng file demo phải là số nguyên từ 1 đến ${MAX_QUANTITY}.`);
  }
  if (!(product.priceDigital > 0)) {
    throw new Error('Sản phẩm demo không mở bán file số (priceDigital = 0).');
  }

  return {
    input: { productId, quantity: item.quantity, idempotencyKey: key },
    productId,
    name: product.name,
    quantity: item.quantity,
    unitPrice: product.priceDigital,
    total: product.priceDigital * item.quantity,
  };
}

/* Selector tra cứu đơn demo (Task M1-06) — thuần, không side effect */

/** Toàn bộ đơn trong state mock (bản sao: caller không sửa trực tiếp state). */
export function listAllMockOrders(state: MarketplaceMockState = loadMockState()): Order[] {
  return [...state.orders];
}

/** Đơn demo theo id; không khớp ⇒ `null` (KHÔNG fallback sang đơn khác). */
export function findMockOrderById(
  orderId: string | null | undefined,
  state?: MarketplaceMockState
): Order | null {
  const id = typeof orderId === 'string' ? orderId.trim() : '';
  if (!id) return null;
  return listAllMockOrders(state).find((order) => order.id === id) ?? null;
}

/**
 * Deep-link `/order-success/:id` + `/tracking/:id` (mock): đơn trên prop `orders` TRƯỚC
 * (đã nạp từ port), thiếu thì đọc state mock. Không có fallback sang đơn khác.
 */
export function resolveMockOrderById(
  orders: readonly Order[] | null | undefined,
  orderId: string | null | undefined,
  state?: MarketplaceMockState
): Order | null {
  const id = typeof orderId === 'string' ? orderId.trim() : '';
  if (!id) return null;
  return (orders ?? []).find((order) => order.id === id) ?? findMockOrderById(id, state);
}
