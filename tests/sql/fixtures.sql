-- Dữ liệu chung cho mọi bài test SQL + hàm assert. Chạy bằng superuser (không có JWT).
\set ON_ERROR_STOP 1
create schema t;

-- Chạy `p_sql` bằng ĐÚNG vai đang set; phải ném lỗi có sqlstate `p_state`.
create function t.expect_error(p_sql text, p_state text, p_label text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate = p_state then return; end if;
    raise exception 'TEST FAIL: % — mong % nhưng nhận % (%)', p_label, p_state, sqlstate, sqlerrm;
  end;
  raise exception 'TEST FAIL: % — lẽ ra phải bị từ chối', p_label;
end $$;

create function t.expect(p_ok boolean, p_label text) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'TEST FAIL: %', p_label; end if;
end $$;

create function t.ok(p_sql text, p_label text) returns void language plpgsql as $$
begin
  execute p_sql;
exception when others then
  raise exception 'TEST FAIL: % — bị từ chối: % (%)', p_label, sqlerrm, sqlstate;
end $$;

create function t.count(p_sql text) returns bigint language plpgsql as $$
declare n bigint; begin execute 'select count(*) from (' || p_sql || ') q' into n; return n; end $$;

-- Số hàng bị tác động bởi một câu DML (RLS che hàng ⇒ 0, không ném lỗi).
create function t.affected(p_sql text) returns bigint language plpgsql as $$
declare n bigint; begin execute p_sql; get diagnostics n = row_count; return n; end $$;

-- Đóng vai người dùng PostgREST: `select t.login('<uuid>')` rồi `set role authenticated`.
create function t.login(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, false)
$$;
create function t.anon() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"anon"}', false)
$$;

grant usage on schema t to anon, authenticated, service_role;
grant execute on all functions in schema t to anon, authenticated, service_role;

-- a = admin, b = người mua, c = người lạ, d/e = designer, f/g/h = xưởng (Verified, Verified, Suspended)
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
 ('00000000-0000-0000-0000-00000000000b', 'buyer@test.local'),
 ('00000000-0000-0000-0000-00000000000c', 'stranger@test.local'),
 ('00000000-0000-0000-0000-00000000000d', 'designer1@test.local'),
 ('00000000-0000-0000-0000-00000000000e', 'designer2@test.local'),
 ('00000000-0000-0000-0000-00000000000f', 'w1@test.local'),
 ('00000000-0000-0000-0000-000000000010', 'w2@test.local'),
 ('00000000-0000-0000-0000-000000000011', 'w3@test.local');
-- Trigger bảo vệ cột đặc quyền chặn cả superuser (không có admin JWT) ⇒ tắt trong lúc seed.
alter table public.user_profiles disable trigger user;
insert into public.user_profiles (id, email) select id, email from auth.users on conflict (id) do nothing;
update public.user_profiles set role = 'admin'    where id = '00000000-0000-0000-0000-00000000000a';
update public.user_profiles set role = 'designer' where id in ('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000e');
update public.user_profiles set role = 'workshop' where id in ('00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000011');

alter table public.user_profiles enable trigger user;

alter table public.workshop_profiles disable trigger user;
insert into public.workshop_profiles (user_id, partner_id, verified_status, workshop_name) values
 ('00000000-0000-0000-0000-00000000000f', 'wp1', 'Verified', 'W1'),
 ('00000000-0000-0000-0000-000000000010', 'wp2', 'Verified', 'W2'),
 ('00000000-0000-0000-0000-000000000011', 'wp3', 'Suspended', 'W3');
alter table public.workshop_profiles enable trigger user;

insert into public.products (id, name, price_physical, price_digital, designer_id, status) values
 ('p1', 'Sản phẩm sàn', 100000, 30000, null, 'published'),
 ('p2', 'Chỉ bán tệp', 0, 40000, null, 'published'),
 ('p3', 'Của designer 1', 200000, 50000, '00000000-0000-0000-0000-00000000000d', 'published');

insert into public.pricing_configs (id, is_active, config) values ('test-formula', true,
 '{"volumeDiscounts":[{"minQty":1,"maxQty":4,"discountPercent":0},{"minQty":5,"maxQty":49,"discountPercent":15},{"minQty":50,"discountPercent":30}],
   "economyDiscountPercent":10,"expressRushSurchargePercent":30,"customEngravingFee":50000,"customLogoUploadFee":80000}')
 on conflict (id) do update set is_active = true, config = excluded.config;
delete from public.pricing_configs where id <> 'test-formula';

insert into public.site_content (id, settings) values ('default', '{"standardShippingFee":30000,"freeShippingThreshold":500000}')
 on conflict (id) do update set settings = excluded.settings;
delete from public.site_content where id <> 'default';
