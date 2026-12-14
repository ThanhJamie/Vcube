import { useState } from 'react';
import { Button, Field, Input, Modal } from '@frontend/ui';
import { saveWorkshopShipment } from '@frontend/hooks/useOrdersData';
import type { WorkshopSettingsController } from './types';

type QueueOrder = WorkshopSettingsController['orders'][number];

/** Nấc cuối của pipeline 8 nấc: "Xuất xưởng giao". */
const SHIPPING_STAGE = 7;

/**
 * Chen bước "nhập vận đơn" vào trước khi đơn sang nấc giao hàng. Bọc cả hai đường tới nấc đó
 * (bảng 8 nấc → `applyStage`, nút xác nhận → `handleConfirmDone`), phần còn lại giữ nguyên.
 */
export function useShipmentStep(ctl: WorkshopSettingsController) {
  const [pending, setPending] = useState<{ order: QueueOrder; proceed: () => void } | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const ask = (order: QueueOrder, proceed: () => void) => {
    setName('');
    setCode('');
    setError(null);
    setPending({ order, proceed });
  };

  const wrapped: WorkshopSettingsController = {
    ...ctl,
    applyStage: async (order, stageIndex, label) => {
      if (stageIndex !== SHIPPING_STAGE || order.statusStageIndex === SHIPPING_STAGE) {
        return ctl.applyStage(order, stageIndex, label);
      }
      ask(order, () => void ctl.applyStage(order, stageIndex, label));
    },
    handleConfirmDone: (order) => ask(order, () => ctl.handleConfirmDone(order)),
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pending || !ctl.partnerId) return;
    if (!name.trim() || !code.trim()) return setError('Nhập cả đơn vị vận chuyển và mã vận đơn.');
    setSaving(true);
    const failure = await saveWorkshopShipment(pending.order.id, ctl.partnerId, {
      name: name.trim(),
      trackingCode: code.trim(),
    });
    setSaving(false);
    if (failure) return setError(`Chưa lưu được vận đơn: ${failure}`);
    pending.proceed();
    setPending(null);
  };

  const shipmentDialog = (
    <Modal
      open={pending !== null}
      onClose={() => setPending(null)}
      title="Giao hàng"
      description={pending ? `Đơn ${pending.order.orderNumber}: khách sẽ thấy mã này ở trang theo dõi đơn.` : undefined}
      size="sm"
    >
      <form onSubmit={submit} noValidate className="space-y-3">
        <Field label="Đơn vị vận chuyển" required>
          {(control) => <Input {...control} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: GHN" />}
        </Field>
        <Field label="Mã vận đơn" required>
          {(control) => <Input {...control} value={code} onChange={(e) => setCode(e.target.value)} />}
        </Field>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setPending(null)}>Huỷ</Button>
          <Button type="submit" variant="primary" disabled={saving}>Lưu và giao hàng</Button>
        </div>
      </form>
    </Modal>
  );

  return { ctl: wrapped, shipmentDialog };
}
