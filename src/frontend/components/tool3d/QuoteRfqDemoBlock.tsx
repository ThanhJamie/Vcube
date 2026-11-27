import React, { useEffect, useState } from 'react';
import { Button, Icon } from '@frontend/ui';

/**
 * M3-01 — khối CTA/trạng thái RFQ DEMO của `/quote`.
 *
 * Tách khỏi `QuoteSummaryPanel` (gate max-lines). Component chỉ giữ state UI + gọi callback
 * `onCreateRfq` do view cha nối vào mock store; KHÔNG gọi Supabase/Storage, không upload tệp
 * CAD và không tạo đơn payable. Live không render khối này.
 */
type RfqState =
  | { status: 'idle'; error?: string }
  | { status: 'sending' }
  | { status: 'sent'; rfqId: string };

export interface QuoteRfqDemoBlockProps {
  /** Chỉ cần id (reset khi đổi tệp) + tên tệp để hiển thị. */
  file: { id: string; fileName: string };
  onCreateRfq: () => Promise<{ id: string }> | { id: string };
  onShowToast?: (msg: string) => void;
}

export const QuoteRfqDemoBlock: React.FC<QuoteRfqDemoBlockProps> = ({
  file,
  onCreateRfq,
  onShowToast
}) => {
  const [rfqState, setRfqState] = useState<RfqState>({ status: 'idle' });

  // Đổi tệp ⇒ RFQ đã gửi thuộc tệp CŨ, không được hiện như đã gửi cho tệp mới.
  useEffect(() => {
    setRfqState({ status: 'idle' });
  }, [file.id]);

  const handleCreateRfq = async () => {
    if (rfqState.status !== 'idle') return;
    setRfqState({ status: 'sending' });
    try {
      const receipt = await onCreateRfq();
      onShowToast?.(`Đã gửi yêu cầu báo giá (DEMO) ${receipt.id} — chỉ metadata, không upload tệp.`);
      setRfqState({ status: 'sent', rfqId: receipt.id });
    } catch (err) {
      const message =
        err instanceof Error && err.message ? err.message : 'Không gửi được yêu cầu báo giá demo.';
      onShowToast?.(message);
      setRfqState({ status: 'idle', error: message });
    }
  };

  return (
    <div className="rounded-lg border border-dashed border-line-control bg-surface-muted p-3.5 space-y-2">
      <p className="font-mono text-xs font-semibold uppercase tracking-wide text-fg-muted">
        Môi trường demo · Yêu cầu báo giá in 3D
      </p>
      {rfqState.status === 'sent' ? (
        <>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-fg">
            <Icon name="check_circle" size={18} className="text-positive" />
            Đã gửi yêu cầu báo giá (DEMO)
          </p>
          <p className="text-xs leading-relaxed text-fg-muted">
            Mã RFQ <strong className="font-mono text-fg">{rfqState.rfqId}</strong>. Chỉ metadata của{' '}
            <span className="font-medium text-fg">{file.fileName}</span> được lưu trong mock store của tab
            này — không upload tệp CAD, không có giá chốt và không tạo đơn thanh toán. Xưởng demo sẽ phản
            hồi báo giá ở bước sau.
          </p>
        </>
      ) : (
        <>
          <Button
            type="button"
            variant="secondary"
            size="md"
            fullWidth
            onClick={handleCreateRfq}
            disabled={rfqState.status === 'sending'}
            aria-busy={rfqState.status === 'sending'}
            leadingIcon={<Icon name="request_quote" size={18} />}
          >
            {rfqState.status === 'sending'
              ? 'Đang gửi yêu cầu báo giá (DEMO)…'
              : 'Gửi yêu cầu báo giá (DEMO)'}
          </Button>
          {rfqState.status === 'idle' && rfqState.error && (
            <p className="text-xs leading-relaxed text-warning" role="alert">{rfqState.error}</p>
          )}
          <p className="text-xs leading-relaxed text-fg-muted">
            Chỉ gửi metadata tệp đã parse (tên, dung lượng, checksum demo) — không upload CAD và không
            tạo đơn payable. Con số ở trên vẫn là báo giá tạm tính, không phải giá chốt.
          </p>
        </>
      )}
    </div>
  );
};
