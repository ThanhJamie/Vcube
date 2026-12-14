import { useEffect, useRef, useState } from 'react';
import { isMockMarketplace } from '@backend/marketplace/mode';
import { useAuth } from '@frontend/context/AuthContext';
import { attachPrintFile } from '@frontend/lib/printFileCart';
import type { AnalysisFile, CartItem } from '@/types';
import { uploadPrintFile } from './useOrdersData';

export type PrintUploadStatus = { kind: 'idle' | 'uploading' | 'login' } | { kind: 'error'; message: string };

/**
 * Tệp + thông số của khách vãng lai, giữ trong RAM của tab qua lượt đăng nhập (mất khi tải lại
 * trang: `File` không lưu được vào localStorage).
 */
let pending: { file: File; config: unknown } | null = null;

export function useQuotePrintUpload<C>(
  file: AnalysisFile | null,
  config: C,
  restore: (file: File, config: C) => void,
  onShowToast: (message: string) => void,
) {
  const { isLoggedIn } = useAuth();
  const [status, setStatus] = useState<PrintUploadStatus>({ kind: 'idle' });
  const busy = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const saved = pending;
    pending = null;
    if (saved) restore(saved.file, saved.config as C);
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => setStatus({ kind: 'idle' }), [file?.id]);

  /** `add` chỉ chạy khi tệp đã nằm trên kho; `then` bỏ qua nếu khách đã rời màn. */
  const attach = async (item: CartItem, add: (item: CartItem) => void, then?: () => void) => {
    // Demo không có kho tệp.
    if (isMockMarketplace()) {
      add(item);
      then?.();
      return;
    }
    if (busy.current) {
      onShowToast('Đang tải tệp in, vui lòng đợi…');
      return;
    }
    busy.current = true;
    const source = file?.sourceFile;
    const result = await attachPrintFile(item, source, isLoggedIn, (f) => {
      setStatus({ kind: 'uploading' });
      return uploadPrintFile(f);
    });
    busy.current = false;
    if (result.kind === 'ready') {
      setStatus({ kind: 'idle' });
      add(result.item);
      if (mounted.current) then?.();
    } else if (result.kind === 'login') {
      pending = source ? { file: source, config } : null;
      setStatus({ kind: 'login' });
      onShowToast('Đăng nhập để gửi tệp in cùng đơn hàng.');
    } else {
      setStatus(result);
      onShowToast(result.message);
    }
  };

  return { status, attach };
}
