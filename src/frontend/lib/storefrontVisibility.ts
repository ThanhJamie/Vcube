/**
 * MỘT nguồn luật hiển thị cho storefront (Home, Explore): khách chỉ thấy sản phẩm đã xuất bản,
 * admin thấy tất cả. Thiếu `status` ⇒ ẩn (không mặc định là published).
 */
import { isPublishedStatus } from '../../lib/productStatus';

export function isPubliclyVisible(product: { status?: string | null }): boolean {
  return isPublishedStatus(product.status);
}

export function selectVisibleProducts<T extends { status?: string | null }>(
  items: T[],
  { isAdmin }: { isAdmin: boolean },
): T[] {
  return isAdmin ? items : items.filter(isPubliclyVisible);
}
