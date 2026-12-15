// Tệp 3D THẬT của sản phẩm — chỉ tải được khi người xem có quyền (chủ tệp, người đã mua, admin).
// `three`/bộ đọc lưới được nạp động: file này nằm trong chunk của trang sản phẩm.
import { useEffect, useState } from 'react';
import type { Object3D } from 'three';
import { useAuth } from '@frontend/context/AuthContext';
import { getProductModelFile } from './useOrdersData';

export interface ProductModelSource {
  productId?: string;
  /** Đường dẫn đã biết trong kho (thư viện tệp đã mua). */
  storagePath?: string;
  /** Tệp đang ở máy người dùng (bước đăng sản phẩm). */
  file?: File | null;
}

export interface ProductModelState {
  status: 'loading' | 'none' | 'ready' | 'error';
  object: Object3D | null;
  message?: string;
}

const NONE: ProductModelState = { status: 'none', object: null };

export function useProductModel({ productId, storagePath, file }: ProductModelSource): ProductModelState {
  const { user } = useAuth();
  const [state, setState] = useState<ProductModelState & { key?: string }>(NONE);
  const key = file
    ? `${file.name}:${file.size}:${file.lastModified}`
    : user && (productId || storagePath)
      ? `${user.id}:${productId ?? ''}:${storagePath ?? ''}`
      : '';

  useEffect(() => {
    if (!key) return;
    let alive = true;
    setState({ status: 'loading', object: null, key });
    (async () => {
      let source = file ?? null;
      if (!source) {
        const found = await getProductModelFile({ productId, storagePath });
        if (!found) return null;
        const response = await fetch(found.url);
        if (!response.ok) throw new Error(`Kho tệp trả lỗi ${response.status}.`);
        source = new File([await response.blob()], found.name);
      }
      const { loadModelObject } = await import('@frontend/three/loadModelObject');
      return loadModelObject(source);
    })()
      .then((object) => {
        if (alive) setState(object ? { status: 'ready', object, key } : { ...NONE, key });
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : 'Lỗi không xác định.';
        if (alive) setState({ status: 'error', object: null, message, key });
      });
    return () => {
      alive = false;
    };
  }, [key]);

  // Đổi sản phẩm/đăng xuất: không để lại mô hình của khoá cũ dù chỉ một khung hình.
  if (!key) return NONE;
  return state.key === key ? state : { status: 'loading', object: null };
}
