-- =============================================================================
-- VCUBE — APPLIED 2026-11-12 (owner-approved): P0-1 + P0-3 containment
-- Project: vcxarjwzbihvurpkcufa
-- Rollback: ~/vcube-db-backups/20261112/p0-1-3.old.sql
-- KHÔNG phải migration repo.
-- =============================================================================
begin;

-- P0-3: bỏ lab khỏi order_files (giữ tên policy cho allowlist harden)
drop policy if exists vcube_order_files_buyer_read on public.order_files;
create policy vcube_order_files_buyer_read on public.order_files
  for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.orders o
    where o.id = order_files.order_id and o.user_id::text = (select auth.uid())::text
  ));

drop policy if exists vcube_order_files_staff_insert on public.order_files;
create policy vcube_order_files_staff_insert on public.order_files
  for insert to authenticated with check (public.is_admin());

drop policy if exists vcube_order_files_staff_update on public.order_files;
create policy vcube_order_files_staff_update on public.order_files
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- P0-3: storage cad-files read qua order_files: bỏ lab
drop policy if exists vcube_cad_files_order_files_read on storage.objects;
create policy vcube_cad_files_order_files_read on storage.objects
  for select to authenticated
  using (bucket_id = 'cad-files' and exists (
    select 1 from public.order_files of join public.orders o on o.id = of.order_id
    where of.storage_path = objects.name
      and (o.user_id::text = (select auth.uid())::text or public.is_admin())
  ));

-- P0-3: RPC definer không bị policy che
create or replace function public.get_my_order_files(p_order_id text default null)
returns table(id uuid, order_id text, product_id text, product_name text, storage_path text,
  license text, file_format text, file_size_bytes bigint, watermark_required boolean,
  download_limit integer, created_at timestamptz)
language sql stable security definer set search_path = public
as $function$
  select f.id, f.order_id, f.product_id, p.name, f.storage_path, f.license,
         coalesce(da.file_format, ''), da.file_size_bytes,
         coalesce(da.watermark_required, true), da.download_limit, f.created_at
    from public.order_files f
    join public.orders o on o.id = f.order_id
    left join public.products p on p.id = f.product_id
    left join public.digital_assets da on da.product_id = f.product_id and da.storage_path = f.storage_path
   where (public.is_admin() or o.user_id = (select auth.uid()))
     and (p_order_id is null or f.order_id = p_order_id)
   order by f.created_at desc;
$function$;

-- P0-1: chặn lab vào nấc sản xuất bằng PATCH trực tiếp (fail-closed vì chưa có verifier)
create or replace function public.fn_orders_stage_gate()
returns trigger language plpgsql security definer set search_path = public
as $fn$
begin
  if public.is_admin() or coalesce((select auth.jwt() ->> 'role'), '') = 'service_role' then
    return new;
  end if;
  if coalesce(old.status_stage_index, 0) < 3 and coalesce(new.status_stage_index, 0) >= 3 then
    raise exception 'VCUBE: chưa đủ hồ sơ tệp in để vào nấc sản xuất.'
      using errcode = '42501';
  end if;
  return new;
end
$fn$;

drop trigger if exists trg_orders_stage_gate on public.orders;
create trigger trg_orders_stage_gate
  before update on public.orders
  for each row execute function public.fn_orders_stage_gate();

commit;
