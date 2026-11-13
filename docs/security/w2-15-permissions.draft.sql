-- ==============================================================================
-- VCUBE — W2-A / DRAFT migration #15: gộp các quyền còn thiếu (B-7, B-8, B-10, B-3, C-7)
--
-- ⚠️ TRẠNG THÁI: **DRAFT / BLOCKED_RUNTIME**. KHÔNG nằm trong `supabase/migrations/`,
--    KHÔNG được áp. Mọi kết luận dưới đây là đọc từ source migration #1–#14 + đọc
--    catalog (SELECT-only) trên DB đang chạy; **chưa có lần chạy nào** của file này.
--    RUNTIME TEST = NOT RUN.
--
-- MÔI TRƯỜNG TEST BẮT BUỘC: project/local **disposable** (`supabase db reset` được),
--    KHÔNG áp lên production khi chưa có chữ ký DB owner (W2-D). Preflight §0 phải
--    chạy trước, trên đúng môi trường sẽ áp.
--
-- BASE: chuỗi migration kết thúc ở #14 (`20261112_runtime_reconciliation.sql`).
--    FACT đo trên DB đang chạy (2026-11-12): `public.orders` đang grant
--    SELECT/INSERT/UPDATE/REFERENCES **toàn bảng** cho `anon` + `authenticated`;
--    `public.order_print_files` chưa tồn tại (`to_regclass` = null);
--    bucket `print-files` chưa tồn tại; `order_files.revoked_at` đã có (B-6 đã áp).
--
-- THỨ TỰ ÁP (mỗi khối là 1 transaction riêng ⇒ rollback được từng phần, xem §6):
--    §1 B-7  thu hẹp `digital_owner_rw` (storage `cad-files`)
--    §2 B-8  bỏ grant toàn bảng `orders` cho anon + đường đọc an toàn cho lab
--    §3 B-10 bỏ heuristic `vcube_cad_files_buyer_read`
--    §4 B-3  bucket `print-files` private + bảng `order_print_files` + policy
--    §5 C-7  guest-digital: chặn cấp entitlement cho đơn không có chủ (CHỈ DRAFT,
--            phụ thuộc quyết định PO C-7 — khối bị comment, KHÔNG chạy)
--
-- ⛔ KHÔNG có `for all using (true)`. KHÔNG revoke quyền admin (policy admin giữ nguyên).
-- ⛔ KHÔNG sửa `supabase/migrations/**` trong wave này. §8 liệt kê **đúng** những dòng
--    phải sửa ở migration cũ khi W2-D áp thật — thiếu bước đó thì lần chạy lại
--    `20261010_harden_rls.sql` sẽ **phục hồi** quyền vừa siết (allowlist `v_ok`).
-- ==============================================================================


-- ==============================================================================
-- §0. PREFLIGHT — CHỈ ĐỌC. Chạy trước khi áp; lưu kết quả vào biên bản W2-D.
-- ==============================================================================
-- 0.1 Policy hiện tại (đối chiếu: không được có policy lạ ngoài danh sách dưới)
--   select policyname, cmd, roles::text, qual, with_check from pg_policies
--    where schemaname='storage' and tablename='objects' and bucket... (qual like '%cad-files%');
--   select policyname, cmd, roles::text from pg_policies
--    where schemaname='public' and tablename in ('orders','order_files');
--
-- 0.2 ai đang đọc `orders` bằng cột nào (B-8): phải khớp ma trận §2.2
--   select grantee, privilege_type, count(*) as cols
--     from information_schema.column_privileges
--    where table_schema='public' and table_name='orders'
--    group by 1,2 order by 1,2;
--
-- 0.3 object `cad-files` chỉ còn đọc được nhờ heuristic `orders.items` (B-10).
--     Kỳ vọng 0 trước khi bỏ policy. >0 ⇒ backfill `order_files` trước (§3.5).
--   select count(*) from storage.objects so
--    where so.bucket_id='cad-files'
--      and exists (select 1 from public.orders o
--                   where o.user_id is not null
--                     and o.items::text like '%' || so.name || '%')
--      and not exists (select 1 from public.order_files f where f.storage_path = so.name);
--
-- 0.4 đơn số đã bán mà `storage_path` không còn trong `digital_assets`/`order_files`
--     (B-7 chỉ chặn delete khi có dòng `order_files`; đơn legacy không có dòng ⇒ KHÔNG chặn)
--   select count(*) from public.orders o
--    where o.payment_status='paid' and coalesce(o.items::text,'') like '%digital/%';


-- ==============================================================================
-- §1. B-7 — THU HẸP `vcube_cad_files_digital_owner_rw`
-- ==============================================================================
-- LÝ DO: policy hiện tại là `for all` trên `cad-files` với `digital/<uid>/…` ⇒ designer
--   UPDATE (upload đè cùng path) và DELETE được object **đã bán**. Nội dung file số là
--   thứ khách đã trả tiền; ghi đè sau khi bán = đổi hàng hoá sau khi thu tiền.
-- CÁCH LÀM: tách thành SELECT / INSERT / DELETE, **không tạo policy UPDATE** ⇒ client
--   không thể overwrite (`upsert: true` sẽ fail). Sửa nội dung ⇒ tạo object mới
--   (`digital/<uid>/<tên-version-mới>.<ext>`), đó là "cho phép tạo version mới".
--   DELETE bị chặn khi path đã nằm trong `order_files` của đơn chưa huỷ
--   (đã paid, hoặc đơn đang xử lý). Đơn draft chưa gắn ⇒ vẫn xoá được.
-- GIỮ TÊN `vcube_cad_files_digital_owner_rw` cho policy SELECT: tên này nằm trong
--   allowlist `v_ok` của `20261010_harden_rls.sql` (đổi tên ⇒ harden tạo lại bản `for all`).
--   Hai tên mới PHẢI được thêm vào `v_ok` khi W2-D áp thật — xem §8.1.
-- ROLLBACK: §6.1
-- ==============================================================================
begin;

-- 1.1 Path này đã "bán" chưa? SECURITY DEFINER để policy storage đọc được order_files
--     mà không phụ thuộc RLS của bảng đó. Chỉ trả boolean cho 1 path người gọi đã biết.
create or replace function public.vcube_digital_asset_sold(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select exists (
    select 1
      from public.order_files f
      join public.orders o on o.id = f.order_id
     where f.storage_path = p_name
       and (o.payment_status = 'paid' or o.status <> 'cancelled')
  );
$fn$;

revoke all on function public.vcube_digital_asset_sold(text) from public, anon;
grant execute on function public.vcube_digital_asset_sold(text) to authenticated;

comment on function public.vcube_digital_asset_sold(text) is
  'DRAFT #15: true = object đã gắn đơn chưa huỷ (đã bán/đang xử lý) ⇒ designer KHÔNG được xoá.';

do $do$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'SKIP §1 B-7: storage.objects không tồn tại';
    return;
  end if;

  -- 1.2 SELECT: chủ file đọc/list/ký URL trong digital/<uid>/ của mình.
  execute 'drop policy if exists vcube_cad_files_digital_owner_rw on storage.objects';
  execute $pol$create policy vcube_cad_files_digital_owner_rw on storage.objects
             for select to authenticated
             using (bucket_id = 'cad-files'
                    and (storage.foldername(name))[1] = 'digital'
                    and (storage.foldername(name))[2] = (select auth.uid())::text
                    and position('..' in name) = 0)$pol$;

  -- 1.3 INSERT: chỉ path mới dưới digital/<uid>/ — không UPDATE ⇒ không đè object cũ.
  execute 'drop policy if exists vcube_cad_files_digital_owner_insert on storage.objects';
  execute $pol$create policy vcube_cad_files_digital_owner_insert on storage.objects
             for insert to authenticated
             with check (bucket_id = 'cad-files'
                    and (storage.foldername(name))[1] = 'digital'
                    and (storage.foldername(name))[2] = (select auth.uid())::text
                    and position('..' in name) = 0)$pol$;

  -- 1.4 DELETE: chặn khi path đã gắn đơn chưa huỷ.
  execute 'drop policy if exists vcube_cad_files_digital_owner_delete on storage.objects';
  execute $pol$create policy vcube_cad_files_digital_owner_delete on storage.objects
             for delete to authenticated
             using (bucket_id = 'cad-files'
                    and (storage.foldername(name))[1] = 'digital'
                    and (storage.foldername(name))[2] = (select auth.uid())::text
                    and position('..' in name) = 0
                    and not public.vcube_digital_asset_sold(name))$pol$;

  -- 1.5 Dọn policy UPDATE nếu có ai tạo tay trước đây (không có trong allowlist ⇒ chỉ là rác).
  execute 'drop policy if exists vcube_cad_files_digital_owner_update on storage.objects';

  raise notice 'OK §1 B-7: digital/<uid>/ = select+insert+delete (delete chặn path đã bán), KHÔNG update';
end
$do$;

commit;


-- ==============================================================================
-- §2. B-8 — BỎ GRANT TOÀN BẢNG `orders` CHO ANON + ĐƯỜNG ĐỌC AN TOÀN CHO LAB
-- ==============================================================================
-- FACT (catalog 2026-11-12): `anon` và `authenticated` đều đang có
--   SELECT/INSERT/UPDATE/REFERENCES trên **mọi cột** của `public.orders`, gồm
--   `secure_access_token`, `payment` (JSON), `shipping_address`, `customer_email`,
--   `quote_token`, `*_payout_*`. RLS chặn **dòng**, không chặn **cột** ⇒ xưởng được gán
--   vẫn đọc được token/PII/doanh thu của đơn mình phụ trách.
-- GIỚI HẠN KỸ THUẬT PHẢI NÓI RÕ: lab/buyer/designer/admin đều là **cùng một** role
--   Postgres `authenticated`; `user_profiles.role` chỉ là dữ liệu trong bảng. Vì vậy
--   KHÔNG thể "revoke cột chỉ cho role lab" bằng GRANT/REVOKE, và KHÔNG thể tạo role
--   Postgres riêng cho lab (mọi policy hiện tại đều `to authenticated` ⇒ role mới thấy
--   0 dòng; đổi hết policy + Auth Hook = thay đổi lớn, ngoài wave này).
-- ⇒ Khối này làm 2 việc **an toàn, không phá app hiện tại**:
--   (2a) thu hồi grant thừa của `anon` (anon không có policy đọc `orders` ⇒ 0 dòng;
--        chỉ giữ INSERT cho guest checkout + trigger/policy guest hiện có);
--   (2b) tạo view `v_lab_orders` chỉ phơi cột xưởng CẦN để vận hành đơn in.
--   (2c) phần revoke cột trên `authenticated` = **BLOCKED_RUNTIME**: chỉ bật sau khi app
--        đọc `orders` bằng danh sách cột tường minh + admin đọc cột nhạy cảm qua RPC.
--        Hiện `database.ts` còn `select('*')` (2 chỗ) và mapper cần `secure_access_token`
--        ⇒ revoke hôm nay sẽ làm gãy buyer/admin. Điều kiện bật ghi ở §2.3.
-- CỘT LAB CẦN (đo từ `src/backend/services/workshop/queue.ts:21` + UI hàng đợi):
--   id, order_number, date, estimated_delivery, status, status_stage_index,
--   layer_progress, items, assigned_workshop_id, assigned_printer_id,
--   customer_name, customer_phone, shipping_address, carrier, payment_status,
--   notes, created_at, updated_at.
--   KHÔNG cần: customer_email, secure_access_token, quote_token, payment,
--   idempotency_key, total_amount/subtotal/vat/fee, workshop/designer payout*.
-- ROLLBACK: §6.2
-- ==============================================================================
begin;

-- 2.1 anon: bỏ mọi grant đọc/ghi trên `orders` trừ INSERT (guest checkout).
--     `references` không cần cho FK; `update/delete` không có policy nào cho anon.
revoke select, update, delete, references, truncate on public.orders from anon;
grant insert on public.orders to anon;

comment on table public.orders is
  'anon: CHỈ insert (guest checkout). Đọc đơn guest đi qua RPC get_order_by_guest_token. DRAFT #15 §2.';

-- 2.2 View đọc an toàn cho lab. `security_invoker` mặc định false ⇒ view chạy bằng
--     quyền owner và BỎ QUA RLS của `orders`; vì vậy điều kiện `assigned_workshop_id =
--     current_workshop_partner_id()` là **cổng duy nhất** — không được nới thành `true`.
--     `security_barrier` để không bị đẩy điều kiện qua view.
create or replace view public.v_lab_orders
with (security_barrier = true) as
select o.id,
       o.order_number,
       o.date,
       o.estimated_delivery,
       o.status,
       o.status_stage_index,
       o.layer_progress,
       o.items,
       o.assigned_workshop_id,
       o.assigned_printer_id,
       o.customer_name,
       o.customer_phone,
       o.shipping_address,
       o.carrier,
       o.payment_status,
       o.notes,
       o.created_at,
       o.updated_at
  from public.orders o
 where o.assigned_workshop_id is not null
   and o.assigned_workshop_id = public.current_workshop_partner_id();

revoke all on public.v_lab_orders from public, anon;
grant select on public.v_lab_orders to authenticated;

comment on view public.v_lab_orders is
  'DRAFT #15 §2: cột xưởng cần để vận hành đơn in. Bỏ secure_access_token/email/payment/payout. Lọc theo current_workshop_partner_id().';

commit;

-- 2.3 (CHƯA CHẠY — điều kiện bật) Revoke cột trên `authenticated`:
--   BẬT KHI VÀ CHỈ KHI:
--     (a) mọi truy vấn `from('orders')` trong `src/` dùng danh sách cột tường minh
--         (không còn `select('*')`), kể cả `getOrders`/`getOrderById`;
--     (b) admin đọc `secure_access_token`/`payment`/`payout*` qua RPC SECURITY DEFINER
--         (`admin_get_order(text)`) chứ không qua PostgREST trực tiếp;
--     (c) guest checkout đã kiểm tra không cần `return=representation` trên INSERT.
--   SQL:
--     begin;
--       revoke select on public.orders from authenticated;
--       grant select (id, order_number, user_id, date, estimated_delivery, status,
--                     status_stage_index, layer_progress, customer_name, customer_phone,
--                     customer_type, items, shipping_address, carrier, notes,
--                     assigned_workshop_id, assigned_printer_id, payment_status,
--                     total_amount, shipping_fee, created_at, updated_at)
--         on public.orders to authenticated;
--       -- KHÔNG grant: secure_access_token, customer_email, quote_token, payment,
--       --             idempotency_key, subtotal_amount, vat_*, *_snapshot,
--       --             platform_fee_amount, *_payout_*
--     commit;
--   ROLLBACK: grant select on public.orders to authenticated;
--   RỦI RO: PostgREST trả 42501 cho `select=*`; đây là hành vi mong muốn (fail-closed)
--          nhưng làm gãy UI chưa chuyển xong ⇒ bắt buộc (a)+(b) trước.


-- ==============================================================================
-- §3. B-10 — BỎ HEURISTIC `vcube_cad_files_buyer_read`
-- ==============================================================================
-- LÝ DO: policy này mở quyền đọc object `cad-files` khi **chuỗi tên object** xuất hiện
--   trong `orders.items::text` của người gọi. `orders.items` do client gửi (kể cả anon)
--   ⇒ tự tạo đơn chứa tên object của người khác = đọc được file đó. Đây là heuristic
--   tạm cho đơn mua trước khi có bảng `order_files` (xem runbook §6.5).
-- CÁCH LÀM: chỉ drop khi **không còn object nào** chỉ đọc được nhờ heuristic (§0.3 = 0).
--   Còn >0 ⇒ giữ policy + RAISE NOTICE (không phá quyền tải của khách cũ) và backfill
--   `order_files` trước (§3.5). Đây là điều kiện dữ liệu, không phải điều kiện code.
--   Đường đọc chính thức còn lại: `vcube_cad_files_order_files_read` (join order_files).
-- ROLLBACK: §6.3. Sau khi bỏ, PHẢI xoá tên khỏi `v_ok` (§8.2) nếu không harden tái tạo.
-- ==============================================================================
begin;

do $do$
declare
  v_orphan bigint := 0;
begin
  if to_regclass('storage.objects') is null then
    raise notice 'SKIP §3 B-10: storage.objects không tồn tại';
    return;
  end if;

  select count(*) into v_orphan
    from storage.objects so
   where so.bucket_id = 'cad-files'
     and exists (select 1 from public.orders o
                  where o.user_id is not null
                    and o.items::text like '%' || so.name || '%')
     and not exists (select 1 from public.order_files f where f.storage_path = so.name);

  if v_orphan > 0 then
    raise notice 'GIỮ §3 B-10: còn % object chỉ đọc được nhờ heuristic orders.items — backfill order_files trước', v_orphan;
    return;
  end if;

  execute 'drop policy if exists vcube_cad_files_buyer_read on storage.objects';
  raise notice 'OK §3 B-10: đã bỏ heuristic vcube_cad_files_buyer_read (0 object mồ côi)';
end
$do$;

commit;

-- 3.5 Backfill trước khi bỏ heuristic (CHỈ chạy khi §0.3 > 0; KHÔNG chạy mù):
--   insert into public.order_files (order_id, product_id, storage_path, license)
--   select distinct o.id, null, so.name, 'personal'
--     from public.orders o
--     join storage.objects so
--       on so.bucket_id = 'cad-files'
--      and o.items::text like '%' || so.name || '%'
--    where o.user_id is not null
--   on conflict do nothing;
--   ⚠️ `on conflict do nothing` cần unique constraint; nếu bảng chưa có, dùng
--      `where not exists (select 1 from public.order_files f where f.order_id=o.id and f.storage_path=so.name)`.
--   ⚠️ Chỉ liên kết khi owner đơn trùng `digital/<uid>` hoặc path có bằng chứng server-side;
--      nếu không, dòng backfill có thể cấp quyền sai. DB owner quyết từng lô.


-- ==============================================================================
-- §4. B-3 — BUCKET `print-files` (private) + `order_print_files` + policy theo job
-- ==============================================================================
-- LÝ DO: file IN không được nằm chung `cad-files` (file BÁN). Quyền đọc file in phải dựa
--   trên **liên kết do server ghi**, không dựa `orders.items` (client khai) — nếu không,
--   người biết path tự tạo đơn để xưởng/người khác đọc.
-- PATH CHUẨN: `print/<owner_uid>/<draft_id>/<uuid>.<ext>` (đúng 3 cấp).
-- NGUỒN CHUẨN DUY NHẤT: sau khi file này được duyệt, §1–§7 của
--   `docs/security/print-files-storage-policy.draft.sql` **không được áp riêng** (sẽ tạo
--   2 định nghĩa khác nhau của cùng bảng/policy). §8 của file đó (P0-3 containment trên
--   `order_files`/`cad-files`) vẫn độc lập và vẫn cần.
-- FAIL-CLOSED: `verified_at is null` ⇒ xưởng không đọc metadata, không ký được URL
--   (chưa có job verify ⇒ cổng in đóng — đúng chủ đích, không phải bug).
-- ROLLBACK: §6.4
-- ==============================================================================
begin;

-- 4.1 Bucket private. `file_size_limit` 250 MiB là ĐỀ XUẤT (PO chưa chốt theo gói).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'print-files', 'print-files', false, 262144000,
  array['model/stl','application/sla','model/step','application/step','model/3mf',
        'application/vnd.ms-package.3dmanufacturing-3dmodel+xml','model/obj','text/plain',
        'application/zip','application/x-zip-compressed','application/octet-stream']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 4.2 Bảng liên kết (bảng thứ 33 trong chuỗi). CHỈ service_role/RPC ghi.
create table if not exists public.order_print_files (
  id             uuid primary key default gen_random_uuid(),
  order_id       text not null references public.orders(id) on delete cascade,
  item_id        text not null,
  version        int  not null default 1 check (version > 0),
  source         text not null default 'custom_upload'
                 check (source in ('custom_upload','catalog_product')),
  product_id     text,
  bucket_id      text not null default 'print-files'
                 check (bucket_id = 'print-files'),
  storage_path   text not null check (storage_path like 'print/%'),
  owner_uid      uuid references auth.users(id) on delete set null,
  file_ext       text not null check (lower(file_ext) in ('stl','step','stp','3mf','obj','zip')),
  size_bytes     bigint check (size_bytes is null or size_bytes > 0),
  checksum       text,
  object_version text,
  verified_at    timestamptz,
  verified_by    text check (verified_by is null or verified_by in ('server','backfill')),
  created_at     timestamptz not null default now(),
  constraint order_print_files_same_order_item_path unique (order_id, item_id, storage_path),
  constraint order_print_files_catalog_needs_product check (
    source <> 'catalog_product' or product_id is not null
  )
);

create index if not exists idx_order_print_files_order on public.order_print_files(order_id);
create index if not exists idx_order_print_files_item  on public.order_print_files(order_id, item_id);
create index if not exists idx_order_print_files_path  on public.order_print_files(storage_path);
create index if not exists idx_order_print_files_owner on public.order_print_files(owner_uid);

comment on table public.order_print_files is
  'DRAFT #15 §4: liên kết bất biến đơn ↔ object print-files. Nguồn quyền DUY NHẤT cho policy storage; đọc orders.items không tính.';
comment on column public.order_print_files.verified_at is
  'Chỉ server set sau khi list/get metadata + đối chiếu checksum. Client khai verifiedAt KHÔNG được dùng.';

-- 4.3 Bất biến: order/item/path/owner/ext/source/version không đổi sau khi ghi.
--     UPDATE chỉ được điền checksum (NULL → giá trị), verified_at/by, object_version, size_bytes.
create or replace function public.fn_order_print_files_immutable()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if new.order_id      is distinct from old.order_id
     or new.item_id       is distinct from old.item_id
     or new.bucket_id     is distinct from old.bucket_id
     or new.storage_path  is distinct from old.storage_path
     or new.owner_uid     is distinct from old.owner_uid
     or new.file_ext      is distinct from old.file_ext
     or new.source        is distinct from old.source
     or new.product_id    is distinct from old.product_id
     or new.version       is distinct from old.version
     or (old.checksum is not null and new.checksum is distinct from old.checksum)
  then
    raise exception 'VCUBE: order_print_files bất biến (chỉ cập nhật verified_at/verified_by/object_version/size_bytes/checksum lần đầu)'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$fn$;

drop trigger if exists trg_order_print_files_immutable on public.order_print_files;
create trigger trg_order_print_files_immutable
  before update on public.order_print_files
  for each row execute function public.fn_order_print_files_immutable();

-- 4.4 Quyền bảng: mặc định Supabase grant ALL cho anon/authenticated ⇒ phải revoke.
alter table public.order_print_files enable row level security;
revoke all on public.order_print_files from public, anon, authenticated;
grant select on public.order_print_files to authenticated;

-- 4.5 Đọc metadata: admin, chủ đơn, xưởng được gán (chỉ dòng đã verify + đơn chưa huỷ).
drop policy if exists vcube_order_print_files_read on public.order_print_files;
create policy vcube_order_print_files_read on public.order_print_files
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
       where o.id = order_print_files.order_id
         and o.user_id::text = (select auth.uid())::text
    )
    or exists (
      select 1 from public.orders o
       where o.id = order_print_files.order_id
         and o.assigned_workshop_id is not null
         and o.assigned_workshop_id = public.current_workshop_partner_id()
         and o.status <> 'cancelled'
         and order_print_files.verified_at is not null
    )
  );
-- KHÔNG policy INSERT/UPDATE/DELETE cho authenticated: người dùng không được tự khai
-- "đơn này dùng file này". Writer duy nhất = service_role/RPC.

-- 4.6 Helper cho policy storage (definer, chỉ trả boolean cho 1 path caller đã biết).
create or replace function public.vcube_print_file_linked_to_active_order(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select (storage.foldername(p_name))[2] = (select auth.uid())::text
     and exists (
       select 1
         from public.order_print_files f
         join public.orders o on o.id = f.order_id
        where f.storage_path = p_name
          and f.owner_uid::text = (select auth.uid())::text
          and o.status not in ('completed','cancelled')
     );
$fn$;

create or replace function public.vcube_print_file_assigned_to_me(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $fn$
  select exists (
    select 1
      from public.order_print_files f
      join public.orders o on o.id = f.order_id
     where f.storage_path = p_name
       and f.bucket_id = 'print-files'
       and f.verified_at is not null
       and o.assigned_workshop_id is not null
       and o.assigned_workshop_id = public.current_workshop_partner_id()
       and o.status <> 'cancelled'
  );
$fn$;

revoke all on function public.vcube_print_file_linked_to_active_order(text) from public, anon;
revoke all on function public.vcube_print_file_assigned_to_me(text) from public, anon;
grant execute on function public.vcube_print_file_linked_to_active_order(text) to authenticated;
grant execute on function public.vcube_print_file_assigned_to_me(text) to authenticated;

-- 4.7 Storage policies bucket `print-files`.
do $do$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'SKIP §4.7: storage.objects không tồn tại';
    return;
  end if;

  execute 'drop policy if exists vcube_print_files_owner_insert on storage.objects';
  execute $pol$create policy vcube_print_files_owner_insert on storage.objects
             for insert to authenticated
             with check (bucket_id = 'print-files'
               and (storage.foldername(name))[1] = 'print'
               and (storage.foldername(name))[2] = (select auth.uid())::text
               and coalesce(array_length(storage.foldername(name), 1), 0) = 3
               and position('..' in name) = 0
               and name ~* '^print/[0-9a-f-]{36}/[a-z0-9_-]{4,80}/[a-z0-9._-]{1,120}\.(stl|step|stp|3mf|obj|zip)$'
               and case lower(substring(name from '\.([a-z0-9]+)$'))
                     when 'stl'  then coalesce(metadata->>'mimetype','') in ('model/stl','application/sla')
                     when 'step' then coalesce(metadata->>'mimetype','') in ('model/step','application/step')
                     when 'stp'  then coalesce(metadata->>'mimetype','') in ('model/step','application/step')
                     when '3mf'  then coalesce(metadata->>'mimetype','') in ('model/3mf','application/vnd.ms-package.3dmanufacturing-3dmodel+xml')
                     when 'obj'  then coalesce(metadata->>'mimetype','') in ('model/obj','text/plain')
                     when 'zip'  then coalesce(metadata->>'mimetype','') in ('application/zip','application/x-zip-compressed','application/octet-stream')
                     else false end
               and coalesce(metadata->>'size','') ~ '^[0-9]+$'
               and (metadata->>'size')::bigint between 1 and 262144000)$pol$;

  execute 'drop policy if exists vcube_print_files_owner_select on storage.objects';
  execute $pol$create policy vcube_print_files_owner_select on storage.objects
             for select to authenticated
             using (bucket_id = 'print-files'
               and (storage.foldername(name))[1] = 'print'
               and (storage.foldername(name))[2] = (select auth.uid())::text
               and coalesce(array_length(storage.foldername(name), 1), 0) = 3
               and position('..' in name) = 0)$pol$;

  execute 'drop policy if exists vcube_print_files_owner_delete on storage.objects';
  execute $pol$create policy vcube_print_files_owner_delete on storage.objects
             for delete to authenticated
             using (bucket_id = 'print-files'
               and (storage.foldername(name))[1] = 'print'
               and (storage.foldername(name))[2] = (select auth.uid())::text
               and coalesce(array_length(storage.foldername(name), 1), 0) = 3
               and position('..' in name) = 0
               and not public.vcube_print_file_linked_to_active_order(name))$pol$;

  -- KHÔNG policy UPDATE: object in là bất biến với client (upload lại = uuid mới).
  execute 'drop policy if exists vcube_print_files_owner_update on storage.objects';

  execute 'drop policy if exists vcube_print_files_admin_read on storage.objects';
  execute $pol$create policy vcube_print_files_admin_read on storage.objects
             for select to authenticated
             using (bucket_id = 'print-files' and public.is_admin())$pol$;

  execute 'drop policy if exists vcube_print_files_admin_insert on storage.objects';
  execute $pol$create policy vcube_print_files_admin_insert on storage.objects
             for insert to authenticated
             with check (bucket_id = 'print-files' and public.is_admin()
               and (storage.foldername(name))[1] = 'print'
               and position('..' in name) = 0)$pol$;

  execute 'drop policy if exists vcube_print_files_admin_delete on storage.objects';
  execute $pol$create policy vcube_print_files_admin_delete on storage.objects
             for delete to authenticated
             using (bucket_id = 'print-files' and public.is_admin()
               and (storage.foldername(name))[1] = 'print'
               and position('..' in name) = 0)$pol$;

  execute 'drop policy if exists vcube_print_files_assigned_workshop_read on storage.objects';
  execute $pol$create policy vcube_print_files_assigned_workshop_read on storage.objects
             for select to authenticated
             using (bucket_id = 'print-files'
               and (storage.foldername(name))[1] = 'print'
               and position('..' in name) = 0
               and public.vcube_print_file_assigned_to_me(name))$pol$;

  raise notice 'OK §4 B-3: print-files private + owner insert/select/delete + admin + lab assigned (verified only)';
end
$do$;

commit;


-- ==============================================================================
-- §5. C-7 — GUEST DIGITAL: KHÔNG TỰ CẤP ENTITLEMENT (CHỈ DRAFT — KHỐI BỊ TẮT)
-- ==============================================================================
-- PHỤ THUỘC QUYẾT ĐỊNH PO: `C-7 = guest digital login-before-pay` **CHƯA chốt**
--   (W2-TASK-BOARD §1.3). Khối này hiện thực hoá mặc định đó ⇒ **KHÔNG chạy** khi chưa có
--   quyết định + app đổi hành vi, vì nó sẽ chặn luồng guest-digital đang demo:
--   `CheckoutView.tsx:279` vẫn gọi `finalizeOrderDelivery` cho khách chưa đăng nhập.
--
-- HIỆN TRẠNG ĐÃ ĐO (FACT):
--   * `finalize_digital_delivery(text,text)` KHÔNG grant cho `anon` (chỉ authenticated +
--     service_role) ⇒ guest không tự gọi được. anon cũng không có policy UPDATE `orders`.
--   * Lỗ thật: admin xác nhận tiền cho đơn guest (`user_id is null`) ⇒ definer ghi
--     `order_files` ⇒ "quyền tải" tồn tại nhưng KHÔNG có chủ thể nhận ⇒ mở đường
--     "ai có token thì tải", và sau này `claim_guest_order` biến token thành entitlement.
-- CÁCH LÀM TỐI THIỂU (một cổng, không sửa body `finalize`): trigger chặn MỌI insert
--   `order_files` khi đơn đã paid mà `user_id is null` — chặn cả definer lẫn service_role
--   (trigger không bị RLS bỏ qua), nên không phụ thuộc việc sửa đúng hàm nào.
-- ĐIỀU KIỆN BẬT: (1) PO chốt C-7; (2) CheckoutView bắt đăng nhập khi giỏ có dòng số;
--   (3) §0 đếm = 0 đơn guest digital đã paid (nếu >0 ⇒ phải xử lý riêng từng đơn).
-- ROLLBACK: drop trigger + drop function (xem cuối khối).
--
-- ⛔ KHỐI DƯỚI ĐÂY LÀ VĂN BẢN CHỜ DUYỆT — KHÔNG ĐƯỢC UNCOMMENT KHI CHƯA CÓ CHỮ KÝ.
/*
create or replace function public.fn_guest_digital_entitlement_blocked()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_user  uuid;
  v_paid  boolean;
begin
  select o.user_id, (o.payment_status = 'paid')
    into v_user, v_paid
    from public.orders o
   where o.id = new.order_id;

  if v_paid and v_user is null then
    raise exception 'VCUBE C-7: đơn không có chủ (guest) không được cấp tệp số — yêu cầu đăng nhập trước khi trả tiền'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$fn$;

drop trigger if exists trg_guest_digital_entitlement_blocked on public.order_files;
create trigger trg_guest_digital_entitlement_blocked
  before insert on public.order_files
  for each row execute function public.fn_guest_digital_entitlement_blocked();
*/
-- Chạy trong 1 transaction (begin … commit) khi được duyệt.
-- ROLLBACK §5:
--   drop trigger if exists trg_guest_digital_entitlement_blocked on public.order_files;
--   drop function if exists public.fn_guest_digital_entitlement_blocked();
--
-- PHƯƠNG ÁN THAY THẾ (nếu PO chọn "guest digital ĐƯỢC phép"): giữ trigger nhưng đổi
--   điều kiện thành "sinh `download_claim` một-lần, hết hạn, gắn order_id+token hash"
--   — cần bảng mới + RPC claim; KHÔNG dùng `orders.secure_access_token` làm entitlement
--   (token đó dùng để TRA CỨU đơn, ai có mã đơn + token đều đọc được).


-- ==============================================================================
-- §6. ROLLBACK TỪNG PHẦN (chạy độc lập, đúng thứ tự ngược với lúc áp)
-- ==============================================================================
-- 6.1 ROLLBACK §1 (B-7): trả lại policy `for all` như #3/#12
--   begin;
--     drop policy if exists vcube_cad_files_digital_owner_insert on storage.objects;
--     drop policy if exists vcube_cad_files_digital_owner_delete on storage.objects;
--     drop policy if exists vcube_cad_files_digital_owner_rw     on storage.objects;
--     create policy vcube_cad_files_digital_owner_rw on storage.objects
--       for all to authenticated
--       using (bucket_id='cad-files'
--              and (storage.foldername(name))[1]='digital'
--              and (storage.foldername(name))[2]=(select auth.uid())::text)
--       with check (bucket_id='cad-files'
--              and (storage.foldername(name))[1]='digital'
--              and (storage.foldername(name))[2]=(select auth.uid())::text);
--     drop function if exists public.vcube_digital_asset_sold(text);
--   commit;
--   ⚠️ Rollback này MỞ LẠI việc ghi đè/xoá file đã bán — chỉ dùng khi §1 chặn nhầm.
--
-- 6.2 ROLLBACK §2 (B-8)
--   begin;
--     drop view if exists public.v_lab_orders;
--     grant select, update, delete, references on public.orders to anon;
--   commit;
--
-- 6.3 ROLLBACK §3 (B-10): tái tạo heuristic (đúng nguyên văn #3)
--   begin;
--     drop policy if exists vcube_cad_files_buyer_read on storage.objects;
--     create policy vcube_cad_files_buyer_read on storage.objects
--       for select to authenticated
--       using (bucket_id='cad-files' and exists (
--         select 1 from public.orders o
--          where o.user_id::text = (select auth.uid())::text
--            and o.items::text like '%' || storage.objects.name || '%'));
--   commit;
--   ⚠️ Mở lại đường đọc file người khác nếu đoán được tên object.
--
-- 6.4 ROLLBACK §4 (B-3)
--   begin;
--     drop policy if exists vcube_print_files_owner_insert            on storage.objects;
--     drop policy if exists vcube_print_files_owner_select            on storage.objects;
--     drop policy if exists vcube_print_files_owner_delete            on storage.objects;
--     drop policy if exists vcube_print_files_admin_read              on storage.objects;
--     drop policy if exists vcube_print_files_admin_insert            on storage.objects;
--     drop policy if exists vcube_print_files_admin_delete            on storage.objects;
--     drop policy if exists vcube_print_files_assigned_workshop_read  on storage.objects;
--     drop policy if exists vcube_order_print_files_read on public.order_print_files;
--     drop trigger if exists trg_order_print_files_immutable on public.order_print_files;
--     drop function if exists public.fn_order_print_files_immutable();
--     drop function if exists public.vcube_print_file_linked_to_active_order(text);
--     drop function if exists public.vcube_print_file_assigned_to_me(text);
--     drop table if exists public.order_print_files;
--     update storage.buckets set public = false where id = 'print-files';
--   commit;
--   ⚠️ KHÔNG `delete from storage.buckets` khi còn object (rác/Storage lỗi).
--
-- 6.5 Thứ tự rollback tổng: §5 → §4 → §3 → §2 → §1 (mới nhất trước).


-- ==============================================================================
-- §7. TEST MATRIX — LOCAL DISPOSABLE. Negative phải DENY (0 dòng hoặc 42501).
-- ==============================================================================
-- B-7 (storage cad-files, designer A):
--   N1. A upload `digital/<A>/x_v1.stl` ⇒ OK (INSERT).
--   N2. A upload đè **cùng path** (`upsert: true`) ⇒ 403/0 (không policy UPDATE).
--   N3. Admin xác nhận paid cho đơn có `order_files.storage_path = digital/<A>/x_v1.stl`.
--       A delete object đó ⇒ 0 dòng (bị `vcube_digital_asset_sold`).
--   N4. A upload `digital/<A>/x_v2.stl` ⇒ OK (version mới được phép).
--   N5. A delete `digital/<A>/draft_chua_ban.stl` ⇒ OK.
--   N6. Designer B đọc/xoá `digital/<A>/…` ⇒ 0 dòng.
-- B-8 (orders):
--   N7. anon `select * from public.orders` ⇒ 0 dòng / 42501 (grant đã thu hồi).
--   N8. anon INSERT đơn guest (đủ token + items) ⇒ OK; `Prefer: return=representation`
--       ⇒ 401/42501 (chấp nhận: app không dùng representation).
--   P1. JWT labA (đơn được gán) `select * from public.v_lab_orders` ⇒ thấy đơn của mình,
--       KHÔNG có cột `secure_access_token`/`customer_email`/`payment`.
--   N9. JWT labA select view ⇒ 0 dòng đơn của labB.
--   P2. JWT admin mở `/admin` đọc `orders.select('*')` ⇒ vẫn OK (chưa revoke cột).
--   N10. anon gọi `get_order_by_guest_token` sai token ⇒ 0 dòng.
-- B-10:
--   P3. buyerA (có dòng `order_files`) ký URL file đã mua ⇒ OK.
--   N11. buyerA tự tạo đơn chứa **tên object** của buyerB ⇒ ký URL ⇒ 403.
-- B-3:
--   P4. labA (đơn gán, `verified_at is not null`) đọc metadata + ký URL `print/…` ⇒ OK.
--   N12. cùng đơn nhưng `verified_at is null` ⇒ 0 dòng / không ký được.
--   N13. labB ký URL file của đơn labA ⇒ 403/400.
--   N14. authenticated INSERT `order_print_files` ⇒ 42501 (chỉ service_role).
--   N15. owner INSERT path `print/../<uidB>/…` ⇒ 0/403 (guard `..`).
--   N16. owner INSERT `print/<A>/<draft>/f.exe` ⇒ 0/403 (ext allowlist).
--   N17. UPDATE `order_print_files.storage_path` ⇒ 42501 (trigger bất biến).
-- C-7 (chỉ khi §5 được bật):
--   N18. admin confirm paid cho đơn guest có dòng số ⇒ finalize lỗi 42501, 0 dòng order_files.
--   P5. đơn có `user_id` ⇒ finalize bình thường.
--
-- Gate tĩnh bắt buộc trước khi trình duyệt:
--   node scripts/a8-sql-syntax-check.mjs docs/security/w2-15-permissions.draft.sql
--   node scripts/lint-rls-sources.mjs        (R1–R7: không metadata/email/USING(true))
--   node scripts/lint-rls-migration.mjs      (chỉ đọc #3 — không đổi trong wave này)


-- ==============================================================================
-- §8. SỬA KÈM Ở MIGRATION CŨ (W2-D — KHÔNG sửa trong W2-A)
-- ==============================================================================
-- 8.1 `supabase/migrations/20261010_harden_rls.sql` §8 `v_ok`: THÊM 2 tên policy mới
--     (nếu không, lần chạy lại harden sẽ DROP chúng ở bước 8.2 vì "policy lạ"):
--       'vcube_cad_files_digital_owner_insert',
--       'vcube_cad_files_digital_owner_delete',
--     và (khi §4 áp) 7 tên `vcube_print_files_*` + `vcube_order_print_files_read`
--     không nằm trong `storage.objects` allowlist ⇒ phải thêm đủ, hoặc chạy harden
--     TRƯỚC rồi mới áp #15 (thứ tự #3 → #15 là bắt buộc; ghi vào runbook §11).
-- 8.2 `v_ok` phải XOÁ `'vcube_cad_files_buyer_read'` khi §3 đã bỏ policy, nếu không
--     harden tạo lại heuristic. Nếu chưa xoá được: KHÔNG drop policy ở §3 (để nguyên,
--     ghi nhận nợ) — thà còn heuristic có kiểm soát hơn là trạng thái "đã bỏ" nhưng
--     lần rebuild sau tự mọc lại.
-- 8.3 `docs/security/print-files-storage-policy.draft.sql` §1–§7: đánh dấu SUPERSEDED
--     (trỏ về file này) để không ai áp 2 bản. §8 (P0-3) của file đó giữ nguyên.
-- 8.4 `docs/database/schema.md` / `docs/security/rls-policies.md`: cập nhật số đếm sau
--     khi áp thật (bảng 33, view 3, cad-files: 1 policy `rw` tách thành 3 policy
--     select/insert/delete, +7 storage `print-files`, +1 policy `order_print_files`).
--
-- ĐIỀU KIỆN OWNER DUYỆT (đủ cả 6 mới được chuyển thành `2026113*_w2_permissions.sql`):
--   [ ] §0 preflight chạy trên môi trường đích, kết quả lưu kèm (đặc biệt §0.3 = 0 cho §3)
--   [ ] chấp nhận B-8 chỉ đóng phần anon + view; phần revoke cột (§2.3) hoãn tới khi app xong
--   [ ] chấp nhận B-7 chặn delete cả đơn CHƯA paid nhưng chưa huỷ (bảo vệ nội dung đã hứa)
--   [ ] PO chốt C-7 trước khi bật §5 (nếu chưa chốt: áp #15 **không** kèm §5)
--   [ ] DB owner tự tay sửa §8.1/§8.2 trong migration #3 (security không sửa migrations)
--   [ ] rollback §6 đã chạy thử trên local disposable ít nhất 1 lần
-- ==============================================================================
