/**
 * Kiểm tra TĨNH chuỗi migration (không chạy SQL — repo không có Postgres):
 * DB-1 chủ tệp số và DB-2 xưởng chưa được xác minh. Mỗi test đọc ĐỊNH NGHĨA CUỐI CÙNG
 * theo thứ tự tên file, nên một migration sau ghi đè lại bản yếu sẽ làm test đỏ.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'supabase/migrations');
const clean = (sql: string) => sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ').toLowerCase();
const read = (file: string) => clean(readFileSync(join(DIR, file), 'utf8'));
const chain = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map(read).join(' ');

/** Đoạn từ lần khớp CUỐI của `start` tới `end` đầu tiên sau đó. */
function last(sql: string, start: string, end: string): string {
  const from = sql.lastIndexOf(start);
  assert.ok(from >= 0, `không thấy "${start}"`);
  const to = sql.indexOf(end, from + start.length);
  assert.ok(to > from, `không thấy "${end}" sau "${start}"`);
  return sql.slice(from, to);
}

describe('DB-1: designer chỉ gắn tệp vào sản phẩm của mình', () => {
  const policy = () => last(chain, 'create policy vcube_digital_assets_designer_all', ';');
  const check = () => policy().split('with check')[1] ?? '';

  test('WITH CHECK đòi products.designer_id là người gọi', () => {
    assert.match(
      check(),
      /exists \(select 1 from public\.products p where p\.id = digital_assets\.product_id and p\.designer_id = \(select auth\.uid\(\)\)\)/,
    );
  });

  test('WITH CHECK chặn trỏ storage_path sang thư mục người khác', () => {
    assert.match(check(), /storage_path like 'cad\/' \|\| \(select auth\.uid\(\)\)::text \|\| '\/%'/);
    assert.match(check(), /position\('\.\.' in storage_path\) = 0/);
  });

  test('policy tạo bằng DDL thẳng, không qua helper nuốt lỗi', () => {
    assert.doesNotMatch(chain, /_vcube_make_policy\( 'digital_assets', 'vcube_digital_assets_designer_all'/);
  });

  test('products.designer_id có trước khi harden tạo policy (DB trắng)', () => {
    assert.match(read('20260901_baseline_schema.sql'), /alter table public\.products add column if not exists designer_id uuid/);
  });
});

describe('DB-1: giao tệp số chỉ lấy tệp đúng chủ', () => {
  const fn = () => last(chain, 'create or replace function public.finalize_digital_delivery(', '$function$;');

  test('không còn nhánh "dòng không có designer thì nhận tệp của bất kỳ ai"', () => {
    assert.doesNotMatch(fn(), /oi\.designer_id is null or da\.designer_id = oi\.designer_id/);
  });

  test('dòng không có designer chỉ nhận tệp của admin', () => {
    assert.match(
      fn(),
      /case when oi\.designer_id is null then exists \(select 1 from public\.user_profiles up where up\.id = da\.designer_id and up\.role = 'admin'\)/,
    );
  });

  test('dòng có designer: phải là chủ thật của sản phẩm và tệp trong thư mục của họ', () => {
    assert.match(fn(), /else da\.designer_id = oi\.designer_id and exists \(select 1 from public\.products p where p\.id = oi\.product_id and p\.designer_id = da\.designer_id\)/);
    assert.match(fn(), /da\.storage_path like 'cad\/' \|\| da\.designer_id \|\| '\/%'/);
  });
});

describe('DB-2: xưởng không Verified không cập nhật được đơn', () => {
  const fn = () => last(chain, 'create or replace function public.fn_protect_order_privileged_columns()', '$fn$;');

  test('trigger từ chối 42501 trước mọi kiểm tra cột/nấc', () => {
    const body = fn();
    const guard = body.indexOf("wp.verified_status = 'verified'");
    assert.ok(guard > 0, 'trigger chưa kiểm verified_status');
    assert.ok(guard < body.indexOf('to_jsonb(new)'), 'phải kiểm trước khi xét cột');
    assert.match(
      body,
      /if not exists \( ?select 1 from public\.workshop_profiles wp where wp\.user_id::text = \(select auth\.uid\(\)\)::text and wp\.partner_id = v_partner and wp\.verified_status = 'verified'\) then raise exception '[^']+' using errcode = '42501';/,
    );
  });

  test('trigger vẫn gắn BEFORE UPDATE trên orders', () => {
    assert.match(chain, /create trigger trg_protect_order_privileged_columns before update on public\.orders/);
  });
});

test('file dán tay chứa policy và trigger mới', () => {
  const manual = clean(readFileSync(join(process.cwd(), 'supabase/scripts/apply_all_manual.sql'), 'utf8'));
  assert.match(manual, /p\.id = digital_assets\.product_id/);
  assert.match(manual, /wp\.partner_id = v_partner and wp\.verified_status = 'verified'/);
});
