/**
 * Designer listing/publish/version/license mock (Task M2-01) — 100% THUẦN.
 *
 * Không React, không Supabase/REST/Storage, không sessionStorage, không clock/random.
 * State được bơm từ ngoài (adapter/UI đọc `loadMockState`) nên unit-test được không cần DOM.
 *
 * LUẬT MOCK
 * ---------
 *  - Chỉ chủ sở hữu (`product.designerId`) đọc/sửa/đăng bán/xoá ấn phẩm của mình.
 *    Designer A không thấy và không sửa được ấn phẩm của B.
 *  - `publishProduct` chuyển draft/chờ duyệt → `published` (mock đóng vai admin duyệt để demo
 *    trọn luồng). Luồng live giữ nguyên: designer KHÔNG tự publish.
 *  - Ấn phẩm đã bán (đơn digital đã thanh toán, chưa hoàn tiền) là BẤT BIẾN với
 *    file/giấy phép/phiên bản: mọi thay đổi `licenseType`/`cadFileUrl`/`cadFormat`/
 *    `fileSizeBytes` và mọi lệnh xoá đều bị từ chối `sold_immutable`.
 *  - Phiên bản/giấy phép của ấn phẩm đã bán lấy từ DÒNG ĐƠN đã bán (snapshot), không lấy
 *    từ trạng thái hiện tại của sản phẩm. Không có API đổi version ⇒ version bất biến.
 */
import type { Product } from '@/types';
import type { MarketplaceMockState } from '@/types/marketplaceMock';
import { isKnownProductLicense, productSellableChannels } from '@/lib/productPublish';
import { isDesignerEditableStatus, isPublishedStatus } from '@/lib/productStatus';
import { DEMO_ASSET_VERSION } from './fixtures';
import type { MutationResult } from './store';

export type MockDesignerErrorCode =
  | 'not_found'
  | 'forbidden'
  | 'not_editable'
  | 'sold_immutable'
  | 'invalid';

export class MockDesignerError extends Error {
  readonly code: MockDesignerErrorCode;

  constructor(code: MockDesignerErrorCode, message: string) {
    super(message);
    this.name = 'MockDesignerError';
    this.code = code;
  }
}

export type ProductLicense = NonNullable<Product['licenseType']>;

/** Snapshot công khai của listing: giấy phép + phiên bản + đã bán hay chưa. */
export interface DesignerListingSnapshot {
  version: string;
  license: ProductLicense;
  /** `true` = đã có đơn digital đã thanh toán (chưa hoàn tiền) ⇒ file/license/version bất biến. */
  sold: boolean;
}

export interface CreateDesignerProductInput {
  name: string;
  category: string;
  description?: string;
  pricePhysical?: number;
  priceDigital?: number;
  licenseType?: Product['licenseType'];
  tags?: string[];
  cadFormat?: Product['cadFormat'];
  fileSizeBytes?: number;
  sku?: string;
}

/** Chỉ các trường tác giả được sửa; `id`/`designerId`/`sellerType` do store giữ. */
export interface DesignerProductPatch {
  name?: string;
  description?: string;
  category?: string;
  sku?: string;
  pricePhysical?: number;
  priceDigital?: number;
  tags?: string[];
  licenseType?: Product['licenseType'];
  images?: string[];
  thumbnailUrl?: string;
  status?: Product['status'];
  cadFileUrl?: string;
  cadFormat?: Product['cadFormat'];
  fileSizeBytes?: number;
}

/** Trường thuộc "asset" — đã bán thì không được đổi (P0-9 / fn_asset_sold). */
const LOCKED_WHEN_SOLD = ['licenseType', 'cadFileUrl', 'cadFormat', 'fileSizeBytes'] as const;

function asProductLicense(raw: unknown): ProductLicense {
  return raw === 'Commercial' || raw === 'Exclusive' ? raw : 'Standard';
}

function requireText(value: unknown, message: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new MockDesignerError('invalid', message);
  }
  return value.trim();
}

function requirePrice(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new MockDesignerError('invalid', `${field} phải là số không âm.`);
  }
  return value;
}

function requireOwnedProduct(
  state: MarketplaceMockState,
  productId: string,
  designerId: string
): Product {
  const owner = requireText(designerId, 'Thiếu designerId của tác giả demo.');
  const product = state.products.find((item) => item.id === productId);
  if (!product) {
    throw new MockDesignerError('not_found', `Ấn phẩm demo không tồn tại: ${productId}`);
  }
  if ((product.designerId ?? '') !== owner) {
    throw new MockDesignerError('forbidden', 'Ấn phẩm này thuộc tác giả khác — không có quyền.');
  }
  return product;
}

/** Ấn phẩm của CHÍNH tác giả (gồm cả bản nháp/chờ duyệt); tác giả khác không thấy. */
export function listOwnProducts(
  state: MarketplaceMockState,
  designerId: string
): Product[] {
  const owner = typeof designerId === 'string' ? designerId.trim() : '';
  if (!owner) return [];
  return state.products.filter((product) => product.designerId === owner);
}

/** Dòng đơn digital đã bán của sản phẩm (đã thanh toán, chưa huỷ/hoàn tiền). */
function soldLine(
  state: MarketplaceMockState,
  productId: string
): { version: string; license: ProductLicense } | null {
  for (const order of state.orders) {
    if (order.payment.isPaid !== true) continue;
    if (order.payment.status === 'refunded' || order.status === 'cancelled') continue;
    const line = order.items.find(
      (item) => item.type === 'digital' && item.productId === productId
    );
    if (line) {
      return {
        version: line.version || DEMO_ASSET_VERSION,
        license: asProductLicense(line.license),
      };
    }
  }
  return null;
}

/** Đã bán (mock order digital đã thanh toán, chưa hoàn tiền) ⇒ asset bất biến. */
export function isProductSold(state: MarketplaceMockState, productId: string): boolean {
  return soldLine(state, productId) !== null;
}

/** Phiên bản/giấy phép công bố của listing; ấn phẩm đã bán lấy snapshot từ dòng đơn. */
export function getListingSnapshot(
  state: MarketplaceMockState,
  productId: string,
  designerId: string
): DesignerListingSnapshot {
  const product = requireOwnedProduct(state, productId, designerId);
  const sold = soldLine(state, productId);
  return sold
    ? { version: sold.version, license: sold.license, sold: true }
    : {
        version: DEMO_ASSET_VERSION,
        license: asProductLicense(product.licenseType),
        sold: false,
      };
}

/** Tạo hồ sơ ấn phẩm mock ở trạng thái `draft` — CHỈ metadata, không có tệp thật. */
export function createProduct(
  state: MarketplaceMockState,
  designerId: string,
  input: CreateDesignerProductInput
): MutationResult<Product> {
  const owner = requireText(designerId, 'Thiếu designerId của tác giả demo.');
  const name = requireText(input.name, 'Ấn phẩm demo cần tên.');
  const category = requireText(input.category, 'Ấn phẩm demo cần danh mục.');
  const pricePhysical = requirePrice(input.pricePhysical ?? 0, 'Giá in');
  const priceDigital = requirePrice(input.priceDigital ?? 0, 'Giá tệp số');
  if (input.licenseType !== undefined && !isKnownProductLicense(input.licenseType)) {
    throw new MockDesignerError('invalid', 'Giấy phép phải là Standard / Commercial / Exclusive.');
  }
  if (
    input.fileSizeBytes !== undefined &&
    (!Number.isInteger(input.fileSizeBytes) || input.fileSizeBytes < 0)
  ) {
    throw new MockDesignerError('invalid', 'Dung lượng tệp demo không hợp lệ.');
  }

  let index = state.products.length + 1;
  let id = `demo-product-mock-${index}`;
  while (state.products.some((item) => item.id === id)) {
    index += 1;
    id = `demo-product-mock-${index}`;
  }
  const displayName =
    state.actors.find((actor) => actor.id === owner)?.displayName ?? owner;

  const product: Product = {
    id,
    name,
    category,
    designer: displayName,
    designerId: owner,
    sku: input.sku?.trim() || `DEMO-${String(index).padStart(4, '0')}`,
    pricePhysical,
    priceDigital,
    images: [],
    description: input.description?.trim() ?? '',
    features: [],
    specs: {
      dimensions: '—',
      weight: '—',
      resolution: '—',
      infillDefault: '—',
      technology: '—',
    },
    supportedMaterials: [],
    colors: [],
    tags: input.tags ?? [],
    badge: '[DEMO]',
    rating: 0,
    reviewsCount: 0,
    printsCount: 0,
    printTime: '—',
    licenseType: input.licenseType ?? 'Standard',
    cadFormat: input.cadFormat,
    fileSizeBytes: input.fileSizeBytes,
    status: 'draft',
    sellerType: 'designer',
  };
  return {
    state: { ...state, products: [...state.products, product] },
    value: product,
  };
}

/**
 * Sửa ấn phẩm của chính tác giả khi CHƯA xuất bản. Trạng thái chỉ nhận nháp/chờ duyệt;
 * đăng bán phải qua `publishProduct`. Ấn phẩm đã bán: từ chối đổi asset TRƯỚC khi xét
 * trạng thái (lý do cụ thể hơn cho người dùng).
 */
export function updateProduct(
  state: MarketplaceMockState,
  productId: string,
  designerId: string,
  patch: DesignerProductPatch
): MutationResult<Product> {
  const product = requireOwnedProduct(state, productId, designerId);

  if (isProductSold(state, productId)) {
    const touched = LOCKED_WHEN_SOLD.find(
      (field) => patch[field] !== undefined && patch[field] !== product[field]
    );
    if (touched) {
      throw new MockDesignerError(
        'sold_immutable',
        'Ấn phẩm đã bán: không đổi được tệp, giấy phép hay phiên bản (demo).'
      );
    }
  }

  if (!isDesignerEditableStatus(product.status)) {
    throw new MockDesignerError(
      'not_editable',
      'Sản phẩm đã xuất bản/lưu trữ: chỉ quản trị viên được sửa.'
    );
  }
  if (patch.status !== undefined && !isDesignerEditableStatus(patch.status)) {
    throw new MockDesignerError(
      'invalid',
      'Chỉ đổi được sang nháp/chờ duyệt — đăng bán dùng thao tác Đăng bán (demo).'
    );
  }

  const next: Product = { ...product };
  if (patch.name !== undefined) next.name = requireText(patch.name, 'Tên ấn phẩm không được rỗng.');
  if (patch.category !== undefined) {
    next.category = requireText(patch.category, 'Danh mục ấn phẩm không được rỗng.');
  }
  if (patch.description !== undefined) next.description = patch.description;
  if (patch.sku !== undefined) next.sku = patch.sku.trim();
  if (patch.pricePhysical !== undefined) {
    next.pricePhysical = requirePrice(patch.pricePhysical, 'Giá in');
  }
  if (patch.priceDigital !== undefined) {
    next.priceDigital = requirePrice(patch.priceDigital, 'Giá tệp số');
  }
  if (patch.tags !== undefined) next.tags = patch.tags.filter((tag) => typeof tag === 'string');
  if (patch.licenseType !== undefined) {
    if (!isKnownProductLicense(patch.licenseType)) {
      throw new MockDesignerError('invalid', 'Giấy phép phải là Standard / Commercial / Exclusive.');
    }
    next.licenseType = patch.licenseType;
  }
  if (patch.images !== undefined) next.images = patch.images.filter((url) => typeof url === 'string');
  if (patch.thumbnailUrl !== undefined) next.thumbnailUrl = patch.thumbnailUrl;
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.cadFileUrl !== undefined) next.cadFileUrl = patch.cadFileUrl;
  if (patch.cadFormat !== undefined) next.cadFormat = patch.cadFormat;
  if (patch.fileSizeBytes !== undefined) {
    if (!Number.isInteger(patch.fileSizeBytes) || patch.fileSizeBytes < 0) {
      throw new MockDesignerError('invalid', 'Dung lượng tệp demo không hợp lệ.');
    }
    next.fileSizeBytes = patch.fileSizeBytes;
  }

  return {
    state: {
      ...state,
      products: state.products.map((item) => (item.id === productId ? next : item)),
    },
    value: next,
  };
}

/**
 * Đăng bán (mock đóng vai admin duyệt). Idempotent khi đã published; ấn phẩm lưu trữ
 * hoặc trạng thái lạ bị từ chối. Thiếu tên/danh mục/giá/giấy phép ⇒ `invalid`.
 */
export function publishProduct(
  state: MarketplaceMockState,
  productId: string,
  designerId: string
): MutationResult<Product> {
  const product = requireOwnedProduct(state, productId, designerId);
  if (isPublishedStatus(product.status)) return { state, value: product };
  if (!isDesignerEditableStatus(product.status)) {
    throw new MockDesignerError('not_editable', 'Ấn phẩm đang lưu trữ — không đăng bán được.');
  }

  const issues: string[] = [];
  if (!product.name.trim()) issues.push('thiếu tên');
  if (!product.category.trim()) issues.push('thiếu danh mục');
  const channels = productSellableChannels(product);
  if (!channels.physical && !channels.digital) issues.push('giá phải lớn hơn 0 ở ít nhất một kênh');
  if (!isKnownProductLicense(product.licenseType)) issues.push('thiếu giấy phép hợp lệ');
  if (issues.length > 0) {
    throw new MockDesignerError(
      'invalid',
      `Chưa đủ điều kiện đăng bán (demo): ${issues.join(' · ')}.`
    );
  }

  const published: Product = { ...product, status: 'published' };
  return {
    state: {
      ...state,
      products: state.products.map((item) => (item.id === productId ? published : item)),
    },
    value: published,
  };
}

/** Xoá ấn phẩm của chính tác giả; ấn phẩm đã bán KHÔNG xoá được (asset bất biến). */
export function deleteProduct(
  state: MarketplaceMockState,
  productId: string,
  designerId: string
): MutationResult<Product> {
  const product = requireOwnedProduct(state, productId, designerId);
  if (isProductSold(state, productId)) {
    throw new MockDesignerError(
      'sold_immutable',
      'Ấn phẩm đã bán: không xoá được để giữ quyền tải của người mua (demo).'
    );
  }
  if (!isDesignerEditableStatus(product.status)) {
    throw new MockDesignerError(
      'not_editable',
      'Sản phẩm đã xuất bản/lưu trữ: chỉ quản trị viên được xoá.'
    );
  }
  return {
    state: { ...state, products: state.products.filter((item) => item.id !== productId) },
    value: product,
  };
}
