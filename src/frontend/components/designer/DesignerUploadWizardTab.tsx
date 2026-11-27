import React, { useState } from 'react';
import { Product } from '../../../types';
import { Icon } from '@frontend/ui';
import { useAuth } from '@frontend/context/AuthContext';
import { AssetService } from '@backend/services/assetService';
import { useDesignerRoyaltyPercent } from '@frontend/hooks/useSettings';
import {
  removeProductImage,
  uploadProductImage,
} from '@backend/services/productImageService';
import {
  buildCadStoragePath,
  computeSha256Hex,
  getCadFileStorage,
  formatCadFileSize,
  isMeshParseable,
  validateCadFile,
} from '@backend/integrations/fileStorage';
import { parse3DFile } from '../../../utils/meshParser';
import { DesignerUploadForm } from './DesignerUploadForm';

export interface DesignerUploadWizardTabProps {
  onAddNewProduct: (product: Product) => void | Promise<void>;
  onShowToast: (message: string) => void;
  currentDesignerName: string;
  designerAvatar?: string;
  /** Mock mode: chỉ lưu metadata + tên tệp demo; KHÔNG upload Storage/CAD thật. */
  mockMode?: boolean;
  onCancel?: () => void;
}

export const DesignerUploadWizardTab: React.FC<DesignerUploadWizardTabProps> = ({
  onAddNewProduct,
  onShowToast,
  currentDesignerName,
  designerAvatar,
  mockMode = false,
  onCancel,
}) => {
  // Wizard state: 1: Upload, 2: Configure & 3D, 3: Pricing & Publish
  // TẤT CẢ bắt đầu TRỐNG — không prefill file/mesh/giá bịa (data-honesty).
  const [wizardStep, setWizardStep] = useState<number>(1);
  const [modelName, setModelName] = useState('');
  const [modelDesc, setModelDesc] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [licenseType, setLicenseType] = useState<'Standard' | 'Commercial' | 'Exclusive'>(
    'Standard'
  );
  const [standardPrice, setStandardPrice] = useState('');
  const [physicalPrice, setPhysicalPrice] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('mechanical');
  const [selectedModelType, setSelectedModelType] = useState<
    'gear' | 'case' | 'figurine' | 'bracket' | 'drone'
  >('gear');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [uploadedFileSize, setUploadedFileSize] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  /** Tệp thật đang chờ upload (FL-2a) — KHÔNG chỉ tên/dung lượng như bản cũ. */
  const [cadFile, setCadFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [fileFormat, setFileFormat] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [checksum, setChecksum] = useState<string | null>(null);
  const [parseSummary, setParseSummary] = useState<{
    triangles: number;
    volumeCm3: number;
    dimensions: string;
  } | null>(null);
  /** `undefined` = chưa phân tích; `null` = parser không kết luận được (giữ trung thực). */
  const [isWatertight, setIsWatertight] = useState<boolean | null | undefined>(undefined);
  const [publishPhase, setPublishPhase] = useState<'idle' | 'uploading' | 'saving' | 'done' | 'error'>('idle');
  /** Ảnh listing (B-5): URL public, ảnh ĐẦU là ảnh chính; `imagePaths` để compensation/xoá. */
  const [images, setImages] = useState<string[]>([]);
  const [imagePaths, setImagePaths] = useState<Record<string, string>>({});
  const [imageError, setImageError] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const { user } = useAuth();
  const designerRoyaltyPercent = useDesignerRoyaltyPercent();

  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && newTagInput.trim()) {
      e.preventDefault();
      const val = newTagInput.trim().toLowerCase();
      if (!tags.includes(val)) {
        setTags([...tags, val]);
      }
      setNewTagInput('');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  /**
   * Chọn tệp CAD: validate → giữ File thật → parse lưới (một lần) → checksum.
   * Không bịa thông số khi parser không đọc được: UI hiện "—" + cảnh báo.
   *
   * Mock mode (M2-01): CHỈ đọc tên/dung lượng để hiện metadata — không validate Storage,
   * không parse lưới, không tính checksum, không upload.
   */
  const handleCadFileSelected = async (file: File) => {
    if (mockMode) {
      const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (!['stl', 'step', 'stp', '3mf', 'obj', 'zip'].includes(extension)) {
        setCadFile(null);
        setFileError(`DEMO: định dạng ".${extension || '?'}" không được hỗ trợ.`);
        onShowToast(`DEMO: định dạng ".${extension || '?'}" không được hỗ trợ.`);
        return;
      }
      setFileError('');
      setCadFile(file);
      setFileFormat(extension === 'stp' ? 'STEP' : extension.toUpperCase());
      setUploadedFileName(file.name);
      setUploadedFileSize(
        file.size < 1024
          ? `${file.size} B`
          : file.size < 1024 * 1024
            ? `${(file.size / 1024).toFixed(1)} KB`
            : `${(file.size / (1024 * 1024)).toFixed(2)} MB`
      );
      setModelName(file.name.replace(/\.[^/.]+$/, '').replace(/_/g, ' '));
      setParseSummary(null);
      setIsWatertight(undefined);
      setChecksum(null);
      setWizardStep(2);
      return;
    }

    const validation = validateCadFile(file);
    if (validation.ok === false) {
      setCadFile(null);
      setFileError(validation.message);
      onShowToast(validation.message);
      return;
    }

    setFileError('');
    setCadFile(file);
    setFileFormat(validation.format);
    setUploadedFileName(file.name);
    setUploadedFileSize(formatCadFileSize(file.size));
    setModelName(file.name.replace(/\.[^/.]+$/, '').replace(/_/g, ' '));
    setParseSummary(null);
    setIsWatertight(undefined);
    setChecksum(null);
    setWizardStep(2);

    setIsParsing(true);
    const [hash, mesh] = await Promise.all([
      computeSha256Hex(file),
      isMeshParseable(file.name)
        ? parse3DFile(file).catch((err: unknown) => {
            console.warn('[DesignerUpload] Không parse được lưới:', err);
            return null;
          })
        : Promise.resolve(null),
    ]);
    setChecksum(hash);
    setIsParsing(false);

    if (mesh) {
      setParseSummary({
        triangles: mesh.triangleCount,
        volumeCm3: mesh.volume,
        dimensions: `${mesh.dimensions.x.toFixed(1)} × ${mesh.dimensions.y.toFixed(1)} × ${mesh.dimensions.z.toFixed(1)} mm`,
      });
      setIsWatertight(mesh.isWatertight);
    } else if (isMeshParseable(file.name)) {
      onShowToast('Không đọc được lưới của tệp — vẫn có thể gửi duyệt, nhưng thông số hình học để trống.');
    }
  };

  /**
   * B-5: upload ảnh listing lên bucket public `product-images`. Upload ngay khi chọn để tác giả
   * thấy preview THẬT; ảnh lỗi không được thêm vào danh sách (không báo thành công giả).
   */
  const handleImagesSelected = async (files: File[]) => {
    if (mockMode) {
      setImageError('DEMO — không upload ảnh thật. Ấn phẩm demo được tạo không kèm ảnh.');
      return;
    }
    if (!user?.id) {
      setImageError('Cần đăng nhập tài khoản Nhà thiết kế để tải ảnh lên.');
      return;
    }
    if (files.length === 0) return;
    setImageError('');
    setIsUploadingImage(true);
    const uploaded: string[] = [];
    const failed: string[] = [];
    try {
      for (const file of files) {
        try {
          const result = await uploadProductImage(file, user.id);
          uploaded.push(result.url);
          setImagePaths((prev) => ({ ...prev, [result.url]: result.path }));
        } catch (err) {
          failed.push(err instanceof Error ? err.message : `Không tải được ảnh "${file.name}".`);
        }
      }
      if (uploaded.length > 0) setImages((prev) => [...prev, ...uploaded]);
      if (failed.length > 0) {
        const message = failed.join(' · ');
        setImageError(message);
        onShowToast(message);
      }
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleRemoveImage = (url: string) => {
    setImages((prev) => prev.filter((item) => item !== url));
    const path = imagePaths[url];
    if (path) {
      void removeProductImage(path);
      setImagePaths((prev) => {
        const next = { ...prev };
        delete next[url];
        return next;
      });
    }
  };

  /** Ảnh đầu danh sách = ảnh chính; đôn ảnh đang chọn lên đầu (giữ thứ tự còn lại). */
  const handleMakePrimaryImage = (url: string) => {
    setImages((prev) => [url, ...prev.filter((item) => item !== url)]);
  };

  const handleCancelWizard = () => {
    // Huỷ form: panel keep-alive nên PHẢI xoá state ảnh, nếu không preview chết và cổng
    // "≥1 ảnh" vẫn qua với URL vừa bị xoá khỏi kho.
    // shortcut: huỷ khi ảnh còn đang upload sẽ để lại 1 object mồ côi (upload xong sau reset,
    // không còn path để xoá) — chấp nhận vì chưa có job dọn rác; nâng cấp khi có cleanup/cron.
    const abandoned = Object.values(imagePaths);
    setImages([]);
    setImagePaths({});
    setImageError('');
    void Promise.all(abandoned.map((path) => removeProductImage(path)));
    onCancel?.();
  };

  // Publish New Model — FL-2a: upload Storage THẬT + ghi `digital_assets`; B-5: kèm ảnh listing.
  const handlePublishModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modelName.trim()) {
      onShowToast('Chưa nhập tên ấn phẩm.');
      return;
    }

    if (!cadFile) {
      setFileError('Chưa chọn tệp CAD.');
      onShowToast('Chưa chọn tệp CAD — không thể phát hành bản vẽ không có tệp.');
      return;
    }
    const validation = mockMode ? null : validateCadFile(cadFile);
    if (validation && validation.ok === false) {
      setFileError(validation.message);
      onShowToast(validation.message);
      return;
    }
    const liveFileFormat = validation && validation.ok ? validation.format : '';
    if (!mockMode && !user?.id) {
      onShowToast('Cần đăng nhập tài khoản Nhà thiết kế để tải tệp lên kho riêng tư.');
      return;
    }
    // Gate publish cần ≥1 ảnh THẬT: chặn ngay tại wizard và chỉ rõ cách sửa (không bịa ảnh).
    // Mock mode không upload ảnh nên bỏ gate này (ấn phẩm demo không kèm ảnh).
    if (!mockMode && images.length === 0) {
      setImageError('Cần ít nhất 1 ảnh sản phẩm để gửi duyệt — ảnh đầu tiên là ảnh chính.');
      onShowToast('Chưa có ảnh sản phẩm: tải lên ít nhất 1 ảnh (PNG/JPG/WEBP, tối đa 10 MB).');
      return;
    }
    if (!mockMode && isUploadingImage) {
      onShowToast('Ảnh đang được tải lên — chờ hoàn tất rồi gửi duyệt.');
      return;
    }

    setIsSubmitting(true);
    setPublishPhase('uploading');
    let uploadedPath = '';
    let productSaved = false;

    const newProd: Product = {
      id: `prod-${Date.now()}`,
      sku: `VC-${Math.floor(1000 + Math.random() * 9000)}X`,
      name: modelName.trim(),
      category: selectedCategory,
      designer: currentDesignerName,
      // FL-2a-fix: chủ sở hữu thật (policy products.designer_id = auth.uid()).
      designerId: user.id,
      // Không bịa avatar/ảnh Unsplash; dùng đúng dữ liệu tác giả có.
      designerAvatar: designerAvatar || undefined,
      isPro: false,
      isVerified: false,
      pricePhysical: Number(physicalPrice) || 0,
      priceDigital: Number(standardPrice) || 0,
      // B-5: ảnh THẬT vừa upload (ảnh đầu là ảnh chính) — không dùng ảnh mẫu bịa.
      // Mock mode không upload ảnh nên danh sách rỗng.
      images,
      description:
        mockMode && uploadedFileName
          ? `${modelDesc}${modelDesc ? '\n' : ''}[DEMO] Tệp mô phỏng: ${uploadedFileName}${
              uploadedFileSize ? ` (${uploadedFileSize})` : ''
            } — chỉ metadata, không upload tệp thật.`
          : modelDesc,
      // Chỉ nêu đúng giấy phép đã chọn; KHÔNG kèm tuyên bố dung sai/vật liệu bịa.
      features: [
        licenseType === 'Commercial'
          ? 'Bản quyền thương mại sản phẩm vật lý'
          : 'Bản quyền sử dụng cá nhân',
      ],
      specs: {
        dimensions: '—',
        weight: '—',
        resolution: '—',
        infillDefault: '—',
        technology: '—',
      },
      supportedMaterials: [],
      colors: [],
      tags,
      badge: 'MỚI',
      rating: 0,
      reviewsCount: 0,
      printsCount: 0,
      salesCount: 0,
      printTime: '—',
      isCustomizable: true,
      licenseType,
      // Chờ kiểm duyệt thay vì tự xuất bản thẳng ra marketplace.
      // Mock mode tạo bản nháp; tab Ấn phẩm có nút “Đăng bán (demo)”.
      status: mockMode ? 'draft' : 'Under Review',
      // Mock mode chỉ lưu metadata tệp (không có object trong Storage).
      ...(mockMode && cadFile
        ? {
            ...(fileFormat === 'STL' || fileFormat === 'STEP' || fileFormat === '3MF'
              ? { cadFormat: fileFormat as Product['cadFormat'] }
              : {}),
            fileSizeBytes: cadFile.size,
          }
        : {}),
    };

    try {
      if (!mockMode) {
        // (1) Upload file thật lên bucket private `cad-files`, path theo policy cad/<uid>/<uuid>/<file>.
        uploadedPath = buildCadStoragePath(user.id, cadFile.name);
        await getCadFileStorage().upload(uploadedPath, cadFile);
      }

      // (2) Tạo sản phẩm — wrapper ở DesignerDashboardView trả promise và chỉ chuyển tab sau
      //     khi DB đã ghi xong (mock mode: mock store). `handleAddNewProduct` rollback + throw
      //     khi insert lỗi nên khối catch bên dưới hiển thị lỗi thật, KHÔNG báo thành công giả.
      setPublishPhase('saving');
      await onAddNewProduct(newProd);
      productSaved = true;

      if (!mockMode) {
        // (3) Ghi metadata file số. Hiện là 2 request riêng (client-side) — FL-7 sẽ gộp transaction
        //     server-side; nếu (2) thất bại sau khi (3) xong có thể còn asset mồ côi (ghi rõ handoff).
        await AssetService.createDigitalAsset({
          productId: newProd.id,
          designerId: user.id,
          storagePath: uploadedPath,
          fileFormat: liveFileFormat,
          fileSizeBytes: cadFile.size,
          checksum,
          licenseType,
          downloadLimit: null,
          watermarkRequired: true,
        });
      }

      setPublishPhase('done');
      // Ảnh đã thuộc sản phẩm vừa ghi ⇒ xoá khỏi form để Huỷ lần sau không xoá nhầm ảnh thật.
      setImages([]);
      setImagePaths({});
      onShowToast(
        mockMode
          ? `DEMO — đã lưu metadata ấn phẩm nháp "${newProd.name}" (không upload tệp CAD thật). Mở tab Ấn phẩm để đăng bán demo.`
          : `Đã tải tệp CAD lên kho riêng tư và tạo hồ sơ file số cho "${newProd.name}". Sản phẩm đang chờ duyệt.`
      );
    } catch (err) {
      setPublishPhase('error');
      // Compensation: asset/product lỗi ⇒ xoá object vừa upload để không để file mồ côi.
      // Ảnh chỉ xoá khi sản phẩm CHƯA ghi được (sau đó ảnh thuộc sản phẩm thật, không xoá).
      if (uploadedPath) await getCadFileStorage().remove(uploadedPath);
      if (!productSaved) {
        await Promise.all(Object.values(imagePaths).map((path) => removeProductImage(path)));
      }
      const message = err instanceof Error ? err.message : 'Không xác định';
      onShowToast(`Không xuất bản được: ${message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Progress Stepper — §3.6: hoàn tất (đen đặc) · hiện tại (viền đen) · chưa tới (xám). */}
      {mockMode ? (
        <p
          role="note"
          className="mx-auto w-full max-w-2xl rounded-md border border-warning/20 bg-warning-tint px-3 py-2 text-sm font-medium text-warning"
        >
          DEMO — không upload file thật. Wizard chỉ lưu metadata + tên tệp mô phỏng vào mock store.
        </p>
      ) : null}
      <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center gap-2 rounded-lg border border-line bg-surface p-4">
        {[
          { step: 1, label: '1. TẢI TỆP 3D' },
          { step: 2, label: '2. XEM 3D & THÔNG SỐ' },
          { step: 3, label: '3. ĐỊNH GIÁ & XUẤT BẢN' },
        ].map((item) => {
          const isDone = wizardStep > item.step;
          const isCurrent = wizardStep === item.step;
          return (
            <React.Fragment key={item.step}>
              {item.step > 1 ? (
                <div
                  aria-hidden="true"
                  className={`hidden h-0.5 flex-1 sm:block ${wizardStep >= item.step ? 'bg-primary' : 'bg-line-subtle'}`}
                />
              ) : null}
              <button
                type="button"
                onClick={() => setWizardStep(item.step)}
                aria-current={isCurrent ? 'step' : undefined}
                className={`flex items-center gap-2 rounded-md px-1 py-1 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11 motion-reduce:transition-none ${
                  isCurrent ? 'text-fg' : 'text-fg-muted'
                }`}
              >
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                    isDone
                      ? 'bg-primary text-primary-fg'
                      : isCurrent
                        ? 'border-2 border-primary text-primary'
                        : 'bg-surface-muted text-fg-muted'
                  }`}
                >
                  {isDone ? <Icon name="check" size={16} /> : item.step}
                </span>
                <span className="text-xs font-semibold uppercase tracking-wider">{item.label}</span>
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* STEP 1: File Upload */}
      {wizardStep === 1 && (
        <div className="mx-auto max-w-2xl space-y-6 rounded-xl border border-line bg-surface p-6 sm:p-8">
          <div className="space-y-1 text-center">
            <h2 className="text-lg font-bold tracking-tight text-fg">
              {mockMode
                ? 'Chọn tệp để mô phỏng (DEMO — không upload)'
                : 'Tải lên tệp bản vẽ 3D (STL, STEP, 3MF, OBJ)'}
            </h2>
            <p className="text-sm text-fg-muted">
              {mockMode
                ? 'Hệ thống đọc tên và dung lượng tệp để hiện metadata demo; không đọc lưới, không upload.'
                : 'Hệ thống sẽ tự động quét lưới đa giác, kiểm tra độ kín nước và tính toán dung tích in.'}
            </p>
          </div>

          <div className="space-y-3 rounded-lg border border-dashed border-line-control bg-surface-muted/40 p-8 text-center transition-colors duration-200 hover:bg-surface-muted">
            <div className="mx-auto grid size-14 place-items-center rounded-lg bg-surface-muted text-fg-muted">
              <Icon name="upload_file" size={28} />
            </div>
            <div>
              <p className="text-sm font-semibold text-fg">
                Kéo thả tệp CAD vào đây hoặc bấm để chọn tệp
              </p>
              <p className="mt-1 font-mono text-xs text-fg-muted">
                Hỗ trợ .STL, .STEP, .STP, .3MF, .OBJ, .ZIP (Tối đa 150 MB)
              </p>
              {fileError ? (
                <p className="mt-2 text-xs font-medium text-danger" role="alert">{fileError}</p>
              ) : null}
            </div>
            <input
              type="file"
              accept=".stl,.step,.stp,.3mf,.obj,.zip"
              className="hidden"
              id="file-upload-designer"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleCadFileSelected(f);
                e.target.value = '';
              }}
            />
            <label
              htmlFor="file-upload-designer"
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-fg shadow-e1 transition-colors duration-200 hover:bg-primary-hover focus-within:ring-2 focus-within:ring-ring"
            >
              Chọn Tệp Từ Máy Tính
            </label>
          </div>
        </div>
      )}

      {/* STEP 2 & 3: FORM CONFIGURATION & PUBLISH */}
      {wizardStep >= 2 && (
        <DesignerUploadForm
          onSubmit={handlePublishModel}
          mockMode={mockMode}
          selectedCategory={selectedCategory}
          setSelectedCategory={setSelectedCategory}
          selectedModelType={selectedModelType}
          uploadedFileName={uploadedFileName}
          uploadedFileSize={uploadedFileSize}
          isParsing={isParsing}
          checksum={checksum}
          parseSummary={parseSummary}
          isWatertight={isWatertight}
          fileFormat={fileFormat}
          modelName={modelName}
          setModelName={setModelName}
          modelDesc={modelDesc}
          setModelDesc={setModelDesc}
          tags={tags}
          newTagInput={newTagInput}
          setNewTagInput={setNewTagInput}
          handleAddTag={handleAddTag}
          handleRemoveTag={handleRemoveTag}
          licenseType={licenseType}
          setLicenseType={setLicenseType}
          standardPrice={standardPrice}
          setStandardPrice={setStandardPrice}
          physicalPrice={physicalPrice}
          setPhysicalPrice={setPhysicalPrice}
          images={images}
          imageError={imageError}
          isUploadingImage={isUploadingImage}
          handleImagesSelected={handleImagesSelected}
          handleMakePrimaryImage={handleMakePrimaryImage}
          handleRemoveImage={handleRemoveImage}
          isSubmitting={isSubmitting}
          publishPhase={publishPhase}
          handleCancelWizard={handleCancelWizard}
          designerRoyaltyPercent={designerRoyaltyPercent}
        />
      )}
    </div>
  );
};
