import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Product,
  Order,
  SiteContentConfig,
  MaterialProfile,
  PrinterProfile,
  InkiriCostFormulaConfig,
  AccessoryItem
} from '@/types';
import {
  AdminNavSection,
  buildAdminNavGroups,
  canonicalAdminSection,
  findAdminNavEntry,
} from '../components/admin/AdminSidebar';
import { AppShell, Button, EmptyState, Field, Icon, Input, Select, SideNav, Topbar } from '@frontend/ui';
import { DashboardPanelHost, type DashboardTab } from '../components/dashboard/DashboardTabs';
import { parseAdminQueueId, type AdminQueueId } from '@frontend/lib/adminQueues';
import { isMockMarketplace } from '@backend/marketplace/mode';
import {
  MOCK_ADMIN_ROLE_DESCRIPTIONS,
  MOCK_ADMIN_ROLE_LABELS,
  MOCK_ADMIN_ROLES,
  isMockAdminSectionAllowed,
  readMockAdminRole,
  toMockAdminRole,
  writeMockAdminRole,
  type MockAdminRole,
} from '@backend/marketplace/mock/roles';

// ==============================================================================
// LAZY-LOADED ADMIN PANELS FOR OPTIMAL CODE SPLITTING & FAST INITIAL LOAD
// ==============================================================================
const Group0OverviewPanel = React.lazy(() => import('../components/admin/groups/Group0OverviewPanel'));
const Group1WorkshopsPanel = React.lazy(() => import('../components/admin/groups/Group1WorkshopsPanel'));
const Group2DesignersPanel = React.lazy(() => import('../components/admin/groups/Group2DesignersPanel'));
const Group3CustomersPanel = React.lazy(() => import('../components/admin/groups/Group3CustomersPanel'));
const Group4PricingEnginePanel = React.lazy(() => import('../components/admin/groups/Group4PricingEnginePanel'));
const Group5ProductionPanel = React.lazy(() => import('../components/admin/groups/Group5ProductionPanel'));

// Secondary CMS & System Panels Lazy-loaded
const AdminProductsPanel = React.lazy(() =>
  import('../components/admin/AdminProductsPanel').then((m) => ({ default: m.AdminProductsPanel }))
);
const AdminStorefrontPanel = React.lazy(() =>
  import('../components/admin/AdminStorefrontPanel').then((m) => ({ default: m.AdminStorefrontPanel }))
);
const AdminSeoPanel = React.lazy(() =>
  import('../components/admin/AdminSeoPanel').then((m) => ({ default: m.AdminSeoPanel }))
);
const AdminSettingsPanel = React.lazy(() =>
  import('../components/admin/AdminSettingsPanel').then((m) => ({ default: m.AdminSettingsPanel }))
);
// Màn KHO VẬT LIỆU (`/admin/inventory`): trước đây mục menu này mở nhầm màn Kanban sản xuất,
// còn màn kho chỉ với tới được như một sub-tab trong cấu hình định giá (`PricingConfigPanel`).
const WarehouseInventoryPanel = React.lazy(() =>
  import('../components/admin/WarehouseInventoryPanel').then((m) => ({ default: m.WarehouseInventoryPanel }))
);
// Nhật ký thay đổi cấu hình (`setting_audit`) — chỉ admin đọc được (RLS).
const AdminAuditLogPanel = React.lazy(() =>
  import('../components/admin/AdminAuditLogPanel').then((m) => ({ default: m.AdminAuditLogPanel }))
);

// URL alias của nhóm "Danh mục & định giá": cùng `Group4PricingEnginePanel`, chỉ khác sub-tab mở đầu.
type PricingSection =
  | 'pricing'
  | 'pricing-engine'
  | 'pricing-setup'
  | 'cost-rules'
  | 'materials'
  | 'hardware'
  | 'quote-calc';

const PRICING_INITIAL_SUBTAB: Record<
  PricingSection,
  'formula' | 'materials' | 'accessories' | 'estimator'
> = {
  pricing: 'formula',
  'pricing-engine': 'formula',
  'pricing-setup': 'formula',
  'cost-rules': 'formula',
  materials: 'materials',
  hardware: 'accessories',
  'quote-calc': 'estimator',
};

const PRICING_SECTIONS = Object.keys(PRICING_INITIAL_SUBTAB) as PricingSection[];

// High-tech Suspense Loading Skeleton
const AdminPanelLoadingSkeleton: React.FC = () => (
  <div className="space-y-6 animate-pulse motion-reduce:animate-none p-2 sm:p-4">
    <div className="space-y-3 rounded-lg border border-line-subtle bg-surface p-6">
      <div className="h-4 w-1/4 rounded-md bg-surface-muted"></div>
      <div className="h-8 w-1/2 rounded-md bg-surface-muted"></div>
      <div className="h-3 w-3/4 rounded-md bg-surface-muted"></div>
    </div>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-32 space-y-3 rounded-lg border border-line-subtle bg-surface p-5">
          <div className="h-3 w-1/2 rounded-sm bg-surface-muted"></div>
          <div className="h-7 w-3/4 rounded-sm bg-surface-muted"></div>
          <div className="h-2 w-full rounded-sm bg-surface-muted"></div>
        </div>
      ))}
    </div>
    <div className="flex h-80 items-center justify-center rounded-lg border border-line-subtle bg-surface p-6">
      <div className="flex flex-col items-center gap-2 font-mono text-xs uppercase tracking-wider text-fg-subtle">
        <Icon name="sync" size={28} className="animate-spin motion-reduce:animate-none text-fg-muted" />
        <span>ĐANG TẢI DỮ LIỆU BẢNG ĐIỀU KHIỂN...</span>
      </div>
    </div>
  </div>
);

interface AdminDashboardViewProps {
  products: Product[];
  /** A9-F1: catalog còn đang đọc — chuyển xuống `AdminProductsPanel` để hiện skeleton. */
  productsLoading?: boolean;
  /** A9-F2: đọc catalog lỗi — chuyển xuống để hiện lỗi + "Thử lại" thay vì empty giả. */
  productsError?: boolean;
  /** A9-F2: đọc lại catalog (nút "Thử lại"). */
  loadProducts?: () => Promise<void>;
  orders: Order[];
  /** Đơn đang tải / lỗi tải — chỉ để queue hiện “—” thay vì `0` khi chưa có dữ liệu thật. */
  ordersLoading?: boolean;
  ordersError?: boolean;
  siteContent: SiteContentConfig;
  materials: MaterialProfile[];
  printers: PrinterProfile[];
  accessories: AccessoryItem[];
  pricingConfig: InkiriCostFormulaConfig;
  onUpdateProduct: (product: Product) => void;
  onAddProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onUpdateOrderStatus: (orderId: string, newStageIndex: number, newStatus: Order['status'], progress?: number) => void;
  onUpdateSiteContent: (patch: Partial<SiteContentConfig>) => Promise<{ success: boolean; error?: string }> | void;
  onUpdateMaterials: (materials: MaterialProfile[]) => void;
  onUpdatePrinters: (printers: PrinterProfile[]) => void;
  onUpdateAccessories: (accessories: AccessoryItem[]) => void;
  onUpdatePricingConfig: (config: InkiriCostFormulaConfig) => Promise<{ success: boolean; error?: string }> | void;
  onNavigate: (screen: string, payload?: any) => void;
  onShowToast: (message: string) => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  products,
  productsLoading,
  productsError,
  loadProducts,
  orders,
  ordersLoading,
  ordersError,
  siteContent,
  materials,
  printers,
  accessories,
  pricingConfig,
  onUpdateProduct,
  onAddProduct,
  onDeleteProduct,
  onUpdateOrderStatus,
  onUpdateSiteContent,
  onUpdateMaterials,
  onUpdatePrinters,
  onUpdateAccessories,
  onUpdatePricingConfig,
  onNavigate,
  onShowToast,
}) => {
  const { section: routeSection } = useParams<{ section?: string }>();
  const navigate = useNavigate();

  /**
   * Vai trò admin con (M4-04) — CHỈ mock mode, chỉ UI: đọc/ghi sessionStorage của tab.
   * Live: bỏ qua lựa chọn demo (session cũ có thể còn key) và luôn coi là `full`.
   */
  const mockMode = isMockMarketplace();
  const [demoAdminRole, setDemoAdminRole] = useState<MockAdminRole>(() => readMockAdminRole());
  const adminRole: MockAdminRole = mockMode ? demoAdminRole : 'full';

  // Valid Navigation Sections
  const validSections: AdminNavSection[] = [
    'overview', 'group0-overview',
    'workshops', 'partners', 'machines',
    'designers',
    'users', 'customers',
    'pricing', 'pricing-engine', 'pricing-setup', 'cost-rules', 'materials', 'hardware', 'quote-calc',
    'queue', 'orders', 'inventory',
    'products', 'storefront', 'seo', 'settings', 'audit-log'
  ];

  /**
   * URL là NGUỒN SỰ THẬT DUY NHẤT: `/admin/:section` quyết định mục đang mở, nên deep-link
   * hoạt động và `SideNav` (dựng ở dưới) highlight đúng mục — không còn state chạy song song
   * với URL như bản `AdminSidebar` cũ (state + useEffect sao chép từ route).
   */
  const activeSection: AdminNavSection =
    routeSection && validSections.includes(routeSection as AdminNavSection)
      ? (routeSection as AdminNavSection)
      : 'overview';

  /** `/admin/<rác>` KHÔNG được im lặng mở Tổng quan: chỉ param thiếu/rỗng mới là overview. */
  const unknownSection = Boolean(routeSection?.trim()) && !validSections.includes(routeSection as AdminNavSection);

  /**
   * M4-04: deep-link vào mục ngoài phạm vi vai trò demo ⇒ màn 403 mock (không render panel).
   * Alias URL quy về canonical trước khi kiểm — `queue` thuộc `orders`, `customers` thuộc `users`…
   */
  const canonicalSection = canonicalAdminSection(activeSection);
  const accessDenied = !isMockAdminSectionAllowed(adminRole, canonicalSection);

  const handleSelectSection = (sec: AdminNavSection) => {
    // CTA trong panel (vd. card hàng đợi của Tổng quan) cũng phải tôn trọng vai trò demo.
    if (!isMockAdminSectionAllowed(adminRole, canonicalAdminSection(sec))) {
      onShowToast(
        `Vai trò demo “${MOCK_ADMIN_ROLE_LABELS[adminRole]}” không mở mục này — chỉ mô phỏng quyền, không đổi quyền thật.`,
      );
      return;
    }
    navigate(`/admin/${sec}`);
  };

  /** Đổi vai trò demo: lưu sessionStorage; đang đứng ở mục bị cấm thì về Tổng quan. */
  const handleDemoRoleChange = (value: string) => {
    const next = toMockAdminRole(value);
    setDemoAdminRole(next);
    writeMockAdminRole(next);
    if (!isMockAdminSectionAllowed(next, canonicalSection)) navigate('/admin/overview');
  };

  /**
   * Lọc theo HÀNG ĐỢI VIỆC của dashboard (`?queue=`, RV-04): card "Việc cần xử lý hôm nay"
   * mang theo id hàng đợi nên danh sách mở ra chỉ còn đúng tập đơn vừa đếm. URL là nguồn sự
   * thật: `queue` lạ/thiếu ⇒ không lọc gì; xoá `queue` (nút "Bỏ lọc") ⇒ giữ nguyên route.
   */
  const [searchParams, setSearchParams] = useSearchParams();
  const queueFilter = parseAdminQueueId(searchParams.get('queue'));

  const handleClearQueueFilter = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('queue');
    setSearchParams(next, { replace: true });
  };

  // Shell state (thu gọn sidebar / drawer mobile / tìm nhanh mục điều hướng).
  const [isNavCollapsed, setIsNavCollapsed] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');

  // Counts for Badges
  const activeOrdersCount = orders.filter(o => o.status !== 'completed' && o.status !== 'cancelled').length;
  // Cùng ngưỡng với màn kho (`WarehouseInventoryPanel.MATERIAL_LOW_STOCK_THRESHOLD = 3`) và CHỈ
  // đếm vật liệu ĐÃ KHAI tồn: `?? 10` trước đây là số bịa, còn `5` thì lệch với chính màn kho.
  const lowMaterialsCount = materials.filter(m => typeof m.stockRollsCount === 'number' && m.stockRollsCount <= 3).length;
  // `lowStockThreshold: null` = CHƯA cấu hình ngưỡng ⇒ không kết luận "sắp hết"
  // (JS coi `null` là 0 nên bản cũ chỉ đếm được hàng đã hết sạch).
  const lowAccessoriesCount = accessories.filter(
    a => typeof a.lowStockThreshold === 'number' && a.stockCount <= a.lowStockThreshold
  ).length;
  const totalLowStock = lowMaterialsCount + lowAccessoriesCount;

  /**
   * Breadcrumb + `h1` lấy từ ĐÚNG cấu hình nav (`findAdminNavEntry`) — một nguồn nhãn duy nhất,
   * nên nhóm/tên mục không thể lệch với sidebar. Route alias (`queue`, `workshops`, `customers`,
   * `pricing-*`, `group0-overview`) trả về mục canonical nhưng URL vẫn giữ nguyên (deep-link sống).
   */
  const navEntry = findAdminNavEntry(activeSection) ?? findAdminNavEntry('overview');
  const currentMeta = unknownSection
    ? { group: 'Tổng quan', title: 'Không tìm thấy mục', icon: 'search_off' }
    : accessDenied
      ? { group: 'Quyền truy cập', title: 'Không có quyền xem mục', icon: 'lock' }
      : {
          group: navEntry?.group ?? 'Tổng quan',
          title: navEntry?.item.label ?? 'Tổng quan',
          icon: navEntry?.item.icon ?? 'dashboard',
        };

  /* Điều hướng: MỘT nguồn nhãn duy nhất (`buildAdminNavGroups`) dùng cho cả `SideNav` mới. */
  const counts = {
    activeJobsCount: activeOrdersCount,
    productsCount: products.length,
    materialsCount: materials.length,
    accessoriesCount: accessories.length,
    lowStockCount: totalLowStock,
    // Badge máy in: cùng nguồn `printers` mà các panel admin đang dùng.
    fleetBadge: printers.length > 0 ? `${printers.length}` : null,
  };

  const navQuery = navSearch.trim().toLowerCase();
  const navGroups = buildAdminNavGroups(counts, adminRole);
  const filteredNavGroups = navQuery
    ? navGroups
        .map((group) => ({
          ...group,
          items: group.items.filter(
            (item) =>
              item.label.toLowerCase().includes(navQuery) ||
              item.id.toLowerCase().includes(navQuery) ||
              (group.group || '').toLowerCase().includes(navQuery),
          ),
        }))
        .filter((group) => group.items.length > 0)
    : navGroups;

  const sideNavGroups = filteredNavGroups.map((group) => ({
    id: group.group || 'admin-group',
    label: group.group,
    items: group.items.map((item) => ({
      id: item.id,
      label: item.label,
      icon: <Icon name={item.icon} size={18} />,
      badge: item.badge ?? undefined,
      // Mục "sắp có" (khu Tiền & đối soát) chỉ để trấn chỗ: mờ + không bấm + không tạo route.
      disabled: item.disabled,
    })),
  }));

  // ==========================================================================
  // TAB PANELS — hạ tầng dùng chung `DashboardPanelHost` (keep-alive LRU + boundary mỗi tab).
  // Mỗi `validSections` có đúng một tab; các route alias trỏ về CÙNG panel với prop tương ứng
  // để giữ nguyên hành vi cũ (URL vẫn là nguồn sự thật duy nhất).
  // `keepAlive` mặc định = true: filter/search/form còn nguyên khi đổi mục. Chỉ tắt khi panel
  // trùng id DOM với tab khác hoặc quá nặng (xem comment tại từng tab).
  // ==========================================================================
  const overviewTab = (id: 'overview' | 'group0-overview'): DashboardTab => ({
    id,
    label: id === 'overview' ? 'Tổng quan' : 'Tổng quan (alias)',
    icon: 'dashboard',
    boundaryLabel: 'Bảng điều khiển tổng quan',
    // `/admin/group0-overview` là alias của `/admin/overview`: không mount song song hai bộ
    // biểu đồ giống hệt nhau (tốn RAM, không thêm thông tin).
    keepAlive: id === 'overview',
    element: (
      <Group0OverviewPanel
        orders={orders}
        ordersLoading={ordersLoading}
        ordersError={ordersError}
        products={products}
        printers={printers}
        materials={materials}
        accessories={accessories}
        onNavigateSection={handleSelectSection}
        onNavigateQueue={(queueId: AdminQueueId) => {
          if (!isMockAdminSectionAllowed(adminRole, 'orders')) {
            onShowToast(
              `Vai trò demo “${MOCK_ADMIN_ROLE_LABELS[adminRole]}” không mở được danh sách đơn — chỉ mô phỏng quyền.`,
            );
            return;
          }
          navigate(`/admin/orders?queue=${queueId}`);
        }}
        onNavigateTracking={(order) => onNavigate('tracking', { order })}
      />
    ),
  });

  const workshopsTab = (id: 'workshops' | 'partners' | 'machines'): DashboardTab => ({
    id,
    label: id === 'machines' ? 'Đội máy in' : id === 'partners' ? 'Xưởng in đối tác' : 'Xưởng in',
    icon: id === 'machines' ? 'print' : 'factory',
    boundaryLabel: 'Xưởng in & thiết bị',
    element: (
      <Group1WorkshopsPanel
        printers={printers}
        onUpdatePrinters={onUpdatePrinters}
        onShowToast={onShowToast}
        onNavigateSection={handleSelectSection}
        section={id}
      />
    ),
  });

  const customersTab = (id: 'users' | 'customers'): DashboardTab => ({
    id,
    label: 'Khách hàng',
    icon: 'manage_accounts',
    boundaryLabel: 'Khách hàng & hồ sơ KYC',
    element: (
      <Group3CustomersPanel
        onShowToast={onShowToast}
        onNavigateSection={handleSelectSection}
      />
    ),
  });

  const pricingTab = (id: PricingSection): DashboardTab => ({
    id,
    label:
      id === 'materials'
        ? 'Nhựa & Resin'
        : id === 'hardware'
          ? 'Phụ kiện & nam châm'
          : id === 'quote-calc'
            ? 'Báo giá BOM'
            : 'Cấu hình định giá',
    icon: id === 'materials' ? 'layers' : id === 'hardware' ? 'extension' : id === 'quote-calc' ? 'calculate' : 'tune',
    boundaryLabel: 'Danh mục & định giá',
    // `PricingConfigPanel` render các id DOM cố định (`pricing-panel-accessories`, …) và nhiều
    // form chưa lưu. Giữ 2 alias mounted ⇒ id trùng + 2 bộ form ⇒ buộc unmount khi rời tab.
    keepAlive: false,
    element: (
      <Group4PricingEnginePanel
        initialSubTab={PRICING_INITIAL_SUBTAB[id]}
        materials={materials}
        printers={printers}
        accessories={accessories}
        pricingConfig={pricingConfig}
        onUpdateMaterials={onUpdateMaterials}
        onUpdatePrinters={onUpdatePrinters}
        onUpdateAccessories={onUpdateAccessories}
        onUpdatePricingConfig={onUpdatePricingConfig}
        onShowToast={onShowToast}
      />
    ),
  });

  const productionTab = (id: 'queue' | 'orders'): DashboardTab => ({
    id,
    label: id === 'queue' ? 'Hàng đợi & Kanban' : 'Đơn hàng & điều phối',
    icon: id === 'queue' ? 'precision_manufacturing' : 'receipt_long',
    boundaryLabel: 'Vận hành sản xuất',
    // `Group5ProductionPanel` có id `group5-job-notes` và poll DB. Tắt keep-alive cho CẢ HAI
    // alias: nếu một bên vẫn giữ mounted, mở bên kia sẽ sinh id trùng + 2 vòng fetch song song.
    keepAlive: false,
    element: (
      <Group5ProductionPanel
        section={id}
        queueFilter={queueFilter}
        onClearQueueFilter={handleClearQueueFilter}
        onUpdateOrderStatus={onUpdateOrderStatus}
        onNavigateTracking={(order) => onNavigate('tracking', { order })}
        onShowToast={onShowToast}
        onNavigateSection={handleSelectSection}
      />
    ),
  });

  const tabs: DashboardTab[] = [
    overviewTab('overview'),
    overviewTab('group0-overview'),

    // Xưởng in & thiết bị
    workshopsTab('workshops'),
    workshopsTab('partners'),
    workshopsTab('machines'),

    // Nhà thiết kế & bản quyền
    {
      id: 'designers',
      label: 'Nhà thiết kế',
      icon: 'draw',
      boundaryLabel: 'Nhà thiết kế & bản quyền',
      element: (
        <Group2DesignersPanel
          onShowToast={onShowToast}
          onNavigateSection={handleSelectSection}
        />
      ),
    },

    // Khách hàng & KYC
    customersTab('users'),
    customersTab('customers'),

    // Danh mục & định giá (Inkiri) — mỗi alias giữ `initialSubTab` như logic cũ.
    ...PRICING_SECTIONS.map(pricingTab),

    // Vận hành sản xuất
    productionTab('queue'),
    productionTab('orders'),
    {
      id: 'inventory',
      label: 'Kho vật liệu',
      icon: 'shelves',
      boundaryLabel: 'Kho vật liệu',
      element: (
        <WarehouseInventoryPanel
          materials={materials}
          accessories={accessories}
          onUpdateMaterials={onUpdateMaterials}
          onUpdateAccessories={onUpdateAccessories}
          onShowToast={onShowToast}
        />
      ),
    },

    // STOREFRONT, CONTENT & SYSTEM CMS
    {
      id: 'products',
      label: 'Sản phẩm',
      icon: 'inventory_2',
      boundaryLabel: 'Sản phẩm & danh mục',
      // keep-alive (mặc định): filter danh mục + ô tìm kiếm còn nguyên khi sang mục khác rồi quay lại.
      element: (
        <AdminProductsPanel
          products={products}
          loading={productsLoading}
          error={productsError}
          onRetry={loadProducts}
          onAddProduct={onAddProduct}
          onUpdateProduct={onUpdateProduct}
          onDeleteProduct={onDeleteProduct}
          onShowToast={onShowToast}
        />
      ),
    },
    {
      id: 'storefront',
      label: 'Trang chủ & quảng cáo',
      icon: 'storefront',
      boundaryLabel: 'Cấu hình cửa hàng',
      element: (
        <AdminStorefrontPanel
          siteContent={siteContent}
          onUpdateSiteContent={onUpdateSiteContent}
          onShowToast={onShowToast}
        />
      ),
    },
    {
      id: 'seo',
      label: 'SEO',
      icon: 'travel_explore',
      boundaryLabel: 'Quản trị SEO',
      element: (
        <AdminSeoPanel
          siteContent={siteContent}
          onUpdateSiteContent={onUpdateSiteContent}
          onShowToast={onShowToast}
        />
      ),
    },
    {
      id: 'settings',
      // Nhãn tab lấy từ CÙNG nguồn nav (`findAdminNavEntry`) — không tự đặt lại (M5-01b).
      label: findAdminNavEntry('settings')?.item.label ?? 'Cài đặt hệ thống',
      icon: 'settings',
      boundaryLabel: 'Cài đặt Hệ Thống / Pháp Lý',
      element: <AdminSettingsPanel onShowToast={onShowToast} />,
    },
    {
      id: 'audit-log',
      label: 'Nhật ký thay đổi',
      icon: 'history',
      boundaryLabel: 'Nhật ký thay đổi cấu hình',
      element: <AdminAuditLogPanel />,
    },
  ];

  const panelContent = (
    <>
      {/*
        CC-06 (W5): console admin trước đây KHÔNG có heading cấp 1 nào (mọi panel tự dựng `<h2>`),
        nên cấu trúc heading khác `/designer` + `/lab` (dùng `PageHeader` có `h1`). Thêm MỘT `h1`
        `sr-only` theo đúng section đang mở (URL là nguồn sự thật, `currentMeta` đã bản địa hoá):
        đủ 1 h1/trang cho screen reader, không đổi layout/density/visual của console.
      */}
      <h1 className="sr-only">{currentMeta.title}</h1>
      {unknownSection ? (
        <EmptyState
          size="md"
          bordered
          title={`Không tìm thấy mục “${routeSection}”`}
          description="Đường dẫn này không thuộc mục nào của bảng quản trị. Chọn một mục trong thanh điều hướng hoặc về Tổng quan."
          icon={<Icon name="search_off" size={20} className="text-primary" />}
          action={
            <Button variant="primary" size="sm" onClick={() => navigate('/admin/overview')}>
              Về Tổng quan
            </Button>
          }
        />
      ) : accessDenied ? (
        /* M4-04: màn 403 MOCK — chỉ mô phỏng phân quyền UI, không phải kiểm soát truy cập thật. */
        <EmptyState
          size="md"
          bordered
          title={`Không có quyền xem mục “${navEntry?.item.label ?? activeSection}”`}
          description={`Vai trò admin demo “${MOCK_ADMIN_ROLE_LABELS[adminRole]}” không được mở mục này. Đây là màn 403 mô phỏng: không cấp quyền DB và không đổi tài khoản thật — đổi vai trò demo trong thanh điều hướng để xem mục khác.`}
          icon={<Icon name="lock" size={20} className="text-primary" />}
          action={
            <Button variant="primary" size="sm" onClick={() => navigate('/admin/overview')}>
              Về Tổng quan
            </Button>
          }
        />
      ) : (
        /* Host tự bọc Suspense + PanelErrorBoundary cho TỪNG tab; lỗi 1 panel không trắng console. */
        <DashboardPanelHost
          tabs={tabs}
          activeId={activeSection}
          maxKept={6}
          fallback={<AdminPanelLoadingSkeleton />}
        />
      )}
    </>
  );

  return (
    <AppShell
      collapsed={isNavCollapsed}
      mobileOpen={isMobileNavOpen}
      onMobileOpenChange={setIsMobileNavOpen}
      navLabel="Điều hướng quản trị"
      sidebar={
        <div className="flex h-full min-h-0 flex-col bg-canvas">
          {/* Tìm nhanh mục điều hướng — giữ nguyên tính năng của AdminSidebar cũ. */}
          <div className="shrink-0 border-b border-line px-2 py-2">
            <Field
              label="Tìm mục điều hướng"
              hideLabel
            >
              {(control) => (
                <Input
                  {...control}
                  type="search"
                  size="sm"
                  // CC-11: ô tìm kiếm dùng search pill (`rounded-full`, §3.3) như search storefront,
                  // không còn 12px vuông như input thường. Chỉ search, không đổi control khác.
                  className="rounded-full"
                  value={navSearch}
                  onChange={(e) => setNavSearch(e.target.value)}
                  placeholder="Tìm mục (kho, máy in, giá…)"
                />
              )}
            </Field>
            {navQuery && filteredNavGroups.length === 0 ? (
              <p className="px-1 pt-2 text-xs text-fg-muted">
                Không có mục nào khớp từ khoá.
              </p>
            ) : null}
          </div>

          {/* M4-04: đổi vai trò admin con (chỉ mock mode). Nhãn Field có sẵn cho screen reader;
              caption nêu rõ đây là mô phỏng để không ai tưởng là phân quyền thật. */}
          {mockMode ? (
            <div className="shrink-0 border-b border-line px-2 py-2">
              <Field label="Vai trò admin (demo)" hideLabel optionalLabel={null}>
                {(control) => (
                  <Select
                    {...control}
                    size="sm"
                    value={adminRole}
                    onChange={(e) => handleDemoRoleChange(e.target.value)}
                    options={MOCK_ADMIN_ROLES.map((role) => ({
                      value: role,
                      label: `DEMO · ${MOCK_ADMIN_ROLE_LABELS[role]}`,
                    }))}
                  />
                )}
              </Field>
              {isNavCollapsed ? null : (
                <p className="px-1 pt-1.5 text-xs text-fg-muted">
                  {MOCK_ADMIN_ROLE_DESCRIPTIONS[adminRole]} Chỉ mô phỏng UI, không cấp quyền DB.
                </p>
              )}
            </div>
          ) : null}

          <SideNav
            variant="pill"
            className="min-h-0 flex-1"
            label="Điều hướng quản trị"
            collapsed={isNavCollapsed}
            onCollapsedChange={setIsNavCollapsed}
            activeId={canonicalAdminSection(activeSection)}
            onSelect={(id) => handleSelectSection(id as AdminNavSection)}
            footer={
              <span className="block truncate px-1 text-center text-xs text-fg-muted">
                Bảng quản trị Laytr1x
              </span>
            }
            groups={sideNavGroups}
          />
        </div>
      }
      topbar={({ openNav }) => (
        <Topbar
          leading={
            <Button
              iconOnly
              variant="ghost"
              size="sm"
              aria-label="Mở điều hướng"
              aria-expanded={isMobileNavOpen}
              onClick={openNav}
              className="lg:hidden"
            >
              <Icon name="menu" size={16} />
            </Button>
          }
          brand={
            <span className="flex min-w-0 items-center gap-2">
              {/* CC-08: brand mark console = coral như mọi shell (`bg-brand text-fg`, D3), không
                  phải ô đen `bg-primary`; console giữ `shadow-e0` (không dùng `shadow-soft`). */}
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand text-fg shadow-e0">
                <Icon name="deployed_code" size={16} />
              </span>
              <span className="hidden min-w-0 flex-col leading-tight sm:flex">
                <span className="truncate text-sm font-semibold tracking-tight text-fg">Laytr1x</span>
                <span className="truncate text-xs text-fg-subtle">
                  Hệ điều hành xưởng in
                </span>
              </span>
            </span>
          }
          breadcrumb={
            /* Mobile: chỉ tên mục hiện tại (tránh "Laytr1x / Tổng …" bị cắt).
               Từ sm: breadcrumb đầy đủ nhóm + mục. */
            <span className="min-w-0 truncate text-xs text-fg-subtle">
              <span className="hidden lg:inline">
                Laytr1x / {currentMeta.group} /{' '}
              </span>
              <span className="font-medium text-fg">{currentMeta.title}</span>
            </span>
          }
          actions={
            <>
              {activeSection !== 'quote-calc' && isMockAdminSectionAllowed(adminRole, 'quote-calc') ? (
                <span className="hidden sm:inline-flex">
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<Icon name="request_quote" size={16} />}
                    onClick={() => handleSelectSection('quote-calc')}
                  >
                    Báo giá BOM
                  </Button>
                </span>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                aria-label="Về cửa hàng"
                leadingIcon={<Icon name="storefront" size={16} />}
                onClick={() => onNavigate('home')}
              >
                <span className="hidden lg:inline">Về cửa hàng</span>
              </Button>
            </>
          }
          avatar={
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-fg"
            >
              QT
            </span>
          }
        />
      )}
    >
      {panelContent}
    </AppShell>
  );
};

export default AdminDashboardView;
