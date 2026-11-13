<!-- doc-meta: status=draft; verified=2026-11-12; owner=security -->
# B-5…B-10 — policy drafts (chưa áp)

> Các snippet dưới đây là **DRAFT**, chưa chạy. Cần DB owner review + staging.
> Không có secret/PII. Mỗi mục ghi điều kiện, rollback và test.

## B-6 — refund/revoke quyền tải

```sql
-- 1) payment_status thêm 'refunded' (NOT VALID → validate sau audit)
alter table public.orders drop constraint if exists orders_payment_status_chk;
alter table public.orders add constraint orders_payment_status_chk
  check (payment_status in ('awaiting_payment','paid','cod','cancelled','unpaid','refunded')) not valid;
-- validate sau khi đếm dữ liệu bẩn: alter table ... validate constraint ...

-- 2) order_files có cờ thu hồi
alter table public.order_files add column if not exists revoked_at timestamptz;
alter table public.order_files add column if not exists revoked_reason text;

-- 3) buyer chỉ đọc file chưa thu hồi
drop policy if exists vcube_order_files_buyer_read on public.order_files;
create policy vcube_order_files_buyer_read on public.order_files
  for select to authenticated
  using (
    public.is_admin() or (
      revoked_at is null and exists (
        select 1 from public.orders o
        where o.id = order_files.order_id and o.user_id::text = (select auth.uid())::text
      )
    )
  );
-- 4) RPC get_my_order_files thêm `and f.revoked_at is null`
-- 5) refund: RPC/trigger set revoked_at + điều chỉnh ledger; KHÔNG xoá object ngay.
```
Test: refund → buyer 0 file/RPC; admin vẫn thấy; cấp lại sau khi huỷ refund (nếu policy cho).

## B-7 — thu hẹp `digital_owner_rw`

Hiện `cad-files` policy `for all` trên `digital/<uid>/…` cho designer ghi đè object đã bán.
Draft: tách SELECT/INSERT/DELETE; **không UPDATE** object đã có `order_files` row trỏ tới;
nếu cần sửa, tạo path version mới.

```sql
drop policy if exists vcube_cad_files_digital_owner_rw on storage.objects;
-- select/insert/delete owner prefix; delete chặn khi object đã gắn order_files active
-- create policy ... using (bucket='cad-files' and foldername[1]='digital' and foldername[2]=auth.uid()
--   and not exists (select 1 from order_files f where f.storage_path=objects.name));
```
Test: designer overwrite object đã bán = 0/403; upload file mới = OK.

## B-8 — PII column grants cho lab

`authenticated` đang có SELECT toàn bảng `orders`; lab đọc được `secure_access_token`, email,
payment/payout. Draft: tạo view `lab_order_view` (cột tối thiểu: id, order_number, status,
stage, items, assigned_workshop_id, customer_name/phone/address cần giao) + RLS theo assigned;
revoke SELECT trực tiếp `orders` khỏi `authenticated` sau khi app chuyển sang view/RPC.
Không làm ngay vì app lab đang select `orders` trực tiếp.

## B-10 — bỏ heuristic `orders.items LIKE`

`vcube_cad_files_buyer_read` khớp `orders.items::text LIKE '%'||name||'%'` — dễ khớp rộng.
Sau khi backfill `order_files`, drop policy này; buyer chỉ đọc qua `order_files`.
Test: buyer cũ vẫn tải file qua `order_files`; path không có trong order_files = 0.

## B-5 — designer upload ảnh listing

`product-images` hiện public read, admin write. Draft: cho designer insert/update/delete
`product-images/<uid>/…`; ảnh listing vẫn public read; admin all.

```sql
create policy vcube_product_images_designer_rw on storage.objects
  for all to authenticated
  using (bucket_id='product-images' and foldername[1]=auth.uid()::text)
  with check (bucket_id='product-images' and foldername[1]=auth.uid()::text);
```
Kèm UI upload + validate MIME/size; **chưa** làm vì cần policy áp + Storage test.

## B-9 — test runtime

Dùng `RESTORE-WHITE-DB.md` + `V1-NEGATIVE-TEST-PLAN.md`; chỉ chạy trên project test có cleanup.
Hiện `VERIFIED_RUNTIME = 0`.
