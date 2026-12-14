/**
 * designerService — thao tác admin cấp quyền Designer cho một hồ sơ người dùng.
 *
 * Trước đây KHÔNG có đường nào tạo designer thật: trigger đăng ký luôn gán
 * `user_profiles.role='customer'` và không có UI thăng cấp. Hàm dưới đây là đường admin
 * duy nhất, ghi đúng hai bảng theo RLS hiện hữu (`vcube_profiles_admin_all`,
 * `vcube_designer_profiles_admin_all` — `supabase/migrations/20261010_harden_rls.sql:402,486`).
 *
 * Chỉ dùng cột CÓ THẬT trong baseline (`supabase/migrations/20260901_baseline_schema.sql`):
 *   - `user_profiles.id` (uuid, khoá chính), `role`.
 *   - `designer_profiles.user_id` (uuid), `display_name`, `verified_status`.
 * `designer_profiles.user_id` KHÔNG có ràng buộc unique ⇒ đọc trước rồi update/insert,
 * KHÔNG dùng `upsert(..., { onConflict })` (sẽ lỗi 42P10).
 */

import { supabase } from '../supabase/client';
import { ok, fail, type WriteResult } from '../lib/result';

export type KycDecision = 'verified' | 'pending_review' | 'rejected' | 'unverified';

export interface PromoteUserToDesignerOptions {
  /** Ghi vào `designer_profiles.display_name`; bỏ trống ⇒ chuỗi rỗng (default cột). */
  displayName?: string;
  /** Ghi vào `designer_profiles.verified_status`; bỏ trống ⇒ suy từ `user_profiles.kyc_status`. */
  verifiedStatus?: string;
}

export interface PromoteUserToDesignerResult {
  ok: boolean;
  error?: string;
}

export const designerService = {
  async promoteUserToDesigner(
    userProfileId: string,
    opts: PromoteUserToDesignerOptions = {}
  ): Promise<PromoteUserToDesignerResult> {
    const id = (userProfileId || '').trim();
    if (!id) {
      return { ok: false, error: 'Thiếu userProfileId — không có hồ sơ nào được thăng cấp.' };
    }

    const now = new Date().toISOString();

    // 1. Đổi vai trò trên `user_profiles` (RLS admin). `.select('id')` để phát hiện bị chặn.
    const { data: updated, error: roleError } = await supabase
      .from('user_profiles')
      .update({ role: 'designer', updated_at: now })
      .eq('id', id)
      .select('id, kyc_status');

    if (roleError) {
      return { ok: false, error: roleError.message };
    }
    if (!updated || updated.length === 0) {
      return {
        ok: false,
        error: 'Không cập nhật được vai trò — RLS từ chối hoặc không tìm thấy hồ sơ người dùng.'
      };
    }

    // 2. Đồng bộ `designer_profiles`: sửa dòng sẵn có (theo `user_id`) hoặc tạo mới.
    const { data: existing, error: readError } = await supabase
      .from('designer_profiles')
      .select('id')
      .eq('user_id', id)
      .limit(1);

    if (readError) {
      return { ok: false, error: readError.message };
    }

    const displayName = opts.displayName ?? '';
    // KYC đã duyệt trước khi thăng cấp thì không để hồ sơ kẹt ở 'Pending'.
    const verifiedStatus =
      opts.verifiedStatus ?? (updated[0].kyc_status === 'verified' ? 'Verified' : 'Pending');
    const existingId = existing && existing.length > 0 ? existing[0].id : null;

    const write = existingId
      ? await supabase
          .from('designer_profiles')
          .update({ display_name: displayName, verified_status: verifiedStatus, updated_at: now })
          .eq('id', existingId)
      : await supabase.from('designer_profiles').insert({
          user_id: id,
          display_name: displayName,
          verified_status: verifiedStatus,
          updated_at: now
        });

    if (write.error) {
      return {
        ok: false,
        error: `Đã đổi vai trò nhưng chưa ghi được designer_profiles: ${write.error.message}`
      };
    }

    return { ok: true };
  },

  /**
   * Duyệt / từ chối / thu hồi KYC: `user_profiles.kyc_status` và, nếu người này có hồ sơ
   * designer, `designer_profiles.verified_status`. Hai lệnh ghi không chung transaction nên
   * ghi designer TRƯỚC: hỏng giữa chừng thì `kyc_status` chưa đổi và admin còn nút để bấm lại.
   * Hồ sơ `Suspended` giữ nguyên (đình chỉ là quyết định riêng, không do KYC gỡ).
   */
  async reviewKyc(userId: string, kycStatus: KycDecision, notes?: string): Promise<WriteResult> {
    const now = new Date().toISOString();
    const verifiedStatus = kycStatus === 'verified' ? 'Verified' : 'Pending';
    try {
      const { data: profiles, error: readError } = await supabase
        .from('designer_profiles')
        .select('id, verified_status')
        .eq('user_id', userId);
      if (readError) {
        return fail(`Chưa lưu gì: không đọc được hồ sơ nhà thiết kế (${readError.message}).`);
      }

      const ids = (profiles ?? [])
        .filter((p) => p.verified_status !== 'Suspended' && p.verified_status !== verifiedStatus)
        .map((p) => p.id);
      if (ids.length > 0) {
        const { data, error } = await supabase
          .from('designer_profiles')
          .update({ verified_status: verifiedStatus, updated_at: now })
          .in('id', ids)
          .select('id');
        if (error || data?.length !== ids.length) {
          return fail(
            `Chưa lưu được KYC: không cập nhật được hồ sơ nhà thiết kế (${error?.message ?? 'máy chủ từ chối quyền'}).`
          );
        }
      }

      const { data, error } = await supabase
        .from('user_profiles')
        .update({ kyc_status: kycStatus, notes: notes || undefined, updated_at: now })
        .eq('id', userId)
        .select('id');
      if (error || !data?.length) {
        const reason = error?.message ?? 'không có quyền hoặc không tìm thấy người dùng';
        return fail(
          ids.length > 0
            ? `Hồ sơ nhà thiết kế đã đổi nhưng chưa lưu được KYC (${reason}). Vui lòng thử lại.`
            : `Chưa lưu được KYC (${reason}).`
        );
      }
      return ok();
    } catch (err) {
      return fail(err);
    }
  }
};
