import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCustomerAdminStore, isB2b, type CustomerRow } from '@frontend/stores/useCustomerAdminStore';
import { dbService } from '../../../../backend/supabase/database';
import { userRoleService } from '../../../../backend/services/userRoleService';
import { RoleChangeAction } from '../roles/RoleChangeAction';
import { ROLE_OPTIONS, roleLabel } from '../roles/roleCopy';
import { AppUserProfile } from '../../../../types';
import { Badge, Button, DataTable, Field, Icon, Input, Modal, Select } from '@frontend/ui';
import type { DataTableColumn } from '@frontend/ui';
import { EMPTY_VALUE, formatCurrency } from '@frontend/lib/format';

export type KycStatus = 'verified' | 'pending_review' | 'rejected' | 'unverified';

export interface KycRow {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  role: string;
  company: string;
  kycStatus: KycStatus;
  accountStatus: string;
  totalOrders: number;
  totalSpent: number;
  notes: string;
}

/** Nhãn VI cho giá trị enum khi HIỂN THỊ — không render thô giá trị DB ra UI. */
const kycStatusLabel = (status: string): string =>
  status === 'verified'
    ? 'Đã duyệt'
    : status === 'pending_review'
      ? 'Chờ duyệt'
      : status === 'rejected'
        ? 'Bị từ chối'
        : status === 'unverified'
          ? 'Chưa xác minh'
          : status;

const kycVariant = (status: KycStatus) =>
  status === 'verified' ? 'success' : status === 'pending_review' ? 'warning' : status === 'rejected' ? 'danger' : 'neutral';

const accountStatusLabel = (status: string): string =>
  status === 'active' ? 'Đang hoạt động' : status === 'suspended' ? 'Tạm khoá' : status;

const toKycRow = (u: AppUserProfile): KycRow => {
  const raw = (u.kycStatus as string) || 'unverified';
  return {
    uid: u.uid,
    displayName: u.displayName || u.email || u.uid,
    email: u.email || '',
    phone: u.phone || '',
    role: (u.role as string) || 'customer',
    company: u.company || '',
    kycStatus: (raw === 'pending' ? 'pending_review' : raw) as KycStatus,
    accountStatus: (u.accountStatus as string) || 'active',
    totalOrders: Number(u.totalOrders || 0),
    totalSpent: Number(u.totalSpent || 0),
    notes: u.notes || '',
  };
};

interface Group3CustomersPanelProps {
  onShowToast?: (message: string) => void;
}

const DetailLine: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex justify-between gap-3">
    <span className="shrink-0 text-fg-subtle">{label}</span>
    <span className="min-w-0 break-words text-right font-medium text-fg">{children || EMPTY_VALUE}</span>
  </div>
);

/** MỘT bảng cho mọi tài khoản (`user_profiles`); hồ sơ khách (`customer_profiles`) chỉ hiện trong chi tiết. */
export const Group3CustomersPanel: React.FC<Group3CustomersPanelProps> = ({ onShowToast }) => {
  // `onShowToast` chỉ để báo lỗi ⇒ giữ trong ref để hàm tải có identity ổn định (không fetch lại mỗi lần App render).
  const onShowToastRef = useRef(onShowToast);
  useEffect(() => { onShowToastRef.current = onShowToast; }, [onShowToast]);

  const { customers, loadCustomers } = useCustomerAdminStore();
  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const [rows, setRows] = useState<KycRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [kycFilter, setKycFilter] = useState('all');
  const [detail, setDetail] = useState<KycRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const list = await dbService.getUsers();
      setRows(Array.isArray(list) ? list.map(toKycRow) : []);
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'lỗi không xác định');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const profileByUid = useMemo(() => {
    const map = new Map<string, CustomerRow>();
    customers.forEach((c) => c.userId && map.set(c.userId, c));
    return map;
  }, [customers]);

  const pendingCount = rows.filter((r) => r.kycStatus === 'pending_review').length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (roleFilter !== 'all' && r.role !== roleFilter && !(roleFilter === 'lab' && r.role === 'workshop')) return false;
      if (kycFilter !== 'all' && r.kycStatus !== kycFilter) return false;
      if (!q) return true;
      const profile = profileByUid.get(r.uid);
      return [r.displayName, r.email, r.company, profile?.companyName, profile?.taxId].some((v) =>
        (v || '').toLowerCase().includes(q),
      );
    });
  }, [rows, search, roleFilter, kycFilter, profileByUid]);

  const decideKyc = async (row: KycRow, status: 'verified' | 'rejected', notes?: string) => {
    const result = await dbService.updateUserKyc(row.uid, status, notes);
    if (!result.success) {
      onShowToast?.(`Cập nhật KYC thất bại: ${result.error || 'lỗi không xác định'}`);
      return;
    }
    setRows((prev) => prev.map((r) => (r.uid === row.uid ? { ...r, kycStatus: status, notes: notes || r.notes } : r)));
    setDetail((d) => (d && d.uid === row.uid ? { ...d, kycStatus: status, notes: notes || d.notes } : d));
    onShowToast?.(
      status === 'verified' ? `Đã duyệt hồ sơ KYC của ${row.displayName}` : `Đã từ chối hồ sơ KYC của ${row.displayName}`,
    );
  };

  const reject = async (row: KycRow) => {
    await decideKyc(row, 'rejected', rejectReason.trim() || 'Hồ sơ định danh chưa hợp lệ.');
    setRejectReason('');
    setDetail(null);
  };

  const columns = useMemo<DataTableColumn<KycRow>[]>(
    () => [
      {
        key: 'user',
        header: 'Tài khoản',
        value: (r) => r.displayName,
        render: (r) => (
          <div className="min-w-0">
            <div className="truncate font-semibold text-fg">{r.displayName}</div>
            <div className="truncate font-mono text-xs text-fg-subtle">{r.email}</div>
          </div>
        ),
        cellClassName: 'max-w-[16rem]',
      },
      {
        key: 'role',
        header: 'Vai trò',
        sortable: true,
        value: (r) => r.role,
        render: (r) => (
          <span className="rounded-sm border border-line bg-surface-muted px-2 py-0.5 text-xs font-medium text-fg-muted">
            {roleLabel(r.role)}
          </span>
        ),
      },
      {
        key: 'kyc',
        header: 'KYC',
        sortable: true,
        value: (r) => r.kycStatus,
        render: (r) => (
          <Badge variant={kycVariant(r.kycStatus)} dot>
            {kycStatusLabel(r.kycStatus)}
          </Badge>
        ),
      },
      {
        key: 'account',
        header: 'Tài khoản',
        value: (r) => r.accountStatus,
        render: (r) => (
          <span className={`text-xs font-semibold ${r.accountStatus === 'active' ? 'text-positive' : 'text-danger'}`}>
            {accountStatusLabel(r.accountStatus)}
          </span>
        ),
      },
      {
        key: 'orders',
        header: 'Đơn',
        numeric: true,
        sortable: true,
        value: (r) => r.totalOrders,
      },
      {
        key: 'actions',
        header: <span className="sr-only">Thao tác</span>,
        align: 'right',
        render: (r) => (
          <div className="flex items-center justify-end gap-1.5">
            {r.kycStatus === 'pending_review' && (
              <>
                <Button variant="primary" size="sm" onClick={() => void decideKyc(r, 'verified')}>
                  Duyệt
                </Button>
                <Button variant="danger-ghost" size="sm" onClick={() => setDetail(r)}>
                  Từ chối
                </Button>
              </>
            )}
            <Button variant="secondary" size="sm" aria-label={`Chi tiết ${r.displayName}`} onClick={() => setDetail(r)}>
              Chi tiết
            </Button>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const profile = detail ? profileByUid.get(detail.uid) : undefined;

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-fg">Người dùng</h2>
            <p className="text-xs tabular-nums text-fg-muted">
              {isLoading && rows.length === 0 ? EMPTY_VALUE : `${rows.length} tài khoản · ${pendingCount} hồ sơ KYC chờ duyệt`}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<Icon name="refresh" size={16} />}
            onClick={() => {
              void load();
              void loadCustomers();
            }}
            disabled={isLoading}
          >
            Tải lại
          </Button>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Tìm theo tên, email, công ty, mã số thuế"
            placeholder="Tìm tên, email, công ty, MST..."
            className="w-full sm:w-72"
          />
          <div className="w-full sm:w-44">
            <Select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Lọc theo vai trò"
              options={[{ value: 'all', label: 'Mọi vai trò' }, ...ROLE_OPTIONS.map((r) => ({ value: r, label: roleLabel(r) }))]}
            />
          </div>
          <div className="w-full sm:w-44">
            <Select
              value={kycFilter}
              onChange={(e) => setKycFilter(e.target.value)}
              aria-label="Lọc theo trạng thái KYC"
              options={[
                { value: 'all', label: 'Mọi trạng thái KYC' },
                { value: 'pending_review', label: 'Chờ duyệt' },
                { value: 'verified', label: 'Đã duyệt' },
                { value: 'rejected', label: 'Bị từ chối' },
                { value: 'unverified', label: 'Chưa xác minh' },
              ]}
            />
          </div>
        </div>
      </div>

      <DataTable<KycRow>
        columns={columns}
        rows={filtered}
        getRowId={(r) => r.uid}
        caption="Danh sách tài khoản"
        tableLabel="Danh sách tài khoản"
        loading={isLoading && rows.length === 0}
        error={loadError ? `Không tải được danh sách tài khoản: ${loadError}` : undefined}
        errorTitle="Không tải được danh sách tài khoản"
        onRetry={() => void load()}
        emptyTitle={rows.length === 0 ? 'Chưa có tài khoản nào' : 'Không có tài khoản nào khớp bộ lọc'}
        emptyDescription={rows.length === 0 ? 'Tài khoản xuất hiện khi có người đăng ký.' : 'Đổi từ khoá hoặc bộ lọc để xem lại.'}
        onRowClick={(r) => setDetail(r)}
      />

      {detail && (
        <Modal
          open
          onClose={() => {
            setDetail(null);
            setRejectReason('');
          }}
          size="lg"
          title={detail.displayName}
        >
          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              <DetailLine label="Email">{detail.email}</DetailLine>
              <DetailLine label="Điện thoại">{detail.phone || profile?.phone || ''}</DetailLine>
              <DetailLine label="Vai trò">{roleLabel(detail.role)}</DetailLine>
              <DetailLine label="Tài khoản">{accountStatusLabel(detail.accountStatus)}</DetailLine>
              <DetailLine label="Đơn / chi tiêu">
                {`${detail.totalOrders} đơn · ${formatCurrency(detail.totalSpent)}`}
              </DetailLine>
              <DetailLine label="Mã tài khoản">
                <span className="font-mono text-fg-muted">{detail.uid}</span>
              </DetailLine>
            </div>

            {profile && isB2b(profile) && (
              <div className="space-y-2 rounded-md border border-line-subtle bg-surface-muted p-3">
                <p className="font-semibold text-fg">Doanh nghiệp (B2B)</p>
                <DetailLine label="Công ty">{profile.companyName || ''}</DetailLine>
                <DetailLine label="Mã số thuế">{profile.taxId || ''}</DetailLine>
                <DetailLine label="Địa chỉ">{profile.businessAddress || ''}</DetailLine>
              </div>
            )}

            <div className="space-y-2 rounded-md border border-line-subtle p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-fg">Xác minh danh tính (KYC)</p>
                <Badge variant={kycVariant(detail.kycStatus)} dot>
                  {kycStatusLabel(detail.kycStatus)}
                </Badge>
              </div>
              {detail.notes && (
                <p className="rounded-md border border-warning/20 bg-warning-tint p-2 text-warning">{detail.notes}</p>
              )}
              <Field label="Lý do từ chối (nên ghi khi từ chối)" optionalLabel={null}>
                {(control) => (
                  <Input
                    {...control}
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Ví dụ: ảnh giấy tờ bị mờ, MST không khớp tên doanh nghiệp"
                  />
                )}
              </Field>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="danger" size="sm" onClick={() => void reject(detail)}>
                  Từ chối KYC
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={detail.kycStatus === 'verified'}
                  onClick={() => void decideKyc(detail, 'verified')}
                >
                  Duyệt KYC
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3">
              <span className="text-fg-muted">Đổi vai trò hoặc cấp quyền nhà thiết kế:</span>
              <RoleChangeAction
                account={detail}
                onChangeRole={userRoleService.changeUserRole}
                onChanged={async () => {
                  await load();
                  setDetail(null);
                }}
                onShowToast={(m) => onShowToastRef.current?.(m)}
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default Group3CustomersPanel;
