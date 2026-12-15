import React, { useMemo, useState } from 'react';
import type { AdminReviewRow } from '@/types/adminReviews';
import { Badge, Button, DataTable, Select } from '@frontend/ui';
import type { DataTableColumn } from '@frontend/ui';
import { formatDateTime } from '@frontend/lib/format';

interface AdminReviewsPanelProps {
  reviews: AdminReviewRow[];
  loading: boolean;
  error: string | null;
  /** Tên sản phẩm theo id; thiếu ⇒ hiện mã. */
  productName: (id: string) => string | null;
  onModerate: (review: AdminReviewRow, status: 'published' | 'hidden') => void | Promise<void>;
  onRetry: () => void;
}

const TARGET_LABEL: Record<string, string> = { product: 'Sản phẩm', designer: 'Nhà thiết kế', workshop: 'Xưởng in' };
const STATUS_LABEL = { pending: 'Chờ duyệt', published: 'Đang hiện', hidden: 'Đã ẩn' } as const;
const STATUS_VARIANT = { pending: 'warning', published: 'success', hidden: 'neutral' } as const;

/** Duyệt / ẩn đánh giá của khách. Chỉ trình bày: dữ liệu và lệnh ghi do panel cha truyền vào. */
export const AdminReviewsPanel: React.FC<AdminReviewsPanelProps> = ({
  reviews,
  loading,
  error,
  productName,
  onModerate,
  onRetry,
}) => {
  const [filter, setFilter] = useState<'pending' | 'published' | 'hidden' | 'all'>('pending');
  const rows = useMemo(() => reviews.filter((r) => filter === 'all' || r.status === filter), [reviews, filter]);

  const columns: DataTableColumn<AdminReviewRow>[] = [
    { key: 'date', header: 'Ngày', sortable: true, value: (r) => r.createdAt, render: (r) => formatDateTime(r.createdAt) },
    {
      key: 'target',
      header: 'Đối tượng',
      value: (r) => (r.targetType === 'product' ? productName(r.targetId) || r.targetId : r.targetId),
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-fg">
            {r.targetType === 'product' ? productName(r.targetId) || r.targetId : r.targetId}
          </div>
          <div className="text-xs text-fg-subtle">{TARGET_LABEL[r.targetType] ?? r.targetType}</div>
        </div>
      ),
      cellClassName: 'max-w-[14rem]',
    },
    { key: 'rating', header: 'Sao', numeric: true, sortable: true, value: (r) => r.rating, render: (r) => `${r.rating}/5` },
    { key: 'comment', header: 'Nội dung', value: (r) => r.comment, cellClassName: 'max-w-[22rem] truncate' },
    {
      key: 'status',
      header: 'Trạng thái',
      value: (r) => r.status,
      render: (r) => (
        <Badge variant={STATUS_VARIANT[r.status]} dot>
          {STATUS_LABEL[r.status]}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          {r.status !== 'published' && (
            <Button variant="primary" size="sm" onClick={() => void onModerate(r, 'published')}>
              Cho hiện
            </Button>
          )}
          {r.status !== 'hidden' && (
            <Button variant="secondary" size="sm" onClick={() => void onModerate(r, 'hidden')}>
              Ẩn
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="w-full rounded-lg border border-line-subtle bg-surface p-4 sm:w-64">
        <Select
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          aria-label="Lọc đánh giá theo trạng thái"
          options={[
            { value: 'pending', label: 'Chờ duyệt' },
            { value: 'published', label: 'Đang hiện' },
            { value: 'hidden', label: 'Đã ẩn' },
            { value: 'all', label: 'Tất cả' },
          ]}
        />
      </div>
      <DataTable<AdminReviewRow>
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        caption="Đánh giá của khách"
        tableLabel="Đánh giá của khách"
        loading={loading && reviews.length === 0}
        error={error ?? undefined}
        errorTitle="Không tải được đánh giá"
        onRetry={onRetry}
        emptyTitle={filter === 'pending' ? 'Không có đánh giá nào chờ duyệt' : 'Không có đánh giá nào'}
        emptyDescription="Khách gửi đánh giá sau khi nhận hàng; đánh giá chỉ hiện trên trang sản phẩm sau khi bạn cho hiện."
      />
    </div>
  );
};
