/** Nút + hộp thoại đổi vai trò cho một dòng tài khoản. Lệnh ghi do panel truyền vào. */

import { useState } from 'react';
import { useAuth } from '@frontend/context/AuthContext';
import { Button, Field, Input, Modal, Select } from '@frontend/ui';
import { isMockMarketplace } from '../../../../backend/marketplace/mode';
import { ROLE_OPTIONS, roleConsequences, roleLabel, type RoleOption } from './roleCopy';

interface RoleChangeActionProps {
  account: { uid: string; displayName: string; email: string; role: string };
  onChangeRole: (input: {
    userId: string;
    newRole: RoleOption;
    confirmAdminGrant?: boolean;
  }) => Promise<{ success: boolean; error?: string; warning?: string }>;
  onChanged: () => void | Promise<void>;
  onShowToast?: (message: string) => void;
}

export function RoleChangeAction({ account, onChangeRole, onChanged, onShowToast }: RoleChangeActionProps) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [newRole, setNewRole] = useState<RoleOption | ''>('');
  const [typed, setTyped] = useState('');
  const [saving, setSaving] = useState(false);

  // Cổng marketplace demo chưa có lệnh đổi vai trò.
  if (isMockMarketplace()) return null;

  const isSelf = user?.id === account.uid;
  const phrase = account.email || account.uid;
  const grantsAdmin = newRole === 'admin';
  const ready = newRole !== '' && (!grantsAdmin || typed.trim().toLowerCase() === phrase.toLowerCase());

  const close = () => {
    if (saving) return;
    setOpen(false);
    setNewRole('');
    setTyped('');
  };

  const confirm = async () => {
    if (!ready) return;
    setSaving(true);
    try {
      const res = await onChangeRole({ userId: account.uid, newRole, confirmAdminGrant: grantsAdmin });
      if (res.success) {
        onShowToast?.(
          res.warning ?? `Đã đổi vai trò của ${account.displayName} thành ${roleLabel(newRole)}`
        );
      } else {
        onShowToast?.(`Đổi vai trò thất bại: ${res.error || 'lỗi không xác định'}`);
      }
      // Tải lại cả khi lỗi: có thể vai trò đã đổi một phần hoặc dữ liệu đang cũ.
      await onChanged();
      setOpen(false);
      setNewRole('');
      setTyped('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setOpen(true)}
        disabled={isSelf}
        title={isSelf ? 'Bạn không thể đổi vai trò của chính mình' : undefined}
      >
        Đổi vai trò
      </Button>
      {open && (
        <Modal
          open
          onClose={close}
          size="md"
          role="alertdialog"
          closeOnBackdropClick={false}
          title="Đổi vai trò tài khoản"
          description={`${account.displayName} (${phrase}). Vai trò hiện tại: ${roleLabel(account.role)}.`}
          footer={
            <>
              <Button variant="secondary" onClick={close} disabled={saving}>
                Huỷ
              </Button>
              <Button
                variant={grantsAdmin || account.role === 'admin' ? 'danger' : 'primary'}
                onClick={() => void confirm()}
                disabled={!ready}
                loading={saving}
                loadingLabel="Đang lưu"
              >
                {grantsAdmin ? 'Cấp quyền quản trị' : 'Đổi vai trò'}
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-left text-sm font-normal whitespace-normal">
            <Field label="Vai trò mới" optionalLabel={null}>
              {(control) => (
                <Select
                  {...control}
                  value={newRole}
                  onChange={(e) => {
                    setNewRole(e.target.value as RoleOption | '');
                    setTyped('');
                  }}
                  placeholder="Chọn vai trò"
                  options={ROLE_OPTIONS.filter((r) => r !== account.role).map((r) => ({
                    value: r,
                    label: roleLabel(r),
                  }))}
                  disabled={saving}
                />
              )}
            </Field>
            {newRole !== '' && (
              <ul className="list-disc space-y-1 pl-5 text-fg-muted">
                {roleConsequences(account.role, newRole).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
            {grantsAdmin && (
              <Field label={`Nhập lại "${phrase}" để xác nhận cấp quyền quản trị`} optionalLabel={null}>
                {(control) => (
                  <Input
                    {...control}
                    type="text"
                    autoComplete="off"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    disabled={saving}
                  />
                )}
              </Field>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
