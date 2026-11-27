import { create } from 'zustand';
import { supabase } from '../../backend/supabase/client';
import { getMarketplace } from '../../backend/marketplace';
import { isMockMarketplace } from '../../backend/marketplace/mode';
import type { AdminDesignerProfile } from '../../types/marketplaceMock';

/* ============================================================================
 * NHÀ THIẾT KẾ — ĐỌC/GHI BẢNG THẬT `designer_profiles`
 *
 * VÌ SAO KHÔNG dùng `WorkshopService.getDesignerProfiles()` / `saveDesignerProfile()`
 * (dù chúng có sẵn ở `src/backend/services/workshopService.ts:913,953`):
 *   1. ĐỌC: hàm đó `select('*')` rồi map theo schema CŨ, và khi bảng RỖNG **hoặc truy vấn
 *      LỖI** đều `return readFromStorage(..., SEED_DESIGNER_PROFILES)` — tức là trả về 2
 *      hồ sơ BỊA ("Hoàng Bách CAD/CAM" 18.450.000đ hoa hồng, "Minh Trí Industrial Design").
 *      Không có kênh lỗi ⇒ màn quản trị KHÔNG THỂ phân biệt "bảng rỗng" với "đọc lỗi", mà
 *      hiển thị 2 hồ sơ bịa như dữ liệu thật là đúng thứ `docs/design/data-honesty.md` cấm.
 *   2. GHI: `saveDesignerProfile()` upsert các cột `default_royalty_percent` / `license_mode`
 *      / `badge_tier` / `payout_bank_info` / `total_sales_count` — đó là cột của migration
 *      CŨ (`supabase/legacy/20260905_role_profiles_and_pricing_schema.sql`, README ghi rõ
 *      "KHÔNG CHẠY"), không có trong baseline đang dùng.
 *
 * Vì vậy store này đọc/ghi thẳng bảng, với 2 nguyên tắc:
 *   * ĐỌC liệt kê CỘT AN TOÀN (không còn `select('*')` sau khi revoke quyền SELECT bảng) rồi
 *     map theo cột CÓ THẬT; trường nào bảng không có ⇒ `null` ⇒ UI hiện '—'. KHÔNG fixture,
 *     KHÔNG localStorage. bank/tax KHÔNG còn nằm trong bảng (T20 phase 2 drop hẳn).
 *   * GHI chỉ những cột đã thấy trong dòng đọc được (`designerColumns`); thiếu cột ⇒ trả lỗi
 *     nói rõ tên cột, KHÔNG báo thành công giả.
 *
 * T20: thông tin nhận tiền đã tách sang `public.designer_payout_info`. Store KHÔNG đọc cột
 * bank_* từ `designer_profiles` nữa; admin xem qua `loadPayoutInfo(id)` (RPC
 * `admin_get_designer_payout`), chủ hồ sơ ghi qua RPC `upsert_my_payout_info`.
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

export interface DesignerRow {
  id: string;
  userId: string | null;
  displayName: string;
  bio: string | null;
  avatarUrl: string | null;
  portfolioUrl: string | null;
  /** @deprecated T20: không còn trong `designer_profiles`; luôn `null`. Dùng `loadPayoutInfo()`. */
  bankName: string | null;
  /** @deprecated T20: không còn trong `designer_profiles`; luôn `null`. Dùng `loadPayoutInfo()`. */
  bankAccount: string | null;
  /** @deprecated T20: không còn trong `designer_profiles`; luôn `null`. Dùng `loadPayoutInfo()`. */
  taxId: string | null;
  /** `royalty_percent` (baseline) hoặc `default_royalty_percent` (schema cũ). `null` = chưa có. */
  royaltyPercent: number | null;
  /** `verified_status` — giá trị thật trong DB (`Pending` / `Verified`). */
  verifiedStatus: string | null;
  rating: number | null;
  /** `total_sales` (baseline) hoặc `total_sales_count` (schema cũ). */
  totalSales: number | null;
  /** `total_royalties_earned` — CHỈ có ở schema cũ; `null` = bảng không có cột này. */
  totalRoyaltiesEarned: number | null;
  /** `badge_tier` — CHỈ có ở schema cũ; `null` = bảng không có cột này. */
  badgeTier: string | null;
  createdAt: string | null;
}

export interface DesignerAdminFilters {
  badgeTier: 'all' | string;
  verifiedStatus: 'all' | string;
  searchQuery: string;
}

export interface DesignerAdminStats {
  totalDesigners: number;
  /** `null` = bảng không có cột `badge_tier` ⇒ KHÔNG được hiển thị 0 như số thật. */
  topCreatorsCount: number | null;
  verifiedEngineersCount: number | null;
  pioneerMakersCount: number | null;
  /** `null` = không có cột doanh thu ⇒ hiện '—'. */
  totalRoyaltiesPaidVnd: number | null;
  /** `null` = chưa có nguồn dữ liệu chi trả (xem `Group2DesignersPanel` tab Lệnh Rút Tiền). */
  pendingPayoutVnd: number | null;
  totalActiveModels: number | null;
}

/**
 * M4-02b: cột UI biết được từ hồ sơ mock. KHÔNG có `badge_tier` ⇒ panel ẩn mọi điều khiển
 * huy hiệu thay vì ghi cột không tồn tại.
 */
const MOCK_DESIGNER_COLUMNS = [
  'id',
  'user_id',
  'display_name',
  'royalty_percent',
  'verified_status',
  'rating',
  'total_sales',
  'created_at',
];

/** Hồ sơ mock → `DesignerRow`; cột không có trong mock để `null` ⇒ UI hiện '—'. */
const mockDesignerToRow = (d: AdminDesignerProfile): DesignerRow => ({
  id: d.id,
  userId: d.userId,
  displayName: d.displayName,
  bio: null,
  avatarUrl: null,
  portfolioUrl: null,
  bankName: null,
  bankAccount: null,
  taxId: null,
  royaltyPercent: d.royaltyPercent,
  verifiedStatus: d.verifiedStatus,
  rating: d.rating,
  totalSales: d.totalSales,
  totalRoyaltiesEarned: null,
  badgeTier: null,
  createdAt: d.createdAt,
});

export interface DesignerAdminState {
  designers: DesignerRow[];
  /** Tên cột THẬT của `designer_profiles` (lấy từ dòng đầu tiên đọc được). */
  designerColumns: string[];
  isLoading: boolean;
  /** Lỗi THẬT của truy vấn (không bao giờ bị nuốt thành "0 bản ghi"). */
  error: string | null;
  filters: DesignerAdminFilters;

  setFilterBadgeTier: (badgeTier: DesignerAdminFilters['badgeTier']) => void;
  setFilterVerifiedStatus: (verifiedStatus: DesignerAdminFilters['verifiedStatus']) => void;
  setSearchQuery: (query: string) => void;

  loadDesigners: () => Promise<void>;
  updateDesigner: (
    designerId: string,
    patch: { royaltyPercent?: number; badgeTier?: string }
  ) => Promise<{ success: boolean; error?: string }>;

  /**
   * T20: đọc thông tin nhận tiền của một designer qua RPC `admin_get_designer_payout`
   * (chỉ admin gọi được — RPC tự raise 42501 với người khác). Trả `null` khi bị chặn,
   * chưa khai báo, hoặc lỗi mạng — UI coi như "không có dữ liệu", không bịa.
   */
  loadPayoutInfo: (designerId: string) => Promise<DesignerPayoutInfo | null>;

  /* ------------------------------------------------------------------ */
  /* Tự phục vụ: designer đang đăng nhập tự đọc/ghi thông tin nhận tiền  */
  /* ------------------------------------------------------------------ */
  myPayoutInfo: DesignerPayoutInfo | null;
  myPayoutLoading: boolean;
  myPayoutError: string | null;
  loadMyPayoutInfo: () => Promise<void>;
  saveMyPayoutInfo: (input: {
    bankName: string;
    bankAccount: string;
    taxId: string;
  }) => Promise<{ success: boolean; error?: string }>;

  getDesignerStats: () => DesignerAdminStats;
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

/** Thông điệp lỗi an toàn cho nhánh mock — không dùng `any`, giữ câu gốc khi có. */
const errorText = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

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

/** Dòng `designer_profiles` (cột nào có thì đọc cột đó) → `DesignerRow`. Không bịa mặc định. */
export const rowToDesignerRow = (d: Record<string, any>): DesignerRow => ({
  id: String(d.id),
  userId: strOrNull(d.user_id),
  displayName: strOrNull(d.display_name) || '',
  bio: strOrNull(d.bio),
  avatarUrl: strOrNull(d.avatar_url),
  portfolioUrl: strOrNull(d.portfolio_url),
  // T20: bank/tax KHÔNG còn nằm trong `designer_profiles` (đã tách sang
  // `designer_payout_info`) ⇒ luôn `null`; admin xem qua `loadPayoutInfo()`.
  bankName: null,
  bankAccount: null,
  taxId: null,
  royaltyPercent: numOrNull(d.royalty_percent ?? d.default_royalty_percent),
  verifiedStatus: strOrNull(d.verified_status),
  rating: numOrNull(d.rating),
  totalSales: numOrNull(d.total_sales ?? d.total_sales_count),
  totalRoyaltiesEarned: numOrNull(d.total_royalties_earned),
  badgeTier: strOrNull(d.badge_tier),
  createdAt: strOrNull(d.created_at)
});

export const useDesignerAdminStore = create<DesignerAdminState>((set, get) => ({
  designers: [],
  designerColumns: [],
  isLoading: false,
  error: null,
  filters: {
    badgeTier: 'all',
    verifiedStatus: 'all',
    searchQuery: ''
  },
  myPayoutInfo: null,
  myPayoutLoading: false,
  myPayoutError: null,

  setFilterBadgeTier: (badgeTier) =>
    set((state) => ({ filters: { ...state.filters, badgeTier } })),

  setFilterVerifiedStatus: (verifiedStatus) =>
    set((state) => ({ filters: { ...state.filters, verifiedStatus } })),

  setSearchQuery: (searchQuery) =>
    set((state) => ({ filters: { ...state.filters, searchQuery } })),

  loadDesigners: async () => {
    set({ isLoading: true, error: null });
    if (isMockMarketplace()) {
      try {
        const rows = await getMarketplace().admin.people.listDesigners();
        set({
          designers: rows.map(mockDesignerToRow),
          designerColumns: [...MOCK_DESIGNER_COLUMNS],
          isLoading: false,
          error: null
        });
      } catch (e: unknown) {
        set({
          designers: [],
          designerColumns: [],
          isLoading: false,
          error: errorText(e, 'Lỗi không xác định khi đọc nhà thiết kế demo.')
        });
      }
      return;
    }
    try {
      const { data, error } = await supabase
        .from('designer_profiles')
        .select(SAFE_DESIGNER_COLUMNS)
        .order('created_at', { ascending: false });
      if (error) {
        // Lỗi thật: giữ danh sách RỖNG và nói rõ lỗi, KHÔNG hiện SEED như thể có dữ liệu.
        set({ designers: [], designerColumns: [], isLoading: false, error: error.message });
        return;
      }
      const rows = (data ?? []) as Record<string, any>[];
      set({
        designers: rows.map(rowToDesignerRow),
        designerColumns: rows.length > 0 ? Object.keys(rows[0]) : [],
        isLoading: false,
        error: null
      });
    } catch (e: any) {
      set({
        designers: [],
        designerColumns: [],
        isLoading: false,
        error: e?.message || 'Lỗi không xác định khi đọc designer_profiles.'
      });
    }
  },

  updateDesigner: async (designerId, patch) => {
    if (isMockMarketplace()) {
      if (patch.royaltyPercent === undefined) {
        return { success: false, error: 'Bản demo chỉ lưu được % hoa hồng.' };
      }
      try {
        await getMarketplace().admin.people.updateRoyalty(designerId, patch.royaltyPercent);
        await get().loadDesigners();
        return { success: true };
      } catch (e: unknown) {
        return { success: false, error: errorText(e, 'Lỗi khi lưu hoa hồng demo.') };
      }
    }
    const columns = get().designerColumns;
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (patch.royaltyPercent !== undefined) {
      if (columns.includes('royalty_percent')) {
        payload.royalty_percent = patch.royaltyPercent;
      } else if (columns.includes('default_royalty_percent')) {
        payload.default_royalty_percent = patch.royaltyPercent;
      } else {
        return {
          success: false,
          error:
            'Bảng designer_profiles không có cột % hoa hồng (royalty_percent) — không có gì được ghi.'
        };
      }
    }

    if (patch.badgeTier !== undefined) {
      if (!columns.includes('badge_tier')) {
        return {
          success: false,
          error:
            'Bảng designer_profiles không có cột badge_tier — huy hiệu chưa được ghi. Cần migration thêm cột trước.'
        };
      }
      payload.badge_tier = patch.badgeTier;
    }

    try {
      const { data, error } = await supabase
        .from('designer_profiles')
        .update(payload)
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
    } catch (e: any) {
      return { success: false, error: e?.message || 'Lỗi không xác định khi lưu hồ sơ designer.' };
    }
  },

  loadPayoutInfo: async (designerId) => {
    // Mock: không có bảng payout — trả `null` thay vì gọi RPC Supabase.
    if (isMockMarketplace()) return null;
    try {
      const { data, error } = await supabase.rpc('admin_get_designer_payout', {
        p_designer_id: designerId
      });
      if (error || !Array.isArray(data) || data.length === 0) return null;
      const row = data[0] as Record<string, unknown>;
      return {
        bankName: strOrNull(row.bank_name),
        bankAccount: strOrNull(row.bank_account),
        taxId: strOrNull(row.tax_id)
      };
    } catch {
      // RPC bị chặn (không phải admin) / lỗi mạng ⇒ coi như chưa có dữ liệu, KHÔNG bịa.
      return null;
    }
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
  },

  getDesignerStats: () => {
    const { designers, designerColumns } = get();
    const hasBadge = designerColumns.includes('badge_tier');
    const countTier = (tier: string) => designers.filter((d) => d.badgeTier === tier).length;

    const royalties = designers
      .map((d) => d.totalRoyaltiesEarned)
      .filter((v): v is number => v !== null);

    return {
      totalDesigners: designers.length,
      topCreatorsCount: hasBadge ? countTier('TopCreator') : null,
      verifiedEngineersCount: hasBadge ? countTier('VerifiedEngineer') : null,
      pioneerMakersCount: hasBadge ? countTier('PioneerMaker') : null,
      totalRoyaltiesPaidVnd: royalties.length > 0 ? royalties.reduce((a, b) => a + b, 0) : null,
      pendingPayoutVnd: null,
      totalActiveModels: null
    };
  }
}));
