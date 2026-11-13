import React from 'react';
import type { CustomDesignRequest } from '../../../types';

export interface DesignerProjectBriefProps {
  request: CustomDesignRequest;
}

/**
 * Nội dung "Tóm tắt dự án" — MỘT nguồn duy nhất cho hai chỗ hiển thị:
 * - `≥1280px`: cột thứ 3 inline trong `DesignerRequestsTab` (giữ nguyên như trước).
 * - `<1280px`: nội dung của `Sheet` overlay (P1-6) — nhờ vậy cột chat không bị bóp.
 *
 * Chỉ đọc dữ liệu của request đang chọn; không giữ state (state nằm ở tab cha).
 */
export const DesignerProjectBrief: React.FC<DesignerProjectBriefProps> = ({ request }) => (
  <div className="space-y-2 text-sm">
    <div>
      <span className="block text-xs font-medium uppercase tracking-wider text-fg-subtle">
        Ngân Sách Dự Kiến:
      </span>
      <span className="font-mono font-semibold tabular-nums text-fg">{request.budget}</span>
    </div>
    <div>
      <span className="block text-xs font-medium uppercase tracking-wider text-fg-subtle">
        Thời Hạn Bàn Giao:
      </span>
      <span className="font-mono font-semibold text-fg">{request.deadline}</span>
    </div>
    <div>
      <span className="block text-xs font-medium uppercase tracking-wider text-fg-subtle">
        Yêu Cầu Vật Liệu:
      </span>
      <span className="font-medium text-fg">{request.targetSpecs?.material || '—'}</span>
    </div>
    <div>
      <span className="block text-xs font-medium uppercase tracking-wider text-fg-subtle">Độ đặc:</span>
      <span className="text-fg">{request.targetSpecs?.infill || '—'}</span>
    </div>
    <div>
      <span className="block text-xs font-medium uppercase tracking-wider text-fg-subtle">
        Đường kính đầu phun:
      </span>
      <span className="text-fg">{request.targetSpecs?.nozzle || '—'}</span>
    </div>
  </div>
);
