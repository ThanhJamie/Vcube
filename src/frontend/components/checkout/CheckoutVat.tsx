import { useState } from 'react';
import type { VatLine } from '../../../types';
import { Button, Money } from '@frontend/ui';
import { usePricingGlobalSettings } from '../../hooks/useSettings';
import { resolveCheckoutVat } from '../../lib/checkoutVat';
import { vatLabel, vatNotConfiguredLabel } from '../../lib/vat';

type Reload = () => Promise<{ data: { vatPercent?: number | null } | null; error: string | null }>;

/** Trạng thái VAT của checkout; `reload` đọc lại cấu hình bỏ qua cache. */
export function useCheckoutVat(reload: Reload) {
  const settings = usePricingGlobalSettings();
  const [reloaded, setReloaded] = useState<Awaited<ReturnType<Reload>> | null>(null);
  const [retrying, setRetrying] = useState(false);

  const retry = async () => {
    setRetrying(true);
    setReloaded(await reload());
    setRetrying(false);
  };

  return {
    ...resolveCheckoutVat(settings, reloaded && !reloaded.error ? reloaded : null),
    error: reloaded?.error || settings.error,
    retrying,
    retry,
  };
}

export function CheckoutVatRow({ vat, state }: { vat: VatLine | null; state: ReturnType<typeof useCheckoutVat> }) {
  if (vat) {
    return (
      <div className="flex justify-between gap-4 text-sm">
        <span>{vatLabel(vat.rate)}:</span>
        <Money value={vat.amount} size="base" className="font-mono font-semibold tabular-nums text-right text-fg" />
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div role="alert" className="space-y-2 rounded-md border border-danger/20 bg-danger-tint p-3 text-xs">
        <p className="leading-relaxed text-danger">
          Không đọc được cấu hình VAT nên chưa thể đặt đơn. Kiểm tra mạng rồi thử lại.
        </p>
        <p className="break-words text-fg-muted">{state.error}</p>
        <Button size="sm" variant="secondary" loading={state.retrying} onClick={() => void state.retry()}>
          Thử lại
        </Button>
      </div>
    );
  }
  return (
    <p role="status" className="text-xs leading-relaxed text-fg-subtle">
      {state.status === 'pending' ? 'Đang đọc cấu hình VAT…' : vatNotConfiguredLabel()}
    </p>
  );
}
