/**
 * Selector catalog mock (Task M1-01) — 100% thuần: không React, không Supabase/REST,
 * không sessionStorage, không clock/random.
 *
 * Nhận danh sách sản phẩm từ ngoài (mặc định seed fixtures) để adapter/store truyền state
 * thật của tab vào mà không cần đọc storage ở đây. Chỉ sản phẩm `published` được trả ra —
 * bản nháp/chờ duyệt của designer không lộ public.
 */
import type { Product } from '@/types';
import { createMockSeed } from './fixtures';

/** Sản phẩm mock đã publish (seed mặc định: 6 — 3 digital, 3 print). */
export function listPublishedMockProducts(
  products: readonly Product[] = createMockSeed().products
): Product[] {
  return products.filter((product) => product.status === 'published');
}

/** Một sản phẩm mock đã publish theo id; không có/chưa publish ⇒ `null`. */
export function getMockProduct(
  id: string,
  products: readonly Product[] = createMockSeed().products
): Product | null {
  return products.find((product) => product.id === id && product.status === 'published') ?? null;
}
