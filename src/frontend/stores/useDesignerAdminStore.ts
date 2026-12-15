import { create } from 'zustand';
import { supabase } from '../../backend/supabase/client';

/* ============================================================================
 * NHÀ THIẾT KẾ — ĐỌC/GHI BẢNG THẬT `designer_profiles`
 *
 * Không dùng `WorkshopService.getDesignerProfiles()`: hàm đó trả hồ sơ mẫu khi bảng rỗng hoặc
 * lỗi nên màn quản trị không phân biệt được "rỗng" với "đọc lỗi".
 *
 * Thông tin nhận tiền nằm ở bảng `designer_payout_info`, chủ hồ sơ đọc/ghi qua RPC
 * `get_my_payout_info` / `upsert_my_payout_info`.
 * ========================================================================== */

/**
 * Cột AN TOÀN của `designer_profiles` — dùng thay `select('*')` để tương thích với migration
 * T0A-3 (revoke SELECT bảng, grant theo cột). TUYỆT ĐỐI không thêm bank_name/bank_account/tax_id.
 */
export const SAFE_DESIGNER_COLUMNS =
  'id, user_id, display_name, bio, portfolio_url, avatar_url, royalty_percent, verified_status, rating, total_sales, created_at, updated_at';

/**
 * Thông tin nhận tiền (T20) — nằm ở bảng `designer_payout_info`, KHÔNG nằm trong
 * `designer_profiles`. Chỉ đọc được qua RPC `admin_get_designer_payout` (admin) hoặc
 * `get_my_payout_info` (chủ hồ sơ).
 */
export interface DesignerPayoutInfo {
  bankName: string | null;
  bankAccount: string | null;
  taxId: string | null;
}

export interface DesignerPayoutInfo {
  bankName: string | null;
  bankAccount: string | null;
  taxId: string | null;
}

export interface DesignerRow {
  id: string;
  userId: string | null;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  portfolioUrl: string | null;
  /** `null` = chưa có. */
  royaltyPercent: number | null;
  /** `verified_status` — giá trị thật trong DB (`Pending` / `Verified`). */
  verifiedStatus: string | null;
  rating: number | null;
  totalSales: number | null;
  createdAt: string | null;
}

export interface DesignerAdminState {
  designers: DesignerRow[];
  isLoading: boolean;
  /** Lỗi THẬT của truy vấn (không bao giờ bị nuốt thành "0 bản ghi"). */
  error: string | null;

  loadDesigners: () => Promise<void>;
  updateRoyalty: (designerId: string, royaltyPercent: number) => Promise<{ success: boolean; error?: string }>;

  /* Tự phục vụ: designer đang đăng nhập tự đọc/ghi thông tin nhận tiền. */
  myPayoutInfo: DesignerPayoutInfo | null;
  myPayoutLoading: boolean;
  myPayoutError: string | null;
  loadMyPayoutInfo: () => Promise<void>;
  saveMyPayoutInfo: (input: {
    bankName: string;
    bankAccount: string;
    taxId: string;
  }) => Promise<{ success: boolean; error?: string }>;
}

const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

const strOrNull = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};

/** Lỗi PostgREST khi RPC/bảng payout chưa được áp migration #10 — nói rõ việc cần làm. */
const friendlyPayoutError = (message: string): string => {
  if (
    /could not find the function|schema cache|does not exist|relation .* does not exist/i.test(
      message
    )
  ) {
    return 'Môi trường này chưa áp migration thông tin nhận tiền (#10). Vui lòng báo quản trị viên trước khi khai báo.';
  }
  return message;
};

/** Dòng `designer_profiles` → `DesignerRow`. Không bịa mặc định. */
export const rowToDesignerRow = (d: Record<string, unknown>): DesignerRow => ({
  id: String(d.id),
  userId: strOrNull(d.user_id),
  displayName: strOrNull(d.display_name) || '',
  bio: strOrNull(d.bio),
  avatarUrl: strOrNull(d.avatar_url),
  portfolioUrl: strOrNull(d.portfolio_url),
  royaltyPercent: numOrNull(d.royalty_percent),
  verifiedStatus: strOrNull(d.verified_status),
  rating: numOrNull(d.rating),
  totalSales: numOrNull(d.total_sales),
  createdAt: strOrNull(d.created_at)
});

export const useDesignerAdminStore = create<DesignerAdminState>((set, get) => ({
  designers: [],
  isLoading: false,
  error: null,
  myPayoutInfo: null,
  myPayoutLoading: false,
  myPayoutError: null,

  loadDesigners: async () => {
    set({ isLoading: true, error: null });
    const { data, error } = await supabase
      .from('designer_profiles')
      .select(SAFE_DESIGNER_COLUMNS)
      .order('created_at', { ascending: false });
    // Lỗi thật: giữ danh sách RỖNG và nói rõ lỗi.
    set({
      designers: error ? [] : ((data ?? []) as unknown as Record<string, unknown>[]).map(rowToDesignerRow),
      isLoading: false,
      error: error ? error.message : null
    });
  },

  updateRoyalty: async (designerId, royaltyPercent) => {
    const { data, error } = await supabase
      .from('designer_profiles')
      .update({ royalty_percent: royaltyPercent, updated_at: new Date().toISOString() })
      .eq('id', designerId)
      .select('id');
    if (error) return { success: false, error: error.message };
    if (!data || data.length === 0) {
      return {
        success: false,
        error: 'Máy chủ không ghi được hàng nào (quyền RLS) — chưa có thay đổi nào được lưu.'
      };
    }
    await get().loadDesigners();
    return { success: true };
  },

  loadMyPayoutInfo: async () => {
    set({ myPayoutLoading: true, myPayoutError: null });
    try {
      const { data, error } = await supabase.rpc('get_my_payout_info');
      if (error) {
        set({
          myPayoutLoading: false,
          myPayoutInfo: null,
          myPayoutError: friendlyPayoutError(error.message)
        });
        return;
      }
      const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
      if (!row) {
        set({
          myPayoutLoading: false,
          myPayoutInfo: null,
          myPayoutError: 'Tài khoản chưa có hồ sơ nhà thiết kế.'
        });
        return;
      }
      set({
        myPayoutLoading: false,
        myPayoutError: null,
        myPayoutInfo: {
          bankName: strOrNull(row.bank_name),
          bankAccount: strOrNull(row.bank_account),
          taxId: strOrNull(row.tax_id)
        }
      });
    } catch (e: unknown) {
      set({
        myPayoutLoading: false,
        myPayoutInfo: null,
        myPayoutError: friendlyPayoutError(
          e instanceof Error ? e.message : 'Không tải được thông tin nhận tiền.'
        )
      });
    }
  },

  saveMyPayoutInfo: async (input) => {
    const bankName = (input.bankName || '').trim();
    const bankAccount = (input.bankAccount || '').trim();
    const taxId = (input.taxId || '').trim();
    if (!bankName) return { success: false, error: 'Vui lòng nhập tên ngân hàng.' };
    if (!bankAccount) return { success: false, error: 'Vui lòng nhập số tài khoản.' };

    try {
      const { error } = await supabase.rpc('upsert_my_payout_info', {
        p_bank_name: bankName,
        p_bank_account: bankAccount,
        p_tax_id: taxId
      });
      if (error) return { success: false, error: friendlyPayoutError(error.message) };
      await get().loadMyPayoutInfo();
      return { success: true };
    } catch (e: unknown) {
      return {
        success: false,
        error: friendlyPayoutError(
          e instanceof Error ? e.message : 'Không lưu được thông tin nhận tiền.'
        )
      };
    }
  }
}));
