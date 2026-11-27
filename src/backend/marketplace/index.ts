/**
 * Adapter mock của MarketplacePort (Task M0-02).
 *
 * Chỉ hoạt động khi `VITE_MOCK_MARKETPLACE=true`; nếu live thì ném lỗi TRƯỚC khi chạm storage.
 * State là sessionStorage của tab hiện tại (key `vcube_mock_marketplace_v1`), JSON hỏng/schema
 * lạ thì reseed. Không gọi DB/REST/Storage — mock mode phải 0 request mạng.
 */
import type { DigitalAsset, Product } from '@/types';
import type {
  DemoRole,
  LedgerFilter,
  MarketplaceMockState,
  MockActor,
  MockEntitlement,
  PrintQuoteInput,
  PrintRfqInput,
  QcInput,
  ShipInput,
} from '@/types/marketplaceMock';
import { actorForRole, MOCK_ACTORS } from './mock/fixtures';
import {
  listCustomers as adminListCustomers,
  listDesigners as adminListDesigners,
  promoteToDesigner as adminPromoteToDesigner,
  reviewKyc as adminReviewKyc,
  setNda as adminSetNda,
  updateRoyalty as adminUpdateRoyalty,
} from './mock/adminPeople';
import {
  countAssets as adminCountAssets,
  deleteProduct as adminDeleteProduct,
  listAll as adminListAll,
  publish as adminPublish,
  update as adminUpdate,
} from './mock/adminCatalog';
import {
  advanceStage as adminAdvanceStage,
  assignWorkshop as adminAssignWorkshop,
  confirmPayment as adminConfirmOrderPayment,
  detail as adminOrderDetail,
  latestJob as adminOrderLatestJob,
  listAll as adminOrderListAll,
  queues as adminOrderQueues,
  refund as adminRefundOrder,
  workshops as adminOrderWorkshops,
} from './mock/adminOrders';
import {
  acceptQuote,
  confirmPayment,
  createDigitalOrder,
  createRfq,
  filterLedger,
  listBuyerOrders,
  listDesignerSales,
  listEntitlementsForBuyer,
  loadMockState,
  quote,
  refund,
  resetMockState,
  saveMockState,
  saveQc,
  ship,
  type MockStorage,
  type MutationResult,
} from './mock/store';
import { DEMO_ROLE_LABELS, getDemoRole, isMockMarketplace } from './mode';
import type { CreateDigitalInput, MarketplacePort } from './ports';

/**
 * shortcut: sessionStorage = demo theo từng TAB (mở tab mới thấy seed mới); đa tab đồng bộ
 * cần BroadcastChannel — ngoài phạm vi M0, thêm khi demo cần nhiều tab.
 */
function tabStorage(): MockStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    /* ignore: trình duyệt chặn sessionStorage — chạy in-memory cho tab này */
    return null;
  }
}

let cachedState: MarketplaceMockState | null = null;
let cachedPort: MarketplacePort | null = null;

function currentState(): MarketplaceMockState {
  if (!cachedState) cachedState = loadMockState(tabStorage());
  return cachedState;
}

/**
 * Đọc lại storage trước thao tác admin: designer M2-01 ghi thẳng sessionStorage (shortcut ở
 * `DesignerDashboardView`), nên cache trong module có thể cũ khi đổi vai trò trong cùng tab.
 */
function freshState(): MarketplaceMockState {
  cachedState = loadMockState(tabStorage());
  return cachedState;
}

function commit(next: MarketplaceMockState): MarketplaceMockState {
  cachedState = next;
  saveMockState(next, tabStorage());
  return next;
}

/** Commit state của một reducer admin rồi trả value — tránh lặp 6 lần ở namespace people. */
function commitResult<T>(result: MutationResult<T>): T {
  commit(result.state);
  return result.value;
}

function currentRole(): DemoRole {
  return getDemoRole();
}

/** Lấy actor demo theo vai trò hiện tại; sai vai trò ⇒ lỗi rõ ràng (không âm thầm đổi actor). */
function requireActor(role: DemoRole, action: string): MockActor {
  if (currentRole() !== role) {
    throw new Error(
      `Chỉ vai trò ${DEMO_ROLE_LABELS[role]} mới ${action} trong chế độ demo. Đổi vai trò ở thanh DEMO.`
    );
  }
  return actorForRole(role);
}

function toDigitalAsset(entitlement: MockEntitlement, state: MarketplaceMockState): DigitalAsset {
  const product = state.products.find((item) => item.id === entitlement.productId);
  return {
    id: entitlement.id,
    name: product?.name ?? '[DEMO] Tệp demo',
    designer: product?.designer ?? '[DEMO] Studio demo',
    format: product?.cadFormat ?? 'STL',
    version: entitlement.version,
    license: entitlement.license,
    purchaseDate: entitlement.createdAt,
    downloadsCount: entitlement.downloadsCount,
    maxDownloads: String(entitlement.maxDownloads),
    // Không có tệp thật trong mock — hiển thị gạch, không bịa dung lượng.
    fileSize: '—',
    image: product?.images[0] ?? '',
  };
}

function findOwnedEntitlement(
  state: MarketplaceMockState,
  buyerId: string,
  assetId: string
): MockEntitlement | undefined {
  return listEntitlementsForBuyer(state, buyerId).find(
    (item) => item.id === assetId || item.assetId === assetId
  );
}

function createMockPort(): MarketplacePort {
  return {
    catalog: {
      listPublished: async () =>
        currentState().products.filter((product) => product.status === 'published'),
      get: async (id) =>
        currentState().products.find(
          (product) => product.id === id && product.status === 'published'
        ) ?? null,
    },
    orders: {
      createDigital: async (input: CreateDigitalInput) => {
        const buyer = requireActor('buyer', 'đặt đơn demo');
        const result = createDigitalOrder(
          currentState(),
          { ...input, buyerId: buyer.id },
          new Date().toISOString()
        );
        commit(result.state);
        return result.value;
      },
      confirmPayment: async (orderId: string) => {
        const result = confirmPayment(currentState(), orderId, new Date().toISOString());
        commit(result.state);
        return result.value;
      },
      refund: async (orderId: string, reason: string) => {
        const result = refund(currentState(), orderId, reason, new Date().toISOString());
        commit(result.state);
        return result.value;
      },
      listBuyerOrders: async () => {
        const state = currentState();
        if (currentRole() === 'admin') return [...state.orders];
        if (currentRole() !== 'buyer') return [];
        return listBuyerOrders(state, actorForRole('buyer').id);
      },
    },
    digital: {
      listEntitlements: async () => {
        const state = currentState();
        const role = currentRole();
        if (role !== 'buyer' && role !== 'admin') return [];
        return listEntitlementsForBuyer(state, actorForRole('buyer').id).map((item) =>
          toDigitalAsset(item, state)
        );
      },
      signDownload: async (assetId: string) => {
        const buyer = requireActor('buyer', 'tải tệp demo');
        const state = currentState();
        const entitlement = findOwnedEntitlement(state, buyer.id, assetId);
        if (!entitlement) throw new Error('Không tìm thấy quyền tải demo cho tài khoản này.');
        if (entitlement.revokedAt) {
          throw new Error('Quyền tải demo đã bị thu hồi (đơn đã hoàn tiền) — không tải được.');
        }
        if (entitlement.downloadsCount >= entitlement.maxDownloads) {
          throw new Error('Đã hết lượt tải của bản demo này.');
        }
        const updated: MockEntitlement = {
          ...entitlement,
          downloadsCount: entitlement.downloadsCount + 1,
        };
        commit({
          ...state,
          entitlements: state.entitlements.map((item) =>
            item.id === entitlement.id ? updated : item
          ),
        });
        const text = [
          '[DEMO] Giấy phép tải tệp mẫu — KHÔNG phải tệp CAD thật.',
          `Mã quyền: ${entitlement.id}`,
          `Giấy phép: ${entitlement.license} · Phiên bản: ${entitlement.version}`,
          `Lượt tải: ${updated.downloadsCount}/${entitlement.maxDownloads}`,
        ].join('\n');
        return {
          url: `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`,
          expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        };
      },
    },
    designer: {
      listOwnProducts: async (designerId: string) =>
        currentState().products.filter((product) => product.designerId === designerId),
      sales: async (designerId: string) => listDesignerSales(currentState(), designerId),
    },
    print: {
      createRfq: async (input: PrintRfqInput) => {
        const buyer = requireActor('buyer', 'gửi yêu cầu báo giá demo');
        const result = createRfq(
          currentState(),
          { ...input, buyerId: buyer.id },
          new Date().toISOString()
        );
        commit(result.state);
        return result.value;
      },
      quote: async (rfqId: string, input: PrintQuoteInput) => {
        requireActor('workshop', 'báo giá demo');
        const ownsWorkshop = MOCK_ACTORS.some(
          (actor) => actor.role === 'workshop' && actor.id === input.workshopId
        );
        if (!ownsWorkshop) {
          throw new Error(`workshopId demo không hợp lệ: ${input.workshopId}`);
        }
        const result = quote(currentState(), rfqId, input, new Date().toISOString());
        commit(result.state);
        return result.value;
      },
      acceptQuote: async (rfqId: string, quoteId: string) => {
        const result = acceptQuote(currentState(), rfqId, quoteId, new Date().toISOString());
        commit(result.state);
      },
      listJobs: async (workshopId: string) =>
        currentState().jobs.filter((job) => job.workshopId === workshopId),
      saveQc: async (jobId: string, input: QcInput) => {
        const result = saveQc(currentState(), jobId, input, new Date().toISOString());
        commit(result.state);
        return result.value;
      },
      ship: async (jobId: string, input: ShipInput) => {
        const result = ship(currentState(), jobId, input, new Date().toISOString());
        commit(result.state);
        return result.value;
      },
    },
    finance: {
      ledger: async (filter?: LedgerFilter) => filterLedger(currentState().ledger, filter),
    },
    admin: {
      catalog: {
        listAll: async () => adminListAll(freshState(), currentRole()),
        update: async (product: Product) => {
          const result = adminUpdate(freshState(), currentRole(), product);
          commit(result.state);
          return result.value;
        },
        publish: async (productId: string, patch?: Product) => {
          const result = adminPublish(freshState(), currentRole(), productId, patch);
          commit(result.state);
          return result.value;
        },
        delete: async (productId: string) => {
          const result = adminDeleteProduct(freshState(), currentRole(), productId);
          commit(result.state);
          return result.value;
        },
        countAssets: async (productId: string) => adminCountAssets(freshState(), productId),
      },
      people: {
        listDesigners: async () =>
          commitResult(adminListDesigners(freshState(), currentRole())),
        updateRoyalty: async (designerId: string, royaltyPercent: number) =>
          commitResult(
            adminUpdateRoyalty(freshState(), currentRole(), designerId, royaltyPercent)
          ),
        listCustomers: async () =>
          commitResult(adminListCustomers(freshState(), currentRole())),
        reviewKyc: async (uid: string, status: 'verified' | 'rejected', notes?: string) => {
          commitResult(adminReviewKyc(freshState(), currentRole(), uid, status, notes));
          return { success: true };
        },
        setNda: async (customerProfileId: string, signed: boolean) =>
          commitResult(
            adminSetNda(
              freshState(),
              currentRole(),
              customerProfileId,
              signed,
              new Date().toISOString()
            )
          ),
        promoteToDesigner: async (uid: string) => {
          commitResult(
            adminPromoteToDesigner(freshState(), currentRole(), uid, new Date().toISOString())
          );
          return { ok: true };
        },
      },
      orders: {
        listAll: async () => adminOrderListAll(freshState(), currentRole()),
        queues: async () =>
          adminOrderQueues(freshState(), currentRole(), new Date().toISOString()),
        confirmPayment: async (orderId: string) =>
          commitResult(
            adminConfirmOrderPayment(freshState(), currentRole(), orderId, new Date().toISOString())
          ),
        refund: async (orderId: string, reason: string) =>
          commitResult(
            adminRefundOrder(
              freshState(),
              currentRole(),
              orderId,
              reason,
              new Date().toISOString()
            )
          ),
        assignWorkshop: async (orderId: string, workshopId: string) =>
          commitResult(
            adminAssignWorkshop(freshState(), currentRole(), orderId, workshopId)
          ),
        advanceStage: async (orderId: string, stageIndex: number) =>
          commitResult(
            adminAdvanceStage(
              freshState(),
              currentRole(),
              orderId,
              stageIndex,
              new Date().toISOString()
            )
          ),
        detail: async (orderId: string) =>
          adminOrderDetail(freshState(), currentRole(), orderId),
        latestJob: async (orderId: string) =>
          adminOrderLatestJob(freshState(), currentRole(), orderId),
        workshops: async () => adminOrderWorkshops(currentRole()),
      },
    },
    reset: () => {
      cachedState = resetMockState(tabStorage());
    },
  };
}

/**
 * Singleton adapter. Live mode ném lỗi rõ ràng TRƯỚC khi đọc sessionStorage/mock data.
 * `advanceStage`/`postLedger` là reducer nội bộ của store, không nằm trong port M0.
 */
export function getMarketplace(): MarketplacePort {
  if (!isMockMarketplace()) {
    throw new Error(
      'Marketplace mock chưa bật: đặt VITE_MOCK_MARKETPLACE=true để dùng dữ liệu demo.'
    );
  }
  if (!cachedPort) cachedPort = createMockPort();
  return cachedPort;
}

/** Danh sách trạm in demo cho Select phân bổ ở `Group5ProductionPanel` (M4-01). */
export { MOCK_WORKSHOP_OPTIONS } from './mock/adminOrders';
