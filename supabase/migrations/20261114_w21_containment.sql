-- =============================================================================
-- VCUBE — 20261114: W2.1 containment (P0-A mixed price, P0-B sold asset, P0-C column surface, P0-D insert, refund conflict)
-- Nguồn: docs/po/marketplace/W1-SECURITY-REVIEW.md. Idempotent: create or replace / drop if exists.
-- Không sửa #14/#15. Rollback: xem cuối file (chạy tay).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- A1 — fn_orders_digital_price: duyệt MỌI dòng digital kể cả đơn mixed
-- server = toàn bộ là digital & khớp giá; mixed = có digital + dòng khác; legacy = thiếu dữ liệu.
-- -----------------------------------------------------------------------------
create or replace function public.fn_orders_digital_price()
returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_item jsonb; v_pd numeric; v_has_digital boolean := false; v_has_other boolean := false;
begin
  new.pricing_source := 'legacy';
  if jsonb_array_length(coalesce(new.items, '[]'::jsonb)) = 0 then
    return new;
  end if;
  for v_item in select * from jsonb_array_elements(new.items) loop
    if coalesce(v_item ->> 'type', '') <> 'digital' then
      v_has_other := true;   -- kênh in: chưa ép giá (F3)
      continue;
    end if;
    v_has_digital := true;
    select p.price_digital into v_pd from public.products p where p.id = v_item ->> 'productId';
    if v_pd is null or v_pd <= 0 then
      return new;            -- thiếu product/giá ⇒ để legacy, không đoán
    end if;
    if abs(coalesce((v_item ->> 'price')::numeric, 0) - v_pd) > 0.5 then
      raise exception 'Giá tệp số không khớp giá máy chủ.' using errcode = '22023';
    end if;
  end loop;
  if v_has_digital then
    new.pricing_source := case when v_has_other then 'mixed' else 'server' end;
  end if;
  return new;
end $fn$;

comment on column public.orders.pricing_source is
  'server = toàn bộ dòng là tệp số và giá khớp products.price_digital; mixed = có tệp số khớp giá + dòng kênh in; legacy = thiếu dữ liệu (chưa cấp file số).';

-- -----------------------------------------------------------------------------
-- A2 — finalize_digital_delivery: chỉ cấp file khi pricing_source ∈ (server, mixed)
-- Giữ nguyên chữ ký + điều kiện paid/không cancelled; legacy ⇒ 0 dòng (không raise).
-- Chủ tệp: dòng không có designer ⇒ chỉ tệp của admin; dòng có designer ⇒ designer đó phải là
-- chủ thật của sản phẩm và tệp nằm trong thư mục của họ (`oi.designer_id` do client gửi được).
-- -----------------------------------------------------------------------------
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

  -- P0-A: giá chưa do server chốt thì không cấp file (trả 0 dòng để checkout không gãy).
  if v_ready and v_order.pricing_source not in ('server', 'mixed') then
    v_ready := false;
  end if;

  if not v_ready then
    return;
  end if;

  insert into public.order_files (order_id, product_id, storage_path, license)
  select distinct v_order.id, da.product_id, da.storage_path,
         coalesce(nullif(btrim(da.license_type), ''), 'personal')
    from public.order_items oi
    join public.digital_assets da
      on da.product_id = oi.product_id
     and case
           when oi.designer_id is null then
             exists (select 1 from public.user_profiles up
                      where up.id = da.designer_id and up.role = 'admin')
           else
             da.designer_id = oi.designer_id
             and exists (select 1 from public.products p
                          where p.id = oi.product_id and p.designer_id = da.designer_id)
             and (da.storage_path like 'cad/' || da.designer_id || '/%'
                  or da.storage_path like 'digital/' || da.designer_id || '/%')
             and position('..' in da.storage_path) = 0
         end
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

revoke all on function public.finalize_digital_delivery(text, text) from public;
revoke all on function public.finalize_digital_delivery(text, text) from anon;
grant execute on function public.finalize_digital_delivery(text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- B — Storage: tách ALL thành select/insert/update/delete; asset đã bán là BẤT BIẾN
-- Scheme upload HIỆN TẠI của chủ file (`src/backend/integrations/fileStorage.ts`):
-- cad/<uid>/<uuid>/<file> ⇒ 4 policy `vcube_cad_files_cad_owner_*` (bên dưới, sau fn_asset_sold).
-- `digital/<uid>/...` chỉ còn là LEGACY/back-compat cho tệp cũ — giữ 4 policy `*_digital_owner_*`
-- để chủ tệp cũ vẫn đọc/ghi được, nhưng đừng dùng cho upload mới.
-- -----------------------------------------------------------------------------
drop policy if exists vcube_cad_files_digital_owner_rw on storage.objects;
drop policy if exists vcube_cad_files_digital_owner_select on storage.objects;
create policy vcube_cad_files_digital_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'cad-files'
         and (storage.foldername(name))[1] = 'digital'
         and (storage.foldername(name))[2] = (select auth.uid())::text);

drop policy if exists vcube_cad_files_digital_owner_insert on storage.objects;
create policy vcube_cad_files_digital_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cad-files'
              and (storage.foldername(name))[1] = 'digital'
              and (storage.foldername(name))[2] = (select auth.uid())::text);

-- RLS trên order_files che designer ⇒ NOT EXISTS inline luôn TRUE; phải hỏi qua SECURITY DEFINER.
create or replace function public.fn_asset_sold(p_path text)
returns boolean language sql stable security definer set search_path = public
as $fn$
  select exists (select 1 from public.order_files f where f.storage_path = p_path);
$fn$;
revoke all on function public.fn_asset_sold(text) from public;
grant execute on function public.fn_asset_sold(text) to authenticated;

-- Chủ file CAD THẬT: cad/<uid>/<uuid>/<file> (guard `..` + đủ ≥3 cấp như #12). Tách `ALL`
-- (`vcube_cad_files_cad_owner_rw`) thành 4 policy để UPDATE/DELETE mang guard "tệp đã bán".
drop policy if exists vcube_cad_files_cad_owner_rw on storage.objects;
drop policy if exists vcube_cad_files_cad_owner_select on storage.objects;
create policy vcube_cad_files_cad_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'cad-files'
         and (storage.foldername(name))[1] = 'cad'
         and (storage.foldername(name))[2] = (select auth.uid())::text
         and position('..' in name) = 0
         and coalesce(array_length(storage.foldername(name), 1), 0) >= 3);

drop policy if exists vcube_cad_files_cad_owner_insert on storage.objects;
create policy vcube_cad_files_cad_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cad-files'
              and (storage.foldername(name))[1] = 'cad'
              and (storage.foldername(name))[2] = (select auth.uid())::text
              and position('..' in name) = 0
              and coalesce(array_length(storage.foldername(name), 1), 0) >= 3);

-- Có dòng order_files = tệp đã bán ⇒ chủ file không sửa/xoá được nữa.
drop policy if exists vcube_cad_files_cad_owner_update on storage.objects;
create policy vcube_cad_files_cad_owner_update on storage.objects
  for update to authenticated
  using (bucket_id = 'cad-files'
         and (storage.foldername(name))[1] = 'cad'
         and (storage.foldername(name))[2] = (select auth.uid())::text
         and position('..' in name) = 0
         and coalesce(array_length(storage.foldername(name), 1), 0) >= 3
         and not public.fn_asset_sold(name))
  with check (bucket_id = 'cad-files'
              and (storage.foldername(name))[1] = 'cad'
              and (storage.foldername(name))[2] = (select auth.uid())::text
              and position('..' in name) = 0
              and coalesce(array_length(storage.foldername(name), 1), 0) >= 3
              and not public.fn_asset_sold(name));

drop policy if exists vcube_cad_files_cad_owner_delete on storage.objects;
create policy vcube_cad_files_cad_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'cad-files'
         and (storage.foldername(name))[1] = 'cad'
         and (storage.foldername(name))[2] = (select auth.uid())::text
         and position('..' in name) = 0
         and coalesce(array_length(storage.foldername(name), 1), 0) >= 3
         and not public.fn_asset_sold(name));

-- LEGACY/back-compat: tệp số cũ nằm dưới digital/<uid>/... — vẫn cho chủ tệp quản, cùng guard.
-- Có dòng order_files = tệp đã bán ⇒ chủ file không sửa/xoá được nữa.
drop policy if exists vcube_cad_files_digital_owner_update on storage.objects;
create policy vcube_cad_files_digital_owner_update on storage.objects
  for update to authenticated
  using (bucket_id = 'cad-files'
         and (storage.foldername(name))[1] = 'digital'
         and (storage.foldername(name))[2] = (select auth.uid())::text
         and not public.fn_asset_sold(name))
  with check (bucket_id = 'cad-files'
              and (storage.foldername(name))[1] = 'digital'
              and (storage.foldername(name))[2] = (select auth.uid())::text
              and not public.fn_asset_sold(name));

drop policy if exists vcube_cad_files_digital_owner_delete on storage.objects;
create policy vcube_cad_files_digital_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'cad-files'
         and (storage.foldername(name))[1] = 'digital'
         and (storage.foldername(name))[2] = (select auth.uid())::text
         and not public.fn_asset_sold(name));

-- -----------------------------------------------------------------------------
-- C — Giảm bề mặt cột: anon KHÔNG đọc/sửa/xoá orders; vẫn INSERT cho guest.
-- authenticated GIỮ column privilege (tracking/owner cần) — chặn theo DÒNG bằng RLS,
-- chưa test JWT nào trong lần này nên KHÔNG tuyên bố "hết leak".
-- -----------------------------------------------------------------------------
revoke select, update, delete, references on public.orders from anon;
grant insert on public.orders to anon;

-- -----------------------------------------------------------------------------
-- D — Chặn INSERT đơn ở trạng thái đặc quyền (kể cả service_role; seed dùng stage 0/awaiting rồi UPDATE)
-- service_role vẫn bypass UPDATE gate (fn_orders_stage_gate) cho job hợp lệ.
-- -----------------------------------------------------------------------------
create or replace function public.fn_orders_insert_guard()
returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  if coalesce(new.payment_status, '') = 'paid' then
    raise exception 'Không được tạo đơn ở trạng thái đã thanh toán.' using errcode = '42501';
  end if;
  if coalesce(new.status_stage_index, 0) > 0 then
    raise exception 'Không được tạo đơn đã qua nấc sản xuất.' using errcode = '42501';
  end if;
  return new;
end $fn$;

drop trigger if exists trg_orders_insert_guard on public.orders;
create trigger trg_orders_insert_guard
  before insert on public.orders
  for each row execute function public.fn_orders_insert_guard();

-- -----------------------------------------------------------------------------
-- F — DB-3 (C-01): GIÁ SÀN cho đơn do khách khai (chặn đơn 1đ). Không tính lại giá.
-- Chỉ kiểm lúc TẠO đơn (đổi giá niêm yết không làm kẹt đơn cũ); admin/service_role/SQL trực
-- tiếp được miễn. Sàn mỗi dòng có sản phẩm:
--   in  : price_physical × (1 − chiết khấu số lượng lớn nhất) × (1 − giảm gói economy)
--         (khắc/logo/express chỉ làm giá TĂNG; số lượng sửa được trong giỏ nên không theo bậc)
--   số  : price_digital
-- Dòng không khớp sản phẩm nào (báo giá tệp khách tải lên) KHÔNG có nguồn giá phía server ⇒
-- không có sàn theo dòng; chỉ buộc tổng đơn không thấp hơn tổng các dòng đã khai.
-- Ship: 30000 / 300000 là DEFAULT_SALES_RULES của client (dùng khi client chưa tải được cấu hình)
-- ⇒ lấy phương án có lợi cho khách giữa mặc định và cấu hình. Chưa có khuyến mãi nào ⇒ giảm giá
-- hợp lệ = 0. VAT chỉ làm tổng tăng nên không tính vào sàn.
-- -----------------------------------------------------------------------------
create or replace function public.fn_jsonb_num(p jsonb)
returns numeric language sql immutable set search_path = public as $fn$
  select case
    when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric
    when jsonb_typeof(p) = 'string' and btrim(p #>> '{}') ~ '^[0-9]+(\.[0-9]+)?$' then btrim(p #>> '{}')::numeric
  end
$fn$;

create or replace function public.fn_orders_price_floor()
returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_jwt_role text := coalesce((select auth.jwt() ->> 'role'), '');
  v_item jsonb; v_field jsonb; v_price numeric; v_qty numeric; v_list numeric; v_digital boolean;
  v_volume numeric; v_economy numeric; v_fee numeric; v_threshold numeric;
  v_lines numeric := 0; v_print numeric := 0; v_has_print boolean := false; v_min numeric;
begin
  if v_jwt_role = 'service_role' or public.is_admin()
     or (v_jwt_role = '' and coalesce(current_setting('role', true), '') not in ('anon', 'authenticated')) then
    return new;
  end if;

  if jsonb_typeof(new.items) is distinct from 'array' or new.items = '[]'::jsonb then
    raise exception 'Đơn hàng không có dòng sản phẩm.' using errcode = '22023';
  end if;

  select least(100, greatest(0, coalesce(max(public.fn_jsonb_num(tier -> 'discountPercent')), 0)))
    into v_volume
    from public.pricing_configs c
   cross join lateral jsonb_array_elements(
           case when jsonb_typeof(c.config -> 'volumeDiscounts') = 'array'
                then c.config -> 'volumeDiscounts' else '[]'::jsonb end) tier
   where c.is_active;
  select least(100, greatest(0, coalesce(max(public.fn_jsonb_num(c.config -> 'economyDiscountPercent')), 0)))
    into v_economy
    from public.pricing_configs c
   where c.is_active;
  select greatest(0, least(coalesce(min(public.fn_jsonb_num(s.settings -> 'standardShippingFee')), 30000), 30000)),
         least(coalesce(min(public.fn_jsonb_num(s.settings -> 'freeShippingThreshold')), 300000), 300000)
    into v_fee, v_threshold
    from public.site_content s;

  for v_item in select * from jsonb_array_elements(new.items) loop
    if jsonb_typeof(v_item) <> 'object'
       or jsonb_typeof(v_item -> 'price') is distinct from 'number'
       or jsonb_typeof(v_item -> 'quantity') is distinct from 'number' then
      raise exception 'Dòng đơn thiếu giá hoặc số lượng.' using errcode = '22023';
    end if;
    v_price := (v_item ->> 'price')::numeric;
    v_qty := (v_item ->> 'quantity')::numeric;
    if v_price < 0 or v_qty < 1 or v_qty <> trunc(v_qty) then
      raise exception 'Dòng đơn có giá hoặc số lượng không hợp lệ.' using errcode = '22023';
    end if;
    v_digital := coalesce(v_item ->> 'type', '') = 'digital';

    select case when v_digital then p.price_digital else p.price_physical end
      into v_list
      from public.products p
     where p.id = coalesce(nullif(v_item ->> 'productId', ''), v_item ->> 'id');
    if found then
      if coalesce(v_list, 0) <= 0 then
        raise exception 'Sản phẩm không mở bán kênh này. Vui lòng xoá khỏi giỏ.' using errcode = '22023';
      end if;
      if not v_digital then
        v_list := round(v_list * (1 - v_volume / 100) * (1 - v_economy / 100));
      end if;
      if v_price < v_list - 1 then
        raise exception 'Đơn giá thấp hơn giá bán hiện tại. Vui lòng xoá sản phẩm khỏi giỏ rồi thêm lại.'
          using errcode = '22023';
      end if;
    end if;

    v_lines := v_lines + v_price * v_qty;
    if not v_digital then
      v_has_print := true;
      v_print := v_print + v_price * v_qty;
    end if;
  end loop;

  -- Phí ship/giảm giá/thuế khai trên đơn không được âm; chưa có khuyến mãi nên không trừ gì.
  foreach v_field in array array[new.payment -> 'shippingFee', new.payment -> 'discount', new.payment -> 'tax'] loop
    if v_field is not null and jsonb_typeof(v_field) <> 'null'
       and (jsonb_typeof(v_field) <> 'number' or (v_field #>> '{}')::numeric < 0) then
      raise exception 'Phí vận chuyển, giảm giá hoặc thuế không hợp lệ.' using errcode = '22023';
    end if;
  end loop;

  v_min := v_lines + case when v_has_print and v_print < v_threshold then v_fee else 0 end - 1;
  if coalesce(new.shipping_fee, 0) < 0 or new.total_amount < v_min then
    raise exception 'Tổng tiền đơn thấp hơn tiền hàng và phí vận chuyển.' using errcode = '22023';
  end if;
  -- `payment.total` là số admin/khách nhìn thấy (mappers ưu tiên nó hơn total_amount).
  foreach v_field in array array[new.payment -> 'total', new.payment #> '{transferInstructions,amount}'] loop
    if v_field is not null and jsonb_typeof(v_field) <> 'null'
       and (jsonb_typeof(v_field) <> 'number' or (v_field #>> '{}')::numeric < v_min) then
      raise exception 'Số tiền thanh toán thấp hơn tiền hàng và phí vận chuyển.' using errcode = '22023';
    end if;
  end loop;
  return new;
end $fn$;

drop trigger if exists trg_orders_price_floor on public.orders;
create trigger trg_orders_price_floor
  before insert on public.orders
  for each row execute function public.fn_orders_price_floor();

-- -----------------------------------------------------------------------------
-- G — DB-4: xác nhận tiền thủ công trong MỘT transaction (chỉ admin).
-- Công thức chia tiền vẫn ở client (`orderMoney.computeOrderMoney`) và truyền vào `p_items` /
-- `p_snapshot`; hàm này lo tính nguyên tử: khoá dòng đơn, thay dòng tiền, đúng một giao dịch,
-- cấp tệp qua `finalize_digital_delivery` (cùng luật chủ tệp + pricing_source).
-- -----------------------------------------------------------------------------
create or replace function public.confirm_manual_payment(
  p_order_id text,
  p_amount numeric,
  p_method text default null,
  p_note text default null,
  p_items jsonb default '[]'::jsonb,
  p_snapshot jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $fn$
declare
  v_order public.orders%rowtype;
  v_now timestamptz := now();
begin
  if not public.is_admin() then
    raise exception 'Chỉ quản trị viên được xác nhận thanh toán.' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Số tiền xác nhận phải lớn hơn 0.' using errcode = '22023';
  end if;

  -- Khoá dòng đơn: phiên thứ hai chờ ở đây rồi thấy `paid`.
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Không tìm thấy đơn hàng.' using errcode = '22023';
  end if;
  if v_order.payment_status = 'paid' then
    return jsonb_build_object('status', 'already_confirmed');
  end if;
  if v_order.status = 'cancelled' or v_order.payment_status = 'refunded' then
    raise exception 'Đơn đã huỷ hoặc đã hoàn tiền — không xác nhận thanh toán.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_typeof(v_order.items) is distinct from 'array'
     or jsonb_array_length(p_items) <> jsonb_array_length(v_order.items) then
    raise exception 'Dòng tiền không khớp số dòng của đơn — tải lại đơn rồi thử lại.' using errcode = '22023';
  end if;

  -- Đơn chưa paid ⇒ mọi dòng tiền đang có là rác (xác nhận dở, hoặc client gửi lúc tạo đơn).
  delete from public.order_items where order_id = p_order_id;
  insert into public.order_items (
    order_id, product_id, seller_type, fulfillment, quantity, unit_price, line_total,
    workshop_id, designer_id, workshop_commission_percent_snapshot, royalty_percent_snapshot,
    workshop_payout_amount, designer_payout_amount, platform_fee_amount)
  select p_order_id, r.product_id, r.seller_type, r.fulfillment, r.quantity, r.unit_price, r.line_total,
         r.workshop_id, r.designer_id, r.workshop_commission_percent_snapshot, r.royalty_percent_snapshot,
         r.workshop_payout_amount, r.designer_payout_amount, r.platform_fee_amount
    from jsonb_populate_recordset(null::public.order_items, p_items) r;

  -- Lần xác nhận cũ (client nhiều bước) có thể đã ghi giao dịch paid ⇒ không ghi thêm.
  if not exists (select 1 from public.payment_transactions t where t.order_id = p_order_id and t.status = 'paid') then
    insert into public.payment_transactions (id, order_id, transaction_id, amount, payment_gateway, payload, status)
    values (
      'pay_' || p_order_id, p_order_id, 'manual_' || p_order_id, p_amount,
      coalesce(nullif(btrim(p_method), ''), 'manual'),
      jsonb_build_object('source', 'manual_confirmation', 'note', p_note,
                         'actor_id', (select auth.uid()), 'confirmed_at', v_now),
      'paid')
    on conflict (transaction_id) do update
      set amount = excluded.amount, payment_gateway = excluded.payment_gateway,
          payload = excluded.payload, status = 'paid';
  end if;

  update public.orders o set
    payment_status = 'paid',
    payment = coalesce(o.payment, '{}'::jsonb)
              || jsonb_build_object('isPaid', true, 'status', 'paid', 'paidDate', v_now),
    status = case when o.status = 'pending_payment' then 'processing' else o.status end,
    status_stage_index = greatest(coalesce(o.status_stage_index, 0), 1),
    subtotal_amount               = (p_snapshot ->> 'subtotal_amount')::numeric,
    vat_percent_snapshot          = (p_snapshot ->> 'vat_percent_snapshot')::numeric,
    vat_amount                    = (p_snapshot ->> 'vat_amount')::numeric,
    platform_fee_percent_snapshot = (p_snapshot ->> 'platform_fee_percent_snapshot')::numeric,
    platform_fixed_fee_snapshot   = (p_snapshot ->> 'platform_fixed_fee_snapshot')::numeric,
    platform_fee_amount           = (p_snapshot ->> 'platform_fee_amount')::numeric,
    workshop_payout_amount        = (p_snapshot ->> 'workshop_payout_amount')::numeric,
    designer_payout_amount        = (p_snapshot ->> 'designer_payout_amount')::numeric,
    workshop_payout_status = 'unpaid',
    designer_payout_status = 'unpaid',
    updated_at = v_now
   where o.id = p_order_id;

  if exists (select 1 from public.order_items oi where oi.order_id = p_order_id and oi.fulfillment = 'digital') then
    perform public.finalize_digital_delivery(p_order_id, null);
  end if;

  return jsonb_build_object('status', 'confirmed');
end $fn$;

revoke all on function public.confirm_manual_payment(text, numeric, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.confirm_manual_payment(text, numeric, text, text, jsonb, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- E — refund_order: retry idempotent, nhưng amount khác bản ghi cũ ⇒ 23505 (không âm thầm trả)
-- Giữ validate full-only + bắt buộc lý do như #15.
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

  if v_order.payment_status='refunded' then
    select r.id, r.amount into v_id, v_amount
      from public.order_refunds r where r.order_id=p_order_id
     order by r.created_at desc, r.id desc limit 1;
    if v_id is null then raise exception 'Đơn đã hoàn tiền nhưng thiếu bản ghi hoàn tiền.' using errcode='23505'; end if;
    if p_amount is not null and abs(p_amount - v_amount) > 0.5 then
      raise exception 'Yêu cầu hoàn tiền xung đột với bản ghi đã có.' using errcode='23505';
    end if;
    return query select v_id, p_order_id, v_amount,
      (select count(*)::int from public.order_files f where f.order_id=p_order_id and f.revoked_at is not null);
    return;
  end if;

  if v_order.payment_status<>'paid' then raise exception 'Chỉ hoàn tiền đơn đã thanh toán.' using errcode='22023'; end if;

  -- Hoàn một phần chưa hỗ trợ — lệch quá 0.5đ (làm tròn VND) là sai.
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
grant execute on function public.refund_order(text,numeric,text) to service_role;

-- =============================================================================
-- ROLLBACK (chạy tay, KHÔNG tự chạy) — backup definitions:
--   ~/vcube-db-backups/20261114-w21/{fn_orders_digital_price,finalize_digital_delivery,refund_order}.old.sql
--   ~/vcube-db-backups/20261114-w21/{storage_digital_owner_rw.old.sql,orders_grants.old.txt}
--   1) drop policy if exists vcube_cad_files_digital_owner_select on storage.objects;
--      drop policy if exists vcube_cad_files_digital_owner_insert on storage.objects;
--      drop policy if exists vcube_cad_files_digital_owner_update on storage.objects;
--      drop policy if exists vcube_cad_files_digital_owner_delete on storage.objects;
--      \i ~/vcube-db-backups/20261114-w21/storage_digital_owner_rw.old.sql
--      drop policy if exists vcube_cad_files_cad_owner_select on storage.objects;
--      drop policy if exists vcube_cad_files_cad_owner_insert on storage.objects;
--      drop policy if exists vcube_cad_files_cad_owner_update on storage.objects;
--      drop policy if exists vcube_cad_files_cad_owner_delete on storage.objects;
--      \i supabase/migrations/20261013110000_storage_scheme.sql   -- tái tạo cad_owner_rw (FOR ALL)
--   2) \i ~/vcube-db-backups/20261114-w21/fn_orders_digital_price.old.sql
--      \i ~/vcube-db-backups/20261114-w21/finalize_digital_delivery.old.sql
--      \i ~/vcube-db-backups/20261114-w21/refund_order.old.sql
--   3) drop trigger if exists trg_orders_insert_guard on public.orders;
--      drop function if exists public.fn_orders_insert_guard();
--      drop function if exists public.fn_asset_sold(text);
--   4) grant select, update, delete, references on public.orders to anon;   -- khôi phục ACL cũ
--   5) comment on column public.orders.pricing_source is
--        'server = mọi dòng là tệp số và giá khớp products.price_digital; legacy = kênh in/thiếu dữ liệu (chưa ép giá).';
-- =============================================================================

-- =============================================================================
-- 2026-12-14 (UP-1): tệp in khách tải lên — bucket private `print-files`.
-- Path: print/<auth.uid()>/<draft_id>/<uuid>.<ext>, tối đa 50 MB. Không có policy UPDATE
-- (không ghi đè được), không có policy nào cho anon.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('print-files', 'print-files', false, 52428800, null)
on conflict (id) do update set public = false, file_size_limit = 52428800, allowed_mime_types = null;

-- uid chủ thư mục nếu path đúng quy ước, ngược lại null.
create or replace function public.fn_print_path_owner(p_path text)
returns text language sql immutable set search_path = public as $fn$
  select case
    when p_path like 'print/%'
     and p_path ~* '^print/[0-9a-f-]{36}/[a-z0-9_-]+/[a-z0-9_-]+\.(stl|step|stp|3mf|obj|zip)$'
    then split_part(p_path, '/', 2)
  end
$fn$;

-- Tệp đang được một đơn CHƯA KẾT THÚC của chính người gọi tham chiếu ⇒ không được xoá.
create or replace function public.fn_print_file_in_use(p_path text)
returns boolean language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.orders o
     where o.user_id = (select auth.uid())
       and o.status not in ('completed', 'cancelled')
       and o.items @> jsonb_build_array(jsonb_build_object('printFile', jsonb_build_object('path', p_path))))
$fn$;

-- Xưởng Verified được giao đơn đã trả tiền, chưa huỷ. Path phải nằm dưới thư mục của CHỦ ĐƠN:
-- `orders.items` do client gửi nên không được tin path trỏ sang người khác.
create or replace function public.fn_workshop_can_read_upload(p_path text)
returns boolean language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.orders o
      join public.workshop_profiles wp
        on wp.partner_id = o.assigned_workshop_id
       and wp.verified_status = 'Verified'
       and wp.user_id::text = (select auth.uid())::text
     where o.payment_status = 'paid'
       and o.status <> 'cancelled'
       and o.user_id::text = public.fn_print_path_owner(p_path)
       and o.items @> jsonb_build_array(jsonb_build_object('printFile',
             jsonb_build_object('source', 'custom_upload', 'path', p_path))))
$fn$;

-- Xác minh tệp in phía máy chủ. Chỉ đơn đã trả tiền, chưa kết thúc; admin hoặc xưởng được giao.
--   * Dòng catalog: (order_id, product_id, path trong `cad-files`). Tệp phải thuộc đúng chủ sản
--     phẩm: policy digital_assets cho designer tự gắn tệp nên KHÔNG tin riêng product_id.
--   * Dòng khách tải lên: (order_id, NULL, path trong `print-files`). Object phải tồn tại và nằm
--     dưới thư mục của chủ đơn (đơn khách vãng lai không bao giờ xác minh được).
create or replace function public.fn_order_print_files(p_order_ids text[])
returns table (order_id text, product_id text, storage_path text)
language sql stable security definer set search_path = public as $fn$
  with allowed as (
    select o.id, o.user_id,
           case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end as items
      from public.orders o
     where o.id = any (p_order_ids)
       and o.payment_status = 'paid'
       and o.status not in ('completed', 'cancelled')
       and (public.is_admin() or exists (
             select 1 from public.workshop_profiles wp
              where wp.user_id::text = (select auth.uid())::text
                and wp.partner_id = o.assigned_workshop_id
                and wp.verified_status = 'Verified'))
  )
  select a.id, da.product_id, da.storage_path
    from allowed a
   cross join lateral jsonb_array_elements(a.items) it
    join public.products p on p.id = it ->> 'productId'
    join public.digital_assets da on da.product_id = p.id
    join storage.objects so on so.bucket_id = 'cad-files' and so.name = da.storage_path
   where coalesce(it ->> 'type', '') <> 'digital'
     and case
           when p.designer_id is not null then
             da.designer_id = p.designer_id
             and (da.storage_path like 'cad/' || p.designer_id || '/%'
                  or da.storage_path like 'digital/' || p.designer_id || '/%')
           else exists (select 1 from public.user_profiles up
                         where up.id = da.designer_id and up.role = 'admin')
         end
  union
  select a.id, null::text, so.name
    from allowed a
   cross join lateral jsonb_array_elements(a.items) it
    join storage.objects so on so.bucket_id = 'print-files' and so.name = it -> 'printFile' ->> 'path'
   where coalesce(it ->> 'type', '') <> 'digital'
     and it -> 'printFile' ->> 'source' = 'custom_upload'
     and public.fn_print_path_owner(so.name) = a.user_id::text
$fn$;

create or replace function public.fn_workshop_can_read_print_file(p_path text)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.orders o
     cross join lateral public.fn_order_print_files(array[o.id]) f
     where o.assigned_workshop_id = public.current_workshop_partner_id()
       and f.product_id is not null
       and f.storage_path = p_path)
$fn$;

revoke all on function public.fn_order_print_files(text[]) from public, anon;
revoke all on function public.fn_workshop_can_read_print_file(text) from public, anon;
revoke all on function public.fn_print_file_in_use(text) from public, anon;
revoke all on function public.fn_workshop_can_read_upload(text) from public, anon;
grant execute on function public.fn_order_print_files(text[]) to authenticated;
grant execute on function public.fn_workshop_can_read_print_file(text) to authenticated;
grant execute on function public.fn_print_file_in_use(text) to authenticated;
grant execute on function public.fn_workshop_can_read_upload(text) to authenticated;

drop policy if exists vcube_cad_files_workshop_print_read on storage.objects;
create policy vcube_cad_files_workshop_print_read on storage.objects
  for select to authenticated
  using (bucket_id = 'cad-files' and public.fn_workshop_can_read_print_file(name));

drop policy if exists vcube_print_files_owner_insert on storage.objects;
create policy vcube_print_files_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'print-files' and public.fn_print_path_owner(name) = (select auth.uid())::text);

drop policy if exists vcube_print_files_owner_select on storage.objects;
create policy vcube_print_files_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'print-files' and public.fn_print_path_owner(name) = (select auth.uid())::text);

drop policy if exists vcube_print_files_owner_delete on storage.objects;
create policy vcube_print_files_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'print-files'
         and public.fn_print_path_owner(name) = (select auth.uid())::text
         and not public.fn_print_file_in_use(name));

drop policy if exists vcube_print_files_workshop_read on storage.objects;
create policy vcube_print_files_workshop_read on storage.objects
  for select to authenticated
  using (bucket_id = 'print-files' and public.fn_workshop_can_read_upload(name));

drop policy if exists vcube_print_files_admin_read on storage.objects;
create policy vcube_print_files_admin_read on storage.objects
  for select to authenticated
  using (bucket_id = 'print-files' and public.is_admin());

-- ==============================================================================
-- 2026-12-15: yêu cầu thiết kế — mỗi bên chỉ ghi phần của mình
-- ==============================================================================
-- Policy UPDATE chỉ lọc theo HÀNG, nên khách từng tự đổi trạng thái và viết tin "designer" kèm
-- báo giá giả. Tin nhắn là mảng jsonb ⇒ chỉ cho NỐI THÊM, với `sender` đúng phía người gọi
-- (cũng chặn luôn việc ghi đè làm mất tin khi hai bên gửi cùng lúc).
create or replace function public.fn_design_request_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid     uuid := (select auth.uid());
  v_side    text;
  v_allowed text[];
  v_old     jsonb := '[]'::jsonb;
  v_new     jsonb := coalesce(new.messages, '[]'::jsonb);
  v_kept    int;
begin
  if v_uid is null or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pending' or new.designer_id is not null then
      raise exception 'Yêu cầu mới phải ở trạng thái chờ và chưa có nhà thiết kế.' using errcode = '42501';
    end if;
    v_side := 'client';
  else
    if old.designer_id = v_uid then
      v_side := 'designer';
      v_allowed := array['status', 'messages', 'unread', 'updated_at'];
    elsif old.customer_id = v_uid then
      v_side := 'client';
      v_allowed := array['messages', 'unread', 'updated_at'];
    else
      return new;  -- nhận việc qua RPC claim_design_request; UPDATE trực tiếp đã bị RLS chặn
    end if;
    if to_jsonb(new) - v_allowed is distinct from to_jsonb(old) - v_allowed then
      raise exception 'Bạn không được sửa trường này của yêu cầu thiết kế.' using errcode = '42501';
    end if;
    v_old := coalesce(old.messages, '[]'::jsonb);
  end if;

  v_kept := jsonb_array_length(v_old);
  if jsonb_typeof(v_new) <> 'array'
     or jsonb_array_length(v_new) < v_kept
     or exists (select 1 from jsonb_array_elements(v_new) with ordinality m(msg, n)
                 where (m.n <= v_kept and m.msg is distinct from v_old -> (m.n::int - 1))
                    or (m.n > v_kept and (m.msg ->> 'sender' is distinct from v_side
                                          or (v_side = 'client' and m.msg ? 'quote')))) then
    raise exception 'Tin nhắn chỉ được nối thêm dưới tên của chính bạn. Hãy tải lại rồi gửi lại.' using errcode = '42501';
  end if;

  return new;
end
$fn$;

drop trigger if exists trg_design_request_guard on public.custom_design_requests;
create trigger trg_design_request_guard
  before insert or update on public.custom_design_requests
  for each row execute function public.fn_design_request_guard();
