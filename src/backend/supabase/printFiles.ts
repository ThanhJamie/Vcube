/**
 * Tệp in đã được MÁY CHỦ xác minh (RPC `fn_order_print_files`): admin và xưởng được giao, chỉ đơn
 * đã trả tiền và chưa kết thúc. Lỗi ⇒ không có gì được xác minh (cổng in đóng, fail-closed).
 */
import { supabase } from './client';
import type { Order } from '../../types';
import type { PrintFileVerification } from '../../lib/printFileReadiness';

export interface OrderPrintFile {
  productId: string;
  path: string;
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
  for (const row of (data ?? []) as { order_id: string; product_id: string; storage_path: string }[]) {
    const entry = result.get(row.order_id) ?? { verification: { verifiedCatalogProductIds: [] }, files: [] };
    // Tệp khách tải lên mở cổng theo ĐƯỜNG DẪN đã kiểm; tệp danh mục theo mã sản phẩm.
    if (row.storage_path.startsWith('print/')) ((entry.verification.verifiedPaths ??= []) as string[]).push(row.storage_path);
    else (entry.verification.verifiedCatalogProductIds as string[]).push(row.product_id);
    entry.files.push({ productId: row.product_id, path: row.storage_path });
    result.set(row.order_id, entry);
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
