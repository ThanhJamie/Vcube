import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DashboardPanelHost, DashboardTabNav, type DashboardTab } from '../dashboard/DashboardTabs';

/**
 * Tab con trong một mục quản trị, lấy từ `?tab=`. `active` = mục cha đang mở: khi bị ẩn
 * (keep-alive) thì giữ nguyên tab cũ, không đọc query của mục khác.
 */
export const AdminSubTabs: React.FC<{ tabs: DashboardTab[]; ariaLabel: string; active: boolean }> = ({
  tabs,
  ariaLabel,
  active,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const param = searchParams.get('tab');
  const requested = tabs.some((tab) => tab.id === param) ? (param as string) : tabs[0].id;
  const [current, setCurrent] = useState(requested);

  useEffect(() => {
    if (active) setCurrent(requested);
  }, [active, requested]);

  return (
    <div className="space-y-4">
      <DashboardTabNav
        tabs={tabs}
        activeId={current}
        ariaLabel={ariaLabel}
        onSelect={(id) => setSearchParams({ tab: id }, { replace: true })}
      />
      <DashboardPanelHost tabs={tabs} activeId={current} />
    </div>
  );
};
