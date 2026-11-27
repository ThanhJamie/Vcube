/**
 * Admin catalog mock (Task M4-02a) — 100% THUẦN.
 *
 * Không React, không Supabase/REST/Storage, không clock/random: state + `now` (nếu cần) được
 * bơm từ ngoài nên unit-test chạy không cần DOM. Adapter `marketplace/index.ts` giữ cache
 * sessionStorage; file này chỉ là reducer/selector.
 *
 * LUẬT MOCK
 * ---------
 *  - Chỉ `admin` được đọc/ghi namespace này; vai trò khác ⇒ `forbidden` (UI mock không cấp
 *    quyền DB/live nào — đây chỉ là demo role switch).
 *  - `listAll` gộp `products` + `pendingProducts` (draft/under review chưa vào danh mục
 *    công khai). `catalog.listPublished` KHÔNG đọc `pendingProducts` ⇒ không rò bản nháp.
 *  - `publish` chuyển draft/under review → published, idempotent khi đã published. Kênh tệp
 *    số (`priceDigital > 0`) chỉ mở khi hồ sơ có metadata tệp demo (`cadFileUrl`);
 *    thiếu ⇒ `missing_asset`, state không đổi.
 *  - `update` là upsert (admin thêm/sửa); nếu lần ghi này BIẾN sản phẩm thành published thì
 *    vẫn phải qua cùng cổng metadata — không có đường tắt publish.
 *  - `delete` idempotent: xoá lần hai (hoặc id không tồn tại) trả `deleted: false`, không ném.
 */
import type { Product } from '@/types';
import type {
  AdminCatalogDeleteResult,
  DemoRole,
  MarketplaceMockState,
} from '@/types/marketplaceMock';
import { isKnownProductLicense, productSellableChannels } from '@/lib/productPublish';
import { isPublishedStatus } from '@/lib/productStatus';
import type { MutationResult } from './store';

export type MockAdminCatalogErrorCode =
  | 'forbidden'
  | 'not_found'
  | 'invalid'
  | 'missing_asset';

export class MockAdminCatalogError extends Error {
  readonly code: MockAdminCatalogErrorCode;

  constructor(code: MockAdminCatalogErrorCode, message: string) {
    super(message);
    this.name = 'MockAdminCatalogError';
    this.code = code;
  }
}

function requireAdmin(role: DemoRole): void {
  if (role !== 'admin') {
    throw new MockAdminCatalogError(
      'forbidden',
      'Chỉ quản trị viên mới được quản lý danh mục sản phẩm (demo).'
    );
  }
}

function findProduct(
  state: MarketplaceMockState,
  productId: string
): { product: Product; pending: boolean } | null {
  const id = typeof productId === 'string' ? productId.trim() : '';
  if (!id) return null;
  const product = state.products.find((item) => item.id === id);
  if (product) return { product, pending: false };
  const pendingProduct = state.pendingProducts.find((item) => item.id === id);
  return pendingProduct ? { product: pendingProduct, pending: true } : null;
}

/** Admin thấy mọi trạng thái: sản phẩm công khai + hồ sơ chờ duyệt. */
export function listAll(state: MarketplaceMockState, role: DemoRole): Product[] {
  requireAdmin(role);
  return [...state.products, ...state.pendingProducts];
}

/** Metadata tệp demo — mock thay `countDigitalAssets` của DB bằng đúng một trường này. */
export function hasFileMetadata(product: Product): boolean {
  return typeof product.cadFileUrl === 'string' && product.cadFileUrl.trim() !== '';
}

/** 1 nếu hồ sơ có metadata tệp demo, 0 nếu không/không tồn tại. */
export function countAssets(state: MarketplaceMockState, productId: string): number {
  const found = findProduct(state, productId);
  return found && hasFileMetadata(found.product) ? 1 : 0;
}

/** Cổng publish dùng chung cho `publish` và `update` (transition-aware). */
function requirePublishable(product: Product): void {
  const channels = productSellableChannels(product);
  if (channels.digital && !hasFileMetadata(product)) {
    throw new MockAdminCatalogError(
      'missing_asset',
      'Chưa có metadata tệp số demo (cadFileUrl) — không mở kênh bán tệp.'
    );
  }

  const issues: string[] = [];
  if (!product.name?.trim()) issues.push('thiếu tên');
  if (!product.category?.trim()) issues.push('thiếu danh mục');
  if (product.pricePhysical < 0 || product.priceDigital < 0) issues.push('giá không được âm');
  else if (!channels.physical && !channels.digital) {
    issues.push('giá phải lớn hơn 0 ở ít nhất một kênh');
  }
  if (!isKnownProductLicense(product.licenseType)) issues.push('thiếu giấy phép hợp lệ');
  if (issues.length > 0) {
    throw new MockAdminCatalogError(
      'invalid',
      `Chưa đủ điều kiện đăng bán (demo): ${issues.join(' · ')}.`
    );
  }
}

/**
 * Đăng bán hồ sơ đang chờ duyệt/nháp. `patch` (tuỳ chọn) cho phép lưu luôn phần admin vừa
 * sửa trong cùng một commit — không tách "lưu" rồi "publish" để tránh trạng thái nửa vời.
 * Đã published ⇒ idempotent, trả nguyên bản ghi.
 */
export function publish(
  state: MarketplaceMockState,
  role: DemoRole,
  productId: string,
  patch?: Product
): MutationResult<Product> {
  requireAdmin(role);
  const found = findProduct(state, productId);
  if (!found) {
    throw new MockAdminCatalogError(
      'not_found',
      `Sản phẩm demo không tồn tại: ${productId}`
    );
  }
  if (isPublishedStatus(found.product.status)) return { state, value: found.product };

  const candidate: Product = { ...found.product, ...patch, id: found.product.id };
  requirePublishable(candidate);
  const published: Product = { ...candidate, status: 'published' };

  if (found.pending) {
    return {
      state: {
        ...state,
        pendingProducts: state.pendingProducts.filter((item) => item.id !== published.id),
        products: [...state.products, published],
      },
      value: published,
    };
  }
  return {
    state: {
      ...state,
      products: state.products.map((item) => (item.id === published.id ? published : item)),
    },
    value: published,
  };
}

/**
 * Upsert sản phẩm (admin tạo mới hoặc sửa). Id không được đổi; lần ghi biến sản phẩm thành
 * published vẫn qua cổng metadata như `publish`. Không xoá bản ghi nào.
 */
export function update(
  state: MarketplaceMockState,
  role: DemoRole,
  product: Product
): MutationResult<Product> {
  requireAdmin(role);
  if (!product || typeof product.id !== 'string' || !product.id.trim()) {
    throw new MockAdminCatalogError('invalid', 'Sản phẩm demo cần id.');
  }

  const found = findProduct(state, product.id);
  const next: Product = found
    ? { ...found.product, ...product, id: found.product.id }
    : { ...product };
  const enteringPublish =
    isPublishedStatus(next.status) && !(found && isPublishedStatus(found.product.status));
  if (enteringPublish) requirePublishable(next);

  if (!found) {
    return { state: { ...state, products: [...state.products, next] }, value: next };
  }
  if (found.pending) {
    // Sửa hồ sơ chờ duyệt; nếu lần sửa này publish luôn thì đưa sang danh mục công khai.
    const nextPending = isPublishedStatus(next.status)
      ? {
          state: {
            ...state,
            pendingProducts: state.pendingProducts.filter((item) => item.id !== next.id),
            products: [...state.products, next],
          },
          value: next,
        }
      : {
          state: {
            ...state,
            pendingProducts: state.pendingProducts.map((item) =>
              item.id === next.id ? next : item
            ),
          },
          value: next,
        };
    return nextPending;
  }
  return {
    state: {
      ...state,
      products: state.products.map((item) => (item.id === next.id ? next : item)),
    },
    value: next,
  };
}

/** Xoá idempotent — không tìm thấy vẫn là thành công (mock demo không cần lỗi 404). */
export function deleteProduct(
  state: MarketplaceMockState,
  role: DemoRole,
  productId: string
): MutationResult<AdminCatalogDeleteResult> {
  requireAdmin(role);
  const found = findProduct(state, productId);
  if (!found) return { state, value: { deleted: false, product: null } };

  return {
    state: {
      ...state,
      products: state.products.filter((item) => item.id !== found.product.id),
      pendingProducts: state.pendingProducts.filter((item) => item.id !== found.product.id),
    },
    value: { deleted: true, product: found.product },
  };
}
