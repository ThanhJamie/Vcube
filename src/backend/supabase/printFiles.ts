/**
 * Tệp in đã được MÁY CHỦ xác minh (RPC `fn_order_print_files`): admin và xưởng được giao, chỉ đơn
 * đã trả tiền và chưa kết thúc. Lỗi ⇒ không có gì được xác minh (cổng in đóng, fail-closed).
 *
 * Hai loại dòng: catalog (`product_id`, bucket `cad-files`) và tệp khách tải lên
 * (`product_id = null`, bucket `print-files`, path dưới thư mục của CHỦ ĐƠN).
 */
import { supabase } from './client';
import type { Order } from '../../types';
import type { PrintFileVerification } from '../../lib/printFileReadiness';

export interface OrderPrintFile {
  /** `null` = tệp khách tải lên. */
  productId: string | null;
  path: string;
  /** Bucket cần dùng khi tạo signed URL. */
  bucket: 'cad-files' | 'print-files';
}

export interface OrderPrintFiles {
  verification: PrintFileVerification;
  files: OrderPrintFile[];
}

export async function getOrderPrintFiles(orderIds: string[]): Promise<Map<string, OrderPrintFiles>> {
  const result = new Map<string, OrderPrintFiles>();
  if (orderIds.length === 0) return result;
  const { data, error } = await supabase.rpc('fn_order_print_files', { p_order_ids: orderIds });
  if (error) {
    console.warn('[print-files]', error.message);
    return result;
  }
  for (const row of (data ?? []) as { order_id: string; product_id: string | null; storage_path: string }[]) {
    let entry = result.get(row.order_id);
    if (!entry) {
      entry = { verification: { verifiedCatalogProductIds: [], verifiedPaths: [] }, files: [] };
      result.set(row.order_id, entry);
    }
    const uploaded = row.product_id === null;
    (uploaded
      ? (entry.verification.verifiedPaths as string[])
      : (entry.verification.verifiedCatalogProductIds as string[])
    ).push(uploaded ? row.storage_path : (row.product_id as string));
    entry.files.push({ productId: row.product_id, path: row.storage_path, bucket: uploaded ? 'print-files' : 'cad-files' });
  }
  return result;
}

/** Gắn kết quả xác minh vào đơn đang chạy đã trả tiền, để màn admin dùng đúng cổng in. */
export async function attachPrintVerification(orders: Order[]): Promise<Order[]> {
  const ids = orders
    .filter((o) => o.payment?.status === 'paid' && o.status !== 'completed' && o.status !== 'cancelled')
    .map((o) => o.id);
  const found = await getOrderPrintFiles(ids);
  return orders.map((o) => (found.has(o.id) ? { ...o, printVerification: found.get(o.id)!.verification } : o));
}
