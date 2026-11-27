/** Esc ưu tiên: fullscreen thắng modal/popover, modal thắng khi không fullscreen. */
export type EscapeTarget = 'fullscreen' | 'modal' | 'none';

export function resolveEscapeTarget(input: {
  isFullscreen: boolean;
  hasModal: boolean;
}): EscapeTarget {
  if (input.isFullscreen) return 'fullscreen';
  return input.hasModal ? 'modal' : 'none';
}
