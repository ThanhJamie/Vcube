/** Luật thuần cho dòng giỏ in từ tệp khách tự tải lên ở /quote. */
import { checkPrintUploadFile, type PrintFileRef } from '../../lib/printFileReadiness';
import type { CartItem } from '../../types';

/** Dòng báo giá tệp tự tải (id do `QuoteSummaryPanel` sinh). */
export const isQuoteUploadLine = (item: Pick<CartItem, 'id'>) => item.id.startsWith('custom-quote-');

/**
 * Kích thước ghi trên đơn. Tệp tải lên là tệp GỐC, nên khi khách đổi tỉ lệ/đơn vị phải ghi rõ
 * để xưởng không in sai cỡ so với giá đã tính.
 */
export function printSizeText(dims: { x: number; y: number; z: number }, scale: number): string {
  const size = [dims.x, dims.y, dims.z].map((v) => (v * scale).toFixed(1)).join(' x ');
  return Math.abs(scale - 1) < 1e-9 ? `${size} mm` : `${size} mm (in ở ${+(scale * 100).toFixed(1)}% so với tệp gốc)`;
}

export type PrintAttachResult =
  | { kind: 'ready'; item: CartItem }
  | { kind: 'login' }
  | { kind: 'error'; message: string };

/** Chỉ trả dòng giỏ khi tệp đã nằm trên kho. */
export async function attachPrintFile(
  item: CartItem,
  file: File | undefined,
  isLoggedIn: boolean,
  upload: (file: File) => Promise<PrintFileRef>,
): Promise<PrintAttachResult> {
  if (!file) return { kind: 'error', message: 'Không còn tệp gốc trong phiên này. Hãy chọn lại tệp rồi thêm vào giỏ.' };
  const problem = checkPrintUploadFile(file);
  if (problem) return { kind: 'error', message: problem };
  if (!isLoggedIn) return { kind: 'login' };
  try {
    return { kind: 'ready', item: { ...item, printFile: await upload(file) } };
  } catch (err) {
    return { kind: 'error', message: err instanceof Error ? err.message : 'Không tải được tệp in lên máy chủ.' };
  }
}

/** Lý do giỏ chưa đặt được đơn vì tệp in; `null` = không vướng. */
export function checkoutPrintFileProblem(
  cart: Pick<CartItem, 'id' | 'name' | 'printFile'>[],
  userId: string | null | undefined,
): string | null {
  for (const item of cart) {
    if (item.printFile?.source === 'custom_upload') {
      if (!userId) return 'Giỏ có tệp in bạn tải lên. Hãy đăng nhập đúng tài khoản đã tải tệp để đặt đơn.';
      if (item.printFile.path?.split('/')[1] !== userId) {
        return `Tệp in của “${item.name}” được tải bằng tài khoản khác. Hãy đăng nhập lại tài khoản đó, hoặc xoá dòng này và thêm lại từ trang Báo giá.`;
      }
    } else if (isQuoteUploadLine(item)) {
      return `“${item.name}” chưa có tệp in trên hệ thống (được thêm trước đây). Hãy xoá dòng này và thêm lại từ trang Báo giá.`;
    }
  }
  return null;
}
