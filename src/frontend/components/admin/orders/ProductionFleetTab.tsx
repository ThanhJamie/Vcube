/**
 * ProductionFleetTab — tab "Trạm Xưởng & Đội Máy" của `Group5ProductionPanel`.
 *
 * VÌ SAO TÁCH FILE
 * ----------------
 * `Group5ProductionPanel` đã ở trần `guard-max-lines` (baseline + 20). Tab này là một VÙNG RENDER
 * thuần (không state, không gọi DB), nên tách ra để panel có chỗ cho bộ lọc hàng đợi `?queue=`
 * (RV-04) mà không nới baseline của gate. Hành vi/khoá i18n giữ nguyên 100%.
 *
 * Dữ liệu: `workshops` do panel truyền xuống (store UI, hiện rỗng vì fixture bịa đã gỡ — nguồn
 * thật là `workshop_profiles`/`printer_fleet` khai ở màn khác), nên tab chỉ render những gì có.
 */
import React from 'react';
import type { WorkshopTelemetryNode } from '@frontend/stores/useProductionStore';
import { Button, Badge, EmptyState, Icon } from '@frontend/ui';
import { EMPTY_VALUE, formatNumber } from '../../../lib/format';

/** `null`/`undefined`/NaN ⇒ `—` (docs/design/data-honesty.md) — trùng luật của panel. */
const numOrDash = (v: number | null | undefined, suffix = ''): string =>
  typeof v === 'number' && Number.isFinite(v) ? `${formatNumber(v)}${suffix}` : EMPTY_VALUE;

interface ProductionFleetTabProps {
  workshops: WorkshopTelemetryNode[];
  onNavigateSection?: (section: any) => void;
}

export const ProductionFleetTab: React.FC<ProductionFleetTabProps> = ({
  workshops,
  onNavigateSection,
}) => (
  <div className="space-y-4">
    {workshops.length === 0 ? (
      <EmptyState
        size="sm"
        title="Chưa có dữ liệu đội máy theo xưởng"
        description="Chưa có xưởng nào được khai báo nên chưa tổng hợp được đội máy và tồn kho."
        icon={<Icon name="factory" size={20} className="text-primary" />}
        action={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onNavigateSection?.('partners')}
          >
            Mở Mạng Lưới Xưởng In
          </Button>
        }
      />
    ) : (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {workshops.map((ws) => (
          <div
            key={ws.id}
            className="bg-surface rounded-lg border border-line p-6 hover:shadow-e1 transition-all duration-300 space-y-4"
          >
            <div className="flex items-start justify-between pb-3 border-b border-line-subtle">
              <div>
                <span className="text-xs font-mono font-medium px-2 py-0.5 bg-primary-tint text-primary border border-primary/20 rounded-sm">
                  KHU VỰC MIỀN {ws.region.toUpperCase()}
                </span>
                <h3 className="font-bold text-fg text-sm mt-1">{ws.name}</h3>
                <p className="text-xs text-fg-subtle mt-0.5">{ws.address}</p>
              </div>
              <div className="w-8 h-8 rounded-sm bg-surface-muted flex items-center justify-center text-fg-muted">
                <Icon name="factory" size={20} />
              </div>
            </div>

            {/* Machine Fleet Telemetry */}
            <div>
              <div className="flex items-center justify-between text-xs text-fg-muted mb-2">
                <span className="font-semibold">Đội máy in</span>
                <span className="font-mono text-positive font-bold">
                  {ws.freeMachines} máy rảnh / {ws.totalMachines} máy
                </span>
              </div>

              <div className="space-y-1.5">
                {ws.fleet.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between p-2.5 bg-surface-muted rounded-md text-xs border border-line-subtle"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-bold text-fg truncate">{m.name}</div>
                      <div className="text-xs text-fg-subtle">
                        {m.type} • {m.currentMaterial || 'Sẵn sàng'}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <Badge
                        variant={m.status === 'Free' ? 'success' : m.status === 'Busy' ? 'info' : 'danger'}
                        dot
                      >
                        {m.status === 'Free'
                          ? 'Trống (Free)'
                          : m.status === 'Busy'
                            ? `Đang in (${numOrDash(m.progressPercent, '%')})`
                            : 'Bảo trì'}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Stock Materials Summary */}
            <div className="pt-2 border-t border-line-subtle">
              <div className="text-xs font-semibold text-fg-muted mb-1.5">Tồn kho vật liệu chính</div>
              <div className="flex flex-wrap gap-1.5">
                {ws.materialsStock.map((mat, mIdx) => (
                  <span
                    key={mIdx}
                    className="text-xs font-mono px-2 py-1 bg-surface-muted border border-line-subtle text-fg-muted rounded-md flex items-center gap-1 tabular-nums"
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: mat.colorHex }} />
                    {mat.materialName}: <strong>{(mat.stockGrams / 1000).toFixed(1)}kg</strong>
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);

export default ProductionFleetTab;
