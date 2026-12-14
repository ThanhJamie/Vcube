export type LabGate = 'onboarding' | 'ready' | 'suspended';

/**
 * Cổng `/lab` theo các hàng `workshop_profiles` của chính người đăng nhập (cũ nhất trước).
 * `user_id` không unique nên chỉ cần MỘT hàng bị tạm ngưng là khoá cả tài khoản.
 */
export function resolveLabGate(rows: { verifiedStatus: string }[]): LabGate {
  if (rows.some((r) => r.verifiedStatus === 'Suspended')) return 'suspended';
  return !rows[0] || rows[0].verifiedStatus === 'Pending' ? 'onboarding' : 'ready';
}
