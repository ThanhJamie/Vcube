/**
 * Quyền tải file demo (Task M1-03).
 *
 * 100% thuần: không UI, không DB, không đọc/ghi trình duyệt, không clock — state + `now` được
 * bơm từ ngoài. Đây là cổng kiểm tra DUY NHẤT cho thư viện/tải tệp của mock:
 * - list chỉ trả quyền của ĐÚNG buyer và còn hiệu lực (bỏ quyền đã thu hồi/hoàn tiền hoặc đơn chưa thanh toán);
 * - tải phải đúng chủ, chưa thu hồi, còn lượt; mỗi lần ký +1 lượt;
 * - "tệp" tải về là giấy phép text `DEMO-LICENSE.txt`, KHÔNG phải CAD thật.
 *
 * Lưu ý: adapter port M0 (`marketplace/index.ts`) có bản inline tương đương cho UI; module này
 * là nguồn dùng bởi deliveryService mock + test thuần (M1-03 không sở hữu `index.ts`).
 */
import type { MarketplaceMockState, MockEntitlement } from '@/types/marketplaceMock';

/** Tên tệp demo trả cho trình duyệt — một nguồn duy nhất cho view + test. */
export const DEMO_LICENSE_FILE_NAME = 'DEMO-LICENSE.txt';
/** Hiệu lực "liên kết" demo; data URL không hết hạn thật, chỉ để UI khớp luồng live. */
export const DEMO_DOWNLOAD_TTL_MS = 5 * 60 * 1000;

export type MockEntitlementErrorCode =
  | 'not-found'
  | 'not-owner'
  | 'revoked'
  | 'unpaid'
  | 'download-limit';

/** Lỗi quyền tải demo có mã — UI/test phân biệt được, không dựa vào chuỗi message. */
export class MockEntitlementError extends Error {
  readonly code: MockEntitlementErrorCode;

  constructor(code: MockEntitlementErrorCode, message: string) {
    super(message);
    this.name = 'MockEntitlementError';
    this.code = code;
  }
}

export interface MockSignedDownload {
  url: string;
  fileName: string;
  expiresAt: string;
}

export interface MockSignResult {
  state: MarketplaceMockState;
  value: MockSignedDownload;
}

/** Thông điệp giống nhau cho `not-found`/`not-owner` — không xác nhận tài sản của người khác. */
const NOT_OWNED_MESSAGE = 'Không tìm thấy quyền tải demo cho tài khoản này.';

const cleanId = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Trạng thái hiệu lực của quyền tải, suy từ chính entitlement + đơn gắn kèm. */
type EntitlementValidity = 'valid' | 'revoked' | 'unpaid';

/**
 * Quyền chỉ có hiệu lực khi đơn gắn kèm ĐÃ thanh toán và chưa huỷ/hoàn tiền.
 * State mock ghép tay (không có đơn) vẫn coi là hợp lệ — quyền tồn tại độc lập ở đó.
 */
function validityOf(state: MarketplaceMockState, entitlement: MockEntitlement): EntitlementValidity {
  if (entitlement.revokedAt !== null) return 'revoked';
  const order = state.orders.find((item) => item.id === entitlement.orderId);
  if (!order) return 'valid';
  if (order.payment.status === 'refunded' || order.status === 'cancelled') return 'revoked';
  return order.payment.isPaid === true ? 'valid' : 'unpaid';
}

function findEntitlement(state: MarketplaceMockState, assetId: string): MockEntitlement | undefined {
  const id = cleanId(assetId);
  if (!id) return undefined;
  return state.entitlements.find((item) => item.id === id || item.assetId === id);
}

/** Quyền còn hiệu lực của đúng buyer — buyer khác/rỗng ⇒ mảng rỗng, không lộ quyền người khác. */
export function listBuyerEntitlements(
  state: MarketplaceMockState,
  buyerId: string
): MockEntitlement[] {
  const owner = cleanId(buyerId);
  if (!owner) return [];
  return state.entitlements.filter(
    (item) => item.buyerId === owner && validityOf(state, item) === 'valid'
  );
}

/**
 * Lấy quyền ĐÚNG chủ. Sai chủ trả mã `not-owner` nhưng thông điệp như `not-found`
 * để UI không xác nhận tài sản của người khác tồn tại.
 */
export function getOwnedEntitlement(
  state: MarketplaceMockState,
  buyerId: string,
  assetId: string
): MockEntitlement {
  const entitlement = findEntitlement(state, assetId);
  if (!entitlement) throw new MockEntitlementError('not-found', NOT_OWNED_MESSAGE);
  const owner = cleanId(buyerId);
  if (!owner || entitlement.buyerId !== owner) {
    throw new MockEntitlementError('not-owner', NOT_OWNED_MESSAGE);
  }
  return entitlement;
}

/** Ném lỗi khi đơn chưa thanh toán/quyền đã thu hồi hoặc quyền đã hết lượt tải. */
export function assertDownloadable(
  state: MarketplaceMockState,
  entitlement: MockEntitlement
): void {
  const validity = validityOf(state, entitlement);
  if (validity === 'revoked') {
    throw new MockEntitlementError(
      'revoked',
      'Quyền tải demo đã bị thu hồi (đơn đã huỷ/hoàn tiền) — không tải được.'
    );
  }
  if (validity === 'unpaid') {
    throw new MockEntitlementError(
      'unpaid',
      'Đơn demo chưa được xác nhận thanh toán — chưa cấp được tệp.'
    );
  }
  if (!Number.isInteger(entitlement.maxDownloads) || entitlement.maxDownloads < 1) {
    throw new MockEntitlementError('download-limit', 'Bản demo không có lượt tải nào.');
  }
  if (entitlement.downloadsCount >= entitlement.maxDownloads) {
    throw new MockEntitlementError(
      'download-limit',
      `Đã hết ${entitlement.maxDownloads} lượt tải của bản demo này.`
    );
  }
}

/**
 * "Ký" một lượt tải demo: kiểm chủ/thu hồi/lượt, +1 `downloadsCount`, trả data URL giấy phép.
 * Thuần + deterministic: cùng state + cùng `now` ⇒ cùng URL (không timestamp/random trong nội dung).
 */
export function signDownload(
  state: MarketplaceMockState,
  buyerId: string,
  assetId: string,
  now: string
): MockSignResult {
  const entitlement = getOwnedEntitlement(state, buyerId, assetId);
  assertDownloadable(state, entitlement);
  const nowMs = Date.parse(now);
  if (!Number.isFinite(nowMs)) throw new Error('Thời điểm ký tải demo không hợp lệ.');

  const downloadsCount = entitlement.downloadsCount + 1;
  const text = [
    '[DEMO] Giấy phép tải tệp mẫu — KHÔNG phải tệp CAD thật.',
    `Mã quyền: ${entitlement.id}`,
    `Giấy phép: ${entitlement.license} · Phiên bản: ${entitlement.version}`,
    `Lượt tải: ${downloadsCount}/${entitlement.maxDownloads}`,
  ].join('\n');

  return {
    state: {
      ...state,
      entitlements: state.entitlements.map((item) =>
        item.id === entitlement.id ? { ...item, downloadsCount } : item
      ),
    },
    value: {
      url: `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`,
      fileName: DEMO_LICENSE_FILE_NAME,
      expiresAt: new Date(nowMs + DEMO_DOWNLOAD_TTL_MS).toISOString(),
    },
  };
}
