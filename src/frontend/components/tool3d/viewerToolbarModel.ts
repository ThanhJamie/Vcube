/**
 * Năng lực công cụ của một khung xem 3D.
 *
 * VÌ SAO: mô hình minh hoạ (mock/proxy) không có tệp CAD thật nên không đo được kích thước,
 * không có nhiều bàn in và không căn vừa khung được. Model này là nguồn sự thật duy nhất cho
 * toolbar: công cụ nào bật, công cụ nào tắt và tắt vì lý do gì.
 */
export type ViewerCapability =
  | 'fullscreen' | 'orthographic' | 'capture' | 'slicer'
  | 'measure' | 'boundingBox' | 'plates' | 'fit';

export interface ViewerCapabilities {
  fullscreen: boolean; orthographic: boolean; capture: boolean; slicer: boolean;
  measure: boolean; boundingBox: boolean; plates: boolean; fit: boolean;
}

export const PROXY_CAPABILITIES: ViewerCapabilities = {
  fullscreen: true,
  orthographic: true,
  capture: true,
  slicer: true,
  measure: false,
  boundingBox: false,
  plates: false,
  fit: false,
};

export const CAD_CAPABILITIES: ViewerCapabilities = {
  fullscreen: true,
  orthographic: true,
  capture: true,
  slicer: true,
  measure: true,
  boundingBox: true,
  plates: true,
  fit: true,
};

export interface ViewerDisabledReasons {
  measure?: string; boundingBox?: string; plates?: string; fit?: string;
}

export const PROXY_DISABLED_REASONS: ViewerDisabledReasons = {
  measure: 'Cần tệp CAD thật để đo kích thước — mô hình này chỉ là minh hoạ.',
  boundingBox: 'Cần tệp CAD thật để hiện khung bao — mô hình này chỉ là minh hoạ.',
  plates: 'Mô hình minh hoạ không có nhiều bàn in.',
  fit: 'Cần kích thước bàn in và tệp CAD thật để căn vừa khung.',
};

export type ViewerCadToolId = 'measure' | 'boundingBox' | 'plates' | 'fit' | 'capture' | 'slicer';

export interface ViewerCadToolItem {
  id: ViewerCadToolId; label: string; enabled: boolean; reason: string | null;
}

export const DEFAULT_DISABLED_REASON = 'Chưa hỗ trợ trên mô hình này.';

/** Thứ tự hiển thị = thứ tự trong mảng này. */
const CAD_TOOL_ORDER: Array<[ViewerCadToolId, string]> = [
  ['measure', 'Thước cặp'],
  ['boundingBox', 'Khung bao'],
  ['plates', 'Bàn in'],
  ['fit', 'Căn vừa khung'],
  ['capture', 'Chụp ảnh PNG'],
  ['slicer', 'Cắt lớp'],
];

export function cadToolItems(
  capabilities: ViewerCapabilities,
  reasons: ViewerDisabledReasons
): ViewerCadToolItem[] {
  return CAD_TOOL_ORDER.map(([id, label]) => {
    const enabled = capabilities[id];
    return {
      id,
      label,
      enabled,
      reason: enabled ? null : reasons[id] ?? DEFAULT_DISABLED_REASON,
    };
  });
}

export interface ViewerCadToolHandlers {
  measure?: { active: boolean; onToggle: () => void };
  boundingBox?: { active: boolean; onToggle: () => void };
  plates?: { count: number; /** Id bàn thật của tệp (có thể không liên tục) theo đúng thứ tự chọn. */ ids?: number[]; activeIndex: number; onSelect: (index: number) => void };
  fit?: { onRun: () => void };
  capture?: { onRun: () => void };
  slicer?: { active: boolean; onToggle: () => void };
}

/** Dock dưới khung xem của `/personalize`: slicer thay chỗ thanh tách nắp, không bao giờ cả hai. */
export type PersonalizeDock = 'slicer' | 'lid';

export function personalizeDock(input: { slicerActive: boolean }): PersonalizeDock {
  return input.slicerActive ? 'slicer' : 'lid';
}

/**
 * Constant mặt phẳng cắt lớp (normal hướng xuống, world-space). Tắt ⇒ constant rất xa để
 * KHÔNG cắt ở bất kỳ góc xoay nào (bbox world đổi khi group xoay). Bật ⇒ % chiều cao bbox.
 */
export const SLICE_PLANE_OFF = 50000;

export function slicePlaneConstant(input: {
  active: boolean;
  percent: number;
  minY: number;
  maxY: number;
}): number {
  if (!input.active) return SLICE_PLANE_OFF;
  return input.minY + (input.percent / 100) * (input.maxY - input.minY);
}
