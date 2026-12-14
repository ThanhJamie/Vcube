/**
 * Một lần đặt hàng = một khoá idempotency + một mã đơn, giữ nguyên qua mọi lần bấm lại.
 * Sinh mã mới ở mỗi lần bấm thì nội dung chuyển khoản hiện cho khách lệch mã đơn máy chủ đã lưu.
 */
export interface CheckoutAttempt {
  idempotencyKey: string;
  orderNumber: string;
}

/** 12 chữ số ngẫu nhiên: không phân biệt hoa/thường khi tra cứu, vừa 25 ký tự nội dung CK. */
function randomDigits(length: number): string {
  let digits = '';
  while (digits.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length))) {
      // Bỏ 250..255 để mỗi chữ số có xác suất bằng nhau.
      if (byte < 250 && digits.length < length) digits += byte % 10;
    }
  }
  return digits;
}

export function createCheckoutAttempt(): CheckoutAttempt {
  return {
    idempotencyKey:
      typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `ord_${Date.now()}_${randomDigits(12)}`,
    orderNumber: `#LAYTR1X-${randomDigits(12)}`,
  };
}
