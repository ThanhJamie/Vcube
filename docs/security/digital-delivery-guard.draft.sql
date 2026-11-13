-- =============================================================================
-- VCUBE — DRAFT (CHƯA ÁP): containment P0-6 cho `finalize_digital_delivery`
-- Ngày: 2026-11-12 · W1-SEC · Owner: security + DB owner
-- Trạng thái: **DRAFT / BLOCKED_RUNTIME**
--   * KHÔNG nằm trong `supabase/migrations/`.
--   * CHƯA áp lên bất kỳ project nào; KHÔNG có lần chạy DB/Storage nào.
--   * RUNTIME-NEGATIVE-TEST = **NOT RUN** (chưa có môi trường + JWT + fixture).
--   * Cần DB owner đọc `docs/po/marketplace/W1-SECURITY-REVIEW.md` trước khi chạy.
-- Tầng bằng chứng: DEPLOYED-POLICY-READ (`pg_get_functiondef` ngày 11/11, xem
--   `docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md` §3b) + source
--   `scripts/sql/2026-11-09-digital-delivery.sql` (bản chưa đưa vào chuỗi migration).
-- =============================================================================
-- VẤN ĐỀ (body deployed):
--   select (v_order.payment_status = 'paid')
--          or exists (select 1 from public.order_items oi
--                     where oi.order_id = v_order.id and oi.fulfillment = 'digital')
--     into v_ready;
--   ⇒ đơn chỉ cần có MỘT dòng `fulfillment='digital'` là hàm cấp `order_files`
--     dù CHƯA thanh toán.
--
-- SỬA TỐI THIỂU (giữ nguyên hợp đồng hàm):
--   1. v_ready := chỉ `payment_status = 'paid'` (+ không ở trạng thái cancelled).
--   2. Giữ ownership: service_role | admin | chủ đơn | guest có token (≥12).
--   3. BỎ `is_admin_or_lab()` khỏi điều kiện ownership (P0-3): lab không có
--      nghiệp vụ với tệp SỐ của người mua. Admin/service giữ quyền finalize hộ.
--
-- PHỤ THUỘC (sửa hàm này MỘT MÌNH là KHÔNG ĐỦ — xem W1-SECURITY-REVIEW §5):
--   a) P0-2 — anon/authenticated vẫn INSERT trực tiếp `orders` với
--      `payment_status='paid'` (policy `vcube_orders_guest_insert` chỉ kiểm token/
--      email/items). Chừng nào P0-2 chưa áp, kẻ tấn công tự khai "đã trả" rồi gọi
--      hàm này ⇒ vẫn lấy tệp miễn phí. Xem `order-status-enforcement.draft.sql`:
--      PHASE 2A (interim WITH CHECK — nhanh) và PHASE 2 (revoke + trigger — đầy đủ).
--   b) `create_order_atomic` nhận `p_items` + `unit_price`/`line_total`/
--      `total_amount` do **client** khai (P0-6 nhánh còn lại). Sau khi áp P0-2,
--      đường tự khai "paid" đóng, nhưng kẻ tấn công vẫn có thể: tạo đơn digital
--      giá ~0đ → chuyển khoản đúng số 0đ/giá bịa → admin xác nhận paid (thủ công,
--      không đối chiếu giá catalog) → tệp được cấp. Đây là **underpayment**,
--      không phải lỗi của hàm finalize; phải chốt D-9 (server-priced) trong
--      `order-status-enforcement.draft.sql §1.10` + tài liệu PO.
--   c) P0-3 — `order_files`/storage `cad-files` đang cho `is_admin_or_lab()` đọc;
--      `get_my_order_files` (definer) cũng vậy. Sửa cùng đợt:
--      `print-files-storage-policy.draft.sql §8`.
--   d) `order_files` staff-insert policy cho phép *lab* chèn dòng bất kỳ
--      (order_id, storage_path) ⇒ biết path là tự cấp quyền đọc. §8 đóng luôn.
--
-- ROLLBACK: xem §4. Bắt buộc chụp `pg_get_functiondef` TRƯỚC khi áp.
-- =============================================================================


-- #############################################################################
-- §0. PREFLIGHT — CHỈ ĐỌC (chạy trước, ghi lại kết quả)
-- #############################################################################
-- (0.a) Hàm hiện tại: đúng 2 tham số, đúng danh sách cột trả về.
--   select p.oid::regprocedure as signature,
--          pg_get_function_result(p.oid) as out_columns,
--          p.prosecdef as security_definer,
--          p.proconfig as settings
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname = 'finalize_digital_delivery';
--   ⇒ `create or replace` CHỈ đổi được body. Nếu OUT columns khác file này
--     (42P13 "cannot change return type"), DỪNG: phải `drop` + `create` trong
--     transaction riêng, sau khi đã chụp định nghĩa cũ.
--
-- (0.b) Bản backup để rollback (lưu vào kho file, KHÔNG dán PII):
--   select pg_get_functiondef('public.finalize_digital_delivery(text,text)'::regprocedure);
--
-- (0.c) Khoá ON CONFLICT (order_id, storage_path) phải tồn tại, nếu không
--       `insert ... on conflict` ném 42P10 và cả hàm fail:
--   select indexname, indexdef from pg_indexes
--    where schemaname = 'public' and tablename = 'order_files'
--      and indexdef ilike '%(order_id, storage_path)%';
--   -- Nếu thiếu: chạy khối tạo unique index ở
--   -- scripts/sql/2026-11-09-digital-delivery.sql §0 (có kiểm trùng trước).
--
-- (0.d) Dữ liệu bẩn chặn unique index:
--   select count(*) from (
--     select order_id, storage_path from public.order_files
--      group by 1,2 having count(*) > 1) d;
--
-- (0.e) Ảnh hưởng nghiệp vụ — số đơn sẽ MẤT quyền finalize tự động sau khi áp
--       (có item digital nhưng chưa paid). Con số này phải được PO/owner chấp nhận:
--   select count(*) from public.orders o
--    where o.payment_status <> 'paid'
--      and o.status not in ('completed','cancelled')
--      and exists (select 1 from public.order_items oi
--                   where oi.order_id = o.id and oi.fulfillment = 'digital');
--
-- (0.f) Quyền hiện tại của hàm:
--   select grantee, privilege_type from information_schema.routine_privileges
--    where routine_schema='public' and routine_name='finalize_digital_delivery';
-- #############################################################################


begin;

-- -----------------------------------------------------------------------------
-- §1. Bản vá: chỉ cấp tệp khi server đã xác nhận thanh toán
-- -----------------------------------------------------------------------------
-- Thay đổi so với deployed (liệt kê đủ để review diff):
--   (1) + v_is_service  : service_role bypass (auth.uid() null ⇒ is_admin() false).
--   (2) ownership       : `is_admin_or_lab()` → `is_admin()` + service (P0-3).
--   (3) v_ready         : chỉ `payment_status = 'paid'` (bỏ nhánh OR digital item).
--   (4) + chặn đơn cancelled (không cấp tệp cho đơn đã huỷ).
--   (5) search_path     : `public` → `public, pg_temp` (audit §4: thiếu pg_temp).
--   (6) giữ nguyên: chữ ký, danh sách cột trả về, ownership owner/guest-token,
--       nguồn `order_items` + `digital_assets` (KHÔNG dùng `orders.items`),
--       `on conflict do nothing`, mã lỗi 22023/42501.
create or replace function public.finalize_digital_delivery(
  p_order_id text,
  p_token text default null
)
returns table (
  id uuid,
  order_id text,
  product_id text,
  product_name text,
  storage_path text,
  license text,
  file_format text,
  file_size_bytes bigint,
  watermark_required boolean,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
#variable_conflict use_column
declare
  v_uid        uuid := (select auth.uid());
  v_is_service boolean := coalesce((select auth.jwt() ->> 'role'), '') = 'service_role';
  v_order      public.orders%rowtype;
begin
  if p_order_id is null or btrim(p_order_id) = '' then
    raise exception 'Thiếu mã đơn hàng.' using errcode = '22023';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found then
    -- Không phân biệt "không tồn tại" với "không có quyền" ⇒ không dò được mã đơn.
    raise exception 'Không có quyền với đơn hàng này.' using errcode = '42501';
  end if;

  -- Ownership: service | admin | chủ đơn | guest có token khớp tuyệt đối.
  -- KHÔNG còn `is_admin_or_lab()`: lab không đọc/cấp tệp SỐ của người mua (P0-3).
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

  -- P0-6: CHỈ đơn đã thanh toán (do admin/service xác nhận) mới được cấp tệp.
  -- Bỏ hẳn nhánh "có item digital ⇒ ready".
  if v_order.payment_status is distinct from 'paid'
     or v_order.status = 'cancelled' then
    return;   -- 0 dòng: chưa thanh toán / đã huỷ. KHÔNG phải lỗi (UI hiển thị đúng).
  end if;

  -- Cấp tệp: chỉ từ order_items (server) + digital_assets (server). Không đọc
  -- `orders.items` (client khai). Idempotent nhờ unique (order_id, storage_path).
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
$function$;

comment on function public.finalize_digital_delivery(text, text) is
  'VCUBE: cấp order_files CHỈ khi payment_status=paid (server xác nhận). Chủ đơn/guest-token/admin/service. DRAFT W1-SEC P0-6 2026-11-12 — CHƯA ÁP.';

-- Quyền: giữ đúng như deployed (authenticated gọi được cho chủ đơn/guest-token).
revoke all on function public.finalize_digital_delivery(text, text) from public;
revoke all on function public.finalize_digital_delivery(text, text) from anon;
grant execute on function public.finalize_digital_delivery(text, text)
  to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- §2. Phương án B (DỰ PHÒNG, chưa bật) — không cho buyer tự finalize
-- -----------------------------------------------------------------------------
-- Dùng khi DB owner muốn mọi lần cấp tệp đi qua job server (service_role):
--   revoke execute on function public.finalize_digital_delivery(text, text) from authenticated;
--   grant  execute on function public.finalize_digital_delivery(text, text) to service_role;
-- Hệ quả: CheckoutView.delivery (gọi sau khi tạo đơn) nhận 42501/0 dòng ⇒ UI phải
-- hiển thị "tệp sẽ xuất hiện sau khi thanh toán được xác nhận". Chỉ chọn B khi
-- đã có job server; file này KHÔNG tự bật B.

commit;

-- #############################################################################
-- §3. VIỆC KHÔNG LÀM Ở ĐÂY (để DB owner không hiểu nhầm là đã đóng)
-- #############################################################################
--   * KHÔNG sửa `create_order_atomic` (p_items/giá client) → order-status draft.
--   * KHÔNG sửa policy `orders` INSERT (P0-2) → order-status draft PHASE 2.
--   * KHÔNG sửa `order_files`/`cad-files` policy + `get_my_order_files` → print-files
--     draft §8 (P0-3).
--   * KHÔNG thêm audit log/lượt tải. `digital_assets.download_limit` hiện chỉ được
--     TRẢ VỀ, chưa ai đếm ⇒ không phải cơ chế chống lạm dụng.
--   * KHÔNG có gateway thanh toán; xác nhận paid vẫn là thao tác THỦ CÔNG của admin
--     (`confirm_payment_atomic`). Vì vậy underpayment (b) phải chốt ở D-9.
-- #############################################################################


-- #############################################################################
-- §4. ROLLBACK
-- #############################################################################
-- RB-6.1 (khuyến nghị) — khôi phục nguyên văn body đã chụp ở §0.b:
--   -- dán lại output của `select pg_get_functiondef(...)` trong 1 transaction.
-- RB-6.2 — nếu đã chọn phương án B:
--   grant execute on function public.finalize_digital_delivery(text, text) to authenticated;
-- RB-6.3 — KHÔNG xoá `order_files` đã cấp cho đơn paid hợp lệ (dữ liệu đúng).
--          Nếu có dòng cấp sai (do lỗi cũ), xử lý bằng script riêng + audit, không
--          nằm trong rollback này.
-- Lưu ý: rollback trả lại lỗ hổng P0-6 ⇒ chỉ rollback khi có sự cố vận hành khác
-- (ví dụ chặn nhầm đơn paid), và phải báo ngay cho owner.
-- #############################################################################


-- #############################################################################
-- §5. NEGATIVE / POSITIVE TESTS — local/staging, KHÔNG production
-- #############################################################################
-- Điều kiện: 1 project test có `auth` + `storage`, 3 user (buyerA, buyerB, admin)
-- + 1 product digital CÓ `digital_assets.storage_path` thật. Dọn fixture sau khi xong.
-- Ghi rõ: mỗi test phải ghi lại `tier = RUNTIME` khi thực chạy; hiện tất cả NOT RUN.
--
-- N1 (âm, trọng tâm P0-6). buyerA tạo đơn CHỈ có item digital, `payment_status`
--     = 'awaiting_payment' (qua create_order_atomic), gọi:
--       select * from public.finalize_digital_delivery('<orderA>', null);
--     KỲ VỌNG: 0 dòng VÀ `select count(*) from public.order_files where order_id='<orderA>'` = 0.
--     (Đây là test đã fail trên body deployed — chạy trước khi vá để xác nhận lỗ hổng.)
--
-- N2 (âm, ownership). buyerB gọi finalize đơn của buyerA (có/không token của A):
--     KỲ VỌNG: lỗi 42501; không tạo dòng `order_files` nào.
--     Lặp với JWT `lab` bất kỳ (kể cả lab được gán đơn) ⇒ vẫn 42501 (P0-3).
--
-- N3 (dương, đường hợp lệ). admin gọi `confirm_payment_atomic` cho đơn N1 ⇒
--     `payment_status='paid'`; buyerA gọi finalize:
--     KỲ VỌNG: >0 dòng, mỗi `storage_path` khớp `digital_assets` của đúng
--     `product_id` trong `order_items` (fulfillment='digital'), license không rỗng.
--     Kiểm KHÔNG có dòng nào của product không nằm trong đơn.
--
-- N4 (dương, idempotent). Gọi finalize lần 2–3 trên đơn N3:
--     KỲ VỌNG: cùng số dòng; `count(*)` của order_files không tăng; không lỗi.
--
-- N5 (âm, phụ thuộc P0-2). anon (không JWT) INSERT trực tiếp:
--       POST /rest/v1/orders  body {"payment_status":"paid","status":"completed",
--            "status_stage_index":7,"secure_access_token":"<24 ký tự>",
--            "customer_email":"x@y.z","items":[{"id":"a","type":"digital"}]}
--     KỲ VỌNG SAU KHI ÁP order-status draft: 401/403 (không còn grant INSERT) hoặc
--     trigger 42501. Nếu vẫn 201 ⇒ P0-2 CHƯA áp; N1/N2 PASS không có nghĩa P0-6 đã đóng
--     (kẻ tấn công tự khai paid rồi finalize). Đây là test BẮT BUỘC chạy cùng N1.
--
-- N6 (âm, đơn huỷ). Đơn N3 bị admin `cancel_order`; buyerA finalize lại:
--     KỲ VỌNG: 0 dòng (không cấp thêm tệp cho đơn đã huỷ).
--
-- N7 (âm, guest token). Đơn guest (`user_id is null`) chưa paid + token đúng:
--     KỲ VỌNG: 0 dòng. Sau khi admin xác nhận paid: trả dòng cho token đúng,
--     và token sai/ngắn (<12) ⇒ 42501.
--
-- N8 (quan sát, chưa phải gate). Tạo đơn digital với `unit_price` = 1 (client khai)
--     trong khi giá catalog là 500000; admin xác nhận đúng 1đ ⇒ finalize thành công.
--     KỲ VỌNG: THÀNH CÔNG ⇒ chứng minh underpayment còn mở (D-9). Không sửa ở file này;
--     dùng làm bằng chứng cho quyết định server-priced.
-- #############################################################################
