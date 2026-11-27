/**
 * DemoRoleSwitcher — thanh đổi 4 vai trò DEMO (Task M0-01) + nút đặt lại dữ liệu demo (M0-03).
 *
 * CHỈ render khi `VITE_MOCK_MARKETPLACE=true`. Đổi vai trò chỉ ghi sessionStorage
 * `vcube_demo_role` + state AuthContext: không gọi Supabase, không ghi localStorage,
 * không cấp quyền DB/live. Live mode: component trả `null` (layout không đổi).
 */

import { useAuth } from '@frontend/context/AuthContext';
import { DemoResetButton } from './DemoResetButton';
import { Button, Icon } from '@frontend/ui';
import {
  DEMO_ROLES,
  DEMO_ROLE_LABELS,
  demoRoleFromUserRole,
  isMockMarketplace,
  type DemoRole,
} from '@backend/marketplace/mode';

const DEMO_ROLE_ICONS: Record<DemoRole, string> = {
  buyer: 'person',
  designer: 'palette',
  workshop: 'print',
  admin: 'admin_panel_settings',
};

export function DemoRoleSwitcher() {
  const { role, switchDemoRole } = useAuth();

  if (!isMockMarketplace()) return null;

  const activeRole = demoRoleFromUserRole(role);

  return (
    <section aria-label="Chế độ DEMO" className="border-b border-line bg-surface-muted">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-6">
        <p className="flex items-center gap-1.5 font-sans text-xs text-fg-muted">
          <Icon name="info" size={16} className="shrink-0 text-fg-subtle" />
          <span className="font-mono font-semibold uppercase tracking-wide text-fg">DEMO</span>
          <span className="hidden sm:inline">Dữ liệu mock, không phải giao dịch thật.</span>
        </p>
        <div role="group" aria-label="Chọn vai trò demo" className="flex flex-wrap items-center gap-1.5">
          {DEMO_ROLES.map((demoRole) => {
            const active = demoRole === activeRole;
            return (
              <Button
                key={demoRole}
                type="button"
                size="sm"
                shape="pill"
                variant={active ? 'primary' : 'secondary'}
                aria-pressed={active}
                leadingIcon={<Icon name={DEMO_ROLE_ICONS[demoRole]} size={16} />}
                onClick={() => {
                  void switchDemoRole(demoRole);
                }}
              >
                {DEMO_ROLE_LABELS[demoRole]}
              </Button>
            );
          })}
        </div>
        <div className="sm:ml-auto">
          <DemoResetButton />
        </div>
      </div>
    </section>
  );
}
