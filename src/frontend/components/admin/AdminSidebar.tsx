import { AdminNavSection } from '@/types';

export type { AdminNavSection };

export interface AdminNavItem {
  id: AdminNavSection;
  label: string;
  /** Tên glyph Material Symbols (map sang lucide qua `ui/Icon`). */
  icon: string;
  /** Badge số — CHỈ truyền khi > 0 (xem `docs/design/data-honesty.md`). */
  badge?: string | null;
  badgeColor?: string;
}

export interface AdminNavCounts {
  /** Số việc đang mở (đơn chưa hoàn tất/huỷ). */
  activeJobsCount: number;
  productsCount: number;
}

/** MỘT nguồn nhãn duy nhất cho sidebar + breadcrumb + `h1`. */
const ADMIN_NAV: readonly { id: AdminNavSection; label: string; icon: string }[] = [
  { id: 'overview', label: 'Việc cần làm', icon: 'dashboard' },
  { id: 'orders', label: 'Đơn hàng', icon: 'receipt_long' },
  { id: 'products', label: 'Sản phẩm', icon: 'inventory_2' },
  { id: 'partners', label: 'Đối tác', icon: 'factory' },
  { id: 'users', label: 'Người dùng', icon: 'manage_accounts' },
  { id: 'pricing', label: 'Giá', icon: 'tune' },
  { id: 'settings', label: 'Cài đặt', icon: 'settings' },
];

/** URL cũ ⇒ mục + tab mới, để bookmark không chết. */
export const ADMIN_LEGACY_ROUTES: Readonly<Record<string, { section: AdminNavSection; tab?: string }>> = {
  'group0-overview': { section: 'overview' },
  queue: { section: 'orders' },
  workshops: { section: 'partners' },
  machines: { section: 'partners' },
  designers: { section: 'partners', tab: 'designers' },
  customers: { section: 'users' },
  'pricing-engine': { section: 'pricing' },
  'pricing-setup': { section: 'pricing' },
  'cost-rules': { section: 'pricing' },
  'quote-calc': { section: 'pricing' },
  materials: { section: 'pricing', tab: 'materials' },
  inventory: { section: 'pricing', tab: 'materials' },
  hardware: { section: 'pricing', tab: 'accessories' },
  storefront: { section: 'settings', tab: 'storefront' },
  seo: { section: 'settings', tab: 'seo' },
  'audit-log': { section: 'settings', tab: 'audit-log' },
};

/** Đích của URL cũ, giữ nguyên query còn lại (vd. `?queue=`). `null` = không phải URL cũ. */
export function legacyAdminTarget(section: string, search: URLSearchParams): string | null {
  if (!Object.hasOwn(ADMIN_LEGACY_ROUTES, section)) return null;
  const route = ADMIN_LEGACY_ROUTES[section];
  const params = new URLSearchParams(search);
  if (route.tab) params.set('tab', route.tab);
  const query = params.toString();
  return `/admin/${route.section}${query ? `?${query}` : ''}`;
}

const BADGE_MUTED = 'bg-surface-muted text-fg-muted border border-line';

export function buildAdminNavItems(counts: AdminNavCounts): AdminNavItem[] {
  return ADMIN_NAV.map((item) => {
    const count =
      item.id === 'orders' ? counts.activeJobsCount : item.id === 'products' ? counts.productsCount : 0;
    return { ...item, badge: count > 0 ? `${count}` : null, badgeColor: BADGE_MUTED };
  });
}

/** Breadcrumb/`h1` dùng hàm này thay vì map riêng ⇒ không thể lệch nhãn với sidebar. */
export function findAdminNavEntry(section: AdminNavSection): AdminNavItem {
  return ADMIN_NAV.find((item) => item.id === section) ?? ADMIN_NAV[0];
}
