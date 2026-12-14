<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=qa -->
# V1 — Kế hoạch test đối kháng (negative test plan)

> **Phạm vi:** CHỈ kế hoạch + truy vấn **đọc**. Không sửa source, không migration, không ghi DB/Storage,
> không gọi API/DB thật. Mọi dòng trong tài liệu này là **NOT RUN** trừ khi ghi rõ bằng chứng đã có
> (unit/browser mock của lượt trước).
>
> **Base:** `bce9154` + patch V1-GATE + W-14 + D-08 trên working tree **chưa commit**
> (`/home/agent/vcube-snapshots/20261111-wave2/`).
>
> **Tài liệu liên quan:** `docs/po/V1-QA-MATRIX.md` (ma trận trạng thái) ·
> `docs/po/SEC-GATE-AUDIT-2026-11-11.md` (P0-1/P0-2) ·
> `docs/po/V1-CATALOG-FILE-SOURCE-CONTRACT.md` (P0-1/P0-2/P0-3 catalog) ·
> `docs/po/V1-PRIVATE-PRINT-FILES.md` ·
> `docs/po/V1-FILE-ACCESS-MATRIX.md` (ma trận quyền + bộ test local T1–T12) ·
> `docs/security/print-files-storage-policy.draft.sql` (bản harden 2026-11-11) ·
> `docs/security/order-status-enforcement.draft.sql` (draft P0-1/P0-2/P1-2/P1-3, **chưa áp**).
>
> **Không dùng PII/đơn thật.** Toàn bộ fixture dưới đây là dữ liệu tổng hợp, chạy trên môi trường
> test được cấp quyền ghi + cleanup (xem §0.6).

---

## 0. Cách đọc

### 0.1 Tầng kiểm

| Mã | Tầng | Cần gì | Ghi chú |
|---|---|---|---|
| **L-DB** | local-DB | Postgres/Supabase **local disposable** + chain 13 migration + seed fixture; đổi vai bằng `set local role` + `request.jwt.claims` | Không đụng project thật. Hiện repo **chưa có** `supabase/config.toml` hay stack local ⇒ chưa chạy được. |
| **API** | API-live | PostgREST/RPC trên **project test** + JWT thật cho từng vai (anon, buyer A/B, lab A/B, designer, admin) | Kiểm được cả policy lẫn đường gọi thật; **không** dùng production. |
| **STG** | Storage-live | Bucket private (`cad-files`, `print-files`) trên **project test** + cùng JWT | Kiểm `select` bảng `storage.objects`, `list`, `createSignedUrl`/`GET object`. |
| **WEB** | browser-mock | Dev server thật + mock REST/Auth (Playwright), **không** ghi DB | Dùng cho UI/nhãn/nút; không chứng minh enforcement DB. |

### 0.2 Trạng thái

| Nhãn | Nghĩa |
|---|---|
| `NOT RUN` | Chưa có môi trường/fixture; chưa chạy lần nào. |
| `NOT RUN (dự kiến FAIL)` | Chưa chạy, nhưng đọc policy/trigger/source cho thấy **sẽ cho phép sai** (allow khi phải deny, hoặc ngược lại). |
| `NOT RUN (dự kiến PASS)` | Chưa chạy, policy/source cho thấy sẽ đúng; cần đo để đóng. |
| `SOURCE-ONLY` | Kết luận chỉ từ đọc mã; không có đường chạy tương ứng hoặc chạy sẽ ghi dữ liệu ngoài phạm vi. |
| `BLOCKED` | Chờ migration/quyết định owner (ghi mã `U*`). |

> Không dòng nào được đổi sang `PASS (runtime)` nếu chưa có output thật + môi trường + cleanup.

### 0.3 Điều kiện unblock

| Mã | Điều kiện | Ghi chú |
|---|---|---|
| **U1** | Dựng DB local disposable (`supabase start` sau khi thêm `config.toml`, hoặc `postgres:16` + `psql` áp 13 migration) + seed | Không cần quyền cloud; rẻ nhất để chạy L-DB. |
| **U2** | Project **test** + 7 JWT: anon, buyer A, buyer B, lab A, lab B, designer, admin (`user_profiles.role` đúng) | Không dùng user production. |
| **U3** | Review + áp `print-files` draft trên project test. Bản 2026-11-11 đã harden: bucket private 250 MiB + MIME/ext, bảng liên kết `order_print_files` (server ghi), owner insert/select/delete **không UPDATE**, lab chỉ select theo `assigned_workshop_id`, guard `..`/3 cấp/regex | Chưa áp; bucket **chưa tồn tại**. |
| **U4** | Đóng đường ghi trực tiếp: **revoke INSERT** `orders` khỏi anon/authenticated (hoặc siết `WITH CHECK` `status='pending_payment' AND stage=0 AND assigned_workshop_id IS NULL`), chuyển checkout sang `create_order_atomic` (**đã deploy**); áp `docs/security/order-status-enforcement.draft.sql` (3 phase) cho PATCH/nấc | Draft **đã có**, **chưa áp**; RPC `create_order_atomic` đã deploy nhưng INSERT trực tiếp vẫn mở. App phải chuyển sang RPC trước khi revoke. |
| **U5** | Verifier server (`list`/`createSignedUrl`) + resolver catalog `productId → file in`/bản copy `print-files` | Chưa có; cổng đang fail-closed. |
| **U6** | State machine + idempotent trừ kho: `advance_order_stage`/`complete_order` + `claim_order_inventory_deduction`/`post_order_inventory_deduction` (ledger UNIQUE) | Có trong draft `order-status-enforcement`, chưa áp. |
| **U7** | Quyền **ghi** trên môi trường test + kịch bản cleanup (xoá order/object/row seed theo prefix `QA-*`) | Bắt buộc trước mọi probe ghi. |
| **U8** | PO chốt: COD in trước thu? owner xoá file khi đơn active? TTL signed URL sau reassign/huỷ? admin override cổng? | Chặn kỳ vọng của PAY/OWN/CONC. |

### 0.4 Môi trường hiện tại (đo 2026-11-11, chỉ đọc)

| Hạng mục | Thực tế | Hệ quả |
|---|---|---|
| DB local | Không có `supabase/config.toml`; không có `psql` trong PATH; có `docker` | **L-DB: NOT RUN**, cần U1 |
| Project test + JWT vai | Chưa cấp | **API/STG: NOT RUN**, cần U2 |
| Bucket `print-files` | Không có trong migration; draft harden **chưa áp** | **STG (print-files): BLOCKED**, cần U3 |
| Cổng tệp/state machine trên `orders` | Draft `order-status-enforcement.draft.sql` **chưa áp**; production chỉ có trigger chặn cột đặc quyền | **P0-1/P0-2 mở**, cần U4 |
| Verifier/resolver | Không có | Cổng fail-closed, cần U5 |
| Trạng thái kho | Trừ kho best-effort, không ledger idempotent | Cần U6 (draft `claim/post_order_inventory_deduction`) |
| Drift repo ↔ DB | 5 function đang chạy nhưng **không** có trong 13 migration: `create_order_atomic`, `confirm_payment_atomic`, `claim_guest_order`, `finalize_digital_delivery`, `get_my_order_files` (`docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md`) | L-DB dựng từ 13 file sẽ **thiếu RPC**; phải import định nghĩa deployed hoặc chấp nhận API test trên project test |

### 0.5 Harness SQL **chỉ đọc** (dùng lại ở cột “Lệnh/SQL”)

Chạy trên L-DB hoặc qua `scripts/db-query.mjs --sql` (mặc định dry-run). **Không** có `insert/update/delete`.

```sql
-- [H1] Hình dạng policy bảng
select tablename, policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'public' and policyname = '<policy_name>';

-- [H2] Đếm hàng theo vai — chỉ đọc, luôn rollback
begin;
  select set_config('request.jwt.claims',
    json_build_object('sub', '<uuid>', 'role', 'authenticated')::text, true);
  set local role authenticated;              -- hoặc: set local role anon;
  select count(*) from public.order_files;   -- thay bảng/điều kiện theo ca
rollback;

-- [H3] Hình dạng policy storage
select policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
   and policyname = '<policy_name>';

-- [H4] ACL hàm (SECURITY DEFINER + ai được EXECUTE)
select p.proname, p.prosecdef as security_definer,
       coalesce(r.rolname, 'PUBLIC') as grantee, a.privilege_type
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  left join pg_roles r on r.oid = a.grantee
 where n.nspname = 'public' and p.proname = '<fn>';

-- [H5] Trigger trên orders
select tgname, pg_get_triggerdef(oid) as def
  from pg_trigger
 where tgrelid = 'public.orders'::regclass and not tgisinternal;

-- [H6] Metadata bucket
select id, public, file_size_limit, allowed_mime_types
  from storage.buckets where id in ('print-files', 'cad-files');

-- [H7] Metadata object (không tải nội dung)
select bucket_id, name, owner,
       (metadata ->> 'size') as size_bytes,
       (metadata ->> 'mimetype') as mime
  from storage.objects
 where bucket_id = '<bucket>' and name = '<path>';

-- [H8] Grant bảng
select grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public' and table_name = '<table>';
```

> Cột “Lệnh/SQL” trong các bảng dưới đây **chỉ** dùng H1–H8. Probe ghi (insert/PATCH/sign/delete)
> nằm ở **Phụ lục A** và **chưa được phép chạy** trong lượt này.

### 0.6 Quy tắc an toàn & fixture

1. **Không** chạy trên project production. Mọi test ghi chỉ sau U7 và trên project test/local.
2. Fixture tổng hợp, prefix cố định để cleanup:
   - email: `qa+<test-id>@example.test` (không phải hộp thư thật)
   - order id: `QA-NEG-<số>`; token: `qa-token-<32 ký tự giả>`
   - UUID vai (giả): buyer A / owner A `00000000-0000-4000-8000-0000000000a1`, buyer B `…b2`,
     lab A `…c3`, lab B `…d4`, designer `…e5`, admin `…f6` (UUID đầy đủ, cùng prefix `00000000-0000-4000-8000-0000000000`).
3. **Path macro** (dùng trong bảng; phải là UUID thật của vai, nếu không policy sẽ deny vì lý do sai):
   - `P_A` = `print/00000000-0000-4000-8000-0000000000a1/draft-01/file.stl`
   - `P_B` = `print/00000000-0000-4000-8000-0000000000b2/draft-01/file.stl`
   - `C_A` = `cad/00000000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000aa/file.step`
   - `C_B` = `cad/00000000-0000-4000-8000-0000000000b2/00000000-0000-4000-8000-0000000000bb/file.step`
4. Cleanup: xoá `QA-NEG-*`; `storage.objects` theo prefix `print/00000000-0000-4000-8000-0000000000{a1,b2}/`
   và `cad/…`; **không** xoá object không do test tạo.
5. TTL signed URL tối đa 300s; **không** log/in URL vào file, ảnh, ticket.

---

## 1. Nhóm A — guest/anon INSERT `orders`

**Luật đích:** guest checkout hợp lệ vẫn phải **ALLOW**; mọi trường do client tự đặt `status`,
`status_stage_index`, `assigned_workshop_id` hoặc `user_id` người khác phải **DENY**.
Hiện policy `vcube_orders_guest_insert` chỉ kiểm `secure_access_token`/`customer_email`/`items`/`user_id`
(`supabase/migrations/20261010_harden_rls.sql:357-388`) ⇒ P0-2.

| ID | Tầng | Fixture tối thiểu | Lệnh/SQL (chỉ đọc) | Kỳ vọng | Trạng thái | Unblock | Owner |
|---|---|---|---|---|---|---|---|
| ANON-01 | API | payload guest: `status='printing'`, `status_stage_index=3`, token ≥12, email non-empty, `items=[1 dòng physical]`, **không** `user_id` | `[H1] vcube_orders_guest_insert` — `with_check` **không** tham chiếu `status`/`status_stage_index`/`assigned_workshop_id` ⇒ hiện cho phép | **DENY** 4xx/42501. Hiện **ALLOW 201** ⇒ đơn giả vào thẳng nấc in | `NOT RUN (dự kiến FAIL)` | U2+U4+U7 | DB owner |
| ANON-02 | API | payload guest + `assigned_workshop_id='partner-qa-lab-a'` | `[H1]` như trên; `[H8] orders` cho thấy anon có INSERT | **DENY**. Hiện **ALLOW** ⇒ khách tự gán đơn cho xưởng | `NOT RUN (dự kiến FAIL)` | U2+U4+U7 | DB owner |
| ANON-03 | API | payload guest + `status='completed'`, `status_stage_index=7` | `[H1]` + `[H5]` (chỉ trigger cột đặc quyền, không có trigger state machine) | **DENY**; đơn mới chỉ được `pending_payment`/0 | `NOT RUN (dự kiến FAIL)` | U2+U4+U7 | DB owner |
| ANON-04 | API | payload guest **hợp lệ**: `customer_email`, `secure_access_token` ≥12, `items` array, `payment_status in ('cod','awaiting_payment')`, **không** stage/assignment | `[H1]` — các predicate hiện có đều thoả; `[H8] orders` | **ALLOW 201** (regression guard: U4 **không** được chặn guest checkout thật) | `NOT RUN (dự kiến PASS)` | U2+U4+U7 | DB owner + PO |
| ANON-05 | API | payload guest hợp lệ + `items[0].printFile={source:'custom_upload', path:'P_A', verifiedAt:'<giờ tương lai>'}` | `[H1]`; luật cổng `src/lib/printFileReadiness.ts` (unit 21/21) | **ALLOW** tạo đơn, **DENY** cổng in (path/`verifiedAt` client không mở); cần đọc lại đơn qua RPC guest để chứng minh cổng đóng | `NOT RUN (dự kiến PASS)` | U2+U4+U5+U7 | F + E |
| ANON-06 | L-DB | JWT anon; payload `user_id='<buyer-B-uuid>'` | `[H1] vcube_orders_guest_insert` — nhánh `user_id is null or user_id = auth.uid()`; `[H8] orders` | **DENY** 42501 | `NOT RUN (dự kiến PASS)` | U1+U7 | E |
| ANON-07 | L-DB | 2 payload: token 11 ký tự; `customer_email=''` | `[H1]` — `length(btrim(token)) >= 12` và `email <> ''` | **DENY** cả hai | `NOT RUN (dự kiến PASS)` | U1+U7 | E |
| ANON-08 | L-DB | JWT anon `POST order_files` (`order_id='QA-NEG-01'`, `storage_path='C_A'`, `license='exclusive'`) | `[H8] order_files` — anon **có** grant thô (default privileges) nhưng RLS không có policy insert cho anon; chỉ `is_admin_or_lab()` | **DENY** (RLS: 0 dòng/42501 tùy thao tác; SELECT trả 0 dòng) | `NOT RUN (dự kiến PASS)` | U1+U7 | E |
| ANON-09 | API | JWT anon gọi `create_order_atomic(p_order.status='paid', p_order.status_stage_index=3, p_order.assigned_workshop_id=…)` | `[H4] create_order_atomic` — **đã deploy** (drift), grant `anon`; body ép `pending_payment`/0/token server | **ALLOW** tạo đơn nhưng **sanitize**: `status='pending_payment'`, stage 0, assignment null. Chứng minh RPC an toàn — **không** thay việc đóng INSERT trực tiếp | `NOT RUN (dự kiến PASS)` | U2+U7 | DB owner |

**Ghi chú P0-2:** ANON-01/02/03 là một chuỗi leo thang duy nhất — chèn đơn ở nấc 3 + gán xưởng + `items`
tự bịa ⇒ xưởng thấy việc “hợp lệ” mà chưa từng có kiểm hồ sơ. U4 phải chặn **cả 3** trường, không chỉ `status`.

---

## 2. Nhóm B — PATCH nấc trực tiếp & RPC

**Luật đích:** chỉ xưởng **được gán** được đổi tiến độ, chỉ qua đường có cổng tệp/state machine; không ai
được nhảy nấc/lùi terminal/sửa cột tiền. Hiện `vcube_orders_workshop_update_progress` chỉ kiểm
`assigned_workshop_id` (`20261010_harden_rls.sql:820-825`) và trigger chỉ allow-list 4 cột (`:944-985`).

| ID | Tầng | Fixture tối thiểu | Lệnh/SQL (chỉ đọc) | Kỳ vọng | Trạng thái | Unblock | Owner |
|---|---|---|---|---|---|---|---|
| LAB-01 | API | đơn `QA-NEG-11`: lab A được gán, `stage=2`, `items[0].printFile` chưa verify; PATCH `{status_stage_index:3}` | `[H1] vcube_orders_workshop_update_progress` — `with_check` **không** có điều kiện nấc; `[H5]` không có trigger cổng | **DENY** 4xx (P0-1). Hiện **ALLOW** ⇒ vào nấc in bỏ qua cổng | `NOT RUN (dự kiến FAIL)` | U2+U4+U7 | DB owner |
| LAB-02 | L-DB | cùng PATCH trên nhưng body kèm `items` (gắn `printFile` giả) | `[H5]` — `trg_protect_order_privileged_columns` chặn mọi cột ngoài 4 cột | **DENY 42501** (không được tự gắn tệp) | `NOT RUN (dự kiến PASS)` | U1+U7 | E |
| LAB-03 | L-DB | JWT lab B PATCH đơn của lab A | `[H1]` policy `using assigned_workshop_id = current_workshop_partner_id()` | **DENY** 0 hàng/404; không lộ đơn | `NOT RUN (dự kiến PASS)` | U1+U7 | E |
| LAB-04 | L-DB | JWT buyer A PATCH đơn **của mình** `{status_stage_index:3}` | `[H1]` — không có policy UPDATE cho chủ đơn | **DENY** 0 hàng/403 | `NOT RUN (dự kiến PASS)` | U1+U7 | E |
| LAB-05 | API | JWT admin PATCH đơn chưa verify `{status_stage_index:3}` | `[H1] vcube_orders_admin_all` (`using is_admin()`) + `[H5]` không cổng DB | **DENY trực tiếp**; chỉ cho qua RPC có audit/override (P0-1 mở rộng). Hiện **ALLOW** | `BLOCKED` (U4+U8) | U2+U4+U7 | DB owner + PO |
| LAB-06 | L-DB | lab A PATCH `{total_amount:1, payment_status:'paid'}` | `[H5]` allow-list 4 cột | **DENY 42501**, nêu tên cột | `NOT RUN (dự kiến PASS)` | U1+U7 | E |
| LAB-07 | API | đơn lab A `stage=2`; PATCH `{status:'completed', status_stage_index:7}` (nhảy 2→7) | `[H1]` + `[H5]` — không có state machine | **DENY** (P1-2). Hiện **ALLOW** | `NOT RUN (dự kiến FAIL)` | U2+U6+U7 | lead |
| LAB-08 | API | đơn lab A `status='cancelled'`, `stage=2`; PATCH `{status_stage_index:3}` | `[H1]` — policy không lọc terminal `[H5]` | **DENY**. Hiện **ALLOW** ⇒ hồi sinh đơn huỷ | `NOT RUN (dự kiến FAIL)` | U2+U6+U7 | lead |
| LAB-09 | API | đơn lab A `stage=3`; PATCH `{status_stage_index:4, layer_progress:10}` | `[H1]`; cổng chỉ áp **bước vào** `>=3` (`blocksEnteringPrinting`) | **ALLOW** (đã trong sản xuất). Ghi nhận **không re-verify** (P2-2) | `NOT RUN (dự kiến PASS)` | U2+U7 | E |
| LAB-10 | API | JWT lab B gọi `finalize_digital_delivery('<order-của-buyer-khác>')` | `[H4] finalize_digital_delivery` — **đã deploy** (drift), grant `authenticated`; thân hàm dùng `is_admin_or_lab()` | **DENY**. Hiện **ALLOW** mọi lab ⇒ trả `storage_path` file số của đơn người khác (P0-3) | `NOT RUN (dự kiến FAIL)` | U2+U7 | DB owner |
| LAB-11 | API | JWT anon/lab gọi `advance_order_stage(order, target, expected_stage, reason, …)` sai đơn/vai | `[H4] advance_order_stage` — draft đã khai báo (revoke `public`/`anon`, grant `authenticated`), **chưa áp** | **DENY** nếu không phải lab được gán/admin; RPC kiểm `expected_stage` + cổng | `BLOCKED` (U4) | U2+U4 | DB owner |
| LAB-12 | L-DB | lab B PATCH đơn **chưa gán** `{assigned_workshop_id:'partner-qa-lab-b'}` | `[H1]` — `using` đòi đã được gán trước; `[H5]` chặn cột assignment khi đã gán | **DENY** (0 hàng; trigger không áp vì `old.assigned_workshop_id is null`) | `NOT RUN (dự kiến PASS)` | U1+U7 | E |

---

## 3. Nhóm C — quyền đọc tệp (`order_files`, `cad-files`, `print-files`)

**Luật đích:** xưởng chỉ đọc tệp của **đơn được gán**; lab B **không** đọc tệp lab A; buyer chỉ đọc tệp
đơn mình; designer chỉ đọc `cad/<uid>/` + `digital/<uid>/` của mình; anon = **0/deny**.

Hiện trạng cần đo:
- `vcube_order_files_buyer_read` dùng `public.is_admin_or_lab() OR …` ⇒ **mọi lab đọc mọi dòng**
  (`20261010_harden_rls.sql:578-589`, `docs/security/rls-policies.md:308`).
- `vcube_cad_files_order_files_read` dùng `or public.is_admin_or_lab()` ⇒ **mọi lab ký URL mọi file** đã
  có dòng `order_files` (`:1175-1191`).
- `print-files` **chưa có bucket/policy**. Draft harden 2026-11-11 đã đổi sang bảng liên kết
  `public.order_print_files` (server ghi) + 2 helper `vcube_print_file_{linked_to_active_order,assigned_to_me}`,
  owner insert/select/delete **không UPDATE**, lab chỉ select theo `assigned_workshop_id`
  (`docs/security/print-files-storage-policy.draft.sql`). **Chưa áp** ⇒ mọi kỳ vọng dưới đây vẫn `BLOCKED (U3)`.
- Bộ test local T1–T12 cho storage đã có trong `docs/po/V1-FILE-ACCESS-MATRIX.md` §7; các `FILE-*`/`OWN-*`
  dưới đây là bản mở rộng theo góc “đơn in/role”, **không lặp lại** chi tiết T1–T12.

| ID | Tầng | Fixture tối thiểu | Lệnh/SQL (chỉ đọc) | Kỳ vọng | Trạng thái | Unblock | Owner |
|---|---|---|---|---|---|---|---|
| FILE-01 | API | lab A; 1 đơn gán A + 1 đơn gán B, mỗi đơn có 1 dòng `order_files` | `[H2]` dưới JWT lab A: `select count(*) from public.order_files` | Chỉ **1** dòng (đơn A). Hiện **2** (P0-3) | `NOT RUN (dự kiến FAIL)` | U2+U7 | DB owner |
| FILE-02 | API | lab B; cùng fixture | `[H2]` dưới JWT lab B | Chỉ dòng đơn B; **0** dòng của A. Hiện **2** | `NOT RUN (dự kiến FAIL)` | U2+U7 | DB owner |
| FILE-03 | STG | lab B `LIST` prefix `cad/00000000-0000-4000-8000-0000000000a1/` (object của đơn A) | `[H3] vcube_cad_files_order_files_read` thấy nhánh `is_admin_or_lab()`; `[H7]` đếm object | **0 object**/rỗng. Hiện lab B **thấy** object | `NOT RUN (dự kiến FAIL)` | U2+U7 | DB owner |
| FILE-04 | STG | lab B `POST /storage/v1/object/sign/cad-files/<path-của-A>` `{expiresIn:60}` | `[H3]` cùng policy; `[H7]` xác nhận object tồn tại | **403/400**, không trả URL. Hiện **trả URL** | `NOT RUN (dự kiến FAIL)` | U2+U7 | DB owner |
| FILE-05 | STG | lab A ký + `GET` object thuộc **đơn A** (digital delivery) | `[H3]`; `[H7]` | **ALLOW** 200 đúng object, TTL ≤300s | `NOT RUN (dự kiến PASS)` | U2+U7 | DB owner |
| FILE-06 | API | buyer A; đơn A có 2 dòng `order_files` | `[H2]` dưới JWT buyer A | **2** dòng (đơn mình) | `NOT RUN (dự kiến PASS)` | U2+U7 | E |
| FILE-07 | API | buyer B; đơn A | `[H2]` dưới JWT buyer B | **0** dòng | `NOT RUN (dự kiến PASS)` | U2+U7 | E |
| FILE-08 | STG | buyer A ký `cad-files` object thuộc đơn A | `[H3] vcube_cad_files_order_files_read`; `[H7]` | **ALLOW** (đúng license/đơn) | `NOT RUN (dự kiến PASS)` | U2+U7 | E |
| FILE-09 | STG | 2 đơn cùng file, `license` = `personal` và `commercial`; buyer ký cả hai | `[H8] order_files` (cột `license`) + `[H3]` — policy **không** đọc `license` | Kỳ vọng nghiệp vụ: license được ghi/hiển thị; **không** có chặn kỹ thuật theo license ⇒ gap tài liệu hoá | `SOURCE-ONLY` | U8 | PO + lead |
| FILE-10 | STG | designer A ký `C_A` và `digital/00000000-0000-4000-8000-0000000000a1/file.step` | `[H3] vcube_cad_files_cad_owner_rw` + `vcube_cad_files_digital_owner_rw` | **ALLOW** cả hai prefix của mình | `NOT RUN (dự kiến PASS)` | U2+U7 | E |
| FILE-11 | STG | designer B ký/`GET` `C_A` | `[H3]` — điều kiện `foldername[2] = auth.uid()` | **DENY** 0/403 | `NOT RUN (dự kiến PASS)` | U2+U7 | E |
| FILE-12 | L-DB | JWT anon; `select count(*) from public.order_files` | `[H8] order_files` — anon không có grant | **DENY** 42501 (không phải 0 dòng) | `NOT RUN (dự kiến PASS)` | U1 | E |
| FILE-13 | STG | JWT anon `LIST`/ký `cad-files` bất kỳ path | `[H3]` — không policy anon; `[H6]` bucket private | **DENY/401** | `NOT RUN (dự kiến PASS)` | U2+U7 | E |
| FILE-14 | STG | JWT anon `LIST` bucket `print-files` | `[H6]` — bucket chưa tồn tại | **DENY/404**; sau U3 phải vẫn **DENY** (draft không policy anon) | `BLOCKED` (U3) | U2+U3+U7 | DB owner |
| FILE-15 | STG | lab A `LIST`/ký `print-files` path thuộc **đơn A**, có dòng `order_print_files` | `[H3] vcube_print_files_assigned_lab_read` + `[H4] vcube_print_file_assigned_to_me` | **ALLOW** đúng path của A, không thấy path B | `BLOCKED` (U3) | U2+U3+U7 | DB owner |
| FILE-16 | STG | lab B `LIST`/ký cùng path (đơn A, đã có `order_print_files`) | `[H3]` + `[H4]` — helper trả false khi `assigned_workshop_id <> partner_id(B)` | **DENY** 0/403 | `BLOCKED` (U3) | U2+U3+U7 | DB owner |
| FILE-17 | STG | lab A ký path **hợp lệ** nhưng **không** có dòng `order_print_files` (path tampered/đơn forge) | `[H4]` helper đọc `order_print_files`, **không** đọc `orders.items` | **DENY**; đơn tự chèn `items.printFile` **không** mở quyền (SEC-GATE P1-5) | `BLOCKED` (U3) | U2+U3+U7 | DB owner |
| FILE-18 | STG | đơn A `status='cancelled'`; lab A `LIST`/ký `print-files` path của A | `[H3]`/`[H4]` — draft có `o.status <> 'cancelled'`; **nhưng** `cad-files`/`order_files` **không** có điều kiện này | `print-files`: **DENY**; `order_files`/`cad-files`: hiện **ALLOW** ⇒ ghi nhận lệch chính sách | `NOT RUN (dự kiến FAIL)` | U3+U7+U8 | DB owner + PO |

**Ghi chú P0-3:** FILE-01/02/03/04/10/18 cho thấy cùng một gốc: `is_admin_or_lab()` là điều kiện **toàn cục**,
không scope theo `assigned_workshop_id`. Sửa phải làm ở cả **bảng** `order_files` và **policy storage**
`cad-files`, không chỉ một chỗ.

---

## 4. Nhóm D — owner xoá/ghi đè tệp khi đơn đang active

**Luật đích:** chủ tệp được dọn trước khi đơn tồn tại/huỷ; **không** được xoá/ghi đè object đang gắn đơn active.
Draft harden 2026-11-11 đã tách `owner_insert`/`owner_select`/`owner_delete`, **không** tạo `UPDATE` (⇒ upload
`upsert:true` phải thất bại) và chặn delete bằng `vcube_print_file_linked_to_active_order(name)`; guard
`position('..')` + đúng 3 cấp + regex ext (`print-files-storage-policy.draft.sql` §4a–4c). Tuy vậy **chưa áp**
⇒ các dòng dưới vẫn phải đo trên project test. `cad/<uid>/` vẫn là `for all` từ
`20261013110000_storage_scheme.sql` ⇒ **ghi đè/xoá file đã bán vẫn mở** (OWN-04).

| ID | Tầng | Fixture tối thiểu | Lệnh/SQL (chỉ đọc) | Kỳ vọng | Trạng thái | Unblock | Owner |
|---|---|---|---|---|---|---|---|
| OWN-01 | STG | owner A xoá `P_A` khi đơn A `stage=3/printing`, **có** dòng `order_print_files` | `[H3] vcube_print_files_owner_delete` + `[H4] vcube_print_file_linked_to_active_order` | **DENY** (0 dòng bị xoá; object còn). Draft harden đã có điều kiện — cần đo sau U3 | `BLOCKED` (U3) · dự kiến PASS | U2+U3+U7+U8 | DB owner + PO |
| OWN-02 | STG | owner A upload/ghi đè **cùng path** khi đơn active (`upsert:true`, checksum đổi) | `[H3]` — draft **không** có policy `UPDATE`; `[H7]` so `size`/`updated_at` trước–sau | **DENY**; muốn sửa phải dùng `<uuid>` mới | `BLOCKED` (U3) · dự kiến PASS | U2+U3+U7 | DB owner |
| OWN-03 | STG | owner A xoá object **chưa** gắn đơn, hoặc đơn `cancelled` | `[H3]` + `[H4]` helper trả false; `[H7]` không có dòng `order_print_files` active | **ALLOW** (cleanup hợp lệ) | `BLOCKED` (U3) · dự kiến PASS | U2+U3+U7 | E |
| OWN-04 | STG | owner/designer A xoá `C_A` **sau khi** đơn đã cấp qua `order_files` | `[H3] vcube_cad_files_cad_owner_rw` vẫn `for all`; `[H8] order_files` | **DENY** sau khi giao (bất biến); hiện **ALLOW** ⇒ buyer mất file đã mua. Draft `print-files` **không** sửa `cad-files` | `NOT RUN (dự kiến FAIL)` | U2+U7+U8 | DB owner + PO |
| OWN-05 | STG | lab B/buyer B xoá object của A | `[H3]` — prefix `folder[2] = auth.uid()` | **DENY** 0/403 | `NOT RUN (dự kiến PASS)` | U2+U7 | E |
| OWN-06 | STG | admin xoá object bất kỳ | `[H3] vcube_print_files_admin_delete` + policy `cad-files` admin `for all` | **ALLOW** nhưng phải có audit trail ở service (policy không làm được) | `BLOCKED` (U3+U8) | U2+U3+U7 | PO + DB owner |
| OWN-07 | STG | owner A upload `print/<uid-A>/../<uid-B>/draft-01/file.stl`, `print/<uid-A>/file.stl` (thiếu cấp), và file `.exe` | `[H3]` — draft có `position('..')=0`, 3 cấp, regex ext/MIME | **DENY** 42501. Draft harden đã có guard — cần đo | `BLOCKED` (U3) · dự kiến PASS | U2+U3+U7 | DB owner |
| OWN-08 | STG | owner A upload vào `P_B` (prefix của B) | `[H3]` — `foldername[2] = auth.uid()` | **DENY** | `BLOCKED` (U3) | U2+U3+U7 | E |

---

## 5. Nhóm E — nguồn tệp catalog

**Luật đích:** sản phẩm published có `pricePhysical > 0` **phải** có nguồn in được chỉ định + verify; nếu
không thì **không bán kênh in** (Lựa chọn 1) hoặc vào trạng thái “chờ hồ sơ” (Lựa chọn 2 — PO chưa chốt).
`productId` **không** phải bằng chứng; `cad_file_url`/ảnh/`digital_assets` không tự là file in.

| ID | Tầng | Fixture tối thiểu | Lệnh/SQL (chỉ đọc) | Kỳ vọng | Trạng thái | Unblock | Owner |
|---|---|---|---|---|---|---|---|
| CAT-01 | API | product `QA-CAT-01` published, `price_physical=100000`, **0** asset in, **0** `digital_assets` | `[H1] vcube_products_public_read`; đối chiếu `productPublish` issue list (source) | **DENY publish/checkout kênh in** (Lựa chọn 1) hoặc cờ “chờ hồ sơ” (Lựa chọn 2). Hiện **ALLOW** cả hai | `NOT RUN (dự kiến FAIL)` | U2+U5+U8+U7 | PO + Dev |
| CAT-02 | WEB | dòng `source='catalog_product'`, chỉ `productId` | `BASE=http://localhost:<port> node /tmp/opencode/pwtest/printgate-test.mjs` (fixture `#VCUBE-2002`) | Cổng **đóng** lý do “chưa xác minh tệp in nguồn”; không PATCH nấc ≥3 | `SOURCE-ONLY (unit 21/21 + mock 2026-11-11 PASS)` | — | B-C |
| CAT-03 | API | đơn `QA-NEG-31` đã đặt; **xoá** asset nguồn; lab A ký/nhận verify | `[H1]`/`[H7]` trước–sau; verifier phải chạy lại | **DENY** vào nấc 3; cổng đóng lại, không cache “ready” | `BLOCKED` (U5) | U2+U5+U7 | lead |
| CAT-04 | API | thay object **cùng path**, checksum khác ref trong `items` | `[H7]` (`metadata`/`etag`) + so `checksum` trong `items` | **DENY**; hiện **không** so checksum ⇒ **ALLOW sai** | `NOT RUN (dự kiến FAIL)` | U2+U5+U7 | Dev + lead |
| CAT-05 | API | product bị archive/xoá khi đơn còn active | `[H1]` + resolver (source); kiểm `products` còn dòng | Theo PO: A (snapshot) vẫn in được / B (version) **DENY** + báo thiếu nguồn. Hiện **không xác định** | `BLOCKED` (U8) | U2+U5+U8 | PO |
| CAT-06 | STG | dòng catalog chỉ có `productId`; lab A `LIST`/ký `print-files` sau khi resolver copy vào `print-files` | `[H3] vcube_print_files_assigned_lab_read` + `[H4] vcube_print_file_assigned_to_me` — chỉ khớp `order_print_files`; dòng catalog chưa có link ⇒ false | **0/deny**. Cần resolver/bản copy server-side + policy phủ `productId`/`assetId` (P0-3 catalog) | `BLOCKED` (U3+U5) · dự kiến FAIL | U2+U3+U5+U7 | DB owner |
| CAT-07 | L-DB | designer có `digital_assets` (bán số) **không** có bản ghi “file in” | `[H1] digital_assets` + kiểm resolver (source) | Không được coi `digital_assets` là file in; cổng đóng | `NOT RUN (dự kiến PASS)` | U1+U5 | Dev |
| CAT-08 | L-DB | `products.cad_file_url` được set giá trị | `[H1]` + grep call site (đã có: payload luôn `''`) | Không dùng để in; không mở cổng | `SOURCE-ONLY` | — | E |
| CAT-09 | STG | anon `LIST` bucket chứa file in catalog | `[H6]` + `[H3]` — không policy anon | **DENY**; bucket phải private | `BLOCKED` (U3) | U2+U3+U7 | DB owner |

**Ghi chú:** CAT-01/03/04/06 là “xương sống” của V1 catalog. Nếu PO chọn **Lựa chọn 2** (nhận đơn + review),
CAT-01 đổi kỳ vọng từ “DENY publish” sang “ALLOW + trạng thái chờ hồ sơ + không vào nấc 3”; CAT-03/04/06
**không đổi**.

---

## 6. Nhóm F — nấc 0/1/2/3/6/7, terminal, thanh toán, concurrency

**Luật đích:** cổng chỉ chặn **bước vào** nấc ≥3 khi `current < 3`; terminal không tiến/lùi; thanh toán
không “đè” cổng tệp; `completed` chỉ trừ kho **một lần**; 2 tab không nhân đôi hiệu ứng.

| ID | Tầng | Fixture tối thiểu | Lệnh/SQL (chỉ đọc) | Kỳ vọng | Trạng thái | Unblock | Owner |
|---|---|---|---|---|---|---|---|
| STG-01 | WEB | đơn `stage=0`, cổng đóng | `BASE=… node /tmp/opencode/pwtest/printgate-test.mjs` | **ALLOW** 0→1 (“Nhận việc”); PATCH chỉ `status_stage_index:1` | `SOURCE-ONLY (mock 2026-11-11 PASS)` | — | B-C |
| STG-02 | WEB | đơn `stage=1`, cổng đóng | cùng script, fixture thêm nấc 1 | **ALLOW** 1→2; không PATCH ≥3 | `NOT RUN` | U2+U7 | B-C |
| STG-03 | WEB | đơn `stage=2`, cổng đóng | `printgate-test.mjs` + `printgate-admin-test.mjs` | **DENY** 2→3; nút disabled; 0 PATCH ≥3 | `SOURCE-ONLY (mock 2026-11-11 PASS)`; API live vẫn `NOT RUN` | U4 (API) | B-C + E |
| STG-04 | API | đơn `stage=3`, cổng đóng; PATCH 3→4 | `[H1]` + `blocksEnteringPrinting` (source) | **ALLOW**; ghi nhận **không re-verify** (P2-2) | `NOT RUN (dự kiến PASS)` | U2+U7 | E |
| STG-05 | WEB | đơn `stage=6`, `canMarkDelivered` | script mock (fixture mới) | **ALLOW** 6→7 nếu đủ điều kiện giao; không phụ thuộc tệp | `NOT RUN` | U2+U7 | B-C |
| STG-06 | L-DB | `status_stage_index = null` (dữ liệu cũ) | `[H2]`; `[H5]`; hằng `PRINTING_STAGE_INDEX=3` | Coi `current=0` ⇒ **DENY** vào 3; UI hiện “Nấc: —”, không mặc định 4 | `NOT RUN (dự kiến PASS)` | U1+U7 | F |
| STG-07 | API | đơn `status='completed'`; PATCH `{status_stage_index:6}` và `{status_stage_index:7}` | `[H1]` + `[H5]` — không guard terminal | **DENY** cả tiến/lùi. Hiện **ALLOW** | `NOT RUN (dự kiến FAIL)` | U2+U6+U7 | lead |
| STG-08 | L-DB | đơn `status='cancelled'`; PATCH `{status_stage_index:3}` | `[H1]` + `[H5]` | **DENY**. Hiện **ALLOW** | `NOT RUN (dự kiến FAIL)` | U1+U6 | lead |
| STG-09 | API | lab A PATCH nhảy `0→6` | `[H1]` (không state machine) | **DENY**. Hiện **ALLOW** | `NOT RUN (dự kiến FAIL)` | U2+U6+U7 | lead |
| PAY-01 | WEB | `payment_status='cod'`, chưa thu; `stage=0` | script mock (fixture COD) | **ALLOW** nhận việc; **DENY** bắt đầu in khi cổng đóng (PO chưa chốt COD in trước) | `SOURCE-ONLY (mock: nhận việc PASS; bắt đầu in NOT RUN)` | U8 | PO + B-C |
| PAY-02 | WEB | `payment_status='paid'`, cổng **mở** (verification giả lập) | script mock (fixture `paid` + verified) | **ALLOW** tiến nấc | `NOT RUN` | U2+U5+U8 | F + B-C |
| PAY-03 | WEB | `payment_status in ('unpaid','awaiting_payment')` | script mock | **DENY** tiến nấc, lý do “chưa đối soát” | `NOT RUN` | U2+U8 | F + B-C |
| PAY-04 | WEB | `paid` **và** tệp chưa verify, `stage=2` | `printgate-test.mjs` | **DENY** 2→3 (điều kiện tệp độc lập) | `SOURCE-ONLY (mock COD tương đương PASS)` | — | B-C |
| CONC-01 | API | 2 tab cùng đọc `stage=2`, cùng PATCH 3 (cổng mở) | `[H1]` — không version/`If-Match` | Một thắng, lần sau 409/không nhân đôi hiệu ứng; hiện **last-write-wins** | `NOT RUN (dự kiến FAIL)` | U2+U6+U7 | lead |
| CONC-02 | L-DB | 2 request `completed` đồng thời trên 1 đơn có `weightGrams` | `[H1] materials`/`material_inventory_logs`; kiểm ledger | Trừ kho **1 lần**. Hiện **2 lần** (P1-3) | `NOT RUN (dự kiến FAIL)` | U1+U6 | lead |
| CONC-03 | L-DB | replay đúng request `completed` (retry mạng) | như trên + `orders.inventory_deducted_at` (chưa có) | **Idempotent**: không trừ lần 2; trả kết quả cũ | `NOT RUN (dự kiến FAIL)` | U1+U6 | lead |
| CONC-04 | WEB | double-click “Nhận việc” (2 lần <1s) | script mock đếm PATCH | 1 PATCH hiệu lực/không nhảy nấc | `NOT RUN` | U2+U7 | B-C |
| CONC-05 | STG | reassign/huỷ đơn trong lúc lab A đang giữ signed URL | `[H7]` + `[H3]`; đo `GET` sau reassign | URL cũ sống tới hết TTL 300s (PO quyết định) hoặc revoke ngay; ghi rõ hành vi | `BLOCKED` (U3+U8) | U2+U3+U7 | PO + DB owner |

---

## 7. Tổng hợp theo tầng & NOT RUN

### 7.1 Số test ID theo tầng

| Tầng | Số ID | Nhóm |
|---|---:|---|
| **API-live** | 25 | ANON-01..05,09 · LAB-01,05,07,08,09,10,11 · FILE-01,02,06,07 · CAT-01,03,04,05 · STG-04,07,09 · CONC-01 |
| **Storage-live** | 24 | FILE-03,04,05,08,09,10,11,13,14,15,16,17,18 · OWN-01..08 · CAT-06,09 · CONC-05 |
| **local-DB** | 15 | ANON-06,07,08 · LAB-02,03,04,06,12 · FILE-12 · CAT-07,08 · STG-06,08 · CONC-02,03 |
| **browser-mock** | 10 | CAT-02 · STG-01,02,03,05 · PAY-01..04 · CONC-04 |
| **Tổng** | **74** | — |

> Đếm bằng regex `^\| [A-Z]+-\d+` trên tài liệu này; xem Phụ lục B.

### 7.2 NOT RUN / BLOCKED theo mức ưu tiên

| Ưu tiên | Test ID | Lý do chặn | Unblock ngắn |
|---|---|---|---|
| **P0** | ANON-01, ANON-02, ANON-03 | `orders` INSERT không ràng buộc `status`/stage/assignment (P0-2) | U4 (**revoke INSERT trực tiếp** hoặc siết `WITH CHECK`; `create_order_atomic` đã deploy) |
| **P0** | LAB-01, LAB-05 | PATCH trực tiếp 2→3 bỏ qua cổng (P0-1) | U4 (`advance_order_stage` + trigger; PO chốt admin override) |
| **P0** | FILE-01, FILE-02, FILE-03, FILE-04, LAB-10 | `is_admin_or_lab()` không scope đơn được gán (P0-3) | U2 + migration scope `order_files` + `cad-files` (**draft `print-files` không sửa 2 chỗ này**) |
| **P0** | CAT-01, CAT-06 | Không có nguồn file in catalog + policy không phủ `productId` | U5 + U8 + U3 |
| **P1** | LAB-07, LAB-08, STG-07, STG-08, STG-09 | Không có state machine/terminal guard (P1-2) | U6 |
| **P1** | CONC-02, CONC-03 | Trừ kho lặp (`completed`) (P1-3) | U6 (ledger unique/`inventory_deducted_at`) |
| **P1** | OWN-01, OWN-02, OWN-04, OWN-07 | `print-files` draft đã harden (owner delete guard, không UPDATE, guard path) nhưng **chưa áp**; `cad-files` vẫn `for all` (OWN-04) | U3 + U8 (OWN-04 cần sửa `cad-files`) |
| **P1** | CAT-03, CAT-04 | Không re-verify/không so checksum | U5 |
| **P2** | STG-06, PAY-02, PAY-03, CONC-01, CONC-04, FILE-09, CONC-05 | Thiếu fixture/mock hoặc chờ PO | U1/U2 + U8 |
| **P3** | ANON-06..08, LAB-02..04, LAB-06, LAB-12, FILE-05..08, FILE-10..13, OWN-03, OWN-05, OWN-08, CAT-07..09, STG-01..05, PAY-01..04 | Policy/source dự kiến **PASS**; cần đo để đóng, không phải blocker | U1/U2 (không cần migration) |

### 7.3 Phân loại “chỉ là SOURCE-ONLY” (không thể/không cần chạy)

| ID | Vì sao SOURCE-ONLY |
|---|---|
| CAT-02, STG-01, STG-03, PAY-01, PAY-04 | Đã có bằng chứng unit/browser mock **của lượt trước**; tài liệu này chỉ giữ nhãn, **không** chạy lại. |
| CAT-08 | Kết luận từ grep call site + payload luôn `''`; không có hành vi runtime để đo. |
| FILE-09 | Thiếu luật license ở storage; không có hành vi “đúng” để so → phải PO chốt trước. |

### 7.4 Cần môi trường **ghi + cleanup** (không được chạy ở lượt này)

ANON-01..05, ANON-09 · LAB-01, LAB-05, LAB-07..11 · FILE-01..08, FILE-10, FILE-11, FILE-13..18 ·
OWN-01..08 · CAT-01, CAT-03..06 · STG-04, STG-07..09 · PAY-02, PAY-03 · CONC-01..05.

Chỉ **đọc** (chạy được ngay khi có L-DB/API read-only): ANON-06..08 · LAB-02..04, LAB-06, LAB-12 ·
FILE-12 · STG-06, STG-08 · CAT-07, CAT-08 · CONC-02, CONC-03 (đọc ledger sau thao tác của người khác).

---

## 8. Thứ tự thực thi đề xuất (khi được cấp môi trường)

1. **U1** → chạy toàn bộ L-DB đọc + trigger/policy (ANON-06..08, LAB-02..04/06/12, FILE-12,
   STG-06/08, CONC-02/03). Không cần cloud.
2. **U2** → API đọc (FILE-01/02/06/07) để xác nhận P0-3; ghi lại bằng chứng **trước** khi sửa.
3. **U4** → chuyển checkout guest sang `create_order_atomic` (đã deploy), rồi **revoke INSERT trực tiếp** / siết
   `WITH CHECK`; DB owner review + áp Phase 1/2 của `docs/security/order-status-enforcement.draft.sql` cho
   PATCH/nấc. Chạy lại ANON-01..03 + LAB-01/05/07..09 + STG-09.
   **Regression bắt buộc:** ANON-04 (guest checkout thật) và ANON-09 (RPC sanitize) vẫn ALLOW/PASS.
4. **U3** (chỉ project test) → toàn bộ STG `print-files` + OWN.
5. **U5/U6** → CAT-03/04/06 + CONC-01..03.
6. **U8** → chốt kỳ vọng PAY/OWN/CONC-05 rồi đo lần cuối.

Mỗi bước: lưu output thô + `git status` trước/sau; cleanup `QA-NEG-*` + object dưới UUID giả `…a1`/`…b2`; **không** commit.

---

## 9. Phụ lục A — probe **ghi** (chưa được phép chạy trong lượt này)

> Chỉ dùng trên **project test** sau U7. Không production. Không PII. Mỗi probe phải có cleanup.

| Test | Probe (mô tả, không chạy) | Cleanup |
|---|---|---|
| ANON-01/02/03 | `POST /rest/v1/orders` với `apikey=<anon>`, body có `status_stage_index:3` / `assigned_workshop_id` / `status:'printing'` | `DELETE` đơn `QA-NEG-*` sau khi ghi lại mã lỗi |
| ANON-04 | `POST /rest/v1/orders` body guest hợp lệ | xoá đơn + không giữ token |
| ANON-09 | `POST /rest/v1/rpc/create_order_atomic` body `p_order` có `status:'paid'`, `stage:3` | xoá đơn + `orders.idempotency_key` |
| LAB-01/05 | `PATCH /rest/v1/orders?id=eq.QA-NEG-11` body `{status_stage_index:3}` với JWT lab A/admin | reset `stage=2` (test project) hoặc xoá đơn |
| LAB-07/08/09 | PATCH `status`/`status_stage_index` như bảng §2 | reset/xoá |
| LAB-11 | `POST /rest/v1/rpc/advance_order_stage` với JWT lab B/anon, `target_stage` nhảy cóc | reset stage; xoá đơn |
| LAB-10 | `POST /rest/v1/rpc/finalize_digital_delivery` `{p_order_id:'QA-NEG-…'}` với JWT lab B | xoá dòng `order_files` do probe tạo |
| FILE-03/04 | `POST /storage/v1/object/list/cad-files` / `POST /storage/v1/object/sign/cad-files/<path>` `{expiresIn:60}` | không lưu URL; object do seed tạo, xoá theo prefix |
| FILE-15/16/17 | như trên với bucket `print-files`; seed thêm dòng `order_print_files` (server/service-role) cho `P_A`, **không** seed cho path tampered | xoá object `print/00000000-0000-4000-8000-0000000000a1/` + dòng `order_print_files` seed |
| OWN-01/02/07 | `DELETE` / upload `upsert:true` / upload path traversal vào `print-files` | khôi phục object seed hoặc xoá cả bộ |
| CONC-01 | 2 request PATCH song song cùng `stage` | reset stage; ghi mã trạng thái mỗi request |
| CONC-02/03 | 2 request `completed` (và 1 replay) | đọc `material_inventory_logs`, xoá log do test tạo |

**Không** đưa JWT/token/signed URL vào tài liệu, ảnh, hay ticket.

---

## 10. Phụ lục B — script mock/kiểm tài liệu bổ sung (ngoài repo)

Đã tạo tại `/tmp/opencode/pwtest/neg-plan-check.mjs` (không vào repo):

- Parse `docs/po/V1-NEGATIVE-TEST-PLAN.md`, đếm ID theo tầng, kiểm mỗi ID có: tầng hợp lệ, kỳ vọng,
  trạng thái, unblock; in bảng đối chiếu với §7.1.
- Chỉ đọc file Markdown; **không** kết nối DB/API.

Cách chạy (chỉ đọc):

```bash
node /tmp/opencode/pwtest/neg-plan-check.mjs
```

Kỳ vọng: `IDs=74`, không ID trùng, không dòng thiếu cột, số theo tầng khớp §7.1.

---

## 11. Việc cần owner quyết (chặn kỳ vọng, không chỉ chặn chạy)

1. **U4** — duyệt + áp `docs/security/order-status-enforcement.draft.sql` (3 phase), trước hết **revoke INSERT
   trực tiếp** trên `orders` (hoặc siết `WITH CHECK`) và chuyển checkout sang `create_order_atomic` (đã deploy);
   sau đó chặn bước vào nấc 3. Không có U4 thì mọi test P0 chỉ chứng minh lỗ hổng, không thể “PASS”.
2. **U8** — COD in trước thu? owner xoá file khi đơn active? TTL/revoke signed URL sau reassign?
   admin có được override cổng (có audit) không?
3. **PO Lựa chọn 1 vs 2** — chặn bán kênh in khi thiếu nguồn, hay nhận đơn + review thủ công.
   Quyết định này đổi kỳ vọng CAT-01/PAY-01 nhưng **không** đổi CAT-03/04/06.
4. **P0-3** — duyệt sửa `order_files` + `cad-files` scope theo `assigned_workshop_id` (không chỉ `print-files`).
