/**
 * Mock marketplace mode — Task M0-01.
 *
 * `VITE_MOCK_MARKETPLACE=true` bật marketplace demo bằng dữ liệu mock (sessionStorage),
 * 4 vai trò demo; KHÔNG gọi Supabase/DB và KHÔNG cấp quyền live. Mặc định tắt (`false`
 * hoặc thiếu biến): mọi nhánh live giữ nguyên hành vi cũ.
 */

import type { UserRole } from '@/types';

export type DemoRole = 'buyer' | 'designer' | 'workshop' | 'admin';

export const DEMO_ROLES: readonly DemoRole[] = ['buyer', 'designer', 'workshop', 'admin'];

/** Vai trò UI (`UserRole`) tương ứng — `workshop` dùng nhãn `lab` sẵn có của app. */
export const DEMO_ROLE_TO_USER_ROLE: Record<DemoRole, UserRole> = {
  buyer: 'customer',
  designer: 'designer',
  workshop: 'lab',
  admin: 'admin',
};

export const DEMO_ROLE_LABELS: Record<DemoRole, string> = {
  buyer: 'Khách hàng',
  designer: 'Nhà thiết kế',
  workshop: 'Xưởng in',
  admin: 'Quản trị',
};

export const DEMO_ROLE_STORAGE_KEY = 'vcube_demo_role';
export const DEFAULT_DEMO_ROLE: DemoRole = 'buyer';

/** `import.meta.env` không có type sẵn (repo không cài `vite/client`) → đọc qua cast. */
function readEnv(): Record<string, unknown> | undefined {
  return (import.meta as unknown as { env?: Record<string, unknown> }).env;
}

/** Chỉ đúng chuỗi `'true'` mới bật; mọi giá trị khác (kể cả boolean `true`) là tắt. */
export function parseMockMarketplaceFlag(value: unknown): boolean {
  return value === 'true';
}

export function isMockMarketplace(): boolean {
  return parseMockMarketplaceFlag(readEnv()?.VITE_MOCK_MARKETPLACE);
}

export function isDemoRole(value: unknown): value is DemoRole {
  return typeof value === 'string' && (DEMO_ROLES as readonly string[]).includes(value);
}

/** Giá trị lạ (session cũ/hỏng) → buyer; không bao giờ tự suy ra admin. */
export function toDemoRole(value: unknown): DemoRole {
  return isDemoRole(value) ? value : DEFAULT_DEMO_ROLE;
}

export function toUserRole(role: DemoRole): UserRole {
  return DEMO_ROLE_TO_USER_ROLE[toDemoRole(role)];
}

/** Vai trò UI → vai trò demo (dùng để tô trạng thái nút đang chọn). */
export function demoRoleFromUserRole(role: UserRole): DemoRole {
  switch (role) {
    case 'designer':
      return 'designer';
    case 'admin':
      return 'admin';
    case 'lab':
      return 'workshop';
    default:
      return 'buyer';
  }
}

/** Tối thiểu của Web Storage để test bằng object thuần (không cần DOM). */
export interface DemoRoleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** sessionStorage của tab hiện tại; `null` khi không có (test/SSR) hoặc bị chặn. */
export function demoRoleStorage(): DemoRoleStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readDemoRole(storage: DemoRoleStorage | null = demoRoleStorage()): DemoRole {
  try {
    return toDemoRole(storage?.getItem(DEMO_ROLE_STORAGE_KEY));
  } catch {
    return DEFAULT_DEMO_ROLE;
  }
}

/**
 * Lưu vai trò demo vào sessionStorage (chỉ trong tab; KHÔNG localStorage, KHÔNG Supabase).
 * Chỉ gọi từ nhánh mock mode — không cấp quyền DB/live.
 */
export function writeDemoRole(
  role: DemoRole,
  storage: DemoRoleStorage | null = demoRoleStorage()
): void {
  try {
    storage?.setItem(DEMO_ROLE_STORAGE_KEY, toDemoRole(role));
  } catch {
    /* ignore: private mode chặn sessionStorage — vai trò vẫn nằm trong state React */
  }
}

/** API vai trò demo cho UI/port (M0-02 import từ đây). Đọc sessionStorage, lạ → buyer. */
export function getDemoRole(storage: DemoRoleStorage | null = demoRoleStorage()): DemoRole {
  return readDemoRole(storage);
}

export interface SetDemoRoleOptions {
  /** Storage thay thế (test thuần, không cần DOM). */
  storage?: DemoRoleStorage | null;
  /** Ghi đè cờ mock (test); mặc định đọc `VITE_MOCK_MARKETPLACE`. */
  mockEnabled?: boolean;
}

/**
 * Đặt vai trò demo — CHỈ khi mock mode bật (live: no-op), chỉ ghi sessionStorage.
 * Không gọi Supabase và không cấp quyền DB/live.
 */
export function setDemoRole(role: DemoRole, options: SetDemoRoleOptions = {}): void {
  const mockEnabled = options.mockEnabled ?? isMockMarketplace();
  if (!mockEnabled) return;
  writeDemoRole(role, options.storage === undefined ? demoRoleStorage() : options.storage);
}
