import { useState } from 'react';
import { Button, Icon } from '@frontend/ui';

/** Mã tra cứu đơn kèm nút sao chép — khách vãng lai cần nó để xem lại đơn. */
export function AccessCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2 rounded-md border border-dashed border-line bg-surface-muted p-3 text-sm">
      <p>
        <span className="text-fg-muted">Mã truy cập tra cứu đơn (lưu lại): </span>
        <code className="break-all font-mono text-fg">{code}</code>
      </p>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        leadingIcon={<Icon name={copied ? 'check' : 'content_copy'} size={16} aria-hidden="true" />}
        onClick={() => {
          navigator.clipboard?.writeText(code).then(() => setCopied(true), () => setCopied(false));
        }}
      >
        <span aria-live="polite">{copied ? 'Đã sao chép' : 'Sao chép mã'}</span>
      </Button>
    </div>
  );
}
