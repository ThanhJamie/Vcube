/**
 * orderStatus — ghi nấc sản xuất của admin (`orders.status` + `status_stage_index`).
 *
 * Tách khỏi `database.ts` (đang ở trần `guard-max-lines`) đồng thời đặt CỔNG TỆP IN của V1
 * ngay trên đường ghi: chỉ cho BƯỚC VÀO nấc sản xuất khi máy chủ đã xác minh tệp in.
 *
 * Luật dùng chung: `src/lib/printFileReadiness.ts`. DB-level enforcement tuyệt đối cần
 * RPC/trigger (chưa áp migration) và được ghi là BLOCKED_RUNTIME trong docs/po.
 */
import { supabase } from './client';
import { getOrderPrintFiles } from './printFiles';
export { attachPrintVerification } from './printFiles';
import { ok, fail, type WriteResult } from '../lib/result';
import {
  evaluatePrintFileGate,
  formatPrintFileGateReason,
  PRINTING_STAGE_INDEX,
  type PrintFileItemLike,
} from '../../lib/printFileReadiness';

/**
 * `null` = được phép ghi; có giá trị = lỗi hiển thị nguyên văn.
 * Không tin tham số client: nấc hiện tại + `items` đọc từ DB.
 */
async function printFileStageGuard(
  orderId: string,
  targetStage: number,
): Promise<WriteResult<void> | null> {
  if (targetStage < PRINTING_STAGE_INDEX) return null;

  const { data, error } = await supabase
    .from('orders')
    .select('items,status_stage_index')
    .eq('id', orderId)
    .maybeSingle();
  if (error) return fail(`Không đọc được hồ sơ đơn để kiểm tệp in: ${error.message}`);
  if (!data) return fail('Không tìm thấy đơn — chưa có thay đổi nào được lưu.');

  const row = data as unknown as Record<string, unknown>;
  const currentStage = typeof row.status_stage_index === 'number' ? row.status_stage_index : 0;
  // Đã ở trong sản xuất rồi thì không áp lại cổng "bước vào" cho cập nhật tiến độ.
  if (currentStage >= PRINTING_STAGE_INDEX) return null;

  const gate = evaluatePrintFileGate(
    Array.isArray(row.items) ? (row.items as PrintFileItemLike[]) : [],
    (await getOrderPrintFiles([orderId])).get(orderId)?.verification,
  );
  if (gate.ready) return null;
  return fail(
    `Chưa bắt đầu in được: ${formatPrintFileGateReason(gate)}. Chỉ được nhận việc/kiểm hồ sơ.`,
  );
}

export async function updateOrderStatus(
  orderId: string,
  statusStageIndex: number,
  status: string,
  notes?: string,
): Promise<WriteResult> {
  try {
    const printFileBlock = await printFileStageGuard(orderId, statusStageIndex);
    if (printFileBlock) return printFileBlock;

    const updateData: Record<string, unknown> = {
      status,
      status_stage_index: statusStageIndex,
      updated_at: new Date().toISOString(),
    };
    if (notes) {
      updateData.notes = notes;
    }
    if (statusStageIndex >= 6) {
      updateData.layer_progress = 100;
    }

    const { error } = await supabase
      .from('orders')
      .update(updateData)
      .eq('id', orderId);

    // KHÔNG đồng bộ localStorage: DB là nguồn duy nhất (docs/design/data-honesty.md OT-03).

    if (error) {
      console.warn('Supabase updateOrderStatus error:', error.message);
      return fail(error);
    }
    return ok();
  } catch (err) {
    console.warn('DB error on updateOrderStatus:', err);
    return fail(err);
  }
}
