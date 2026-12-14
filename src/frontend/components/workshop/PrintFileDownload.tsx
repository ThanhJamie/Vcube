import { useState } from 'react';
import { Button, Icon } from '@frontend/ui';
import { openPrintFile } from '@frontend/hooks/useOrdersData';

/** Nút tải tệp in đã xác minh — liên kết ký ngắn hạn, chỉ tạo khi bấm. */
export function PrintFileDownload({ path, name: fileName }: { path: string; name?: string | null }) {
  const [error, setError] = useState<string | null>(null);
  const name = fileName || (path.split('/').pop() ?? path);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        leadingIcon={<Icon name="download" size={16} aria-hidden="true" />}
        onClick={() => {
          setError(null);
          openPrintFile(path, name).catch((e: Error) => setError(e.message));
        }}
      >
        Tải tệp in {name}
      </Button>
      {error ? <span role="alert" className="text-xs text-danger">{error}</span> : null}
    </div>
  );
}
