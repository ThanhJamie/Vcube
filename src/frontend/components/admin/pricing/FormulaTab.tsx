import React, { useEffect, useState } from 'react';
import { Button, Icon } from '@frontend/ui';
import { FormulaAddonSections } from './FormulaAddonSections';
import { FormulaCoreSections } from './FormulaCoreSections';
import { FormulaGlobalCard } from './FormulaGlobalCard';
import { FormulaVolumeDiscount } from './FormulaVolumeDiscount';
import type { FormulaTabProps } from './types';

export const FormulaTab: React.FC<FormulaTabProps> = (props) => {
  const { handleSaveFormula, formulaIssues } = props;
  // Cơ bản: VAT/điện/nhân công chung, dự phòng & lợi nhuận, chiết khấu số lượng.
  // Nâng cao: định mức điện/nhân công kỹ thuật, phí dịch vụ, giao hàng, cắt lớp.
  const [advanced, setAdvanced] = useState(false);
  const hasIssues = Object.keys(formulaIssues ?? {}).length > 0;
  // Lỗi nằm ở phần đang ẩn thì phải mở ra, không để admin không thấy vì sao không lưu được.
  useEffect(() => {
    if (hasIssues) setAdvanced(true);
  }, [hasIssues]);

  return (
        <form
          role="tabpanel"
          id="pricing-panel-formula"
          aria-labelledby="pricing-tab-formula"
          onSubmit={handleSaveFormula}
          className="space-y-6"
        >

          {/* KHO RIÊNG: pricing_global_settings — VAT · điện · nhân công (có audit log) */}
          <FormulaGlobalCard {...props} />

          <FormulaCoreSections {...props} part="basic" />

          {/* Section 4: Volume Discount Tiers */}
          <FormulaVolumeDiscount {...props} />

          <div className="rounded-lg border border-line-subtle bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold tracking-tight text-fg">Cài đặt nâng cao</h3>
                <p className="text-xs text-fg-muted">
                  Định mức điện và nhân công kỹ thuật, phí cá nhân hoá, giao hàng, tham số cắt lớp. Thường không cần đổi.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-expanded={advanced}
                aria-controls="pricing-formula-advanced"
                leadingIcon={<Icon name={advanced ? 'expand_less' : 'expand_more'} size={16} />}
                onClick={() => setAdvanced((v) => !v)}
              >
                {advanced ? 'Ẩn nâng cao' : 'Hiện nâng cao'}
              </Button>
            </div>
          </div>

          <div id="pricing-formula-advanced" hidden={!advanced} className="space-y-6">
            <FormulaCoreSections {...props} part="advanced" />
            <FormulaAddonSections {...props} />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="submit"
              variant="primary"
              leadingIcon={<Icon name="check_circle" size={18} />}
            >
              Lưu Toàn Bộ Cấu Hình Công Thức
            </Button>
          </div>
        </form>
  );
};
