import React from 'react';
import { Button, EmptyState, Icon } from '@frontend/ui';

export const LabSuspendedScreen: React.FC<{ onGoHome: () => void }> = ({ onGoHome }) => (
  <main className="mx-auto w-full max-w-xl px-4 py-16">
    <EmptyState
      live
      bordered
      icon={<Icon name="lock" className="size-5" aria-hidden="true" />}
      title="Tài khoản xưởng đang tạm ngưng"
      description="Quản trị viên đã tạm ngưng xưởng của bạn nên hàng đợi in và cấu hình xưởng không mở được. Hãy liên hệ Laytr1x để được xem xét mở lại."
      action={<Button onClick={onGoHome}>Về cửa hàng</Button>}
    />
  </main>
);
