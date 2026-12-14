import { Link } from 'react-router-dom';
import type { CartItem } from '../../../types';
import { Icon } from '@frontend/ui';
import { checkoutPrintFileProblem, isQuoteUploadLine } from '../../lib/printFileCart';

/** Dòng in từ tệp khách tự tải lên mà KHÔNG có tệp trên hệ thống (đơn/giỏ tạo trước đây). */
export const hasUploadedPrintItem = (items: Pick<CartItem, 'id' | 'printFile'>[]) =>
  items.some((i) => isQuoteUploadLine(i) && !i.printFile);

/** `userId` được truyền = đang xem GIỎ (báo trước lý do chưa đặt được); bỏ trống = xem ĐƠN đã tạo. */
export function PrintFileNotice({ items, userId }: { items: Pick<CartItem, 'id' | 'name' | 'printFile'>[]; userId?: string | null }) {
  const problem = userId === undefined ? null : checkoutPrintFileProblem(items, userId);
  if (!problem && (userId !== undefined || !hasUploadedPrintItem(items))) return null;
  return (
    <p role="note" className="flex items-start gap-2 rounded-md border border-line bg-surface-muted p-3 text-left text-sm text-fg">
      <Icon name="info" size={16} className="mt-0.5 shrink-0" />
      {problem ? (
        <span>
          {problem}{' '}
          {userId ? null : <Link to="/auth/login?redirectTo=%2Fcheckout" className="font-semibold text-primary underline">Đăng nhập</Link>}
        </span>
      ) : (
        <span>
          <strong>Tệp 3D của bạn chưa được gửi kèm đơn.</strong> Hãy giữ tệp gốc và gửi cho Laytr1x kèm mã đơn; xưởng chỉ in
          sau khi nhận được tệp.
        </span>
      )}
    </p>
  );
}
