-- =============================================================================
-- VCUBE — #14 RUNTIME RECONCILIATION (2026-11-12)
-- Mục đích: đưa 6 function drift + containment đã áp vào chuỗi migration để
-- `supabase db reset` tái lập DB trắng KHÔNG cần scripts/sql thủ công.
-- Idempotent: create or replace / if not exists / drop policy if exists.
-- KHÔNG thay đổi schema/cột ngoài các object dưới đây.
--
-- Điều kiện: chạy sau 13 migration trước (baseline đã sửa thứ tự warranty/order_files/
-- designer_profiles để apply sạch DB trắng).
-- Rollback: không có script rollback riêng cho #14 — mọi object idempotent
--   (create or replace / if not exists / drop policy if exists), lùi bằng khối ROLLBACK
--   ở cuối #15/#16 hoặc bản backup chụp trước khi áp.
-- =============================================================================

-- ===== from scripts/sql/2026-11-09-order-atomic.sql =====
-- ============================================================================
-- PR-3 — SERVER BOUNDARY ATOMIC cho luồng đặt hàng
--
-- CHƯA ÁP PRODUCTION. Chạy sau:
--   supabase/migrations/20261024090000_designer_publish.sql
--   scripts/sql/2026-11-09-digital-delivery.sql   (RPC finalize_digital_delivery)
--
-- MỤC TIÊU
--   1) `create_order_atomic(p_order jsonb, p_items jsonb, p_idempotency_key text)`
--      ghi `orders` + `order_items` trong MỘT transaction; idempotent theo khoá
--      idempotency (unique index trên `orders.idempotency_key`).
--   2) `confirm_payment_atomic(p_order_id text, p_ref text)`
--      admin xác nhận đã nhận tiền: `orders.payment_status='paid'` +
--      `payment_transactions` + giao file số (`finalize_digital_delivery`) — atomic,
--      idempotent theo `payment_transactions.transaction_id` (UNIQUE sẵn có).
--
-- QUYẾT ĐỊNH VỀ ANON (ghi rõ theo yêu cầu PR)
--   Guest checkout LÀ luồng có thật (`vcube_orders_guest_insert` cho anon +
--   CheckoutView cho phép đặt không cần tài khoản). Vì vậy `create_order_atomic`
--   ĐƯỢC grant cho `anon` nhưng tự kiểm tra lại TOÀN BỘ điều kiện của policy:
--     * `user_id` LUÔN = `auth.uid()` (anon ⇒ null) — không tin `p_order.user_id`;
--     * `secure_access_token` do SERVER sinh (không nhận token yếu từ client);
--     * `customer_email` không rỗng; `items` là jsonb array;
--     * trạng thái khởi tạo bị ÉP: `status='pending_payment'`, `status_stage_index=0`;
--     * `payment_status` chỉ nhận `awaiting_payment|cod|unpaid` — client KHÔNG được
--       tạo đơn `paid` (nếu không sẽ tự cấp file số qua finalize_digital_delivery).
--   `confirm_payment_atomic` thì KHÔNG grant anon: chỉ admin (hoặc service_role).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0) KHOÁ IDEMPOTENCY CHO `orders`
--    Bảng hiện CHƯA có cột này. Unique index có điều kiện để các đơn cũ (NULL)
--    không vướng ràng buộc.
-- ---------------------------------------------------------------------------
alter table public.orders add column if not exists idempotency_key text;

create unique index if not exists ux_orders_idempotency_key
  on public.orders (idempotency_key)
  where idempotency_key is not null;

comment on column public.orders.idempotency_key is
  'Khoá idempotency do client sinh cho MỖI lần đặt hàng (retry dùng lại cùng khoá). UNIQUE có điều kiện.';

-- ---------------------------------------------------------------------------
-- 1) TẠO ĐƠN ATOMIC
--
--    p_order  : snapshot đơn (snake_case) — CHỈ các trường được whitelist dưới đây
--               được đọc; mọi khoá khác bị bỏ qua.
--    p_items  : jsonb array dòng `order_items` (có thể '[]'). Mỗi phần tử cần:
--               product_id, seller_type ('platform'|'designer'),
--               fulfillment ('print'|'digital'), quantity, unit_price, line_total;
--               tuỳ chọn: id, workshop_id, designer_id, *snapshot.
--               Hiện CheckoutView gửi [] vì seller_type/royalty chỉ được chốt khi
--               admin xác nhận tiền (FL-7); khi có dữ liệu thật thì insert cùng
--               transaction với `orders`.
--    p_idempotency_key : BẮT BUỘC, >= 16 ký tự (client: crypto.randomUUID()).
--
--    Trả về: order_id, order_number, secure_access_token của đơn VỪA TẠO hoặc đơn
--    ĐÃ TẠO TRƯỚC ĐÓ với cùng khoá (idempotent). `created` = true/false ở cột
--    thứ tư để caller biết đây là lần tạo mới hay lần retry.
-- ---------------------------------------------------------------------------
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
  v_old_number      text;
  v_payment         jsonb;
  v_token           text;
  v_payment_status  text;
  v_customer_email  text;
  v_assigned        text;
  v_attempt         int := 0;
  v_item            jsonb;
  v_item_id         uuid;
begin
  if p_order is null or jsonb_typeof(p_order) <> 'object' then
    raise exception 'Dữ liệu đơn hàng không hợp lệ.' using errcode = '22023';
  end if;

  if v_key is null or length(v_key) < 16 then
    raise exception 'Thiếu hoặc sai khoá idempotency (cần >= 16 ký tự).' using errcode = '22023';
  end if;

  if p_items is not null and jsonb_typeof(p_items) <> 'array' then
    raise exception 'Danh sách dòng đơn (p_items) phải là JSON array.' using errcode = '22023';
  end if;

  -- (1) Idempotency — đã có đơn với cùng khoá thì trả lại đơn đó.
  select * into v_existing
    from public.orders o
   where o.idempotency_key = v_key;

  if found then
    if v_existing.user_id is not distinct from v_uid then
      return query select v_existing.id, v_existing.order_number,
                          v_existing.secure_access_token, false;
      return;
    end if;
    raise exception 'Khoá idempotency đã dùng cho một đơn khác.' using errcode = '23505';
  end if;

  -- (2) Kiểm tra tối thiểu — phản chiếu policy `vcube_orders_guest_insert`.
  v_customer_email := nullif(btrim(coalesce(p_order ->> 'customer_email', '')), '');
  if v_customer_email is null then
    raise exception 'Đơn hàng thiếu email liên hệ.' using errcode = '22023';
  end if;

  if p_order -> 'items' is null or jsonb_typeof(p_order -> 'items') <> 'array' then
    raise exception 'Đơn hàng thiếu snapshot items (JSON array).' using errcode = '22023';
  end if;

  -- (3) Trạng thái khởi tạo bị ÉP bởi server (không tin client).
  v_payment_status := nullif(btrim(coalesce(p_order ->> 'payment_status', '')), '');
  if v_payment_status is null
     or v_payment_status not in ('awaiting_payment', 'cod', 'unpaid') then
    v_payment_status := 'awaiting_payment';
  end if;

  -- Khách được CHỌN xưởng, nhưng chỉ trong các xưởng đã duyệt; admin gán tuỳ ý.
  v_assigned := nullif(btrim(coalesce(p_order ->> 'assigned_workshop_id', '')), '');
  if v_assigned is not null and not public.is_admin() and not exists (
    select 1 from public.workshop_profiles wp
     where wp.partner_id = v_assigned and wp.verified_status = 'Verified'
  ) then
    raise exception 'Xưởng đã chọn hiện không nhận đơn. Vui lòng chọn xưởng khác.' using errcode = '22023';
  end if;

  v_id := nullif(btrim(coalesce(p_order ->> 'id', '')), '');
  if v_id is null then
    v_id := 'ord-' || replace(gen_random_uuid()::text, '-', '');
  end if;

  v_order_number := nullif(btrim(coalesce(p_order ->> 'order_number', '')), '');
  if v_order_number is null then
    v_order_number := '#LAYTR1X-' || lpad(floor(random() * 1000000000000)::bigint::text, 12, '0');
  end if;
  v_payment := coalesce(p_order -> 'payment', '{}'::jsonb);

  -- Token tra cứu do SERVER sinh — không nhận token do client gửi.
  v_token := 'sec_' || replace(gen_random_uuid()::text, '-', '');

  -- (4) Insert `orders` + `order_items` trong cùng transaction. Vòng lặp chỉ để
  --     xử lý tranh chấp UNIQUE (idempotency/order_number/id), không bắt lỗi khác.
  loop
    v_attempt := v_attempt + 1;
    begin
      insert into public.orders (
        id, order_number, user_id, date, estimated_delivery,
        status, status_stage_index, layer_progress,
        customer_email, customer_name, customer_phone, customer_type,
        total_amount, shipping_fee, payment_method, payment_status,
        secure_access_token, items, shipping_address, carrier, payment,
        assigned_workshop_id, notes, idempotency_key, created_at, updated_at
      ) values (
        v_id,
        v_order_number,
        v_uid,
        coalesce(nullif(btrim(p_order ->> 'date'), '')::timestamptz, now()),
        coalesce(p_order ->> 'estimated_delivery', ''),
        'pending_payment',
        0,
        0,
        v_customer_email,
        coalesce(p_order ->> 'customer_name', ''),
        coalesce(p_order ->> 'customer_phone', ''),
        case when v_uid is null then 'guest' else 'registered' end,
        coalesce(nullif(p_order ->> 'total_amount', '')::numeric, 0),
        coalesce(nullif(p_order ->> 'shipping_fee', '')::numeric, 0),
        coalesce(nullif(btrim(p_order ->> 'payment_method'), ''), 'cod'),
        v_payment_status,
        v_token,
        coalesce(p_order -> 'items', '[]'::jsonb),
        coalesce(p_order -> 'shipping_address', '{}'::jsonb),
        coalesce(p_order -> 'carrier', '{}'::jsonb),
        v_payment,
        v_assigned,
        coalesce(p_order ->> 'notes', ''),
        v_key,
        now(),
        now()
      );

      -- Dòng tiền (nếu caller đã biết seller_type/royalty). Không suy đoán:
      -- thiếu seller_type hợp lệ ⇒ raise, caller phải gửi dữ liệu thật.
      if p_items is not null and jsonb_array_length(p_items) > 0 then
        if jsonb_array_length(p_items) > 200 then
          raise exception 'Đơn hàng có quá nhiều dòng (tối đa 200).' using errcode = '22023';
        end if;

        for v_item in select * from jsonb_array_elements(p_items)
        loop
          if jsonb_typeof(v_item) <> 'object' then
            raise exception 'Dòng đơn không hợp lệ (phải là object).' using errcode = '22023';
          end if;
          if nullif(btrim(coalesce(v_item ->> 'product_id', '')), '') is null then
            raise exception 'Dòng đơn thiếu product_id.' using errcode = '22023';
          end if;
          if coalesce(v_item ->> 'seller_type', '') not in ('platform', 'designer') then
            raise exception 'Dòng đơn thiếu seller_type hợp lệ (platform|designer).' using errcode = '22023';
          end if;
          if coalesce(v_item ->> 'fulfillment', '') not in ('print', 'digital') then
            raise exception 'Dòng đơn thiếu fulfillment hợp lệ (print|digital).' using errcode = '22023';
          end if;

          v_item_id := null;
          if nullif(btrim(coalesce(v_item ->> 'id', '')), '') is not null then
            v_item_id := (v_item ->> 'id')::uuid;
          else
            v_item_id := gen_random_uuid();
          end if;

          insert into public.order_items (
            id, order_id, product_id, seller_type, fulfillment, quantity,
            unit_price, line_total, workshop_id, designer_id,
            workshop_commission_percent_snapshot, royalty_percent_snapshot,
            workshop_payout_amount, designer_payout_amount, platform_fee_amount
          ) values (
            v_item_id,
            v_id,
            v_item ->> 'product_id',
            v_item ->> 'seller_type',
            v_item ->> 'fulfillment',
            coalesce(nullif(v_item ->> 'quantity', '')::int, 1),
            coalesce(nullif(v_item ->> 'unit_price', '')::numeric, 0),
            coalesce(nullif(v_item ->> 'line_total', '')::numeric, 0),
            nullif(btrim(coalesce(v_item ->> 'workshop_id', '')), ''),
            (nullif(btrim(coalesce(v_item ->> 'designer_id', '')), ''))::uuid,
            (nullif(v_item ->> 'workshop_commission_percent_snapshot', ''))::numeric,
            (nullif(v_item ->> 'royalty_percent_snapshot', ''))::numeric,
            (nullif(v_item ->> 'workshop_payout_amount', ''))::numeric,
            (nullif(v_item ->> 'designer_payout_amount', ''))::numeric,
            (nullif(v_item ->> 'platform_fee_amount', ''))::numeric
          );
        end loop;
      end if;

      exit;
    exception when unique_violation then
      if v_attempt >= 3 then
        raise;
      end if;

      -- Tranh chấp idempotency: một transaction khác vừa tạo đơn cùng khoá.
      select * into v_existing
        from public.orders o
       where o.idempotency_key = v_key;
      if found and v_existing.user_id is not distinct from v_uid then
        return query select v_existing.id, v_existing.order_number,
                            v_existing.secure_access_token, false;
        return;
      end if;

      -- Tranh chấp id/order_number: sinh lại phần bị trùng rồi thử lại.
      if exists (select 1 from public.orders o where o.id = v_id) then
        v_id := 'ord-' || replace(gen_random_uuid()::text, '-', '');
      end if;
      if exists (select 1 from public.orders o where o.order_number = v_order_number) then
        v_old_number := v_order_number;
        v_order_number := '#LAYTR1X-' || lpad(floor(random() * 1000000000000)::bigint::text, 12, '0');
        -- Hướng dẫn chuyển khoản lưu cùng đơn phải mang đúng mã mới.
        if v_payment #>> '{transferInstructions,transferContent}' = v_old_number then
          v_payment := jsonb_set(v_payment, '{transferInstructions,transferContent}', to_jsonb(v_order_number));
          if jsonb_typeof(v_payment #> '{transferInstructions,lines}') = 'array' then
            v_payment := jsonb_set(v_payment, '{transferInstructions,lines}',
              (select coalesce(jsonb_agg(replace(l, v_old_number, v_order_number)), '[]'::jsonb)
                 from jsonb_array_elements_text(v_payment #> '{transferInstructions,lines}') l));
          end if;
        end if;
      end if;
    end;
  end loop;

  return query select v_id, v_order_number, v_token, true;
end;
$fn$;

revoke all on function public.create_order_atomic(jsonb, jsonb, text) from public;
-- Guest checkout là luồng có thật ⇒ cho anon gọi; mọi điều kiện an toàn đã được
-- kiểm tra lại BÊN TRONG hàm (xem khối chú thích đầu file).
grant execute on function public.create_order_atomic(jsonb, jsonb, text) to anon, authenticated;

-- Duyệt xưởng ⇒ cấp mã đối tác. `orders.assigned_workshop_id` và RLS của xưởng đều dựa trên
-- `partner_id`; thiếu nó thì xưởng đã duyệt vẫn không nhận được đơn nào.
create or replace function public.fn_workshop_assign_partner_id()
returns trigger
language plpgsql
set search_path = public
as $fn$
begin
  if new.verified_status = 'Verified' and nullif(btrim(coalesce(new.partner_id, '')), '') is null then
    new.partner_id := 'ws-' || replace(new.id::text, '-', '');
  end if;
  return new;
end
$fn$;

-- Tên bắt đầu bằng `trg_w...` để chạy SAU trigger chống chủ xưởng tự đổi cột đặc quyền.
drop trigger if exists trg_workshop_assign_partner_id on public.workshop_profiles;
create trigger trg_workshop_assign_partner_id
  before insert or update on public.workshop_profiles
  for each row execute function public.fn_workshop_assign_partner_id();

comment on function public.create_order_atomic(jsonb, jsonb, text) is
  'Tạo orders + order_items trong 1 transaction; idempotent theo orders.idempotency_key. Guest (anon) được gọi nhưng user_id/token/status/payment_status do server quyết định.';

-- ---------------------------------------------------------------------------
-- 2) XÁC NHẬN THANH TOÁN ATOMIC (admin / service_role)
--
--    - Cập nhật `orders.payment_status='paid'` + snapshot `payment` (isPaid/status/
--      paidDate), chuyển đơn `pending_payment` ⇒ `processing` (nấc >= 1).
--    - Ghi `payment_transactions` với `transaction_id = p_ref` (hoặc
--      'manual_<order_id>' khi không có ref) — UNIQUE sẵn có ⇒ idempotent.
--    - Nếu đơn có dòng `order_items.fulfillment='digital'` thì gọi
--      `finalize_digital_delivery` trong CÙNG transaction.
--
--    KHÔNG tính lại tiền/phí (cần pricing config + order_items — việc của FL-7);
--    RPC chỉ chốt trạng thái thanh toán và cấp file.
-- ---------------------------------------------------------------------------
create or replace function public.confirm_payment_atomic(
  p_order_id  text,
  p_ref       text default null
)
returns table (
  already_paid            boolean,
  payment_transaction_id  text,
  finalized_files         int
)
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_order        public.orders%rowtype;
  v_tx           public.payment_transactions%rowtype;
  v_ref          text := nullif(btrim(coalesce(p_ref, '')), '');
  v_tx_id        text;
  v_files        int := 0;
  v_is_service   boolean := coalesce((select auth.jwt() ->> 'role'), '') = 'service_role';
begin
  -- Chỉ admin thật hoặc service_role (webhook/server). KHÔNG cho người dùng tự
  -- đánh dấu đơn của mình là đã thanh toán.
  if not v_is_service and not public.is_admin() then
    raise exception 'Chỉ quản trị viên được xác nhận thanh toán.' using errcode = '42501';
  end if;

  if p_order_id is null or btrim(p_order_id) = '' then
    raise exception 'Thiếu mã đơn hàng.' using errcode = '22023';
  end if;

  select * into v_order from public.orders o where o.id = p_order_id;
  if not found then
    raise exception 'Không tìm thấy đơn hàng.' using errcode = '22023';
  end if;

  -- (1) Idempotency theo mã giao dịch (nếu caller cung cấp ref).
  if v_ref is not null then
    select * into v_tx
      from public.payment_transactions pt
     where pt.transaction_id = v_ref;
    if found then
      if v_tx.order_id is distinct from p_order_id then
        raise exception 'Mã giao dịch đã dùng cho đơn khác.' using errcode = '23505';
      end if;
      return query select true, v_tx.id, 0;
      return;
    end if;
  end if;

  -- (2) Đơn đã paid ⇒ không ghi thêm giao dịch.
  if v_order.payment_status = 'paid' then
    select * into v_tx
      from public.payment_transactions pt
     where pt.order_id = p_order_id
     order by pt.created_at desc
     limit 1;
    return query select true, v_tx.id, 0;
    return;
  end if;

  -- (3) Ghi giao dịch — transaction_id UNIQUE chống ghi trùng khi 2 admin bấm cùng lúc.
  v_tx_id := 'pt_' || replace(gen_random_uuid()::text, '-', '');
  v_ref := coalesce(v_ref, 'manual_' || p_order_id);

  begin
    insert into public.payment_transactions (
      id, order_id, transaction_id, amount, payment_gateway, payload, status, created_at
    ) values (
      v_tx_id,
      p_order_id,
      v_ref,
      coalesce(v_order.total_amount, 0),
      'manual',
      jsonb_build_object(
        'source', 'confirm_payment_atomic',
        'ref', v_ref,
        'confirmed_at', now()
      ),
      'paid',
      now()
    );
  exception when unique_violation then
    select * into v_tx
      from public.payment_transactions pt
     where pt.transaction_id = v_ref;
    if found and v_tx.order_id = p_order_id then
      return query select true, v_tx.id, 0;
      return;
    end if;
    raise;
  end;

  -- (4) Chốt trạng thái đơn (giữ status khác pending_payment nếu đơn đã đi xa hơn).
  update public.orders o
     set payment_status = 'paid',
         payment = jsonb_set(
                     jsonb_set(
                       jsonb_set(
                         coalesce(o.payment, '{}'::jsonb),
                         '{isPaid}', 'true'::jsonb, true
                       ),
                       '{status}', '"paid"'::jsonb, true
                     ),
                     '{paidDate}', to_jsonb(now()), true
                   ),
         status = case
                    when o.status = 'pending_payment' then 'processing'
                    else o.status
                  end,
         status_stage_index = greatest(coalesce(o.status_stage_index, 0), 1),
         updated_at = now()
   where o.id = p_order_id;

  -- (5) Giao file số trong cùng transaction (idempotent nhờ ux_order_files_order_path).
  if exists (
    select 1
      from public.order_items oi
     where oi.order_id = p_order_id
       and oi.fulfillment = 'digital'
  ) then
    select count(*) into v_files
      from public.finalize_digital_delivery(p_order_id, null);
  end if;

  return query select false, v_tx_id, v_files;
end;
$fn$;

revoke all on function public.confirm_payment_atomic(text, text) from public;
revoke all on function public.confirm_payment_atomic(text, text) from anon;
grant execute on function public.confirm_payment_atomic(text, text) to authenticated;

comment on function public.confirm_payment_atomic(text, text) is
  'Admin/service_role xác nhận đã nhận tiền: orders.payment_status=paid + payment_transactions + finalize_digital_delivery trong 1 transaction; idempotent theo transaction_id/trạng thái paid.';

-- ===== from scripts/sql/2026-11-09-digital-delivery.sql =====
-- ============================================================================
-- #14 — DIGITAL DELIVERY: cấp file CAD sau khi mua (idempotent, server-side)
-- Chưa áp production. Chạy sau 20261024090000_designer_publish.sql.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0) Khoá idempotency cho ON CONFLICT (order_id, storage_path)
--    Bảng hiện chưa có writer thường xuyên; vẫn kiểm trùng trước khi tạo index
--    để migration không làm sập môi trường đang có dữ liệu bẩn.
-- ---------------------------------------------------------------------------
do $do$
begin
  if exists (
    select 1
      from public.order_files
     group by order_id, storage_path
    having count(*) > 1
  ) then
    raise exception 'order_files có cặp (order_id, storage_path) trùng — dọn tay trước khi tạo unique index';
  end if;

  if not exists (
    select 1 from pg_indexes
     where schemaname = 'public' and indexname = 'ux_order_files_order_path'
  ) then
    execute 'create unique index ux_order_files_order_path
               on public.order_files (order_id, storage_path)';
  end if;
end
$do$;

-- ---------------------------------------------------------------------------
-- 1) Cấp file cho đơn đã thanh toán / đã được admin xác nhận
--    - Nguồn cấp quyền: order_items.fulfillment = 'digital' (admin ghi khi xác
--      nhận tiền) HOẶC orders.payment_status = 'paid'. KHÔNG dùng orders.items
--      vì cột đó do client gửi lên.
--    - Idempotent nhờ unique index ở bước 0.
--    - Trả 0 dòng khi đơn chưa đủ điều kiện (không phải lỗi).
-- ---------------------------------------------------------------------------
create or replace function public.finalize_digital_delivery(
  p_order_id text,
  p_token    text default null
)
returns table (
  id                 uuid,
  order_id           text,
  product_id         text,
  product_name       text,
  storage_path       text,
  license            text,
  file_format        text,
  file_size_bytes    bigint,
  watermark_required boolean,
  created_at         timestamptz
)
language plpgsql
security definer
set search_path = public
as $fn$
#variable_conflict use_column
declare
  v_uid   uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_ready boolean;
begin
  if p_order_id is null or btrim(p_order_id) = '' then
    raise exception 'Thiếu mã đơn hàng.' using errcode = '22023';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found then
    -- Không phân biệt "không tồn tại" với "không có quyền" để tránh dò mã đơn.
    raise exception 'Không có quyền với đơn hàng này.' using errcode = '42501';
  end if;

  -- Chủ đơn / admin-lab / khách có token (token >= 12 ký tự, so khớp tuyệt đối).
  if not (
       public.is_admin_or_lab()
       or (v_uid is not null and v_order.user_id = v_uid)
       or (v_order.user_id is null
           and p_token is not null
           and length(btrim(p_token)) >= 12
           and v_order.secure_access_token = btrim(p_token))
     ) then
    raise exception 'Không có quyền với đơn hàng này.' using errcode = '42501';
  end if;

  select (v_order.payment_status = 'paid')
         or exists (
              select 1
                from public.order_items oi
               where oi.order_id = v_order.id
                 and oi.fulfillment = 'digital'
            )
    into v_ready;

  if not v_ready then
    return;   -- 0 dòng: chưa thanh toán / chưa được admin xác nhận
  end if;

  insert into public.order_files (order_id, product_id, storage_path, license)
  select distinct
         v_order.id,
         da.product_id,
         da.storage_path,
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
           on da.product_id = f.product_id
          and da.storage_path = f.storage_path
   where f.order_id = v_order.id
   order by f.created_at;
end;
$fn$;

revoke all on function public.finalize_digital_delivery(text, text) from public;
revoke all on function public.finalize_digital_delivery(text, text) from anon;
grant execute on function public.finalize_digital_delivery(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Đọc file của chính mình (kèm metadata buyer không đọc trực tiếp được)
--    p_order_id = null  => trả tất cả đơn của người gọi (dùng cho /assets).
--    Vẫn lọc ownership thủ công vì SECURITY DEFINER bỏ qua RLS.
-- ---------------------------------------------------------------------------
create or replace function public.get_my_order_files(p_order_id text default null)
returns table (
  id                 uuid,
  order_id           text,
  product_id         text,
  product_name       text,
  storage_path       text,
  license            text,
  file_format        text,
  file_size_bytes    bigint,
  watermark_required boolean,
  download_limit     int,
  created_at         timestamptz
)
language sql
stable
security definer
set search_path = public
as $fn$
  select f.id, f.order_id, f.product_id, p.name, f.storage_path, f.license,
         coalesce(da.file_format, ''), da.file_size_bytes,
         coalesce(da.watermark_required, true), da.download_limit, f.created_at
    from public.order_files f
    join public.orders o on o.id = f.order_id
    left join public.products p on p.id = f.product_id
    left join public.digital_assets da
           on da.product_id = f.product_id
          and da.storage_path = f.storage_path
   where (public.is_admin_or_lab() or o.user_id = (select auth.uid()))
     and (p_order_id is null or f.order_id = p_order_id)
   order by f.created_at desc;
$fn$;

revoke all on function public.get_my_order_files(text) from public;
revoke all on function public.get_my_order_files(text) from anon;
grant execute on function public.get_my_order_files(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Gắn đơn khách vào tài khoản đang đăng nhập (điều kiện để tải file)
--    Chỉ gắn khi đơn CHƯA có chủ (user_id is null) hoặc đã là chính mình.
--    Token phải >= 12 ký tự và khớp tuyệt đối secure_access_token.
-- ---------------------------------------------------------------------------
create or replace function public.claim_guest_order(p_order_id text, p_token text)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Cần đăng nhập để gắn đơn.' using errcode = '42501';
  end if;

  if p_order_id is null or btrim(p_order_id) = ''
     or p_token is null or length(btrim(p_token)) < 12 then
    raise exception 'Thiếu mã đơn hoặc mã truy cập không hợp lệ.' using errcode = '22023';
  end if;

  update public.orders
     set user_id = v_uid,
         updated_at = now()
   where id = p_order_id
     and secure_access_token = btrim(p_token)
     and (user_id is null or user_id = v_uid);

  return found;
end;
$fn$;

revoke all on function public.claim_guest_order(text, text) from public;
revoke all on function public.claim_guest_order(text, text) from anon;
grant execute on function public.claim_guest_order(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) KHÔNG tạo policy storage mới.
--    Buyer authenticated đã có `vcube_cad_files_order_files_read` (20261010 §8.3):
--      bucket_id = 'cad-files'
--      and exists (order_files f join orders o
--                  where f.storage_path = storage.objects.name
--                    and (o.user_id = auth.uid() or is_admin_or_lab()))
--    Anon KHÔNG có quyền — khách phải claim_guest_order trước.
--    Chỉ kiểm tra policy tồn tại để migration fail sớm nếu môi trường thiếu.
-- ---------------------------------------------------------------------------
do $do$
begin
  if not exists (
    select 1 from pg_policies
     where schemaname = 'storage'
       and tablename = 'objects'
       and policyname = 'vcube_cad_files_order_files_read'
  ) then
    raise exception 'Thiếu policy storage vcube_cad_files_order_files_read — áp lại 20261010 §8.3';
  end if;
end
$do$;

comment on function public.finalize_digital_delivery(text, text) is
  'Cấp file CAD của đơn đã thanh toán/xác nhận vào order_files (idempotent). Chỉ authenticated; nguồn quyền là order_items digital + digital_assets, không dùng orders.items.';
comment on function public.get_my_order_files(text) is
  'Danh sách file của chính người gọi (admin/lab xem tất cả). Trả metadata từ digital_assets để buyer không cần đọc bảng đó.';
comment on function public.claim_guest_order(text, text) is
  'Gắn đơn khách (user_id null) vào tài khoản hiện tại khi secure_access_token khớp. Không đổi dữ liệu khác của đơn.';

-- ===== from docs/security/migration-reconciliation/20261112_baseline_reconciliation.sql =====
-- =============================================================================
-- VCUBE — RECONCILIATION DRAFT 2026-11-12 (chưa đưa vào supabase/migrations)
-- Mục tiêu: tái lập các thay đổi ĐÃ ÁP + function drift trên một DB trắng.
-- ĐIỀU KIỆN TIÊN QUYẾT (chạy trước file này):
--   1) 13 file trong supabase/migrations/ theo thứ tự tên.
--   2) scripts/sql/2026-11-09-order-atomic.sql  (create/confirm/claim RPC + order_items)
--   3) scripts/sql/2026-11-09-digital-delivery.sql (finalize/get_my_order_files gốc)
-- Sau đó chạy file này để áp containment P0-6/P0-2/P0-1/P0-3.
-- KHÔNG áp production khi chưa có DB owner review + staging.
-- Rollback: xem banner #14 ở đầu file (không có script riêng; mọi object idempotent).
-- =============================================================================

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

-- =============================================================================
-- POST-CHECK (chạy sau commit, SELECT-only):
--   select policyname, with_check from pg_policies
--    where schemaname='public' and tablename='orders' and policyname='vcube_orders_guest_insert';
--   select pg_get_functiondef('public.finalize_digital_delivery(text,text)'::regprocedure);
--   select tgname from pg_trigger where tgrelid='public.orders'::regclass and tgname='trg_orders_stage_gate';
--   -- kỳ vọng: guest_insert có 7 điều kiện; finalize paid-only; trigger tồn tại.
-- =============================================================================

-- ===== from docs/security/applied/2026-11-12-b5-product-images.sql =====
-- =============================================================================
-- VCUBE — APPLIED 2026-11-12: B-5 designer upload ảnh listing
-- Bucket: product-images (public read, admin write sẵn có)
-- Rollback: drop policy vcube_product_images_designer_rw
-- =============================================================================

drop policy if exists vcube_product_images_designer_rw on storage.objects;
create policy vcube_product_images_designer_rw on storage.objects
  for all to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ===== from docs/security/applied/2026-11-12-b6-refund.sql =====
-- =============================================================================
-- VCUBE — APPLIED 2026-11-12: B-6 refund/revoke
-- RPC refund_order + order_files.revoked_at + order_refunds + policy filters
-- Rollback: ~/vcube-db-backups/20261112/b6-refund.old.sql
-- =============================================================================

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

-- ===== B-6: refunded => isPaid=false =====
create or replace function public.fn_orders_refund_payment_flag()
returns trigger language plpgsql security definer set search_path = public
as $fn$
begin
  if new.payment_status = 'refunded' then
    new.payment := jsonb_set(coalesce(new.payment, '{}'::jsonb), '{isPaid}', 'false'::jsonb, true);
  end if;
  return new;
end
$fn$;
drop trigger if exists trg_orders_refund_payment on public.orders;
create trigger trg_orders_refund_payment
  before update on public.orders
  for each row execute function public.fn_orders_refund_payment_flag();


-- ===== F0 (2026-11-12): chặn client tự khai giá kênh TỆP SỐ =====
-- Nguồn: docs/security/applied/2026-11-12-f0-digital-price.sql (đã áp DB).
-- Kênh in giữ nguyên hành vi (F3 vì cần quote).
alter table public.orders add column if not exists pricing_source text not null default 'legacy';
comment on column public.orders.pricing_source is
  'server = mọi dòng là tệp số và giá khớp products.price_digital; legacy = kênh in/thiếu dữ liệu (chưa ép giá).';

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
  if exists (select 1 from jsonb_array_elements(new.items) e
              where coalesce(e ->> 'type', '') <> 'digital') then
    return new;
  end if;
  for v_item in select * from jsonb_array_elements(new.items) loop
    select p.price_digital into v_pd from public.products p where p.id = v_item ->> 'productId';
    if v_pd is null or v_pd <= 0 then
      return new;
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
