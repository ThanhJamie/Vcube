import React, { useState } from 'react';
import type { WarrantyClaim, WarrantyClaimStatus } from '@/types/warranty';
import { Badge, Button, DataTable, Field, Modal, Select } from '@frontend/ui';
import type { DataTableColumn } from '@frontend/ui';
import { EMPTY_VALUE, formatDateTime } from '@frontend/lib/format';

interface AdminWarrantyPanelProps {
  claims: WarrantyClaim[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** Trả `true` khi đã ghi được xuống DB. */
  onSave: (claim: WarrantyClaim, status: WarrantyClaimStatus, resolution: string) => Promise<boolean>;
}

const STATUS_LABEL: Record<WarrantyClaimStatus, string> = {
  submitted: 'Mới gửi',
  reviewing: 'Đang xem xét',
  approved: 'Chấp nhận',
  rejected: 'Từ chối',
  resolved: 'Đã xử lý xong',
};
const STATUS_VARIANT: Record<WarrantyClaimStatus, 'warning' | 'info' | 'success' | 'danger' | 'neutral'> = {
  submitted: 'warning',
  reviewing: 'info',
  approved: 'success',
  rejected: 'danger',
  resolved: 'neutral',
};

/** Yêu cầu bảo hành của khách: xem, đổi trạng thái, ghi kết quả. Chỉ trình bày — lệnh ghi do cha truyền vào. */
export const AdminWarrantyPanel: React.FC<AdminWarrantyPanelProps> = ({ claims, loading, error, onRetry, onSave }) => {
  const [editing, setEditing] = useState<WarrantyClaim | null>(null);
  const [status, setStatus] = useState<WarrantyClaimStatus>('reviewing');
  const [resolution, setResolution] = useState('');
  const [saving, setSaving] = useState(false);

  const open = (claim: WarrantyClaim) => {
    setEditing(claim);
    setStatus(claim.status);
    setResolution(claim.resolution);
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      if (await onSave(editing, status, resolution)) setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  const columns: DataTableColumn<WarrantyClaim>[] = [
    { key: 'date', header: 'Ngày gửi', sortable: true, value: (c) => c.createdAt, render: (c) => formatDateTime(c.createdAt) },
    { key: 'order', header: 'Đơn', value: (c) => c.orderNumber ?? '', render: (c) => <span className="font-mono">{c.orderNumber ?? EMPTY_VALUE}</span> },
    { key: 'reason', header: 'Sự cố', value: (c) => c.reason, cellClassName: 'max-w-[16rem] truncate' },
    {
      key: 'status',
      header: 'Trạng thái',
      value: (c) => c.status,
      render: (c) => (
        <Badge variant={STATUS_VARIANT[c.status]} dot>
          {STATUS_LABEL[c.status]}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      render: (c) => (
        <Button variant="secondary" size="sm" aria-label={`Xử lý yêu cầu bảo hành đơn ${c.orderNumber ?? c.id}`} onClick={() => open(c)}>
          Xử lý
        </Button>
      ),
    },
  ];

  return (
    <>
      <DataTable<WarrantyClaim>
        columns={columns}
        rows={claims}
        getRowId={(c) => c.id}
        caption="Yêu cầu bảo hành"
        tableLabel="Yêu cầu bảo hành"
        defaultSort={[{ key: 'date', direction: 'desc' }]}
        loading={loading && claims.length === 0}
        error={error ?? undefined}
        errorTitle="Không tải được yêu cầu bảo hành"
        onRetry={onRetry}
        emptyTitle="Chưa có yêu cầu bảo hành nào"
        emptyDescription="Khách gửi yêu cầu từ trang đơn hàng của họ; yêu cầu mới sẽ hiện ở đây."
        onRowClick={open}
      />
      {editing && (
        <Modal open onClose={() => !saving && setEditing(null)} size="md" title={`Bảo hành đơn ${editing.orderNumber ?? EMPTY_VALUE}`}>
          <div className="space-y-4 text-xs">
            <div className="space-y-1">
              <p className="font-semibold text-fg">{editing.reason}</p>
              <p className="whitespace-pre-line text-fg-muted">{editing.description || EMPTY_VALUE}</p>
              <p className="text-fg-subtle">Gửi lúc {formatDateTime(editing.createdAt)}</p>
            </div>
            <Field label="Trạng thái" optionalLabel={null}>
              {(control) => (
                <Select
                  {...control}
                  value={status}
                  onChange={(e) => setStatus(e.target.value as WarrantyClaimStatus)}
                  options={(Object.keys(STATUS_LABEL) as WarrantyClaimStatus[]).map((k) => ({ value: k, label: STATUS_LABEL[k] }))}
                />
              )}
            </Field>
            <Field label="Kết quả xử lý (khách sẽ đọc được)" optionalLabel={null}>
              {(control) => (
                <textarea
                  {...control}
                  rows={4}
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  className="w-full rounded-md border border-line-control bg-surface px-3 py-2 text-sm text-fg focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="Ví dụ: đã in lại, gửi đổi trong 3 ngày"
                />
              )}
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" disabled={saving} onClick={() => setEditing(null)}>
                Đóng
              </Button>
              <Button size="sm" loading={saving} loadingLabel="Đang lưu…" onClick={() => void save()}>
                Lưu
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};
