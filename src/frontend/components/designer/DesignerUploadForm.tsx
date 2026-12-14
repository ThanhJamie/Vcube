/**
 * DesignerUploadForm — phần TRÌNH BÀY form bước 2/3 của DesignerUploadWizardTab (M2-01).
 *
 * Tách khỏi wizard để giữ file ≤800 dòng. State/validate/upload/mock đều do wizard giữ;
 * component này chỉ render và gọi callback. Mock mode không upload file/ảnh thật — chỉ
 * hiển thị nhãn DEMO và metadata tệp mô phỏng. Hành vi live/mock không đổi.
 */
import React from 'react';
import { Button, Field, Icon, Input, Select } from '@frontend/ui';
import { EMPTY_VALUE, formatNumber } from '@frontend/lib/format';
import { safeImageUrl } from '@frontend/lib/productImage';
import { ThreeModelViewer } from '../LazyThreeModelViewer';

/** Nhãn VI cho `category` (slug kỹ thuật trong DB) — không render thô `mechanical`/`iot`… */
const CATEGORY_LABELS: Record<string, string> = {
  mechanical: 'Cơ khí',
  iot: 'Vỏ hộp IoT',
  robotics: 'Robot',
  art: 'Nghệ thuật',
  tools: 'Công cụ',
};

export interface DesignerUploadFormProps {
  onSubmit: (e: React.FormEvent) => void;
  mockMode: boolean;
  selectedCategory: string;
  setSelectedCategory: (value: string) => void;
  selectedModelType: 'gear' | 'case' | 'figurine' | 'bracket' | 'drone';
  uploadedFileName: string;
  uploadedFileSize: string;
  isParsing: boolean;
  checksum: string | null;
  parseSummary: { triangles: number; volumeCm3: number; dimensions: string } | null;
  /** `undefined` = chưa phân tích; `null` = parser không kết luận được. */
  isWatertight: boolean | null | undefined;
  fileFormat: string;
  modelName: string;
  setModelName: (value: string) => void;
  modelDesc: string;
  setModelDesc: (value: string) => void;
  tags: string[];
  newTagInput: string;
  setNewTagInput: (value: string) => void;
  handleAddTag: (e: React.KeyboardEvent) => void;
  handleRemoveTag: (tag: string) => void;
  licenseType: 'Standard' | 'Commercial' | 'Exclusive';
  setLicenseType: (value: 'Standard' | 'Commercial' | 'Exclusive') => void;
  standardPrice: string;
  setStandardPrice: (value: string) => void;
  physicalPrice: string;
  setPhysicalPrice: (value: string) => void;
  images: string[];
  imageError: string;
  isUploadingImage: boolean;
  handleImagesSelected: (files: File[]) => void | Promise<void>;
  handleMakePrimaryImage: (url: string) => void;
  handleRemoveImage: (url: string) => void;
  isSubmitting: boolean;
  publishPhase: 'idle' | 'uploading' | 'saving' | 'done' | 'error';
  handleCancelWizard: () => void;
  designerRoyaltyPercent: number | null;
}

export const DesignerUploadForm: React.FC<DesignerUploadFormProps> = ({
  onSubmit,
  mockMode,
  selectedCategory,
  setSelectedCategory,
  selectedModelType,
  uploadedFileName,
  uploadedFileSize,
  isParsing,
  checksum,
  parseSummary,
  isWatertight,
  fileFormat,
  modelName,
  setModelName,
  modelDesc,
  setModelDesc,
  tags,
  newTagInput,
  setNewTagInput,
  handleAddTag,
  handleRemoveTag,
  licenseType,
  setLicenseType,
  standardPrice,
  setStandardPrice,
  physicalPrice,
  setPhysicalPrice,
  images,
  imageError,
  isUploadingImage,
  handleImagesSelected,
  handleMakePrimaryImage,
  handleRemoveImage,
  isSubmitting,
  publishPhase,
  handleCancelWizard,
  designerRoyaltyPercent,
}) => (
        <form onSubmit={onSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: 3D Preview & Specs */}
          <div className="space-y-4 lg:col-span-5">
            <div className="space-y-3 rounded-lg border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-sm border border-line bg-primary-tint px-2 py-0.5 font-mono text-xs uppercase text-fg">
                    {CATEGORY_LABELS[selectedCategory] ?? selectedCategory}
                  </span>
                  <span className="rounded-sm bg-primary px-2 py-0.5 font-mono text-xs text-primary-fg">
                    V1.0
                  </span>
                </div>
                <span className="truncate font-mono text-xs text-fg-muted">
                  {uploadedFileName ? `${uploadedFileName}${uploadedFileSize ? ` • ${uploadedFileSize}` : ''}` : 'Chưa chọn tệp'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-fg-subtle">
                <Icon name={mockMode ? 'info' : 'lock'} size={14} aria-hidden="true" />
                <span>
                  {mockMode
                    ? 'DEMO — chỉ metadata tệp; không có object trong Storage'
                    : 'Kho riêng tư cad-files · chỉ bạn và quản trị đọc được'}
                </span>
                {isParsing ? <span>· Đang phân tích lưới…</span> : null}
                {!isParsing && checksum ? (
                  <span className="font-mono">· SHA-256 {checksum.slice(0, 12)}…</span>
                ) : null}
              </div>

              <div className="rounded-lg border border-line bg-surface-muted p-2">
                <ThreeModelViewer
                  modelType={selectedModelType}
                  color="#E0DDD5"
                  variant="review"
                  displayName={uploadedFileName || 'Tệp đang tải'}
                  className="h-[280px] w-full"
                />
              </div>
              <p className="font-mono text-xs leading-relaxed text-fg-muted">
                Mô hình minh hoạ theo danh mục — không phải tệp CAD gốc.
              </p>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="rounded-md border border-line-subtle bg-surface-muted p-2.5">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-fg-muted">THỂ TÍCH LƯỚI</span>
                  <span className="font-mono text-sm font-semibold text-fg-subtle">
                    {parseSummary ? `${parseSummary.volumeCm3.toFixed(2)} cm³` : isParsing ? 'Đang đo…' : '—'}
                  </span>
                </div>
                <div className="rounded-md border border-line-subtle bg-surface-muted p-2.5">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-fg-muted">KÍCH THƯỚC (X,Y,Z)</span>
                  <span className="font-mono text-sm font-semibold text-fg-subtle">
                    {parseSummary ? parseSummary.dimensions : isParsing ? 'Đang đo…' : '—'}
                  </span>
                </div>
                <div className="rounded-md border border-line-subtle bg-surface-muted p-2.5">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-fg-muted">
                    ĐỘ KÍN NƯỚC
                  </span>
                  <span className="flex items-center gap-0.5 text-sm font-semibold text-fg-subtle">
                    {isWatertight === true
                      ? 'Kín (watertight)'
                      : isWatertight === false
                        ? 'Có lỗ hổng lưới'
                        : isParsing
                          ? 'Đang phân tích…'
                          : '— Chưa phân tích'}
                  </span>
                </div>
                <div className="rounded-md border border-line-subtle bg-surface-muted p-2.5">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-fg-muted">ĐỊNH DẠNG &amp; TAM GIÁC</span>
                  <span className="font-mono text-sm font-semibold text-fg">
                    {fileFormat || '—'}
                    {parseSummary ? ` · ${formatNumber(parseSummary.triangles, { maximumFractionDigits: 0 })} tam giác` : ''}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Identity, Licensing, Pricing */}
          <div className="space-y-5 lg:col-span-7">
            {/* Section 0 — Ảnh listing (B-5): upload thật lên bucket public, ảnh đầu là ảnh chính */}
            <div className="space-y-3 rounded-lg border border-line bg-surface p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-2">
                <h3 className="text-base font-semibold tracking-tight text-fg">
                  Ảnh sản phẩm{' '}
                  <span className="text-xs font-normal text-fg-muted">
                    {mockMode
                      ? '· DEMO — không upload ảnh thật'
                      : '· bắt buộc ≥1, ảnh đầu là ảnh chính'}
                  </span>
                </h3>
                {mockMode ? (
                  <span className="inline-flex min-h-10 items-center rounded-md border border-line bg-surface-muted px-3 text-xs font-medium text-fg-muted">
                    DEMO — bỏ qua ảnh
                  </span>
                ) : (
                  <>
                    <label htmlFor="designer-product-images" className={`inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-sm font-semibold text-primary-fg shadow-e1 transition-colors duration-200 focus-within:ring-2 focus-within:ring-ring ${isUploadingImage ? 'pointer-events-none opacity-60' : 'hover:bg-primary-hover'}`}>
                      <Icon name="photo_library" size={16} />
                      {isUploadingImage ? 'ĐANG TẢI ẢNH…' : 'THÊM ẢNH'}
                    </label>
                    <input id="designer-product-images" type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only"
                      onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length > 0) void handleImagesSelected(files); }} />
                  </>
                )}
              </div>

              {images.length === 0 ? (
                <p className="rounded-md border border-dashed border-line-control bg-surface-muted/40 px-3 py-6 text-center text-sm text-fg-muted">
                  {mockMode
                    ? 'DEMO — ấn phẩm mô phỏng không kèm ảnh thật.'
                    : 'Chưa có ảnh — cần ít nhất 1 ảnh thật để gửi duyệt ấn phẩm.'}
                </p>
              ) : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {images.map((url, index) => (
                    <li key={url} className="min-w-0 overflow-hidden rounded-md border border-line bg-surface-muted">
                      {safeImageUrl(url) ? (
                        <img src={safeImageUrl(url)} alt={index === 0 ? `Ảnh chính: ${modelName || 'sản phẩm'}` : `Ảnh ${index + 1}`} className="aspect-square w-full object-cover" />
                      ) : (
                        <span className="grid aspect-square w-full place-items-center bg-surface-muted text-fg-muted"><Icon name="photo_library" size={20} /></span>
                      )}
                      <div className="flex items-center justify-between gap-1 p-1.5">
                        {index === 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-sm bg-primary-tint px-1.5 py-0.5 text-xs font-semibold text-primary"><Icon name="star" size={12} /> ẢNH CHÍNH</span>
                        ) : (
                          <button type="button" onClick={() => handleMakePrimaryImage(url)} className="rounded-sm px-1 py-0.5 text-xs font-medium text-fg-muted transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Đặt làm chính</button>
                        )}
                        <button type="button" onClick={() => handleRemoveImage(url)} aria-label={`Xoá ảnh ${index + 1}`} className="grid size-7 shrink-0 place-items-center rounded-sm text-fg-muted transition-colors hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Icon name="delete" size={14} /></button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {imageError ? <p role="alert" className="text-xs font-medium text-danger">{imageError}</p> : null}
              <p className="text-xs text-fg-muted">
                {mockMode
                  ? 'DEMO — không upload ảnh lên Supabase Storage.'
                  : 'PNG, JPG/JPEG, WEBP · tối đa 10 MB mỗi ảnh · lưu ở kho ảnh công khai của Laytr1x.'}
              </p>
            </div>

            {/* Section 1: Identity */}
            <div className="space-y-4 rounded-lg border border-line bg-surface p-6">
              <h3 className="border-b border-line-subtle pb-2 text-base font-semibold tracking-tight text-fg">
                1. Thông tin bản vẽ &amp; danh mục
              </h3>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Tên Ấn Phẩm" required>
                  {(control) => (
                    <Input
                      {...control}
                      type="text"
                      value={modelName}
                      onChange={(e) => setModelName(e.target.value)}
                    />
                  )}
                </Field>

                <Field label="Danh Mục">
                  {(control) => (
                    <Select
                      {...control}
                      value={selectedCategory}
                      onChange={(e) => setSelectedCategory(e.target.value)}
                      options={[
                        { value: 'mechanical', label: 'Cơ khí chính xác' },
                        { value: 'iot', label: 'Vỏ hộp IoT & Thiết bị điện tử' },
                        { value: 'robotics', label: 'Robot & Tự động hóa' },
                        { value: 'art', label: 'Nghệ thuật & Điêu khắc' },
                        { value: 'tools', label: 'Dụng cụ & Đồ gá kỹ thuật' },
                      ]}
                    />
                  )}
                </Field>
              </div>

              <Field label="Mô tả kỹ thuật &amp; hướng dẫn in">
                {(control) => (
                  <textarea
                    {...control}
                    rows={3}
                    value={modelDesc}
                    onChange={(e) => setModelDesc(e.target.value)}
                    className="w-full rounded-md border border-line-control bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-subtle focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                )}
              </Field>

              <div>
                <span className="mb-1 block text-sm font-medium text-fg">
                  Thẻ phân loại
                </span>
                <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-md border border-line-control bg-surface p-2">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-sm bg-primary-tint px-2 py-0.5 text-xs text-fg"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        aria-label={`Xoá thẻ ${tag}`}
                        className="rounded-sm text-fg-muted transition-colors hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    placeholder="Thêm thẻ (nhấn Enter)…"
                    aria-label="Thêm thẻ phân loại"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    onKeyDown={handleAddTag}
                    className="min-w-[100px] flex-1 border-none bg-transparent p-0 text-sm text-fg placeholder:text-fg-subtle rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Licensing */}
            <div className="space-y-3 rounded-lg border border-line bg-surface p-6">
              <h3 className="border-b border-line-subtle pb-2 text-base font-semibold tracking-tight text-fg">
                2. Giấy phép bản quyền
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label
                  className={`cursor-pointer rounded-lg border p-4 transition-colors duration-200 ${
                    licenseType === 'Standard'
                      ? 'border-primary bg-primary-tint ring-1 ring-primary'
                      : 'border-line hover:border-fg-subtle'
                  }`}
                >
                  <input
                    type="radio"
                    name="license_type"
                    className="sr-only"
                    checked={licenseType === 'Standard'}
                    onChange={() => setLicenseType('Standard')}
                  />
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-sm font-semibold text-fg">Tiêu chuẩn (cá nhân)</span>
                    <Icon name="shield" size={16} className="text-fg-muted" />
                  </div>
                  <p className="text-sm leading-relaxed text-fg-muted">
                    Chỉ dùng in cá nhân. Không được bán lại thành phẩm vật lý hoặc chia sẻ tệp nguồn.
                  </p>
                </label>

                <label
                  className={`cursor-pointer rounded-lg border p-4 transition-colors duration-200 ${
                    licenseType === 'Commercial'
                      ? 'border-primary bg-primary-tint ring-1 ring-primary'
                      : 'border-line hover:border-fg-subtle'
                  }`}
                >
                  <input
                    type="radio"
                    name="license_type"
                    className="sr-only"
                    checked={licenseType === 'Commercial'}
                    onChange={() => setLicenseType('Commercial')}
                  />
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-sm font-semibold text-fg">Thương mại</span>
                    <Icon name="verified" size={16} className="text-fg-muted" />
                  </div>
                  <p className="text-sm leading-relaxed text-fg-muted">
                    Cho phép sản xuất và thương mại hóa thành phẩm vật lý. Tác giả nhận hoa hồng trọn
                    đời.
                  </p>
                </label>
              </div>
            </div>

            {/* Section 3: Pricing Strategy */}
            <div className="space-y-4 rounded-lg border border-line bg-surface p-6">
              <h3 className="border-b border-line-subtle pb-2 text-base font-semibold tracking-tight text-fg">
                3. Chiến lược định giá (tệp số &amp; in vật lý)
              </h3>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Field label="Giá tải tệp thiết kế số (STL/STEP)">
                    {(control) => (
                      <div className="relative">
                        <Input
                          {...control}
                          type="number"
                          numeric
                          value={standardPrice}
                          onChange={(e) => setStandardPrice(e.target.value)}
                          className="pr-12 font-semibold"
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-fg-muted">
                          ₫
                        </span>
                      </div>
                    )}
                  </Field>
                  {designerRoyaltyPercent !== null ? (
                    <p className="mt-1 text-xs text-fg-muted">
                      Tác giả thực nhận: <strong>{EMPTY_VALUE}</strong> — tỉ lệ bản quyền tệp số
                      theo cấu hình giá: <strong>{designerRoyaltyPercent}%</strong>; số tiền quyết
                      toán tính theo công thức giá của Laytr1x.
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-fg-muted">
                      Tác giả thực nhận: <strong>{EMPTY_VALUE}</strong> — tỉ lệ bản quyền tệp số
                      chưa được cấu hình trong giá, Laytr1x công bố khi quyết toán.
                    </p>
                  )}
                </div>

                <div>
                  <Field label="Giá in 3D vật lý thành phẩm">
                    {(control) => (
                      <div className="relative">
                        <Input
                          {...control}
                          type="number"
                          numeric
                          value={physicalPrice}
                          onChange={(e) => setPhysicalPrice(e.target.value)}
                          className="pr-12 font-semibold"
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-xs text-fg-muted">
                          ₫
                        </span>
                      </div>
                    )}
                  </Field>
                  <p className="mt-1 text-xs text-fg-muted">
                    Kênh in: tỉ lệ/cách trả tác giả cho bản in chưa được PO chốt — tỉ lệ trên chỉ
                    áp dụng cho tệp số.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <Button type="button" variant="secondary" onClick={handleCancelWizard}>
                Hủy Bỏ
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={isSubmitting}
                leadingIcon={
                  <Icon name={mockMode ? 'save' : 'cloud_upload'} size={16} />
                }
              >
                {isSubmitting
                  ? mockMode
                    ? 'ĐANG LƯU METADATA DEMO…'
                    : publishPhase === 'uploading'
                      ? 'ĐANG TẢI TỆP LÊN KHO…'
                      : 'ĐANG LƯU HỒ SƠ FILE…'
                  : mockMode
                    ? 'LƯU METADATA DEMO (KHÔNG UPLOAD)'
                    : 'XUẤT BẢN VÀO DANH MỤC'}
              </Button>
            </div>
          </div>
        </form>
);
