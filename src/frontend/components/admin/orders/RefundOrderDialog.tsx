/**
 * RefundOrderDialog — hộp thoại ADMIN hoàn tiền một đơn đã thanh toán (B-6).
 *
 * Component CHỈ hiển thị + validate đầu vào; gọi RPC nằm ở `AdminOrderDetailPanel`
 * (`OrderService.refundOrder`) để giữ đúng ranh giới tầng frontend ↔ backend/service.
 *
 * Luật dữ liệu: RPC chỉ có nghĩa HOÀN TOÀN BỘ đơn (số tiền = tổng đơn, thu hồi mọi quyền tải);
 * lý do BẮT BUỘC. Không dùng `window.alert/confirm`.
 */
import { Button, Field, Icon, Input, Modal } from '@frontend/ui';
import { formatCurrency } from '../../../lib/format';

interface RefundOrderDialogProps {
  open: boolean;
  orderNumber: string;
  total: number | null | undefined;
  reason: string;
  error: string | null;
  submitting: boolean;
  onReasonChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

export const RefundOrderDialog: React.FC<RefundOrderDialogProps> = ({
  open,
  orderNumber,
  total,
  reason,
  error,
  submitting,
  onReasonChange,
  onClose,
  onSubmit,
}) => {
  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={`Hoàn toàn bộ đơn ${orderNumber}`}
      description="Hoàn tiền do admin thực hiện qua RPC refund_order — đơn chuyển sang đã hoàn tiền và toàn bộ quyền tải tệp số bị thu hồi."
      size="md"
      closeOnBackdropClick={!submitting}
      closeOnEscape={!submitting}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Huỷ
          </Button>
          <Button variant="danger" onClick={onSubmit} loading={submitting} loadingLabel="Đang hoàn tiền…">
            Xác nhận hoàn toàn bộ
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="rounded-md border border-danger/20 bg-danger-tint p-3 text-xs">
          <p className="flex items-center gap-1.5 font-semibold text-danger">
            <Icon name="warning" size={16} aria-hidden="true" />
            Cảnh báo: thu hồi toàn bộ quyền tải
          </p>
          <p className="mt-1 leading-relaxed text-fg-muted">
            Hoàn tiền sẽ đánh dấu toàn bộ tệp số của đơn là đã thu hồi — khách không tải lại được
            (trang <span className="font-mono">/assets</span> sẽ trống với đơn này). Thao tác không
            thể hoàn nguyên từ giao diện.
          </p>
        </div>

        <Field label="Hoàn toàn bộ đơn" required hint="Không hỗ trợ hoàn một phần: RPC luôn thu hồi mọi quyền tải của đơn.">
          {(control) => (
            <Input
              {...control}
              readOnly
              value={formatCurrency(total ?? 0)}
              aria-label="Số tiền hoàn — bằng tổng đơn"
            />
          )}
        </Field>

        <Field label="Lý do hoàn tiền" required hint="Bắt buộc — được lưu vào sổ order_refunds để đối soát.">
          {(control) => (
            <textarea
              {...control}
              rows={3}
              value={reason}
              onChange={(e) => onReasonChange(e.target.value)}
              placeholder="Ví dụ: khách báo lỗi file, huỷ đơn theo yêu cầu…"
              className="w-full rounded-md border border-line-control bg-surface p-3 text-sm text-fg placeholder:text-fg-subtle focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-ring"
            />
          )}
        </Field>

        {error && (
          <p className="rounded-md border border-danger/20 bg-danger-tint px-3 py-2 text-xs text-danger" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
};
