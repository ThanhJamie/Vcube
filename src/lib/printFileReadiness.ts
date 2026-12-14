/**
 * printFileReadiness — CỔNG TỆP IN dùng chung cho Xưởng In, admin Kanban và tầng ghi trạng thái. *
 * VÌ SAO Ở `src/lib/`
 * -------------------
 * Module THUẦN (không React/DB) để frontend (lab, admin) và backend service dùng CÙNG một luật.
 *
 * LUẬT (V1 — `docs/po/V1-PRIVATE-PRINT-FILES.md`):
 *   - Tệp in nằm ở bucket private; đơn chỉ lưu THAM CHIẾU, không lưu signed URL.
 *   - `path` / `productId` / `verifiedAt` trong `orders.items[].printFile` là dữ liệu client có
 *     thể khai ⇒ **chuỗi path khác rỗng KHÔNG chứng minh object tồn tại** và **không mở cổng in**.
 *   - Cổng chỉ mở cho một dòng khi có kết quả XÁC MINH PHÍA MÁY CHỦ (object tồn tại + role được
 *     tải) cho đúng nguồn: `custom_upload` ⇒ key là path; `catalog_product` ⇒ key là productId.
 *   - Chưa có kết quả xác minh ⇒ fail-closed (chỉ được "Nhận việc để kiểm hồ sơ").
 *   - Dòng `type='digital'` (mua tệp số) KHÔNG phải việc in ⇒ không chặn cổng in.
 *
 * `verifiedAt` bị BỎ QUA có chủ đích: đó là dấu của lần kiểm trước, không thay lần kiểm hiện tại.
 */

/** V1 — ref tệp in private; `path`/`productId`/`verifiedAt` KHÔNG phải bằng chứng mở cổng in. */
export interface PrintFileRef {
  /** Thiếu `source` = ref cũ/không rõ nguồn ⇒ bị coi là CHƯA xác minh. */
  source?: 'custom_upload' | 'catalog_product' | null;
  /** Bucket `print-files`, dạng `print/<owner_uid>/<draft_id>/<uuid>.<ext>`. */
  path?: string | null;
  /** Nguồn catalog (chỉ khi `source='catalog_product'`). */
  productId?: string | null;
  name?: string | null;
  sizeBytes?: number | null;
  contentType?: string | null;
  checksum?: string | null;
  verifiedAt?: string | null;
}

/** Bucket private cho tệp khách tải lên. */
export const PRINT_FILE_BUCKET = 'print-files';
/** Tiền tố path bắt buộc: `print/<owner_uid>/<draft_id>/<uuid>.<ext>`. */
export const PRINT_FILE_PATH_PREFIX = 'print/';

/** Đuôi tệp và giới hạn của bucket `print-files` (hợp đồng V1a). */
export const PRINT_UPLOAD_EXTENSIONS = ['stl', 'step', 'stp', '3mf', 'obj', 'zip'] as const;
export const MAX_PRINT_UPLOAD_BYTES = 50 * 1024 * 1024;

/** Đuôi chữ thường; `''` nếu tên không có đuôi. */
export const printFileExtension = (name: string): string => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? '';

/** Lý do tiếng Việt khiến tệp không tải lên được; `null` = được. Kiểm TRƯỚC khi đọc byte nào. */
export function checkPrintUploadFile(file: { name: string; size: number }): string | null {
  if (!(PRINT_UPLOAD_EXTENSIONS as readonly string[]).includes(printFileExtension(file.name))) {
    return `Chưa đặt in được định dạng này. Hãy dùng tệp ${PRINT_UPLOAD_EXTENSIONS.join(', ').toUpperCase()}.`;
  }
  if (file.size <= 0) return 'Tệp rỗng nên không thể gửi đi in.';
  if (file.size > MAX_PRINT_UPLOAD_BYTES) {
    return `Tệp lớn hơn ${MAX_PRINT_UPLOAD_BYTES / 1024 / 1024} MB nên chưa đặt in được. Hãy giảm số tam giác hoặc nén thành ZIP rồi chọn lại.`;
  }
  return null;
}

/**
 * Path được hiện nút tải cho một dòng: tệp khách tải lên ⇒ path của chính dòng đó (quyền đọc do
 * Storage quyết định khi bấm); còn lại ⇒ chỉ tệp máy chủ đã xác minh. Không mở cổng in.
 */
export function printFileDownloadPaths(
  item: PrintFileItemLike,
  serverFiles: readonly { productId: string; path: string }[] = [],
): string[] {
  if (item.printFile?.source === 'custom_upload') {
    const path = normalizePrintFilePath(item.printFile.path ?? null);
    return path ? [path] : [];
  }
  return serverFiles.filter((f) => f.productId === item.productId).map((f) => f.path);
}

/** Nấc bắt đầu sản xuất trong pipeline 8 nấc (0 = chờ thanh toán … 3 = đang in). */
export const PRINTING_STAGE_INDEX = 3;

const PRINT_PATH_PATTERN = /^print\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/;

/** Dòng hàng tối thiểu để chấm cổng in (structural, không import type của Order). */
export interface PrintFileItemLike {
  id?: string | null;
  name?: string | null;
  type?: string | null;
  productId?: string | null;
  printFile?: PrintFileRef | null;
}

/**
 * Kết quả xác minh của MÁY CHỦ cho một đơn (do service/Storage trả về, không đọc từ JSONB).
 * `verifiedPaths` = path custom đã kiểm object + quyền; `verifiedCatalogProductIds` = product
 * catalog đã resolve được tệp nguồn tải được. Rỗng/không truyền ⇒ chưa xác minh gì.
 */
export interface PrintFileVerification {
  verifiedPaths?: Iterable<string>;
  verifiedCatalogProductIds?: Iterable<string>;
}

export type PrintFileItemState =
  | 'ready'
  | 'missing'
  | 'invalid'
  | 'unverified'
  | 'catalog_unresolved';

export interface PrintFileItemReadiness {
  itemId: string | null;
  itemName: string;
  state: PrintFileItemState;
  ready: boolean;
  /** Lý do tiếng Việt khi chưa sẵn sàng; `null` khi đã sẵn sàng. */
  reason: string | null;
}

export interface PrintFileGate {
  /** `false` = đơn không có dòng cần in (digital-only hoặc chưa có dòng hàng). */
  applicable: boolean;
  ready: boolean;
  /** Lý do cấp đơn khi cổng đóng; `null` khi mở. */
  reason: string | null;
  /** Chỉ các dòng CẦN IN. */
  items: PrintFileItemReadiness[];
  blocked: PrintFileItemReadiness[];
}

/** `type='digital'` = mua tệp số, không đưa vào hàng đợi in. Thiếu type ⇒ coi là cần in. */
export function isPrintWorkItem(item: PrintFileItemLike): boolean {
  return item?.type !== 'digital';
}

/**
 * Chuẩn hoá path tệp in. Trả `null` nếu sai scheme để không bao giờ dùng path lạ làm bằng chứng.
 * Chặn `..`, `\`, path tuyệt đối và path không đúng `print/<uid>/<draft>/<file>`.
 */
export function normalizePrintFilePath(path: string | null | undefined): string | null {
  if (typeof path !== 'string') return null;
  const value = path.trim();
  if (value.length === 0 || value.includes('\\') || value.includes('..')) return null;
  if (!value.startsWith(PRINT_FILE_PATH_PREFIX)) return null;
  const segments = value.slice(PRINT_FILE_PATH_PREFIX.length).split('/');
  if (segments.length !== 3) return null;
  if (segments.some((part) => part.length === 0 || part === '.' || part === '..')) return null;
  return PRINT_PATH_PATTERN.test(value) ? value : null;
}

const verifiedPathSet = (verification?: PrintFileVerification): Set<string> =>
  new Set(verification?.verifiedPaths ?? []);
const verifiedCatalogSet = (verification?: PrintFileVerification): Set<string> =>
  new Set(verification?.verifiedCatalogProductIds ?? []);

const notReady = (
  item: PrintFileItemLike,
  state: PrintFileItemState,
  reason: string,
): PrintFileItemReadiness => ({
  itemId: item.id ?? null,
  itemName: (item.name ?? '').trim() || 'Dòng hàng',
  state,
  ready: false,
  reason,
});

/**
 * Chấm MỘT dòng. Chỉ `verification` (kết quả máy chủ) mới mở cổng; `ref.verifiedAt` bị bỏ qua.
 */
export function evaluatePrintFile(
  item: PrintFileItemLike,
  verification?: PrintFileVerification,
): PrintFileItemReadiness {
  const ref = item.printFile;
  // Dòng catalog không lưu tham chiếu tệp: máy chủ xác minh theo productId là đủ.
  if (!ref && item.productId && verifiedCatalogSet(verification).has(item.productId)) {
    return { itemId: item.id ?? null, itemName: (item.name ?? '').trim() || 'Dòng hàng', state: 'ready', ready: true, reason: null };
  }
  if (!ref || typeof ref !== 'object') {
    return notReady(item, 'missing', 'chưa có tệp in cho dòng hàng này');
  }

  if (ref.source === 'catalog_product') {
    const productId = typeof ref.productId === 'string' ? ref.productId.trim() : '';
    if (!productId) {
      return notReady(item, 'invalid', 'thiếu mã sản phẩm catalog nên không resolve được tệp in');
    }
    if (verifiedCatalogSet(verification).has(productId)) {
      return {
        itemId: item.id ?? null,
        itemName: (item.name ?? '').trim() || 'Dòng hàng',
        state: 'ready',
        ready: true,
        reason: null,
      };
    }
    return notReady(
      item,
      'catalog_unresolved',
      'chưa xác minh được tệp in nguồn của sản phẩm catalog (có productId không đủ)',
    );
  }

  if (ref.source === 'custom_upload') {
    const path = normalizePrintFilePath(ref.path ?? null);
    if (!path) {
      return notReady(item, 'invalid', 'đường dẫn tệp in không đúng chuẩn print/<uid>/<draft>/<file>');
    }
    if (verifiedPathSet(verification).has(path)) {
      return {
        itemId: item.id ?? null,
        itemName: (item.name ?? '').trim() || 'Dòng hàng',
        state: 'ready',
        ready: true,
        reason: null,
      };
    }
    return notReady(item, 'unverified', 'tệp in chưa được máy chủ xác minh (object/quyền tải)');
  }

  // Ref cũ hoặc không rõ nguồn: path (nếu có) không phải bằng chứng.
  return notReady(
    item,
    ref.path ? 'unverified' : 'missing',
    'thiếu nguồn tệp in (custom_upload/catalog_product) — chuỗi path không phải bằng chứng',
  );
}

/** Cổng in của CẢ đơn: chỉ mở khi mọi dòng cần in đều có xác minh máy chủ. */
export function evaluatePrintFileGate(
  items: readonly PrintFileItemLike[],
  verification?: PrintFileVerification,
): PrintFileGate {
  const printable = items.filter(isPrintWorkItem);
  if (printable.length === 0) {
    if (items.length === 0) {
      return {
        applicable: false,
        ready: false,
        reason: 'đơn chưa lưu dòng hàng nào nên không có tệp in để kiểm',
        items: [],
        blocked: [],
      };
    }
    return { applicable: false, ready: true, reason: null, items: [], blocked: [] };
  }

  const results = printable.map((item) => evaluatePrintFile(item, verification));
  const blocked = results.filter((row) => !row.ready);
  return {
    applicable: true,
    ready: blocked.length === 0,
    reason:
      blocked.length === 0
        ? null
        : `thiếu tệp in hợp lệ cho ${blocked.length}/${results.length} dòng (${blocked[0].itemName}: ${blocked[0].reason})`,
    items: results,
    blocked,
  };
}

/** Hai field UI Kanban/queue cần để khóa nấc sản xuất (một nguồn luật, không tự suy lại). */
export function printFileGateFields(
  items: readonly PrintFileItemLike[],
  verification?: PrintFileVerification,
): { printFilesReady: boolean; printFileBlockReason: string | null } {
  const gate = evaluatePrintFileGate(items, verification);
  return {
    printFilesReady: gate.ready,
    printFileBlockReason: gate.ready
      ? null
      : `Chưa xác minh được tệp in: ${formatPrintFileGateReason(gate)}`,
  };
}

/** Một câu tiếng Việt dùng cho toast/tooltip; `null` khi cổng mở. */
export function formatPrintFileGateReason(gate: PrintFileGate): string | null {
  if (gate.ready) return null;
  if (gate.reason) return gate.reason;
  return 'chưa xác minh được tệp in';
}

/** Cổng tệp in chỉ áp cho BƯỚC VÀO sản xuất; đơn đã ở nấc in không bị chặn lại. */
export function printFileGateAppliesTo(stage: number | null | undefined): boolean {
  return (stage ?? 0) < PRINTING_STAGE_INDEX;
}

/** Chặn bước nhảy TỪ trước sản xuất SANG nấc in khi cổng đóng. */
export function blocksEnteringPrinting(
  currentStage: number | null,
  targetStage: number,
  gate: PrintFileGate,
): boolean {
  return printFileGateAppliesTo(currentStage) && targetStage >= PRINTING_STAGE_INDEX && !gate.ready;
}
