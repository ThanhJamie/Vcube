-- =============================================================================
-- VCUBE — APPLIED 2026-11-12: P0-3 warranty scope
-- Rollback: ~/vcube-db-backups/20261112/warranty.old.sql
-- =============================================================================
begin;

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
