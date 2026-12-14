/**
 * Helper/type thuần của ModelViewer3D — block-move từ `components/tool3d/ModelViewer3D.tsx`
 * (Phase 4a). Bản sao nguyên văn; chỉ đổi `const` nội bộ thành `export` khi cần dùng lại.
 */
export type WebGLRecoveryState = 'ACTIVE' | 'CONTEXT_LOST' | 'RECOVERING' | 'UNAVAILABLE';

/**
 * Sàn khung dựng cảnh (đơn vị cảnh) khi CHƯA có bàn in và CHƯA đo được mô hình.
 * Đây là hằng số DỰNG CẢNH — KHÔNG phải thông số bàn in của máy nào và KHÔNG bao giờ được
 * hiển thị như một số đo (Đợt S #3: trước đây component tự mặc định một khối bàn in 256 mm).
 */
export const MIN_VIEW_FRAME = 260;

/**
 * Nhãn HUD góc trái trên của khung xem. `ambient` không có HUD (khung trang trí, không phải
 * công cụ duyệt mô hình). Mô hình proxy luôn nói rõ "minh hoạ" — không giả là tệp CAD thật.
 */
export function viewerHudText(input: {
  variant: 'review' | 'ambient';
  displayName?: string;
  isCad?: boolean;
}): { badge: string; name: string } | null {
  if (input.variant === 'ambient') return null;
  const isCad = Boolean(input.isCad);
  return {
    badge: isCad ? 'TỆP CAD' : 'MÔ HÌNH MINH HOẠ',
    name: input.displayName?.trim() || (isCad ? 'Tệp CAD' : 'Mô hình 3D')
  };
}

/** Nhãn thanh cắt lớp: proxy chỉ mô phỏng phần trăm chiều cao, KHÔNG được nói mm. */
export function slicerLabel(input: { isCad: boolean; percent: number }): string {
  return input.isCad ? `Lớp in ${input.percent}%` : `Cắt lớp mô phỏng ${input.percent}%`;
}

export const VIEW_ANGLE_LABEL: Record<'iso' | 'top' | 'front' | 'side', string> = {
  iso: 'CHUẨN',
  top: 'TRÊN',
  front: 'TRƯỚC',
  side: 'CẠNH'
};
