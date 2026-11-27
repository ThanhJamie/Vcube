import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@frontend/ui';
import {
  CAD_CAPABILITIES,
  DEFAULT_DISABLED_REASON,
  cadToolItems,
  type ViewerCadToolHandlers,
  type ViewerCadToolId,
  type ViewerCapabilities,
  type ViewerDisabledReasons,
} from './viewerToolbarModel';

/** Nhãn VI cho 4 góc nhìn chuẩn CAD (D0: hiển thị VI, giữ mã kỹ thuật ISO/TOP/FRONT/SIDE trong code). */
const VIEW_ANGLE_LABEL: Record<'iso' | 'top' | 'front' | 'side', string> = {
  iso: 'CHUẨN',
  top: 'TRÊN',
  front: 'TRƯỚC',
  side: 'CẠNH'
};

/** Icon của từng công cụ CAD trong popover. */
const CAD_TOOL_ICON: Record<ViewerCadToolId, string> = {
  measure: 'straighten',
  boundingBox: 'select_all',
  plates: 'layers',
  fit: 'fit_screen',
  capture: 'photo_camera',
  slicer: 'table_rows',
};

/** Vị trí popover (fixed) đo từ nút mở; tách khỏi JSX để đo lại mỗi lần mở. */
interface PopoverLayout {
  top: number;
  right: number;
  width: number;
  maxHeight: number;
}

const POPOVER_GAP = 8;
const POPOVER_MAX_WIDTH = 320;
const POPOVER_ABOVE_HEIGHT = 240;

export interface UnifiedCadToolbarProps {
  isRotating: boolean;
  onToggleRotate: () => void;
  wireframe: boolean;
  onToggleWireframe: () => void;
  onResetView: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  activeAngle?: 'iso' | 'top' | 'front' | 'side';
  onSelectAngle?: (angle: 'iso' | 'top' | 'front' | 'side') => void;
  showAnglePresets?: boolean;
  cameraMode?: 'perspective' | 'orthographic';
  onToggleCameraMode?: () => void;
  capabilities?: ViewerCapabilities;
  disabledReasons?: ViewerDisabledReasons;
  cadTools?: ViewerCadToolHandlers;
  className?: string;
}

export const UnifiedCadToolbar: React.FC<UnifiedCadToolbarProps> = ({
  isRotating,
  onToggleRotate,
  wireframe,
  onToggleWireframe,
  onResetView,
  isFullscreen,
  onToggleFullscreen,
  activeAngle = 'iso',
  onSelectAngle,
  showAnglePresets = false,
  cameraMode,
  onToggleCameraMode,
  capabilities = CAD_CAPABILITIES,
  disabledReasons = {},
  cadTools,
  className = '',
}) => {
  const [toolsOpen, setToolsOpen] = useState(false);
  const [layout, setLayout] = useState<PopoverLayout | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  // Popover portal ra ngoài wrapper `overflow-hidden` của viewer để không bị cắt đáy.
  // Thứ tự chọn đích: (1) phần tử fullscreen thật — portal ra body sẽ nằm NGOÀI cây fullscreen
  // nên vô hình; (2) <dialog> Quick view/Asset vì top-layer của nó luôn nằm trên body; (3) body.
  const portalTarget = (): HTMLElement => {
    const fullscreenEl = document.fullscreenElement;
    if (fullscreenEl instanceof HTMLElement) return fullscreenEl;
    return triggerRef.current?.closest('dialog') ?? document.body;
  };

  const measureLayout = (): PopoverLayout => {
    const rect = triggerRef.current?.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(POPOVER_MAX_WIDTH, vw - 2 * POPOVER_GAP);
    if (!rect) return { top: POPOVER_GAP, right: POPOVER_GAP, width, maxHeight: vh - 2 * POPOVER_GAP };

    const right = Math.max(POPOVER_GAP, vw - rect.right);
    const top = rect.bottom + POPOVER_GAP;
    const maxHeight = vh - top - POPOVER_GAP;
    if (maxHeight >= 180) return { top, right, width, maxHeight };

    // Không đủ chỗ dưới nút: mở lên trên, cao tối đa 240px và cuộn được.
    const aboveHeight = Math.min(POPOVER_ABOVE_HEIGHT, rect.top - 2 * POPOVER_GAP);
    if (aboveHeight > maxHeight) {
      return { top: Math.max(POPOVER_GAP, rect.top - POPOVER_GAP - aboveHeight), right, width, maxHeight: aboveHeight };
    }
    return { top, right, width, maxHeight: Math.max(maxHeight, 80) };
  };

  const closeTools = () => {
    setToolsOpen(false);
    triggerRef.current?.focus();
  };

  // Popover công cụ CAD: Esc đóng, pointerdown ngoài đóng, cuộn/resize đóng để không lệch vị trí.
  useEffect(() => {
    if (!toolsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // preventDefault: giữ Esc không đóng luôn <dialog> bao ngoài (Quick view).
        e.preventDefault();
        closeTools();
      }
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!containerRef.current?.contains(target) && !popoverRef.current?.contains(target)) {
        setToolsOpen(false);
      }
    };
    const onViewportChange = (e: Event) => {
      // Bỏ qua scroll bên trong chính popover (mobile cần cuộn danh sách). Resize có
      // `e.target === window` (không phải Node) nên phải kiểm kiểu trước khi `contains`.
      const target = e.target;
      if (target instanceof Node && popoverRef.current?.contains(target)) return;
      setToolsOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('fullscreenchange', onViewportChange);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('fullscreenchange', onViewportChange);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [toolsOpen]);

  // Popover portal là dialog riêng: đưa focus vào phần tử đầu tiên để dùng được bằng bàn phím.
  useEffect(() => {
    if (!toolsOpen) return;
    const raf = requestAnimationFrame(() => {
      const first = popoverRef.current?.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      first?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [toolsOpen]);

  // Công cụ bật nhưng thiếu handler thì coi như chưa hỗ trợ, để không có nút bấm không phản hồi.
  const toolItems = cadToolItems(capabilities, disabledReasons).map((item) =>
    item.enabled && !cadTools?.[item.id]
      ? { ...item, enabled: false, reason: DEFAULT_DISABLED_REASON }
      : item
  );

  const runTool = (id: ViewerCadToolId) => {
    switch (id) {
      case 'measure':
        cadTools?.measure?.onToggle();
        break;
      case 'boundingBox':
        cadTools?.boundingBox?.onToggle();
        break;
      case 'plates': {
        // Nhiều bàn ⇒ danh sách bàn in trong popover (xem render), hàng này không bấm được.
        const plates = cadTools?.plates;
        if (plates && plates.count <= 1) plates.onSelect(0);
        break;
      }
      case 'fit':
        cadTools?.fit?.onRun();
        break;
      case 'capture':
        cadTools?.capture?.onRun();
        break;
      case 'slicer':
        cadTools?.slicer?.onToggle();
        break;
    }
    closeTools();
  };

  return (
    <div
      ref={containerRef}
      className={`relative flex items-center gap-1.5 rounded-md border border-line bg-surface/95 p-1.5 text-fg shadow-e2 backdrop-blur-md ${className}`}
    >
      {/* Optional Angle Presets (ISO, TOP, FRONT, SIDE) */}
      {showAnglePresets && onSelectAngle && (
        <div className="hidden sm:flex items-center gap-0.5 rounded-sm border border-line bg-surface-muted p-0.5 mr-1 text-xs font-mono">
          {(['iso', 'top', 'front', 'side'] as const).map((ang) => (
            <button
              key={ang}
              type="button"
              onClick={() => onSelectAngle(ang)}
              className={`px-2 py-0.5 rounded-sm uppercase font-bold transition-colors active:scale-[0.97] select-none cursor-pointer ${
                activeAngle === ang
                  ? 'bg-primary text-primary-fg'
                  : 'text-fg-muted hover:text-fg'
              }`}
              title={`Góc nhìn ${VIEW_ANGLE_LABEL[ang]}`}
              aria-label={`Góc nhìn ${VIEW_ANGLE_LABEL[ang]}`}
              aria-pressed={activeAngle === ang}
            >
              {VIEW_ANGLE_LABEL[ang]}
            </button>
          ))}
        </div>
      )}

      {/* Camera Mode Toggle (Perspective / Orthographic) */}
      {capabilities.orthographic && onToggleCameraMode && (
        <button
          type="button"
          onClick={onToggleCameraMode}
          aria-pressed={cameraMode === 'orthographic'}
          title={
            cameraMode === 'orthographic'
              ? 'Chuyển sang phối cảnh'
              : 'Chuyển sang trực giao'
          }
          className={`inline-flex h-10 w-10 max-md:size-11 items-center justify-center rounded-md hover:bg-surface-muted transition-colors active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
            cameraMode === 'orthographic'
              ? 'bg-primary text-primary-fg'
              : 'text-fg-muted hover:text-fg'
          }`}
          aria-label={cameraMode === 'orthographic' ? 'Chuyển sang phối cảnh' : 'Chuyển sang trực giao'}
        >
          <Icon name={cameraMode === 'orthographic' ? 'crop_square' : 'deployed_code'} size={18} />
        </button>
      )}

      {/* Auto Rotate 360° Toggle */}
      <button
        type="button"
        onClick={onToggleRotate}
        title={isRotating ? 'Dừng xoay 360°' : 'Bật xoay 360° tự động'}
        aria-pressed={isRotating}
        className={`inline-flex h-10 w-10 max-md:size-11 items-center justify-center rounded-md hover:bg-surface-muted transition-colors active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
          isRotating ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg'
        }`}
        aria-label={isRotating ? 'Dừng xoay tự động 360°' : 'Bật xoay tự động 360°'}
      >
        <Icon name="360" size={18} />
      </button>

      {/* Wireframe / Solid Toggle */}
      <button
        type="button"
        onClick={onToggleWireframe}
        title={wireframe ? 'Chuyển sang chế độ đặc' : 'Chuyển sang chế độ khung dây'}
        aria-pressed={wireframe}
        className={`inline-flex h-10 w-10 max-md:size-11 items-center justify-center rounded-md hover:bg-surface-muted transition-colors active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
          wireframe ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg'
        }`}
        aria-label={wireframe ? 'Chuyển sang chế độ đặc' : 'Chuyển sang chế độ khung dây'}
      >
        <Icon name="grid_4x4" size={18} />
      </button>

      {/* Reset Camera View */}
      <button
        type="button"
        onClick={onResetView}
        title="Đặt lại góc nhìn chuẩn"
        className="inline-flex h-10 w-10 max-md:size-11 items-center justify-center rounded-md hover:bg-surface-muted text-fg-muted hover:text-fg transition-colors active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        aria-label="Đặt lại góc nhìn chuẩn"
      >
        <Icon name="center_focus_strong" size={18} />
      </button>

      {/* Fullscreen Toggle */}
      {capabilities.fullscreen && onToggleFullscreen && (
        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Thoát toàn màn hình khung 3D' : 'Mở toàn màn hình khung 3D'}
          className="inline-flex h-10 w-10 max-md:size-11 items-center justify-center rounded-md hover:bg-surface-muted text-fg-muted hover:text-fg transition-colors active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          aria-label={isFullscreen ? 'Thoát toàn màn hình khung 3D' : 'Mở toàn màn hình khung 3D'}
        >
          <Icon name={isFullscreen ? 'fullscreen_exit' : 'fullscreen'} size={18} />
        </button>
      )}

      {/* CAD Tools Popover (portal — không bị `overflow-hidden` của viewer cắt) */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (toolsOpen) {
            setToolsOpen(false);
            return;
          }
          setLayout(measureLayout());
          setToolsOpen(true);
        }}
        aria-expanded={toolsOpen}
        aria-haspopup="dialog"
        title="Mở công cụ CAD"
        aria-label="Mở công cụ CAD"
        className={`inline-flex h-10 w-10 max-md:size-11 items-center justify-center rounded-md hover:bg-surface-muted transition-colors active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
          toolsOpen ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg'
        }`}
      >
        <Icon name="handyman" size={18} />
      </button>

      {toolsOpen && layout && createPortal(
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Công cụ CAD"
          // Modal backdrop coi mọi điểm nằm ngoài rect panel là click nền (đóng modal). Popover
          // portal vào <dialog> nên phải chặn pointer/click tại đây, không thì các hàng menu thò
          // ra ngoài panel sẽ đóng Quick view/Asset. Document vẫn nhận click ngoài popover.
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: layout.top,
            right: layout.right,
            width: layout.width,
            maxHeight: layout.maxHeight,
          }}
          className="z-modal flex flex-col overflow-y-auto overscroll-contain rounded-md border border-line bg-surface p-1.5 text-fg shadow-e2"
        >
          <div className="sticky top-0 flex items-center justify-between bg-surface px-2 py-1 pb-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-fg-muted">Công cụ CAD</span>
            <button
              type="button"
              onClick={closeTools}
              aria-label="Đóng công cụ CAD"
              className="inline-flex size-7 max-md:size-11 items-center justify-center rounded-sm text-fg-muted hover:bg-surface-muted hover:text-fg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
          {/* Góc nhìn: đường truy cập thay thế khi toolbar hẹp (hàng preset chính ẩn dưới `sm`). */}
          {onSelectAngle && (
            <div className="mb-1 rounded-sm border-b border-line px-2 py-1.5">
              <span className="block font-mono text-xs uppercase tracking-wider text-fg-muted">Góc nhìn</span>
              <div className="mt-1 grid grid-cols-4 gap-1">
                {(['iso', 'top', 'front', 'side'] as const).map((ang) => (
                  <button
                    key={ang}
                    type="button"
                    onClick={() => {
                      onSelectAngle(ang);
                      closeTools();
                    }}
                    aria-pressed={activeAngle === ang}
                    aria-label={`Góc nhìn ${VIEW_ANGLE_LABEL[ang]}`}
                    className={`h-8 max-md:min-h-11 rounded-sm border border-line px-1 text-xs font-mono font-bold uppercase transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                      activeAngle === ang
                        ? 'bg-primary text-primary-fg'
                        : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
                    }`}
                  >
                    {VIEW_ANGLE_LABEL[ang]}
                  </button>
                ))}
              </div>
            </div>
          )}
          {toolItems.map((item) => {
            const plates = cadTools?.plates;
            // Nhiều bàn in ⇒ danh sách bàn chọn trực tiếp thay cho hành vi chuyển vòng.
            if (item.id === 'plates' && item.enabled && plates && plates.count > 1) {
              return (
                <div key={item.id} className="rounded-sm px-2 py-1.5">
                  <span className="flex items-center gap-2 text-sm font-medium text-fg">
                    <Icon name={CAD_TOOL_ICON.plates} size={16} className="shrink-0" />
                    {item.label}
                  </span>
                  <div className="mt-1 flex flex-wrap gap-1 font-mono">
                    {[0, ...Array.from({ length: plates.count }, (_, i) => i + 1)].map((idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          plates.onSelect(idx);
                          closeTools();
                        }}
                        aria-pressed={plates.activeIndex === idx}
                        className={`h-8 max-md:min-h-11 rounded-sm border border-line px-2 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                          plates.activeIndex === idx
                            ? 'bg-primary text-primary-fg'
                            : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
                        }`}
                      >
                        {idx === 0 ? 'Tất cả' : `Bàn ${plates.ids?.[idx - 1] ?? idx}`}
                      </button>
                    ))}
                  </div>
                </div>
              );
            }
            const toggle =
              item.id === 'measure'
                ? cadTools?.measure
                : item.id === 'boundingBox'
                  ? cadTools?.boundingBox
                  : item.id === 'slicer'
                    ? cadTools?.slicer
                    : undefined;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!item.enabled}
                aria-disabled={!item.enabled}
                aria-pressed={toggle ? toggle.active : undefined}
                onClick={() => runTool(item.id)}
                title={item.enabled ? item.label : item.reason ?? undefined}
                className={`flex w-full items-start gap-2 rounded-sm px-2 py-1.5 max-md:min-h-11 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                  !item.enabled
                    ? 'cursor-not-allowed text-fg-muted opacity-70'
                    : toggle?.active
                      ? 'cursor-pointer border border-primary/40 bg-primary-tint text-fg'
                      : 'cursor-pointer text-fg hover:bg-surface-muted'
                }`}
              >
                <Icon name={CAD_TOOL_ICON[item.id]} size={16} className="mt-0.5 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{item.label}</span>
                  {!item.enabled && item.reason && (
                    <span className="block text-xs text-fg-muted">{item.reason}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>,
        portalTarget()
      )}
    </div>
  );
};
