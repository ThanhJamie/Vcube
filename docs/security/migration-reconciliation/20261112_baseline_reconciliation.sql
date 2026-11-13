-- =============================================================================
-- VCUBE — RECONCILIATION DRAFT 2026-11-12 (chưa đưa vào supabase/migrations)
-- ⚠ SUPERSEDED (2026-11-13): nội dung file này đã được gộp vào
--    supabase/migrations/20261112_runtime_reconciliation.sql (#14) và áp sạch trên DB
--    trắng (xem docs/security/applied/2026-11-13-migration-chain.md). KHÔNG chạy file
--    này nữa — chỉ giữ làm bản ghi lịch sử của đợt reconciliation.
-- Mục tiêu: tái lập các thay đổi ĐÃ ÁP + function drift trên một DB trắng.
-- ĐIỀU KIỆN TIÊN QUYẾT (chạy trước file này):
--   1) 13 file trong supabase/migrations/ theo thứ tự tên.
--   2) scripts/sql/2026-11-09-order-atomic.sql  (create/confirm/claim RPC + order_items)
--   3) scripts/sql/2026-11-09-digital-delivery.sql (finalize/get_my_order_files gốc)
-- Sau đó chạy file này để áp containment P0-6/P0-2/P0-1/P0-3.
-- KHÔNG áp production khi chưa có DB owner review + staging.
-- Rollback: không có script riêng; các object idempotent, lùi theo khối ROLLBACK của
--   #15/#16 hoặc bản backup chụp trước khi áp.
-- =============================================================================

begin;

-- from docs/security/applied/2026-11-12-w1-containment.sql
create or replace function public.finalize_digital_delivery(
  p_order_id text,
  p_token text default null
)
returns table (
  id uuid, order_id text, product_id text, product_name text,
  storage_path text, license text, file_format text, file_size_bytes bigint,
  watermark_required boolean, created_at timestamptz
)
language plpgsql security definer set search_path = public, pg_temp
as $function$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_ready boolean;
  v_is_service boolean := coalesce((select auth.jwt() ->> 'role'), '') = 'service_role';
begin
  if p_order_id is null or btrim(p_order_id) = '' then
    raise exception 'Thiếu mã đơn hàng.' using errcode = '22023';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found then
    raise exception 'Không có quyền với đơn hàng này.' using errcode = '42501';
  end if;

  -- Owner | admin | service_role | guest token. KHÔNG dùng is_admin_or_lab().
  if not (
       v_is_service
       or public.is_admin()
       or (v_uid is not null and v_order.user_id = v_uid)
       or (v_order.user_id is null
           and p_token is not null
           and length(btrim(p_token)) >= 12
           and v_order.secure_access_token = btrim(p_token))
     ) then
    raise exception 'Không có quyền với đơn hàng này.' using errcode = '42501';
  end if;

  -- P0-6: CHỈ đơn paid (server xác nhận) và chưa cancelled.
  v_ready := (v_order.payment_status = 'paid' and v_order.status <> 'cancelled');

  if not v_ready then
    return;
  end if;

  insert into public.order_files (order_id, product_id, storage_path, license)
  select distinct v_order.id, da.product_id, da.storage_path,
         coalesce(nullif(btrim(da.license_type), ''), 'personal')
    from public.order_items oi
    join public.digital_assets da
      on da.product_id = oi.product_id
     and (oi.designer_id is null or da.designer_id = oi.designer_id)
   where oi.order_id = v_order.id
     and oi.fulfillment = 'digital'
     and da.storage_path is not null
     and btrim(da.storage_path) <> ''
  on conflict (order_id, storage_path) do nothing;

  return query
  select f.id, f.order_id, f.product_id, p.name, f.storage_path, f.license,
         coalesce(da.file_format, ''), da.file_size_bytes,
         coalesce(da.watermark_required, true), f.created_at
    from public.order_files f
    left join public.products p on p.id = f.product_id
    left join public.digital_assets da
           on da.product_id = f.product_id and da.storage_path = f.storage_path
   where f.order_id = v_order.id
   order by f.created_at;
end;
$function$;

drop policy if exists vcube_orders_guest_insert on public.orders;
create policy vcube_orders_guest_insert on public.orders
  for insert to anon, authenticated
  with check (
    secure_access_token is not null
    and length(btrim(secure_access_token)) >= 12
    and coalesce(btrim(customer_email), '') <> ''
    and items is not null
    and (user_id is null or user_id = (select auth.uid()))
    and status = 'pending_payment'
    and coalesce(status_stage_index, 0) = 0
    and coalesce(layer_progress, 0) = 0
    and assigned_workshop_id is null
    and payment_status in ('awaiting_payment', 'cod')
    and coalesce(payment->>'isPaid', 'false') <> 'true'
    and coalesce(payment->>'status', '') <> 'paid'
  );

-- from docs/security/applied/2026-11-12-p0-1-p0-3.sql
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

-- from docs/security/applied/2026-11-12-warranty-scope.sql
drop policy if exists vcube_warranty_claims_staff_read on public.warranty_claims;
create policy vcube_warranty_claims_staff_read on public.warranty_claims
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = warranty_claims.order_id
        and o.assigned_workshop_id is not null
        and o.assigned_workshop_id = public.current_workshop_partner_id()
    )
  );

drop policy if exists vcube_warranty_claims_staff_update on public.warranty_claims;
create policy vcube_warranty_claims_staff_update on public.warranty_claims
  for update to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = warranty_claims.order_id
        and o.assigned_workshop_id is not null
        and o.assigned_workshop_id = public.current_workshop_partner_id()
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = warranty_claims.order_id
        and o.assigned_workshop_id is not null
        and o.assigned_workshop_id = public.current_workshop_partner_id()
    )
  );

drop policy if exists vcube_warranty_claims_customer_insert on public.warranty_claims;
create policy vcube_warranty_claims_customer_insert on public.warranty_claims
  for insert to authenticated
  with check (
    user_id::text = (select auth.uid())::text
    and exists (
      select 1 from public.orders o
      where o.id = warranty_claims.order_id
        and o.user_id::text = (select auth.uid())::text
    )
  );

commit;

-- =============================================================================
-- POST-CHECK (chạy sau commit, SELECT-only):
--   select policyname, with_check from pg_policies
--    where schemaname='public' and tablename='orders' and policyname='vcube_orders_guest_insert';
--   select pg_get_functiondef('public.finalize_digital_delivery(text,text)'::regprocedure);
--   select tgname from pg_trigger where tgrelid='public.orders'::regclass and tgname='trg_orders_stage_gate';
--   -- kỳ vọng: guest_insert có 7 điều kiện; finalize paid-only; trigger tồn tại.
-- =============================================================================
