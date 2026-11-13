-- =============================================================================
-- VCUBE — 20261113: admin containment (D1 refund full-only, D3/D4 stage gate, D7 transitions)
-- Nguồn: docs/po/marketplace/W1-SECURITY-REVIEW.md (P0-1/P0-2/P0-6)
-- Idempotent: create or replace only. Không đụng #14, không đụng policy khác.
-- Rollback: xem cuối file.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- D1 — refund_order: chỉ hoàn TOÀN PHẦN, retry idempotent
-- -----------------------------------------------------------------------------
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

  -- D1: đơn đã refunded ⇒ trả bản ghi cũ (retry idempotent), không raise 23505.
  if v_order.payment_status='refunded' then
    select r.id, r.amount into v_id, v_amount
      from public.order_refunds r where r.order_id=p_order_id
     order by r.created_at desc, r.id desc limit 1;
    if v_id is null then raise exception 'Đơn đã hoàn tiền nhưng thiếu bản ghi hoàn tiền.' using errcode='23505'; end if;
    return query select v_id, p_order_id, v_amount,
      (select count(*)::int from public.order_files f where f.order_id=p_order_id and f.revoked_at is not null);
    return;
  end if;

  if v_order.payment_status<>'paid' then raise exception 'Chỉ hoàn tiền đơn đã thanh toán.' using errcode='22023'; end if;

  -- D1: hoàn một phần chưa hỗ trợ — lệch quá 0.5đ (làm tròn VND) là sai.
  if p_amount is not null and abs(p_amount - coalesce(v_order.total_amount,0)) > 0.5 then
    raise exception 'Chỉ hỗ trợ hoàn toàn phần (tổng đơn %).', coalesce(v_order.total_amount,0) using errcode='22023';
  end if;
  v_amount := coalesce(p_amount, v_order.total_amount, 0);
  if v_amount <= 0 then raise exception 'Số tiền hoàn không hợp lệ.' using errcode='22023'; end if;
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
-- service_role cần quyền này để nhánh v_is_service ở trên có nghĩa (migration/script server-side).
grant execute on function public.refund_order(text,numeric,text) to service_role;

-- -----------------------------------------------------------------------------
-- D3 + D4 — fn_orders_stage_gate: bỏ bypass admin, cấm nhảy cóc, chặn nấc >=3
-- service_role VẪN bypass (migration/seed chạy bằng khoá server).
-- -----------------------------------------------------------------------------
create or replace function public.fn_orders_stage_gate()
returns trigger language plpgsql security definer set search_path = public
as $fn$
declare
  v_old int := coalesce(old.status_stage_index,0);
  v_new int := coalesce(new.status_stage_index,0);
begin
  if coalesce((select auth.jwt() ->> 'role'), '') = 'service_role' then
    return new;
  end if;
  -- Cấm nhảy bước tuyệt đối: chỉ cho new = old + 1 (lùi nấc/giữ nguyên không chặn).
  if v_new > v_old + 1 then
    raise exception 'VCUBE: không được nhảy cóc nấc sản xuất (% → %).', v_old, v_new
      using errcode = '42501';
  end if;
  -- D4: tiến vào nấc sản xuất phải đã thanh toán và không phải COD.
  if v_new > v_old and v_new >= 3 then
    if coalesce(new.payment_status,'') <> 'paid' then
      raise exception 'Chưa xác nhận thanh toán — không vào nấc sản xuất.' using errcode = '42501';
    end if;
    if coalesce(new.payment_method,'') = 'cod' then
      raise exception 'COD chưa bật.' using errcode = '42501';
    end if;
  end if;
  return new;
end
$fn$;

-- -----------------------------------------------------------------------------
-- D7 — allowed_order_transitions: read-only, 1 dòng cho nấc kế tiếp
-- -----------------------------------------------------------------------------
create or replace function public.allowed_order_transitions(p_order_id text)
returns table(next_stage int, allowed boolean, reason text)
language plpgsql stable security definer set search_path = public, pg_temp
as $fn$
declare
  v_order public.orders%rowtype; v_next int;
begin
  if not (coalesce((select auth.jwt()->>'role'),'')='service_role' or public.is_admin()) then
    raise exception 'Chỉ quản trị viên được xem luồng chuyển nấc.' using errcode='42501';
  end if;
  if p_order_id is null or btrim(p_order_id)='' then raise exception 'Thiếu mã đơn hàng.' using errcode='22023'; end if;
  select * into v_order from public.orders where id=p_order_id;
  if not found then raise exception 'Không tìm thấy đơn hàng.' using errcode='22023'; end if;

  v_next := coalesce(v_order.status_stage_index,0) + 1;
  if v_next > 7 then
    return query select 7, false, 'Đơn đã ở nấc cuối.'::text;
    return;
  end if;
  if v_order.status in ('completed','cancelled') then
    return query select v_next, false, 'Đơn đã kết thúc — không chuyển nấc.'::text;
    return;
  end if;
  if v_order.payment_status = 'refunded' then
    return query select v_next, false, 'Đơn đã hoàn tiền — không chuyển nấc.'::text;
    return;
  end if;
  if v_next >= 3 and coalesce(v_order.payment_status,'') <> 'paid' then
    return query select v_next, false, 'Chưa xác nhận thanh toán — không vào nấc sản xuất.'::text;
    return;
  end if;
  if v_next >= 3 and coalesce(v_order.payment_method,'') = 'cod' then
    return query select v_next, false, 'COD chưa bật.'::text;
    return;
  end if;
  return query select v_next, true, null::text;
end $fn$;

revoke all on function public.allowed_order_transitions(text) from public, anon;
grant execute on function public.allowed_order_transitions(text) to authenticated;
grant execute on function public.allowed_order_transitions(text) to service_role;

-- =============================================================================
-- ROLLBACK (chạy tay, ngoài migration; KHÔNG tự chạy)
--   1) Bản gốc 2 function: ~/vcube-db-backups/20261113-admin/{refund_order,fn_orders_stage_gate}.old.sql
--      (tương đương supabase/migrations/20261112_runtime_reconciliation.sql:844 và :986)
--   2) drop function if exists public.allowed_order_transitions(text);
--   Giữ nguyên grant hiện có của refund_order sau khi khôi phục.
-- =============================================================================
