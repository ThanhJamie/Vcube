import { AdminNavSection } from '@/types';
import { isMockAdminSectionAllowed, type MockAdminRole } from '@backend/marketplace/mock/roles';

export type { AdminNavSection };

/**
 * Mục nav "sắp có" — KHÔNG phải route. Render `disabled` để khu "Tiền & đối soát" có chỗ đứng
 * mà không tạo route chết (`docs/po/marketplace/ADMIN-IA-REVISION.md` §3).
 */
export const ADMIN_NAV_PLACEHOLDER_ID = 'money-coming-soon' as const;
export type AdminNavPlaceholderId = typeof ADMIN_NAV_PLACEHOLDER_ID;
export type AdminNavItemId = AdminNavSection | AdminNavPlaceholderId;

export interface AdminNavItem {
  id: AdminNavItemId;
  label: string;
  /** Tên glyph Material Symbols (map sang lucide qua `ui/Icon`). */
  icon: string;
  /** Badge số — CHỈ truyền khi > 0 (xem `docs/design/data-honesty.md`). */
  badge?: string | null;
  badgeColor?: string;
  /** Mục chưa có màn hình: mờ, không bấm được, không điều hướng. */
  disabled?: boolean;
}

export interface AdminNavGroup {
  group?: string;
  items: AdminNavItem[];
}

export interface AdminNavCounts {
  /** Số việc đang mở (đơn chưa hoàn tất/huỷ) — badge duy nhất của mục đơn canonical. */
  activeJobsCount: number;
  productsCount: number;
  materialsCount: number;
  accessoriesCount: number;
  lowStockCount: number;
  /** Badge số máy in; `null` = chưa khai máy nào ⇒ KHÔNG hiện badge. */
  fleetBadge: string | null;
}

/**
 * Route cũ VẪN deep-link được (không xoá route) — chỉ là alias hiển thị của một mục canonical.
 * Nhờ vậy sidebar chỉ có MỘT đường vào cho mỗi khu, còn URL/bookmark cũ không chết.
 */
export const ADMIN_SECTION_ALIASES: Partial<Record<AdminNavSection, AdminNavSection>> = {
  'group0-overview': 'overview',
  workshops: 'partners',
  customers: 'users',
  'pricing-engine': 'pricing',
  'pricing-setup': 'pricing',
  'cost-rules': 'pricing',
  queue: 'orders',
};

/** Route hiện tại → mục sidebar cần highlight (alias vẫn sáng đúng mục canonical). */
export function canonicalAdminSection(section: AdminNavSection): AdminNavSection {
  return ADMIN_SECTION_ALIASES[section] ?? section;
}

const BADGE_MUTED = 'bg-surface-muted text-fg-muted border border-line';

/**
 * MỘT nguồn nhãn duy nhất cho sidebar + breadcrumb + `h1`. Nhãn ngắn, không jargon; nhãn kho/máy
 * nêu rõ NGUỒN DỮ LIỆU ("Kho catalog" vs "Kho xưởng", "Máy in nền tảng") vì hai bảng khác nhau
 * (`materials`/`product_accessories` vs `workshop_materials`; `printer_fleet` vs `workshop_machines`).
 * Badge được gắn động trong `buildAdminNavGroups`.
 */
interface AdminNavLayoutItem {
  id: AdminNavItemId;
  label: string;
  icon: string;
  disabled?: boolean;
}

const ADMIN_NAV_LAYOUT: readonly { group: string; items: readonly AdminNavLayoutItem[] }[] = [
  {
    group: 'Tổng quan',
    items: [{ id: 'overview', label: 'Tổng quan', icon: 'dashboard' }],
  },
  {
    group: 'Đơn & khách',
    items: [
      { id: 'orders', label: 'Đơn hàng & điều phối', icon: 'receipt_long' },
      { id: 'users', label: 'Khách hàng', icon: 'manage_accounts' },
    ],
  },
  {
    group: 'Designer & sản phẩm',
    items: [
      { id: 'designers', label: 'Nhà thiết kế & bản quyền', icon: 'draw' },
      { id: 'products', label: 'Sản phẩm & catalog', icon: 'inventory_2' },
    ],
  },
  {
    group: 'Xưởng & sản xuất',
    items: [
      { id: 'partners', label: 'Xưởng in đối tác', icon: 'factory' },
      { id: 'machines', label: 'Máy in nền tảng', icon: 'print' },
      { id: 'inventory', label: 'Kho xưởng', icon: 'shelves' },
      { id: 'materials', label: 'Kho catalog · Nhựa & Resin', icon: 'layers' },
      { id: 'hardware', label: 'Kho catalog · Phụ kiện', icon: 'extension' },
    ],
  },
  {
    group: 'Tiền & đối soát',
    items: [
      { id: 'pricing', label: 'Công thức giá', icon: 'tune' },
      { id: 'quote-calc', label: 'Báo giá dự toán', icon: 'calculate' },
      {
        id: ADMIN_NAV_PLACEHOLDER_ID,
        label: 'Đối soát (sắp có)',
        icon: 'account_balance_wallet',
        disabled: true,
      },
    ],
  },
  {
    group: 'Nội dung & quản trị',
    items: [
      { id: 'storefront', label: 'Trang chủ & nội dung', icon: 'storefront' },
      { id: 'seo', label: 'SEO', icon: 'travel_explore' },
      { id: 'settings', label: 'Cài đặt hệ thống', icon: 'settings' },
      { id: 'audit-log', label: 'Nhật ký thay đổi', icon: 'history' },
    ],
  },
];

function navBadge(id: AdminNavItemId, counts: AdminNavCounts): string | null {
  const count =
    id === 'orders'
      ? counts.activeJobsCount
      : id === 'products'
        ? counts.productsCount
        : id === 'materials'
          ? counts.materialsCount
          : id === 'hardware'
            ? counts.accessoriesCount
            : id === 'inventory'
              ? counts.lowStockCount
              : 0;

  if (id === 'machines') return counts.fleetBadge;
  return count > 0 ? `${count}` : null;
}

/**
 * Vai trò admin demo (M4-04): chỉ hiện mục mà vai trò được mô phỏng có quyền.
 * Mục "sắp có" (Đối soát) thuộc khu tiền ⇒ chỉ hiện với `full`/`finance`.
 */
function isNavItemAllowed(role: MockAdminRole, id: AdminNavItemId): boolean {
  if (role === 'full') return true;
  if (id === ADMIN_NAV_PLACEHOLDER_ID) return role === 'finance';
  return isMockAdminSectionAllowed(role, id);
}

export function buildAdminNavGroups(
  counts: AdminNavCounts,
  role: MockAdminRole = 'full'
): AdminNavGroup[] {
  return ADMIN_NAV_LAYOUT.map((group) => ({
    group: group.group,
    items: group.items
      .filter((item) => isNavItemAllowed(role, item.id))
      .map((item) => ({
        ...item,
        badge: item.disabled ? null : navBadge(item.id, counts),
        badgeColor: BADGE_MUTED,
      })),
  })).filter((group) => group.items.length > 0);
}

export interface AdminNavEntry {
  group: string;
  item: AdminNavItem;
}

/**
 * Tra cứu nhãn nhóm + mục cho MỘT section (alias trả về mục canonical).
 * Breadcrumb/`h1` dùng hàm này thay vì map riêng ⇒ sidebar và breadcrumb không thể lệch nhãn.
 */
export function findAdminNavEntry(section: AdminNavSection): AdminNavEntry | null {
  const canonical = canonicalAdminSection(section);
  for (const group of ADMIN_NAV_LAYOUT) {
    const item = group.items.find((row) => row.id === canonical && !row.disabled);
    if (item) {
      return { group: group.group, item: { ...item } };
    }
  }
  return null;
}
