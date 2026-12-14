/**
 * userRoleService — admin đổi vai trò tài khoản (`user_profiles.role`).
 *
 * ⚠️ DB chỉ kiểm "người gọi là admin" (`vcube_profiles_admin_all`). Ba luật dưới đây
 * (không tự đổi mình, không gỡ admin cuối, cấp admin phải xác nhận) CHỈ được thực thi
 * ở client — xem báo cáo AD-3 nếu cần đưa xuống DB.
 *
 * Nhật ký: `setting_audit.store` bị CHECK đóng, chưa có giá trị riêng cho tài khoản nên
 * ghi dưới `app_settings` với khoá `user_role:<uid>`.
 */

import { supabase } from '../supabase/client';
import { fail, type WriteResult } from '../lib/result';
import { designerService } from './designerService';
import { writeSettingAudit } from './settingsService';

/** DB CHECK còn nhận `workshop` (cùng nghĩa `lab`); đăng ký và helper DB dùng `lab` nên chỉ cấp `lab`. */
export const ASSIGNABLE_ROLES = ['customer', 'designer', 'lab', 'admin'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export interface ChangeUserRoleInput {
  userId: string;
  newRole: AssignableRole;
  /** Bắt buộc `true` khi `newRole === 'admin'`. */
  confirmAdminGrant?: boolean;
}

export type ChangeUserRoleResult = WriteResult<void, { warning?: string }>;

export const userRoleService = {
  async changeUserRole(input: ChangeUserRoleInput): Promise<ChangeUserRoleResult> {
    const userId = (input.userId || '').trim();
    const { newRole } = input;
    if (!userId) return fail('Thiếu mã tài khoản cần đổi vai trò.');
    if (!ASSIGNABLE_ROLES.includes(newRole)) return fail(`Vai trò không hợp lệ: ${newRole}`);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const actorId = sessionData.session?.user?.id;
      if (!actorId) return fail('Bạn chưa đăng nhập nên không đổi được vai trò.');
      if (actorId === userId) return fail('Bạn không thể đổi vai trò của chính mình.');

      // Đọc lại từ DB: phiên đang mở có thể đã bị người khác gỡ quyền.
      const { data: admins, error: adminError } = await supabase
        .from('user_profiles')
        .select('id, account_status')
        .eq('role', 'admin');
      if (adminError) return fail(`Không kiểm tra được danh sách quản trị viên: ${adminError.message}`);
      if (!admins?.some((a) => a.id === actorId)) {
        return fail('Chỉ quản trị viên mới đổi được vai trò.');
      }

      const { data: target, error: targetError } = await supabase
        .from('user_profiles')
        .select('id, role, display_name')
        .eq('id', userId)
        .maybeSingle();
      if (targetError) return fail(`Không đọc được tài khoản: ${targetError.message}`);
      if (!target) return fail('Không tìm thấy tài khoản cần đổi vai trò.');

      const oldRole = String(target.role);
      if (oldRole === newRole) return fail('Tài khoản đã có vai trò này.');
      if (
        oldRole === 'admin' &&
        !admins.some((a) => a.id !== userId && a.account_status !== 'suspended')
      ) {
        return fail('Không thể gỡ quản trị viên cuối cùng còn hoạt động.');
      }
      if (newRole === 'admin' && input.confirmAdminGrant !== true) {
        return fail('Cấp quyền quản trị cần xác nhận riêng.');
      }

      // Hồ sơ designer sẵn có giữ nguyên: `promoteUserToDesigner` sẽ ghi đè trạng thái
      // (kể cả `Suspended`) và tên, nên chỉ gọi nó khi chưa có hồ sơ.
      let needsDesignerProfile = false;
      if (newRole === 'designer') {
        const { data, error } = await supabase
          .from('designer_profiles')
          .select('id')
          .eq('user_id', userId)
          .limit(1);
        if (error) return fail(`Chưa đổi gì: không đọc được hồ sơ nhà thiết kế (${error.message}).`);
        needsDesignerProfile = !data?.length;
      }

      const { data: updated, error: updateError } = await supabase
        .from('user_profiles')
        .update({ role: newRole, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .eq('role', oldRole)
        .select('id');
      if (updateError) return fail(`Chưa đổi được vai trò: ${updateError.message}`);
      if (!updated?.length) {
        return fail(
          'Chưa đổi được vai trò: máy chủ không ghi hàng nào (quyền RLS, hoặc vai trò vừa bị đổi). Hãy tải lại.'
        );
      }

      const audit = await writeSettingAudit({
        store: 'app_settings',
        settingKey: `user_role:${userId}`,
        oldValue: { role: oldRole },
        newValue: { role: newRole },
        changedBy: actorId,
      }).catch((err) => fail(err));
      const warning = audit.success ? undefined : `Vai trò đã đổi nhưng chưa ghi được nhật ký: ${audit.error}`;

      if (needsDesignerProfile) {
        const profile = await designerService.promoteUserToDesigner(userId, {
          displayName: String(target.display_name ?? ''),
        });
        if (!profile.ok) {
          return fail(
            `Đã đổi vai trò nhưng chưa tạo được hồ sơ nhà thiết kế (${profile.error}). Chuyển về Khách hàng rồi cấp lại.` +
              (warning ? ` ${warning}` : '')
          );
        }
      }
      return { success: true, warning };
    } catch (err) {
      return fail(err);
    }
  },
};
