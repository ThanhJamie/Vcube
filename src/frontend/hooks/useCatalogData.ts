/**
 * useCatalogData — domain catalog của `MainApp` (Phase 3c), tách NGUYÊN VĂN logic khỏi
 * `src/App.tsx` để route/hook hoá dần.
 *
 * Hợp đồng (hành vi giữ y nguyên):
 * - `products` là nguồn DUY NHẤT từ DB (không fixture/localStorage); `loadProducts` chống
 *   double-fetch (StrictMode/retry), revision-guard để fetch cũ không đè cập nhật mới của
 *   realtime/admin, và xếp hàng refetch khi auth context đổi giữa chừng.
 * - Mock mode (`VITE_MOCK_MARKETPLACE=true`): `loadProducts` đọc `getMarketplace().catalog`
 *   thay `dbService.getProducts()` (0 request `/rest/v1/products`); role `admin` đọc
 *   `admin.catalog.listAll` (mọi trạng thái + hồ sơ chờ duyệt), còn lại chỉ 6 published.
 *   materials/printers/accessories lấy fixture `[DEMO]` (`mock/settings.ts`, task M1-05) —
 *   0 REST 3 bảng này; handler ghi kho là no-op. Live mode giữ nguyên 100%.
 * - Realtime `public:products` giữ nguyên channel/table/callback/cleanup (`removeChannel`).
 * - materials/printers/accessories nạp 1 lần từ DB; bảng RỖNG là dữ liệu thật ⇒ `[]`.
 * - CRUD sản phẩm: optimistic update + rollback + toast khi DB lỗi (giữ nguyên flow).
 */

import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import type { AccessoryItem, MaterialProfile, PrinterProfile, Product } from '@/types';
import { getMarketplace } from '@backend/marketplace';
import { isMockMarketplace } from '@backend/marketplace/mode';
import {
  listMockAccessories,
  listMockMaterials,
  listMockPrinters,
} from '@backend/marketplace/mock/settings';
import { dbService } from '@backend/supabase/database';
import { rowToProduct } from '@backend/supabase/mappers';
import { supabase } from '@backend/supabase/client';
import type { WriteResult } from '@backend/lib/result';
import { fail, ok } from '@backend/lib/result';
import { normalizeProductStatus } from '@frontend/lib/productStatus';
import { useAuth } from '@frontend/context/AuthContext';
import { selectVisibleProducts } from '@frontend/lib/storefrontVisibility';

export interface CatalogData {
  products: Product[];
  /** `products` theo luật hiển thị storefront — dùng cho trang công khai. */
  visibleProducts: Product[];
  productsLoading: boolean;
  productsError: boolean;
  loadProducts: () => Promise<void>;
  materials: MaterialProfile[];
  printers: PrinterProfile[];
  accessories: AccessoryItem[];
  handleAddNewProduct: (prod: Product) => Promise<void>;
  handleUpdateProduct: (updated: Product) => Promise<void>;
  handleDeleteProduct: (productId: string) => Promise<void>;
  handleUpdateMaterials: (newMaterials: MaterialProfile[]) => Promise<WriteResult>;
  handleUpdatePrinters: (newPrinters: PrinterProfile[]) => void;
  handleUpdateAccessories: (newAccessories: AccessoryItem[]) => Promise<WriteResult>;
}

export function useCatalogData({ showToast }: { showToast: (msg: string) => void }): CatalogData {
  const { user, role, loading: authLoading } = useAuth();
  const mockMode = isMockMarketplace();

  // Core App State — DB là nguồn duy nhất cho dữ liệu DB-backed (products/site content/
  // materials/printers). Khởi tạo RỖNG rồi nạp từ Supabase; KHÔNG còn cache localStorage
  // (Phase 3: bỏ nguồn sự thật thứ hai — docs/tasks/optimization/PLAN.md).
  const [products, setProducts] = useState<Product[]>([]);
  /** Đang nạp catalog từ DB — HomeView dùng để hiện skeleton thay vì "0 bản vẽ". */
  const [productsLoading, setProductsLoading] = useState(true);
  /** Lỗi đọc catalog lần gần nhất (D1=1A: chỉ boolean, không lộ err.message). */
  const [productsError, setProductsError] = useState(false);
  /** Theo dõi mounted để không setState sau unmount. */
  const mountedRef = useRef(true);
  /** Chặn double-fetch (StrictMode / retry khi in-flight). */
  const productsLoadingRef = useRef(false);
  /** Tăng mỗi khi realtime/admin cập nhật state để fetch cũ không đè (D6/D7). */
  const productsRevisionRef = useRef(0);
  /**
   * Khoá ngữ cảnh auth (`user?.id|role`) của lượt fetch: `requestAuthKeyRef` = lượt SẮP gọi,
   * `activeAuthKeyRef` = lượt ĐANG bay. Nếu guard `productsLoadingRef` chặn một lượt có khoá
   * KHÁC lượt đang bay (user/role đổi giữa chừng) thì ghi vào `pendingRefetchRef` để chạy lại
   * sau `finally`. CÙNG khoá (StrictMode double-invoke) KHÔNG xếp hàng ⇒ vẫn chống double-fetch.
   */
  const requestAuthKeyRef = useRef<string | null>(null);
  const activeAuthKeyRef = useRef<string | null>(null);
  const pendingRefetchRef = useRef<string | null>(null);

  const [materials, setMaterials] = useState<MaterialProfile[]>(() =>
    mockMode ? listMockMaterials() : []
  );

  const [printers, setPrinters] = useState<PrinterProfile[]>(() =>
    mockMode ? listMockPrinters() : []
  );

  // Đợt T: danh mục phụ kiện do DB quyết định — khởi tạo rỗng.
  // Trước đây state gán fixture rỗng trong mockData nhưng
  // KHÔNG có chỗ nào nạp từ bảng `accessories`, nên trang quản trị luôn trống.
  // Mock mode: đọc fixture `[DEMO]` (task M1-05), không REST.
  const [accessories, setAccessories] = useState<AccessoryItem[]>(() =>
    mockMode ? listMockAccessories() : []
  );

  /**
   * Ref tới giá trị MỚI NHẤT cho các handler CRUD — để handler giữ **identity ổn định**
   * (`useCallback`) mà vẫn tính đúng phần "đã bị xoá" khi danh sách đổi.
   *
   * VÌ SAO: trước đây các `handleUpdate*` là hàm thường ⇒ identity mới sau MỖI render. Panel
   * admin nhận handler qua props và đưa nó vào dep của `useCallback`/`useEffect` (vd
   * `Group1WorkshopsPanel.loadFleet`) ⇒ mỗi lần state catalog đổi lại tạo effect mới ⇒
   * **vòng lặp fetch vô hạn + ghi DB lặp** (bug "UI nhảy" ở Admin → Xưởng in & Thiết bị).
   */
  const productsRef = useRef<Product[]>([]);
  const materialsRef = useRef<MaterialProfile[]>([]);
  const printersRef = useRef<PrinterProfile[]>([]);
  const accessoriesRef = useRef<AccessoryItem[]>([]);
  /** Vai trò mới nhất cho `loadProducts` (callback deps rỗng, không được đọc `role` trực tiếp). */
  const roleRef = useRef(role);
  /** OPS-28: chỉ cho ghi kho SAU khi lần đọc đầu tiên đã xong (kể cả DB rỗng). */
  const materialsLoadedRef = useRef(mockMode);
  const accessoriesLoadedRef = useRef(mockMode);
  const showToastRef = useRef(showToast);

  useEffect(() => {
    productsRef.current = products;
    materialsRef.current = materials;
    printersRef.current = printers;
    accessoriesRef.current = accessories;
    roleRef.current = role;
    showToastRef.current = showToast;
  }, [products, materials, printers, accessories, role, showToast]);

  // Synchronize products from Supabase DB on startup (retryable, revision-guarded)
  //
  // `loadProducts` là nguồn DUY NHẤT thay `products` từ DB. Cờ `productsLoadingRef` chặn
  // double-fetch (StrictMode/retry khi in-flight); `productsRevisionRef` nhường quyền cho
  // realtime/admin mới hơn đã cập nhật state trong lúc fetch còn bay (R1/R3/R8).
  const loadProducts = useCallback(async () => {
    const authKey = requestAuthKeyRef.current;
    if (productsLoadingRef.current) {
      // Đang có lượt bay. Chỉ hẹn chạy lại khi ngữ cảnh auth ĐÃ ĐỔI; cùng ngữ cảnh (StrictMode)
      // thì bỏ qua để không tạo double-fetch.
      if (authKey !== activeAuthKeyRef.current) pendingRefetchRef.current = authKey;
      return;
    }
    productsLoadingRef.current = true;
    activeAuthKeyRef.current = authKey;
    setProductsLoading(true);
    setProductsError(false);
    const startRev = productsRevisionRef.current;
    try {
      const remote = isMockMarketplace()
        ? roleRef.current === 'admin'
          ? await getMarketplace().admin.catalog.listAll()      // mock admin: mọi trạng thái + chờ duyệt
          : await getMarketplace().catalog.listPublished()      // mock storefront: 6 published
        : await dbService.getProducts();                        // live: RLS quyết định; KHÔNG seed fixture
      if (!mountedRef.current) return;
      if (productsRevisionRef.current !== startRev) return;  // nhường realtime/admin mới hơn
      // DB rỗng + không lỗi ⇒ [] là dữ liệu THẬT (empty-state nói thật). Không còn cache
      // localStorage để xoá/ghi đè.
      setProducts(remote);
    } catch (err) {
      console.warn('[vcube] Could not sync remote products:', err);
      if (mountedRef.current) setProductsError(true);        // giữ state đã nạp (D2) — DB vẫn là nguồn duy nhất
    } finally {
      productsLoadingRef.current = false;
      if (mountedRef.current) setProductsLoading(false);
      // Lượt bị nuốt khi auth/user/role đổi giữa chừng → chạy lại một lần với ngữ cảnh mới nhất.
      const pendingKey = pendingRefetchRef.current;
      pendingRefetchRef.current = null;
      if (pendingKey !== null && pendingKey !== activeAuthKeyRef.current && mountedRef.current) {
        requestAuthKeyRef.current = pendingKey;
        void loadProducts();
      }
    }
  }, []);

  // Theo dõi mounted để không setState sau unmount (StrictMode-safe).
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Fetch catalog sau khi auth đã resolve — tránh anon RLS trả [] rồi set state rỗng oan (F14/F15).
  useEffect(() => {
    if (authLoading) return;
    // Ghi ngữ cảnh auth của lượt sắp gọi để `loadProducts` phân biệt "đổi user/role" với
    // StrictMode double-invoke cùng ngữ cảnh.
    requestAuthKeyRef.current = `${user?.id ?? 'anon'}|${role ?? ''}`;
    void loadProducts();
  }, [authLoading, user?.id, role, loadProducts]);

  // Supabase Realtime Channel for Multi-user Sync — tách riêng khỏi fetch (D6).
  useEffect(() => {
    // Mock mode: không join realtime `public:products` (không có kênh Supabase); cleanup no-op.
    if (isMockMarketplace()) return;

    let isMounted = true;

    const channel = supabase
      .channel('public:products')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products' },
        (payload) => {
          if (!isMounted) return;
          if (payload.eventType === 'INSERT') {
            const newRecord: any = payload.new;
            productsRevisionRef.current++;
            setProducts((prev) => {
              if (prev.some((p) => p.id === newRecord.id)) return prev;
              // Dùng CHÍNH mapper của tầng dữ liệu (cùng hàm mà `dbService.getProducts()` dùng ở
              // trên). Bản map viết tay trước đây đoán hộ 4 dữ kiện cho hàng CHƯA khai: `cad_format
              // || 'STL'`, `print_time || '2h'`, `supported_materials || ['PLA Tough']`,
              // `production_readiness || 'ready_to_print'` — khách nhìn một định dạng/thời gian in/độ
              // sẵn sàng sản xuất chưa từng được ai khai (docs/design/data-honesty.md).
              return [rowToProduct(newRecord), ...prev];
            });
          } else if (payload.eventType === 'UPDATE') {
            const updatedRecord: any = payload.new;
            productsRevisionRef.current++;
            setProducts((prev) =>
              prev.map((p) =>
                p.id === updatedRecord.id
                  ? {
                      ...p,
                      name: updatedRecord.name || p.name,
                      category: updatedRecord.category || p.category,
                      pricePhysical: Number(updatedRecord.price_physical ?? p.pricePhysical),
                      priceDigital: Number(updatedRecord.price_digital ?? p.priceDigital),
                      status: (updatedRecord.status || p.status).toLowerCase() as any,
                      badge: updatedRecord.badge !== undefined ? updatedRecord.badge : p.badge,
                      images: Array.isArray(updatedRecord.images) ? updatedRecord.images : p.images,
                      thumbnailUrl: updatedRecord.thumbnail_url || p.thumbnailUrl,
                    }
                  : p
              )
            );
          } else if (payload.eventType === 'DELETE') {
            const deletedRecord: any = payload.old;
            productsRevisionRef.current++;
            if (deletedRecord?.id) {
              setProducts((prev) => prev.filter((p) => p.id !== deletedRecord.id));
            }
          }
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      supabase.removeChannel(channel);
    };
  }, []);

  // Fetch materials/printers/accessories từ Supabase on mount.
  // (Phần pricing config / site content nằm ở `useSiteSettings` — tách theo domain; mỗi
  // effect vẫn giữ deps `[]` và cleanup `isMounted` như bản gộp trước đây.)
  useEffect(() => {
    // Mock mode: materials/printers/accessories đã là fixture đồng bộ — 0 REST 3 bảng này.
    if (mockMode) return;
    let isMounted = true;

    dbService.getMaterials().then((remoteMats) => {
      if (isMounted && remoteMats && remoteMats.length > 0) setMaterials(remoteMats);
      if (isMounted) materialsLoadedRef.current = true;
    }).catch((err) => console.warn('Could not load remote materials:', err));

    dbService.getPrinters().then((remotePrinters) => {
      if (isMounted && remotePrinters && remotePrinters.length > 0) setPrinters(remotePrinters);
    }).catch((err) => console.warn('Could not load remote printers:', err));

    // Đợt T: nạp danh mục phụ kiện từ bảng `accessories`.
    // Khác materials/printers: bảng RỖNG là thông tin thật ⇒ gán luôn `[]`
    // (để UI hiện trạng thái trống), KHÔNG giữ fixture và không bịa danh mục.
    dbService.getAccessories().then((remoteAccessories) => {
      if (isMounted && Array.isArray(remoteAccessories)) setAccessories(remoteAccessories);
      if (isMounted) accessoriesLoadedRef.current = true;
    }).catch((err) => console.warn('Could not load remote accessories:', err));

    return () => {
      isMounted = false;
    };
  }, [mockMode]);

  // Identity ỔN ĐỊNH (useCallback + ref) — xem khối `*Ref` ở trên.
  //
  // OPS-28: panel kho có thể mount khi `materials` còn RỖNG (cold deep-link/mạng chậm). Nếu một
  // handler cũ (stale closure) gọi với danh sách rỗng thì phần "đã bị xoá" = TOÀN BỘ danh mục,
  // tức lệnh delete phá dữ liệu. Chốt an toàn dưới đây chặn đúng trường hợp đó.
  // OPS-32: chỉ báo kết quả sau khi DB trả về; lỗi ⇒ rollback state, KHÔNG báo thành công.
  const handleUpdateMaterials = useCallback(async (newMaterials: MaterialProfile[]): Promise<WriteResult> => {
    // Mock mode: fixture chỉ đọc — không ghi bảng `materials` từ demo.
    if (isMockMarketplace()) {
      showToastRef.current('Bản demo chỉ đọc — không ghi kho vật liệu vào Supabase.');
      return fail('DEMO read-only: bản demo không ghi kho vật liệu.');
    }
    const previous = materialsRef.current;

    if (!materialsLoadedRef.current) {
      showToastRef.current('Kho vật liệu chưa tải xong — đã chặn cập nhật để tránh mất dữ liệu.');
      return fail('Kho vật liệu chưa tải xong.');
    }

    // Xoá trên DB những vật liệu đã bị bỏ khỏi danh sách (trước đây chỉ upsert phần còn lại
    // nên hàng đã xoá vẫn sống trong DB và quay lại sau khi tải lại).
    const removed = previous.filter((m) => !newMaterials.some((n) => n.id === m.id));
    setMaterials(newMaterials);

    let results: WriteResult[];
    try {
      results = await Promise.all([
        ...newMaterials.map((m) => dbService.saveMaterial(m)),
        ...removed.map((m) => dbService.deleteMaterial(m.id)),
      ]);
    } catch (err) {
      setMaterials(previous);
      showToastRef.current('Không lưu được thay đổi kho vật liệu — đã hoàn tác. Kiểm tra kết nối rồi thử lại.');
      return fail(err, 'Không lưu được thay đổi kho vật liệu.');
    }

    const firstFailure = results.find(
      (r): r is Extract<WriteResult, { success: false }> => !r.success
    );
    if (firstFailure) {
      setMaterials(previous);
      showToastRef.current('Không lưu được thay đổi kho vật liệu — đã hoàn tác. Kiểm tra quyền ghi/kết nối rồi thử lại.');
      return firstFailure;
    }
    return ok();
  }, []);

  const handleUpdatePrinters = useCallback((newPrinters: PrinterProfile[]) => {
    // Mock mode: fixture chỉ đọc — không ghi bảng `printer_fleet` từ demo.
    if (isMockMarketplace()) return;
    const removed = printersRef.current.filter((p) => !newPrinters.some((n) => n.id === p.id));
    setPrinters(newPrinters);
    newPrinters.forEach((p) => {
      dbService.savePrinter(p).catch((e) => console.warn('Failed to sync printer to Supabase:', e));
    });
    removed.forEach((p) => {
      dbService.deletePrinter(p.id).catch((e) => console.warn('Failed to delete printer from Supabase:', e));
    });
  }, []);

  /** Cùng hợp đồng an toàn như `handleUpdateMaterials` (OPS-28 + OPS-32). */
  const handleUpdateAccessories = useCallback(async (newAccessories: AccessoryItem[]): Promise<WriteResult> => {
    // Mock mode: fixture chỉ đọc — không ghi bảng `accessories` từ demo.
    if (isMockMarketplace()) {
      showToastRef.current('Bản demo chỉ đọc — không ghi kho phụ kiện vào Supabase.');
      return fail('DEMO read-only: bản demo không ghi kho phụ kiện.');
    }
    const previous = accessoriesRef.current;

    if (!accessoriesLoadedRef.current) {
      showToastRef.current('Kho phụ kiện chưa tải xong — đã chặn cập nhật để tránh mất dữ liệu.');
      return fail('Kho phụ kiện chưa tải xong.');
    }

    const removed = previous.filter((a) => !newAccessories.some((n) => n.id === a.id));
    setAccessories(newAccessories);

    let results: WriteResult[];
    try {
      results = await Promise.all([
        ...newAccessories.map((a) => dbService.saveAccessory(a)),
        ...removed.map((a) => dbService.deleteAccessory(a.id)),
      ]);
    } catch (err) {
      setAccessories(previous);
      showToastRef.current('Không lưu được thay đổi kho phụ kiện — đã hoàn tác. Kiểm tra kết nối rồi thử lại.');
      return fail(err, 'Không lưu được thay đổi kho phụ kiện.');
    }

    const firstFailure = results.find(
      (r): r is Extract<WriteResult, { success: false }> => !r.success
    );
    if (firstFailure) {
      setAccessories(previous);
      showToastRef.current('Không lưu được thay đổi kho phụ kiện — đã hoàn tác. Kiểm tra quyền ghi/kết nối rồi thử lại.');
      return firstFailure;
    }
    return ok();
  }, []);

  // Product Handlers — DB (Supabase) là nguồn duy nhất, optimistic update + rollback khi lỗi.
  const handleAddNewProduct = useCallback(async (prod: Product) => {
    // Mock mode (M4-02a): admin ghi thẳng mock store — 0 request Supabase, toast sau commit
    // do panel gọi (handler chỉ báo lỗi tại đây).
    if (isMockMarketplace()) {
      try {
        const saved = await getMarketplace().admin.catalog.update(prod);
        setProducts((prev) => {
          productsRevisionRef.current++;
          return [saved, ...prev];
        });
      } catch (err) {
        showToastRef.current(
          err instanceof Error ? `DEMO — ${err.message}` : 'DEMO — không thêm được sản phẩm.'
        );
        throw err;
      }
      return;
    }

    const previous = [...productsRef.current];
    // Optimistic UI update
    setProducts((prev) => {
      productsRevisionRef.current++;
      const updated = [prod, ...prev];
      return updated;
    });

    // FL-2a-fix: sản phẩm MỚI phải INSERT (không upsert) để designer insert được sau khi
    // migration products-designer áp; upsert cần UPDATE policy ⇒ 42501 với designer.
    const res = await dbService.insertProduct(prod);
    if (!res.success) {
      // Rollback on DB error
      console.warn('Rollback adding product due to DB error:', res.error);
      setProducts(previous);
      showToastRef.current('Không thể lưu vào Supabase. Đã hoàn tác.');
      // OPS-19: caller (wizard Designer) phải biết thất bại — trước đây handler "nuốt" lỗi nên
      // wrapper không await được và UI báo thành công giả.
      throw new Error(res.error || 'Không lưu được sản phẩm.');
    } else {
      showToastRef.current('Đã thêm sản phẩm thành công!');
    }
  }, []);

  const handleUpdateProduct = useCallback(async (updated: Product) => {
    // Mock mode (M4-02a): publish (draft/under review → published) đi qua cổng metadata của
    // `admin.catalog`; sửa thường dùng `update`. Không optimistic — chỉ set state sau commit.
    if (isMockMarketplace()) {
      try {
        const catalog = getMarketplace().admin.catalog;
        const previousProduct = productsRef.current.find((p) => p.id === updated.id);
        const enteringPublish =
          normalizeProductStatus(updated.status) === 'published' &&
          normalizeProductStatus(previousProduct?.status) !== 'published';
        const saved = enteringPublish
          ? await catalog.publish(updated.id, updated)
          : await catalog.update(updated);
        setProducts((prev) => {
          productsRevisionRef.current++;
          return prev.map((p) => (p.id === saved.id ? saved : p));
        });
      } catch (err) {
        showToastRef.current(
          err instanceof Error ? `DEMO — ${err.message}` : 'DEMO — không cập nhật được sản phẩm.'
        );
        throw err;
      }
      return;
    }

    const previous = [...productsRef.current];
    // Optimistic UI update
    setProducts((prev) => {
      productsRevisionRef.current++;
      const next = prev.map((p) => (p.id === updated.id ? updated : p));
      return next;
    });

    // P1-1: transition-aware — chỉ chặn khi lần lưu này BIẾN sản phẩm thành published.
    // Không tìm thấy bản cũ ⇒ để service tự đọc status (không đoán).
    const previousProduct = previous.find((p) => p.id === updated.id);
    const res = await dbService.saveProduct(
      updated,
      previousProduct ? { previousStatus: previousProduct.status } : undefined
    );
    if (!res.success) {
      // Rollback on DB error
      console.warn('Rollback updating product due to DB error:', res.error);
      setProducts(previous);
      showToastRef.current('Lỗi cập nhật trên Supabase. Đã hoàn tác.');
    } else {
      showToastRef.current('Đã cập nhật sản phẩm thành công!');
    }
  }, []);

  const handleDeleteProduct = useCallback(async (productId: string) => {
    // Mock mode (M4-02a): delete idempotent trong mock store; state chỉ đổi sau commit.
    if (isMockMarketplace()) {
      try {
        await getMarketplace().admin.catalog.delete(productId);
        setProducts((prev) => {
          productsRevisionRef.current++;
          return prev.filter((p) => p.id !== productId);
        });
      } catch (err) {
        showToastRef.current(
          err instanceof Error ? `DEMO — ${err.message}` : 'DEMO — không xoá được sản phẩm.'
        );
        throw err;
      }
      return;
    }

    const previous = [...productsRef.current];
    // Optimistic UI update
    setProducts((prev) => {
      productsRevisionRef.current++;
      const next = prev.filter((p) => p.id !== productId);
      return next;
    });

    const res = await dbService.deleteProduct(productId);
    if (!res.success) {
      // Rollback on DB error
      console.warn('Rollback deleting product due to DB error:', res.error);
      setProducts(previous);
      const message = res.error || 'Lỗi xóa trên Supabase. Đã hoàn tác.';
      showToastRef.current(message);
      // Ném để nơi gọi không báo "đã xóa" sau một lần xoá hỏng.
      throw new Error(message);
    } else {
      showToastRef.current('Đã xóa sản phẩm thành công!');
    }
  }, []);

  const visibleProducts = useMemo(
    () => selectVisibleProducts(products, { isAdmin: role === 'admin' }),
    [products, role],
  );

  return {
    products,
    visibleProducts,
    productsLoading,
    productsError,
    loadProducts,
    materials,
    printers,
    accessories,
    handleAddNewProduct,
    handleUpdateProduct,
    handleDeleteProduct,
    handleUpdateMaterials,
    handleUpdatePrinters,
    handleUpdateAccessories,
  };
}
