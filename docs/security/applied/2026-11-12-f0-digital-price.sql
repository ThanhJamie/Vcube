-- =============================================================================
-- VCUBE — APPLIED 2026-11-12: F0 chặn client tự khai giá kênh TỆP SỐ
-- Môi trường: Supabase project của repo (DB sống, đã apply qua MCP execute_sql).
-- Thời điểm: 2026-11-12. Idempotent (chạy lại an toàn).
-- Rollback: xem khối ROLLBACK ở cuối file; backup trước khi apply:
--           ~/vcube-db-backups/20261112-f0/README.md (pricing_source CHƯA tồn tại).
-- =============================================================================
begin;

-- 1) Cờ nguồn giá để F1/F3 đối soát; mặc định 'legacy' cho đơn cũ và kênh in.
alter table public.orders add column if not exists pricing_source text not null default 'legacy';

comment on column public.orders.pricing_source is
  'server = mọi dòng là tệp số và giá khớp products.price_digital; legacy = kênh in/thiếu dữ liệu (chưa ép giá).';

-- 2) Ép giá đơn toàn tệp số. Kênh in (hoặc thiếu product/giá) giữ nguyên hành vi ⇒ 'legacy'.
create or replace function public.fn_orders_digital_price()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_item jsonb;
  v_pd   numeric;
begin
  new.pricing_source := 'legacy';
  if jsonb_array_length(coalesce(new.items, '[]'::jsonb)) = 0 then
    return new;
  end if;

  -- Kênh in (đơn trộn) do F3 xử lý vì cần quote ⇒ không ép giá ở đây.
  if exists (select 1 from jsonb_array_elements(new.items) e
              where coalesce(e ->> 'type', '') <> 'digital') then
    return new;
  end if;

  for v_item in select * from jsonb_array_elements(new.items) loop
    select p.price_digital into v_pd from public.products p where p.id = v_item ->> 'productId';
    if v_pd is null or v_pd <= 0 then
      return new;                                  -- thiếu giá máy chủ ⇒ không có gì để đối chiếu
    end if;
    if abs(coalesce((v_item ->> 'price')::numeric, 0) - v_pd) > 0.5 then
      raise exception 'Giá tệp số không khớp giá máy chủ.' using errcode = '22023';
    end if;
  end loop;

  new.pricing_source := 'server';
  return new;
end $fn$;

drop trigger if exists trg_orders_digital_price on public.orders;
create trigger trg_orders_digital_price
  before insert or update of items on public.orders
  for each row execute function public.fn_orders_digital_price();

-- 3) Dòng tiền tệp số lấy giá từ server (client không quyết unit_price/line_total).
create or replace function public.fn_order_items_digital_price()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_pd numeric;
begin
  if new.fulfillment = 'digital' then
    select p.price_digital into v_pd from public.products p where p.id = new.product_id;
    if v_pd is not null and v_pd > 0 then
      new.unit_price := v_pd;
      new.line_total := v_pd * new.quantity;
    end if;
  end if;
  return new;
end $fn$;

drop trigger if exists trg_order_items_digital_price on public.order_items;
create trigger trg_order_items_digital_price
  before insert or update on public.order_items
  for each row execute function public.fn_order_items_digital_price();

commit;

-- =============================================================================
-- ROLLBACK — chạy khối dưới khi cần hoàn nguyên hoàn toàn (mất cờ pricing_source):
--   begin;
--   drop trigger if exists trg_orders_digital_price on public.orders;
--   drop trigger if exists trg_order_items_digital_price on public.order_items;
--   drop function if exists public.fn_orders_digital_price();
--   drop function if exists public.fn_order_items_digital_price();
--   alter table public.orders drop column if exists pricing_source;
--   commit;
-- =============================================================================
