/**
 * DemoResetButton — đặt lại dữ liệu demo về seed (Task M0-03).
 *
 * Chỉ dùng trong mock mode: gọi `getMarketplace().reset()` (xoá state sessionStorage
 * `vcube_mock_marketplace_v1`) rồi reload. Vai trò demo `vcube_demo_role` được GIỮ NGUYÊN.
 * Không gọi Supabase/DB; reset lỗi thì không reload, hiện chữ nhỏ báo lỗi.
 */

import { useState } from 'react';
import { getMarketplace } from '@backend/marketplace';
import { isMockMarketplace } from '@backend/marketplace/mode';
import { Button, Icon } from '@frontend/ui';

export function DemoResetButton() {
  const [failed, setFailed] = useState(false);

  if (!isMockMarketplace()) return null;

  const handleReset = () => {
    setFailed(false);
    try {
      getMarketplace().reset();
      window.location.reload();
    } catch (error) {
      console.warn('[DEMO] Không đặt lại được dữ liệu demo', error);
      setFailed(true);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        size="sm"
        shape="pill"
        variant="ghost"
        leadingIcon={<Icon name="refresh" size={16} />}
        aria-label="Đặt lại dữ liệu demo về dữ liệu mẫu ban đầu, giữ vai trò hiện tại"
        onClick={handleReset}
      >
        Đặt lại dữ liệu demo
      </Button>
      {failed ? (
        <span role="status" className="font-sans text-xs text-danger">
          Không đặt lại được
        </span>
      ) : null}
    </div>
  );
}
