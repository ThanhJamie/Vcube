import React, { useState, useEffect } from 'react';
import { Navigate, useParams, useNavigate, useSearchParams } from 'react-router-dom';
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
  buildAdminNavItems,
  findAdminNavEntry,
  legacyAdminTarget,
} from '../components/admin/AdminSidebar';
import { AdminSubTabs } from '../components/admin/AdminSubTabs';
import { AppShell, Button, EmptyState, Icon, SideNav, Topbar } from '@frontend/ui';
import { DashboardPanelHost, type DashboardTab } from '../components/dashboard/DashboardTabs';
import { parseAdminQueueId, type AdminQueueId } from '@frontend/lib/adminQueues';
import { isMockMarketplace } from '@backend/marketplace/mode';

// ==============================================================================
// LAZY-LOADED ADMIN PANELS FOR OPTIMAL CODE SPLITTING & FAST INITIAL LOAD
// ==============================================================================
const Group0OverviewPanel = React.lazy(() => import('../components/admin/groups/Group0OverviewPanel'));
const Group1WorkshopsPanel = React.lazy(() => import('../components/admin/groups/Group1WorkshopsPanel'));
const Group2DesignersPanel = React.lazy(() => import('../components/admin/groups/Group2DesignersPanel'));
const Group3CustomersPanel = React.lazy(() => import('../components/admin/groups/Group3CustomersPanel'));
const PricingConfigPanel = React.lazy(() =>
  import('../components/admin/PricingConfigPanel').then((m) => ({ default: m.PricingConfigPanel }))
);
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
// Nhật ký thay đổi cấu hình (`setting_audit`) — chỉ admin đọc được (RLS).
const AdminAuditLogPanel = React.lazy(() =>
  import('../components/admin/AdminAuditLogPanel').then((m) => ({ default: m.AdminAuditLogPanel }))
);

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
   * Trang quản trị chỉ làm việc với dữ liệu thật. Ở chế độ demo, không mở panel nào để
   * một thao tác "thử" không thể ghi vào DB thật.
   */
  const mockMode = isMockMarketplace();

  /**
   * URL là NGUỒN SỰ THẬT DUY NHẤT: `/admin/:section` quyết định mục đang mở, nên deep-link
   * hoạt động và `SideNav` highlight đúng mục.
   */
  const validSections: AdminNavSection[] = [
    'overview', 'orders', 'products', 'partners', 'users', 'pricing', 'settings',
  ];
  const isValidSection = validSections.includes(routeSection as AdminNavSection);
  const activeSection: AdminNavSection = isValidSection ? (routeSection as AdminNavSection) : 'overview';

  const handleSelectSection = (sec: AdminNavSection) => navigate(`/admin/${sec}`);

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

  // Shell state (thu gọn sidebar / drawer mobile).
  const [isNavCollapsed, setIsNavCollapsed] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  const legacyTarget = routeSection ? legacyAdminTarget(routeSection, searchParams) : null;
  /** `/admin/<rác>` KHÔNG được im lặng mở Tổng quan: chỉ param thiếu/rỗng mới là overview. */
  const unknownSection = Boolean(routeSection?.trim()) && !isValidSection;

  const activeOrdersCount = orders.filter(o => o.status !== 'completed' && o.status !== 'cancelled').length;
  const navEntry = findAdminNavEntry(activeSection);
  const currentTitle = unknownSection ? 'Không tìm thấy mục' : navEntry.label;

  const sideNavGroups = [
    {
      id: 'admin',
      items: buildAdminNavItems({
        activeJobsCount: activeOrdersCount,
        productsCount: products.length,
      }).map((item) => ({
        id: item.id,
        label: item.label,
        icon: <Icon name={item.icon} size={18} />,
        badge: item.badge ?? undefined,
      })),
    },
  ];

  // Tab `?tab=` của mục Giá mở đúng phần tương ứng trong `PricingConfigPanel`.
  const tabParam = searchParams.get('tab');
  const pricingSubTab =
    tabParam === 'materials' || tabParam === 'printers' || tabParam === 'accessories' ? tabParam : 'formula';

  // TAB PANELS — `DashboardPanelHost` (keep-alive + boundary mỗi tab), một tab cho mỗi mục menu.
  const tabs: DashboardTab[] = [
    {
      id: 'overview',
      label: 'Việc cần làm',
      element: (
        <Group0OverviewPanel
          orders={orders}
          products={products}
          productsLoading={productsLoading}
          productsError={productsError}
          ordersLoading={ordersLoading}
          ordersError={ordersError}
          onNavigateSection={(path) => navigate(`/admin/${path}`)}
          onNavigateQueue={(queueId: AdminQueueId) => navigate(`/admin/orders?queue=${queueId}`)}
        />
      ),
    },
    {
      id: 'orders',
      label: 'Đơn hàng',
      boundaryLabel: 'Vận hành sản xuất',
      // Không keep-alive: mở lại mục là đọc lại đơn mới nhất.
      keepAlive: false,
      element: (
        <Group5ProductionPanel
          queueFilter={queueFilter}
          onClearQueueFilter={handleClearQueueFilter}
          onUpdateOrderStatus={onUpdateOrderStatus}
          onNavigateTracking={(order) => onNavigate('tracking', { order })}
          onShowToast={onShowToast}
          onNavigateSection={handleSelectSection}
        />
      ),
    },
    {
      id: 'products',
      label: 'Sản phẩm',
      boundaryLabel: 'Sản phẩm & danh mục',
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
      id: 'partners',
      label: 'Đối tác',
      element: (
        <AdminSubTabs
          active={activeSection === 'partners'}
          ariaLabel="Loại đối tác"
          tabs={[
            { id: 'workshops', label: 'Xưởng in', element: <Group1WorkshopsPanel onShowToast={onShowToast} /> },
            { id: 'designers', label: 'Nhà thiết kế', element: <Group2DesignersPanel onShowToast={onShowToast} /> },
          ]}
        />
      ),
    },
    {
      id: 'users',
      label: 'Người dùng',
      boundaryLabel: 'Người dùng & hồ sơ KYC',
      element: <Group3CustomersPanel onShowToast={onShowToast} />,
    },
    {
      id: 'pricing',
      label: 'Giá',
      boundaryLabel: 'Danh mục & định giá',
      element: (
        <PricingConfigPanel
          initialSubTab={pricingSubTab}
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
    },
    {
      id: 'settings',
      label: 'Cài đặt',
      element: (
        <AdminSubTabs
          active={activeSection === 'settings'}
          ariaLabel="Nhóm cài đặt"
          tabs={[
            {
              id: 'system',
              label: 'Hệ thống',
              boundaryLabel: 'Cài đặt Hệ Thống / Pháp Lý',
              element: <AdminSettingsPanel onShowToast={onShowToast} />,
            },
            {
              id: 'storefront',
              label: 'Trang chủ',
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
              element: (
                <AdminSeoPanel
                  siteContent={siteContent}
                  onUpdateSiteContent={onUpdateSiteContent}
                  onShowToast={onShowToast}
                />
              ),
            },
            { id: 'audit-log', label: 'Nhật ký', element: <AdminAuditLogPanel /> },
          ]}
        />
      ),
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
      <h1 className="sr-only">{currentTitle}</h1>
      {legacyTarget ? (
        <Navigate to={legacyTarget} replace />
      ) : mockMode ? (
        <EmptyState
          size="md"
          bordered
          title="Trang quản trị không chạy ở chế độ demo"
          description="Đặt VITE_MOCK_MARKETPLACE=false để quản trị dữ liệu thật."
          icon={<Icon name="lock" size={20} className="text-primary" />}
        />
      ) : unknownSection ? (
        <EmptyState
          size="md"
          bordered
          title={`Không tìm thấy mục “${routeSection}”`}
          description="Đường dẫn này không thuộc mục nào của bảng quản trị. Chọn một mục trong thanh điều hướng hoặc về Việc cần làm."
          icon={<Icon name="search_off" size={20} className="text-primary" />}
          action={
            <Button variant="primary" size="sm" onClick={() => navigate('/admin/overview')}>
              Về Việc cần làm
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
          <SideNav
            variant="pill"
            className="min-h-0 flex-1"
            label="Điều hướng quản trị"
            collapsed={isNavCollapsed}
            onCollapsedChange={setIsNavCollapsed}
            activeId={activeSection}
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
                Laytr1x /{' '}
              </span>
              <span className="font-medium text-fg">{currentTitle}</span>
            </span>
          }
          actions={
            <>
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
