import React, { useEffect, useRef, useState } from 'react';
import { SiteContentConfig } from '@/types';
import { Button, Field, Icon, Input } from '@frontend/ui';
import { buildSiteContentPatch } from '@frontend/hooks/useSiteSettings';

interface AdminSeoPanelProps {
  siteContent: SiteContentConfig;
  onUpdateSiteContent: (patch: Partial<SiteContentConfig>) => Promise<{ success: boolean; error?: string }> | void;
  onShowToast: (message: string) => void;
}

export const AdminSeoPanel: React.FC<AdminSeoPanelProps> = ({
  siteContent,
  onUpdateSiteContent,
  onShowToast,
}) => {

  const [localContent, setLocalContent] = useState<SiteContentConfig>({ ...siteContent });
  /**
   * Snapshot "sạch" để tính patch khi Lưu (OPS-24): cập nhật khi sync từ prop và sau save
   * thành công, KHÔNG cập nhật khi form còn dirty.
   */
  const initialContentRef = useRef<SiteContentConfig>({ ...siteContent });
  const [isSaved, setIsSaved] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Đồng bộ khi prop đổi từ bên ngoài — chỉ khi form không có thay đổi dở.
  useEffect(() => {
    if (!isSaved) return;
    setLocalContent({ ...siteContent });
    initialContentRef.current = { ...siteContent };
  }, [siteContent, isSaved]);

  // Cảnh báo trình duyệt khi đóng tab/tải lại lúc còn thay đổi chưa lưu.
  useEffect(() => {
    if (isSaved) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isSaved]);

  // data-honesty §3: chưa cấu hình ⇒ để TRỐNG, không thay bằng giá trị mẫu.
  const metaTitle = localContent.seoTitle?.trim() || '';
  const metaDesc = localContent.seoDescription?.trim() || '';
  const ogImage = localContent.seoOgImage?.trim() || '';
  const canonicalUrl = localContent.seoCanonicalUrl?.trim() || '';

  const handleChange = <K extends keyof SiteContentConfig>(key: K, value: SiteContentConfig[K]) => {
    setLocalContent(prev => ({ ...prev, [key]: value }));
    setIsSaved(false);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const patch = buildSiteContentPatch(initialContentRef.current, localContent);
      const res = await onUpdateSiteContent(patch);
      if (!res || res.success) {
        initialContentRef.current = { ...localContent };
        setIsSaved(true);
        onShowToast('Đã lưu cấu hình SEO thành công!');
      } else {
        setIsSaved(false);
        onShowToast(`KHÔNG lưu được: ${res.error || 'lỗi không xác định'}`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight text-fg">SEO</h2>
        <div className="flex items-center gap-3">
          {!isSaved && !isSaving && (
            <span className="text-xs font-medium text-warning flex items-center gap-1">
              <Icon name="warning" size={14} />
              Chưa lưu
            </span>
          )}
          <Button
            variant={isSaved ? 'secondary' : 'primary'}
            loading={isSaving}
            loadingLabel="Đang lưu…"
            leadingIcon={<Icon name="save" size={16} />}
            onClick={handleSave}
            disabled={isSaved}
          >
            {isSaved ? 'Đã lưu SEO' : 'Lưu cấu hình SEO'}
          </Button>
        </div>
      </div>

      <div className="max-w-3xl space-y-4 rounded-lg border border-line bg-surface p-6">
        <Field label="Tiêu đề trang" hint={`${metaTitle.length} / 60 ký tự`} optionalLabel={null}>
          {(control) => (
            <Input
              {...control}
              type="text"
              value={metaTitle}
              onChange={(e) => handleChange('seoTitle', e.target.value)}
              placeholder="Chưa cấu hình"
            />
          )}
        </Field>
        <Field label="Mô tả tóm tắt" hint={`${metaDesc.length} / 160 ký tự`} optionalLabel={null}>
          {(control) => (
            <textarea
              {...control}
              rows={3}
              value={metaDesc}
              onChange={(e) => handleChange('seoDescription', e.target.value)}
              placeholder="Chưa cấu hình"
              className="w-full resize-none rounded-md border border-line-control bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-subtle focus:outline-none focus:border-primary focus:ring-2 focus:ring-ring aria-invalid:border-danger"
            />
          )}
        </Field>
        <Field label="URL chính tắc" optionalLabel={null}>
          {(control) => (
            <Input
              {...control}
              type="text"
              value={canonicalUrl}
              onChange={(e) => handleChange('seoCanonicalUrl', e.target.value)}
              placeholder="https://..."
            />
          )}
        </Field>
        <Field label="Ảnh chia sẻ mạng xã hội" hint="Tỉ lệ 1200 × 630" optionalLabel={null}>
          {(control) => (
            <Input
              {...control}
              type="text"
              value={ogImage}
              onChange={(e) => handleChange('seoOgImage', e.target.value)}
              placeholder="https://..."
            />
          )}
        </Field>
        {ogImage && (
          <img
            src={ogImage}
            alt="Ảnh xem trước chia sẻ"
            className="aspect-[1.91/1] w-full max-w-sm rounded-lg border border-line object-cover"
          />
        )}
      </div>
    </div>
  );
};
