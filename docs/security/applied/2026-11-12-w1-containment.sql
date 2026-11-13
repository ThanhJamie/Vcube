-- =============================================================================
-- VCUBE — APPLIED 2026-11-12: W1 containment (owner-approved)
-- Project: vcxarjwzbihvurpkcufa (Supabase)
-- Scope: P0-6 finalize_digital_delivery + P0-2 interim guest-insert WITH CHECK
-- KHÔNG phải migration repo; đã chạy trực tiếp bằng SQL editor/MCP.
-- Rollback: ~/vcube-db-backups/20261112/{finalize.old.sql,guest_insert.old.sql}
-- =============================================================================
-- Đã chạy trong MỘT transaction:
begin;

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

commit;
