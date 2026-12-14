<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# 2026-11-13 — Chốt chuỗi migration #14–#16 (blank-DB verification)

> **Snapshot lịch sử (đo 2026-11-13).** Các số đo trong file này giữ nguyên làm **bằng chứng áp DB trắng**, không sửa. Số hiện hành (2026-12-14): **16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 function thường trực · 14 định nghĩa trigger (34 instance)**. Lý do lệch storage: ngày 2026-11-13 #16 mới tách `digital_owner_rw` ⇒ 8 + (4−1) = **11**; repo hiện tách **cả** `cad_owner_rw` ⇒ 8 + (4−1) + (4−1) = **14**. Nguồn hiện hành: `AGENTS.md` §"Số liệu DB thực tế".

Ghi nhận kết quả kiểm chứng cho chuỗi **16 migration** trong `supabase/migrations/` sau khi
baseline được reorder (dependency) và #14/#15/#16 được đưa vào repo.

- **Ngày chạy:** 2026-11-13
- **Máy:** WSL2 Ubuntu-24.04, Docker 29.9.2, Supabase CLI 3.1.0
- **DB đích:** **DB trắng tạm** (`/tmp/opencode/chain3`, container `supabase_db_chain3`, port 54332)
  — **KHÔNG** áp lên project production / DB trong `.env`.
- **Kết luận:** `PASS` cho static gate + apply chuỗi + truy vấn xác minh.
  Mục "production parity" **NOT RUN** (xem §6).

## 1. Static gate

```bash
node scripts/a8-sql-syntax-check.mjs     # exit 0 — PASS
node scripts/lint-rls-migration.mjs      # exit 0 — PASS (policy public 90/90, storage 7/7)
node scripts/lint-rls-sources.mjs        # exit 0 — PASS (2 cảnh báo advisory có sẵn về view DEFINER)
```

`a8-sql-syntax-check` quét 16 migration + rollback + `supabase/scripts/*`: nháy / comment / ngoặc /
dollar-quote / transaction đều cân bằng.

## 2. Apply chuỗi trên DB trắng

```bash
TMP=/tmp/opencode/chain3
cd "$TMP" && npx supabase init --force          # config.toml, port đổi 543xx → 5433x để không đụng stack khác
cp <repo>/supabase/migrations/*.sql supabase/migrations/     # 16 file
npx supabase start                              # apply lần 1
npx supabase db reset                           # apply lại từ đầu (drop + recreate)
```

Output (rút gọn):

```
Applying migration 20260900_rls_helpers.sql
...
Applying migration 20261114_w21_containment.sql
Finished supabase db reset.
```

- Lần `start` và lần `db reset` đều **apply đủ 16/16 migration, 0 error**.
- `no files matched pattern: supabase/seed.sql` — bình thường: repo không có `supabase/seed.sql`.

## 3. Truy vấn xác minh (chạy qua `psql` trong container DB tạm)

### 3.1 Hàm / cột / policy theo brief

```sql
select proname from pg_proc
where proname in ('refund_order','allowed_order_transitions','confirm_payment_atomic','finalize_digital_delivery')
order by 1;
```
```
allowed_order_transitions
confirm_payment_atomic
finalize_digital_delivery
refund_order
(4 rows)
```

```sql
select column_name from information_schema.columns
where table_schema='public' and table_name='orders'
  and column_name in ('payment_status','status_stage_index','assigned_workshop_id') order by 1;
```
```
assigned_workshop_id
payment_status
status_stage_index
(3 rows)
```

```sql
select count(*) from pg_policies where schemaname='public' and tablename='orders';
```
```
5
```

### 3.2 Số đo toàn schema (đối chiếu bảng số liệu trong `AGENTS.md`)

| Hạng mục | Đo trên DB trắng | `AGENTS.md` | Khớp |
|---|---:|---:|---|
| Migration đã apply (`supabase_migrations.schema_migrations`) | 16 | 16 | ✅ |
| Bảng `public` (`relkind='r'`) | 33 | 33 | ✅ |
| View `public` | 2 | 2 | ✅ |
| Policy `public` | 97 | 97 | ✅ |
| Policy `storage` | 11 | 11 | ✅ |
| Policy `realtime` | 1 | 1 | ✅ |
| Hàm `public` (`prokind='f'`) | 32 | 32 | ✅ |
| Trigger repo tạo, chỉ trong `public` (không internal) | 33 | — (số phụ) | ➖ |
| Trigger repo tạo, + `trg_create_profile_for_new_user` trên `auth.users` | 34 | 34 | ✅ |
| Tên trigger distinct (33+1) | 14 | 14 | ✅ |
| Bảng `public` **không** bật RLS | 0 | 0 | ✅ |

Ghi chú đo đếm: `trg_create_profile_for_new_user` nằm trên `auth.users`, nên đếm riêng
`nspname='public'` ra 33 instance / 13 tên; cộng trigger đó ⇒ 34/14, đúng như tài liệu.
(Tổng số trigger không-internal của **toàn DB** là 46 vì còn trigger do Supabase quản lý ở
`auth`/`storage`/`realtime` — không tính vào số của repo.)

> **Số đo lịch sử:** hàng "Policy `storage`" = **11** là số đo DB trắng ngày 2026-11-13 (khi #16 chỉ tách `digital_owner_rw`). Repo hiện hành có **14** policy storage — xem block snapshot đầu file; không sửa số đo gốc.

## 4. Kiểm chứng hành vi (không chỉ tồn tại)

Chạy trên **DB tạm** bằng REST (secret key cục bộ ⇒ `auth.jwt()->>'role' = 'service_role'`,
đã xác nhận bằng một hàm đọc claims tạo tạm rồi drop):

| # | Thao tác | Kỳ vọng | Kết quả |
|---|---|---|---|
| A | INSERT `orders` với `payment_status='paid'` / `status_stage_index=5` | chặn bởi `fn_orders_insert_guard` (#16) | `42501 Không được tạo đơn ở trạng thái đã thanh toán.` ✅ |
| B | INSERT `orders` nấc 0, `unpaid` | cho phép | `201` ✅ |
| C | UPDATE nấc 0→5 + `paid` bằng secret key | service_role bypass stage gate ⇒ cho phép | `200` ✅ |
| D | Upsert lại chính đơn đó về nấc 0 (đường seed chạy lại) | không lỗi | `200` ✅ |
| E | UPDATE 0→5 khi **không** có claim service_role | chặn nhảy cóc | `42501 … không được nhảy cóc nấc sản xuất (0 → 5)` ✅ |
| F | +1 nấc, 2→3 khi `unpaid` | chặn | `42501 Chưa xác nhận thanh toán — không vào nấc sản xuất.` ✅ |
| G | +1 nấc, 2→3 khi `paid` nhưng `payment_method='cod'` | chặn | `42501 COD chưa bật.` ✅ |
| H | như G nhưng `bank_transfer` | cho phép | `UPDATE 1` ✅ |

Hàng test (`TEST-O00`) và hàm tạm đã `delete`/`drop`; DB tạm còn `orders = 0` hàng trước khi `stop`.

## 5. Seed mẫu ↔ trigger #16 (`scripts/seed-sample-data.mjs`)

Kiểm **tĩnh** (không chạy seed, không đụng production):

- Đơn được ghi ở `status='pending_payment'`, `status_stage_index=0`, `payment_status='unpaid'`
  ⇒ qua `fn_orders_insert_guard` (chỉ chặn `paid` / `stage>0`).
- Sau đó `applyOrderTargets()` nâng **từng nấc +1** (`1..stage`) và chỉ set `payment_status='paid'`
  khi `stage>=3` — khớp `fn_orders_stage_gate` (#15): cấm nhảy cóc, nấc ≥3 cần `paid`, chặn `cod`.
- `payment_method` do nấc quyết định: nấc ≥3 dùng `bank_transfer` (COD bị `fn_orders_stage_gate`
  chặn ở nấc ≥3), COD chỉ còn ở `DEMO-O02` nấc 2 để giữ nhánh UI COD. `payment_status` cuối cùng
  cũng suy từ nấc (`stage >= 3 ⇒ 'paid'`), có throw chặn trước khi ghi nếu lệch.
- Trước đây `DEMO-O03/O04` (nấc 5/6) giữ `cod` và chỉ qua được nhờ service_role bypass; điều đó làm
  `allowed_order_transitions` trả `false` và admin chuyển nấc 5→6 sẽ ăn `42501 COD chưa bật`.
  Đã sửa trong commit `fix(db): make demo seed satisfy stage-3 payment gate` (2026-11-13).
- Ghi chú (không phải lỗi): `orders.items` jsonb của seed **không** có khoá `productId`, nên
  `fn_orders_digital_price` (#16) phân loại các đơn mẫu là `pricing_source='legacy'`
  ⇒ `finalize_digital_delivery` sẽ **không** cấp file cho đơn mẫu. Đúng ý đồ (seed chỉ để xem UI,
  không giả vờ đã giao file số).

## 6. Không làm / giới hạn

- **NOT RUN — production parity:** chưa đối chiếu schema production với chuỗi migration này
  (Supabase project không được phép chạm trong task này). Số đo ở §3 chỉ đúng cho DB trắng dựng
  từ `supabase/migrations/`.
- **NOT RUN — `npm run check` / live RLS gate** (`verify-rls`, `inspect-db`): cần DB sống đã cấu hình.
- Không chạy `supabase/legacy/**`, không chạy file `*.draft.sql`, không apply lên DB trong `.env`.
- Stack tạm đã `npx supabase stop --no-backup`; thư mục `/tmp/opencode/chain3` chỉ còn file cấu hình,
  không chứa secret của project thật.
