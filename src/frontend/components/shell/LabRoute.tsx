/**
 * LabRoute — cổng xưởng in `/lab` (tách NGUYÊN VĂN từ `src/App.tsx`, Phase 3c).
 *
 * Quyết định hiển thị dựa trên hàng `workshop_profiles` CỦA CHÍNH người đăng nhập
 * (khớp `user_id`), đọc qua `WorkshopService` — không truy vấn DB inline trong component:
 *   - `verified_status='Suspended'` ⇒ màn tạm ngưng, KHÔNG vào hàng đợi/cấu hình;
 *   - chưa có hàng, hoặc `verified_status='Pending'` ⇒ `WorkshopOnboardingWizard`;
 *   - đã có hàng (đã duyệt) ⇒ bảng điều khiển xưởng `WorkshopSettingsView`.
 * Trước W1a, `/lab` không tồn tại trong router nên cả hai module trên không có người gọi.
 * Mock marketplace (M3-02): gate `ready` ngay với hồ sơ xưởng A demo — KHÔNG gọi DB/Supabase.
 */

import React, { useEffect, useState } from 'react';
import type { WorkshopProfile } from '@/types';
import { useAuth } from '@frontend/context/AuthContext';
import { WorkshopService } from '@backend/services/workshopService';
import { isMockMarketplace } from '@backend/marketplace/mode';
import { MOCK_WORKSHOP_PROFILE } from '@frontend/components/workshop/settings/queueRowModel';
import { PageSkeleton } from '@frontend/components/PageSkeleton';
import { resolveLabGate, type LabGate } from '@frontend/components/workshop/labGate';
import { LabSuspendedScreen } from '@frontend/components/workshop/LabSuspendedScreen';
import { LabDashboardShell } from './LabDashboardShell';

const WorkshopSettingsView = React.lazy(() => import('@frontend/views/WorkshopSettingsView'));
const WorkshopOnboardingWizard = React.lazy(() => import('@frontend/components/onboarding/WorkshopOnboardingWizard'));

/** Hồ sơ xưởng A demo cho cổng `/lab` — chuyển từ hồ sơ mock dùng chung sang kiểu DB. */
const MOCK_LAB_PROFILE: WorkshopProfile = {
  id: MOCK_WORKSHOP_PROFILE.id,
  userId: MOCK_WORKSHOP_PROFILE.userId,
  partnerId: MOCK_WORKSHOP_PROFILE.partnerId,
  workshopName: MOCK_WORKSHOP_PROFILE.workshopName,
  address: MOCK_WORKSHOP_PROFILE.address,
  region: 'Bắc',
  totalMachines: 0,
  activeMachinesNow: 0,
  verifiedStatus: 'Verified',
  contactPhone: MOCK_WORKSHOP_PROFILE.contactPhone,
  contactEmail: MOCK_WORKSHOP_PROFILE.contactEmail,
  createdAt: MOCK_WORKSHOP_PROFILE.createdAt,
  updatedAt: MOCK_WORKSHOP_PROFILE.updatedAt,
};

export const LabRoute: React.FC<{
  onNavigate: (screen: string, payload?: any) => void;
  onShowToast: (msg: string) => void;
}> = ({ onNavigate, onShowToast }) => {
  const { user } = useAuth();
  const mockMode = isMockMarketplace();
  const [gate, setGate] = useState<LabGate | 'loading'>(
    mockMode ? 'ready' : 'loading'
  );
  const [profile, setProfile] = useState<WorkshopProfile | null>(
    mockMode ? MOCK_LAB_PROFILE : null
  );

  useEffect(() => {
    // Mock mode: hồ sơ + cổng đã seed ở useState; không gọi WorkshopService/DB.
    if (mockMode) return;
    let cancelled = false;

    if (!user?.id) {
      // RoleGuard đã chặn khách; tới đây mà không có uid thì không thể xác định hồ sơ.
      setGate('loading');
      return;
    }
    setGate('loading');
    WorkshopService.getWorkshopProfiles()
      .then((all) => {
        if (cancelled) return;
        const mine = all.filter((w) => w.userId === user.id);
        setProfile(mine[0] ?? null);
        setGate(resolveLabGate(mine));
      })
      .catch((err) => {
        console.warn('Could not resolve workshop profile for /lab:', err);
        if (cancelled) return;
        setProfile(null);
        setGate('onboarding');
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, mockMode]);

  if (gate === 'loading') {
    return (
      <LabDashboardShell>
        <PageSkeleton />
      </LabDashboardShell>
    );
  }

  if (gate === 'suspended') {
    return <LabSuspendedScreen onGoHome={() => onNavigate('home')} />;
  }

  if (gate === 'onboarding') {
    return (
      <LabDashboardShell>
        <WorkshopOnboardingWizard
          initialData={profile ?? undefined}
          onNavigate={onNavigate}
          onShowToast={onShowToast}
          // Hồ sơ đã gửi nhưng còn 'Pending': wizard vẫn là cổng vào (theo brief Đợt 10
          // §W1a), nhưng KHÔNG được biến thành ngõ cụt — xưởng phải mở được bảng điều khiển.
          // KHÔNG chuyển gate ở `onComplete`: giữ wizard để hiện BƯỚC 4 (chờ duyệt);
          // chỉ khi bấm "Mở bảng điều khiển" (onSkipToDashboard) mới vào MES.
          onSkipToDashboard={() => setGate('ready')}
        />
      </LabDashboardShell>
    );
  }

  return (
    <LabDashboardShell>
      <WorkshopSettingsView onNavigate={onNavigate} onShowToast={onShowToast} />
    </LabDashboardShell>
  );
};
