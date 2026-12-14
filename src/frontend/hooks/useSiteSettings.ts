/**
 * useSiteSettings — domain cấu hình site của `MainApp` (Phase 3c), tách NGUYÊN VĂN logic.
 *
 * Hợp đồng (hành vi giữ y nguyên):
 * - `siteContent` khởi tạo bằng `DEFAULT_SITE_CONTENT` (nhãn mặc định thật, không mock) rồi
 *   nạp DB qua `dbService.getSiteContent()`; lưu qua `dbService.saveSiteContent()` (trả
 *   `WriteResult` thật để panel chỉ báo "đã lưu" khi DB nhận).
 * - `pricingConfig` khởi tạo `null` (chưa cấu hình ⇒ views hiện `—`) rồi nạp DB; lưu qua
 *   `settingsService.savePricingConfig()` (validate + audit + cache + realtime); DB từ chối ⇒
 *   trả về số cũ (`lib/optimisticSave`).
 * - `marketplaceFeePercent` là MỘT nguồn phí nền tảng (đọc cache settings + subscribe);
 *   `effectivePricingConfig` chỉ bù ĐÚNG ô `platformCommissionPercent` khi có số thật.
 * - Mock mode (`VITE_MOCK_MARKETPLACE=true`, task M1-05): đọc fixture `[DEMO]` từ
 *   `mock/settings.ts`, KHÔNG gọi DB/settingsService/realtime. Ghi cấu hình là no-op và trả
 *   lỗi "DEMO read-only" để panel không báo "đã lưu" giả.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { InkiriCostFormulaConfig, SiteContentConfig } from '@/types';
import { DEFAULT_SITE_CONTENT } from '@/data/mockData';
import { isMockMarketplace } from '@backend/marketplace/mode';
import {
  DEMO_PRICING_CONFIG,
  DEMO_PRICING_GLOBAL,
  DEMO_SITE_CONTENT,
} from '@backend/marketplace/mock/settings';
import { fail, type WriteResult } from '@backend/lib/result';
import { dbService } from '@backend/supabase/database';
import { peekSettings, settingsAccessors, subscribeSettings, savePricingConfig as savePricingConfigAudited } from '@backend/services/settingsService';
import { createOptimisticSaver } from '../lib/optimisticSave';

/** Ghi cấu hình ở mock mode: không chạm DB, UI hiện đúng là chưa lưu. */
const DEMO_READ_ONLY = 'DEMO read-only: bản demo không ghi cấu hình vào Supabase.';

export interface SiteSettings {
  siteContent: SiteContentConfig;
  pricingConfig: InkiriCostFormulaConfig | null;
  effectivePricingConfig: InkiriCostFormulaConfig | null;
  handleUpdateSiteContent: (patch: Partial<SiteContentConfig>) => Promise<WriteResult>;
  handleUpdatePricingConfig: (newConfig: InkiriCostFormulaConfig) => Promise<WriteResult<InkiriCostFormulaConfig>>;
}

export function useSiteSettings(): SiteSettings {
  const mockMode = isMockMarketplace();
  // Chưa cấu hình/không đọc được DB ⇒ dùng bộ nhãn mặc định (config thật, không mock).
  const [siteContent, setSiteContent] = useState<SiteContentConfig>(() =>
    mockMode ? DEMO_SITE_CONTENT : DEFAULT_SITE_CONTENT
  );
  /**
   * Bản MỚI NHẤT của `siteContent` (OPS-24): panel chỉ gửi patch các khoá đã sửa, hook merge
   * patch lên ref này rồi mới ghi — không phụ thuộc state closure có thể cũ trong lúc await.
   * Ref cũng là nguồn rollback khi ghi lỗi (OPS-25).
   */
  const siteContentRef = useRef<SiteContentConfig>(siteContent);

  /**
   * `null` = CHƯA có cấu hình công thức giá thật.
   *
   * Trước đây state này khởi tạo bằng `DEFAULT_INKIRI_FORMULA_CONFIG` (bộ số của công cụ
   * Inkiri) và từng merge với bản lưu localStorage (cache đã bỏ ở Phase 3 — DB là nguồn duy
   * nhất). Hệ quả cũ: views nhận một bộ số KHÔNG ai
   * cấu hình nên HomeView cộng ra 15,5% phụ phí (8 + 2,5 + 5 của Inkiri) rồi hiển thị cho
   * khách, trong khi engine đọc `pricing_global_settings.marketplace_fee_percent` ⇒ số hiển
   * thị và số tính có thể KHÁC NHAU. Đó là lỗi TIỀN.
   *
   * Bỏ hẳn bộ số mẫu ở thượng nguồn: thiếu cấu hình ⇒ `null` ⇒ views hiện `—`.
   */
  const [pricingConfig, setPricingConfig] = useState<InkiriCostFormulaConfig | null>(() =>
    mockMode ? DEMO_PRICING_CONFIG : null
  );

  /**
   * Phí nền tảng — MỘT nguồn duy nhất, đúng nguồn engine đọc
   * (`pricingEngine.ts:426-428`: `pricing_global_settings.marketplace_fee_percent`).
   * `null` = chưa cấu hình; KHÔNG rơi về 8.
   */
  const [marketplaceFeePercent, setMarketplaceFeePercent] = useState<number | null>(() =>
    mockMode
      ? DEMO_PRICING_GLOBAL.marketplaceFeePercent
      : settingsAccessors.pricingGlobal()?.marketplaceFeePercent ?? null
  );

  /** Đọc lại cache settings (đồng bộ, không chạm DB) và chỉ set khi giá trị đổi. */
  const setMarketplaceFeeFromCache = () => {
    const next = settingsAccessors.pricingGlobal()?.marketplaceFeePercent ?? null;
    setMarketplaceFeePercent((prev) => (prev === next ? prev : next));
  };

  // Cache settings được nạp ở `main.tsx` (không `await`) và cập nhật qua realtime ⇒ đăng ký
  // nhận thay đổi để số hiển thị bám đúng nguồn của engine, không mở truy vấn mới.
  //
  // ⚠️ LỊCH SỆ: `bootstrapSettings()` từng KHÔNG gọi `notify()` nên subscription chỉ bắn một lần với
  // cache rỗng. Nay service đã báo cho subscriber khi nạp xong (W2-I); lời gọi
  // `setMarketplaceFeeFromCache()` ngay tại đây được giữ nguyên để render đầu tiên đọc cache
  // đồng bộ (không đợi effect), không đổi hành vi.
  useEffect(() => {
    // Mock mode: fixture tĩnh — không subscribe cache/realtime Supabase.
    if (mockMode) return;
    setMarketplaceFeeFromCache();
    return subscribeSettings(setMarketplaceFeeFromCache);
  }, [pricingConfig, mockMode]);

  // Fetch dynamic system parameters (Pricing Config & Site Content) from Supabase on mount.
  // (Materials/printers/accessories nằm ở `useCatalogData` — tách theo domain; deps `[]` +
  // cleanup `isMounted` giữ như bản gộp trước đây.)
  useEffect(() => {
    // Mock mode: `siteContent`/`pricingConfig` đã là fixture đồng bộ — 0 REST settings.
    if (mockMode) return;
    let isMounted = true;
    dbService.getPricingConfig().then((cfg) => {
      if (isMounted && cfg) setPricingConfig(cfg);
    }).catch((err) => console.warn('Could not load remote pricing config:', err));

    dbService.getSiteContent().then((content) => {
      if (isMounted && content) {
        siteContentRef.current = content;
        setSiteContent(content);
      }
    }).catch((err) => console.warn('Could not load remote site content:', err));

    return () => {
      isMounted = false;
    };
  }, [mockMode]);

  /** Bản đang hiển thị — nguồn rollback khi chưa đọc được cache settings. */
  const pricingConfigRef = useRef(pricingConfig);
  pricingConfigRef.current = pricingConfig;

  const [savePricingOptimistically] = useState(() =>
    createOptimisticSaver<InkiriCostFormulaConfig | null, WriteResult<InkiriCostFormulaConfig>>({
      read: () => pricingConfigRef.current,
      apply: setPricingConfig,
      stored: () => peekSettings('pricing_configs'),
      // Ghi qua service ĐÃ KIỂM SOÁT (validate + audit log + cache + realtime). Trả kết quả
      // thật để UI không báo "đã lưu" khi DB từ chối (trước đây luôn báo thành công).
      save: async (config) => {
        try {
          const res = await savePricingConfigAudited(config);
          if (!res.success) {
            console.warn('Could not persist pricing config to Supabase:', res.error);
          }
          return res;
        } catch (e) {
          const error = (e as Error)?.message || 'Lỗi không xác định khi lưu công thức.';
          console.warn('Could not persist pricing config to Supabase:', error);
          return { success: false as const, error };
        }
      },
    })
  );

  const handleUpdatePricingConfig = async (newConfig: InkiriCostFormulaConfig) => {
    if (mockMode) return fail(DEMO_READ_ONLY);
    return savePricingOptimistically(newConfig);
  };

  /**
   * Cấu hình đưa xuống views. KHÔNG bơm bộ số mặc định nào; chỉ bù ĐÚNG MỘT ô bằng giá trị
   * thật của nguồn phí nền tảng (nếu đã cấu hình) để số hiển thị = số engine tính.
   *
   * Vì sao phải bù: các view storefront vẫn tổng hợp phụ phí từ
   * `platformCommissionPercent + paymentGatewayFeePercent + designerRoyaltyPercent`, trong
   * khi ô `platformCommissionPercent` đã bị engine NGỪNG đọc và /admin cũng không còn ghi
   * (ô disabled "đã ngừng dùng") ⇒ trong DB nó là `undefined` ⇒ view hiện `—` cho phí nền
   * tảng trong lúc engine vẫn tính đủ phí đó ⇒ lệch số.
   *
   * Engine KHÔNG đọc `platformCommissionPercent` trong công thức nữa
   * (`pricingEngine.ts:426-428`), nên phép bù này không thể làm engine tính khác đi.
   */
  const effectivePricingConfig: InkiriCostFormulaConfig | null = useMemo(() => {
    if (!pricingConfig) return null;
    return {
      ...pricingConfig,
      platformCommissionPercent:
        marketplaceFeePercent !== null ? marketplaceFeePercent : pricingConfig.platformCommissionPercent ?? null,
    } as InkiriCostFormulaConfig;
  }, [pricingConfig, marketplaceFeePercent]);

  const handleUpdateSiteContent = async (patch: Partial<SiteContentConfig>) => {
    // Mock mode: không ghi DB, không giả "đã lưu".
    if (mockMode) return fail(DEMO_READ_ONLY);
    // OPS-24: panel gửi PATCH (chỉ khoá đã sửa); merge lên bản mới nhất thành object ĐẦY ĐỦ
    // vì `dbService.saveSiteContent` yêu cầu full object. Panel kia không bị ghi đè bằng
    // snapshot cũ của panel này.
    const previous = siteContentRef.current;
    const merged: SiteContentConfig = { ...previous, ...patch } as SiteContentConfig;
    siteContentRef.current = merged;
    setSiteContent(merged);
    // Trả kết quả THẬT cho panel để nó chỉ báo "đã lưu" khi DB nhận (trước đây panel tự báo
    // thành công trước khi hàm này chạy xong).
    const res = await dbService.saveSiteContent(merged);
    if (!res.success) {
      console.warn('Could not save site content to Supabase:', res.error);
      // OPS-25: ghi lỗi ⇒ rollback state global (Home/Storefront không giữ giá trị chưa ghi);
      // panel vẫn giữ bản local + dirty để admin sửa/lưu lại.
      siteContentRef.current = previous;
      setSiteContent(previous);
    }
    return res;
  };

  return {
    siteContent,
    pricingConfig,
    effectivePricingConfig,
    handleUpdateSiteContent,
    handleUpdatePricingConfig,
  };
}

/**
 * So sánh snapshot (giá trị lúc form bắt đầu sạch) với bản local để chỉ lấy các khoá ĐÃ ĐỔI
 * (OPS-24) — panel Storefront/SEO gửi patch thay vì cả object nên không ghi đè field của panel kia.
 *
 * Khoá bị xoá khỏi bản local (ví dụ admin xoá trắng phí ship) vẫn nằm trong patch với giá trị
 * `undefined`: `dbService.saveSiteContent` hiểu "khoá vắng mặt = đã xoá" cho nhóm `settings`.
 * So sánh bằng `JSON.stringify` để bắt cả mảng (`trustPartnersList`) mà không cần thư viện.
 */
export function buildSiteContentPatch(
  snapshot: SiteContentConfig,
  next: SiteContentConfig
): Partial<SiteContentConfig> {
  const before = snapshot as unknown as Record<string, unknown>;
  const after = next as unknown as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) patch[key] = after[key];
  }
  return patch as Partial<SiteContentConfig>;
}
