import { useEffect, useRef } from 'react';
import { checkPrintUploadFile } from '@/lib/printFileReadiness';
import { Button, Icon } from '@frontend/ui';
import type { PrintUploadStatus } from '@frontend/hooks/useQuotePrintUpload';

/** Trạng thái gửi tệp in của /quote: đang tải, cần đăng nhập, lỗi, hoặc tệp không đặt in được. */
export function QuotePrintUploadNotice({ status, file, onLogin }: { status: PrintUploadStatus; file?: File; onLogin: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Thanh CTA di động nằm xa cột này ⇒ cuộn tới thông báo khi trạng thái đổi.
  useEffect(() => {
    if (status.kind !== 'idle') ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [status]);

  const problem = status.kind === 'error' ? status.message : file ? checkPrintUploadFile(file) : null;
  if (status.kind === 'idle' && !problem) return null;
  return (
    <div ref={ref} role={status.kind === 'uploading' ? 'status' : 'alert'} className="flex items-start gap-2 rounded-md border border-line bg-surface p-3 text-sm text-fg">
      <Icon name={status.kind === 'uploading' ? 'schedule' : 'info'} size={16} className="mt-0.5 shrink-0" />
      {status.kind === 'uploading' ? (
        <span>Đang tải tệp in lên kho riêng tư… Sản phẩm chỉ vào giỏ khi tải xong.</span>
      ) : status.kind === 'login' ? (
        <div className="space-y-2">
          <p>
            Hãy đăng nhập để gửi tệp in cùng đơn hàng. Tệp và thông số đang chọn được giữ trong tab này; nếu trang tải lại,
            bạn cần chọn lại tệp.
          </p>
          <Button size="sm" onClick={onLogin}>Đăng nhập</Button>
        </div>
      ) : (
        <span>{problem}</span>
      )}
    </div>
  );
}
