/**
 * AdminProductEditorForm — MỘT form cho cả TẠO và SỬA sản phẩm ở `/admin/products`.
 *
 * VÌ SAO TÁCH (PO A-4)
 * --------------------
 * `AdminProductsPanel` đã 797 dòng (sát trần 800 của `scripts/check-max-lines.mjs`). Form tạo
 * và form sửa chiếm ~370 dòng JSX; tách sang đây để panel chỉ còn danh sách + handler lưu, và
 * để hai luồng nhập liệu dùng CHUNG một bố cục trường. Trước đây form tạo thiếu mô tả / thông
 * số / nhiều ảnh nên admin không thể bổ sung cho listing designer trước khi publish.
 *
 * LUẬT DỮ LIỆU (data-honesty §3)
 * -------------------------------
 * - Không seed ảnh/mô tả/thông số mẫu: trường bỏ trống ⇒ lưu rỗng.
 * - Ảnh chỉ nhận URL do admin dán (repo CHƯA có service upload ảnh public — `assetService`
 *   chỉ cấp signed URL cho bucket CAD riêng tư), nên nhãn ghi rõ "URL".
 * - Ảnh đầu tiên là ảnh chính và không được rỗng — panel chặn lưu bằng toast (giữ nguyên).
 * - Giá 0 là cấu hình thật ("kênh không bán"); publish guard hiện có vẫn quyết định.
 */

import type { FormEvent } from 'react';
import type { Product } from '@/types';
import { CATEGORIES } from '@/data/mockData';
import { Button, Field, Icon, Input, Select } from '@frontend/ui';
import { ADMIN_STATUS_OPTIONS, toAdminSelectStatus } from '@frontend/lib/productStatus';
import type { PublishReadinessIssue } from '@frontend/lib/productPublish';
import {
  EMPTY_PRODUCT_SPECS,
  parseMoneyInput,
  withSpecValue,
  type ProductFormValues,
} from './adminProductFormModel';

export type AdminProductEditorMode = 'create' | 'edit';

export interface AdminProductEditorFormProps {
  mode: AdminProductEditorMode;
  value: ProductFormValues;
  /** Patch một phần giá trị form — panel giữ state để handler lưu dùng chung. */
  onChange: (patch: Partial<ProductFormValues>) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  submitLabel: string;
  /** Chỉ form TẠO: ô "mỗi dòng một tính năng" (Q2 — dữ liệu thật do admin nhập). */
  featuresText?: string;
  onFeaturesTextChange?: (text: string) => void;
  /** Chỉ form SỬA: lý do chưa đủ điều kiện đăng bán (P1-1). */
  publishIssues?: PublishReadinessIssue[];
  /** `true` = lần lưu này BIẾN sản phẩm thành published ⇒ chặn; `false` = chỉ cảnh báo. */
  publishBlocks?: boolean;
}

interface SpecFieldDef {
  key: keyof Product['specs'];
  label: string;
  placeholder: string;
}

const SPEC_FIELDS: SpecFieldDef[] = [
  { key: 'dimensions', label: 'Kích thước (mm)', placeholder: 'VD: 80 × 60 × 40' },
  { key: 'weight', label: 'Khối lượng nhựa (g)', placeholder: 'VD: 65' },
  { key: 'resolution', label: 'Độ phân giải lớp (mm)', placeholder: 'VD: 0.2' },
  { key: 'infillDefault', label: 'Infill mặc định (%)', placeholder: 'VD: 20' },
  { key: 'technology', label: 'Công nghệ in', placeholder: 'VD: FDM' },
];

const TEXTAREA_CLASS =
  'w-full rounded-md border border-line-control bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-subtle focus:outline-none focus:border-primary focus:ring-2 focus:ring-ring';

/**
 * Danh sách URL ảnh — thêm/xoá nhiều dòng. Không có dòng nào ⇒ vẫn hiện MỘT ô trống để admin
 * dán ảnh đầu tiên (không tự chèn ảnh mẫu). Không cho xoá dòng cuối cùng.
 */
function ProductImageUrlsField({
  images,
  onChange,
}: {
  images: string[];
  onChange: (images: string[]) => void;
}) {
  const rows = images.length > 0 ? images : [''];
  const updateAt = (index: number, url: string) => {
    const next = [...rows];
    next[index] = url;
    onChange(next);
  };
  return (
    <Field
      label="Ảnh sản phẩm (URL) *"
      hint="Dán URL ảnh THẬT của sản phẩm — ảnh đầu tiên là ảnh chính. Hệ thống không tự chèn ảnh mẫu."
      optionalLabel={null}
    >
      {(control) => (
        <div className="space-y-2">
          {rows.map((url, index) => (
            <div key={index} className="flex items-center gap-2">
              <Input
                {...(index === 0 ? control : {})}
                type="text"
                aria-required={index === 0 ? 'true' : undefined}
                aria-label={index === 0 ? undefined : `URL ảnh ${index + 1}`}
                placeholder="https://..."
                value={url}
                onChange={(event) => updateAt(index, event.target.value)}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                iconOnly
                aria-label={`Xoá ảnh ${index + 1}`}
                disabled={rows.length === 1}
                onClick={() => {
                  if (rows.length === 1) return;
                  onChange(rows.filter((_, rowIndex) => rowIndex !== index));
                }}
              >
                <Icon name="delete" size={16} />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leadingIcon={<Icon name="add" size={16} />}
            onClick={() => onChange([...rows, ''])}
          >
            Thêm ảnh
          </Button>
        </div>
      )}
    </Field>
  );
}

export function AdminProductEditorForm({
  mode,
  value,
  onChange,
  onSubmit,
  onCancel,
  submitLabel,
  featuresText = '',
  onFeaturesTextChange,
  publishIssues = [],
  publishBlocks = false,
}: AdminProductEditorFormProps) {
  const isCreate = mode === 'create';
  // Hiển thị NGUYÊN giá trị đang gõ (không trim khi render) — trim chỉ ở bước lưu.
  const specs = { ...EMPTY_PRODUCT_SPECS, ...(value.specs ?? {}) };
  const pricePhysicalLabel = isCreate ? 'Giá Bản In (VNĐ) *' : 'Giá Bản In Vật Lý (VNĐ) *';
  const priceDigitalLabel = isCreate ? 'Giá Tệp STL (VNĐ) *' : 'Giá Tệp STL Số (VNĐ) *';

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <Field label="Tên sản phẩm *" required requiredMark="" optionalLabel={null}>
        {(control) => (
          <Input
            {...control}
            type="text"
            placeholder={isCreate ? 'VD: Khớp nối mềm Coupler 8x8mm' : undefined}
            value={value.name || ''}
            onChange={(event) => onChange({ name: event.target.value })}
            required
          />
        )}
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Mã SKU (do bạn tự nhập)" optionalLabel={null}>
          {(control) => (
            <Input
              {...control}
              type="text"
              placeholder="Để trống nếu chưa có mã"
              value={value.sku || ''}
              onChange={(event) => onChange({ sku: event.target.value })}
              className="font-mono"
            />
          )}
        </Field>
        <Field label="Danh mục" optionalLabel={null}>
          {(control) => (
            <Select
              {...control}
              value={value.category || 'mechanical'}
              onChange={(event) => onChange({ category: event.target.value })}
            >
              {CATEGORIES.filter((category) => category.id !== 'all').map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </Select>
          )}
        </Field>
      </div>

      <Field
        label="Mô tả sản phẩm"
        hint="Không bắt buộc. Bỏ trống ⇒ lưu rỗng; hệ thống không viết mô tả mẫu thay bạn."
      >
        {(control) => (
          <textarea
            {...control}
            rows={4}
            value={value.description || ''}
            onChange={(event) => onChange({ description: event.target.value })}
            placeholder="Công năng, vật liệu khuyến nghị, lưu ý khi in…"
            className={TEXTAREA_CLASS}
          />
        )}
      </Field>

      <ProductImageUrlsField
        images={value.images ?? []}
        onChange={(images) => onChange({ images })}
      />

      <div>
        <p className="text-sm font-medium text-fg">Thông số kỹ thuật</p>
        <p className="mt-1 text-xs text-fg-subtle">
          Bỏ trống trường nào ⇒ trường đó hiển thị "—". Chỉ nhập số đo bạn đã kiểm chứng.
        </p>
        <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {SPEC_FIELDS.map((field) => (
            <Field key={field.key} label={field.label} optionalLabel={null}>
              {(control) => (
                <Input
                  {...control}
                  type="text"
                  placeholder={field.placeholder}
                  value={specs[field.key]}
                  onChange={(event) =>
                    onChange({ specs: withSpecValue(value.specs, field.key, event.target.value) })
                  }
                />
              )}
            </Field>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={pricePhysicalLabel} optionalLabel={null}>
          {(control) => (
            <Input
              {...control}
              type="number"
              min={0}
              aria-required="true"
              numeric
              placeholder="Bắt buộc — nhập giá bản in"
              value={value.pricePhysical ?? ''}
              onChange={(event) => onChange({ pricePhysical: parseMoneyInput(event.target.value) })}
            />
          )}
        </Field>
        <Field label={priceDigitalLabel} optionalLabel={null}>
          {(control) => (
            <Input
              {...control}
              type="number"
              min={0}
              aria-required="true"
              numeric
              placeholder="Bắt buộc — nhập giá tệp STL"
              value={value.priceDigital ?? ''}
              onChange={(event) => onChange({ priceDigital: parseMoneyInput(event.target.value) })}
            />
          )}
        </Field>
      </div>
      <p className="text-xs text-fg-muted">
        Bỏ trống ô giá = "chưa nhập": hệ thống chặn lưu và báo thiếu trường, KHÔNG tự quay về 0.
        Nhập đúng số 0 nếu kênh này không bán.
      </p>

      {isCreate && (
        <Field
          label="Tính năng sản phẩm (mỗi dòng một tính năng)"
          hint="Chỉ nhập tính năng đã xác nhận. Bỏ trống ⇒ sản phẩm không có tính năng nào, hệ thống không tự thêm."
          optionalLabel={null}
        >
          {(control) => (
            <textarea
              {...control}
              rows={3}
              value={featuresText}
              onChange={(event) => onFeaturesTextChange?.(event.target.value)}
              placeholder="Để trống nếu chưa xác nhận được tính năng nào"
              className={TEXTAREA_CLASS}
            />
          )}
        </Field>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Độ Sẵn Sàng In" optionalLabel={null}>
          {(control) => (
            <Select
              {...control}
              value={value.productionReadiness || 'ready_to_print'}
              onChange={(event) =>
                onChange({ productionReadiness: event.target.value as Product['productionReadiness'] })
              }
            >
              <option value="ready_to_print">Sẵn sàng in</option>
              <option value="missing_profile">Thiếu hồ sơ cắt lớp</option>
              <option value="cad_review_needed">Cần duyệt CAD</option>
            </Select>
          )}
        </Field>
        <Field label="Trạng thái hiển thị" hint="Đăng bán chỉ khi đủ điều kiện (ảnh thật, giá, giấy phép)." optionalLabel={null}>
          {(control) => (
            <Select
              {...control}
              value={toAdminSelectStatus(value.status)}
              onChange={(event) => onChange({ status: event.target.value as Product['status'] })}
            >
              {ADMIN_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Giấy phép sử dụng" hint="Bắt buộc để đăng bán." optionalLabel={null}>
          {(control) => (
            <Select
              {...control}
              value={value.licenseType || ''}
              onChange={(event) =>
                onChange({ licenseType: (event.target.value || undefined) as Product['licenseType'] })
              }
            >
              <option value="">Chưa khai</option>
              <option value="Standard">Tiêu chuẩn (Standard)</option>
              <option value="Commercial">Thương mại (Commercial)</option>
              <option value="Exclusive">Độc quyền (Exclusive)</option>
            </Select>
          )}
        </Field>
        <Field label="Bên bán" hint="'Tác giả 3D' cần liên kết designer_id bên dưới." optionalLabel={null}>
          {(control) => (
            <Select
              {...control}
              value={value.sellerType || ''}
              onChange={(event) =>
                onChange({ sellerType: (event.target.value || undefined) as Product['sellerType'] })
              }
            >
              <option value="">Chưa khai</option>
              <option value="platform">Nền tảng Laytr1x</option>
              <option value="designer">Tác giả 3D</option>
            </Select>
          )}
        </Field>
        <Field
          label="Designer ID (UUID của tác giả)"
          hint="Chỉ bắt buộc khi Bên bán = Tác giả 3D và đang chuyển sang Đăng bán. Để trống với hàng nền tảng."
          optionalLabel={null}
        >
          {(control) => (
            <Input
              {...control}
              type="text"
              className="font-mono"
              value={value.designerId || ''}
              onChange={(event) => onChange({ designerId: event.target.value.trim() || undefined })}
            />
          )}
        </Field>
      </div>

      {publishIssues.length > 0 && (
        <div className="rounded-md border border-warning/20 bg-warning-tint p-3 text-xs text-fg-muted">
          <p className="font-semibold text-warning">
            {publishBlocks
              ? 'Chưa đủ điều kiện đăng bán'
              : 'Sản phẩm đã đăng bán nhưng còn thiếu (vẫn lưu được)'}
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {publishIssues.map((issue) => (
              <li key={`${issue.code}-${issue.field}`}>{issue.message}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex justify-end gap-2 border-t border-line-subtle pt-4">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Hủy
        </Button>
        <Button type="submit" variant="primary">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
