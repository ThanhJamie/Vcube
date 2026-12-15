import { supabase } from './client';
import type { AdminReviewRow, ReviewModerationStatus } from '../../types/adminReviews';

/**
 * Duyệt đánh giá (admin). RLS `vcube_reviews_admin_all` cho admin đọc/ghi mọi dòng;
 * khách chỉ chèn được bản `pending`, nên chỉ admin đưa được một đánh giá lên `published`.
 * Trigger DB cập nhật `products.rating`/`reviews_count` khi trạng thái đổi.
 */
const COLUMNS = 'id, target_type, target_id, rating, comment, status, created_at';

const toStatus = (v: unknown): ReviewModerationStatus =>
  v === 'published' || v === 'hidden' ? v : 'pending';

export async function listReviewsForAdmin(): Promise<AdminReviewRow[]> {
  const { data, error } = await supabase
    .from('reviews')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw new Error(`Không tải được đánh giá: ${error.message}`);
  return (data ?? []).map((r) => ({
    id: String(r.id),
    targetType: String(r.target_type ?? ''),
    targetId: String(r.target_id ?? ''),
    rating: Number(r.rating ?? 0),
    comment: typeof r.comment === 'string' ? r.comment : '',
    status: toStatus(r.status),
    createdAt: typeof r.created_at === 'string' ? r.created_at : '',
  }));
}

export async function setReviewStatus(
  id: string,
  status: Exclude<ReviewModerationStatus, 'pending'>,
): Promise<{ success: boolean; error?: string }> {
  const { data, error } = await supabase.from('reviews').update({ status }).eq('id', id).select('id');
  if (error) return { success: false, error: error.message };
  // RLS chặn thì PostgREST trả 0 dòng chứ không báo lỗi — không được coi đó là thành công.
  if (!data || data.length === 0) return { success: false, error: 'Không có quyền hoặc đánh giá không còn tồn tại.' };
  return { success: true };
}
