import { create } from 'zustand';
import { supabase } from '../../backend/supabase/client';
import { WorkshopProfile } from '../../types';

export interface WorkshopFilterState {
  region: 'all' | 'Bắc' | 'Trung' | 'Nam';
  status: 'all' | 'Pending' | 'Verified' | 'Suspended';
  searchQuery: string;
}

/**
 * Dữ liệu ĐỦ ĐỂ TẠO một xưởng mới — chỉ những trường form thật sự thu thập.
 * `totalMachines` / `activeMachinesNow` KHÔNG có ở đây: modal không có ô nhập nào cho
 * chúng, nên để cột tự nhận default của DB thay vì ghi số bịa (trước đây là 2 máy).
 */
export interface WorkshopDraft {
  workshopName: string;
  address: string;
  region: WorkshopProfile['region'];
  verifiedStatus: WorkshopProfile['verifiedStatus'];
  contactPhone?: string;
  contactEmail?: string;
  /** `null`/bỏ trống = CHƯA KHAI (cột nullable), KHÔNG rơi về 2.850đ. */
  electricityRateOverride?: number | null;
  /** `null`/bỏ trống = CHƯA KHAI (cột nullable), KHÔNG rơi về 65.000đ. */
  laborRateOverride?: number | null;
}

export interface WorkshopAdminState {
  workshops: WorkshopProfile[];
  workshopsLoading: boolean;
  /** Lỗi THẬT của truy vấn — không bao giờ bị nuốt thành "0 xưởng". */
  workshopsError: string | null;
  filters: WorkshopFilterState;

  setFilterRegion: (region: WorkshopFilterState['region']) => void;
  setFilterStatus: (status: WorkshopFilterState['status']) => void;
  setSearchQuery: (query: string) => void;

  /** Số đánh giá / yêu cầu bảo hành đang chờ (thẻ "Việc cần làm"). `null` = chưa tải được. */
  pendingReviews: number | null;
  pendingWarranty: number | null;
  loadPendingWork: () => Promise<void>;
  loadWorkshops: () => Promise<void>;
  setWorkshopVerifiedStatus: (
    id: string,
    status: WorkshopProfile['verifiedStatus']
  ) => Promise<{ success: boolean; error?: string }>;
  addWorkshop: (workshop: WorkshopDraft) => Promise<{ success: boolean; error?: string }>;
}

/* ── DANH SÁCH XƯỞNG: ĐỌC/GHI BẢNG THẬT `workshop_profiles` ──────────────────────
 * VÌ SAO KHÔNG dùng `WorkshopService.getWorkshopProfiles()` (`workshopService.ts:458`):
 * khi bảng RỖNG **hoặc truy vấn LỖI** hàm đó trả `readFromStorage(..., SEED_WORKSHOP_PROFILES)`
 * — 6 xưởng BỊA (12/6/8/4/24/5 máy, đơn giá điện 2.750–3.100đ, lương 55.000–75.000đ/h)
 * đúng bộ số mà `docs/design/data-honesty.md` AD-05/CI-05 đã buộc gỡ khỏi store, và nó
 * không có kênh lỗi. Ở đây: `select('*')` rồi map theo cột CÓ THẬT, lỗi trả nguyên văn.
 * ────────────────────────────────────────────────────────────────────────────── */

const strOrNull = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};

const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

export const rowToWorkshopProfile = (d: Record<string, any>): WorkshopProfile => ({
  id: String(d.id),
  userId: strOrNull(d.user_id) ?? undefined,
  partnerId: strOrNull(d.partner_id) ?? undefined,
  workshopName: strOrNull(d.workshop_name) || '',
  address: strOrNull(d.address) || '',
  region: (strOrNull(d.region) || 'Bắc') as WorkshopProfile['region'],
  totalMachines: numOrNull(d.total_machines) ?? 0,
  activeMachinesNow: numOrNull(d.active_machines_now) ?? 0,
  electricityRateOverride: numOrNull(d.electricity_rate_override) ?? undefined,
  laborRateOverride: numOrNull(d.labor_rate_override) ?? undefined,
  verifiedStatus: (strOrNull(d.verified_status) || 'Pending') as WorkshopProfile['verifiedStatus'],
  contactPhone: strOrNull(d.contact_phone) ?? undefined,
  contactEmail: strOrNull(d.contact_email) ?? undefined,
  createdAt: strOrNull(d.created_at) ?? undefined,
  updatedAt: strOrNull(d.updated_at) ?? undefined
});

export const useWorkshopAdminStore = create<WorkshopAdminState>((set, get) => ({
  workshops: [],
  workshopsLoading: false,
  workshopsError: null,
  filters: {
    region: 'all',
    status: 'all',
    searchQuery: ''
  },

  setFilterRegion: (region) =>
    set((state) => ({ filters: { ...state.filters, region } })),

  setFilterStatus: (status) =>
    set((state) => ({ filters: { ...state.filters, status } })),

  setSearchQuery: (searchQuery) =>
    set((state) => ({ filters: { ...state.filters, searchQuery } })),

  pendingReviews: null,
  pendingWarranty: null,
  loadPendingWork: async () => {
    const [reviews, warranty] = await Promise.all([
      supabase.from('reviews').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('warranty_claims').select('id', { count: 'exact', head: true }).in('status', ['submitted', 'reviewing']),
    ]);
    set({
      pendingReviews: reviews.error ? null : (reviews.count ?? 0),
      pendingWarranty: warranty.error ? null : (warranty.count ?? 0),
    });
  },

  loadWorkshops: async () => {
    set({ workshopsLoading: true, workshopsError: null });
    try {
      const { data, error } = await supabase
        .from('workshop_profiles')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) {
        set({ workshops: [], workshopsLoading: false, workshopsError: error.message });
        return;
      }
      const rows = (data ?? []) as Record<string, any>[];
      set({
        workshops: rows.map(rowToWorkshopProfile),
        workshopsLoading: false,
        workshopsError: null
      });
    } catch (e: any) {
      set({
        workshops: [],
        workshopsLoading: false,
        workshopsError: e?.message || 'Lỗi không xác định khi đọc workshop_profiles.'
      });
    }
  },

  setWorkshopVerifiedStatus: async (id, status) => {
    // `verified_status` là cột ĐẶC QUYỀN: trigger của `20261010_harden_rls.sql` chỉ cho
    // admin đổi. Nếu RLS/trigger chặn, ta trả lỗi thật thay vì báo đã duyệt.
    try {
      const { data, error } = await supabase
        .from('workshop_profiles')
        .update({ verified_status: status, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('id');
      if (error) return { success: false, error: error.message };
      if (!data || data.length === 0) {
        return {
          success: false,
          error: 'Máy chủ không ghi được hàng nào (quyền RLS) — chưa có thay đổi nào được lưu.'
        };
      }
      await get().loadWorkshops();
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Lỗi không xác định khi lưu trạng thái xưởng.' };
    }
  },

  addWorkshop: async (workshopData) => {
    // Chỉ gửi cột có dữ liệu THẬT từ form. KHÔNG gửi `total_machines` /
    // `active_machines_now` (form cũ điền sẵn 2 máy nhưng không có ô nhập ⇒ đó là số bịa);
    // để cột tự nhận default của chính DB.
    const payload: Record<string, unknown> = {
      workshop_name: workshopData.workshopName,
      address: workshopData.address,
      region: workshopData.region,
      verified_status: workshopData.verifiedStatus
    };
    if (workshopData.contactPhone) payload.contact_phone = workshopData.contactPhone;
    if (workshopData.contactEmail) payload.contact_email = workshopData.contactEmail;
    if (workshopData.electricityRateOverride != null) {
      payload.electricity_rate_override = workshopData.electricityRateOverride;
    }
    if (workshopData.laborRateOverride != null) {
      payload.labor_rate_override = workshopData.laborRateOverride;
    }

    try {
      const { data, error } = await supabase.from('workshop_profiles').insert(payload).select('id');
      if (error) return { success: false, error: error.message };
      if (!data || data.length === 0) {
        return { success: false, error: 'Máy chủ không tạo được hàng nào (quyền RLS).' };
      }
      await get().loadWorkshops();
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Lỗi không xác định khi tạo xưởng.' };
    }
  }
}));
