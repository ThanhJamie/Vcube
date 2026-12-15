import React from 'react';
import { ThreeModelViewer } from './LazyThreeModelViewer';
import { Icon } from '@frontend/ui';
import { useProductModel, type ProductModelSource, type ProductModelState } from '@frontend/hooks/useProductModel';

/**
 * Khung xem của một sản phẩm: dựng từ TỆP THẬT khi người xem có quyền, ngược lại chỉ hiện ảnh.
 * Không bao giờ thay bằng khối minh hoạ.
 */
export const ProductModelViewer: React.FC<
  ProductModelSource & { name: string; image?: string; color?: string; className?: string }
> = ({ productId, storagePath, file, name, image, color, className = 'h-[320px] w-full' }) => {
  const model = useProductModel({ productId, storagePath, file });

  if (model.status === 'ready') {
    return (
      <ThreeModelViewer object={model.object} color={color} displayName={name} variant="review" className={className} />
    );
  }

  const note =
    model.status === 'loading'
      ? 'Đang tải mô hình 3D…'
      : model.status === 'error'
        ? `Không dựng được mô hình 3D: ${model.message}`
        : 'Mô hình 3D chỉ hiện cho chủ thiết kế và người đã mua tệp CAD.';

  return (
    <div className={`flex flex-col overflow-hidden bg-surface-muted ${className}`}>
      {image ? (
        <img src={image} alt={name} className="min-h-0 w-full flex-1 object-contain" />
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <Icon name="photo_library" size={28} className="text-fg-subtle" aria-hidden="true" />
        </div>
      )}
      <p role="status" className="px-3 py-2 text-center text-xs leading-relaxed text-fg-muted">
        {note}
      </p>
    </div>
  );
};

/** Một dòng giải thích vì sao trang sản phẩm chưa có khung 3D. */
export const ProductModelNote: React.FC<{ model: ProductModelState; forSale: boolean }> = ({ model, forSale }) => {
  if (model.status === 'ready' || (model.status === 'none' && !forSale)) return null;
  return (
    <p role="status" className="text-xs leading-relaxed text-fg-muted">
      {model.status === 'loading'
        ? 'Đang tải mô hình 3D của bạn…'
        : model.status === 'error'
          ? `Không dựng được mô hình 3D: ${model.message}`
          : 'Mô hình 3D dựng từ tệp gốc mở sau khi bạn mua tệp CAD.'}
    </p>
  );
};
