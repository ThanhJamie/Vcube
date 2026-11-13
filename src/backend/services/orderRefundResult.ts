/**
 * orderRefundResult — map THUẦN kết quả RPC `refund_order` → `RefundOrderResult`.
 *
 * Tách khỏi `orderService` để test được hình dạng dữ liệu trả về: RPC đổi shape (đổi tên cột,
 * trả object thay vì mảng) thì test fail NGAY, thay vì UI báo "đã hoàn tiền" sai.
 *
 * `success=false` nghĩa là DB TỪ CHỐI (hoặc không trả bản ghi) ⇒ UI KHÔNG được hiện
 * "đã hoàn tiền". `revokedFiles` = số `order_files` vừa bị thu hồi quyền tải.
 */
export interface RefundOrderResult {
  success: boolean;
  refundId?: string;
  amount?: number;
  revokedFiles?: number;
  error?: string;
}

/** `null`/thiếu/chuỗi rỗng/không hữu hạn ⇒ `null` (số không có thật); số dạng chuỗi vẫn nhận. */
const toFiniteNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/**
 * Map `data` của RPC (mảng 1 dòng hoặc object) — KHÔNG bao giờ trả `success:true` khi thiếu
 * `refund_id`. `amount` thiếu/không hữu hạn ⇒ `undefined` (UI hiện "chưa có dữ liệu");
 * `revoked_files` thiếu ⇒ 0.
 */
export function mapRefundRpcRow(data: unknown): RefundOrderResult {
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
  if (!row || row.refund_id === null || row.refund_id === undefined) {
    return {
      success: false,
      error: 'Máy chủ không trả về bản ghi hoàn tiền — chưa thể xác nhận đã hoàn.',
    };
  }

  const refundedAmount = toFiniteNumber(row.amount);
  const revokedFiles = toFiniteNumber(row.revoked_files);
  return {
    success: true,
    refundId: String(row.refund_id),
    amount: refundedAmount ?? undefined,
    revokedFiles: revokedFiles ?? 0,
  };
}
