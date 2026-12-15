// W-14 P2 — hook media query cục bộ (không thêm dependency, không dùng context toàn cục).
// Vite SPA: lần render đầu đọc thẳng `window.matchMedia` nên không có nháy layout khi tải trang
// (không có bước hydration như SSR); sau đó theo dõi sự kiện `change` để resize 390↔1440 cập nhật đúng.
import { useEffect, useState } from 'react';

/** Mốc `xl`: dưới 1280px (còn trừ sidebar) bảng 6 cột bị bóp/cắt cột thao tác ⇒ dùng card. */
export const DESKTOP_MEDIA_QUERY = '(min-width: 1280px)';

/** `true` khi viewport khớp `query`; an toàn khi `matchMedia` không tồn tại (test/SSR). */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    // Đồng bộ lại ngay sau khi mount: query có thể đổi giữa render và effect.
    setMatches(mql.matches);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    // Safari < 14 chỉ có API cũ.
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, [query]);

  return matches;
}

/** Đang ở breakpoint desktop (`>=xl`, 1280px) — nơi chỉ được mount bảng + phiếu việc desktop. */
export function useIsDesktop(): boolean {
  return useMediaQuery(DESKTOP_MEDIA_QUERY);
}
