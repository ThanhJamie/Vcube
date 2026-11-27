/**
 * Unit test — `src/backend/marketplace/mode.ts` (Task M0-01).
 *
 * Vì sao quan trọng: flag `VITE_MOCK_MARKETPLACE` quyết định app chạy mock hay live.
 * Nếu parse sai (ví dụ coi `'false'`/boolean là bật) thì dữ liệu demo có thể lọt vào
 * live; nếu vai trò demo không map đúng thì demo sai actor. Test thuần, không DOM/React.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_DEMO_ROLE,
  DEMO_ROLES,
  DEMO_ROLE_STORAGE_KEY,
  DEMO_ROLE_TO_USER_ROLE,
  demoRoleFromUserRole,
  getDemoRole,
  parseMockMarketplaceFlag,
  readDemoRole,
  setDemoRole,
  toDemoRole,
  toUserRole,
  writeDemoRole,
  type DemoRoleStorage,
} from '../../src/backend/marketplace/mode';

/** Storage giả thuần JS — đủ để test round-trip mà không cần DOM/sessionStorage. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe('marketplaceMode — cờ VITE_MOCK_MARKETPLACE', () => {
  test("chỉ chuỗi 'true' mới bật mock mode", () => {
    assert.equal(parseMockMarketplaceFlag('true'), true);
    assert.equal(parseMockMarketplaceFlag('false'), false);
    assert.equal(parseMockMarketplaceFlag('TRUE'), false);
    assert.equal(parseMockMarketplaceFlag('1'), false);
    assert.equal(parseMockMarketplaceFlag(true), false);
  });

  test('thiếu biến / giá trị rỗng ⇒ tắt (live không đổi hành vi)', () => {
    assert.equal(parseMockMarketplaceFlag(undefined), false);
    assert.equal(parseMockMarketplaceFlag(null), false);
    assert.equal(parseMockMarketplaceFlag(''), false);
  });
});

describe('marketplaceMode — vai trò demo', () => {
  test('4 vai trò demo cố định', () => {
    assert.deepEqual([...DEMO_ROLES], ['buyer', 'designer', 'workshop', 'admin']);
  });

  test('map sang vai trò UI: buyer→customer, designer→designer, workshop→lab, admin→admin', () => {
    assert.equal(toUserRole('buyer'), 'customer');
    assert.equal(toUserRole('designer'), 'designer');
    assert.equal(toUserRole('workshop'), 'lab');
    assert.equal(toUserRole('admin'), 'admin');
    assert.deepEqual(DEMO_ROLE_TO_USER_ROLE, {
      buyer: 'customer',
      designer: 'designer',
      workshop: 'lab',
      admin: 'admin',
    });
  });

  test('vai trò UI quay lại vai trò demo đúng (lab→workshop, customer→buyer)', () => {
    assert.equal(demoRoleFromUserRole('customer'), 'buyer');
    assert.equal(demoRoleFromUserRole('designer'), 'designer');
    assert.equal(demoRoleFromUserRole('lab'), 'workshop');
    assert.equal(demoRoleFromUserRole('admin'), 'admin');
  });

  test('vai trò lạ/không hợp lệ fallback buyer (không bao giờ tự nâng admin)', () => {
    assert.equal(DEFAULT_DEMO_ROLE, 'buyer');
    assert.equal(toDemoRole(undefined), 'buyer');
    assert.equal(toDemoRole('root'), 'buyer');
    assert.equal(toDemoRole('ADMIN'), 'buyer');
    assert.equal(toDemoRole(42), 'buyer');
  });
});

describe('marketplaceMode — sessionStorage vcube_demo_role', () => {
  test('đọc khi chưa có giá trị ⇒ buyer', () => {
    assert.equal(readDemoRole(memoryStorage()), 'buyer');
  });

  test('ghi rồi đọc lại đúng vai trò, đúng key', () => {
    const storage = memoryStorage();
    writeDemoRole('admin', storage);
    assert.equal(storage.data.get(DEMO_ROLE_STORAGE_KEY), 'admin');
    assert.equal(DEMO_ROLE_STORAGE_KEY, 'vcube_demo_role');
    assert.equal(readDemoRole(storage), 'admin');
  });

  test('giá trị cũ/hỏng trong storage ⇒ fallback buyer', () => {
    assert.equal(readDemoRole(memoryStorage({ [DEMO_ROLE_STORAGE_KEY]: 'root' })), 'buyer');
  });

  test('storage lỗi (private mode) không ném lỗi', () => {
    const throwing: DemoRoleStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    assert.equal(readDemoRole(throwing), 'buyer');
    assert.doesNotThrow(() => writeDemoRole('designer', throwing));
    assert.doesNotThrow(() => writeDemoRole('designer', null));
    assert.equal(readDemoRole(null), 'buyer');
  });
});

describe('marketplaceMode — getDemoRole/setDemoRole (API cho M0-02)', () => {
  test('setDemoRole → getDemoRole round-trip trong mock mode', () => {
    const storage = memoryStorage();
    setDemoRole('workshop', { storage, mockEnabled: true });
    assert.equal(storage.data.get(DEMO_ROLE_STORAGE_KEY), 'workshop');
    assert.equal(getDemoRole(storage), 'workshop');
  });

  test('getDemoRole: missing/unknown ⇒ buyer', () => {
    assert.equal(getDemoRole(memoryStorage()), 'buyer');
    assert.equal(getDemoRole(memoryStorage({ [DEMO_ROLE_STORAGE_KEY]: 'root' })), 'buyer');
  });

  test('setDemoRole ngoài mock mode là no-op (live không bị ghi sessionStorage)', () => {
    const storage = memoryStorage();
    setDemoRole('admin', { storage, mockEnabled: false });
    assert.equal(storage.data.has(DEMO_ROLE_STORAGE_KEY), false);
    assert.equal(getDemoRole(storage), 'buyer');
  });
});
