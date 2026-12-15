/**
 * DesignerModelsTable — phần TRÌNH BÀY bảng ấn phẩm của DesignerModelsManagerTab (M2-01).
 *
 * Tách khỏi tab để giữ file ≤800 dòng. Không giữ state/nghiệp vụ: mọi thao tác (đổi trạng
 * thái, sửa, xem 3D, xoá, đăng bán mock) do tab truyền qua callback; owner A/B và luật
 * sold-asset nằm ở `mock/designer.ts`, không ở đây. Hành vi live/mock không đổi.
 */
import React, { useMemo } from 'react';
import { Product } from '../../../types';
import { Button, DataTable, EmptyState, Icon } from '@frontend/ui';
import type { DataTableColumn } from '@frontend/ui';
import { formatCurrency } from '@frontend/lib/format';
import { safeImageUrl } from '@frontend/lib/productImage';
import {
  isDesignerEditableStatus,
  isDraftStatus,
  isPublishedStatus,
  isUnderReviewStatus,
  normalizeProductStatus,
  productStatusLabel,
} from '@frontend/lib/productStatus';

/** Nhãn VI cho enum giấy phép — UI không render thô `Standard`/`Commercial`. */
export const LICENSE_LABELS: Record<string, string> = {
  Standard: 'Tiêu chuẩn',
  Commercial: 'Thương mại',
  Exclusive: 'Độc quyền',
};

/** Nhãn danh mục — giá trị `category` trong DB là slug kỹ thuật, không render thô. */
export const CATEGORY_LABELS: Record<string, string> = {
  mechanical: 'Cơ khí',
  iot: 'Vỏ hộp IoT',
  robotics: 'Robot',
  art: 'Nghệ thuật',
  tools: 'Công cụ',
};

export interface DesignerModelsTableProps {
  rows: Product[];
  mockMode: boolean;
  /** Đổi nháp ↔ chờ duyệt (mock: ghi mock store qua tab). */
  onToggleStatus: (product: Product) => void;
  onOpenEdit: (product: Product) => void;
  onPreview: (product: Product) => void;
  onDelete: (product: Product) => void;
  /** Chỉ mock mode: đăng bán ấn phẩm nháp/chờ duyệt. */
  onPublish?: (product: Product) => void | Promise<void>;
  onNavigateToUpload: () => void;
}

export const DesignerModelsTable: React.FC<DesignerModelsTableProps> = ({
  rows,
  mockMode,
  onToggleStatus,
  onOpenEdit,
  onPreview,
  onDelete,
  onPublish,
  onNavigateToUpload,
}) => {
  /** Cột bảng ấn phẩm dùng primitive `DataTable`. */
  const modelColumns = useMemo<DataTableColumn<Product>[]>(() => [
    {
      key: 'name',
      header: 'Ấn phẩm & SKU',
      value: (p) => p.name,
      render: (prod) => (
        <div className="flex items-center gap-3">
          {safeImageUrl(prod.images?.[0]) ? (
            <img src={safeImageUrl(prod.images?.[0])} alt={prod.name} className="size-12 shrink-0 rounded-md border border-line bg-surface-muted object-cover" />
          ) : (
            <span className="grid size-12 shrink-0 place-items-center rounded-md border border-line bg-surface-muted text-fg-muted">
              <Icon name="deployed_code" size={20} />
            </span>
          )}
          <div>
            <span className="block font-semibold leading-tight text-fg">{prod.name}</span>
            <div className="mt-0.5 flex items-center gap-2">
              <span className="font-mono text-xs text-fg-muted">SKU: {prod.sku || '—'}</span>
              <span className="rounded-sm bg-surface-muted px-1.5 py-0.5 font-mono text-xs uppercase text-fg-muted">
                {CATEGORY_LABELS[prod.category] ?? prod.category}
              </span>
            </div>
          </div>
        </div>
      ),
    },
    { key: 'designer', header: 'Tác giả', value: (p) => p.designer || '', render: (prod) => <span className="text-sm text-fg-muted">{prod.designer || '—'}</span> },
    {
      key: 'licenseType',
      header: 'Giấy phép',
      value: (p) => p.licenseType || 'Standard',
      render: (prod) => (
        <span className="inline-flex items-center rounded-full border border-primary/20 bg-primary-tint px-2.5 py-1 text-xs font-medium text-primary">
          {LICENSE_LABELS[prod.licenseType || 'Standard'] ?? 'Tiêu chuẩn'}
        </span>
      ),
    },
    { key: 'priceDigital', header: 'Giá tải tệp số', numeric: true, value: (p) => p.priceDigital ?? 0, render: (prod) => <span className="font-semibold text-fg">{formatCurrency(prod.priceDigital)}</span> },
    { key: 'pricePhysical', header: 'Giá in 3D vật lý', numeric: true, value: (p) => p.pricePhysical ?? 0, render: (prod) => <span className="font-semibold text-fg">{formatCurrency(prod.pricePhysical)}</span> },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      value: (p) => normalizeProductStatus(p.status),
      render: (prod) => {
        const underReview = isUnderReviewStatus(prod.status);
        const draft = isDraftStatus(prod.status);
        const published = isPublishedStatus(prod.status);
        return (
          <div className="flex flex-col items-center gap-1">
          <button
            onClick={() => onToggleStatus(prod)}
            title={
              mockMode
                ? 'Bấm để đổi giữa nháp và chờ duyệt (demo). Đăng bán dùng nút Đăng bán (demo).'
                : 'Bấm để đổi trạng thái xuất bản (chỉ nháp/chờ duyệt; publish do quản trị viên)'
            }
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              underReview
                ? 'border-warning/20 bg-warning-tint text-warning'
                : draft
                  ? 'border-line bg-surface-muted text-fg-muted'
                  : published
                    ? 'border-positive/20 bg-positive-tint text-positive'
                    : 'border-line bg-surface-muted text-fg-muted'
            }`}
          >
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full ${
                underReview ? 'bg-warning' : draft ? 'bg-fg-subtle' : published ? 'bg-positive' : 'bg-fg-subtle'
              }`}
            />
            {productStatusLabel(prod.status)}
          </button>
          {draft && prod.rejectReason ? (
            <span className="max-w-[16rem] text-xs text-danger" title={prod.rejectReason}>
              Bị từ chối: {prod.rejectReason}
            </span>
          ) : null}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Hành động',
      align: 'right',
      render: (prod) => (
        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
          {mockMode && isDesignerEditableStatus(prod.status) ? (
            <Button
              size="sm"
              variant="primary"
              onClick={() => void onPublish?.(prod)}
              leadingIcon={<Icon name="storefront" size={16} />}
            >
              Đăng bán (demo)
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onOpenEdit(prod)}
            leadingIcon={<Icon name="edit" size={16} />}
          >
            {'Sửa & giá'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onPreview(prod)}
            leadingIcon={<Icon name="view_in_ar" size={16} />}
          >
            Xem 3D
          </Button>
          <Button
            iconOnly
            size="sm"
            variant="danger-ghost"
            aria-label={`Xoá ${prod.name}`}
            title="Xoá ấn phẩm"
            onClick={() => onDelete(prod)}
            leadingIcon={<Icon name="delete" size={16} />}
          />
        </div>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [mockMode, onPublish, onToggleStatus, onOpenEdit, onPreview, onDelete]);

  return (
    <DataTable<Product>
      columns={modelColumns}
      rows={rows}
      getRowId={(row) => row.id}
      caption="Ấn phẩm của tôi"
      tableLabel="Ấn phẩm của tôi"
      defaultSort={[{ key: 'name', direction: 'asc' }]}
      emptyState={
        <EmptyState
          live
          title="Không tìm thấy ấn phẩm nào phù hợp"
          description="Thử xoá từ khoá hoặc đổi bộ lọc."
          action={<Button variant="primary" size="sm" onClick={onNavigateToUpload}>Đăng tải ấn phẩm mới</Button>}
        />
      }
    />
  );
};
