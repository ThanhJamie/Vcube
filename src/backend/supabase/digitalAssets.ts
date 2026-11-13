/**
 * digitalAssets — ĐỌC hồ sơ TỆP SỐ của sản phẩm (`digital_assets`).
 *
 * VÌ SAO RIÊNG FILE
 * -----------------
 * `database.ts` (nơi đặt `dbService`) đã vượt trần 800 dòng của `scripts/check-max-lines.mjs`
 * và đang sát ngưỡng cho phép +20, nên phép đếm nhỏ này không nhét thêm vào đó. Module chỉ
 * ĐỌC: việc ghi hồ sơ vẫn là `AssetService.createDigitalAsset` (FL-2a).
 *
 * Dùng cho cổng A-3: kênh bán TỆP SỐ (`priceDigital > 0`) chỉ được publish khi đếm được ≥1 tệp.
 */

import { supabase } from './client';

/**
 * Đếm số TỆP THẬT của một sản phẩm: dòng `digital_assets` có `storage_path` khác rỗng
 * (hồ sơ rỗng không phải tệp giao được — cùng luật với `getDigitalAssetsByProductIds`).
 *
 * VÌ SAO NÉM LỖI thay vì trả `0`: cổng publish phải fail-closed, nhưng không được NÓI SAI.
 * Trả `0` khi DB từ chối sẽ khiến UI báo "chưa có tệp số" trong lúc thực tế là KHÔNG KIỂM ĐƯỢC;
 * caller phải phân biệt hai trạng thái này (xem `AdminProductsPanel.ensureDigitalChannelReady`).
 */
export async function countDigitalAssets(productId: string): Promise<number> {
  const id = String(productId ?? '').trim();
  if (!id) return 0;

  const { count, error } = await supabase
    .from('digital_assets')
    .select('id', { count: 'exact', head: true })
    .eq('product_id', id)
    .neq('storage_path', '');

  if (error) {
    throw new Error(`Không đếm được tệp số của sản phẩm: ${error.message}`);
  }
  return count ?? 0;
}
