import { AdminNavSection } from '@/types';
import { isMockAdminSectionAllowed, type MockAdminRole } from '@backend/marketplace/mock/roles';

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

/** MỘT nguồn nhãn duy nhất cho sidebar + breadcrumb + `h1`. Badge gắn trong `buildAdminNavGroups`. */
interface AdminNavLayoutItem {
  id: AdminNavSection;
  label: string;
  icon: string;
}

const ADMIN_NAV_LAYOUT: readonly { group: string; items: readonly AdminNavLayoutItem[] }[] = [
  {
    group: 'Tổng quan',
    items: [{ id: 'overview', label: 'Việc cần làm', icon: 'dashboard' }],
  },
  {
    group: 'Đơn & khách',
    items: [
      { id: 'orders', label: 'Đơn hàng', icon: 'receipt_long' },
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
      { id: 'materials', label: 'Nhựa & Resin', icon: 'layers' },
      { id: 'hardware', label: 'Phụ kiện', icon: 'extension' },
    ],
  },
  {
    group: 'Giá',
    items: [
      { id: 'pricing', label: 'Công thức giá', icon: 'tune' },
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

function navBadge(id: AdminNavSection, counts: AdminNavCounts): string | null {
  const count =
    id === 'orders'
      ? counts.activeJobsCount
      : id === 'products'
        ? counts.productsCount
        : id === 'materials'
          ? counts.materialsCount
          : id === 'hardware'
            ? counts.accessoriesCount
            : 0;
  return count > 0 ? `${count}` : null;
}

/** Vai trò admin demo (M4-04): chỉ hiện mục mà vai trò được mô phỏng có quyền. */
function isNavItemAllowed(role: MockAdminRole, id: AdminNavSection): boolean {
  return role === 'full' || isMockAdminSectionAllowed(role, id);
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
        badge: navBadge(item.id, counts),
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
    const item = group.items.find((row) => row.id === canonical);
    if (item) {
      return { group: group.group, item: { ...item } };
    }
  }
  return null;
}
