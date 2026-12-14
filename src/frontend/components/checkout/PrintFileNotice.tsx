import type { CartItem } from '../../../types';
import { Icon } from '@frontend/ui';

/** Dòng in từ tệp khách tự tải lên ở /quote (id do QuoteSummaryPanel sinh). */
export const hasUploadedPrintItem = (items: Pick<CartItem, 'id'>[]) =>
  items.some((i) => i.id.startsWith('custom-quote-'));

// shortcut: tệp khách tải lên chưa được lưu lên máy chủ; bỏ cảnh báo này khi bucket `print-files` + upload chạy thật.
export function PrintFileNotice({ items }: { items: Pick<CartItem, 'id'>[] }) {
  if (!hasUploadedPrintItem(items)) return null;
  return (
    <p role="note" className="flex items-start gap-2 rounded-md border border-line bg-surface-muted p-3 text-left text-sm text-fg">
      <Icon name="info" size={16} className="mt-0.5 shrink-0" />
      <span>
        <strong>Tệp 3D của bạn chưa được gửi kèm đơn.</strong> Hãy giữ tệp gốc và gửi cho Laytr1x kèm mã đơn; xưởng chỉ in
        sau khi nhận được tệp.
      </span>
    </p>
  );
}
