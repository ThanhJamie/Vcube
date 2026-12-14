/**
 * Cổng VAT của checkout: chỉ `ready` mới được đặt đơn, vì đơn thiếu thuế không sửa được.
 * `ready` với `rate === null` = tải THÀNH CÔNG và chưa cấu hình VAT (không có dòng thuế).
 */
import { vatRateFromPercent } from './vat';

type VatSettings = { vatPercent?: number | null } | null;

export interface CheckoutVat {
  status: 'pending' | 'error' | 'ready';
  rate: number | null;
}

export function resolveCheckoutVat(
  settings: { data: VatSettings; loading: boolean; error: string | null },
  /** Kết quả lần "Thử lại" thành công (đọc lại không báo cho cache subscriber). */
  reloaded: { data: VatSettings } | null = null,
): CheckoutVat {
  const source = settings.data ? settings : reloaded;
  if (source) return { status: 'ready', rate: vatRateFromPercent(source.data?.vatPercent) };
  if (settings.error) return { status: 'error', rate: null };
  return { status: settings.loading ? 'pending' : 'ready', rate: null };
}
