/**
 * Unit test — vai trò admin con của bản DEMO (Task M4-04).
 *
 * Vì sao quan trọng: phân quyền ở đây chỉ là MÔ PHỎNG UI (sessionStorage) để demo 4 kiểu admin.
 * Nó phải chặn deep-link đúng như một màn 403 (không render panel), nhưng tuyệt đối không được
 * kéo Supabase/DB vào hay tự cấp quyền thật; live admin luôn là `full`.
 *
 * Test thuần: không React/DOM/Supabase; storage dùng Map.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { AdminNavSection } from '../../src/types';
import {
  buildAdminNavGroups,
  canonicalAdminSection,
  type AdminNavCounts,
} from '../../src/frontend/components/admin/AdminSidebar';
import {
  DEFAULT_MOCK_ADMIN_ROLE,
  MOCK_ADMIN_ROLES,
  MOCK_ADMIN_ROLE_LABELS,
  MOCK_ADMIN_ROLE_STORAGE_KEY,
  isMockAdminSectionAllowed,
  mockAdminRoleStorage,
  readMockAdminRole,
  toMockAdminRole,
  writeMockAdminRole,
  type MockAdminRole,
  type MockAdminRoleStorage,
} from '../../src/backend/marketplace/mock/roles';

const ALL_SECTIONS: readonly AdminNavSection[] = [
  'overview',
  'group0-overview',
  'workshops',
  'partners',
  'machines',
  'designers',
  'users',
  'customers',
  'pricing',
  'pricing-engine',
  'pricing-setup',
  'cost-rules',
  'materials',
  'hardware',
  'quote-calc',
  'queue',
  'orders',
  'products',
  'inventory',
  'storefront',
  'seo',
  'settings',
  'audit-log',
];

const COUNTS: AdminNavCounts = {
  activeJobsCount: 0,
  productsCount: 0,
  materialsCount: 0,
  lowStockCount: 0,
  accessoriesCount: 0,
  fleetBadge: null,
};

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: MockAdminRoleStorage & { data: Map<string, string> } = {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
  return storage;
}

/** Giống view: URL (kể cả alias) → canonical → kiểm quyền. */
function allowedAtUrl(role: MockAdminRole, urlSection: AdminNavSection): boolean {
  return isMockAdminSectionAllowed(role, canonicalAdminSection(urlSection));
}

function navIds(role: MockAdminRole): string[] {
  return buildAdminNavGroups(COUNTS, role).flatMap((group) => group.items.map((item) => item.id));
}

describe('mockAdminRoles — mapping vai trò → mục', () => {
  test('default là full và full mở mọi section', () => {
    assert.equal(DEFAULT_MOCK_ADMIN_ROLE, 'full');
    for (const section of ALL_SECTIONS) {
      assert.equal(isMockAdminSectionAllowed('full', section), true, `full phải mở ${section}`);
      assert.equal(allowedAtUrl('full', section), true, `full phải mở URL ${section}`);
    }
  });

  test('mọi vai trò con đều có Tổng quan làm điểm vào', () => {
    for (const role of MOCK_ADMIN_ROLES) {
      assert.equal(isMockAdminSectionAllowed(role, 'overview'), true, `${role} cần overview`);
    }
  });

  test('Ops: đơn/xưởng/máy in/kho, không mở catalog hay giá', () => {
    assert.deepEqual(
      ['orders', 'partners', 'machines', 'inventory'].map((s) =>
        isMockAdminSectionAllowed('ops', s as AdminNavSection)
      ),
      [true, true, true, true]
    );
    for (const denied of ['products', 'designers', 'pricing', 'users', 'settings'] as const) {
      assert.equal(isMockAdminSectionAllowed('ops', denied), false, `ops không mở ${denied}`);
    }
  });

  test('Catalog: sản phẩm/designer/kho catalog, không mở đơn hay giá', () => {
    assert.deepEqual(
      ['products', 'designers', 'materials', 'hardware'].map((s) =>
        isMockAdminSectionAllowed('catalog', s as AdminNavSection)
      ),
      [true, true, true, true]
    );
    for (const denied of ['orders', 'partners', 'pricing', 'users', 'audit-log'] as const) {
      assert.equal(isMockAdminSectionAllowed('catalog', denied), false, `catalog không mở ${denied}`);
    }
  });

  test('Finance: giá/báo giá/đối soát đơn/nhật ký, không mở xưởng hay khách hàng', () => {
    assert.deepEqual(
      ['orders', 'pricing', 'quote-calc', 'audit-log'].map((s) =>
        isMockAdminSectionAllowed('finance', s as AdminNavSection)
      ),
      [true, true, true, true]
    );
    for (const denied of ['machines', 'inventory', 'users', 'products', 'settings'] as const) {
      assert.equal(isMockAdminSectionAllowed('finance', denied), false, `finance không mở ${denied}`);
    }
  });

  test('Support: khách hàng + đơn, không mở danh mục/giá/xưởng', () => {
    assert.deepEqual(
      ['users', 'orders'].map((s) => isMockAdminSectionAllowed('support', s as AdminNavSection)),
      [true, true]
    );
    for (const denied of ['pricing', 'products', 'machines', 'designers', 'audit-log'] as const) {
      assert.equal(isMockAdminSectionAllowed('support', denied), false, `support không mở ${denied}`);
    }
  });
});

describe('mockAdminRoles — deep-link 403 (URL alias quy về canonical)', () => {
  test('catalog mở sản phẩm nhưng bị chặn ở /admin/queue và /admin/orders', () => {
    assert.equal(allowedAtUrl('catalog', 'products'), true);
    assert.equal(allowedAtUrl('catalog', 'queue'), false);
    assert.equal(allowedAtUrl('catalog', 'orders'), false);
    assert.equal(allowedAtUrl('catalog', 'group0-overview'), true);
  });

  test('finance mở /admin/queue (alias orders) nhưng bị chặn xưởng/khách hàng', () => {
    assert.equal(allowedAtUrl('finance', 'queue'), true);
    assert.equal(allowedAtUrl('finance', 'machines'), false);
    assert.equal(allowedAtUrl('finance', 'customers'), false);
    assert.equal(allowedAtUrl('finance', 'pricing-setup'), true);
  });

  test('support mở /admin/customers (alias users), bị chặn xưởng và giá', () => {
    assert.equal(allowedAtUrl('support', 'customers'), true);
    assert.equal(allowedAtUrl('support', 'workshops'), false);
    assert.equal(allowedAtUrl('support', 'pricing'), false);
    assert.equal(allowedAtUrl('support', 'cost-rules'), false);
  });

  test('ops mở /admin/workshops (alias partners), bị chặn catalog', () => {
    assert.equal(allowedAtUrl('ops', 'workshops'), true);
    assert.equal(allowedAtUrl('ops', 'products'), false);
  });
});

describe('mockAdminRoles — nav filter (một nguồn nhãn)', () => {
  test('full giữ nguyên toàn bộ nav, kể cả mục "sắp có"', () => {
    const ids = navIds('full');
    assert.ok(ids.includes('money-coming-soon'));
    assert.ok(ids.includes('products') && ids.includes('orders') && ids.includes('settings'));
    assert.equal(ids.length, 17);
  });

  test('vai trò con chỉ thấy mục được phân và không còn nhóm rỗng', () => {
    assert.deepEqual(navIds('ops'), ['overview', 'orders', 'partners', 'machines', 'inventory']);
    assert.deepEqual(navIds('catalog'), ['overview', 'designers', 'products', 'materials', 'hardware']);
    assert.deepEqual(navIds('finance'), [
      'overview',
      'orders',
      'pricing',
      'quote-calc',
      'money-coming-soon',
      'audit-log',
    ]);
    assert.deepEqual(navIds('support'), ['overview', 'orders', 'users']);

    for (const role of MOCK_ADMIN_ROLES) {
      assert.equal(
        buildAdminNavGroups(COUNTS, role).every((group) => group.items.length > 0),
        true,
        `${role} không được để nhóm rỗng`
      );
    }
  });

  test('nhãn nav đến từ MỘT nguồn: nhãn của mục trùng nhau giữa mọi vai trò', () => {
    const labelOf = (role: MockAdminRole) =>
      new Map(
        buildAdminNavGroups(COUNTS, role).flatMap((group) =>
          group.items.map((item) => [item.id, item.label] as const)
        )
      );
    const full = labelOf('full');
    for (const role of MOCK_ADMIN_ROLES) {
      for (const [id, label] of labelOf(role)) {
        assert.equal(label, full.get(id), `${role}.${id} lệch nhãn`);
      }
    }
  });
});

describe('mockAdminRoles — sessionStorage (default full, không cấp quyền)', () => {
  test('không có storage / giá trị lạ → full', () => {
    assert.equal(readMockAdminRole(null), 'full');
    assert.equal(readMockAdminRole(memoryStorage()), 'full');
    assert.equal(readMockAdminRole(memoryStorage({ [MOCK_ADMIN_ROLE_STORAGE_KEY]: 'ops' })), 'ops');
    assert.equal(readMockAdminRole(memoryStorage({ [MOCK_ADMIN_ROLE_STORAGE_KEY]: 'root' })), 'full');
    assert.equal(readMockAdminRole(memoryStorage({ [MOCK_ADMIN_ROLE_STORAGE_KEY]: '' })), 'full');
  });

  test('storage lỗi (private mode) → full, không ném', () => {
    const throwing: MockAdminRoleStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    assert.equal(readMockAdminRole(throwing), 'full');
    assert.doesNotThrow(() => writeMockAdminRole('finance', throwing));
    assert.equal(mockAdminRoleStorage(), null, 'Node không có window ⇒ không storage');
  });

  test('ghi/đọc đúng key, giá trị lạ bị chuẩn hoá về full', () => {
    const storage = memoryStorage();
    writeMockAdminRole('support', storage);
    assert.equal(storage.data.get('vcube_demo_admin_role'), 'support');
    assert.equal(MOCK_ADMIN_ROLE_STORAGE_KEY, 'vcube_demo_admin_role');
    assert.equal(readMockAdminRole(storage), 'support');

    writeMockAdminRole('superuser' as MockAdminRole, storage);
    assert.equal(storage.data.get(MOCK_ADMIN_ROLE_STORAGE_KEY), 'full');
    assert.equal(toMockAdminRole(undefined), 'full');
  });

  test('4 vai trò con + full đều có nhãn tiếng Việt', () => {
    assert.deepEqual([...MOCK_ADMIN_ROLES], ['full', 'ops', 'catalog', 'finance', 'support']);
    for (const role of MOCK_ADMIN_ROLES) {
      assert.ok(MOCK_ADMIN_ROLE_LABELS[role].trim().length > 0, `${role} thiếu nhãn`);
    }
  });
});

describe('mockAdminRoles — source guard (không Supabase/DB/mạng)', () => {
  const stripComments = (source: string) =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  test('roles.ts thuần: không Supabase/DB/fetch/React', () => {
    const source = stripComments(
      readFileSync(join(process.cwd(), 'src', 'backend', 'marketplace', 'mock', 'roles.ts'), 'utf8')
    );
    assert.doesNotMatch(source, /supabase|dbService|rest\/v1|storage\.from/i);
    assert.doesNotMatch(source, /fetch\(|XMLHttpRequest/);
    assert.doesNotMatch(source, /from\s+['"]react['"]/);
    assert.doesNotMatch(source, /localStorage/);
  });

  test('test này chỉ import module mock/thuần, không Supabase', () => {
    const source = readFileSync(join(process.cwd(), 'tests', 'unit', 'mockAdminRoles.test.ts'), 'utf8');
    const modules = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((match) => match[1]);
    assert.equal(
      modules.some((path) => /supabase/i.test(path)),
      false,
      'test không được import Supabase'
    );
    assert.ok(modules.some((path) => path.includes('marketplace/mock/roles')));
  });
});
