-- =============================================================================
-- VCUBE — DRAFT: cưỡng chế trạng thái đơn ở tầng DB (V1 / ORDER-01)
-- =============================================================================
-- ⛔ ĐÂY LÀ DRAFT. KHÔNG nằm trong `supabase/migrations/`. KHÔNG áp production
--    khi chưa có: (1) PO chốt các mục ở `docs/po/V1-ORDER-STATUS-ENFORCEMENT.md`
--    §10, (2) DB owner review, (3) app đã chuyển sang gọi RPC (Phase 2 mới đóng
--    đường ghi trực tiếp).
--    Trạng thái W1-SEC (2026-11-12): **DRAFT / BLOCKED_RUNTIME** — chưa chạy trên
--    bất kỳ DB nào; RUNTIME-NEGATIVE-TEST = NOT RUN. Gói review + thứ tự áp +
--    tiêu chí ký: `docs/po/marketplace/W1-SECURITY-REVIEW.md`.
--    P0-2 (file này) và P0-6 (`docs/security/digital-delivery-guard.draft.sql`)
--    PHẢI áp cùng một đợt — xem review §5.
--
-- MỤC TIÊU
--   P0-2  chặn anon/khách INSERT đơn tự đặt status/status_stage_index/
--         assigned_workshop_id/items/payment  → vẫn giữ guest checkout qua
--         `create_order_atomic` (SECURITY DEFINER, server tự sinh).
--   P0-1  chặn xưởng được gán PATCH thẳng `status_stage_index = 3`
--         → chỉ tiến/lùi qua `advance_order_stage` (+ trigger phòng thủ).
--   P1-2  máy trạng thái: không nhảy nấc, không lùi sai luật, terminal
--         `completed`/`cancelled`, rollback qua biên in chỉ khi cổng đóng.
--   P1-3  trừ kho idempotent bằng ledger UNIQUE (không trừ 2 lần).
--
-- KHÔNG LÀM Ở ĐÂY
--   * Không tính lại giá/phí (pricing vẫn client-declared — xem cột
--     `orders.pricing_source`; quyết định D-9 trong tài liệu PO).
--   * Không tạo verifier Storage. Bảng proof chỉ NHẬN kết quả do verifier
--     server/service-role ghi; RPC KHÔNG nhận mảng `verified` từ client.
--   * Không sửa `confirm_payment_atomic` / `finalize_digital_delivery`
--     (`finalize_digital_delivery` có draft riêng:
--     `docs/security/digital-delivery-guard.draft.sql`; `confirm_payment_atomic`
--     đã đúng theo SEC-DB §5, không sửa).
--
-- ĐIỀU KIỆN TIÊN QUYẾT
--   1. `scripts/sql/2026-11-09-order-atomic.sql` đã áp (tạo `orders.idempotency_key`
--      + `create_order_atomic` bản cũ). File này `create or replace` để SIẾT lại;
--      thứ tự: bản cũ trước, file này sau.
--   2. `scripts/sql/2026-11-09-digital-delivery.sql` đã áp nếu bật digital.
--   3. Bucket/policy tệp in: xem `docs/security/print-files-storage-policy.draft.sql`
--      (CHƯA ÁP). Bảng `public.order_print_files` (file-policy §2) PHẢI được áp TRƯỚC
--      lần gọi `advance_order_stage` đầu tiên cho đơn physical. Nếu chưa có bảng,
--      `order_print_gate_open` ném 42P01; RPC chỉ gọi gate khi VÀO sản xuất (J3-04)
--      nên 0→1/digital vẫn chạy, còn 2→3 lỗi cho tới khi áp bảng → fail-closed.
--      Chưa có verifier ⇒ cổng in vẫn đóng ⇒ đơn physical dừng ở nấc 2 (có chủ đích).
--
-- THỨ TỰ ÁP (3 phase, KHÔNG gộp)
--   PHASE 1  DDL + helper + RPC. Chưa đổi hành vi (app cũ vẫn chạy PostgREST).
--   PHASE 2A INTERIM (khuyến nghị khi cần giảm rủi ro ngay): siết WITH CHECK của
--            `vcube_orders_guest_insert` — chặn tự khai paid/stage/assignment mà
--            KHÔNG revoke grant. Cần `VITE_ATOMIC_ORDER=true`.
--   PHASE 2  Đóng đường ghi trực tiếp (revoke + drop policy + trigger).
--            CHỈ chạy sau khi app đã deploy bản gọi RPC và đã verify.
--   PHASE 3  Backfill TEMPLATE (chạy tay, đọc kết quả audit trước khi update).
--
-- ROLLBACK: xem §RB ở cuối file. Mỗi phase rollback độc lập, thứ tự ngược.
-- =============================================================================


-- #############################################################################
-- PHASE 0 — PREFLIGHT (CHỈ ĐỌC, chạy trước mọi thứ)
-- #############################################################################
-- Chạy bằng vai trò postgres trên SQL Editor / psql. Không ghi gì.
--
-- (0.a) Điều kiện tiên quyết: cột idempotency + RPC cũ phải tồn tại.
--   select column_name from information_schema.columns
--    where table_schema='public' and table_name='orders'
--      and column_name in ('idempotency_key','status_stage_index','assigned_workshop_id');
--   select p.proname, pg_get_function_identity_arguments(p.oid)
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname='public'
--      and p.proname in ('create_order_atomic','confirm_payment_atomic','is_admin',
--                        'current_app_role','current_workshop_partner_id');
--
-- (0.b) Phân bố nấc / trạng thái / thanh toán (để chốt backfill):
--   select status, status_stage_index, payment_status, count(*)
--     from public.orders group by 1,2,3 order by 1,2,3;
--
-- (0.c) Đơn đã vào sản xuất nhưng chưa gán xưởng (sẽ kẹt sau Phase 2):
--   select count(*) from public.orders
--    where status_stage_index >= 1 and assigned_workshop_id is null;
--
-- (0.d) Đơn đã vào sản xuất nhưng chưa paid/COD (cần đối soát thủ công):
--   select count(*) from public.orders
--    where status_stage_index >= 1 and payment_status not in ('paid','cod');
--
-- (0.e) Policy/trigger hiện có trên orders (đối chiếu trước khi drop):
--   select policyname, cmd, roles from pg_policies
--    where schemaname='public' and tablename='orders' order by policyname;
--   select tgname from pg_trigger
--    where tgrelid='public.orders'::regclass and not tgisinternal order by tgname;
--
-- (0.f) GRANT thô hiện tại (Phase 2 revoke dựa trên số này — phải chụp lại để rollback):
--   select grantee, privilege_type from information_schema.role_table_grants
--    where table_schema='public' and table_name in ('orders','order_items')
--    order by table_name, grantee, privilege_type;
--
-- (0.g) CỔNG PHASE 2 — app đã chuyển hết đường ghi trực tiếp chưa? (kiểm ở repo/CI,
--       không phải SQL). Phase 2 chỉ được chạy khi TẤT CẢ đều đã gọi RPC:
--   * `src/backend/supabase/database.ts` insert `orders` (legacy checkout) → tắt
--     (VITE_ATOMIC_ORDER) hoặc đã bị bỏ khỏi build.
--   * `src/backend/services/workshop/queue.ts` UPDATE `orders` (stage/status/layer)
--     → `advance_order_stage` / `set_order_layer_progress` / `complete_order`.
--   * `src/backend/supabase/orderStatus.ts` UPDATE `orders` → RPC tương ứng.
--   * `src/backend/services/orderService.ts` admin confirm → `confirm_payment_atomic`
--     (đã có) + không PATCH `orders` trực tiếp ngoài RPC.
--   Nếu còn 1 call site PATCH/INSERT trực tiếp ⇒ Phase 2 sẽ làm hỏng luồng đó
--   (RLS trả 0 dòng, KHÔNG ném lỗi ⇒ UI "thành công giả" nếu không kiểm rowcount).
--
-- (0.h) Điều kiện P0-6 (bắt buộc cùng đợt): sau Phase 2 phải xác nhận
--       `finalize_digital_delivery` đã là bản `payment_status='paid'`-only.
--       Kiểm bằng: `select prosrc like '%fulfillment = ''digital''%' and
--       prosrc not like '%payment_status = ''paid''%' ...` — hoặc đơn giản hơn:
--       chạy N1/N5 của `digital-delivery-guard.draft.sql §5` ngay sau Phase 2.
--       Phase 2 một mình KHÔNG đóng P0-6 (đơn digital 0đ vẫn qua RPC).
--
-- KẾT QUẢ PHẢI ĐƯỢC GHI LẠI (số đếm, không PII) TRƯỚC KHI CHẠY PHASE 1.
-- #############################################################################


-- #############################################################################
-- PHASE 1 — DDL, helper, RPC (an toàn, chưa đổi hành vi ghi)
-- #############################################################################
begin;

-- -----------------------------------------------------------------------------
-- 1.1 Cột bổ sung trên `orders`
-- -----------------------------------------------------------------------------
-- `stage_policy_version`:
--   2 = đơn tạo sau khi bật cưỡng chế ⇒ phải có proof mới vào nấc >= 3.
--   1 = đơn legacy (grandfather) ⇒ không chặn tiến/lùi trong vùng sản xuất,
--       nhưng event vẫn được ghi để audit. Không được cấp giá trị 1 cho đơn mới.
-- `pricing_source`: đánh dấu tiền do client khai (trung thực dữ liệu).
-- `completed_at` / `cancelled_at`: mốc terminal, phục vụ audit + idempotent.
alter table public.orders add column if not exists stage_policy_version smallint not null default 2;
alter table public.orders add column if not exists pricing_source       text     not null default 'client_declared';
alter table public.orders add column if not exists completed_at         timestamptz;
alter table public.orders add column if not exists cancelled_at         timestamptz;
alter table public.orders add column if not exists cancelled_reason     text;

comment on column public.orders.stage_policy_version is
  '2 = đơn mới, bắt buộc proof tệp in trước nấc 3. 1 = legacy grandfathered (không cấp cho đơn mới).';
comment on column public.orders.pricing_source is
  'client_declared = tiền do client gửi (CHƯA xác thực server). server_priced = tính lại từ pricing config (chưa làm — D-9).';

do $do$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'orders_stage_policy_version_chk'
                    and conrelid = 'public.orders'::regclass) then
    alter table public.orders add constraint orders_stage_policy_version_chk
      check (stage_policy_version in (1, 2));
  end if;
end $do$;

-- -----------------------------------------------------------------------------
-- 1.2 `order_policy` — cờ nghiệp vụ, MỘT dòng, admin sửa
-- -----------------------------------------------------------------------------
-- Mặc định FAIL-CLOSED. PO bật từng cờ sau khi chốt (D-1/D-2/D-3).
create table if not exists public.order_policy (
    id                         smallint primary key default 1
                               check (id = 1),
    require_paid_before_print  boolean not null default true,
    cod_start_before_payment   boolean not null default false,
    require_print_proof        boolean not null default true,
    allow_guest_checkout       boolean not null default true,
    updated_at                 timestamptz not null default now(),
    updated_by                 uuid
);

insert into public.order_policy (id) values (1)
on conflict (id) do nothing;

comment on table public.order_policy is
  'Cờ nghiệp vụ cho cổng trạng thái đơn. Một dòng duy nhất. Mặc định fail-closed; PO bật sau khi chốt.';

alter table public.order_policy enable row level security;

do $do$ begin
  if not exists (select 1 from pg_policies
                  where schemaname='public' and tablename='order_policy'
                    and policyname='vcube_order_policy_read') then
    create policy vcube_order_policy_read on public.order_policy
      for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies
                  where schemaname='public' and tablename='order_policy'
                    and policyname='vcube_order_policy_admin_write') then
    create policy vcube_order_policy_admin_write on public.order_policy
      for all to authenticated
      using (public.is_admin()) with check (public.is_admin());
  end if;
end $do$;

revoke all on public.order_policy from anon, authenticated;
grant select on public.order_policy to authenticated;

-- -----------------------------------------------------------------------------
-- 1.3 BẰNG CHỨNG TỆP IN — dùng CHUNG bảng `public.order_print_files`
-- -----------------------------------------------------------------------------
-- Nguồn DUY NHẤT là `public.order_print_files` do draft file-policy tạo
-- (`docs/security/print-files-storage-policy.draft.sql` §2). Bảng do SERVER ghi
-- (service_role/Edge Function/RPC), scope: order_id + item_id + storage_path +
-- product_id (catalog) + object_version/checksum + verified_at.
--
-- THỨ TỰ ÁP: chạy §2 của file-policy draft TRƯỚC khi gọi `order_print_gate_open`
-- (tối thiểu trước khi start printing). KHÔNG tạo bảng proof song song — review J2-01
-- đã chốt một nguồn duy nhất để gate và policy Storage không lệch nhau.
--
-- Không có policy INSERT/UPDATE/DELETE cho anon/authenticated trong draft này;
-- quyền bảng thuộc file-policy draft (chỉ service_role ghi, authenticated select).

-- -----------------------------------------------------------------------------
-- 1.4 `order_stage_events` — nhật ký chuyển nấc (idempotent key)
-- -----------------------------------------------------------------------------
create table if not exists public.order_stage_events (
    id                 bigserial primary key,
    order_id           text not null references public.orders(id) on delete cascade,
    from_stage         int  not null,
    to_stage           int  not null,
    from_status        text not null,
    to_status          text not null,
    actor_id           uuid,
    actor_role         text not null,
    actor_workshop_id  text,
    idempotency_key    text not null,
    note               text,
    proof_snapshot     jsonb not null default '{}'::jsonb,
    created_at         timestamptz not null default now(),
    constraint order_stage_events_unique_key unique (order_id, idempotency_key)
);

create index if not exists idx_order_stage_events_order
  on public.order_stage_events(order_id, created_at desc);

comment on table public.order_stage_events is
  'Một dòng = một lần chuyển nấc/terminal đã áp. UNIQUE (order_id, idempotency_key) chống double-click.';

alter table public.order_stage_events enable row level security;

do $do$ begin
  if not exists (select 1 from pg_policies
                  where schemaname='public' and tablename='order_stage_events'
                    and policyname='vcube_order_stage_events_admin_read') then
    create policy vcube_order_stage_events_admin_read on public.order_stage_events
      for select to authenticated using (public.is_admin());
  end if;
  if not exists (select 1 from pg_policies
                  where schemaname='public' and tablename='order_stage_events'
                    and policyname='vcube_order_stage_events_lab_read') then
    create policy vcube_order_stage_events_lab_read on public.order_stage_events
      for select to authenticated
      using (exists (
        select 1 from public.orders o
         where o.id = order_stage_events.order_id
           and o.assigned_workshop_id is not null
           and o.assigned_workshop_id = public.current_workshop_partner_id()
      ));
  end if;
end $do$;

revoke all on public.order_stage_events from anon, authenticated;
grant select on public.order_stage_events to authenticated;
grant select, insert on public.order_stage_events to service_role;

-- -----------------------------------------------------------------------------
-- 1.5 `order_inventory_ledger` — chống trừ kho 2 lần
-- -----------------------------------------------------------------------------
create table if not exists public.order_inventory_ledger (
    order_id    text primary key references public.orders(id) on delete cascade,
    status      text not null default 'claimed'
                check (status in ('claimed','posted','failed')),
    source      text,
    payload     jsonb not null default '{}'::jsonb,
    claimed_by  uuid,
    claimed_at  timestamptz not null default now(),
    posted_at   timestamptz
);

comment on table public.order_inventory_ledger is
  'Ledger 1-dòng/đơn cho việc trừ kho khi đơn completed. PK order_id ⇒ retry không trừ 2 lần.';

alter table public.order_inventory_ledger enable row level security;

do $do$ begin
  if not exists (select 1 from pg_policies
                  where schemaname='public' and tablename='order_inventory_ledger'
                    and policyname='vcube_order_inventory_ledger_admin_read') then
    create policy vcube_order_inventory_ledger_admin_read on public.order_inventory_ledger
      for select to authenticated using (public.is_admin());
  end if;
end $do$;

revoke all on public.order_inventory_ledger from anon, authenticated;
grant select on public.order_inventory_ledger to authenticated;
grant select, insert, update on public.order_inventory_ledger to service_role;

-- -----------------------------------------------------------------------------
-- 1.6 Helper: stage → status (nguồn: src/backend/services/workshop/constants.ts
--     MY_ORDER_STATUS_BY_STAGE + src/lib/printFileReadiness.ts PRINTING_STAGE_INDEX)
-- -----------------------------------------------------------------------------
-- 0 pending_payment · 1 processing · 2 processing · 3 printing · 4 printing
-- 5 post_processing · 6 post_processing · 7 shipping
-- 'completed' / 'cancelled' KHÔNG suy từ stage (terminal, xử lý riêng).
create or replace function public.order_stage_to_status(p_stage int)
returns text
language sql immutable
as $fn$
  select case p_stage
           when 0 then 'pending_payment'
           when 1 then 'processing'
           when 2 then 'processing'
           when 3 then 'printing'
           when 4 then 'printing'
           when 5 then 'post_processing'
           when 6 then 'post_processing'
           when 7 then 'shipping'
         end
$fn$;

comment on function public.order_stage_to_status(int) is
  'VCUBE: map nấc 0..7 → orders.status. Terminal completed/cancelled KHÔNG map ở đây.';
revoke all on function public.order_stage_to_status(int) from public;
revoke all on function public.order_stage_to_status(int) from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1.7 Helper: cổng thanh toán
-- -----------------------------------------------------------------------------
create or replace function public.order_payment_gate_open(p_order_id text)
returns boolean
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_order public.orders%rowtype;
  v_cod   boolean;
begin
  select * into v_order from public.orders o where o.id = p_order_id;
  if not found then
    return false;
  end if;

  if v_order.payment_status = 'paid' then
    return true;
  end if;

  select cod_start_before_payment into v_cod
    from public.order_policy where id = 1;

  -- COD chỉ được bắt đầu khi PO bật cờ (mặc định TẮT — fail-closed).
  return coalesce(v_cod, false) and v_order.payment_status = 'cod';
end
$fn$;

comment on function public.order_payment_gate_open(text) is
  'VCUBE: đơn đã paid, hoặc COD khi order_policy.cod_start_before_payment=true. Mặc định fail-closed.';
revoke all on function public.order_payment_gate_open(text) from public;
revoke all on function public.order_payment_gate_open(text) from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1.8 Helper: cổng tệp in (đọc PROOF trong DB, KHÔNG nhận tham số từ client)
-- -----------------------------------------------------------------------------
-- Mỗi dòng CẦN IN (type/fulfillment khác 'digital') phải có proof còn hiệu lực
-- khớp: item_key + file_version + (path | product_id).
-- Không có printFile trong items ⇒ item_key vẫn tính được nhưng không khớp proof
-- ⇒ cổng ĐÓNG (đúng luật V1: productId/path client khai không phải bằng chứng).
create or replace function public.order_print_gate_open(p_order_id text)
returns boolean
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_require boolean;
  v_total   int;
  v_missing int;
begin
  select require_print_proof into v_require
    from public.order_policy where id = 1;
  v_require := coalesce(v_require, true);

  -- Dữ liệu items hỏng (không phải array) ⇒ fail-closed, không nổ 22023.
  perform 1
     from public.orders o
    where o.id = p_order_id
      and jsonb_typeof(coalesce(o.items, '[]'::jsonb)) <> 'array';
  if found then
    return false;
  end if;

  select count(*)
    into v_total
    from public.orders o
    cross join lateral jsonb_array_elements(coalesce(o.items, '[]'::jsonb))
                       with ordinality as t(item, ord)
   where o.id = p_order_id
     and coalesce(t.item->>'type', '')        is distinct from 'digital'
     and coalesce(t.item->>'fulfillment', '') is distinct from 'digital';

  if v_total = 0 then
    return true;              -- đơn chỉ có file số ⇒ không áp cổng in
  end if;
  if not v_require then
    return true;
  end if;

  -- J3-01: đếm theo ITEM còn thiếu proof, không đếm số dòng proof. Một item có
  -- nhiều file (schema cho phép) không được "bù" cho item khác chưa có proof.
  select count(*)
    into v_missing
    from public.orders o
    cross join lateral jsonb_array_elements(coalesce(o.items, '[]'::jsonb))
                       with ordinality as t(item, ord)
   where o.id = p_order_id
     and coalesce(t.item->>'type', '')        is distinct from 'digital'
     and coalesce(t.item->>'fulfillment', '') is distinct from 'digital'
     and not exists (
       select 1
         from public.order_print_files p
        where p.order_id = o.id
          and p.item_id = coalesce(
                nullif(btrim(t.item->>'id'), ''),
                'idx:' || (t.ord - 1)::text
              )
          and p.verified_at is not null
          and (
                (p.source = 'custom_upload'
                  and p.storage_path = nullif(btrim(t.item #>> '{printFile,path}'), ''))
                or
                (p.source = 'catalog_product'
                  and p.product_id is not null
                  and p.product_id = nullif(btrim(
                        coalesce(t.item #>> '{printFile,productId}', t.item->>'productId')
                      ), ''))
              )
     );

  return v_missing = 0;
end
$fn$;

comment on function public.order_print_gate_open(text) is
  'VCUBE: true khi MỌI dòng cần in có dòng order_print_files verified (server) khớp item_id + (storage_path | product_id).';
revoke all on function public.order_print_gate_open(text) from public;
revoke all on function public.order_print_gate_open(text) from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1.9 Chuẩn hoá payload client (chặn field lạ, bỏ verifiedAt/verifiedBy,
--     bỏ cờ thanh toán client tự khai)
-- -----------------------------------------------------------------------------
create or replace function public.order_sanitize_item(p_item jsonb)
returns jsonb
language plpgsql immutable
as $fn$
declare
  v_allowed text[] := array[
    'id','productId','product_id','name','price','unitPrice','quantity',
    'type','fulfillment','material','color','dimensions','infill',
    'layerHeight','weightGrams','customText','imageUrl','notes'
  ];
  v_pf_allowed text[] := array[
    'source','path','productId','assetId','fileVersion','checksum',
    'name','sizeBytes','contentType'
  ];
  v_out jsonb;
  v_pf  jsonb;
begin
  if p_item is null or jsonb_typeof(p_item) <> 'object' then
    raise exception 'VCUBE: dòng đơn phải là JSON object.' using errcode = '22023';
  end if;

  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
    into v_out
    from jsonb_each(p_item) e
   where e.key = any (v_allowed);

  if p_item ? 'printFile' then
    if jsonb_typeof(p_item->'printFile') <> 'object' then
      raise exception 'VCUBE: printFile phải là JSON object.' using errcode = '22023';
    end if;
    select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
      into v_pf
      from jsonb_each(p_item->'printFile') e
     where e.key = any (v_pf_allowed);
    v_out := jsonb_set(v_out, '{printFile}', v_pf, true);
  end if;

  return v_out;
end
$fn$;

comment on function public.order_sanitize_item(jsonb) is
  'VCUBE: whitelist field dòng đơn; bỏ verifiedAt/verifiedBy/field lạ. Không phải bằng chứng tệp in.';
revoke all on function public.order_sanitize_item(jsonb) from public;
revoke all on function public.order_sanitize_item(jsonb) from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1.10 `create_order_atomic` — bản SIẾT (P0-2), tương thích hợp đồng cũ
-- -----------------------------------------------------------------------------
-- Khác bản `scripts/sql/2026-11-09-order-atomic.sql`:
--   * LUÔN server sinh id/order_number/secure_access_token (bỏ qua input).
--   * Ép status='pending_payment', stage=0, layer=0, assigned=null (trừ admin).
--   * payment_status chỉ nhận 'awaiting_payment' | 'cod'; KHÔNG BAO GIỜ 'paid'.
--   * `payment` jsonb: giữ transferInstructions… nhưng bỏ isPaid/status/paidDate.
--   * items: whitelist field, bỏ verifiedAt/verifiedBy; tối đa 200 dòng.
--   * guest bị chặn nếu `order_policy.allow_guest_checkout = false`.
create or replace function public.create_order_atomic(
  p_order            jsonb,
  p_items            jsonb,
  p_idempotency_key  text
)
returns table (
  order_id             text,
  order_number         text,
  secure_access_token  text,
  created              boolean
)
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid             uuid := (select auth.uid());
  v_key             text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_existing        public.orders%rowtype;
  v_id              text;
  v_order_number    text;
  v_token           text;
  v_payment_status  text;
  v_payment_method  text;
  v_customer_email  text;
  v_assigned        text;
  v_items           jsonb := '[]'::jsonb;
  v_payment         jsonb := '{}'::jsonb;
  v_attempt         int := 0;
  v_item            jsonb;
  v_item_id         uuid;
  v_allow_guest     boolean;
begin
  if p_order is null or jsonb_typeof(p_order) <> 'object' then
    raise exception 'VCUBE: dữ liệu đơn hàng không hợp lệ.' using errcode = '22023';
  end if;

  if v_key is null or length(v_key) < 16 then
    raise exception 'VCUBE: thiếu/sai khoá idempotency (cần >= 16 ký tự).' using errcode = '22023';
  end if;

  if p_items is not null and jsonb_typeof(p_items) <> 'array' then
    raise exception 'VCUBE: p_items phải là JSON array.' using errcode = '22023';
  end if;

  -- (1) Replay: cùng khoá + cùng người gọi ⇒ trả đơn cũ.
  select * into v_existing from public.orders o where o.idempotency_key = v_key;
  if found then
    if v_existing.user_id is not distinct from v_uid then
      return query select v_existing.id, v_existing.order_number,
                          v_existing.secure_access_token, false;
      return;
    end if;
    raise exception 'VCUBE: khoá idempotency đã dùng cho đơn khác.' using errcode = '23505';
  end if;

  -- (2) Guest policy + dữ liệu tối thiểu.
  select allow_guest_checkout into v_allow_guest
    from public.order_policy where id = 1;
  if v_uid is null and not coalesce(v_allow_guest, true) then
    raise exception 'VCUBE: hiện không nhận đơn không đăng nhập.' using errcode = '42501';
  end if;

  v_customer_email := nullif(btrim(coalesce(p_order->>'customer_email', '')), '');
  if v_customer_email is null then
    raise exception 'VCUBE: đơn hàng thiếu email liên hệ.' using errcode = '22023';
  end if;

  if p_order->'items' is null or jsonb_typeof(p_order->'items') <> 'array' then
    raise exception 'VCUBE: đơn hàng thiếu snapshot items (JSON array).' using errcode = '22023';
  end if;
  if jsonb_array_length(p_order->'items') > 200 then
    raise exception 'VCUBE: đơn hàng có quá nhiều dòng (tối đa 200).' using errcode = '22023';
  end if;

  -- (3) Server quyết định trạng thái khởi tạo + thanh toán.
  v_payment_status := nullif(btrim(coalesce(p_order->>'payment_status', '')), '');
  if v_payment_status is null or v_payment_status not in ('awaiting_payment', 'cod') then
    v_payment_status := 'awaiting_payment';
  end if;

  v_payment_method := nullif(btrim(coalesce(p_order->>'payment_method', '')), '');
  if v_payment_method is null then
    v_payment_method := nullif(btrim(coalesce(p_order#>>'{payment,method}', '')), '');
  end if;
  if v_payment_method is null then
    v_payment_method := 'bank_transfer';
  end if;

  -- Chỉ admin gán xưởng khi tạo; khách không tự định tuyến.
  v_assigned := null;
  if public.is_admin() then
    v_assigned := nullif(btrim(coalesce(p_order->>'assigned_workshop_id', '')), '');
  end if;

  v_id           := 'ord-' || replace(gen_random_uuid()::text, '-', '');
  v_order_number := 'VCUBE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_token        := 'sec_' || replace(gen_random_uuid()::text, '-', '');

  -- (4) Làm sạch items + payment.
  select coalesce(jsonb_agg(public.order_sanitize_item(e.value) order by e.ord), '[]'::jsonb)
    into v_items
    from jsonb_array_elements(p_order->'items') with ordinality as e(value, ord);

  v_payment := coalesce(p_order->'payment', '{}'::jsonb);
  if jsonb_typeof(v_payment) <> 'object' then
    v_payment := '{}'::jsonb;
  end if;
  v_payment := v_payment - 'isPaid' - 'status' - 'paidDate' - 'amountPaid' - 'transactionId';
  v_payment := v_payment || jsonb_build_object(
    'method', v_payment_method,
    'status', v_payment_status,
    'isPaid', false
  );

  -- (5) Insert orders + order_items trong MỘT transaction.
  loop
    v_attempt := v_attempt + 1;
    begin
      insert into public.orders (
        id, order_number, user_id, date, estimated_delivery,
        status, status_stage_index, layer_progress,
        customer_email, customer_name, customer_phone, customer_type,
        total_amount, shipping_fee, payment_method, payment_status,
        secure_access_token, items, shipping_address, carrier, payment,
        assigned_workshop_id, notes, idempotency_key,
        stage_policy_version, pricing_source, created_at, updated_at
      ) values (
        v_id,
        v_order_number,
        v_uid,
        now(),
        left(coalesce(p_order->>'estimated_delivery', ''), 64),
        'pending_payment',
        0,
        0,
        v_customer_email,
        left(coalesce(p_order->>'customer_name', ''), 120),
        left(coalesce(p_order->>'customer_phone', ''), 40),
        case when v_uid is null then 'guest' else 'registered' end,
        least(greatest(coalesce(nullif(p_order->>'total_amount', '')::numeric, 0), 0), 1e12::numeric),
        least(greatest(coalesce(nullif(p_order->>'shipping_fee', '')::numeric, 0), 0), 1e12::numeric),
        v_payment_method,
        v_payment_status,
        v_token,
        v_items,
        case when jsonb_typeof(coalesce(p_order->'shipping_address','{}'::jsonb)) = 'object'
             then coalesce(p_order->'shipping_address','{}'::jsonb) else '{}'::jsonb end,
        case when jsonb_typeof(coalesce(p_order->'carrier','{}'::jsonb)) = 'object'
             then coalesce(p_order->'carrier','{}'::jsonb) else '{}'::jsonb end,
        v_payment,
        v_assigned,
        left(coalesce(p_order->>'notes', ''), 2000),
        v_key,
        2,
        'client_declared',
        now(),
        now()
      );

      if p_items is not null and jsonb_array_length(p_items) > 0 then
        if jsonb_array_length(p_items) > 200 then
          raise exception 'VCUBE: quá nhiều dòng order_items (tối đa 200).' using errcode = '22023';
        end if;

        for v_item in select * from jsonb_array_elements(p_items)
        loop
          if jsonb_typeof(v_item) <> 'object' then
            raise exception 'VCUBE: dòng order_items không hợp lệ.' using errcode = '22023';
          end if;
          if nullif(btrim(coalesce(v_item->>'product_id', '')), '') is null then
            raise exception 'VCUBE: dòng order_items thiếu product_id.' using errcode = '22023';
          end if;
          if coalesce(v_item->>'seller_type', '') not in ('platform', 'designer') then
            raise exception 'VCUBE: seller_type phải là platform|designer.' using errcode = '22023';
          end if;
          if coalesce(v_item->>'fulfillment', '') not in ('print', 'digital') then
            raise exception 'VCUBE: fulfillment phải là print|digital.' using errcode = '22023';
          end if;

          v_item_id := coalesce(
            nullif(btrim(coalesce(v_item->>'id', '')), '')::uuid,
            gen_random_uuid()
          );

          insert into public.order_items (
            id, order_id, product_id, seller_type, fulfillment, quantity,
            unit_price, line_total, workshop_id, designer_id,
            workshop_commission_percent_snapshot, royalty_percent_snapshot,
            workshop_payout_amount, designer_payout_amount, platform_fee_amount
          ) values (
            v_item_id,
            v_id,
            v_item->>'product_id',
            v_item->>'seller_type',
            v_item->>'fulfillment',
            least(greatest(coalesce(nullif(v_item->>'quantity', '')::int, 1), 1), 1000),
            least(greatest(coalesce(nullif(v_item->>'unit_price', '')::numeric, 0), 0), 1e12::numeric),
            least(greatest(coalesce(nullif(v_item->>'line_total', '')::numeric, 0), 0), 1e12::numeric),
            nullif(btrim(coalesce(v_item->>'workshop_id', '')), ''),
            (nullif(btrim(coalesce(v_item->>'designer_id', '')), ''))::uuid,
            (nullif(v_item->>'workshop_commission_percent_snapshot', ''))::numeric,
            (nullif(v_item->>'royalty_percent_snapshot', ''))::numeric,
            (nullif(v_item->>'workshop_payout_amount', ''))::numeric,
            (nullif(v_item->>'designer_payout_amount', ''))::numeric,
            (nullif(v_item->>'platform_fee_amount', ''))::numeric
          );
        end loop;
      end if;

      exit;
    exception when unique_violation then
      if v_attempt >= 3 then
        raise;
      end if;

      select * into v_existing from public.orders o where o.idempotency_key = v_key;
      if found and v_existing.user_id is not distinct from v_uid then
        return query select v_existing.id, v_existing.order_number,
                            v_existing.secure_access_token, false;
        return;
      end if;

      v_id := 'ord-' || replace(gen_random_uuid()::text, '-', '');
      v_order_number := 'VCUBE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    end;
  end loop;

  return query select v_id, v_order_number, v_token, true;
end;
$fn$;

revoke all on function public.create_order_atomic(jsonb, jsonb, text) from public;
grant execute on function public.create_order_atomic(jsonb, jsonb, text)
  to anon, authenticated, service_role;

comment on function public.create_order_atomic(jsonb, jsonb, text) is
  'VCUBE: tạo orders+order_items atomic, idempotent theo orders.idempotency_key. Server ép status/stage/assignment/payment; guest được gọi khi order_policy.allow_guest_checkout=true.';

-- -----------------------------------------------------------------------------
-- 1.10b PHỤ THUỘC P0-6 — tiền/giá vẫn do CLIENT khai (CHƯA sửa ở file này)
-- -----------------------------------------------------------------------------
-- Hàm trên vẫn nhận từ client: `p_order.total_amount`, `p_order.shipping_fee`,
-- và `p_items[].unit_price|line_total|designer_id|seller_type|fulfillment`.
-- Nó chỉ CHẶN status/stage/assignment/payment_status — KHÔNG xác thực giá.
--
-- Hệ quả (đã ghi trong `docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md` §3b):
--   * đơn digital có thể được tạo với `unit_price` tuỳ ý (kể cả 0);
--   * nếu admin xác nhận `paid` theo số tiền client khai ⇒ **underpayment** rồi
--     `finalize_digital_delivery` cấp tệp đúng giá trị catalog.
--   * Vì vậy P0-6 phải áp cùng đợt (chặn tự khai paid) NHƯNG vẫn cần quyết định D-9:
--     server-priced (đọc `products`/`pricing_configs` + snapshots) hoặc bắt admin
--     đối chiếu giá catalog trước khi `confirm_payment_atomic`.
--
-- KHÔNG tự thêm bảng/giá ở đây: pricing thuộc `orderMoney`/pricing engine (ngoài
-- phạm vi W1-SEC; xem W1-SECURITY-REVIEW §7 Q3). Nếu chọn server-priced, đây là
-- thay đổi hợp đồng RPC (đọc giá trong hàm, bỏ 5 field tiền khỏi p_items) ⇒
-- cần migration riêng + version bump `pricing_source`.
--
-- Ghi chú thêm: `fulfillment='digital'` hiện được client khai cho product bất kỳ.
-- Khi làm D-9, phải kiểm `products` có `digital_assets`/`price_digital > 0` trước khi
-- nhận dòng digital ⇒ nếu không, đơn "digital" cho sản phẩm chỉ bán bản in vẫn tạo
-- được `order_items` digital (dù không cấp được tệp vì thiếu asset).

-- -----------------------------------------------------------------------------
-- 1.11 `advance_order_stage` — đường DUY NHẤT để đổi nấc (P0-1)
-- -----------------------------------------------------------------------------
-- Hợp đồng:
--   p_order_id         : orders.id
--   p_target_stage     : 0..7
--   p_expected_stage   : nấc client ĐANG THẤY (optimistic lock; bắt buộc)
--   p_idempotency_key  : >= 16 ký tự (double-click dùng lại cùng key)
--   p_note             : lý do (bắt buộc khi lùi qua biên in)
-- KHÔNG có tham số `verified`/`proofs` — proof đọc từ DB.
-- KHÔNG có cờ "admin bỏ qua proof": muốn bỏ qua phải là RPC riêng ghi proof
-- nguồn `admin_override` + audit (chưa làm — xem tài liệu PO §10 D-4).
create or replace function public.advance_order_stage(
  p_order_id              text,
  p_target_stage          int,
  p_expected_stage        int,
  p_idempotency_key       text,
  p_note                  text    default null
)
returns table (
  o_order_id    text,
  o_from_stage  int,
  o_to_stage    int,
  o_status      text,
  o_applied     boolean,
  o_idempotent  boolean,
  o_proof_ok    boolean,
  o_payment_ok  boolean
)
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid        uuid := (select auth.uid());
  v_role       text := public.current_app_role();
  v_jwt_role   text := coalesce((select auth.jwt() ->> 'role'), '');
  v_is_service boolean := v_jwt_role = 'service_role';
  v_is_admin   boolean := v_is_service or public.is_admin();
  v_partner    text := public.current_workshop_partner_id();
  v_key        text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_note       text := nullif(btrim(coalesce(p_note, '')), '');
  v_order      public.orders%rowtype;
  v_event      public.order_stage_events%rowtype;
  v_cur        int;
  v_new_status text;
  v_proof_ok   boolean;
  v_pay_ok     boolean;
  v_require    boolean;
  v_rows       int;
  v_actor_role text;
begin
  -- (0) Tham số.
  if p_order_id is null or btrim(p_order_id) = '' then
    raise exception 'VCUBE: thiếu mã đơn.' using errcode = '22023';
  end if;
  if p_target_stage is null or p_target_stage < 0 or p_target_stage > 7 then
    raise exception 'VCUBE: nấc đích không hợp lệ (0..7).' using errcode = '22023';
  end if;
  if p_expected_stage is null or p_expected_stage < 0 or p_expected_stage > 7 then
    raise exception 'VCUBE: thiếu nấc kỳ vọng (optimistic lock).' using errcode = '22023';
  end if;
  if v_key is null or length(v_key) < 16 then
    raise exception 'VCUBE: thiếu/sai khoá idempotency (cần >= 16 ký tự).' using errcode = '22023';
  end if;

  -- (1) Khoá hàng.
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'VCUBE: không tìm thấy đơn.' using errcode = '22023';
  end if;

  -- (2) Replay idempotent (double-click / retry mạng).
  select * into v_event
    from public.order_stage_events e
   where e.order_id = p_order_id and e.idempotency_key = v_key;
  if found then
    return query select v_order.id, v_event.from_stage, v_event.to_stage,
                        v_order.status, false, true,
                        null::boolean, null::boolean;
    return;
  end if;

  -- (3) Quyền sở hữu theo assigned_workshop_id.
  if not v_is_admin then
    if v_role not in ('lab', 'workshop') then
      raise exception 'VCUBE: chỉ xưởng in hoặc admin được đổi nấc đơn.' using errcode = '42501';
    end if;
    if v_partner is null or v_order.assigned_workshop_id is null
       or v_order.assigned_workshop_id <> v_partner then
      raise exception 'VCUBE: đơn không được giao cho xưởng này.' using errcode = '42501';
    end if;
  end if;

  v_cur := coalesce(v_order.status_stage_index, 0);

  -- (4) Terminal: retry cùng nấc = idempotent; mọi thay đổi khác = từ chối.
  if v_order.status in ('completed', 'cancelled') then
    if p_target_stage = v_cur then
      return query select v_order.id, v_cur, v_cur, v_order.status,
                          false, true, null::boolean, null::boolean;
      return;
    end if;
    raise exception 'VCUBE: đơn đã ở trạng thái cuối (%) — không đổi nấc.', v_order.status
      using errcode = '23514';
  end if;

  -- (5) Optimistic lock.
  if v_cur <> p_expected_stage then
    raise exception 'VCUBE: đơn đã đổi nấc (hiện % / bạn thấy %) — tải lại rồi thử.',
      v_cur, p_expected_stage using errcode = '40001';
  end if;

  -- (6) Không nhảy, không lùi quá 1 nấc.
  if p_target_stage = v_cur then
    raise exception 'VCUBE: đơn đang ở nấc này.' using errcode = '23514';
  end if;
  if p_target_stage > v_cur and p_target_stage <> v_cur + 1 then
    raise exception 'VCUBE: chỉ được tiến MỘT nấc mỗi lần (% → %).', v_cur, p_target_stage
      using errcode = '23514';
  end if;
  if p_target_stage < v_cur and p_target_stage <> v_cur - 1 then
    raise exception 'VCUBE: chỉ được lùi MỘT nấc mỗi lần (% → %).', v_cur, p_target_stage
      using errcode = '23514';
  end if;
  if v_cur = 7 and v_order.status = 'shipping' and p_target_stage < v_cur and not v_is_admin then
    raise exception 'VCUBE: đơn đang giao — xưởng không được lùi nấc.' using errcode = '42501';
  end if;
  if v_cur = 1 and p_target_stage = 0 and not v_is_admin then
    raise exception 'VCUBE: bỏ nhận việc (1 → 0) chỉ admin được làm.' using errcode = '42501';
  end if;

  -- (7) Biên in khi LÙI (3 → 2): chỉ khi cổng đóng, và phải ghi lý do.
  if v_cur >= 3 and p_target_stage < 3 then
    if v_order.stage_policy_version >= 2 then
      if public.order_print_gate_open(p_order_id) and not v_is_admin then
        raise exception 'VCUBE: tệp in vẫn hợp lệ — xưởng không được lùi qua biên in; admin xử lý.'
          using errcode = '42501';
      end if;
      if v_note is null then
        raise exception 'VCUBE: lùi qua biên in cần ghi lý do.' using errcode = '22023';
      end if;
    end if;
  end if;

  -- (8) Vào vùng sản xuất (cur < 3 → target >= 3): thanh toán + proof.
  --     Đơn legacy (stage_policy_version = 1) đang ở >= 3 KHÔNG bị chặn tiến/lùi
  --     trong vùng sản xuất vì không thể có proof hồi tố; mọi đơn mới (v2) thì
  --     cổng áp đầy đủ.
  if v_order.stage_policy_version >= 2 and v_cur < 3 and p_target_stage >= 3 then
    -- J3-04: chỉ gọi gate khi THỰC SỰ vào sản xuất; tránh lỗi 42P01 nếu bảng
    -- order_print_files chưa được áp (file-policy §2) cho các bước 0→1/digital.
    v_pay_ok   := public.order_payment_gate_open(p_order_id);
    v_proof_ok := public.order_print_gate_open(p_order_id);
    if not v_pay_ok then
      raise exception 'VCUBE: chưa đủ điều kiện thanh toán để bắt đầu in (payment_status=%).',
        v_order.payment_status using errcode = '42501';
    end if;

    select require_print_proof into v_require from public.order_policy where id = 1;
    if coalesce(v_require, true) and not v_proof_ok then
      raise exception 'VCUBE: cổng tệp in ĐÓNG — chưa có bằng chứng máy chủ cho mọi dòng cần in.'
        using errcode = '42501';
    end if;
  end if;

  -- (9) Cập nhật CAS (kép khoá: nấc + không terminal).
  v_new_status := public.order_stage_to_status(p_target_stage);
  if v_new_status is null then
    raise exception 'VCUBE: không map được nấc % sang status.', p_target_stage
      using errcode = '22023';
  end if;

  update public.orders o
     set status_stage_index = p_target_stage,
         status              = v_new_status,
         layer_progress      = case when p_target_stage >= 6 then 100 else o.layer_progress end,
         updated_at          = now()
   where o.id = p_order_id
     and o.status_stage_index = p_expected_stage
     and o.status not in ('completed', 'cancelled');

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'VCUBE: đơn vừa bị thay đổi bởi phiên khác — tải lại rồi thử.'
      using errcode = '40001';
  end if;

  -- (10) Nhật ký (UNIQUE order_id+key ⇒ chống ghi trùng khi đua).
  v_actor_role := case when v_is_service then 'service_role' else v_role end;
  insert into public.order_stage_events (
    order_id, from_stage, to_stage, from_status, to_status,
    actor_id, actor_role, actor_workshop_id,
    idempotency_key, note, proof_snapshot
  ) values (
    p_order_id, v_cur, p_target_stage, v_order.status, v_new_status,
    v_uid, v_actor_role, v_partner,
    v_key, v_note,
    jsonb_build_object(
      'proof_ok', v_proof_ok,
      'payment_ok', v_pay_ok,
      'stage_policy_version', v_order.stage_policy_version
    )
  )
  on conflict (order_id, idempotency_key) do nothing;

  return query select p_order_id, v_cur, p_target_stage, v_new_status,
                      true, false, v_proof_ok, v_pay_ok;
end;
$fn$;

revoke all on function public.advance_order_stage(text, int, int, text, text) from public;
revoke all on function public.advance_order_stage(text, int, int, text, text) from anon;
grant execute on function public.advance_order_stage(text, int, int, text, text)
  to authenticated, service_role;

comment on function public.advance_order_stage(text, int, int, text, text) is
  'VCUBE: đường duy nhất đổi nấc. CAS theo p_expected_stage, idempotent theo key, proof/payment do server kiểm.';

-- -----------------------------------------------------------------------------
-- 1.12 `set_order_layer_progress` — % lớp, không đổi nấc
-- -----------------------------------------------------------------------------
create or replace function public.set_order_layer_progress(
  p_order_id       text,
  p_expected_stage int,
  p_layer_progress int
)
returns table (o_order_id text, o_layer_progress int, o_applied boolean)
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_is_admin boolean := (coalesce((select auth.jwt() ->> 'role'), '') = 'service_role')
                        or public.is_admin();
  v_partner  text := public.current_workshop_partner_id();
  v_order    public.orders%rowtype;
  v_rows     int;
begin
  if p_layer_progress is null or p_layer_progress < 0 or p_layer_progress > 100 then
    raise exception 'VCUBE: phần trăm lớp không hợp lệ (0..100).' using errcode = '22023';
  end if;
  if p_expected_stage is null or p_expected_stage < 0 or p_expected_stage > 7 then
    raise exception 'VCUBE: thiếu nấc kỳ vọng (optimistic lock).' using errcode = '22023';
  end if;

  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'VCUBE: không tìm thấy đơn.' using errcode = '22023';
  end if;

  if not v_is_admin then
    if v_partner is null or v_order.assigned_workshop_id is distinct from v_partner then
      raise exception 'VCUBE: đơn không được giao cho xưởng này.' using errcode = '42501';
    end if;
  end if;

  if v_order.status in ('completed', 'cancelled') then
    raise exception 'VCUBE: đơn đã ở trạng thái cuối.' using errcode = '23514';
  end if;
  if coalesce(v_order.status_stage_index, 0) <> p_expected_stage then
    raise exception 'VCUBE: đơn đã đổi nấc — tải lại.' using errcode = '40001';
  end if;

  update public.orders o
     set layer_progress = p_layer_progress,
         updated_at     = now()
   where o.id = p_order_id
     and o.status_stage_index = p_expected_stage
     and o.status not in ('completed', 'cancelled');
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'VCUBE: đơn vừa bị thay đổi — tải lại.' using errcode = '40001';
  end if;

  return query select p_order_id, p_layer_progress, true;
end;
$fn$;

revoke all on function public.set_order_layer_progress(text, int, int) from public;
revoke all on function public.set_order_layer_progress(text, int, int) from anon;
grant execute on function public.set_order_layer_progress(text, int, int)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 1.13 `complete_order` — terminal 'completed' (idempotent, claim kho 1 lần)
-- -----------------------------------------------------------------------------
create or replace function public.complete_order(
  p_order_id         text,
  p_expected_stage   int,
  p_idempotency_key  text,
  p_note             text default null
)
returns table (
  o_order_id        text,
  o_status          text,
  o_applied         boolean,
  o_idempotent      boolean,
  o_inventory_claim boolean
)
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_is_admin boolean := (coalesce((select auth.jwt() ->> 'role'), '') = 'service_role')
                        or public.is_admin();
  v_partner  text := public.current_workshop_partner_id();
  v_key      text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_order    public.orders%rowtype;
  v_event    public.order_stage_events%rowtype;
  v_rows     int;
  v_claim    boolean := false;
begin
  if v_key is null or length(v_key) < 16 then
    raise exception 'VCUBE: thiếu/sai khoá idempotency.' using errcode = '22023';
  end if;

  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'VCUBE: không tìm thấy đơn.' using errcode = '22023';
  end if;

  select * into v_event
    from public.order_stage_events e
   where e.order_id = p_order_id and e.idempotency_key = v_key;
  if found then
    return query select p_order_id, v_order.status, false, true, false;
    return;
  end if;

  if not v_is_admin then
    if public.current_app_role() not in ('lab', 'workshop')
       or v_partner is null
       or v_order.assigned_workshop_id is distinct from v_partner then
      raise exception 'VCUBE: đơn không được giao cho xưởng này.' using errcode = '42501';
    end if;
  end if;

  if v_order.status = 'completed' then
    return query select p_order_id, v_order.status, false, true, false;
    return;
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'VCUBE: đơn đã huỷ — không thể hoàn tất.' using errcode = '23514';
  end if;
  if coalesce(v_order.status_stage_index, 0) <> 7 then
    raise exception 'VCUBE: chỉ hoàn tất từ nấc 7 (hiện %).', v_order.status_stage_index
      using errcode = '23514';
  end if;
  if v_order.status <> 'shipping' then
    raise exception 'VCUBE: đơn phải ở trạng thái shipping trước khi hoàn tất (hiện %).',
      v_order.status using errcode = '23514';
  end if;
  if p_expected_stage is null or p_expected_stage <> 7 then
    raise exception 'VCUBE: hoàn tất cần p_expected_stage = 7.' using errcode = '22023';
  end if;

  update public.orders o
     set status        = 'completed',
         layer_progress = 100,
         completed_at  = now(),
         updated_at    = now()
   where o.id = p_order_id
     and o.status = 'shipping'
     and o.status_stage_index = 7;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'VCUBE: đơn vừa bị thay đổi — tải lại.' using errcode = '40001';
  end if;

  insert into public.order_stage_events (
    order_id, from_stage, to_stage, from_status, to_status,
    actor_id, actor_role, actor_workshop_id, idempotency_key, note, proof_snapshot
  ) values (
    p_order_id, 7, 7, 'shipping', 'completed',
    (select auth.uid()),
    case when coalesce((select auth.jwt() ->> 'role'), '') = 'service_role'
         then 'service_role' else public.current_app_role() end,
    v_partner, v_key, nullif(btrim(coalesce(p_note, '')), ''),
    jsonb_build_object('terminal', 'completed')
  )
  on conflict (order_id, idempotency_key) do nothing;

  v_claim := public.claim_order_inventory_deduction(p_order_id, 'complete_order');

  return query select p_order_id, 'completed', true, false, v_claim;
end;
$fn$;

revoke all on function public.complete_order(text, int, text, text) from public;
revoke all on function public.complete_order(text, int, text, text) from anon;
grant execute on function public.complete_order(text, int, text, text)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 1.14 `cancel_order` — terminal 'cancelled' (admin/service)
-- -----------------------------------------------------------------------------
create or replace function public.cancel_order(
  p_order_id         text,
  p_idempotency_key  text,
  p_reason           text
)
returns table (o_order_id text, o_status text, o_applied boolean, o_idempotent boolean)
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_is_service boolean := coalesce((select auth.jwt() ->> 'role'), '') = 'service_role';
  v_key        text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_reason     text := nullif(btrim(coalesce(p_reason, '')), '');
  v_order      public.orders%rowtype;
  v_event      public.order_stage_events%rowtype;
  v_rows       int;
begin
  if not (v_is_service or public.is_admin()) then
    raise exception 'VCUBE: chỉ admin được huỷ đơn.' using errcode = '42501';
  end if;
  if v_key is null or length(v_key) < 16 then
    raise exception 'VCUBE: thiếu/sai khoá idempotency.' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'VCUBE: huỷ đơn phải ghi lý do.' using errcode = '22023';
  end if;

  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'VCUBE: không tìm thấy đơn.' using errcode = '22023';
  end if;

  select * into v_event
    from public.order_stage_events e
   where e.order_id = p_order_id and e.idempotency_key = v_key;
  if found then
    return query select p_order_id, v_order.status, false, true;
    return;
  end if;

  if v_order.status = 'cancelled' then
    return query select p_order_id, v_order.status, false, true;
    return;
  end if;
  if v_order.status = 'completed' then
    raise exception 'VCUBE: đơn đã hoàn tất — cần luồng hoàn tiền/trả hàng riêng.' using errcode = '23514';
  end if;

  update public.orders o
     set status           = 'cancelled',
         cancelled_at     = now(),
         cancelled_reason = left(v_reason, 500),
         updated_at       = now()
   where o.id = p_order_id
     and o.status not in ('completed', 'cancelled');
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'VCUBE: đơn vừa bị thay đổi — tải lại.' using errcode = '40001';
  end if;

  insert into public.order_stage_events (
    order_id, from_stage, to_stage, from_status, to_status,
    actor_id, actor_role, actor_workshop_id, idempotency_key, note, proof_snapshot
  ) values (
    p_order_id,
    coalesce(v_order.status_stage_index, 0),
    coalesce(v_order.status_stage_index, 0),
    v_order.status, 'cancelled',
    (select auth.uid()),
    case when v_is_service then 'service_role' else 'admin' end,
    public.current_workshop_partner_id(), v_key, v_reason,
    jsonb_build_object('terminal', 'cancelled')
  )
  on conflict (order_id, idempotency_key) do nothing;

  return query select p_order_id, 'cancelled', true, false;
end;
$fn$;

revoke all on function public.cancel_order(text, text, text) from public;
revoke all on function public.cancel_order(text, text, text) from anon;
grant execute on function public.cancel_order(text, text, text)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 1.15 Ledger trừ kho — claim 1 lần, post 1 lần
-- -----------------------------------------------------------------------------
create or replace function public.claim_order_inventory_deduction(
  p_order_id text,
  p_source   text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_is_admin boolean := (coalesce((select auth.jwt() ->> 'role'), '') = 'service_role')
                        or public.is_admin();
  v_order    public.orders%rowtype;
  v_rows     int;
begin
  select * into v_order from public.orders o where o.id = p_order_id;
  if not found then
    raise exception 'VCUBE: không tìm thấy đơn.' using errcode = '22023';
  end if;
  if not v_is_admin then
    if public.current_app_role() not in ('lab', 'workshop')
       or v_order.assigned_workshop_id is null
       or v_order.assigned_workshop_id is distinct from public.current_workshop_partner_id() then
      raise exception 'VCUBE: đơn không được giao cho xưởng này.' using errcode = '42501';
    end if;
  end if;

  insert into public.order_inventory_ledger (order_id, status, source, claimed_by)
  values (p_order_id, 'claimed', p_source, (select auth.uid()))
  on conflict (order_id) do nothing;

  get diagnostics v_rows = row_count;
  return v_rows > 0;   -- true = lần đầu (được phép trừ kho), false = đã claim trước đó
end;
$fn$;

revoke all on function public.claim_order_inventory_deduction(text, text) from public;
revoke all on function public.claim_order_inventory_deduction(text, text) from anon;
grant execute on function public.claim_order_inventory_deduction(text, text)
  to authenticated, service_role;

create or replace function public.post_order_inventory_deduction(
  p_order_id text,
  p_lines    jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_is_admin boolean := (coalesce((select auth.jwt() ->> 'role'), '') = 'service_role')
                        or public.is_admin();
  v_order    public.orders%rowtype;
  v_rows     int;
begin
  select * into v_order from public.orders o where o.id = p_order_id;
  if not found then
    raise exception 'VCUBE: không tìm thấy đơn.' using errcode = '22023';
  end if;
  if not v_is_admin then
    if public.current_app_role() not in ('lab', 'workshop')
       or v_order.assigned_workshop_id is null
       or v_order.assigned_workshop_id is distinct from public.current_workshop_partner_id() then
      raise exception 'VCUBE: đơn không được giao cho xưởng này.' using errcode = '42501';
    end if;
  end if;

  update public.order_inventory_ledger l
     set status    = 'posted',
         payload   = coalesce(p_lines, '{}'::jsonb),
         posted_at = now()
   where l.order_id = p_order_id
     and l.status = 'claimed';
  get diagnostics v_rows = row_count;
  return v_rows > 0;   -- false = đã post / chưa claim ⇒ KHÔNG trừ lại
end;
$fn$;

revoke all on function public.post_order_inventory_deduction(text, jsonb) from public;
revoke all on function public.post_order_inventory_deduction(text, jsonb) from anon;
grant execute on function public.post_order_inventory_deduction(text, jsonb)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 1.16 Mở rộng allowlist của `fn_protect_order_privileged_columns` (trigger 6c)
-- -----------------------------------------------------------------------------
-- VÌ SAO PHẢI SỬA: trigger 6c hiện chỉ cho xưởng đổi 4 cột
-- (status/status_stage_index/layer_progress/updated_at). `complete_order` và
-- `cancel_order` (SECURITY DEFINER, nhưng `current_app_role()` vẫn là người gọi)
-- ghi thêm `completed_at`/`cancelled_at`/`cancelled_reason` ⇒ nếu KHÔNG mở
-- allowlist, chính RPC bị trigger cũ chặn 42501.
-- An toàn: 3 cột mới chỉ có nghĩa khi status chuyển terminal, và
-- `trg_orders_transition_guard` (Phase 2) mới là bên quyết định ai được chuyển.
-- Rollback: chạy lại §6c của `20261010_harden_rls.sql`.
create or replace function public.fn_protect_order_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_allowed text[] := array[
    'status','status_stage_index','layer_progress','updated_at',
    'completed_at','cancelled_at','cancelled_reason'
  ];
  v_partner text;
  v_new     jsonb;
  v_old     jsonb;
  v_changed text;
begin
  if public.is_admin() then
    return new;
  end if;

  v_partner := public.current_workshop_partner_id();

  if v_partner is null
     or old.assigned_workshop_id is null
     or old.assigned_workshop_id <> v_partner then
    return new;
  end if;

  v_new := to_jsonb(new) - v_allowed;
  v_old := to_jsonb(old) - v_allowed;

  if v_new is distinct from v_old then
    select string_agg(k, ', ' order by k)
      into v_changed
      from jsonb_object_keys(v_new) k
     where v_new -> k is distinct from v_old -> k;

    raise exception 'VCUBE: xưởng in chỉ được đổi status/stage/layer_progress/updated_at của đơn được giao (bị chặn: %)',
      coalesce(v_changed, '?')
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end
$fn$;

comment on function public.fn_protect_order_privileged_columns() is
  'VCUBE: chặn xưởng sửa cột đặc quyền của đơn; allowlist mở rộng thêm 3 cột terminal (ORDER-01 draft).';

commit;  -- hết PHASE 1


-- #############################################################################
-- ✅ PHASE 2A DƯỚI ĐÂY ĐANG EXECUTABLE (không còn comment). Chỉ chạy khi
--    `VITE_ATOMIC_ORDER=true` + precheck bên dưới.
-- PHASE 2A — INTERIM: SIẾT `WITH CHECK` CỦA POLICY GUEST-INSERT (không revoke grant)
-- ⛔ Chỉ áp khi app chạy `VITE_ATOMIC_ORDER=true` (checkout đi qua
--    `create_order_atomic`). Đây là bước ĐÓNG P0-2 SỚM, không cần chờ app bỏ
--    hết đường PostgREST; có thể chạy trước PHASE 1/2 nếu cần giảm rủi ro ngay.
--    Điều kiện khớp CHÍNH XÁC giá trị mà `create_order_atomic` ghi ⇒ guest
--    checkout qua RPC vẫn chạy; checkout legacy ghi 'paid'/stage>0 sẽ bị chặn
--    (đó chính là hành vi cần chặn).
-- ⚠️ Đây KHÔNG phải bản vá đầy đủ: client vẫn INSERT được `items` tuỳ ý (tiền
--    thuộc `order_items`, không phải `orders.items`), và lab vẫn PATCH được nấc
--    (P0-1) cho tới PHASE 2. Nhưng nó cắt chuỗi khai thác P0-6 (tự khai 'paid').
-- ROLLBACK: tạo lại policy đúng định nghĩa deployed (20261010_harden_rls.sql §5.3).
-- #############################################################################
begin;

drop policy if exists vcube_orders_guest_insert on public.orders;
create policy vcube_orders_guest_insert on public.orders
  for insert to anon, authenticated
  with check (
    secure_access_token is not null
    and length(btrim(secure_access_token)) >= 12
    and coalesce(btrim(customer_email), '') <> ''
    and items is not null
    and (user_id is null or user_id = (select auth.uid()))
    -- ↓↓↓ thêm bởi W1-SEC (P0-2 interim) ↓↓↓
    and status = 'pending_payment'
    and coalesce(status_stage_index, 0) = 0
    and coalesce(layer_progress, 0) = 0
    and assigned_workshop_id is null
    and payment_status in ('awaiting_payment', 'cod')
    and coalesce(payment->>'isPaid', 'false') <> 'true'
    and coalesce(payment->>'status', '') <> 'paid'
    and coalesce(stage_policy_version, 2) = 2
    and coalesce(pricing_source, 'client_declared') = 'client_declared'
  );

commit;
--
-- PRECHECK BẮT BUỘC trước khi bật 2A (nếu không, checkout gãy 42501):
--   * `VITE_ATOMIC_ORDER=true` trên môi trường áp (xem `orderGateway.ts`).
--   * Smoke: guest checkout 1 đơn thật trên staging ⇒ 201, status pending_payment,
--     stage 0, assigned_workshop_id null.
--   * Kiểm app không còn gọi `dbService.createOrder` legacy (database.ts:379).
--
-- PHỤ THUỘC PHASE 1: 2 dòng `stage_policy_version`/`pricing_source` chỉ tồn tại sau
-- PHASE 1 §1.1. Nếu DB owner muốn bật 2A TRƯỚC Phase 1, bỏ 2 dòng đó khỏi WITH CHECK;
-- vẫn chặn được chuỗi P0-6, nhưng client có thể tự đặt `stage_policy_version=1` để
-- grandfather (bỏ cổng in) về sau ⇒ không khuyến nghị.
-- #############################################################################


-- #############################################################################
-- PHASE 2 — ĐÓNG ĐƯỜNG GHI TRỰC TIẾP (P0-1 + P0-2)
-- ⛔ CHỈ CHẠY khi app đã deploy bản gọi RPC (create_order_atomic +
--    advance_order_stage + complete_order + set_order_layer_progress) và đã
--    verify trên staging. Chạy sớm ⇒ lab/checkout gãy ngay.
-- #############################################################################
begin;

-- -----------------------------------------------------------------------------
-- 2.1 Trigger INSERT — chặn client tự đặt trạng thái/định tuyến
-- -----------------------------------------------------------------------------
create or replace function public.fn_orders_insert_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_is_admin boolean := (coalesce((select auth.jwt() ->> 'role'), '') = 'service_role')
                        or public.is_admin();
begin
  if v_is_admin then
    return new;
  end if;

  if new.status is distinct from 'pending_payment'
     or coalesce(new.status_stage_index, 0) <> 0
     or coalesce(new.layer_progress, 0) <> 0
     or new.assigned_workshop_id is not null
     or coalesce(new.payment_status, '') not in ('awaiting_payment', 'cod')
     or new.payment_status = 'paid'
     -- J3-03: payment.isPaid/status trong JSONB cũng là tuyên bố "đã trả".
     or coalesce(new.payment->>'isPaid', 'false') = 'true'
     or coalesce(new.payment->>'status', '') = 'paid'
     -- J2-03: không cho client tự nhận "legacy/grandfather" để bỏ cổng payment+proof.
     or new.stage_policy_version is distinct from 2
     or new.pricing_source is distinct from 'client_declared' then
    raise exception 'VCUBE: đơn mới phải ở pending_payment / nấc 0 / chưa gán xưởng / chưa trả tiền. Dùng create_order_atomic.'
      using errcode = '42501';
  end if;

  if new.secure_access_token is null or length(btrim(new.secure_access_token)) < 16 then
    raise exception 'VCUBE: thiếu secure_access_token hợp lệ (server phải sinh).'
      using errcode = '42501';
  end if;

  return new;
end
$fn$;

drop trigger if exists trg_orders_insert_guard on public.orders;
create trigger trg_orders_insert_guard
  before insert on public.orders
  for each row execute function public.fn_orders_insert_guard();

-- -----------------------------------------------------------------------------
-- 2.2 Trigger UPDATE — máy trạng thái + ownership + cổng (đọc OLD/NEW)
-- -----------------------------------------------------------------------------
-- Chạy TRƯỚC `trg_protect_order_privileged_columns` (thứ tự alphabet).
-- Vẫn là lớp thứ hai: sau 2.4, RLS đã chặn lab; trigger bảo vệ khi policy/grant
-- bị nới lại do lỗi tương lai (đúng lớp sự cố W1b).
create or replace function public.fn_orders_transition_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_role          text := public.current_app_role();
  v_is_service    boolean := coalesce((select auth.jwt() ->> 'role'), '') = 'service_role';
  v_is_admin      boolean := v_is_service or public.is_admin();
  v_partner       text := public.current_workshop_partner_id();
  v_cur           int  := coalesce(old.status_stage_index, 0);
  v_new           int  := coalesce(new.status_stage_index, 0);
  v_stage_changed boolean := new.status_stage_index is distinct from old.status_stage_index;
  v_status_changed boolean := new.status is distinct from old.status;
  v_other_changed boolean;
begin
  v_other_changed := (to_jsonb(new) - array[
                        'status','status_stage_index','layer_progress','updated_at',
                        'completed_at','cancelled_at','cancelled_reason'
                     ])
                     is distinct from
                     (to_jsonb(old) - array[
                        'status','status_stage_index','layer_progress','updated_at',
                        'completed_at','cancelled_at','cancelled_reason'
                     ]);

  -- Cột khác: để `trg_protect_order_privileged_columns` xử lý; ở đây chỉ chặn
  -- trường hợp không phải admin mà đổi cột tiền/định danh.
  if v_other_changed and not v_is_admin then
    raise exception 'VCUBE: không được đổi cột ngoài status/stage/layer_progress.'
      using errcode = '42501';
  end if;

  if not v_stage_changed and not v_status_changed then
    -- chỉ layer_progress (hoặc updated_at)
    if old.status in ('completed', 'cancelled') then
      raise exception 'VCUBE: đơn đã ở trạng thái cuối.' using errcode = '23514';
    end if;
    if not v_is_admin then
      if v_role not in ('lab', 'workshop') or v_partner is null
         or old.assigned_workshop_id is distinct from v_partner then
        raise exception 'VCUBE: đơn không được giao cho xưởng này.' using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  -- Terminal: không mở lại, không đổi nấc.
  if old.status in ('completed', 'cancelled') then
    raise exception 'VCUBE: đơn đã ở trạng thái cuối (%) — không sửa.', old.status
      using errcode = '23514';
  end if;

  -- Ownership.
  if not v_is_admin then
    if v_role not in ('lab', 'workshop') or v_partner is null
       or old.assigned_workshop_id is null
       or old.assigned_workshop_id <> v_partner then
      raise exception 'VCUBE: đơn không được giao cho xưởng này.' using errcode = '42501';
    end if;
  end if;

  -- Đổi nấc: đúng 1, đúng status map.
  if v_stage_changed then
    if v_new <> v_cur + 1 and v_new <> v_cur - 1 then
      raise exception 'VCUBE: chỉ được tiến/lùi MỘT nấc mỗi lần (% → %).', v_cur, v_new
        using errcode = '23514';
    end if;
    -- J3-02: KHÔNG miễn trừ completed/cancelled khi đổi nấc; nếu không, lab có thể
    -- PATCH status='completed' + nấc+1 để tự hoàn tất đơn.
    if new.status is distinct from public.order_stage_to_status(v_new) then
      raise exception 'VCUBE: status % không khớp nấc %.', new.status, v_new
        using errcode = '23514';
    end if;

    -- 1 → 0 và 7 → 6 (khi đang shipping) chỉ admin/service.
    if v_new = 0 and not v_is_admin then
      raise exception 'VCUBE: chỉ admin được đưa đơn về nấc 0.' using errcode = '42501';
    end if;
    if v_new = 6 and old.status = 'shipping' and not v_is_admin then
      raise exception 'VCUBE: chỉ admin được lùi đơn đang giao về nấc 6.' using errcode = '42501';
    end if;

    -- Lùi qua biên in (3 → 2…). Cổng còn mở ⇒ chặn (trừ admin).
    -- Việc BẮT BUỘC ghi lý do nằm ở RPC (`p_note` → order_stage_events.note),
    -- KHÔNG đòi trong trigger: `orders.notes` là ghi chú đơn, không phải audit.
    if v_cur >= 3 and v_new < 3 then
      if old.stage_policy_version >= 2 then
        if public.order_print_gate_open(old.id) and not v_is_admin then
          raise exception 'VCUBE: tệp in vẫn hợp lệ — không được lùi qua biên in.'
            using errcode = '42501';
        end if;
      end if;
    end if;

    -- Vào vùng sản xuất.
    if old.stage_policy_version >= 2 and v_cur < 3 and v_new >= 3 then
      if not public.order_payment_gate_open(old.id) then
        raise exception 'VCUBE: chưa đủ điều kiện thanh toán để bắt đầu in.'
          using errcode = '42501';
      end if;
      if not public.order_print_gate_open(old.id) then
        raise exception 'VCUBE: cổng tệp in ĐÓNG — thiếu bằng chứng máy chủ.'
          using errcode = '42501';
      end if;
    end if;
  end if;

  -- Đổi status không đổi nấc: chỉ 2 cửa hợp lệ.
  if v_status_changed and not v_stage_changed then
    if new.status = 'cancelled' and v_is_admin then
      new.cancelled_at := coalesce(new.cancelled_at, now());  -- admin/service huỷ đơn
      new.cancelled_reason := coalesce(new.cancelled_reason, 'admin_cancel');
    elsif new.status = 'completed' and old.status = 'shipping' and v_cur = 7 then
      if not v_is_admin and v_role not in ('lab', 'workshop') then
        raise exception 'VCUBE: không có quyền hoàn tất đơn.' using errcode = '42501';
      end if;
      new.completed_at := coalesce(new.completed_at, now());
      new.layer_progress := 100;
    else
      raise exception 'VCUBE: chuyển status % → % không hợp lệ ở nấc %.', old.status, new.status, v_cur
        using errcode = '23514';
    end if;
  end if;

  return new;
end
$fn$;

drop trigger if exists trg_orders_transition_guard on public.orders;
create trigger trg_orders_transition_guard
  before update on public.orders
  for each row execute function public.fn_orders_transition_guard();

-- -----------------------------------------------------------------------------
-- 2.3 Thu hồi quyền INSERT/UPDATE trực tiếp
-- -----------------------------------------------------------------------------
-- Guest checkout đi qua `create_order_atomic` (SECURITY DEFINER, owner postgres)
-- nên KHÔNG cần grant INSERT cho anon/authenticated.
revoke all on public.orders from anon;
revoke insert, delete on public.orders from authenticated;   -- giữ UPDATE cho admin policy

-- ⚠️ HỆ QUẢ ĐÃ KIỂM Ở SOURCE (W1-SEC 12/11): `revoke ... on public.orders` chỉ áp cho
-- role `authenticated` ⇒ ADMIN cũng mất INSERT/DELETE trực tiếp (admin-all policy không
-- cứu được vì GRANT là tầng trước RLS). Hiện repo KHÔNG có call site admin nào
-- insert/delete `orders` (admin chỉ UPDATE), nên chấp nhận được — nhưng DB owner phải
-- xác nhận không có script vận hành/psql nào delete `orders` bằng JWT admin.
-- Mọi UPDATE trực tiếp còn lại của admin đi qua policy `vcube_orders_admin_all`
-- (grant UPDATE vẫn giữ) và bị trigger `trg_orders_transition_guard` kiểm.

-- 2.3b `order_items`: KHÔNG revoke ở bước này.
-- Hai câu revoke dưới đây (bản nháp cũ) ĐÃ BỊ GỠ vì chúng chặn luôn ADMIN:
--   -- revoke insert, update, delete on public.order_items from anon, authenticated;
--   -- revoke all on public.order_items from anon;
-- Lý do: `src/backend/services/orderService.ts` (confirmManualPayment, bước 3) ghi
-- `order_items` bằng JWT ADMIN qua PostgREST — revoke ⇒ admin không xác nhận thanh toán
-- được nữa. Về bảo mật, revoke này KHÔNG cần: `order_items` chỉ có 2 policy
-- (`vcube_order_items_owner_read` SELECT + `vcube_order_items_admin_all` ALL) nên
-- non-admin đã bị RLS chặn ghi. Chỉ chạy 2 câu trên (đổi thành 2.3b) SAU khi admin
-- confirm chuyển hẳn sang `confirm_payment_atomic` (RPC đã deploy, SEC-DB §5).

-- Policy guest-insert cũ: giữ lại làm rollback reference nhưng vô hiệu bằng grant.
-- (Nếu muốn xoá hẳn, bỏ comment 2 dòng dưới; rollback phải tạo lại policy.)
-- drop policy if exists vcube_orders_guest_insert on public.orders;

-- -----------------------------------------------------------------------------
-- 2.4 Bỏ policy UPDATE của xưởng ⇒ lab KHÔNG còn đường PATCH trực tiếp
-- -----------------------------------------------------------------------------
-- Vẫn giữ `vcube_orders_workshop_read` (xưởng đọc đơn được giao).
-- Rollback: tạo lại policy y nguyên §5b của `20261010_harden_rls.sql`.
drop policy if exists vcube_orders_workshop_update_progress on public.orders;

-- Sau bước này, PATCH của lab trả **0 dòng** (RLS lọc) chứ KHÔNG ném lỗi. Service
-- phải đọc lại đơn và so `status_stage_index`; nếu coi HTTP 200/204 là thành công thì
-- UI sẽ hiển thị "đã cập nhật" trong khi DB không đổi (đúng lớp lỗi trung thực dữ liệu).

-- -----------------------------------------------------------------------------
-- 2.5 KHÔNG thuộc file này nhưng PHẢI cùng đợt — P0-3 (tệp số/tệp in)
-- -----------------------------------------------------------------------------
-- * `order_files` SELECT/INSERT/UPDATE còn `is_admin_or_lab()` ⇒ lab đọc + ghi mọi
--   dòng; biết `storage_path` là tự chèn dòng rồi đọc object `cad-files`.
-- * `get_my_order_files` (SECURITY DEFINER) cũng `is_admin_or_lab()`.
-- * Đóng tại: `docs/security/print-files-storage-policy.draft.sql §8`.
-- Không sửa ở đây để tránh 2 nguồn định nghĩa policy.

commit;  -- hết PHASE 2


-- #############################################################################
-- PHASE 3 — BACKFILL (TEMPLATE, CHẠY TAY, KHÔNG nằm trong transaction DDL)
-- #############################################################################
-- ⛔ KHÔNG chạy nguyên khối. Đọc kết quả audit, đối chiếu với PO, rồi chạy
-- từng câu. Không dùng đơn thật/PII trong log; chỉ đếm và liệt kê id.
--
-- (a) AUDIT — đơn cũ đang ở vùng sản xuất (không thể có proof vì feature chưa có):
--   select status, status_stage_index, count(*)
--     from public.orders
--    group by 1,2 order by 1,2;
--
-- (b) AUDIT — đơn physical đang ở nấc >= 3 mà thiếu proof:
--   select o.id, o.status_stage_index
--     from public.orders o
--    where o.status_stage_index >= 3
--      and exists (
--        select 1 from jsonb_array_elements(coalesce(o.items,'[]'::jsonb)) e
--         where coalesce(e->>'type','') is distinct from 'digital'
--           and coalesce(e->>'fulfillment','') is distinct from 'digital'
--      )
--      and not public.order_print_gate_open(o.id);
--
-- (c) GRANDFATHER — đơn tạo TRƯỚC mốc bật cưỡng chế (điền mốc thật):
--   -- update public.orders
--   --    set stage_policy_version = 1
--   --  where created_at < timestamptz '2026-11-__ 00:00:00+07'
--   --    and status_stage_index >= 3
--   --    and stage_policy_version = 2;                 -- chỉ đơn chưa chỉnh
--
-- (d) AUDIT thanh toán — đơn đã vào sản xuất nhưng chưa paid (phân biệt COD):
--   select id, payment_method, payment_status, status_stage_index
--     from public.orders
--    where status_stage_index >= 1
--      and payment_status not in ('paid','cod')
--    order by created_at;
--   -- KHÔNG tự set 'paid'. Từng đơn phải có chứng từ; admin dùng
--   -- `confirm_payment_atomic` sau khi đối soát.
--
-- (e) AUDIT định tuyến — đơn đang sản xuất nhưng chưa gán xưởng:
--   select id, status_stage_index from public.orders
--    where status_stage_index >= 1 and assigned_workshop_id is null;
--   -- Sau Phase 2, các đơn này không ai cập nhật được (kể cả admin qua RPC vì
--   -- RPC chỉ kiểm quyền, không tự gán). Admin phải gán xưởng trước.
--
-- (f) KIỂM CHỨNG sau backfill:
--   select stage_policy_version, count(*) from public.orders group by 1;
--   select count(*) from public.order_policy;              -- phải = 1
--   select count(*) from public.order_print_files where verified_at is not null;   -- 0 nếu chưa có verifier
--
-- #############################################################################
-- §TEST — NEGATIVE/POSITIVE TESTS (local/staging, KHÔNG production)
-- #############################################################################
-- Tất cả hiện là **NOT RUN**. Cần: DB test + 4 JWT (anon, buyer, labA, labB,
-- admin) + 2 đơn fixture (1 pending_payment, 1 paid) + gán đơn cho labA.
-- Ghi `tier=RUNTIME` + kết quả thật vào handoff khi chạy; không suy từ unit/browser.
--
-- T1 (P0-2, âm). anon POST /rest/v1/orders {status:'printing',status_stage_index:3,
--    assigned_workshop_id:'w1',payment_status:'paid',secure_access_token:'<24>',
--    customer_email:'x@y.z',items:[...]}
--    KỲ VỌNG: 401/403 (không còn grant) — KHÔNG được 201.
--
-- T2 (P0-2, âm, lớp trigger). Tạm `grant insert on public.orders to authenticated`
--    trong DB test rồi INSERT với stage=3/assigned/payment='paid' bằng JWT buyer.
--    KỲ VỌNG: 42501 từ `trg_orders_insert_guard` (kiểm lớp thứ hai, không chỉ grant).
--
-- T3 (P0-2, dương). Guest checkout qua `create_order_atomic` (anon JWT) với
--    `order_policy.allow_guest_checkout=true`.
--    KỲ VỌNG: 1 dòng trả về; đơn có status='pending_payment', stage=0,
--    assigned_workshop_id NULL, payment_status='awaiting_payment', token server sinh.
--    (Đây là test chứng minh "không phá guest checkout".)
--
-- T4 (P0-2, dương/idempotent). Gọi lại `create_order_atomic` cùng idempotency_key:
--    KỲ VỌNG: cùng order_id, `created=false`, không tạo đơn thứ 2.
--
-- T5 (P0-1, âm). JWT labA PATCH /rest/v1/orders?id=eq.<assigned> {"status_stage_index":3}
--    KỲ VỌNG: 0 dòng cập nhật (policy đã drop) hoặc 42501 nếu grant bị revoke;
--    stage trong DB vẫn = 2.
--
-- T6 (P0-1, âm, lớp trigger). `grant update on public.orders to authenticated` lại
--    trong DB test rồi PATCH stage 2→3 bằng JWT labA (không proof).
--    KỲ VỌNG: 42501 "cổng tệp in ĐÓNG" (fail-closed vì chưa có verifier).
--
-- T7 (P0-1, dương). labA gọi `advance_order_stage(order,2,2,key,'')` với đơn paid +
--    đã có proof verified (fixture service_role).
--    KỲ VỌNG: 1 dòng `order_stage_events`; orders stage=3, status='printing'.
--
-- T8 (P0-1, âm, nhảy nấc/lùi terminal). `advance_order_stage(order,5,2,...)` và
--    `advance_order_stage(order,2,7,...)`.
--    KỲ VỌNG: 23514 (chỉ ±1 nấc) ở cả hai.
--
-- T9 (P0-1, âm, lab khác). JWT labB gọi `advance_order_stage(<đơn của labA>,3,2,key,'')`.
--    KỲ VỌNG: 42501.
--
-- T10 (P0-1, optimistic lock). JWT labA gọi 2 lần song song `p_expected_stage=2`.
--    KỲ VỌNG: đúng 1 lần thành công, lần kia 23514/40001; `order_stage_events`
--    chỉ 1 dòng cho (order, key) và stage tăng 1.
--
-- T11 (P1-3, idempotent kho). `complete_order` gọi 2 lần trên cùng đơn.
--    KỲ VỌNG: `order_inventory_ledger` 1 dòng; lần 2 không trừ kho thêm.
--
-- T12 (P0-6 cầu nối). Chạy N1 + N5 của `digital-delivery-guard.draft.sql §5`
--    NGAY sau Phase 2. KỲ VỌNG: N5 bị chặn; N1 = 0 dòng.
-- #############################################################################


-- #############################################################################
-- §RB — ROLLBACK TỪNG BƯỚC (thứ tự ngược; mỗi bước độc lập)
-- #############################################################################
-- RB-1 (nếu Phase 2 đã chạy) — mở lại đường ghi của xưởng:
--   create policy vcube_orders_workshop_update_progress on public.orders
--     for update to authenticated
--     using (assigned_workshop_id is not null
--            and assigned_workshop_id = public.current_workshop_partner_id())
--     with check (assigned_workshop_id = public.current_workshop_partner_id());
--
-- RB-2A (nếu đã áp PHASE 2A) — trả policy guest-insert về định nghĩa deployed
--        (`20261010_harden_rls.sql` §5.3: token >=12, email, items, user_id):
--   drop policy if exists vcube_orders_guest_insert on public.orders;
--   create policy vcube_orders_guest_insert on public.orders
--     for insert to anon, authenticated
--     with check (
--       secure_access_token is not null
--       and length(btrim(secure_access_token)) >= 12
--       and coalesce(btrim(customer_email), '') <> ''
--       and items is not null
--       and (user_id is null or user_id = (select auth.uid()))
--     );
--
-- RB-2 (nếu Phase 2 đã chạy) — mở lại guest checkout legacy:
--   grant select, insert, update, delete on public.orders to anon, authenticated;
--   -- `order_items` KHÔNG bị revoke ở Phase 2 (xem 2.3b) nên không cần grant lại.
--   -- Policy `vcube_orders_guest_insert` chỉ còn nếu chưa áp 2A; nếu đã áp 2A thì
--   -- chạy RB-2A ở trên trước khi mở grant.
--   -- Nếu đã drop policy ở 2.3: tạo lại đúng định nghĩa §5.3 của
--   -- `20261010_harden_rls.sql` (điều kiện token >=12, email, items, user_id).
--   -- Và TẮT VITE_ATOMIC_ORDER trước khi trả grant.
--
-- RB-3 — bỏ trigger (đường ghi trực tiếp không còn bị máy trạng thái kiểm):
--   drop trigger if exists trg_orders_transition_guard on public.orders;
--   drop trigger if exists trg_orders_insert_guard on public.orders;
--   drop function if exists public.fn_orders_transition_guard();
--   drop function if exists public.fn_orders_insert_guard();
--
-- RB-4 — bỏ RPC (app phải quay lại PostgREST TRƯỚC bước này):
--   drop function if exists public.advance_order_stage(text,int,int,text,text);
--   drop function if exists public.set_order_layer_progress(text,int,int);
--   drop function if exists public.complete_order(text,int,text,text);
--   drop function if exists public.cancel_order(text,text,text);
--   drop function if exists public.claim_order_inventory_deduction(text,text);
--   drop function if exists public.post_order_inventory_deduction(text,jsonb);
--   -- `create_order_atomic` GIỮ LẠI (đã có từ draft trước) — chỉ rollback nếu
--   -- thật sự cần quay về insert trực tiếp.
--
-- RB-5 — helper + bảng (GIỮ dữ liệu audit; chỉ drop khi DB owner đồng ý):
--   -- drop function if exists public.order_print_gate_open(text);
--   -- drop function if exists public.order_payment_gate_open(text);
--   -- drop function if exists public.order_stage_to_status(int);
--   -- drop function if exists public.order_sanitize_item(jsonb);
--   -- drop table if exists public.order_stage_events;
--   -- drop table if exists public.order_inventory_ledger;
--   -- (không drop public.order_print_files ở đây: thuộc file-policy draft/rollback riêng)
--   -- drop table if exists public.order_policy;
--
-- RB-6 — cột (giữ `stage_policy_version` vô hại; chỉ drop khi chắc chắn):
--   -- alter table public.orders drop column if exists cancelled_reason;
--   -- alter table public.orders drop column if exists cancelled_at;
--   -- alter table public.orders drop column if exists completed_at;
--   -- alter table public.orders drop column if exists pricing_source;
--   -- alter table public.orders drop column if exists stage_policy_version;
--
-- LƯU Ý: `create_order_atomic` bản trong file này là `create or replace` của
-- bản `scripts/sql/2026-11-09-order-atomic.sql`. Rollback RPC = chạy lại file cũ.
-- =============================================================================
