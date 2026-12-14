/**
 * Khách chọn xưởng in cho đơn có chi tiết cần in. Giá trị '' = để Laytr1x điều phối.
 * Server kiểm lại lựa chọn (chỉ nhận xưởng đã duyệt) trong `create_order_atomic`.
 */
import React from 'react';
import { useSelectableWorkshops } from '../../hooks/useOrdersData';
import { Select } from '@frontend/ui';

export const WorkshopPicker: React.FC<{ value: string; onChange: (partnerId: string) => void }> = ({
  value,
  onChange,
}) => {
  const { workshops, failed } = useSelectableWorkshops();
  const selected = workshops?.find((w) => w.partnerId === value);

  return (
    <div className="space-y-1.5">
      <label htmlFor="checkout-workshop" className="block text-sm font-medium text-fg">
        Xưởng in
      </label>
      <Select
        id="checkout-workshop"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={!workshops?.length}
      >
        <option value="">Để Laytr1x chọn xưởng giúp bạn</option>
        {workshops?.map((w) => (
          <option key={w.partnerId} value={w.partnerId}>
            {w.name}
            {w.region ? ` — ${w.region}` : ''}
          </option>
        ))}
      </Select>
      <p className="text-xs leading-relaxed text-fg-muted" role={failed ? 'alert' : undefined}>
        {failed
          ? 'Không tải được danh sách xưởng. Bạn vẫn đặt đơn được, Laytr1x sẽ điều phối.'
          : workshops === null
            ? 'Đang tải danh sách xưởng…'
            : workshops.length === 0
              ? 'Chưa có xưởng nào để chọn, Laytr1x sẽ điều phối đơn.'
              : selected?.address || 'Chỉ hiện các xưởng đã được Laytr1x duyệt.'}
      </p>
    </div>
  );
};
