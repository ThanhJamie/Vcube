import { create } from 'zustand';
import { supabase } from '../../backend/supabase/client';

/* ============================================================================
 * KHÁCH HÀNG — ĐỌC BẢNG THẬT `customer_profiles`
 *
 * Không dùng `WorkshopService.getCustomerProfiles()`: hàm đó trả hồ sơ mẫu khi bảng rỗng hoặc
 * lỗi. Tên/email người dùng nằm ở `user_profiles`, panel ghép theo `user_id`.
 * ========================================================================== */

export interface CustomerRow {
  id: string;
  userId: string | null;
  /** `display_name` (baseline). */
  profileName: string | null;
  /** `company_name` (schema cũ) hoặc `company` (baseline). */
  companyName: string | null;
  taxId: string | null;
  /** `billing_email` (schema cũ) — baseline không có cột này. */
  billingEmail: string | null;
  /** `phone` (baseline). */
  phone: string | null;
  /** `business_address` (baseline). */
  businessAddress: string | null;
  /** `preferred_payment_method` (schema cũ) — baseline không có cột này. */
  preferredPaymentMethod: string | null;
  /** `default_shipping_address` (schema cũ) — baseline không có cột này. */
  shippingAddress: Record<string, any> | null;
  createdAt: string | null;
}

export interface CustomerAdminFilters {
  customerType: 'all' | 'B2B' | 'B2C';
  searchQuery: string;
}

export interface CustomerAdminState {
  customers: CustomerRow[];
  isLoading: boolean;
  error: string | null;
  filters: CustomerAdminFilters;

  setFilterCustomerType: (type: CustomerAdminFilters['customerType']) => void;
  setSearchQuery: (query: string) => void;
  loadCustomers: () => Promise<void>;
}

const strOrNull = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};

/** Dòng `customer_profiles` (cột nào có thì đọc cột đó) → `CustomerRow`. Không bịa mặc định. */
export const rowToCustomerRow = (d: Record<string, any>): CustomerRow => ({
  id: String(d.id),
  userId: strOrNull(d.user_id),
  profileName: strOrNull(d.display_name),
  companyName: strOrNull(d.company_name ?? d.company),
  taxId: strOrNull(d.tax_id),
  billingEmail: strOrNull(d.billing_email),
  phone: strOrNull(d.phone),
  businessAddress: strOrNull(d.business_address),
  preferredPaymentMethod: strOrNull(d.preferred_payment_method),
  shippingAddress:
    d.default_shipping_address && typeof d.default_shipping_address === 'object'
      ? d.default_shipping_address
      : null,
  createdAt: strOrNull(d.created_at)
});

/** B2B = hồ sơ có tên công ty hoặc mã số thuế (suy ra từ dữ liệu thật, không có cột "loại khách"). */
export const isB2b = (row: CustomerRow): boolean => Boolean(row.companyName || row.taxId);

export const useCustomerAdminStore = create<CustomerAdminState>((set) => ({
  customers: [],
  isLoading: false,
  error: null,
  filters: {
    customerType: 'all',
    searchQuery: ''
  },

  setFilterCustomerType: (customerType) =>
    set((state) => ({ filters: { ...state.filters, customerType } })),

  setSearchQuery: (searchQuery) =>
    set((state) => ({ filters: { ...state.filters, searchQuery } })),

  loadCustomers: async () => {
    set({ isLoading: true, error: null });
    const { data, error } = await supabase
      .from('customer_profiles')
      .select('*')
      .order('created_at', { ascending: false });
    set({
      customers: error ? [] : ((data ?? []) as Record<string, any>[]).map(rowToCustomerRow),
      isLoading: false,
      error: error ? error.message : null
    });
  }
}));
