/**
 * productImageService — upload ảnh listing lên bucket PUBLIC `product-images` (B-5).
 *
 * VÌ SAO CẦN
 * ----------
 * Trước B-5 wizard designer tạo sản phẩm với `images: []` và không có đường gắn ảnh, nên
 * gate publish (≥1 ảnh THẬT) không thể thoả. Bucket `product-images` là public read + 10 MB;
 * policy `vcube_product_images_designer_rw` (đã áp 2026-11-12) cho designer ghi trong thư mục
 * `<auth.uid()>/…`.
 *
 * HỢP ĐỒNG
 * - Path: `<uid>/<uuid>.<ext>` (cấp 1 = uid — đúng `storage.foldername(name))[1]` của policy).
 * - Chỉ PNG/JPEG/WEBP, ≤ 10 MB (khớp `file_size_limit` của bucket).
 * - Trả URL public qua `getPublicUrl`; lỗi NÉM Error tiếng Việt — UI không được báo thành công giả.
 * - KHÔNG lưu ảnh vào localStorage/order; KHÔNG dùng service-role key (chỉ key publishable).
 */

import { supabase } from '../supabase/client';
import { createStorageObjectId, isValidOwnerId } from '../integrations/fileStorage';

export const PRODUCT_IMAGE_BUCKET = 'product-images';
export const MAX_PRODUCT_IMAGE_BYTES = 10 * 1024 * 1024;

export const ALLOWED_PRODUCT_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type ProductImageContentType = (typeof ALLOWED_PRODUCT_IMAGE_TYPES)[number];

const EXT_BY_TYPE: Record<ProductImageContentType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const TYPE_BY_EXT: Record<string, ProductImageContentType> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export type ProductImageValidationCode = 'no_file' | 'empty_file' | 'too_large' | 'unsupported_type';

export type ProductImageValidation =
  | { ok: true; contentType: ProductImageContentType; extension: string }
  | { ok: false; code: ProductImageValidationCode; message: string };

export interface UploadedProductImage {
  /** URL public (bucket public) — giá trị ghi vào `products.images`. */
  url: string;
  /** Path trong bucket, dùng để xoá/compensation. */
  path: string;
  contentType: ProductImageContentType;
  sizeBytes: number;
}

/** Tối thiểu những gì service dùng — cho phép mock trong unit test, không gọi mạng. */
export interface ProductImageStorageClient {
  storage: {
    from(bucket: string): {
      upload(
        path: string,
        file: Blob | File,
        options?: { upsert?: boolean; contentType?: string }
      ): Promise<{ error: { message: string } | null }>;
      getPublicUrl(path: string): { data: { publicUrl: string } };
      remove(paths: string[]): Promise<{ error: { message: string } | null }>;
    };
  };
}

function extensionOf(fileName: string): string {
  const base = String(fileName || '').trim().split(/[\\/]/).pop() || '';
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase();
}

/**
 * Validate ảnh trước khi upload. Ưu tiên MIME (`file.type`); trình duyệt đôi khi trả rỗng cho
 * file kéo-thả nên fallback theo đuôi. Lỗi trả `code` + `message` tiếng Việt cho UI.
 */
export function validateProductImageFile(
  file: { name?: string; size?: number; type?: string } | null | undefined
): ProductImageValidation {
  if (!file || !file.name) {
    return { ok: false, code: 'no_file', message: 'Chưa chọn ảnh sản phẩm.' };
  }
  const rawType = String(file.type || '').trim().toLowerCase();
  const contentType = (
    (ALLOWED_PRODUCT_IMAGE_TYPES as readonly string[]).includes(rawType)
      ? rawType
      : TYPE_BY_EXT[extensionOf(file.name)]
  ) as ProductImageContentType | undefined;

  if (!contentType) {
    return {
      ok: false,
      code: 'unsupported_type',
      message: `Ảnh "${file.name}" không đúng định dạng. Chỉ nhận PNG, JPG/JPEG hoặc WEBP.`,
    };
  }
  const size = typeof file.size === 'number' ? file.size : -1;
  if (size <= 0) {
    return { ok: false, code: 'empty_file', message: `Ảnh "${file.name}" rỗng hoặc không đọc được dung lượng.` };
  }
  if (size > MAX_PRODUCT_IMAGE_BYTES) {
    return {
      ok: false,
      code: 'too_large',
      message: `Ảnh "${file.name}" vượt giới hạn 10 MB (hiện ${(size / (1024 * 1024)).toFixed(1)} MB).`,
    };
  }
  return { ok: true, contentType, extension: EXT_BY_TYPE[contentType] };
}

/**
 * Path Storage: `<uid>/<uuid>.<ext>` — cấp 1 PHẢI là uid của người đăng nhập (policy).
 * NÉM lỗi khi uid/định dạng không hợp lệ, không trả path "đoán".
 */
export function buildProductImagePath(
  userId: string | null | undefined,
  contentType: ProductImageContentType,
  objectId?: string
): string {
  if (!isValidOwnerId(userId)) {
    throw new Error('Không xác định được chủ sở hữu ảnh (thiếu phiên đăng nhập hợp lệ).');
  }
  const extension = EXT_BY_TYPE[contentType];
  if (!extension) {
    throw new Error('Định dạng ảnh không hợp lệ để lưu trữ.');
  }
  const id = objectId ?? createStorageObjectId();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error('Mã định danh ảnh không hợp lệ.');
  }
  return `${String(userId).trim()}/${id}.${extension}`;
}

/**
 * Upload 1 ảnh listing. Thứ tự: validate → upload (`upsert:false`) → lấy public URL.
 * NÉM Error tiếng Việt ở mọi nhánh lỗi (không trả URL giả).
 */
export async function uploadProductImage(
  file: File,
  userId: string | null | undefined,
  client: ProductImageStorageClient = supabase as unknown as ProductImageStorageClient
): Promise<UploadedProductImage> {
  const validation = validateProductImageFile(file);
  if (validation.ok === false) {
    throw new Error(validation.message);
  }

  const path = buildProductImagePath(userId, validation.contentType);
  const bucket = client.storage.from(PRODUCT_IMAGE_BUCKET);
  const { error } = await bucket.upload(path, file, {
    upsert: false,
    contentType: validation.contentType,
  });
  if (error) {
    throw new Error(`Không tải được ảnh lên kho ảnh sản phẩm: ${error.message}`);
  }

  const { data } = bucket.getPublicUrl(path);
  const url = data?.publicUrl || '';
  if (!url) {
    throw new Error('Đã tải ảnh nhưng không lấy được đường dẫn công khai — thử lại.');
  }
  return { url, path, contentType: validation.contentType, sizeBytes: file.size };
}

/** Xoá ảnh đã upload (đổi ý/huỷ form). Best-effort: lỗi chỉ cảnh báo, không che lỗi gốc. */
export async function removeProductImage(
  path: string,
  client: ProductImageStorageClient = supabase as unknown as ProductImageStorageClient
): Promise<void> {
  if (!path) return;
  try {
    const { error } = await client.storage.from(PRODUCT_IMAGE_BUCKET).remove([path]);
    if (error) console.warn('[productImage] Không xoá được ảnh (bỏ qua):', error.message);
  } catch (err) {
    console.warn('[productImage] Không xoá được ảnh (bỏ qua):', err);
  }
}
