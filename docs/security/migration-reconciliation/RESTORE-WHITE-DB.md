<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=security -->
# RESTORE WHITE DB — VCUBE (draft runbook)

> **Đã chạy thành công 12/11 trên Supabase local disposable** (Docker, không production) với chuỗi **14 file** đến #14.
> **2026-11-13:** chuỗi **16 file** (đến #16) apply lại sạch trên DB trắng — `docs/security/applied/2026-11-13-migration-chain.md`.
> Repo baseline đã được sửa 3 lỗi thứ tự DDL để apply sạch DB trắng (xem §0).
> Không chứa secret; dùng project ref riêng.

> **Số hiện hành (2026-12-14):** 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 function thường trực · 14 định nghĩa trigger / 34 instance. Các mốc "12/11 — 14 file đến #14" và "2026-11-13 — 16 file" dưới đây là **số đo lịch sử**, giữ nguyên làm bằng chứng; không sửa.

## 0. Sửa thứ tự DDL trong baseline (đã áp vào repo)

- `warranty_claims` và `order_files` (FK `orders`) được dời xuống sau block `create table orders`.
- `designer_profiles` được dời lên trước DO kiểm `designer_profiles_royalty_percent_chk`.
- Không đổi schema/cột; chỉ thứ tự tạo bảng. DB đã tồn tại vẫn no-op.

## 1. Thứ tự áp

| Bước | Nguồn | Kiểm tra |
|---:|---|---|
| 0 | Tạo project test trắng, bật extension cần thiết (uuid, pgcrypto), tạo bucket `cad-files`, `product-images` theo baseline | `supabase projects` / dashboard |
| 1 | `supabase/migrations/20260900_rls_helpers.sql` … `20261114_w21_containment.sql` (**16 file**, đúng thứ tự tên) | `select count(*) from supabase_migrations.schema_migrations` nếu dùng CLI |
| 2 | (không cần) scripts/sql — **#14** gộp 6 function drift + containment; **#15/#16** thêm stage gate/refund + W2.1 containment | `create_order_atomic`, `finalize_digital_delivery`, `fn_orders_stage_gate` tồn tại |
| 5 | Seed tối thiểu: 1 admin (bootstrap_admin), 1 lab profile, 1 designer, 1 buyer; 1 product digital + `digital_assets` + 1 order fixture | enum/role đúng |

> Lưu ý: **#14** đã gộp 6 function drift + containment. Kết quả `supabase db reset` PASS ngày 12/11 chỉ chứng minh chuỗi **14 file** đến #14. Chuỗi **16 file** (thêm `20261113_admin_containment.sql` + `20261114_w21_containment.sql`) được apply lại trên DB trắng ngày **2026-11-13** — xem `docs/security/applied/2026-11-13-migration-chain.md`.

## 2. Post-check (SELECT-only)

```sql
-- 1) guest insert có 7 điều kiện containment
select with_check from pg_policies
 where schemaname='public' and tablename='orders' and policyname='vcube_orders_guest_insert';

-- 2) finalize paid-only, không is_admin_or_lab
select pg_get_functiondef('public.finalize_digital_delivery(text,text)'::regprocedure);

-- 3) trigger stage gate tồn tại
select tgname from pg_trigger
 where tgrelid='public.orders'::regclass and tgname='trg_orders_stage_gate';

-- 4) lab không còn đọc order_files
select qual from pg_policies
 where schemaname='public' and tablename='order_files' and policyname='vcube_order_files_buyer_read';
```

## 3. Negative/positive tối thiểu (chạy trên DB test)

- anon INSERT `orders` paid/stage 3/assignment → 42501.
- guest INSERT hợp lệ → PASS.
- lab JWT đọc `order_files`/RPC → 0; admin → ≥1.
- lab PATCH 2→3 → 42501; admin → ALLOW.
- finalize unpaid → 0 file; paid → 1 file.
- warranty: lab đọc/sửa chỉ đơn assigned; customer insert non-owned → 42501.

## 4. Điều kiện chưa đóng

- Chưa có script tự động; chưa chạy `supabase db reset` trên project test.
- Chưa có `print-files` bucket/verifier (B-3), server-priced (B-2), refund/revoke (B-6).
- Sau khi DB trắng PASS mới được ghi `VERIFIED_RUNTIME`; hiện **0**.
