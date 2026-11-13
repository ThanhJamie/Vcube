-- =============================================================================
-- VCUBE — APPLIED 2026-11-12: B-6 refund/revoke
-- RPC refund_order + order_files.revoked_at + order_refunds + policy filters
-- Rollback: ~/vcube-db-backups/20261112/b6-refund.old.sql
--
-- PHẠM VI: snapshot các object đã chạy trực tiếp ngày 2026-11-12, KHÔNG phải toàn bộ
-- banner B-6. Hai object sau do supabase/migrations/20261112_runtime_reconciliation.sql
-- (#14) tạo, KHÔNG có trong file này:
--   · fn_orders_refund_payment_flag()
--   · trigger trg_orders_refund_payment on public.orders
-- Production parity của #14: NOT RUN — chuỗi mới chỉ verify trên DB trắng
-- (docs/security/applied/2026-11-13-migration-chain.md). File này KHÔNG khẳng định đã áp #14.
-- =============================================================================
begin;
alter table public.orders drop constraint if exists orders_payment_status_chk;
alter table public.orders add constraint orders_payment_status_chk
  check (payment_status in ('awaiting_payment','paid','cod','cancelled','unpaid','refunded')) not valid;
alter table public.orders validate constraint orders_payment_status_chk;

alter table public.order_files add column if not exists revoked_at timestamptz;
alter table public.order_files add column if not exists revoked_reason text;

create table if not exists public.order_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references public.orders(id) on delete cascade,
  amount numeric not null check (amount >= 0),
  reason text not null,
  actor uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.order_refunds enable row level security;
revoke all on public.order_refunds from anon, authenticated;
grant select on public.order_refunds to authenticated;
drop policy if exists vcube_order_refunds_admin_read on public.order_refunds;
create policy vcube_order_refunds_admin_read on public.order_refunds
  for select to authenticated using (public.is_admin());

drop policy if exists vcube_order_files_buyer_read on public.order_files;
create policy vcube_order_files_buyer_read on public.order_files
  for select to authenticated
  using (public.is_admin() or (revoked_at is null and exists (
    select 1 from public.orders o where o.id = order_files.order_id
      and o.user_id::text = (select auth.uid())::text)));

drop policy if exists vcube_cad_files_order_files_read on storage.objects;
create policy vcube_cad_files_order_files_read on storage.objects
  for select to authenticated
  using (bucket_id = 'cad-files' and exists (
    select 1 from public.order_files of join public.orders o on o.id = of.order_id
    where of.storage_path = objects.name
      and (o.user_id::text = (select auth.uid())::text or public.is_admin())
      and (of.revoked_at is null or public.is_admin())));

create or replace function public.refund_order(p_order_id text, p_amount numeric default null, p_reason text default null)
returns table(refund_id uuid, order_id text, amount numeric, revoked_files integer)
language plpgsql security definer set search_path = public, pg_temp
as $fn$
declare
  v_order public.orders%rowtype; v_amount numeric; v_reason text := nullif(btrim(coalesce(p_reason,'')),'');
  v_id uuid; v_files int := 0; v_is_service boolean := coalesce((select auth.jwt()->>'role'),'')='service_role';
begin
  if not (v_is_service or public.is_admin()) then raise exception 'Chỉ quản trị viên được hoàn tiền.' using errcode='42501'; end if;
  if p_order_id is null or btrim(p_order_id)='' then raise exception 'Thiếu mã đơn hàng.' using errcode='22023'; end if;
  select * into v_order from public.orders where id=p_order_id;
  if not found then raise exception 'Không tìm thấy đơn hàng.' using errcode='22023'; end if;
  if v_order.payment_status='refunded' then raise exception 'Đơn đã được hoàn tiền trước đó.' using errcode='23505'; end if;
  if v_order.payment_status<>'paid' then raise exception 'Chỉ hoàn tiền đơn đã thanh toán.' using errcode='22023'; end if;
  v_amount := coalesce(p_amount, v_order.total_amount, 0);
  if v_amount < 0 or v_amount > coalesce(v_order.total_amount,0) then raise exception 'Số tiền hoàn không hợp lệ.' using errcode='22023'; end if;
  if v_reason is null then raise exception 'Cần ghi lý do hoàn tiền.' using errcode='22023'; end if;
  update public.orders o set payment_status='refunded',
    payment=jsonb_set(jsonb_set(coalesce(o.payment,'{}'::jsonb),'{status}','"refunded"'::jsonb,true),'{refundedDate}',to_jsonb(now()),true),
    updated_at=now() where o.id=p_order_id;
  update public.order_files f set revoked_at=now(), revoked_reason=v_reason
   where f.order_id=p_order_id and f.revoked_at is null;
  get diagnostics v_files = row_count;
  insert into public.order_refunds(order_id,amount,reason,actor) values (p_order_id,v_amount,v_reason,(select auth.uid())) returning id into v_id;
  return query select v_id,p_order_id,v_amount,v_files;
end $fn$;
revoke all on function public.refund_order(text,numeric,text) from public, anon;
grant execute on function public.refund_order(text,numeric,text) to authenticated;

create or replace function public.get_my_order_files(p_order_id text default null)
returns table(id uuid, order_id text, product_id text, product_name text, storage_path text,
  license text, file_format text, file_size_bytes bigint, watermark_required boolean,
  download_limit integer, created_at timestamptz)
language sql stable security definer set search_path = public
as $function$
  select f.id,f.order_id,f.product_id,p.name,f.storage_path,f.license,
         coalesce(da.file_format,''),da.file_size_bytes,coalesce(da.watermark_required,true),da.download_limit,f.created_at
    from public.order_files f join public.orders o on o.id=f.order_id
    left join public.products p on p.id=f.product_id
    left join public.digital_assets da on da.product_id=f.product_id and da.storage_path=f.storage_path
   where (public.is_admin() or (o.user_id=(select auth.uid()) and f.revoked_at is null))
     and (p_order_id is null or f.order_id=p_order_id)
   order by f.created_at desc;
$function$;
commit;
