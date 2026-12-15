/**
 * useOrdersData — domain đơn hàng + thư viện file số của `MainApp` (Phase 3c), tách
 * NGUYÊN VĂN logic.
 *
 * Hợp đồng (hành vi giữ y nguyên):
 * - `orders` chỉ chứa đơn THẬT: đơn tạo trong phiên hoặc đơn đọc từ DB (admin thấy toàn bộ
 *   khi RLS cho phép); KHÔNG seed fixture.
 * - `assets` là bản ghi file số suy ra TỪ CHÍNH ĐƠN đã tạo (không bịa trường không có dữ liệu).
 * - `handleUpdateOrderStatus` cập nhật stage/status/progress và đồng bộ `activeOrder`.
 * - Realtime `orders:me` chỉ MERGE các cột trạng thái vào đơn đã có trong RAM (không thay
 *   nguyên object từ payload) và sinh `notifications` — state RAM của phiên, không localStorage.
 * - Mock mode (M1-04): đơn + quyền tải đọc từ `MarketplacePort` (sessionStorage trong tab);
 *   KHÔNG gọi dbService/realtime/warranty. Live branch giữ nguyên.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AssetService } from '../../backend/services/assetService';
import { getMyOrderFiles } from '../../backend/services/deliveryService';
import { customDesignService, type CustomerDesignRequest } from '../../backend/services/customDesignService';
import { printUploads } from '../../backend/services/printUploadService';
import { saveMyOrderShipment } from '../../backend/services/workshop/queue';
import { listSelectableWorkshops, type SelectableWorkshop } from '../../backend/services/workshop/profiles';
import type { Dispatch, SetStateAction } from 'react';
import type { DigitalAsset, Order } from '@/types';
import { getMarketplace } from '@backend/marketplace';
import { isMockMarketplace } from '@backend/marketplace/mode';
import { dbService } from '@backend/supabase/database';
import { isSupabaseConfigured, supabase } from '@backend/supabase/client';
import { MY_ORDER_STATUS_LABELS } from '@backend/services/workshop/constants';
import {
  createWarrantyClaim,
  listWorkshopWarrantyClaims,
  updateWarrantyClaim,
  type CreateWarrantyClaimInput,
  type WarrantyClaim,
  type WarrantyClaimStatus,
} from '@backend/services/warrantyService';
import type { WriteResult } from '@backend/lib/result';
import { useAuth } from '@frontend/context/AuthContext';
import { useCartStore } from '@frontend/stores/useCartStore';
import { EMPTY_VALUE } from '@frontend/lib/format';
import { subscribeOrders } from '@frontend/lib/realtimeRegistry';

/** Một cập nhật trạng thái đơn CÓ THẬT — chỉ sinh từ realtime `orders` UPDATE. */
export interface OrderNotification {
  id: string;
  orderId: string;
  orderNumber: string;
  status: Order['status'];
  /** Nhãn VI từ `MY_ORDER_STATUS_LABELS`; trạng thái lạ ⇒ giữ mã thô, không bịa nhãn. */
  label: string;
  /** ISO timestamp của lúc nhận được cập nhật. */
  at: string;
}

export interface OrdersData {
  orders: Order[];
  assets: DigitalAsset[];
  activeOrder: Order | null;
  setActiveOrder: Dispatch<SetStateAction<Order | null>>;
  handleOrderCompleted: (newOrder: Order) => void;
  handleUpdateOrderStatus: (orderId: string, newStageIndex: number, newStatus: Order['status'], progress?: number) => void;
  notifications: OrderNotification[];
  unreadCount: number;
  markNotificationsRead: () => void;
  /** OPS-35 — đang nạp danh sách đơn từ DB (chỉ bật khi CHƯA có danh sách để tránh nháy). */
  ordersLoading: boolean;
  /** OPS-35 — lần nạp gần nhất thất bại (mạng/RLS); KHÔNG đồng nghĩa "chưa có đơn". */
  ordersError: boolean;
  /** OPS-35 — "Thử lại": chạy lại effect nạp đơn. */
  reloadOrders: () => void;
}

/** Số cột số từ payload realtime (có thể là `null`, chuỗi số hoặc thiếu hẳn). */
function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Số thông báo tối đa giữ trong RAM (chống phình khi đơn chạy qua nhiều trạng thái). */
const MAX_NOTIFICATIONS = 20;

export function useOrdersData(): OrdersData {
  const { role, isLoggedIn, user, loading: authLoading } = useAuth();
  const clearCartStore = useCartStore((s) => s.clearCart);
  const mockMode = isMockMarketplace();

  // Đơn hàng KHÔNG được seed từ fixture: chỉ chứa đơn thật do người dùng tạo
  // trong phiên, hoặc đơn đọc từ Supabase (xem effect bên dưới).
  const [orders, setOrders] = useState<Order[]>([]);
  /**
   * OPS-35 — trạng thái nạp danh sách. Khởi tạo `true` khi phiên còn đang khôi phục hoặc
   * đã đăng nhập: lần render đầu của `/orders` là skeleton, không nháy "Bạn chưa có đơn hàng".
   * Mock: store trong tab trả ngay trong effect ⇒ không bật skeleton.
   */
  const [ordersLoading, setOrdersLoading] = useState(mockMode ? false : authLoading || isLoggedIn);
  /** OPS-35 — cờ boolean (không lộ `err.message`), view tự phân biệt lỗi-khi-rỗng/lỗi-khi-có-list. */
  const [ordersError, setOrdersError] = useState(false);
  /** Tick để effect nạp đơn chạy lại khi người dùng bấm "Thử lại". */
  const [ordersReloadTick, setOrdersReloadTick] = useState(0);
  const [assets, setAssets] = useState<DigitalAsset[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  /** Thông báo trạng thái của phiên hiện tại — RAM-only, dọn khi đổi người dùng. */
  const [notifications, setNotifications] = useState<OrderNotification[]>([]);
  /** Id các thông báo đã đọc (`markNotificationsRead` ghi mốc "đã xem"). */
  const [readIds, setReadIds] = useState<ReadonlySet<string>>(() => new Set());

  /**
   * Refs đọc GIÁ TRỊ MỚI NHẤT trong callback realtime — handler đăng ký một lần, không
   * được đóng băng state của lần render đầu tiên.
   */
  const ordersRef = useRef<Order[]>([]);
  const notificationsRef = useRef<OrderNotification[]>([]);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);
  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  /** Khoá người dùng cho realtime: null khi chưa đăng nhập (channel không được mở). */
  const userId = isLoggedIn ? user?.id ?? null : null;

  /**
   * Nạp đơn cho MỌI người dùng đã đăng nhập (không chỉ admin).
   *
   * Trước đây effect chỉ chạy khi `role === 'admin'`, nên `/orders` của khách luôn rỗng —
   * trang "nói sai" rằng khách chưa từng đặt đơn. RLS đã là cổng chặn thật:
   * `vcube_orders_owner_read` chỉ trả đơn khớp `user_id`/`customer_email` của JWT, còn
   * `vcube_orders_admin_all` cho admin thấy toàn bộ — nên KHÔNG truyền email/điều kiện
   * từ client (tránh bỏ sót đơn có email khác lúc đặt).
   *
   * OPS-35: lỗi mạng/RLS KHÔNG còn bị nuốt thành "chưa có đơn". Khi bắt đầu nạp ⇒
   * `loading=true, error=false`; lỗi ⇒ `error=true` + giữ nguyên danh sách cũ (nếu có)
   * để view hiện banner "có thể cũ"; kết thúc ⇒ `loading=false`. `ordersReloadTick` là
   * nút "Thử lại" của view.
   */
  useEffect(() => {
    // M1-04 — MOCK: đơn + quyền tải đọc từ port (sessionStorage của tab), không REST/realtime.
    // Promise mock resolve ngay; throw ⇒ báo lỗi thật + `reloadOrders` thử lại.
    if (mockMode) {
      let alive = true;
      setOrdersError(false);
      Promise.all([
        getMarketplace().orders.listBuyerOrders(),
        getMarketplace().digital.listEntitlements(),
      ])
        .then(([orderList, entitlements]) => {
          if (!alive) return;
          setOrders(Array.isArray(orderList) ? orderList : []);
          setAssets(Array.isArray(entitlements) ? entitlements : []);
        })
        .catch((err) => {
          if (!alive) return;
          console.warn('Could not load mock orders:', err);
          setOrdersError(true);
        });
      return () => {
        alive = false;
      };
    }

    // Đang khôi phục phiên ⇒ chưa biết có đơn để nạp hay không: giữ loading, chưa kết luận.
    if (authLoading) return;
    if (!isLoggedIn) {
      // Chưa đăng nhập ⇒ không có nguồn dữ liệu; không bật loading/error giả.
      setOrdersLoading(false);
      setOrdersError(false);
      return;
    }
    let alive = true;
    setOrdersLoading(true);
    setOrdersError(false);
    dbService.getOrders()
      .then((list) => {
        if (!alive || !Array.isArray(list)) return;
        setOrders(list);
      })
      .catch((err) => {
        if (!alive) return;
        // Giữ danh sách cũ: view phân biệt "lỗi + rỗng" (màn lỗi) với "lỗi + còn list"
        // (banner cảnh báo) — không xoá dữ liệu đang xem.
        console.warn('Could not load orders:', err);
        setOrdersError(true);
      })
      .finally(() => {
        if (alive) setOrdersLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [mockMode, authLoading, isLoggedIn, role, ordersReloadTick]);

  /**
   * Đổi người dùng / đăng xuất ⇒ thông báo của phiên trước phải biến mất: chúng chứa mã đơn
   * thật của tài khoản cũ. Đây chỉ là state UI trong RAM, không đụng dữ liệu DB.
   */
  useEffect(() => {
    setNotifications([]);
    setReadIds(new Set());
  }, [userId]);

  /**
   * Realtime `orders:me` — cập nhật trạng thái đơn của CHÍNH người dùng đang đăng nhập.
   *
   * Bảng `orders` đã nằm trong publication `supabase_realtime` (baseline §11) và RLS
   * (`vcube_orders_owner_read` / `vcube_orders_admin_all`) quyết định dòng nào tới được
   * client ⇒ client KHÔNG lọc theo email/vai trò ở đây.
   *
   * Kênh do `realtimeRegistry` sở hữu: nhiều consumer cùng nghe `orders:me` dùng chung
   * MỘT channel, effect này chỉ đăng ký/gỡ handler của mình (tránh subscribe trùng khi
   * hook mount nhiều lần / StrictMode / HMR).
   *
   * Payload chỉ dùng để MERGE các cột trạng thái vào đơn đã có trong RAM — KHÔNG thay
   * nguyên object (payload realtime có thể thiếu cột hoặc kiểu khác mapper). Đơn chưa có
   * trong RAM thì bỏ qua: không đủ dữ kiện (orderNumber/items…) để dựng một đơn đầy đủ.
   */
  useEffect(() => {
    // Mock: không có realtime — mọi cập nhật đi qua port + `reloadOrders`.
    if (mockMode || !userId) return;

    return subscribeOrders((payload) => {
      const row = payload.new;
      if (!row || typeof row.id !== 'string') return;
      const orderId = row.id;

      const previous = ordersRef.current.find((o) => o.id === orderId);
      if (!previous) return;

      // Chỉ nhận cột CÓ trong payload; cột vắng mặt ⇒ giữ giá trị đang có.
      const nextStatus =
        typeof row.status === 'string' ? (row.status as Order['status']) : previous.status;
      const patch: Partial<Order> = {
        status: nextStatus,
        statusStageIndex:
          'status_stage_index' in row
            ? toNumberOrNull(row.status_stage_index)
            : previous.statusStageIndex,
        layerProgress:
          'layer_progress' in row ? toNumberOrNull(row.layer_progress) : previous.layerProgress,
        timeRemaining:
          'time_remaining' in row
            ? row.time_remaining == null
              ? null
              : String(row.time_remaining)
            : previous.timeRemaining,
        assignedWorkshopId:
          'assigned_workshop_id' in row
            ? row.assigned_workshop_id == null
              ? null
              : String(row.assigned_workshop_id)
            : previous.assignedWorkshopId,
      };

      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, ...patch } : o)));
      setActiveOrder((prev) => (prev && prev.id === orderId ? { ...prev, ...patch } : prev));

      // Thông báo CHỈ khi trạng thái THẬT SỰ đổi. Khoá dedupe `${orderId}:${status}`:
      // cùng một đơn không báo lặp cùng một trạng thái (kể cả khi quay lại trạng thái cũ).
      if (nextStatus !== previous.status) {
        const id = `${orderId}:${nextStatus}`;
        const at = new Date().toISOString();
        setNotifications((prevList) => {
          if (prevList.some((n) => n.id === id)) return prevList;
          return [
            {
              id,
              orderId,
              orderNumber: previous.orderNumber,
              status: nextStatus,
              label: MY_ORDER_STATUS_LABELS[nextStatus] ?? nextStatus,
              at,
            },
            ...prevList,
          ].slice(0, MAX_NOTIFICATIONS);
        });
      }
    });
  }, [mockMode, userId]);

  /**
   * Lưới an toàn khi realtime rớt (tab ngủ, mạng chập chờn): quay lại tab ⇒ đồng bộ lại
   * danh sách đơn từ DB (RLS tự lọc). Chỉ chạy khi đã đăng nhập.
   *
   * OPS-35: cập nhật luôn `ordersError` để lần đồng bộ lỗi không bị che; và CHỈ bật
   * `ordersLoading` khi trong RAM chưa có danh sách (tránh nháy skeleton khi quay lại tab).
   */
  useEffect(() => {
    // Mock: store trong tab, không có "DB bị lệch" để đồng bộ lại khi quay lại tab.
    if (mockMode || !isLoggedIn || !isSupabaseConfigured) return;
    let alive = true;

    const syncWhenVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (ordersRef.current.length === 0) setOrdersLoading(true);
      dbService.getOrders()
        .then((list) => {
          if (!alive || !Array.isArray(list)) return;
          setOrders(list);
          setOrdersError(false);
        })
        .catch((err) => {
          if (!alive) return;
          console.warn('Could not sync orders on focus:', err);
          setOrdersError(true);
        })
        .finally(() => {
          if (alive) setOrdersLoading(false);
        });
    };

    document.addEventListener('visibilitychange', syncWhenVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', syncWhenVisible);
    };
  }, [mockMode, isLoggedIn]);

  /**
   * Đơn VỪA TẠO (chỉ trên RAM) — thêm vào Thư viện file CAD đúng những gì ĐÃ BIẾT từ chính
   * đơn, KHÔNG bịa phần còn lại.
   *
   * Trước đây khối này gán cho file vừa mua một loạt dữ kiện chưa ai đọc được: `isVerified:
   * true`, `format: 'STL'`, `version: 'v2.0'`, `license: 'Commercial'`, `maxDownloads:
   * 'Không giới hạn'`, `fileSize: '16.5 MB'`, `model3DType: 'gear'`.
   *
   * Nguồn thật của file số là bảng `digital_assets` (`file_format` / `file_size_bytes` /
   * `license_type` / `download_limit`, xem `20260901_baseline_schema.sql`) — nhưng RLS CHỈ
   * cho designer sở hữu và admin đọc (`20261010_harden_rls.sql`), khách không có policy nào,
   * nên PHÍA KHÁCH không có giá trị thật nào của file để điền. Vì vậy trường không biết để
   * `—`, KHÔNG đoán (docs/design/data-honesty.md).
   *
   * LƯU Ý: `DigitalAsset` (`src/types/index.ts`) vẫn khai `format` / `license` / `version` /
   * `maxDownloads` / `fileSize` là BẮT BUỘC và `format`/`license` là union hẹp, nên chỗ này
   * buộc phải ép kiểu để mang được giá trị trung thực `—`; nới type nằm ngoài phạm vi file này.
   */
  const handleOrderCompleted = (newOrder: Order) => {
    setActiveOrder(newOrder);
    clearCartStore();

    // Mock: đơn + quyền tải đã nằm trong mock store (confirmPayment tạo entitlement) ⇒ đọc
    // lại từ port thay vì dựng asset suy diễn như live.
    if (mockMode) {
      setOrdersReloadTick((tick) => tick + 1);
      return;
    }

    setOrders((prev) => [newOrder, ...prev]);

    // Add digital files to user's Digital Asset Library
    const newAssets: DigitalAsset[] = newOrder.items
      .filter((i) => i.type === 'digital')
      .map((i) => ({
        id: `asset-${Date.now()}-${Math.random()}`,
        name: i.name,
        designer: i.designer,
        // Giấy phép chỉ nêu khi CHÍNH ĐƠN có ghi (`items.license` ← `license_type` của sản
        // phẩm); đơn không ghi ⇒ `—`, không đoán hộ.
        license: (i.license ?? EMPTY_VALUE) as DigitalAsset['license'],
        // Không có trên đơn và khách không đọc được `digital_assets` ⇒ `—`.
        format: EMPTY_VALUE as DigitalAsset['format'],
        version: EMPTY_VALUE,
        maxDownloads: EMPTY_VALUE,
        fileSize: EMPTY_VALUE,
        purchaseDate: new Date().toLocaleDateString('vi-VN'),
        downloadsCount: 0,
        image: i.image
      }));

    if (newAssets.length > 0) {
      setAssets((prev) => [...newAssets, ...prev]);
    }
  };

  const handleUpdateOrderStatus = (orderId: string, newStageIndex: number, newStatus: Order['status'], progress?: number) => {
    setOrders((prev) =>
      prev.map((o) => {
        if (o.id === orderId) {
          const updated: Order = {
            ...o,
            statusStageIndex: newStageIndex,
            status: newStatus,
            layerProgress: progress !== undefined ? progress : o.layerProgress
          };
          if (activeOrder?.id === orderId) {
            setActiveOrder(updated);
          }
          return updated;
        }
        return o;
      })
    );
  };

  /**
   * Đánh dấu đã đọc toàn bộ thông báo hiện có. Identity ổn định để không tạo lại prop mỗi
   * lần render; đọc bản mới nhất qua ref.
   */
  const markNotificationsRead = useCallback(() => {
    setReadIds(new Set(notificationsRef.current.map((n) => n.id)));
  }, []);

  /** OPS-35 — đổi tick để effect nạp đơn chạy lại; identity ổn định cho prop `onRetry`. */
  const reloadOrders = useCallback(() => {
    setOrdersReloadTick((tick) => tick + 1);
  }, []);

  const unreadCount = notifications.reduce((acc, n) => acc + (readIds.has(n.id) ? 0 : 1), 0);

  return {
    orders,
    assets,
    activeOrder,
    setActiveOrder,
    handleOrderCompleted,
    handleUpdateOrderStatus,
    notifications,
    unreadCount,
    markNotificationsRead,
    ordersLoading,
    ordersError,
    reloadOrders,
  };
}

/* ============================================================================
 * WARRANTY BRIDGE — component KHÔNG import thẳng `backend/services`
 * (gate `check-import-boundaries`). Hook này là cầu nối đã nằm trong baseline,
 * component chỉ nhận state/action từ đây.
 * ========================================================================== */
export type { CreateWarrantyClaimInput, WarrantyClaim, WarrantyClaimStatus };

export interface WarrantyClaimSubmitState {
  submitting: boolean;
  submit: (input: CreateWarrantyClaimInput) => Promise<WriteResult<WarrantyClaim>>;
}

/** Gửi yêu cầu bảo hành cho đơn của chính khách đang đăng nhập. */
export function useWarrantyClaimSubmit(): WarrantyClaimSubmitState {
  const [submitting, setSubmitting] = useState(false);

  const submit = useCallback(async (input: CreateWarrantyClaimInput) => {
    setSubmitting(true);
    try {
      return await createWarrantyClaim(input);
    } finally {
      setSubmitting(false);
    }
  }, []);

  return { submitting, submit };
}

export interface WorkshopWarrantyClaimsState {
  claims: WarrantyClaim[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

/** Claim thuộc các đơn đã giao cho xưởng `partnerId` (lọc ở service, không lộ xưởng khác). */
export function useWorkshopWarrantyClaims(partnerId: string | null): WorkshopWarrantyClaimsState {
  const [claims, setClaims] = useState<WarrantyClaim[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!partnerId) {
      setClaims([]);
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setClaims(await listWorkshopWarrantyClaims(partnerId));
    } catch (err) {
      setClaims([]);
      setError(err instanceof Error ? err.message : 'Không tải được yêu cầu bảo hành.');
    } finally {
      setLoading(false);
    }
  }, [partnerId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { claims, loading, error, reload };
}

export interface WarrantyClaimUpdateState {
  saving: boolean;
  save: (input: {
    id: string;
    status: WarrantyClaimStatus;
    resolution: string;
  }) => Promise<WriteResult>;
}

/** Cập nhật trạng thái/kết quả xử lý claim (RLS chỉ cho admin/lab). */
export function useWarrantyClaimUpdate(): WarrantyClaimUpdateState {
  const [saving, setSaving] = useState(false);

  const save = useCallback(
    async (input: { id: string; status: WarrantyClaimStatus; resolution: string }) => {
      setSaving(true);
      try {
        return await updateWarrantyClaim(input);
      } finally {
        setSaving(false);
      }
    },
    [],
  );

  return { saving, save };
}

/** Xưởng khách được chọn ở checkout. `workshops === null` = đang tải. */
export function useSelectableWorkshops() {
  const [workshops, setWorkshops] = useState<SelectableWorkshop[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    listSelectableWorkshops()
      .then((list) => alive && setWorkshops(list))
      .catch((err) => {
        console.warn('[checkout]', err);
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  return { workshops, failed };
}

/** Xưởng ghi mã vận đơn; trả chuỗi lỗi, hoặc `null` khi đã lưu. */
export const saveWorkshopShipment = saveMyOrderShipment;

/** Tải tệp in của khách lên bucket private trước khi vào giỏ; lỗi ⇒ ném. */
export const uploadPrintFile = (file: File) => printUploads.upload(file);

/**
 * Tệp 3D của một sản phẩm, dạng liên kết ký ngắn hạn — `null` khi người xem không có quyền.
 * Quyền do DB quyết định: `digital_assets` chỉ trả dòng cho chủ tệp/admin, `get_my_order_files`
 * chỉ trả tệp của đơn đã mua.
 */
export async function getProductModelFile(target: {
  productId?: string;
  storagePath?: string;
}): Promise<{ url: string; name: string } | null> {
  if (isMockMarketplace() || !isSupabaseConfigured) return null;
  const readable = (path?: string | null) => !!path && /\.(stl|obj|3mf|step|stp|iges|igs)$/i.test(path);
  let path = readable(target.storagePath) ? target.storagePath : undefined;
  if (!path && target.productId) {
    const { data, error } = await supabase
      .from('digital_assets')
      .select('storage_path')
      .eq('product_id', target.productId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    path = data?.map((row) => String(row.storage_path)).find(readable);
    if (!path) {
      const owned = await getMyOrderFiles();
      path = owned.find((f) => f.productId === target.productId && readable(f.storagePath))?.storagePath ?? undefined;
    }
  }
  if (!path) return null;
  return { url: await AssetService.createSignedUrl(path), name: path.split('/').pop() as string };
}

/** Mở tệp in bằng liên kết ký ngắn hạn (quyền do storage policy quyết định). */
export async function openPrintFile(path: string, name?: string): Promise<void> {
  // `print/…` = tệp khách tải lên (bucket `print-files`); còn lại là tệp catalog ở `cad-files`.
  window.location.assign(
    path.startsWith('print/') ? await printUploads.createDownloadUrl(path, name) : await AssetService.createSignedUrl(path),
  );
}

export type { CustomerDesignRequest };

export interface MyDesignRequests {
  /** `unavailable` = chế độ demo, không có nguồn dữ liệu thật. */
  status: 'loading' | 'error' | 'ready' | 'unavailable';
  requests: CustomerDesignRequest[];
  /** Lần làm mới gần nhất lỗi; danh sách đang hiện có thể cũ. */
  stale: boolean;
  reload: () => Promise<void>;
  sendReply: (requestId: string, text: string) => Promise<WriteResult>;
}

/** Yêu cầu thiết kế CAD của khách đang đăng nhập, tự làm mới qua realtime. */
export function useMyDesignRequests(): MyDesignRequests {
  const { user, profile, isLoggedIn } = useAuth();
  const mockMode = isMockMarketplace();
  const uid = isLoggedIn ? user?.id ?? null : null;
  // `owner` gắn dữ liệu với tài khoản đã nạp nó: đổi người dùng không lộ danh sách cũ.
  const [data, setData] = useState<{ owner: string; list: CustomerDesignRequest[] | null; failed: boolean } | null>(null);
  const latestLoad = useRef(0);

  const reload = useCallback(async () => {
    if (mockMode || !uid) return;
    const load = ++latestLoad.current;
    const res = await customDesignService.listMyRequests(uid);
    if (load !== latestLoad.current) return;
    setData((prev) => ({
      owner: uid,
      list: res.success ? res.data : prev?.owner === uid ? prev.list : null,
      failed: !res.success,
    }));
  }, [mockMode, uid]);

  useEffect(() => {
    if (mockMode || !uid) return;
    void reload();
    return customDesignService.subscribe(() => void reload());
  }, [mockMode, uid, reload]);

  const sendReply = useCallback(
    async (requestId: string, text: string) => {
      const name = profile?.displayName?.trim() || 'Khách hàng';
      const res = await customDesignService.appendMessage(requestId, {
        id: `msg-${Date.now()}`,
        sender: 'client',
        senderName: name,
        senderInitials: name.slice(0, 2).toUpperCase(),
        time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        text,
      });
      if (res.success) await reload();
      return res;
    },
    [profile?.displayName, reload],
  );

  const mine = data && data.owner === uid ? data : null;
  const status = mockMode ? 'unavailable' : mine?.list ? 'ready' : mine?.failed ? 'error' : 'loading';
  return { status, requests: mine?.list ?? [], stale: Boolean(mine?.list && mine.failed), reload, sendReply };
}
