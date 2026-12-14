/**
 * Model thuần cho form sản phẩm admin — KHÔNG React, KHÔNG DB.
 *
 * VÌ SAO TÁCH KHỎI COMPONENT (PO A-4)
 * -----------------------------------
 * `AdminProductsPanel` đã 797 dòng (sát trần 800 của `scripts/check-max-lines.mjs`), trong khi
 * hai form tạo/sửa chiếm phần lớn JSX. Tách phần "dựng dữ liệu từ form" ra module thuần để
 * `tests/unit/adminProductFormModel.test.ts` kiểm được mà không cần render.
 *
 * LUẬT DỮ LIỆU (data-honesty §3): form chỉ lưu những gì admin THỰC SỰ nhập. Không seed giá,
 * thông số, ảnh, mô tả mẫu; trường bỏ trống ⇒ rỗng/không khai, không đoán hộ.
 */

import type { Product } from '../../../types';

/**
 * Trạng thái form: giống `Product` nhưng hai trường giá có thể TẠM THỜI TRỐNG ("chưa nhập")
 * trong lúc admin xoá ô. Dùng chung cho cả form TẠO và form SỬA.
 *
 * VÌ SAO KHÔNG dùng `Number(value)`: `Number('') === 0` nên "chưa nhập" sẽ thành giá 0,
 * còn `|| 150000` (bản cũ) biến ô trống thành giá bịa 150.000 rồi ghi vào DB.
 */
export type ProductFormValues = Omit<Partial<Product>, 'pricePhysical' | 'priceDigital'> & {
  pricePhysical?: number;
  priceDigital?: number;
};

/**
 * Bản nháp khi SỬA sản phẩm — đủ mọi trường của `Product` (đọc từ hàng DB) trừ hai giá có thể
 * tạm trống. Khác `ProductFormValues` ở chỗ các trường bắt buộc vẫn bắt buộc.
 */
export type EditableProduct = Omit<Product, 'pricePhysical' | 'priceDigital'> & {
  pricePhysical?: number;
  priceDigital?: number;
};

/**
 * Thông số RỖNG = "chưa khai". Khớp `EMPTY_PRODUCT_SPECS` / `normalizeSpecs()` của
 * `src/backend/supabase/mappers.ts` ⇒ hàng mới và hàng đọc từ DB hiển thị giống nhau.
 */
export const EMPTY_PRODUCT_SPECS: Product['specs'] = {
  dimensions: '',
  weight: '',
  resolution: '',
  infillDefault: '',
  technology: '',
};

/**
 * Trạng thái form cho sản phẩm MỚI: chỉ chứa những gì admin THỰC SỰ nhập/chọn.
 *
 * VÌ SAO (data-honesty §3): bản cũ seed sẵn giá 180.000/45.000, thông số 80 x 80 x 45 mm,
 * khối lượng 65g, danh sách vật liệu, hai màu, ba thẻ, thời gian in '2h 15m', tác giả
 * 'Laytr1x Engineering Team' và một ảnh Unsplash — tất cả bị ghi thẳng vào bảng `products`
 * như thể admin đã khai. Không còn giá trị nào được đoán hộ: ô bắt buộc mà bỏ trống thì
 * CHẶN lưu, các trường form không thu thập thì để RỖNG (đúng như `rowToProduct` đọc từ DB).
 */
export const EMPTY_NEW_PRODUCT_FORM: ProductFormValues = {
  name: '',
  category: 'mechanical',
  // Không sinh mã: SKU do admin tự nhập; để trống ⇒ hiện "Chưa có mã" (data-honesty §3).
  sku: '',
  pricePhysical: undefined,
  priceDigital: undefined,
  images: [],
  description: '',
  // UI-01: sản phẩm mới KHÔNG tự đăng bán — tạo ở dạng nháp để admin tự kiểm điều kiện
  // (ảnh/giá/giấy phép) rồi mới publish. Trước đây form không chọn trạng thái nhưng luôn
  // ghi 'Published' (giá trị DB default) dù thiếu giấy phép.
  status: 'draft',
  // Sản phẩm admin tạo do nền tảng bán ⇒ không đòi designer_id (khác 'designer').
  sellerType: 'platform',
  // Độ sẵn sàng in là lựa chọn HIỆN trên form (select "Sẵn sàng in" là mặc định hiển thị).
  productionReadiness: 'ready_to_print',
  specs: { ...EMPTY_PRODUCT_SPECS },
};

/**
 * Ô nhập tiền: admin xoá trắng ⇒ `undefined` = CHƯA NHẬP, khác hẳn 0 (0 là cấu hình thật:
 * kênh này không bán).
 */
export const parseMoneyInput = (raw: string): number | undefined => {
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/** Chuẩn hoá danh sách URL ảnh: trim, bỏ dòng trống, GIỮ thứ tự (ảnh đầu = ảnh chính). */
export function normalizeImageUrls(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  return images
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .filter((value) => value !== '');
}

/** Chuẩn hoá specs về đúng 5 khoá dạng chuỗi (không có giá trị ⇒ rỗng, không đoán). */
export function normalizeSpecs(specs: Partial<Product['specs']> | undefined): Product['specs'] {
  const pick = (key: keyof Product['specs']): string => {
    const raw = specs?.[key];
    return typeof raw === 'string' ? raw.trim() : '';
  };
  return {
    dimensions: pick('dimensions'),
    weight: pick('weight'),
    resolution: pick('resolution'),
    infillDefault: pick('infillDefault'),
    technology: pick('technology'),
  };
}

/** Cập nhật MỘT trường specs, giữ nguyên các trường còn lại (immutable). */
export function withSpecValue(
  specs: Partial<Product['specs']> | undefined,
  key: keyof Product['specs'],
  value: string,
): Product['specs'] {
  return { ...EMPTY_PRODUCT_SPECS, ...(specs ?? {}), [key]: value };
}

/**
 * Dựng `Product` hoàn chỉnh từ giá trị form TẠO. Hàm THUẦN: không validate (panel đã chặn
 * thiếu tên/ảnh/giá trước khi gọi), không sinh dữ liệu nào ngoài `id` do caller truyền.
 */
export function buildNewProduct(
  form: ProductFormValues & { pricePhysical: number; priceDigital: number },
  featuresText: string,
  id: string,
): Product {
  const images = normalizeImageUrls(form.images);
  return {
    id,
    sku: form.sku?.trim() || '',
    name: form.name?.trim() || '',
    category: form.category || 'mechanical',
    // Form không thu thập tác giả ⇒ để trống, KHÔNG quy kết 'Laytr1x Engineering'.
    designer: '',
    designerId: form.designerId?.trim() || undefined,
    pricePhysical: form.pricePhysical,
    priceDigital: form.priceDigital,
    images,
    // Mô tả KHÔNG bắt buộc: bỏ trống ⇒ rỗng, không viết mô tả bịa.
    description: (form.description ?? '').trim(),
    // Q2: lấy đúng những gì admin nhập. Không nhập gì ⇒ mảng RỖNG (không tự thêm tính năng).
    features: featuresText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
    // KHÔNG bịa thông số / vật liệu / màu / thẻ / thời gian in: form không thu thập chúng
    // ⇒ để RỖNG đúng như `rowToProduct` khi đọc hàng từ DB (mappers.ts).
    specs: normalizeSpecs(form.specs),
    supportedMaterials: [],
    colors: [],
    tags: [],
    rating: 0,
    reviewsCount: 0,
    printsCount: 0,
    printTime: '',
    // UI-01: trạng thái do admin chọn trên form mới (mặc định 'draft'); giấy phép chỉ ghi
    // khi admin đã khai — không tự gán 'Standard' thay admin.
    status: (form.status || 'draft') as Product['status'],
    licenseType: form.licenseType,
    sellerType: form.sellerType || 'platform',
    productionReadiness: form.productionReadiness || 'ready_to_print',
  };
}
