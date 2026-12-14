import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Product, MaterialProfile, InkiriCostFormulaConfig } from '@/types';
import type { MarketplaceMockState } from '@/types/marketplaceMock';
import { useAuth } from '../context/AuthContext';
import { Button, Icon, PageHeader } from '@frontend/ui';
import { DashboardPanelHost, DashboardTabNav } from '../components/dashboard/DashboardTabs';
import type { DashboardTab } from '../components/dashboard/DashboardTabs';
import { DesignerOverviewTab } from '../components/designer/DesignerOverviewTab';
import { DesignerModelsManagerTab } from '../components/designer/DesignerModelsManagerTab';
import { DesignerUploadWizardTab } from '../components/designer/DesignerUploadWizardTab';
import { DesignerPayoutsTab } from '../components/designer/DesignerPayoutsTab';
import { DesignerRequestsTab } from '../components/designer/DesignerRequestsTab';
import { isMockMarketplace } from '@backend/marketplace/mode';
import { actorForRole } from '@backend/marketplace/mock/fixtures';
import {
  createProduct,
  deleteProduct,
  listOwnProducts,
  publishProduct,
  updateProduct,
} from '@backend/marketplace/mock/designer';
import { loadMockState, saveMockState, type MockStorage } from '@backend/marketplace/mock/store';

/** sessionStorage của tab hiện tại; `null` khi test/SSR hoặc trình duyệt chặn storage. */
function mockTabStorage(): MockStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

type DesignerTabId = 'overview' | 'models' | 'wizard' | 'payouts' | 'requests';
const DESIGNER_TAB_IDS: DesignerTabId[] = ['overview', 'models', 'wizard', 'payouts', 'requests'];

/** Nhãn segmented control §3.6 — chỉ là trình bày, `setActiveTab` vẫn điều hướng `/designer/<id>`. */
const DESIGNER_TAB_LABELS: Record<DesignerTabId, string> = {
  overview: 'Tổng quan',
  models: 'Ấn phẩm',
  wizard: 'Đăng tải',
  payouts: 'Quyết toán',
  requests: 'Yêu cầu CAD',
};

interface DesignerDashboardViewProps {
  products: Product[];
  onAddNewProduct: (product: Product) => void | Promise<void>;
  onUpdateProduct?: (product: Product) => void;
  onDeleteProduct?: (productId: string) => void;
  materials?: MaterialProfile[];
  pricingConfig?: InkiriCostFormulaConfig;
  onNavigate: (screen: string, payload?: any) => void;
  onShowToast: (message: string) => void;
}

export const DesignerDashboardView: React.FC<DesignerDashboardViewProps> = ({
  products,
  onAddNewProduct,
  onUpdateProduct,
  onDeleteProduct,
  onNavigate,
  onShowToast,
}) => {
  const { user, profile } = useAuth();

  /**
   * Mock marketplace (M2-01): designer demo là actor `demo-designer-a`. Danh sách ấn phẩm
   * đọc/ghi THẲNG mock store trong sessionStorage — không chạm `dbService`/Supabase/Storage.
   * Live mode (`VITE_MOCK_MARKETPLACE=false`) giữ nguyên props/handler cũ.
   */
  const mockMode = isMockMarketplace();
  const mockDesigner = mockMode ? actorForRole('designer') : null;
  const mockDesignerId = mockDesigner?.id;
  const [mockProducts, setMockProducts] = useState<Product[]>([]);

  const currentDesignerName = mockDesigner?.displayName || profile?.displayName || user?.email || '—';
  const currentDesignerId = mockDesignerId ?? user?.id;

  useEffect(() => {
    if (!mockDesignerId) return;
    setMockProducts(listOwnProducts(loadMockState(mockTabStorage()), mockDesignerId));
  }, [mockDesignerId]);

  /** Áp một reducer thuần của `mock/designer` rồi ghi sessionStorage + cập nhật UI. */
  const applyMockMutation = useCallback(
    (
      mutate: (state: MarketplaceMockState) => {
        state: MarketplaceMockState;
        value: Product;
      }
    ): Product => {
      if (!mockDesignerId) throw new Error('Chưa xác định được tác giả demo.');
      const result = mutate(loadMockState(mockTabStorage()));
      saveMockState(result.state, mockTabStorage());
      // shortcut: MarketplacePort M0 chưa có mutation cho designer nên UI ghi thẳng sessionStorage;
      // cache state trong `marketplace/index.ts` có thể cũ tới khi F5 — nâng cấp khi port mở publish/update.
      setMockProducts(listOwnProducts(result.state, mockDesignerId));
      return result.value;
    },
    [mockDesignerId]
  );

  const handleAddNewProductForDesigner = useCallback(
    async (product: Product) => {
      if (!mockMode) {
        await onAddNewProduct(product);
        return;
      }
      if (!mockDesignerId) throw new Error('Chưa xác định được tác giả demo.');
      applyMockMutation((state) =>
        createProduct(state, mockDesignerId, {
          name: product.name,
          category: product.category,
          description: product.description,
          pricePhysical: product.pricePhysical,
          priceDigital: product.priceDigital,
          licenseType: product.licenseType,
          tags: product.tags,
          cadFormat: product.cadFormat,
          fileSizeBytes: product.fileSizeBytes,
          sku: product.sku,
        })
      );
    },
    [mockMode, mockDesignerId, onAddNewProduct, applyMockMutation]
  );

  const handleUpdateProductForDesigner = useCallback(
    (product: Product) => {
      if (!mockMode) {
        onUpdateProduct?.(product);
        return;
      }
      if (!mockDesignerId) {
        onShowToast('Chưa xác định được tác giả demo — không cập nhật được.');
        return;
      }
      try {
        applyMockMutation((state) =>
          updateProduct(state, product.id, mockDesignerId, {
            name: product.name,
            description: product.description,
            category: product.category,
            sku: product.sku,
            pricePhysical: product.pricePhysical,
            priceDigital: product.priceDigital,
            tags: product.tags,
            licenseType: product.licenseType,
            images: product.images,
            thumbnailUrl: product.thumbnailUrl,
            status: product.status,
          })
        );
        onShowToast('DEMO — đã cập nhật ấn phẩm trong mock store.');
      } catch (err) {
        onShowToast(err instanceof Error ? err.message : 'Không cập nhật được ấn phẩm demo.');
      }
    },
    [mockMode, mockDesignerId, onUpdateProduct, onShowToast, applyMockMutation]
  );

  const handleDeleteProductForDesigner = useCallback(
    (productId: string) => {
      if (!mockMode) {
        void Promise.resolve(onDeleteProduct?.(productId)).catch(() => {}); // hook đã báo lỗi
        return;
      }
      if (!mockDesignerId) {
        onShowToast('Chưa xác định được tác giả demo — không xoá được.');
        return;
      }
      try {
        applyMockMutation((state) => deleteProduct(state, productId, mockDesignerId));
        onShowToast('DEMO — đã xoá ấn phẩm khỏi mock store.');
      } catch (err) {
        onShowToast(err instanceof Error ? err.message : 'Không xoá được ấn phẩm demo.');
      }
    },
    [mockMode, mockDesignerId, onDeleteProduct, onShowToast, applyMockMutation]
  );

  const handlePublishProductForDesigner = useCallback(
    (product: Product) => {
      if (!mockDesignerId) {
        onShowToast('Chưa xác định được tác giả demo — không đăng bán được.');
        return;
      }
      try {
        applyMockMutation((state) => publishProduct(state, product.id, mockDesignerId));
        onShowToast(`DEMO — đã đăng bán "${product.name}" trong mock store.`);
      } catch (err) {
        onShowToast(err instanceof Error ? err.message : 'Không đăng bán được ấn phẩm demo.');
      }
    },
    [mockDesignerId, onShowToast, applyMockMutation]
  );

  const displayedProducts = mockMode ? mockProducts : products;

  const { tab: tabParam } = useParams<{ tab?: string }>();
  const navigate = useNavigate();
  const activeTab: DesignerTabId = DESIGNER_TAB_IDS.includes(tabParam as DesignerTabId)
    ? (tabParam as DesignerTabId)
    : 'overview';

  const [selectedReqId, setSelectedReqId] = useState<string | undefined>(undefined);

  const setActiveTab = useCallback(
    (next: DesignerTabId) => {
      navigate(`/designer/${next}`);
    },
    [navigate]
  );

  /**
   * Nội dung từng tab — giữ nguyên props của 5 panel cũ.
   * `keepAlive` mặc định true: đổi tab KHÔNG unmount panel ⇒ giữ bản nháp wizard,
   * filter danh sách và dữ liệu đã tải (không fetch lại).
   */
  const tabContent: Record<DesignerTabId, Pick<DashboardTab, 'element' | 'boundaryLabel'>> = {
    overview: {
      boundaryLabel: 'Tổng quan nhà thiết kế',
      element: (
        <DesignerOverviewTab
          products={displayedProducts}
          currentDesignerId={currentDesignerId}
          onNavigate={onNavigate}
          onTabChange={setActiveTab}
          onSelectRequest={(reqId) => setSelectedReqId(reqId)}
        />
      ),
    },
    models: {
      boundaryLabel: 'Quản lý ấn phẩm',
      element: (
        <DesignerModelsManagerTab
          products={displayedProducts}
          currentDesignerName={currentDesignerName}
          currentDesignerId={currentDesignerId}
          mockMode={mockMode}
          onUpdateProduct={handleUpdateProductForDesigner}
          onDeleteProduct={handleDeleteProductForDesigner}
          onPublishProduct={mockMode ? handlePublishProductForDesigner : undefined}
          onShowToast={onShowToast}
          onNavigateToUpload={() => setActiveTab('wizard')}
        />
      ),
    },
    wizard: {
      boundaryLabel: 'Đăng tải ấn phẩm',
      element: (
        <DesignerUploadWizardTab
          // OPS-19: wrapper trả promise — chỉ chuyển sang tab Ấn phẩm khi DB đã ghi xong.
          // `handleAddNewProduct` rollback + throw khi insert lỗi ⇒ wizard bắt lỗi, giữ tab,
          // không báo thành công giả. Mock mode chỉ ghi metadata vào mock store.
          onAddNewProduct={async (prod) => {
            await handleAddNewProductForDesigner(prod);
            setActiveTab('models');
          }}
          onShowToast={onShowToast}
          currentDesignerName={currentDesignerName}
          designerAvatar={profile?.avatarUrl}
          mockMode={mockMode}
          onCancel={() => setActiveTab('models')}
        />
      ),
    },
    payouts: {
      boundaryLabel: 'Quyết toán bản quyền',
      element: (
        <DesignerPayoutsTab currentDesignerName={currentDesignerName} onShowToast={onShowToast} />
      ),
    },
    requests: {
      boundaryLabel: 'Yêu cầu thiết kế',
      element: (
        <DesignerRequestsTab
          currentDesignerName={currentDesignerName}
          currentDesignerId={currentDesignerId}
          onShowToast={onShowToast}
          selectedRequestId={selectedReqId}
        />
      ),
    },
  };

  // Thứ tự tab lấy từ DESIGNER_TAB_IDS để không lệch với nav cũ.
  const tabs: DashboardTab[] = DESIGNER_TAB_IDS.map((tabId) => ({
    id: tabId,
    label: DESIGNER_TAB_LABELS[tabId],
    keepAlive: true,
    ...tabContent[tabId],
  }));

  return (
    <div className="flex w-full flex-col gap-section font-sans text-fg">
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span>Quản Lý Ấn Phẩm &amp; Giá In 3D</span>
          </span>
        }
        description="Ấn phẩm số, giá bán và quyết toán bản quyền của tác giả."
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Icon name="storefront" size={16} />}
              onClick={() => onNavigate('explore')}
            >
              Xem danh mục Laytr1x
            </Button>
            <Button
              variant="primary"
              size="sm"
              leadingIcon={<Icon name="upload_file" size={16} />}
              onClick={() => setActiveTab('wizard')}
            >
              Đăng Tải Ấn Phẩm Mới
            </Button>
          </>
        }
      />

      <div className="flex w-full flex-col gap-block">
        <DashboardTabNav
          tabs={tabs}
          activeId={activeTab}
          onSelect={(id) => setActiveTab(id as DesignerTabId)}
          ariaLabel="Mục trong bảng điều khiển nhà thiết kế"
        />
        <DashboardPanelHost tabs={tabs} activeId={activeTab} maxKept={5} />
      </div>
    </div>
  );
};

export default DesignerDashboardView;
