import { supabase } from '../../supabase/client';
import { getOrderPrintFiles } from '../../supabase/printFiles';
import { fail } from '../../lib/result';
import { mapMyQueueOrder } from './shared';
import type { MyQueueResult, MyOrderProgressInput, MyOrderProgressResult } from './types';
import { deductMaterialsForCompletedOrder } from './inventory';
import {
  evaluatePrintFileGate,
  formatPrintFileGateReason,
  PRINTING_STAGE_INDEX,
  type PrintFileItemLike,
} from '../../../lib/printFileReadiness';



// --------------------------------------------------------------------------
// W1b.4 — HÀNG ĐỢI VIỆC: đơn được giao CHO XƯỞNG NÀY (`orders.assigned_workshop_id`)
// --------------------------------------------------------------------------
export async function getMyQueueOrders(partnerId: string | null): Promise<MyQueueResult> {
  if (!partnerId) return { data: [] };
  const { data, error } = await supabase
    .from('orders')
    .select(
      'id,order_number,date,estimated_delivery,status,status_stage_index,layer_progress,items,assigned_printer_id,shipping_address,payment_status'
    )
    .eq('assigned_workshop_id', partnerId)
    .order('created_at', { ascending: false });
  if (error) return { data: [], error: error.message };
  const orders = ((data ?? []) as unknown as Record<string, unknown>[]).map(mapMyQueueOrder);
  const printFiles = await getOrderPrintFiles(orders.map((order) => order.id));
  return {
    data: orders.map((order) => ({
      ...order,
      printVerification: printFiles.get(order.id)?.verification,
      printFiles: printFiles.get(order.id)?.files,
    })),
  };
}

/**
 * Cập nhật tiến độ một đơn CỦA XƯỞNG NÀY.
 *
 * Chỉ ghi đúng các cột trong phạm vi: `status_stage_index`, `status`, `layer_progress`.
 * Lọc thêm `assigned_workshop_id = partnerId` để một lệnh gọi sai id cũng không chạm
 * đơn của xưởng khác. `.select('id')` để phát hiện trường hợp RLS chặn âm thầm
 * (PostgREST trả 200 + 0 hàng) — khi đó KHÔNG được báo thành công.
 */
export async function updateMyOrderProgress(input: MyOrderProgressInput): Promise<MyOrderProgressResult> {
  if (!input.partnerId) {
    return fail('Tài khoản chưa gắn mã đối tác xưởng — không thể cập nhật đơn.');
  }
  if (!Number.isInteger(input.stageIndex) || input.stageIndex < 0 || input.stageIndex > 7) {
    return fail('Nấc tiến độ không hợp lệ (chỉ nhận 0–7).');
  }

  const payload: Record<string, unknown> = {
    status_stage_index: input.stageIndex,
    status: input.status,
  };
  if (typeof input.layerProgress === 'number' && Number.isFinite(input.layerProgress)) {
    const clamped = Math.max(0, Math.min(100, Math.round(input.layerProgress)));
    payload.layer_progress = clamped;
  }

  /**
   * V1 — CHẶN ĐƯỜNG GHI: chỉ cho BƯỚC VÀO nấc sản xuất khi cổng tệp in mở.
   * Đọc nấc hiện tại + items từ DB (không tin tham số client). Đây là lớp chặn thứ hai
   * sau UI; muốn tuyệt đối chống bypass phải chuyển luật này vào RPC (chưa áp migration).
   */
  if (input.stageIndex >= PRINTING_STAGE_INDEX) {
    const { data: current, error: readError } = await supabase
      .from('orders')
      .select('items,status_stage_index')
      .eq('id', input.orderId)
      .eq('assigned_workshop_id', input.partnerId)
      .maybeSingle();
    if (readError) {
      return fail(`Không đọc được hồ sơ đơn để kiểm tệp in: ${readError.message}`);
    }
    if (!current) {
      return fail('Không tìm thấy đơn thuộc xưởng này — chưa có thay đổi nào được lưu.');
    }
    const row = current as unknown as Record<string, unknown>;
    const currentStage =
      typeof row.status_stage_index === 'number' ? row.status_stage_index : 0;
    if (currentStage < PRINTING_STAGE_INDEX) {
      const items = Array.isArray(row.items) ? (row.items as PrintFileItemLike[]) : [];
      const gate = evaluatePrintFileGate(items, (await getOrderPrintFiles([input.orderId])).get(input.orderId)?.verification);
      if (!gate.ready) {
        return fail(
          `Chưa bắt đầu in được: ${formatPrintFileGateReason(gate)}. Chỉ được nhận việc/kiểm hồ sơ.`,
        );
      }
    }
  }

  try {
    const { data, error } = await supabase
      .from('orders')
      .update(payload)
      .eq('id', input.orderId)
      .eq('assigned_workshop_id', input.partnerId)
      .select('id');

    if (error) return fail(error.message, 'Cập nhật tiến độ đơn thất bại.');
    const updatedRows = data ? data.length : 0;
    if (updatedRows === 0) {
      return fail(
        'Máy chủ không cập nhật hàng nào (đơn không thuộc xưởng này hoặc tài khoản chưa được cấp quyền sửa đơn). Chưa có thay đổi nào được lưu.'
      );
    }
    // Đơn HOÀN THÀNH ⇒ tự động trừ kho vật liệu (chỉ với item khai `weightGrams`).
    // Best-effort: lỗi trừ kho KHÔNG làm hỏng việc cập nhật trạng thái.
    let stockDeduction: { deducted: number; skipped: number } | undefined;
    if (input.status === 'completed') {
      stockDeduction = await deductMaterialsForCompletedOrder(
        input.orderId,
        input.partnerId as string,
      );
    }
    return { success: true, updatedRows, stockDeduction };
  } catch (e: any) {
    return fail(e, 'Lỗi không xác định khi cập nhật tiến độ đơn.');
  }
}

/**
 * Ghi đơn vị vận chuyển + mã vận đơn cho đơn CỦA XƯỞNG NÀY. Gọi TRƯỚC khi chuyển sang nấc giao
 * hàng: DB (`fn_protect_order_privileged_columns`) chặn bước đó nếu chưa có mã.
 */
export async function saveMyOrderShipment(
  orderId: string,
  partnerId: string,
  carrier: { name: string; trackingCode: string },
): Promise<string | null> {
  const { data, error } = await supabase
    .from('orders')
    .update({ carrier })
    .eq('id', orderId)
    .eq('assigned_workshop_id', partnerId)
    .select('id');
  if (error) return error.message;
  return data?.length ? null : 'Máy chủ không cập nhật hàng nào (đơn không thuộc xưởng này).';
}
