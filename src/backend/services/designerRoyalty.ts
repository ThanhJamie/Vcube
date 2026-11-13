/**
 * designerRoyalty — chuẩn hoá royalty % theo `designer_profiles.user_id`.
 *
 * `designer_profiles.user_id` KHÔNG unique (1 người có thể có nhiều hồ sơ), nên một id chỉ
 * được coi là "biết tỉ lệ" khi MỌI hàng của id đó cùng một tỉ lệ; lệch ⇒ bỏ id (caller dùng
 * tỉ lệ mặc định). Tách khỏi `database.ts` để test thuần.
 */
export function collectDesignerRoyaltyRates(rows: readonly unknown[]): Record<string, number> {
  const rates: Record<string, Set<number>> = {};
  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const id = String(row.user_id ?? '').trim();
    if (!id || row.royalty_percent === null || row.royalty_percent === undefined) continue;
    const pct = Number(row.royalty_percent);
    if (!Number.isFinite(pct)) continue;
    if (!rates[id]) rates[id] = new Set<number>();
    rates[id].add(pct);
  }
  const out: Record<string, number> = {};
  for (const id of Object.keys(rates)) if (rates[id].size === 1) out[id] = Array.from(rates[id])[0];
  return out;
}
