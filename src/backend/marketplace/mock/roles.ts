/**
 * Vai trò admin con (DEMO) — Task M4-04.
 *
 * CHỈ mô phỏng UI: lọc mục sidebar + chặn deep-link bằng màn 403 mock. Không gọi Supabase,
 * không cấp quyền DB/live — live admin luôn là `full` (view bỏ qua file này khi mock tắt).
 * Vai trò lưu ở sessionStorage của tab (`vcube_demo_admin_role`); giá trị lạ/hỏng → `full`,
 * đúng mặc định demo của admin, không tự suy ra quyền khác.
 *
 * Mục ở đây là section CANONICAL (`AdminNavSection`); alias URL (`queue`, `customers`, …) do
 * `canonicalAdminSection()` trong `AdminSidebar` quy về canonical trước khi kiểm quyền.
 */

import type { AdminNavSection } from '@/types';

export type MockAdminRole = 'full' | 'ops' | 'catalog' | 'finance' | 'support';

export const MOCK_ADMIN_ROLES: readonly MockAdminRole[] = [
  'full',
  'ops',
  'catalog',
  'finance',
  'support',
];

export const DEFAULT_MOCK_ADMIN_ROLE: MockAdminRole = 'full';
export const MOCK_ADMIN_ROLE_STORAGE_KEY = 'vcube_demo_admin_role';

export const MOCK_ADMIN_ROLE_LABELS: Record<MockAdminRole, string> = {
  full: 'Quản trị đầy đủ',
  ops: 'Vận hành',
  catalog: 'Danh mục',
  finance: 'Tài chính',
  support: 'Hỗ trợ',
};

/** Một dòng mô tả phạm vi — hiện dưới ô chọn vai trò demo trong sidebar. */
export const MOCK_ADMIN_ROLE_DESCRIPTIONS: Record<MockAdminRole, string> = {
  full: 'Toàn bộ console, như admin live.',
  ops: 'Đơn hàng, xưởng in, máy in, kho xưởng.',
  catalog: 'Sản phẩm, nhà thiết kế, kho catalog.',
  finance: 'Công thức giá, báo giá, nhật ký thay đổi.',
  support: 'Khách hàng và đơn hàng.',
};

/** Mục canonical mỗi vai trò con được mở. `full` = mọi mục. */
const ROLE_SECTIONS: Record<Exclude<MockAdminRole, 'full'>, readonly AdminNavSection[]> = {
  ops: ['overview', 'orders', 'partners', 'machines', 'inventory'],
  catalog: ['overview', 'products', 'designers', 'materials', 'hardware'],
  finance: ['overview', 'orders', 'pricing', 'quote-calc', 'audit-log'],
  support: ['overview', 'orders', 'users'],
};

export function isMockAdminRole(value: unknown): value is MockAdminRole {
  return typeof value === 'string' && (MOCK_ADMIN_ROLES as readonly string[]).includes(value);
}

/** Giá trị lạ (session cũ/hỏng) → `full`; mock-only nên không đụng quyền thật. */
export function toMockAdminRole(value: unknown): MockAdminRole {
  return isMockAdminRole(value) ? value : DEFAULT_MOCK_ADMIN_ROLE;
}

/** Quyền mở một section CANONICAL. Gọi sau `canonicalAdminSection()` khi đầu vào là URL. */
export function isMockAdminSectionAllowed(
  role: MockAdminRole,
  section: AdminNavSection
): boolean {
  return role === 'full' || ROLE_SECTIONS[role].includes(section);
}

/** Tối thiểu của Web Storage để test bằng object thuần (không cần DOM). */
export interface MockAdminRoleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function mockAdminRoleStorage(): MockAdminRoleStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readMockAdminRole(
  storage: MockAdminRoleStorage | null = mockAdminRoleStorage()
): MockAdminRole {
  try {
    return toMockAdminRole(storage?.getItem(MOCK_ADMIN_ROLE_STORAGE_KEY));
  } catch {
    return DEFAULT_MOCK_ADMIN_ROLE;
  }
}

/** Chỉ ghi sessionStorage — không gửi request, không đổi quyền DB/live. */
export function writeMockAdminRole(
  role: MockAdminRole,
  storage: MockAdminRoleStorage | null = mockAdminRoleStorage()
): void {
  try {
    storage?.setItem(MOCK_ADMIN_ROLE_STORAGE_KEY, toMockAdminRole(role));
  } catch {
    /* ignore: private mode chặn sessionStorage — state React vẫn đổi cho tab này */
  }
}
