import React, { useState, useMemo, useEffect } from 'react';
import { useDesignerAdminStore, DesignerRow } from '@frontend/stores/useDesignerAdminStore';
import { dbService } from '../../../../backend/supabase/database';
import { AppUserProfile } from '../../../../types';
import { Button, EmptyState, Field, Icon, Input, Modal, Skeleton } from '@frontend/ui';

export interface Group2DesignersPanelProps {
  onShowToast?: (message: string) => void;
}

/** Nhãn VI cho `verifiedStatus` (giá trị enum DB) — không render thô ra UI. */
const verifiedStatusLabel = (status: string | null | undefined): string =>
  status === 'Verified'
    ? 'Đã duyệt'
    : status === 'Pending'
      ? 'Chờ duyệt'
      : status === 'Suspended'
        ? 'Tạm đình chỉ'
        : status || '—';

/** Nhà thiết kế: danh sách hồ sơ và trần hoa hồng bản quyền (bảng `designer_profiles`). */
export const Group2DesignersPanel: React.FC<Group2DesignersPanelProps> = ({ onShowToast }) => {
  const { designers, isLoading, error, loadDesigners, updateRoyalty } = useDesignerAdminStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Verified' | 'Pending'>('all');

  useEffect(() => {
    void loadDesigners();
  }, [loadDesigners]);

  // ==========================================================================
  // Danh tính (email / SĐT) KHÔNG nằm trong `designer_profiles` — nó ở `user_profiles`.
  // Ghép theo `designer_profiles.user_id = user_profiles.id`. Không ghép được ⇒ '—'.
  // ==========================================================================
  const [users, setUsers] = useState<AppUserProfile[]>([]);
  const [usersError, setUsersError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const rows = await dbService.getUsers();
        if (alive) {
          setUsers(Array.isArray(rows) ? rows : []);
          setUsersError(null);
        }
      } catch (err: any) {
        if (alive) {
          setUsers([]);
          setUsersError(err?.message || ('lỗi không xác định'));
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const userById = useMemo(() => {
    const map = new Map<string, AppUserProfile>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const [editingDesigner, setEditingDesigner] = useState<DesignerRow | null>(null);
  const [royaltyDraft, setRoyaltyDraft] = useState<number>(10);
  const [isSavingDesigner, setIsSavingDesigner] = useState(false);

  const filteredDesigners = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return designers.filter((d) => {
      const email = d.userId ? userById.get(d.userId)?.email : undefined;
      if (statusFilter !== 'all' && d.verifiedStatus !== statusFilter) return false;
      return (
        !q ||
        d.displayName.toLowerCase().includes(q) ||
        Boolean(d.bio && d.bio.toLowerCase().includes(q)) ||
        Boolean(email && email.toLowerCase().includes(q))
      );
    });
  }, [designers, searchQuery, statusFilter, userById]);

  const handleOpenEdit = (d: DesignerRow) => {
    setEditingDesigner(d);
    // Chưa có giá trị trong DB ⇒ 10% chỉ là ĐIỂM BẮT ĐẦU của thanh trượt; chỉ ghi khi bấm Lưu.
    setRoyaltyDraft(d.royaltyPercent ?? 10);
  };

  const handleSaveDesigner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDesigner) return;
    setIsSavingDesigner(true);
    try {
      const res = await updateRoyalty(editingDesigner.id, royaltyDraft);
      if (!res.success) {
        onShowToast?.(`Lưu hồ sơ designer thất bại: ${res.error || 'lỗi không xác định'}`);
        return; // giữ modal mở để không mất thao tác vừa nhập
      }
      setEditingDesigner(null);
      onShowToast?.(`Đã lưu hoa hồng ${royaltyDraft}% cho ${editingDesigner.displayName}`);
    } finally {
      setIsSavingDesigner(false);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold tracking-tight text-fg">Nhà thiết kế</h2>

      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-surface p-4 rounded-lg border border-line">
        <div className="inline-flex flex-wrap items-center gap-1 bg-surface-muted border border-line p-1 rounded-md text-sm">
          <span className="text-fg-subtle px-1 text-xs uppercase tracking-wider">Xác thực:</span>
          {(['all', 'Verified', 'Pending'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={statusFilter === s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-sm transition-colors cursor-pointer ${
                statusFilter === s ? 'bg-surface text-fg font-semibold shadow-e1' : 'text-fg-muted hover:text-fg'
              }`}
            >
              {s === 'all' ? 'Tất cả' : s === 'Verified' ? 'Đã duyệt' : 'Chờ duyệt'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-full md:w-72">
            <Icon name="search" size={16} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-subtle pointer-events-none" />
            <Field label="Tìm tên nhà thiết kế, email" hideLabel optionalLabel={null}>
              {(control) => (
                <Input
                  {...control}
                  type="text"
                  aria-label="Tìm tên nhà thiết kế, email"
                  placeholder="Tìm tên nhà thiết kế, email..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8"
                />
              )}
            </Field>
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="shrink-0"
            leadingIcon={<Icon name="sync" size={16} className={isLoading ? 'animate-spin motion-reduce:animate-none' : ''} />}
            onClick={() => void loadDesigners()}
            disabled={isLoading}
          >
            Tải lại
          </Button>
        </div>
      </div>

      {usersError !== null && (
        <p className="text-xs text-warning bg-warning-tint border border-warning/20 rounded-md px-3 py-2">
          {`Không ghép được hồ sơ người dùng (email/SĐT) từ user_profiles: ${usersError}`}
        </p>
      )}

      {/* Đang tải */}
      {isLoading && designers.length === 0 && error === null && (
        <div
          role="status"
          aria-label="Đang tải hồ sơ nhà thiết kế từ designer_profiles..."
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          {[0, 1].map((i) => (
            <Skeleton key={i} variant="rect" height="11rem" rounded="lg" />
          ))}
        </div>
      )}

      {/* LỖI THẬT */}
      {error !== null && (
        <div role="alert" className="p-4 bg-danger-tint border border-danger/20 rounded-lg flex items-start gap-3">
          <Icon name="error" size={24} className="text-danger mt-0.5" />
          <div className="flex-1">
            <h4 className="font-semibold text-danger text-sm">
              Không đọc được bảng designer_profiles
            </h4>
            <p className="text-xs text-danger mt-1 font-mono break-all">{error}</p>
            <Button variant="secondary" size="sm" className="mt-2" onClick={() => void loadDesigners()}>
              Thử lại
            </Button>
          </div>
        </div>
      )}

      {error === null && !isLoading && filteredDesigners.length === 0 && (
        <EmptyState
          size="sm"
          title="Chưa có nhà thiết kế nào"
          description={
            designers.length === 0
              ? 'Bảng designer_profiles chưa có bản ghi nào.'
              : 'Không có hồ sơ nhà thiết kế nào khớp bộ lọc hiện tại.'
          }
          icon={<Icon name="draw" size={20} className="text-primary" />}
        />
      )}

      {error === null && filteredDesigners.length > 0 && (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredDesigners.map((d) => {
          const user = d.userId ? userById.get(d.userId) : undefined;
          return (
          <div
            key={d.id}
            className="bg-surface rounded-lg border border-line p-6 hover:shadow-e1 transition-all duration-300 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  {d.avatarUrl ? (
                    <img
                      src={d.avatarUrl}
                      alt={d.displayName}
                      className="w-13 h-13 rounded-md object-cover border border-line shrink-0"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="w-13 h-13 rounded-md border border-line bg-surface-muted text-fg-muted font-semibold flex items-center justify-center shrink-0"
                    >
                      {(d.displayName || '?').charAt(0)}
                    </span>
                  )}
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="font-bold text-fg text-base">{d.displayName || '—'}</h3>
                    </div>
                    <p className="text-xs text-fg-subtle mt-0.5">
                      {user?.email || '—'} • {user?.phone || ('Chưa cập nhật SĐT')}
                    </p>
                    <p className="text-xs text-fg-subtle mt-0.5 font-mono">
                      Xác thực: {verifiedStatusLabel(d.verifiedStatus)}
                      {d.rating !== null ? (<span className="inline-flex items-center gap-1">•<Icon name="star" size={12} aria-hidden="true" />{d.rating}</span>) : ''}
                    </p>
                  </div>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  className="shrink-0"
                  leadingIcon={<Icon name="tune" size={16} />}
                  onClick={() => handleOpenEdit(d)}
                >
                  Cấu Hình
                </Button>
              </div>

              {d.bio && (
                <p className="text-xs text-fg-muted mt-3 line-clamp-2 bg-surface-muted p-2.5 rounded-md border border-line-subtle italic">
                  "{d.bio}"
                </p>
              )}

              <div className="grid grid-cols-2 gap-2 mt-4 p-3 bg-surface-muted rounded-md border border-line-subtle">
                <div>
                  <div className="text-xs text-fg-subtle font-semibold uppercase">Trần hoa hồng</div>
                  <div className="text-lg font-bold text-fg font-mono tabular-nums">
                    {d.royaltyPercent !== null ? `${d.royaltyPercent}%` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-fg-subtle font-semibold uppercase">Đã bán</div>
                  <div className="text-lg font-bold text-fg font-mono tabular-nums">{d.totalSales ?? '—'}</div>
                </div>
              </div>

              {d.portfolioUrl && <p className="mt-2 truncate text-xs text-fg-subtle">{d.portfolioUrl}</p>}
            </div>

            <div className="mt-4 pt-3 border-t border-line-subtle flex items-center justify-between text-xs">
              <span className="text-fg-subtle">
                Gia nhập:{' '}
                {d.createdAt ? new Date(d.createdAt).toLocaleDateString('vi-VN') : '—'}
              </span>
            </div>
          </div>
          );
        })}
      </div>
      )}

      {editingDesigner && (
        <Modal
          open
          onClose={() => setEditingDesigner(null)}
          size="md"
          title="Trần hoa hồng bản quyền"
          description={editingDesigner.displayName}
        >
          <form onSubmit={handleSaveDesigner} className="space-y-4">
              {/* Royalty slider — ghi `royalty_percent` */}
              <Field
                label={
                  <span className="flex items-center justify-between gap-2">
                    <span>Trần Hoa Hồng Bản Quyền (%):</span>
                    <span className="font-mono font-bold tabular-nums text-sm text-fg">{royaltyDraft}%</span>
                  </span>
                }
                optionalLabel={null}
              >
                {(control) => (
                  <div>
                    <input
                      {...control}
                      type="range"
                      min={5}
                      max={25}
                      step={1}
                      value={royaltyDraft}
                      onChange={(e) => setRoyaltyDraft(Number(e.target.value))}
                      className="w-full accent-primary cursor-pointer"
                    />
                    <div className="flex justify-between text-xs text-fg-subtle mt-1 font-mono">
                      <span>Tối thiểu: 5%</span>
                      <span>Mặc định: 10%</span>
                      <span>Tối đa: 25%</span>
                    </div>
                    <p className="text-xs text-fg-subtle mt-1.5">
                      {editingDesigner.royaltyPercent === null
                        ? 'Hiện DB chưa có giá trị royalty_percent cho hồ sơ này. Thanh trượt đang ở 10% chỉ là điểm bắt đầu — bấm Lưu mới ghi.'
                        : 'Giá trị đang lưu trong DB được nạp sẵn vào thanh trượt.'}
                    </p>
                  </div>
                )}
              </Field>

              <div className="flex justify-end gap-2 pt-4 border-t border-line-subtle">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setEditingDesigner(null)}
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={isSavingDesigner}
                >
                  {isSavingDesigner ? ('Đang lưu...') : 'Lưu Vào DB'}
                </Button>
              </div>
            </form>
        </Modal>
      )}
    </div>
  );
};
export default Group2DesignersPanel;
