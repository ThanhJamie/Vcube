import { cn } from './cn';
import { EmptyState } from './EmptyState';
import { Icon } from './Icon';

/** Khung thay cho viewer 3D khi trình duyệt không dựng được WebGL; giữ class khung của viewer. */
export function Viewer3DUnavailable({ className }: { className?: string }) {
  return (
    <div
      role="status"
      className={cn('flex items-center justify-center rounded-lg border border-line bg-surface', className)}
    >
      <EmptyState
        size="sm"
        icon={<Icon name="view_in_ar" size={20} />}
        title="Không xem được 3D trên thiết bị này"
        description="Trình duyệt hoặc thiết bị không hỗ trợ WebGL. Phần còn lại của trang vẫn dùng bình thường."
      />
    </div>
  );
}
