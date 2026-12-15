import { useSearchParams } from 'react-router-dom';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Product } from '@/types';
import { CATEGORIES } from '@/data/mockData';
import { Button, ConfirmDialog, DataTable, EmptyState, Field, Icon, Input, Modal, Select } from '@frontend/ui';
import type { DataTableColumn } from '@frontend/ui';
import { buildAdminProductColumns } from './adminProductColumns';
import { AdminProductEditorForm } from './AdminProductEditorForm';
import {
  EMPTY_NEW_PRODUCT_FORM,
  buildNewProduct,
  normalizeImageUrls,
  normalizeSpecs,
  type EditableProduct,
  type ProductFormValues,
} from './adminProductFormModel';
import { isUnderReviewStatus, normalizeProductStatus } from '@frontend/lib/productStatus';
import {
  digitalChannelRequiresAsset,
  formatPublishIssues,
  validateProductForPublish,
} from '@frontend/lib/productPublish';
import { reportError } from '@frontend/lib/reportError';
import { countDigitalAssets } from '../../../backend/supabase/digitalAssets';
import { listReviewsForAdmin, setReviewStatus } from '../../../backend/supabase/reviewsAdmin';
import type { AdminReviewRow } from '@/types/adminReviews';
import { AdminReviewsPanel } from './AdminReviewsPanel';
import { DashboardTabNav } from '../dashboard/DashboardTabs';

interface AdminProductsPanelProps {
  products: Product[];
  /** A9-F1: catalog còn đang đọc ⇒ skeleton, KHÔNG được hiện empty state. */
  loading?: boolean;
  /** A9-F2: đọc catalog lỗi ⇒ `role="alert"` + nút thử lại, KHÔNG hiện empty state. */
  error?: boolean | string;
  /** A9-F2: đọc lại catalog (`useCatalogData.loadProducts`). */
  onRetry?: () => void;
  /** Có thể trả Promise: panel chỉ báo thành công SAU khi handler commit (mock/DB). */
  onAddProduct: (product: Product) => void | Promise<void>;
  onUpdateProduct: (product: Product) => void | Promise<void>;
  onDeleteProduct: (productId: string) => void | Promise<void>;
  onShowToast: (message: string) => void;
}

/**
 * `/admin/products` — danh sách + modal tạo/sửa sản phẩm.
 *
 * PO A-4: form tạo/sửa đã tách sang `AdminProductEditorForm.tsx` (panel từ 797 → dưới trần
 * 800 dòng của `scripts/check-max-lines.mjs`); model dựng dữ liệu thuần nằm ở
 * `adminProductFormModel.ts`. Panel chỉ còn filter, bảng và handler validate/lưu.
 *
 * Luật trung thực dữ liệu: không seed giá/thông số/ảnh/mô tả mẫu; trường bắt buộc bỏ trống
 * ⇒ CHẶN lưu kèm tên trường. Publish guard (`validateProductForPublish`) chỉ chặn khi lần
 * lưu này BIẾN sản phẩm thành published (P1-1).
 *
 * A-3: thêm cổng `digital_assets` — sản phẩm có `priceDigital > 0` chỉ được publish khi DB đã
 * có ≥1 tệp thật (`countDigitalAssets`); 0 tệp ⇒ chặn publish, cho lưu nháp. Sản phẩm chỉ bán
 * bản in không bị ảnh hưởng.
 *
 * A-9 (F1/F2): panel nhận `loading` / `error` / `onRetry` từ `useCatalogData`; đang đọc ⇒
 * skeleton (không "Không tìm thấy sản phẩm nào phù hợp" giả), lỗi ⇒ `role="alert"` + "Thử lại"
 * (không empty). Empty chỉ hiện khi catalog đã tải xong và thật sự 0 hàng.
 */
export const AdminProductsPanel: React.FC<AdminProductsPanelProps> = ({
  products,
  loading = false,
  error,
  onRetry,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onShowToast,
}) => {

  const [section, setSection] = useState<'products' | 'reviews'>('products');
  const [viewParam, setViewParam] = useSearchParams();
  // `?view=` chỉ để mở thẳng tab từ thẻ Tổng quan: dùng một lần rồi xoá khỏi URL để không kéo tab về lại.
  useEffect(() => {
    if (viewParam.get('view') !== 'reviews') return;
    setSection('reviews');
    const next = new URLSearchParams(viewParam);
    next.delete('view');
    setViewParam(next, { replace: true });
  }, [viewParam, setViewParam]);
  const [statusTab, setStatusTab] = useState<'all' | 'pending'>('all');

  // Đánh giá của khách: đọc một lần khi mở mục, duyệt xong cập nhật tại chỗ.
  const [reviews, setReviews] = useState<AdminReviewRow[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const loadReviews = useCallback(async () => {
    setReviewsLoading(true);
    setReviewsError(null);
    try {
      setReviews(await listReviewsForAdmin());
    } catch (err) {
      setReviewsError(err instanceof Error ? err.message : 'lỗi không xác định');
    } finally {
      setReviewsLoading(false);
    }
  }, []);
  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);
  const pendingReviewCount = reviews.filter((r) => r.status === 'pending').length;

  const handleModerateReview = async (review: AdminReviewRow, status: 'published' | 'hidden') => {
    const res = await setReviewStatus(review.id, status);
    if (!res.success) {
      onShowToast(`Không cập nhật được đánh giá: ${res.error ?? 'lỗi không xác định'}`);
      return;
    }
    setReviews((prev) => prev.map((r) => (r.id === review.id ? { ...r, status } : r)));
    onShowToast(status === 'published' ? 'Đánh giá đã hiện trên trang sản phẩm.' : 'Đã ẩn đánh giá.');
  };

  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [editingProduct, setEditingProduct] = useState<EditableProduct | null>(null);
  /**
   * P1-1: trạng thái LÚC MỞ modal — quyết định lần lưu này có phải TRANSITION sang published
   * hay chỉ sửa hàng đã published (legacy thiếu license/ảnh vẫn lưu được).
   */
  const [editingOriginalStatus, setEditingOriginalStatus] = useState<string | null>(null);
  /** Đóng modal sửa + quên trạng thái gốc (P1-1) — một chỗ duy nhất. */
  const closeEditModal = () => {
    setEditingProduct(null);
    setEditingOriginalStatus(null);
  };
  const [isNewProductModalOpen, setIsNewProductModalOpen] = useState(false);
  /** Q2 (data-honesty): tính năng là dữ liệu THẬT do admin nhập (mỗi dòng một tính năng). */
  const [newProductFeaturesText, setNewProductFeaturesText] = useState('');

  // P4/Q2 (data-honesty): KHÔNG seed sẵn giá, thông số, vật liệu, màu, thẻ, tác giả, ảnh.
  const [newProductForm, setNewProductForm] = useState<ProductFormValues>({
    ...EMPTY_NEW_PRODUCT_FORM,
  });

  /**
   * A-3 — cổng kênh TỆP SỐ: `priceDigital > 0` chỉ được ĐĂNG BÁN khi sản phẩm có ≥1 tệp THẬT
   * trong `digital_assets`. Trả
   * `false` = ĐÃ CHẶN (kèm toast nêu lý do); admin vẫn lưu được bằng cách chuyển trạng thái
   * sang nháp hoặc bỏ Giá Tệp STL. Sản phẩm CHỈ bán bản in đi qua cổng này mà không đếm gì.
   *
   * `knownAssetCount` dùng cho sản phẩm TẠO MỚI: id được sinh ngay trong handler (`prod-…`) và
   * hàng `products` CHƯA được ghi, nên `digital_assets` không thể đã có tệp cho id đó (luồng
   * FL-2a chỉ tạo hồ sơ tệp SAU khi sản phẩm tồn tại) ⇒ truyền `0` thay vì hỏi DB. Không phải
   * "đoán": đó là hệ quả của việc dữ liệu chưa được ghi.
   */
  const ensureDigitalChannelReady = async (
    product: Pick<Product, 'id' | 'priceDigital'>,
    knownAssetCount?: number,
  ): Promise<boolean> => {
    if (!digitalChannelRequiresAsset(product)) return true;

    let assetCount = knownAssetCount;
    if (assetCount === undefined) {
      try {
        assetCount = await countDigitalAssets(product.id);
      } catch (err) {
        // Fail-closed nhưng KHÔNG báo sai "chưa có tệp": đây là "không kiểm được".
        reportError('AdminProductsPanel.digitalAssets', err);
        onShowToast('Không kiểm tra được tệp số trong digital_assets — chưa mở kênh bán tệp.');
        return false;
      }
    }

    if (assetCount > 0) return true;
    onShowToast(
      'Chưa có tệp số trong digital_assets — không mở kênh bán tệp. Chuyển trạng thái sang nháp hoặc bỏ Giá Tệp STL rồi lưu.'
    );
    return false;
  };

  /** Lưu qua bảng danh sách (select trạng thái) — vẫn phải qua cổng kênh tệp số (A-3). */
  const handleUpdateProductChecked = async (product: Product) => {
    if (normalizeProductStatus(product.status) === 'published') {
      if (!(await ensureDigitalChannelReady(product))) return;
    }
    try {
      await onUpdateProduct(product);
    } catch {
      /* ignore: handler đã rollback + toast; panel không báo thành công */
    }
  };

  const handleSaveNewProduct = async (e: React.FormEvent) => {
    e.preventDefault();

    // (data-honesty §3) KHÔNG đoán hộ. Trường bắt buộc mà bỏ trống ⇒ CHẶN lưu và nói rõ
    // tên trường, thay vì âm thầm ghi một giá / nội dung bịa vào bảng `products`.
    const name = newProductForm.name?.trim() || '';
    if (!name) {
      onShowToast('Vui lòng nhập tên sản phẩm');
      return;
    }

    const imageUrl = newProductForm.images?.[0]?.trim() || '';
    if (!imageUrl) {
      onShowToast(
        'Vui lòng nhập URL ảnh sản phẩm — hệ thống không tự chèn ảnh mẫu'
      );
      return;
    }

    const pricePhysical = newProductForm.pricePhysical;
    if (pricePhysical === undefined || !Number.isFinite(pricePhysical)) {
      onShowToast('Vui lòng nhập Giá Bản In (VNĐ)');
      return;
    }
    if (pricePhysical < 0) {
      onShowToast('Giá Bản In không được là số âm');
      return;
    }

    const priceDigital = newProductForm.priceDigital;
    if (priceDigital === undefined || !Number.isFinite(priceDigital)) {
      onShowToast('Vui lòng nhập Giá Tệp STL (VNĐ)');
      return;
    }
    if (priceDigital < 0) {
      onShowToast('Giá Tệp STL không được là số âm');
      return;
    }

    const created = buildNewProduct(
      { ...newProductForm, pricePhysical, priceDigital },
      newProductFeaturesText,
      `prod-${Date.now()}`
    );

    // UI-01: chỉ đăng bán khi sản phẩm đã đủ điều kiện; nêu rõ lý do còn thiếu.
    if (normalizeProductStatus(created.status) === 'published') {
      const readiness = validateProductForPublish(created);
      if (!readiness.ready) {
        onShowToast(`Không thể đăng bán: ${formatPublishIssues(readiness)}`);
        return;
      }
      // A-3: sản phẩm vừa dựng CHƯA có hàng `products` ⇒ chắc chắn 0 tệp số (không hỏi DB).
      if (!(await ensureDigitalChannelReady(created, 0))) return;
    }

    try {
      await onAddProduct(created);
    } catch {
      return; // handler đã báo lỗi; KHÔNG đóng modal/toast thành công trước commit
    }
    setIsNewProductModalOpen(false);
    onShowToast(`Đã thêm sản phẩm "${created.name}" vào hệ thống`);
    setNewProductForm({ ...EMPTY_NEW_PRODUCT_FORM });
    setNewProductFeaturesText('');
  };

  const handleSaveEditProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;

    // data-honesty §3: ô giá xoá trắng = "CHƯA NHẬP", KHÔNG phải 0.
    // Cột `products.price_physical/price_digital` là NOT NULL trong schema ⇒ không có giá
    // trị "NULL" trung thực nào để gửi, nên cách đúng là CHẶN lưu và nói rõ trường còn thiếu.
    // Chỉ khi admin gõ đúng số 0 thì 0 mới được lưu (0 là cấu hình thật: kênh không bán).
    const pricePhysical = editingProduct.pricePhysical;
    if (pricePhysical === undefined || !Number.isFinite(pricePhysical)) {
      onShowToast('Vui lòng nhập Giá Bản In Vật Lý (VNĐ)');
      return;
    }
    if (pricePhysical < 0) {
      onShowToast('Giá Bản In Vật Lý không được là số âm');
      return;
    }

    const priceDigital = editingProduct.priceDigital;
    if (priceDigital === undefined || !Number.isFinite(priceDigital)) {
      onShowToast('Vui lòng nhập Giá Tệp STL Số (VNĐ)');
      return;
    }
    if (priceDigital < 0) {
      onShowToast('Giá Tệp STL Số không được là số âm');
      return;
    }

    // Ảnh đầu tiên là ảnh chính: nếu còn ảnh khác thì dòng 1 không được để trống (tránh
    // âm thầm "đôn" ảnh thứ 2 lên làm ảnh chính khi admin chỉ xoá nội dung dòng 1).
    const imageRows = editingProduct.images ?? [];
    const hasAnyImage = imageRows.some((url) => url.trim() !== '');
    if (hasAnyImage && !imageRows[0]?.trim()) {
      onShowToast('Vui lòng nhập URL ảnh chính ở dòng đầu tiên, hoặc xoá dòng đó');
      return;
    }

    // Chỉ tới đây mới ghi xuống DB: hai giá là số admin ĐÃ nhập (0 cũng là số thật).
    // Mô tả/specs/ảnh được trim & bỏ dòng trống — đúng những gì admin thấy trên form.
    const updatedProduct: Product = {
      ...editingProduct,
      pricePhysical,
      priceDigital,
      images: normalizeImageUrls(imageRows),
      specs: normalizeSpecs(editingProduct.specs),
      description: (editingProduct.description ?? '').trim(),
    };
    // P1-1: chỉ CHẶN khi lần lưu này BIẾN sản phẩm thành published. Hàng đã published từ trước
    // (kể cả legacy thiếu license/ảnh/designer) vẫn sửa giá/mô tả/tồn bình thường.
    const wasPublished = normalizeProductStatus(editingOriginalStatus) === 'published';
    const willBePublished = normalizeProductStatus(updatedProduct.status) === 'published';
    if (willBePublished && !wasPublished) {
      const readiness = validateProductForPublish(updatedProduct);
      if (!readiness.ready) {
        onShowToast(`Không thể đăng bán: ${formatPublishIssues(readiness)}`);
        return;
      }
    }
    // A-3: kênh bán TỆP SỐ cần tệp thật — mock đếm metadata `cadFileUrl`, live đếm `digital_assets`.
    if (willBePublished && !(await ensureDigitalChannelReady(updatedProduct))) return;
    try {
      await onUpdateProduct(updatedProduct);
    } catch {
      return; // handler đã báo lỗi; KHÔNG đóng modal/toast thành công trước commit
    }
    closeEditModal();
    onShowToast(`Đã cập nhật sản phẩm "${editingProduct.name}"`);
  };

  const [pendingDeleteProduct, setPendingDeleteProduct] = useState<Product | null>(null);

  const handleDeleteProductConfirm = (prod: Product) => {
    setPendingDeleteProduct(prod);
  };

  const pendingProducts = products.filter((p) => isUnderReviewStatus(p.status));

  /** Duyệt = đăng bán (qua đúng điều kiện đăng bán + cổng tệp số); từ chối = trả về bản nháp cho nhà thiết kế. */
  const handleApproveProduct = async (product: Product) => {
    const readiness = validateProductForPublish(product);
    if (!readiness.ready) {
      onShowToast(`Chưa thể đăng bán: ${formatPublishIssues(readiness)}`);
      return;
    }
    const published = { ...product, status: 'published', rejectReason: null } as Product;
    if (!(await ensureDigitalChannelReady(published))) return;
    try {
      await onUpdateProduct(published);
    } catch {
      return; // handler đã báo lỗi
    }
    onShowToast(`Đã đăng bán "${product.name}"`);
  };

  const [rejecting, setRejecting] = useState<Product | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const handleRejectProduct = async (product: Product, reason: string) => {
    try {
      await onUpdateProduct({ ...product, status: 'draft', rejectReason: reason.trim() } as Product);
    } catch {
      return;
    }
    setRejecting(null);
    onShowToast(`Đã trả "${product.name}" về bản nháp cho nhà thiết kế sửa.`);
  };

  // Filtered products
  const filteredProducts = (statusTab === 'pending' ? pendingProducts : products).filter(p => {
    const matchSearch = p.name.toLowerCase().includes(productSearch.toLowerCase()) || (p.sku && p.sku.toLowerCase().includes(productSearch.toLowerCase()));
    const matchCat = productCategoryFilter === 'all' || p.category === productCategoryFilter;
    return matchSearch && matchCat;
  });

  /**
   * A9-F1/F2 — ba trạng thái KHÔNG được lẫn nhau:
   *  - `isInitialLoading` (đang đọc, chưa có hàng nào) ⇒ DataTable render skeleton (aria-busy)
   *    và KHÔNG chạm nhánh empty; đọc lại khi ĐÃ có hàng thì giữ danh sách cũ, không nháy rỗng.
   *  - `errorActive && !hasProducts` ⇒ DataTable render `role="alert"` + nút "Thử lại".
   *  - còn lại (đã tải xong, 0 sản phẩm) ⇒ empty state thật như trước.
   * `loading` thắng `error` vì `loadProducts` xoá cờ lỗi khi bắt đầu lượt đọc mới.
   */
  const hasProducts = products.length > 0;
  const isInitialLoading = loading && !hasProducts;
  const errorActive = Boolean(error) && !loading;

  /** Cột bảng tách ở `adminProductColumns.tsx` (UI-01: chặn publish thiếu điều kiện). */
  const productColumns = useMemo<DataTableColumn<Product>[]>(
    () =>
      buildAdminProductColumns({
        onEditProduct: (product) => {
          setEditingProduct({ ...product });
          setEditingOriginalStatus(product.status == null ? '' : String(product.status));
        },
        onDeleteRequest: handleDeleteProductConfirm,
        onUpdateProduct: (product) => {
          void handleUpdateProductChecked(product);
        },
        onShowToast,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  /**
   * P1-1: lý do CHƯA đủ điều kiện của sản phẩm đang sửa.
   *  - `blocks=true`  ⇒ lần lưu này BIẾN sản phẩm thành published (chặn + báo lỗi).
   *  - `blocks=false` ⇒ hàng ĐÃ published legacy: chỉ CẢNH BÁO, vẫn lưu được.
   */
  const editingTargetPublished =
    editingProduct !== null && normalizeProductStatus(editingProduct.status) === 'published';
  const editingPublishBlocks =
    editingTargetPublished && normalizeProductStatus(editingOriginalStatus) !== 'published';
  const editingPublishIssues =
    editingTargetPublished && editingProduct
      ? validateProductForPublish({ ...editingProduct, pricePhysical: editingProduct.pricePhysical ?? 0, priceDigital: editingProduct.priceDigital ?? 0 } as Product).issues
      : [];

  const reviewColumn: DataTableColumn<Product> = {
    key: 'review',
    header: 'Duyệt',
    align: 'right',
    render: (product) => (
      <div className="flex justify-end gap-1.5">
        <Button variant="primary" size="sm" onClick={() => void handleApproveProduct(product)}>
          Duyệt
        </Button>
        <Button variant="danger-ghost" size="sm" onClick={() => { setRejectReason(''); setRejecting(product); }}>
          Từ chối
        </Button>
      </div>
    ),
  };

  return (
    <div className="space-y-6">
      <DashboardTabNav
        ariaLabel="Sản phẩm và đánh giá"
        activeId={section}
        onSelect={(id) => setSection(id as 'products' | 'reviews')}
        tabs={[
          { id: 'products', label: 'Sản phẩm' },
          { id: 'reviews', label: pendingReviewCount > 0 ? `Đánh giá (${pendingReviewCount} chờ)` : 'Đánh giá' },
        ]}
      />
      {section === 'reviews' ? (
        <AdminReviewsPanel
          reviews={reviews}
          loading={reviewsLoading}
          error={reviewsError}
          productName={(id) => products.find((p) => p.id === id)?.name ?? null}
          onModerate={handleModerateReview}
          onRetry={() => void loadReviews()}
        />
      ) : (
      <>
      <ConfirmDialog
        open={pendingDeleteProduct !== null}
        tone="danger"
        title="Xoá sản phẩm"
        description={
          pendingDeleteProduct
            ? (`Bạn có chắc chắn muốn xoá sản phẩm "${pendingDeleteProduct.name}"? Hành động này không hoàn tác được.`)
            : ''
        }
        confirmLabel="Xoá sản phẩm"
        cancelLabel="Huỷ"
        onCancel={() => setPendingDeleteProduct(null)}
        onConfirm={() => {
          if (!pendingDeleteProduct) return;
          const toDelete = pendingDeleteProduct;
          setPendingDeleteProduct(null);
          void (async () => {
            try {
              await onDeleteProduct(toDelete.id);
            } catch {
              return; // handler đã báo lỗi; KHÔNG toast "đã xóa" trước commit
            }
            onShowToast(`Đã xóa sản phẩm "${toDelete.name}"`);
          })();
        }}
      />
      {/* Header & Add Button Bar */}
      <div className="flex flex-col items-stretch justify-between gap-4 rounded-lg border border-line-subtle bg-surface p-4 md:flex-row md:items-end">
        <div className="w-full max-w-md">
          <Field id="admin-products-search" label="Tìm sản phẩm" hideLabel optionalLabel={null}>
            {(control) => (
              <div className="relative">
                <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" />
                <Input
                  {...control}
                  type="search"
                  size="sm"
                  placeholder="Tìm theo tên sản phẩm, SKU..."
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
            )}
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {/* Category Filter */}
          <div className="w-full sm:w-44">
            <Field id="admin-products-category" label="Lọc theo danh mục" hideLabel optionalLabel={null}>
              {(control) => (
                <Select
                  {...control}
                  size="sm"
                  value={productCategoryFilter}
                  onChange={(e) => setProductCategoryFilter(e.target.value)}
                >
                  <option value="all">Tất Cả Danh Mục</option>
                  {CATEGORIES.filter(c => c.id !== 'all').map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              )}
            </Field>
          </div>

          <div className="w-full sm:w-44">
            <Select
              size="sm"
              value={statusTab}
              onChange={(e) => setStatusTab(e.target.value as 'all' | 'pending')}
              aria-label="Lọc theo trạng thái duyệt"
              options={[
                { value: 'all', label: 'Mọi sản phẩm' },
                { value: 'pending', label: `Chờ duyệt (${pendingProducts.length})` },
              ]}
            />
          </div>

          <Button
            variant="primary"
            size="sm"
            leadingIcon={<Icon name="add_circle" size={16} />}
            onClick={() => setIsNewProductModalOpen(true)}
          >
            Thêm Sản Phẩm Mới
          </Button>
        </div>
      </div>

      {/* Products Table — primitive DataTable (sort + phân trang + empty state ngoài bảng) */}
      {/* A9-F2: lỗi đọc catalog khi ĐÃ có dữ liệu cũ ⇒ cảnh báo + giữ danh sách đã tải,
          thay vì thay cả bảng bằng lỗi (mất dữ liệu admin đang xem). */}
      {errorActive && hasProducts ? (
        <div
          role="alert"
          className="flex flex-wrap items-start gap-3 rounded-lg border border-danger/20 bg-danger-tint p-4"
        >
          <Icon name="error" size={20} className="mt-0.5 shrink-0 text-danger" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-semibold text-fg">Không tải được sản phẩm</p>
            <p className="text-xs text-fg-muted">
              Danh sách bên dưới là dữ liệu đã tải trước đó — có thể chưa phản ánh thay đổi mới nhất.
            </p>
          </div>
          {onRetry ? (
            <Button variant="secondary" size="sm" leadingIcon={<Icon name="refresh" size={16} />} onClick={() => onRetry()}>
              Thử lại
            </Button>
          ) : null}
        </div>
      ) : null}
      <DataTable<Product>
        columns={statusTab === 'pending' ? [...productColumns, reviewColumn] : productColumns}
        rows={filteredProducts}
        getRowId={(row) => row.id}
        caption="Danh sách sản phẩm"
        tableLabel="Danh sách sản phẩm"
        defaultSort={[{ key: 'name', direction: 'asc' }]}
        loading={isInitialLoading}
        loadingLabel="Đang tải danh sách sản phẩm…"
        skeletonRows={6}
        error={errorActive && !hasProducts ? error : undefined}
        errorTitle="Không tải được sản phẩm"
        errorDescription={
          typeof error === 'string' && error.trim()
            ? error
            : 'Không đọc được danh mục sản phẩm từ máy chủ dữ liệu. Kiểm tra kết nối mạng rồi thử lại.'
        }
        onRetry={onRetry ? () => onRetry() : undefined}
        retryLabel="Thử lại"
        emptyState={
          <EmptyState
            live
            title="Không tìm thấy sản phẩm nào phù hợp"
            description="Thử xoá từ khoá hoặc đổi bộ lọc danh mục."
          />
        }
      />

      {/*
        Luôn mount Modal, chỉ đổi prop `open` — mount có điều kiện làm effect của `Modal`
        chạy mount→cleanup→mount dưới StrictMode; `dialog.close()` trong cleanup gọi
        `onClose` và đóng modal vừa mở (xem `ChatSupportModal` / `WarrantyTab`).
      */}
      <Modal
        open={editingProduct !== null}
        onClose={closeEditModal}
        size="lg"
        title="Chỉnh Sửa Thông Tin Sản Phẩm"
      >
        {editingProduct && (
          <AdminProductEditorForm
            mode="edit"
            value={editingProduct}
            onChange={(patch) =>
              setEditingProduct((prev) => (prev ? { ...prev, ...patch } : prev))
            }
            onSubmit={handleSaveEditProduct}
            onCancel={closeEditModal}
            submitLabel="Lưu Thay Đổi"
            publishIssues={editingPublishIssues}
            publishBlocks={editingPublishBlocks}
          />
        )}
      </Modal>

      <Modal
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        size="sm"
        title={`Từ chối "${rejecting?.name ?? ''}"`}
      >
        <div className="space-y-3">
          <Field label="Lý do (nhà thiết kế sẽ đọc được)" optionalLabel={null}>
            {(control) => (
              <textarea
                {...control}
                rows={4}
                maxLength={500}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full rounded-md border border-line-control bg-surface px-3 py-2 text-sm text-fg focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="Ví dụ: ảnh mờ, thiếu tệp STL, mô tả chưa rõ"
              />
            )}
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRejecting(null)}>Đóng</Button>
            <Button
              variant="danger"
              disabled={rejectReason.trim().length < 3}
              onClick={() => rejecting && void handleRejectProduct(rejecting, rejectReason)}
            >
              Từ chối
            </Button>
          </div>
        </div>
      </Modal>

      {/* Add New Product Modal — luôn mount, chỉ đổi `open` (lý do ở modal sửa bên trên). */}
      <Modal
        open={isNewProductModalOpen}
        onClose={() => setIsNewProductModalOpen(false)}
        size="lg"
        title={'Thêm Sản Phẩm & Bản In Mới'}
      >
        <AdminProductEditorForm
          mode="create"
          value={newProductForm}
          onChange={(patch) => setNewProductForm((prev) => ({ ...prev, ...patch }))}
          onSubmit={handleSaveNewProduct}
          onCancel={() => setIsNewProductModalOpen(false)}
          submitLabel="Thêm Vào Danh Mục"
          featuresText={newProductFeaturesText}
          onFeaturesTextChange={setNewProductFeaturesText}
        />
      </Modal>
      </>
      )}
    </div>
  );
};
