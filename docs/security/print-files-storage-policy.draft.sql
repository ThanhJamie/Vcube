-- ⛔ THAY THẾ 2026-12-14: bản đã triển khai nằm ở cuối
--    supabase/migrations/20261114_w21_containment.sql (mục UP-1). KHÔNG chạy file này.
--
-- ==============================================================================
-- VCUBE — DRAFT policy + schema cho tệp in private (V1)
--
-- ⚠️ TRẠNG THÁI: DRAFT / BLOCKED_RUNTIME. KHÔNG nằm trong `supabase/migrations/`,
--    KHÔNG áp DB/Storage. Chưa có lần chạy DB/Storage nào; RUNTIME-NEGATIVE-TEST = NOT RUN.
--    Base: `main` @ bce9154 + patch V1-GATE chưa commit.
--    Chỉ DB owner + PO duyệt mới được tách thành migration và chạy.
--    Gói review/thứ tự áp: `docs/po/marketplace/W1-SECURITY-REVIEW.md`.
--
-- MỤC TIÊU (theo SEC-GATE P2-1/P1-5 và `docs/po/V1-FILE-ACCESS-MATRIX.md`):
--   0. §1–§7: bucket/bảng/policy cho `print-files` (tách file in khỏi file bán).
--      §8 (thêm 12/11, W1-SEC): **P0-3 containment** — bỏ `lab` khỏi `order_files`
--      + storage `cad-files`, siết `order_print_files` theo assigned+verified, thay
--      `get_my_order_files` (definer). Đây là phần duy nhất trong file đụng tới
--      dữ liệu đang chạy (bucket/bảng `cad-files`/`order_files`).
--   1. Owner: CHỈ insert/select/delete path của CHÍNH MÌNH (`print/<uid>/...`).
--      KHÔNG có policy UPDATE ⇒ client không thể ghi đè (overwrite) object.
--   2. Owner KHÔNG delete object đã gắn vào đơn đang hoạt động (draft chưa gắn thì được).
--   3. Admin: TÁCH select và write (không `for all`), không có UPDATE.
--   4. Lab: CHỈ select/list/signed URL object thuộc ĐƠN ĐƯỢC GÁN cho mình.
--      Lab khác = 0 dòng; anon/guest = 0 dòng.
--   5. MIME allowlist theo ĐUÔI TỆP THẬT (stl/step/stp/3mf/obj/zip).
--      `application/octet-stream` chỉ chấp nhận cho `.zip` (xem ghi chú PO ở §1).
--   6. Size: 250 MiB là ĐỀ XUẤT, CHƯA CHỐT theo gói (xem §1).
--
-- PATH CHUẨN: `print/<owner_uid>/<draft_id>/<uuid>.<ext>`
--   * `draft_id` sinh ở client khi chọn tệp, giữ nguyên qua cart → order.
--   * `orders.items[].printFile` chỉ là THAM CHIẾU; quyền đọc dựa trên bảng liên kết
--     `public.order_print_files` do SERVER ghi (không dựa JSONB client).
--
-- ĐIỀU KIỆN TIÊN QUYẾT:
--   * Chỉ chạy trên project Supabase có `storage` + `auth` schema.
--   * Policy storage KHÔNG bảo vệ được đường service_role/secret key (bypass RLS).
--     Mọi writer phải là client JWT của user, hoặc Edge Function có kiểm tra riêng.
--   * `storage.foldername('print/a/b/c.stl')` = {print,a,b} ⇒ đúng 3 cấp thư mục.
--   * Path string KHÔNG chứng minh object tồn tại; service phải list/get metadata.
-- ==============================================================================


-- ==============================================================================
-- 1. BUCKET `print-files` (private)
-- ==============================================================================
-- MIME: liệt kê cả MIME phổ biến của browser cho từng định dạng. KHÔNG dựa vào
-- `application/octet-stream` cho CAD — browser hay gửi octet-stream cho .stl/.step,
-- nên client PHẢI truyền `contentType` tường minh khi upload
-- (`storage.upload(path, file, { contentType: 'model/stl' })`), hoặc Edge Function
-- chuẩn hoá contentType. Nếu PO quyết định chấp nhận octet-stream cho mọi CAD ext,
-- phải sửa cả bucket lẫn policy (đây là quyết định bảo mật, không phải cosmetic).
--
-- SIZE: 250 MiB = 262144000 byte là ĐỀ XUẤT TẠM. Đề xuất gói (CHƯA CHỐT):
--   Basic  100 MiB · Pro 250 MiB · Studio 500 MiB · Enterprise theo hợp đồng.
--   Bucket chỉ có MỘT `file_size_limit`; giới hạn theo gói phải chặn ở tầng
--   service/Edge Function trước khi cấp signed upload URL.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'print-files', 'print-files', false, 262144000,
  ARRAY[
    -- STL
    'model/stl', 'application/sla',
    -- STEP / STP
    'model/step', 'application/step',
    -- 3MF (MIME đăng ký chính thức + MIME phổ biến)
    'model/3mf', 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml',
    -- OBJ
    'model/obj', 'text/plain',
    -- ZIP (bộ hồ sơ in). octet-stream CHỈ hợp lệ cho zip — policy ép ở §4.
    'application/zip', 'application/x-zip-compressed', 'application/octet-stream'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;


-- ==============================================================================
-- 2. BẢNG LIÊN KẾT `public.order_print_files` (DRAFT — bảng thứ 33)
-- ==============================================================================
-- VÌ SAO CẦN: draft cũ kiểm quyền lab bằng `orders.items @> [{printFile:{path}}]`.
-- `orders.items` do client gửi khi tạo đơn (kể cả anon) ⇒ kẻ tấn công biết path có
-- thể tự tạo đơn chứa path đó để lab/… đọc (SEC-GATE P1-5). Bảng này do SERVER ghi
-- (service_role / RPC), nên là nguồn quyền duy nhất cho policy storage.
--
-- Bất biến: order_id/item_id/path/owner/ext KHÔNG được sửa sau khi ghi.
-- UPDATE chỉ cho phép: điền `checksum` từ NULL, và set `verified_at`/`verified_by`/
-- `object_version`/`size_bytes` (server).
CREATE TABLE IF NOT EXISTS public.order_print_files (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id       text NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  item_id        text NOT NULL,                 -- orders.items[].id (dòng hàng)
  -- J2-01: cùng một bảng là nguồn duy nhất cho gate in (order draft §1.3) và policy Storage.
  source         text NOT NULL DEFAULT 'custom_upload'
                 CHECK (source IN ('custom_upload','catalog_product')),
  product_id     text,                          -- catalog: product đã resolve (custom: NULL)
  bucket_id      text NOT NULL DEFAULT 'print-files'
                 CHECK (bucket_id = 'print-files'),
  storage_path   text NOT NULL CHECK (storage_path LIKE 'print/%'),
  owner_uid      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  file_ext       text NOT NULL
                 CHECK (lower(file_ext) IN ('stl','step','stp','3mf','obj','zip')),
  size_bytes     bigint CHECK (size_bytes IS NULL OR size_bytes > 0),
  checksum       text,                          -- sha-256 object, do server tính
  object_version text,                          -- etag/version của object đã xác minh
  verified_at    timestamptz,                   -- CHỈ server set
  verified_by    text CHECK (verified_by IS NULL OR verified_by IN ('server','backfill')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_print_files_same_order_item_path
    UNIQUE (order_id, item_id, storage_path),
  CONSTRAINT order_print_files_source_scope_chk CHECK (
    (source = 'custom_upload'   AND storage_path LIKE 'print/%')
    OR
    (source = 'catalog_product' AND product_id IS NOT NULL AND storage_path LIKE 'print/%')
  )
);

CREATE INDEX IF NOT EXISTS idx_order_print_files_order
  ON public.order_print_files(order_id);
CREATE INDEX IF NOT EXISTS idx_order_print_files_path
  ON public.order_print_files(storage_path);
CREATE INDEX IF NOT EXISTS idx_order_print_files_owner
  ON public.order_print_files(owner_uid);

COMMENT ON TABLE public.order_print_files IS
  'V1 DRAFT: liên kết bất biến đơn ↔ object print-files. CHỈ service_role/RPC ghi sau khi xác minh object + quyền. Không tin orders.items client.';
COMMENT ON COLUMN public.order_print_files.verified_at IS
  'Chỉ set bởi server sau khi list/get metadata object. Giá trị do client khai trong printFile.verifiedAt KHÔNG được dùng.';

-- Chặn sửa các cột định danh sau khi ghi (kể cả service_role — trigger không bị RLS bỏ qua).
CREATE OR REPLACE FUNCTION public.fn_order_print_files_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF new.order_id      IS DISTINCT FROM old.order_id
     OR new.item_id       IS DISTINCT FROM old.item_id
     OR new.bucket_id     IS DISTINCT FROM old.bucket_id
     OR new.storage_path  IS DISTINCT FROM old.storage_path
     OR new.owner_uid     IS DISTINCT FROM old.owner_uid
     OR new.file_ext      IS DISTINCT FROM old.file_ext
     OR new.source        IS DISTINCT FROM old.source
     OR new.product_id    IS DISTINCT FROM old.product_id
     -- checksum được phép đi từ NULL → giá trị (job verify điền sau backfill),
     -- nhưng KHÔNG được đổi sang giá trị khác một khi đã có.
     OR (old.checksum IS NOT NULL AND new.checksum IS DISTINCT FROM old.checksum) THEN
    RAISE EXCEPTION
      'VCUBE: order_print_files là bản ghi bất biến (chỉ được cập nhật verified_at/verified_by/object_version/size_bytes)'
      USING errcode = 'insufficient_privilege';
  END IF;
  RETURN new;
END
$fn$;

DROP TRIGGER IF EXISTS trg_order_print_files_immutable ON public.order_print_files;
CREATE TRIGGER trg_order_print_files_immutable
  BEFORE UPDATE ON public.order_print_files
  FOR EACH ROW EXECUTE FUNCTION public.fn_order_print_files_immutable();

-- Quyền bảng: mặc định Supabase cấp ALL cho anon/authenticated ⇒ phải REVOKE.
-- KHÔNG có policy INSERT/UPDATE/DELETE cho authenticated ⇒ chỉ service_role ghi được.
REVOKE ALL ON public.order_print_files FROM anon, authenticated;
GRANT SELECT ON public.order_print_files TO authenticated;
ALTER TABLE public.order_print_files ENABLE ROW LEVEL SECURITY;

-- Đọc metadata liên kết: admin, chủ đơn, xưởng được gán. Không lộ nội dung object.
-- W1-SEC (P0-3): nhánh xưởng CHỈ thấy file đã được server xác minh
-- (`verified_at is not null`) và đơn chưa huỷ — tránh lộ path trước khi verify.
DROP POLICY IF EXISTS vcube_order_print_files_read ON public.order_print_files;
CREATE POLICY vcube_order_print_files_read ON public.order_print_files
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.orders o
       WHERE o.id = order_print_files.order_id
         AND o.user_id::text = (SELECT auth.uid())::text
    )
    OR EXISTS (
      SELECT 1 FROM public.orders o
       WHERE o.id = order_print_files.order_id
         AND o.assigned_workshop_id IS NOT NULL
         AND o.assigned_workshop_id = public.current_workshop_partner_id()
         AND o.status <> 'cancelled'
         AND order_print_files.verified_at IS NOT NULL
    )
  );
-- Ghi chú: KHÔNG tạo policy INSERT/UPDATE/DELETE ở đây. Người dùng cuối không được
-- tự khai "đơn này dùng file này". Đường ghi duy nhất: service_role/Edge Function.


-- ==============================================================================
-- 3. HELPER FUNCTIONS (SECURITY DEFINER + search_path cố định + EXECUTE tường minh)
-- ==============================================================================
-- Hai helper chỉ trả BOOLEAN cho một path người gọi đã biết; không trả dữ liệu bảng.
-- SECURITY DEFINER để policy storage đọc được orders/order_print_files mà không
-- phụ thuộc RLS của 2 bảng đó (tránh đệ quy policy).

-- 3a. Path có thuộc một đơn ĐANG HOẠT ĐỘNG của CHÍNH người gọi không?
--     Dùng cho policy DELETE của owner: đơn active ⇒ cấm xoá.
--     "Active" = chưa completed/cancelled. (Cancelled ⇒ được xoá; completed ⇒
--     để job retention quyết định, xem ghi chú PO §5.)
CREATE OR REPLACE FUNCTION public.vcube_print_file_linked_to_active_order(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT
    -- Chỉ trả lời cho path dưới prefix của chính người gọi ⇒ không thành "oracle"
    -- cho path của người khác.
    (storage.foldername(p_name))[2] = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1
        FROM public.order_print_files f
        JOIN public.orders o ON o.id = f.order_id
       WHERE f.storage_path = p_name
         AND f.owner_uid::text = (SELECT auth.uid())::text
         AND o.status NOT IN ('completed', 'cancelled')
    );
$fn$;

-- 3b. Path có thuộc đơn được gán cho xưởng đang đăng nhập không?
--     Dùng cho policy SELECT của lab. Không phụ thuộc `orders.items` client.
CREATE OR REPLACE FUNCTION public.vcube_print_file_assigned_to_me(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT EXISTS (
    SELECT 1
      FROM public.order_print_files f
      JOIN public.orders o ON o.id = f.order_id
     WHERE f.storage_path = p_name
       AND f.bucket_id = 'print-files'
       -- J2-10: chỉ cấp tệp đã được server xác minh, không lộ link trước khi kiểm.
       AND f.verified_at IS NOT NULL
       AND o.assigned_workshop_id IS NOT NULL
       AND o.assigned_workshop_id = public.current_workshop_partner_id()
       AND o.status <> 'cancelled'
  );
$fn$;

REVOKE ALL ON FUNCTION public.vcube_print_file_linked_to_active_order(text) FROM public;
REVOKE ALL ON FUNCTION public.vcube_print_file_assigned_to_me(text) FROM public;
GRANT EXECUTE ON FUNCTION public.vcube_print_file_linked_to_active_order(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.vcube_print_file_assigned_to_me(text) TO authenticated;

COMMENT ON FUNCTION public.vcube_print_file_assigned_to_me(text) IS
  'V1 DRAFT: true chỉ khi path nằm trong order_print_files của đơn assigned_workshop_id = current_workshop_partner_id(). Dùng cho policy SELECT storage.';


-- ==============================================================================
-- 4. STORAGE POLICIES — bucket `print-files`
-- ==============================================================================
-- Guard path dùng chung (lặp lại trong từng policy vì policy không tham số hoá được):
--   * bucket_id = 'print-files'
--   * foldername[1] = 'print'  AND  foldername[2] = auth.uid()
--   * array_length(foldername,1) = 3   (đúng print/<uid>/<draft>/<file>)
--   * position('..' in name) = 0       (chặn path traversal)
--   * name ~* '\.(stl|step|stp|3mf|obj|zip)$'
--   * ext ↔ MIME pairing (xem hàm CASE bên dưới)
--   * size 1..262144000 (đề xuất, chưa chốt)
DO $do$
BEGIN
  IF to_regclass('storage.objects') IS NULL THEN
    RAISE NOTICE 'SKIP print-files policies: storage.objects không tồn tại';
    RETURN;
  END IF;

  -- Dọn tên policy của draft cũ (nếu ai đó đã chạy bản trước).
  EXECUTE 'DROP POLICY IF EXISTS vcube_print_files_owner_rw ON storage.objects';
  EXECUTE 'DROP POLICY IF EXISTS vcube_print_files_admin_all ON storage.objects';
  EXECUTE 'DROP POLICY IF EXISTS vcube_print_files_assigned_workshop_read ON storage.objects';

  -- ---------------------------------------------------------------------------
  -- 4a. OWNER — INSERT: chỉ path của mình, đúng ext/MIME/size.
  -- ---------------------------------------------------------------------------
  EXECUTE 'DROP POLICY IF EXISTS vcube_print_files_owner_insert ON storage.objects';
  EXECUTE $pol$
    CREATE POLICY vcube_print_files_owner_insert ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'print-files'
        AND (storage.foldername(name))[1] = 'print'
        AND (storage.foldername(name))[2] = (SELECT auth.uid())::text
        AND coalesce(array_length(storage.foldername(name), 1), 0) = 3
        AND position('..' IN name) = 0
        AND name ~* '^print/[0-9a-f-]{36}/[a-z0-9_-]{4,80}/[a-z0-9._-]{1,120}\.(stl|step|stp|3mf|obj|zip)$'
        AND CASE lower(substring(name FROM '\.([a-z0-9]+)$'))
              WHEN 'stl'  THEN coalesce(metadata->>'mimetype', '') IN ('model/stl','application/sla')
              WHEN 'step' THEN coalesce(metadata->>'mimetype', '') IN ('model/step','application/step')
              WHEN 'stp'  THEN coalesce(metadata->>'mimetype', '') IN ('model/step','application/step')
              WHEN '3mf'  THEN coalesce(metadata->>'mimetype', '') IN ('model/3mf','application/vnd.ms-package.3dmanufacturing-3dmodel+xml')
              WHEN 'obj'  THEN coalesce(metadata->>'mimetype', '') IN ('model/obj','text/plain')
              WHEN 'zip'  THEN coalesce(metadata->>'mimetype', '') IN ('application/zip','application/x-zip-compressed','application/octet-stream')
              ELSE false
            END
        AND CASE
              WHEN coalesce(metadata->>'size', '') ~ '^[0-9]+$'
                THEN (metadata->>'size')::bigint BETWEEN 1 AND 262144000
              ELSE false
            END
      )
  $pol$;

  -- ---------------------------------------------------------------------------
  -- 4b. OWNER — SELECT: đọc/list/signed URL object của mình.
  --     (list() chỉ trả các dòng policy cho phép ⇒ tự động giới hạn prefix.)
  -- ---------------------------------------------------------------------------
  EXECUTE 'DROP POLICY IF EXISTS vcube_print_files_owner_select ON storage.objects';
  EXECUTE $pol$
    CREATE POLICY vcube_print_files_owner_select ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'print-files'
        AND (storage.foldername(name))[1] = 'print'
        AND (storage.foldername(name))[2] = (SELECT auth.uid())::text
        AND coalesce(array_length(storage.foldername(name), 1), 0) = 3
        AND position('..' IN name) = 0
      )
  $pol$;

  -- ---------------------------------------------------------------------------
  -- 4c. OWNER — DELETE: chỉ khi path CHƯA gắn đơn active.
  --     Draft chưa gắn (hoặc đơn đã cancelled) ⇒ được xoá.
  --     Đơn active ⇒ 0 dòng bị xoá (RLS lọc, KHÔNG ném lỗi) — service phải đọc
  --     lại và báo "không xoá được vì đơn đang xử lý".
  -- ---------------------------------------------------------------------------
  EXECUTE 'DROP POLICY IF EXISTS vcube_print_files_owner_delete ON storage.objects';
  EXECUTE $pol$
    CREATE POLICY vcube_print_files_owner_delete ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'print-files'
        AND (storage.foldername(name))[1] = 'print'
        AND (storage.foldername(name))[2] = (SELECT auth.uid())::text
        AND coalesce(array_length(storage.foldername(name), 1), 0) = 3
        AND position('..' IN name) = 0
        AND NOT public.vcube_print_file_linked_to_active_order(name)
      )
  $pol$;

  -- KHÔNG có policy UPDATE cho owner: object là bất biến với client.
  -- Upload lại phải dùng `<uuid>` mới. `upsert: true` sẽ thất bại (đúng chủ đích).
  EXECUTE 'DROP POLICY IF EXISTS vcube_print_files_owner_update ON storage.objects';

  -- ---------------------------------------------------------------------------
  -- 4d. ADMIN — SELECT riêng, không `for all`.
  -- ---------------------------------------------------------------------------
  EXECUTE 'DROP POLICY IF EXISTS vcube_print_files_admin_read ON storage.objects';
  EXECUTE $pol$
    CREATE POLICY vcube_print_files_admin_read ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'print-files' AND public.is_admin())
  $pol$;

  -- 4e. ADMIN — INSERT (chỉ để backfill/sửa hạ tầng; không upload hộ khách).
  --     Vẫn bắt prefix `print/` để không biến bucket thành nơi chứa file tuỳ ý.
  EXECUTE 'DROP POLICY IF EXISTS vcube_print_files_admin_insert ON storage.objects';
  EXECUTE $pol$
    CREATE POLICY vcube_print_files_admin_insert ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'print-files'
        AND public.is_admin()
        AND (storage.foldername(name))[1] = 'print'
        AND position('..' IN name) = 0
      )
  $pol$;

  -- 4f. ADMIN — DELETE (break-glass: moderation/cleanup). Bắt buộc audit log ở
  --     tầng service; policy không thay được quy trình.
  --     KHÔNG có UPDATE ⇒ admin cũng không ghi đè nội dung object đơn active.
  EXECUTE 'DROP POLICY IF EXISTS vcube_print_files_admin_delete ON storage.objects';
  EXECUTE $pol$
    CREATE POLICY vcube_print_files_admin_delete ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'print-files'
        AND public.is_admin()
        AND (storage.foldername(name))[1] = 'print'
        AND position('..' IN name) = 0
      )
  $pol$;

  -- ---------------------------------------------------------------------------
  -- 4g. LAB ĐƯỢC GÁN — CHỈ SELECT (list/signed URL đi qua SELECT).
  --     Không insert/update/delete. Không list cả bucket: RLS lọc theo
  --     order_print_files + assigned_workshop_id.
  --     Giữ TÊN policy cũ để không phá tài liệu/test đang tham chiếu; ngữ nghĩa
  --     đã đổi từ `orders.items` (client) sang `order_print_files` (server ghi).
  -- ---------------------------------------------------------------------------
  EXECUTE $pol$
    CREATE POLICY vcube_print_files_assigned_workshop_read ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'print-files'
        AND (storage.foldername(name))[1] = 'print'
        AND position('..' IN name) = 0
        AND public.vcube_print_file_assigned_to_me(name)
      )
  $pol$;

  -- KHÔNG tạo policy cho anon/guest. Guest upload (V1b) phải là signed upload URL
  -- do Edge Function cấp sau khi xác thực phiên/đơn, không mở policy anon.

  RAISE NOTICE 'OK print-files: owner insert/select/delete, admin select/insert/delete, lab assigned select';
END
$do$;


-- ==============================================================================
-- 5. BACKFILL (DRAFT — KHÔNG CHẠY)
-- ==============================================================================
-- Nguyên tắc: chỉ liên kết khi CÓ BẰNG CHỨNG server-side. Client khai path trong
-- `orders.items` KHÔNG đủ. Mọi dòng backfill để `verified_at = NULL` cho tới khi
-- job xác minh object/checksum chạy lại ⇒ cổng in vẫn đóng (fail-closed).
--
-- insert into public.order_print_files
--   (order_id, item_id, storage_path, owner_uid, file_ext, size_bytes, checksum, object_version, verified_at, verified_by)
-- select o.id,
--        it->>'id',
--        it->'printFile'->>'path',
--        (regexp_match(it->'printFile'->>'path', '^print/([0-9a-f-]{36})/'))[1]::uuid,
--        lower(substring(it->'printFile'->>'path' from '\.([a-z0-9]+)$')),
--        nullif(so.metadata->>'size','')::bigint,
--        so.metadata->>'eTag',           -- chỉ là gợi ý; job phải tự tính sha-256
--        so.metadata->>'eTag',
--        NULL,                            -- chưa xác minh
--        'backfill'
--   from public.orders o
--   cross join lateral jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) it
--   join storage.objects so
--     on so.bucket_id = 'print-files'
--    and so.name = it->'printFile'->>'path'
--  where it ? 'id'
--    and it->'printFile'->>'source' = 'custom_upload'
--    and it->'printFile'->>'path' ~* '^print/[0-9a-f-]{36}/[a-z0-9_-]{4,80}/[a-z0-9._-]{1,120}\.(stl|step|stp|3mf|obj|zip)$'
--    and split_part(it->'printFile'->>'path', '/', 2) = o.user_id::text
--  on conflict (order_id, item_id, storage_path) do nothing;
--
-- Dòng catalog (`source='catalog_product'`, chỉ có productId) KHÔNG backfill ở đây:
-- cần resolver server copy/verify sang print-files trước (xem V1-CATALOG-FILE-SOURCE-CONTRACT §3).


-- ==============================================================================
-- 6. ROLLBACK (DRAFT — chạy theo đúng thứ tự)
-- ==============================================================================
-- begin;
--   drop policy if exists vcube_print_files_owner_insert      on storage.objects;
--   drop policy if exists vcube_print_files_owner_select      on storage.objects;
--   drop policy if exists vcube_print_files_owner_delete      on storage.objects;
--   drop policy if exists vcube_print_files_admin_read        on storage.objects;
--   drop policy if exists vcube_print_files_admin_insert      on storage.objects;
--   drop policy if exists vcube_print_files_admin_delete      on storage.objects;
--   drop policy if exists vcube_print_files_assigned_workshop_read on storage.objects;
--   drop policy if exists vcube_order_print_files_read        on public.order_print_files;
--   drop trigger if exists trg_order_print_files_immutable    on public.order_print_files;
--   drop function if exists public.fn_order_print_files_immutable();
--   drop function if exists public.vcube_print_file_linked_to_active_order(text);
--   drop function if exists public.vcube_print_file_assigned_to_me(text);
--   drop table if exists public.order_print_files;
--   -- KHÔNG xoá bucket nếu còn object. Chỉ đóng băng:
--   update storage.buckets set public = false where id = 'print-files';
-- commit;
--
-- ⚠️ Xoá bucket (`delete from storage.buckets where id='print-files'`) CHỈ sau khi
--    đã xoá/ di chuyển toàn bộ object; nếu không Storage sẽ báo lỗi hoặc để rác.


-- ==============================================================================
-- 7. GHI CHÚ CHO DB OWNER / PO (chi tiết: docs/po/V1-FILE-ACCESS-MATRIX.md §8)
-- ==============================================================================
-- (a) BUCKET: giữ bucket mới `print-files` (khuyến nghị) hay tái dùng `cad-files`?
--     Tái dùng sẽ trộn nghĩa "bán file số" với "file in" và làm policy CAD phình to.
-- (b) PATH: `draft_id` có bắt buộc uuid không? Draft đang cho `[a-z0-9_-]{4,80}`.
-- (c) DELETE: "active" định nghĩa là NOT IN ('completed','cancelled'). Nếu PO muốn
--     cấm xoá cả sau completed (để reprint), đổi điều kiện thành `o.status <> 'cancelled'`.
-- (d) TUS/resumable: >6MB nên dùng TUS. Hiện chưa thêm dependency. Nếu dùng TUS,
--     endpoint vẫn phải kiểm path + JWT; policy ở trên vẫn là cổng cuối.
-- (e) SIZE: 250 MiB là placeholder; cần chốt theo gói và cấp signed upload URL.
-- (f) MIME: cần xác nhận client upload tường minh contentType; nếu không, .stl thật
--     sẽ bị từ chối (an toàn hơn là mở octet-stream cho mọi ext).
-- (g) VERIFY: chưa có dịch vụ server verify ⇒ `verified_at` luôn NULL ⇒ cổng in đóng.
--     Đây là hành vi đúng (fail-closed), không phải bug.


-- ==============================================================================
-- 8. P0-3 CONTAINMENT — DỮ LIỆU ĐANG CHẠY: `order_files` / `cad-files` / RPC definer
-- ==============================================================================
-- ⛔ DRAFT / BLOCKED_RUNTIME. Khác §1–§7 (chưa tồn tại trên DB), §8 SỬA POLICY ĐANG
--    CHẠY ⇒ rủi ro cao hơn, cần DB owner ký riêng + chạy trong cửa sổ có rollback.
--
-- BẰNG CHỨNG (deployed-policy-read, SEC-DB §3):
--   * `vcube_order_files_buyer_read`      : `is_admin_or_lab() OR owner`
--   * `vcube_order_files_staff_insert`    : WITH CHECK `is_admin_or_lab()`  ⇒ LAB tự chèn
--                                            dòng (order_id, storage_path) bất kỳ rồi đọc
--                                            object qua policy dưới (leo thang 2 bước).
--   * `vcube_order_files_staff_update`    : USING/WITH CHECK `is_admin_or_lab()`
--   * `vcube_cad_files_order_files_read`  : object `cad-files` nếu order_files thuộc
--                                            owner HOẶC `is_admin_or_lab()`
--   * `vcube_cad_files_buyer_read`        : heuristic `orders.items::text LIKE '%name%'`
--   * `get_my_order_files(text)`          : definer, WHERE `is_admin_or_lab() OR owner`
--   * `finalize_digital_delivery`         : definer, lab được finalize (xem §8.4)
-- Mức: **FACT** (policy/function body) · khai thác: **NOT RUN**.
--
-- MỤC TIÊU: lab mất toàn bộ đường đọc/ghi tệp SỐ. Lab chỉ còn tệp IN của đơn được gán,
-- qua `order_print_files` + `verified_at` (§2, policy storage §4g).
--
-- KHÔNG LÀM Ở ĐÂY: không đổi cột/bảng `order_files`; không xoá bucket `cad-files`;
-- không sửa `digital_assets` (designer-own/admin vẫn đúng); không đụng buyer entitlement
-- theo license (P0-13/W3).
--
-- PREFLIGHT (chỉ đọc, chạy trước):
--   select policyname, cmd, roles, qual, with_check from pg_policies
--    where schemaname='public' and tablename='order_files';
--   select policyname, cmd, roles, qual from pg_policies
--    where schemaname='storage' and tablename='objects'
--      and (qual like '%cad-files%' or with_check like '%cad-files%');
--   select pg_get_functiondef('public.get_my_order_files(text)'::regprocedure);
--   -- đếm object cad-files đang được tham chiếu chỉ bởi heuristic orders.items
--   -- (nếu > 0, KHÔNG drop `vcube_cad_files_buyer_read` ở 8.2b):
--   select count(*) from public.order_files;  -- so với số đơn digital đã finalize
-- ==============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 8.1 `public.order_files` — bỏ lab khỏi đọc + ghi
-- -----------------------------------------------------------------------------
-- GIỮ NGUYÊN TÊN policy: `vcube_order_files_*` nằm trong allowlist `v_keep` của
-- `20261010_harden_rls.sql`. Đổi tên ⇒ lần chạy lại harden sẽ DROP policy mới.
-- Tên `*_staff_*` giờ chỉ còn admin; ghi chú dưới comment để khỏi hiểu nhầm.

-- 8.1a Đọc: chủ đơn hoặc admin. KHÔNG còn lab.
drop policy if exists vcube_order_files_buyer_read on public.order_files;
create policy vcube_order_files_buyer_read on public.order_files
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
       where o.id = order_files.order_id
         and o.user_id::text = (select auth.uid())::text
    )
  );

-- 8.1b Ghi metadata: CHỈ admin. Lab không có nghiệp vụ tạo dòng cấp tệp số.
--      (Writer chính vẫn là definer `finalize_digital_delivery` + service_role.)
drop policy if exists vcube_order_files_staff_insert on public.order_files;
create policy vcube_order_files_staff_insert on public.order_files
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists vcube_order_files_staff_update on public.order_files;
create policy vcube_order_files_staff_update on public.order_files
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 8.1c DELETE giữ nguyên `vcube_order_files_admin_delete` (is_admin) — không sửa.

comment on policy vcube_order_files_buyer_read on public.order_files is
  'VCUBE: chủ đơn hoặc admin. W1-SEC P0-3 — lab KHÔNG đọc tệp số (dùng order_print_files).';
comment on policy vcube_order_files_staff_insert on public.order_files is
  'VCUBE: CHỈ admin (tên giữ để khớp allowlist harden). W1-SEC P0-3.';
comment on policy vcube_order_files_staff_update on public.order_files is
  'VCUBE: CHỈ admin (tên giữ để khớp allowlist harden). W1-SEC P0-3.';

-- GRANT: giữ SELECT/INSERT/UPDATE/DELETE cho `authenticated` vì admin UI ghi
-- `order_files` bằng JWT admin (`database.ts → insertOrderFiles`). Tầng chặn lab là
-- POLICY, không phải grant — nếu revoke, admin confirm thanh toán sẽ gãy.

-- -----------------------------------------------------------------------------
-- 8.2 Storage bucket `cad-files` — bỏ lab khỏi đường đọc tệp số
-- -----------------------------------------------------------------------------
do $do$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'SKIP cad-files policies: storage.objects không tồn tại';
    return;
  end if;

  -- 8.2a Đường CHÍNH XÁC theo order_files: chủ đơn hoặc admin (bỏ is_admin_or_lab).
  execute 'drop policy if exists vcube_cad_files_order_files_read on storage.objects';
  execute $pol$create policy vcube_cad_files_order_files_read on storage.objects
             for select to authenticated
             using (
               bucket_id = 'cad-files'
               and exists (
                 select 1 from public.order_files of
                   join public.orders o on o.id = of.order_id
                  where of.storage_path = storage.objects.name
                    and (o.user_id::text = (select auth.uid())::text
                         or public.is_admin())
               )
             )$pol$;
  raise notice 'OK cad-files: buyer/admin theo order_files (lab đã bị bỏ)';
end
$do$;

-- 8.2b (DB OWNER QUYẾT ĐỊNH — chưa bật) heuristic `orders.items LIKE name`.
-- Lý do drop: `orders.items` do client khai; chuỗi con dễ khớp rộng (SEC-GATE P1-5).
-- Lý do GIỮ: đơn digital legacy chưa có dòng `order_files` sẽ mất quyền tải.
-- Chạy preflight ở đầu §8; nếu số object legacy = 0 mới bỏ comment:
--   drop policy if exists vcube_cad_files_buyer_read on storage.objects;
-- Lưu ý: nếu drop, phải thêm lại tên này vào ghi chú allowlist `v_ok` trước lần
-- chạy lại `20261010_harden_rls.sql`, nếu không harden sẽ tạo lại policy cũ.

-- KHÔNG đổi `vcube_cad_files_admin_all` (admin, for all) — admin vẫn cần.
-- KHÔNG đổi `vcube_cad_files_digital_owner_rw` (designer `digital/<uid>/`) và
-- `vcube_cad_files_cad_owner_rw` (`cad/<uid>/`) — đúng phạm vi chủ file.

-- -----------------------------------------------------------------------------
-- 8.3 `get_my_order_files` — definer phải được THAY BODY (policy không che được)
-- -----------------------------------------------------------------------------
-- SECURITY DEFINER bỏ qua RLS ⇒ sửa policy 8.1 KHÔNG đủ. Body dưới đây giữ NGUYÊN
-- chữ ký + danh sách cột của bản deployed (`scripts/sql/2026-11-09-digital-delivery.sql`)
-- để `create or replace` không lỗi 42P13; chỉ đổi:
--   (1) `is_admin_or_lab()` → `is_admin()` + service_role
--   (2) `set search_path = public` → `public, pg_temp`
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
set search_path = public, pg_temp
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
   where (
           public.is_admin()
           or coalesce((select auth.jwt() ->> 'role'), '') = 'service_role'
           or o.user_id = (select auth.uid())
         )
     and (p_order_id is null or f.order_id = p_order_id)
   order by f.created_at desc;
$fn$;

comment on function public.get_my_order_files(text) is
  'VCUBE: file số của CHÍNH người gọi (+admin/service). Lab bị loại (P0-3). DRAFT W1-SEC 2026-11-12 — CHƯA ÁP.';

revoke all on function public.get_my_order_files(text) from public;
revoke all on function public.get_my_order_files(text) from anon;
grant execute on function public.get_my_order_files(text)
  to authenticated, service_role;

commit;

-- -----------------------------------------------------------------------------
-- 8.4 `finalize_digital_delivery` — MỘT nguồn định nghĩa
-- -----------------------------------------------------------------------------
-- KHÔNG định nghĩa lại ở đây. Bản vá P0-6 (đã bỏ `is_admin_or_lab()`) nằm ở
-- `docs/security/digital-delivery-guard.draft.sql`. Thứ tự: file đó TRƯỚC §8.3/§8.1
-- hoặc cùng transaction của DB owner — nhưng tuyệt đối không có 2 body khác nhau.
--
-- CẢNH BÁO CHUNG CHO DEFINER: `finalize_digital_delivery`, `get_my_order_files`,
-- `claim_guest_order`, `create_order_atomic`, `confirm_payment_atomic` đều
-- SECURITY DEFINER. Bất kỳ thay đổi policy nào cũng KHÔNG che được chúng; mỗi hàm
-- phải được review body riêng. `create_order_atomic`/`confirm_payment_atomic` đã
-- kiểm (SEC-DB §5) và không sửa trong W1-SEC.

-- -----------------------------------------------------------------------------
-- 8.5 `order_print_files` — đã siết trong §2 (policy `vcube_order_print_files_read`)
-- -----------------------------------------------------------------------------
-- Nhánh xưởng yêu cầu `verified_at is not null` + đơn chưa cancelled; nhánh buyer
-- giữ nguyên (chủ đơn thấy file mình vừa upload). Storage §4g cũng đã yêu cầu
-- verified trong helper `vcube_print_file_assigned_to_me`. Hai tầng phải khớp nhau.

-- -----------------------------------------------------------------------------
-- 8.6 RỦI RO CÒN LẠI (không hứa đã đóng)
-- -----------------------------------------------------------------------------
-- * Lab vẫn ĐỌC được `orders` của đơn được gán (đúng nghiệp vụ) ⇒ thấy PII khách.
--   Cắt cột PII cần view/RPC riêng (P0-3 mở rộng / W4).
-- * Buyer đọc `order_files` = thấy `storage_path` dạng text. Không phải URL ký; muốn
--   tải vẫn cần object policy. Signed URL ngắn hạn qua service = việc của W3 (P0-13).
-- * `digital_assets` vẫn admin-all + designer-own; admin thấy mọi path (chấp nhận,
--   nhưng phải có audit — chưa có bảng audit).
-- * Reassign xưởng: policy đọc theo `assigned_workshop_id` hiện tại ⇒ lab cũ MẤT quyền
--   ngay khi đổi assignment (đúng). Nhưng lab cũ có thể đã tải file trước đó — không
--   thu hồi được (chấp nhận; ghi vào hợp đồng xưởng).
-- * Object đã verify rồi bị ghi đè: `print-files` không có policy UPDATE ⇒ client
--   không overwrite; service_role thì bypass ⇒ job verify phải kiểm `object_version`.
--
-- -----------------------------------------------------------------------------
-- 8.7 NEGATIVE TESTS (local/staging)
-- -----------------------------------------------------------------------------
-- P3-N1 (âm). JWT labB (không được gán) `select * from public.order_files` ⇒ 0 dòng.
-- P3-N2 (âm). JWT labB gọi `select * from public.get_my_order_files(null)` ⇒ 0 dòng.
-- P3-N3 (âm). JWT labB `createSignedUrl` object thuộc đơn của labA ⇒ lỗi/không URL
--        (policy storage 0 dòng ⇒ Storage trả 400/403).
-- P3-N4 (âm, leo thang). JWT labB INSERT `order_files` (order labA, path bất kỳ)
--        ⇒ 42501/0 dòng (policy is_admin). Sau đó signed URL path đó vẫn fail.
-- P3-N5 (dương). JWT labA (được gán, đơn active, proof verified) đọc metadata
--        `order_print_files` + signed URL object `print-files` ⇒ OK. Với dòng
--        `verified_at is null` ⇒ không thấy metadata/không ký được URL.
-- P3-N6 (dương). JWT buyerA đọc `order_files` của đơn mình + `get_my_order_files`
--        ⇒ đúng các dòng của mình; không thấy đơn buyerB.
-- P3-N7 (âm). anon gọi REST `order_files` / `get_my_order_files` ⇒ 401/0 dòng.
-- P3-N8 (hồi quy admin). JWT admin xác nhận thanh toán (insert order_items +
--        order_files qua PostgREST như `orderService.confirmManualPayment`) ⇒ vẫn
--        thành công (chứng minh 8.1 không phá admin UI).
--
-- -----------------------------------------------------------------------------
-- 8.8 ROLLBACK §8
-- -----------------------------------------------------------------------------
-- begin;
--   -- 8.1 trả lại định nghĩa deployed (20261010_harden_rls.sql §5.4d)
--   drop policy if exists vcube_order_files_buyer_read on public.order_files;
--   create policy vcube_order_files_buyer_read on public.order_files
--     for select to authenticated
--     using (public.is_admin_or_lab() or exists (
--       select 1 from public.orders o
--        where o.id = order_files.order_id
--          and o.user_id::text = (select auth.uid())::text));
--   drop policy if exists vcube_order_files_staff_insert on public.order_files;
--   create policy vcube_order_files_staff_insert on public.order_files
--     for insert to authenticated with check (public.is_admin_or_lab());
--   drop policy if exists vcube_order_files_staff_update on public.order_files;
--   create policy vcube_order_files_staff_update on public.order_files
--     for update to authenticated
--     using (public.is_admin_or_lab()) with check (public.is_admin_or_lab());
--   -- 8.2a
--   drop policy if exists vcube_cad_files_order_files_read on storage.objects;
--   -- dán lại nguyên văn policy từ `20261010_harden_rls.sql` §8.3 (bản có is_admin_or_lab)
--   -- 8.3 khôi phục body đã chụp bằng pg_get_functiondef trước khi áp.
-- commit;
-- Lưu ý: rollback mở lại P0-3 (lab đọc mọi tệp số) ⇒ chỉ dùng khi 8.1/8.3 chặn nhầm
-- buyer/admin, và phải báo owner ngay.
-- ==============================================================================
