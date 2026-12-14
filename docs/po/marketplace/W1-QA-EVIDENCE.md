<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=qa -->
# W1-QA — Ma trận bằng chứng âm/dương (W1-QA-01)

> **Phạm vi:** W1-QA-01 — chuẩn bị **bằng chứng QA** cho W1. Không sửa source app, không ghi
> DB/Storage, không áp migration, không commit. Không chạy exploit trên production.
>
> **Base:** `bce9154` + working tree **chưa commit** (snapshot 32 dirty tại thời điểm soạn; working tree hiện ~75 — con số động, không dùng làm baseline cứng).
> **Tầng bằng chứng trong tài liệu này:** kế hoạch + truy vấn **đọc** + **browser mock** (UI, mock
> Supabase REST/Auth). **Không** có dòng nào là `VERIFIED_RUNTIME`.
>
> Liên quan: `docs/po/V1-NEGATIVE-TEST-PLAN.md` (74 ID gốc) ·
> `docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md` (P0-1/2/3/6) ·
> `docs/po/marketplace/W1-TASK-CARDS.md` (W1-SEC-01/02) ·
> `docs/po/marketplace/W0-EVIDENCE-MAP.md` (baseline) ·
> `docs/security/digital-delivery-guard.draft.sql` (P0-6) ·
> `docs/security/order-status-enforcement.draft.sql` (P0-1/2) ·
> `docs/security/print-files-storage-policy.draft.sql` (**draft executable**: bảng `order_print_files` + §8 sửa `order_files`/`cad-files`/`get_my_order_files`; **chưa áp**) ·
> `docs/po/marketplace/BUSINESS-RULES.md` (quote N+1, refund, COD) ·
> `docs/po/marketplace/MONEY-AND-SETTLEMENT.md` (M-04 thiếu refund/cancel writer).

---

## 0. Tóm tắt cho Lead

| Hạng mục | Kết quả |
|---|---|
| Test ID mới (W1) | **36** — local-DB **10** · API-live **23** · browser-mock **3** |
| Đã chạy runtime | **0** (`VERIFIED_RUNTIME` = 0) |
| Browser mock baseline chạy lại trên dev server `:3000` | **PASS 4/4 script W1** (lab 14/14 · admin 9/9 · W-14 18/18 · D-08 37/37 ×2 width); script legacy `g2lab` 27/29 do **kỳ vọng cũ**, không phải regression |
| Harness local-DB | **Đã chuẩn bị trong `/tmp/opencode/w1qa/db/` — CHƯA CHẠY** (Docker engine có, thiếu image/CLI/config) |
| Gate tài liệu | `node scripts/check-doc-refs.mjs` → **0 warning** |
| Chặn lớn nhất | `U8` (PO chốt COD/refund/owner-delete) + `U4` (áp draft P0-1/2) + `U3`/`U9` (print-files draft chưa executable) |

---

## 1. Cách đọc

### 1.1 Tầng

| Mã | Tầng | Cần gì | Ghi chú |
|---|---|---|---|
| **L-DB** | local-DB | Postgres local disposable + 13 migration + 2 file `scripts/sql` (bù drift) + fixture `QA-W1-*`; đổi vai bằng `set local role` + `request.jwt.claims` | Không đụng project thật. Harness ở `/tmp/opencode/w1qa/db/`. |
| **API** | API-live | PostgREST/RPC trên **project test** + JWT thật cho từng vai | Kiểm policy + đường gọi thật; **không** production. |
| **WEB** | browser-mock | Dev server thật + mock REST/Auth (Playwright) | Chỉ UI/nhãn/nút; **không** chứng minh enforcement DB. |

### 1.2 Trạng thái

| Nhãn | Nghĩa |
|---|---|
| `NOT RUN` | Chưa có môi trường/fixture; chưa chạy lần nào. |
| `NOT RUN (dự kiến FAIL)` | Đọc policy/source thấy **sẽ cho phép sai** (allow khi phải deny). |
| `NOT RUN (dự kiến PASS)` | Policy/source cho thấy sẽ đúng; cần đo để đóng. |
| `BLOCKED` | Chờ quyết định/migration của owner (ghi mã `U*`). |

> Không đổi sang `PASS (runtime)` nếu chưa có output thật + môi trường + cleanup.

### 1.3 Điều kiện unblock

Tái dùng `U1–U8` của `docs/po/V1-NEGATIVE-TEST-PLAN.md §0.3`, bổ sung **U9**:

| Mã | Điều kiện |
|---|---|
| **U1** | DB local disposable + seed fixture (harness W1-QA đã chuẩn bị). |
| **U2** | Project **test** + 7 JWT: anon, buyer A/B, lab A/B, designer, admin (`user_profiles.role` đúng). |
| **U3** | `print-files` contract + policy được duyệt **và** viết lại thành SQL chạy được. |
| **U4** | Áp `docs/security/order-status-enforcement.draft.sql` (Phase 1+2) + app chuyển write path sang RPC. |
| **U5** | Verifier server (`list`/`createSignedUrl`) + resolver catalog `productId → file in`. |
| **U6** | State machine + trừ kho idempotent (ledger UNIQUE). |
| **U7** | Quyền **ghi** trên môi trường test + kịch bản cleanup `QA-W1-*`. |
| **U8** | PO chốt: COD in trước thu? refund/revoke entitlement? owner xoá file khi đơn active? TTL signed URL? admin override cổng? |
| **U9** | Draft `print-files` đã **executable** (syntax PASS) và có bảng `order_print_files` + §8 sửa `order_files`/`cad-files`; vẫn cần DB owner duyệt + áp trên môi trường test trước khi chạy OWN/FILE-print-files. |

### 1.4 Fixture & an toàn

- UUID vai (giả): buyer/owner A `00000000-0000-4000-8000-0000000000a1`, buyer B `…b2`,
  lab A `…c3` (`partner-w1-lab-a`), lab B `…d4` (`partner-w1-lab-b`), designer `…e5`, admin `…f6`.
- Đơn: `QA-W1-1001` digital 0đ/`awaiting_payment` · `1002` digital paid · `1003` COD nấc 0 lab A ·
  `1004` physical paid nấc 2 lab A · `1005` nấc 2 lab B · `1006` nấc 3 lab A có `order_files` ·
  `1007` cancelled còn `order_files` · `1008`/`1009` digital paid của A/B.
- Email `qa+w1-*@example.test`, token `qa-token-*` giả. **Không PII, không đơn thật.**
- Cleanup: xoá `QA-W1-*` + object dưới `cad/…a1|b2|e5/` và `print/…a1|b2/`; không xoá object khác.
- **Không** log JWT/signed URL/token vào tài liệu/ảnh/ticket.

---

## 2. Ma trận W1 (36 ID)

Tiền tố `[H1]–[H8]` tham chiếu bộ truy vấn chỉ đọc ở `docs/po/V1-NEGATIVE-TEST-PLAN.md §0.5`;
`[H9]–[H11]` ở §4 tài liệu này. Cột “Unblock” dùng mã `U*` ở §1.3.

### 2.1 Digital — 0đ / unpaid / forged paid (P0-6)

| ID | Tầng | Fixture | Kỳ vọng | Trạng thái | Unblock |
|---|---|---|---|---|---|
| DIG-01 | API | buyer A; `QA-W1-1001` digital 0đ, `payment_status='awaiting_payment'`; gọi `finalize_digital_delivery('QA-W1-1001')` | **DENY**: 0 dòng. Body deployed cấp file vì có item `digital` ⇒ hiện **ALLOW** | `NOT RUN (dự kiến FAIL)` | U2+U4+U7 |
| DIG-02 | API | như DIG-01 nhưng đổi `payment_status='unpaid'` trong tx | **DENY**: 0 dòng (nhánh `OR digital item` phải bị bỏ) | `NOT RUN (dự kiến FAIL)` | U2+U4+U7 |
| DIG-03 | API | buyer A PATCH `orders?id=eq.QA-W1-1001` body `{payment_status:'paid'}` (forged paid) | **DENY** 42501/0 hàng; tiền chỉ admin/service xác nhận qua `confirm_payment_atomic` | `NOT RUN (dự kiến FAIL)` | U2+U4+U7 |
| DIG-04 | API | anon `POST /rpc/create_order_atomic` với `p_items` tự đặt `unit_price:0`, `fulfillment:'digital'`, product bất kỳ | **DENY** hoặc **server đọc giá/fulfillment từ product** (không tin client); đơn 0đ không được tạo | `NOT RUN (dự kiến FAIL)` | U2+U4+U7 |
| DIG-05 | API | `QA-W1-1002` đã `paid`; gọi finalize 2 lần | **ALLOW** lần 1 (đúng `order_files`), lần 2 **idempotent** (không nhân đôi) | `NOT RUN (dự kiến PASS)` | U2+U4+U7 |
| DIG-06 | L-DB | buyer B gọi finalize `QA-W1-1002` của A | **DENY** 42501 / 0 dòng | `NOT RUN (dự kiến PASS)` | U1+U7 |
| DIG-07 | API | phương án B: `revoke execute … from authenticated`; buyer A gọi finalize | **DENY** 42501; chỉ service/admin (job server) finalize | `BLOCKED` | U2+U8+U7 |

**Ghi chú P0-6:** DIG-01/02 là lõi. Sửa `v_ready := (payment_status='paid')` **chưa đủ** nếu
DIG-03/ANON-02 còn cho client tự đặt `paid`; W1-SEC-01 và W1-SEC-02 phải đóng **cùng đợt**.

### 2.2 Refund / revoke entitlement

| ID | Tầng | Fixture | Kỳ vọng | Trạng thái | Unblock |
|---|---|---|---|---|---|
| RFD-01 | L-DB | đọc `orders_payment_status_chk` + `payment_transactions` | Có trạng thái refund/credit-note **hoặc** event ledger; hiện **không có** `refunded`, không writer ⇒ gap | `NOT RUN (dự kiến FAIL)` | U1+U8 |
| RFD-02 | L-DB | buyer A đọc `order_files` của `QA-W1-1007` (`cancelled`) | **DENY** (0 dòng) sau refund/cancel; hiện **còn đọc được** ⇒ refund vẫn tải file | `NOT RUN (dự kiến FAIL)` | U1+U6+U8 |
| RFD-03 | API | lab được gán/admin đọc file đơn `cancelled` | Theo PO: **DENY** hoặc **ALLOW có audit**; hiện policy không lọc terminal ⇒ allow im lặng | `BLOCKED` | U2+U8 |

### 2.3 Guest entitlement (P0-13)

| ID | Tầng | Fixture | Kỳ vọng | Trạng thái | Unblock |
|---|---|---|---|---|---|
| GUE-01 | API | anon (không tài khoản) gọi finalize `QA-W1-1002` + đúng `secure_access_token` | Hiện **DENY 42501** (không grant anon) ⇒ không có đường tải cho guest. Kỳ vọng W3: **ALLOW có kiểm token** hoặc **cấm bán digital cho guest** (PO chốt) | `NOT RUN (dự kiến PASS cho fail-closed)` | U2+U8 |
| GUE-02 | API | anon token sai/ngắn (<12) | **DENY** 42501/0; không lộ tồn tại đơn | `NOT RUN (dự kiến PASS)` | U2+U7 |
| GUE-03 | API | guest đăng nhập rồi `claim_guest_order(order, token)` → `get_my_order_files(order)` | **ALLOW** đúng đơn; sai token **DENY**; không gắn được đơn người khác | `NOT RUN (dự kiến PASS)` | U2+U7 |
| GUE-04 | WEB | trang order-success guest cho đơn digital paid | Có CTA “Tải file” + cảnh báo mất link khi đổi thiết bị; hiện **không có** CTA ⇒ gap UI (không phải cổng DB) | `NOT RUN (dự kiến FAIL)` | U8 + W3 |

### 2.4 Anon INSERT `orders` (P0-2)

| ID | Tầng | Fixture | Kỳ vọng | Trạng thái | Unblock |
|---|---|---|---|---|---|
| ANON-01 | API | anon INSERT payload guest hợp lệ + `status='printing'`, `status_stage_index=3` | **DENY** 42501/4xx. Policy `vcube_orders_guest_insert` không tham chiếu stage ⇒ hiện **ALLOW 201** | `NOT RUN (dự kiến FAIL)` | U2+U4+U7 |
| ANON-02 | API | anon INSERT + `payment_status='paid'` | **DENY** (chỉ `awaiting_payment|cod|unpaid`); hiện **ALLOW** ⇒ tự cấp đơn paid | `NOT RUN (dự kiến FAIL)` | U2+U4+U7 |
| ANON-03 | API | anon INSERT + `assigned_workshop_id='partner-w1-lab-a'` | **DENY**; hiện **ALLOW** ⇒ khách tự gán việc cho xưởng | `NOT RUN (dự kiến FAIL)` | U2+U4+U7 |
| ANON-04 | API | anon INSERT guest **hợp lệ** (email, token ≥12, items array, `payment_status='cod'`, không stage/assignment) | **ALLOW 201** — regression guard: U4 không được chặn guest checkout thật | `NOT RUN (dự kiến PASS)` | U2+U4+U7 |

### 2.5 Lab PATCH nấc (P0-1)

| ID | Tầng | Fixture | Kỳ vọng | Trạng thái | Unblock |
|---|---|---|---|---|---|
| LAB-01 | API | lab A (được gán) `PATCH orders?id=eq.QA-W1-1004` `{status_stage_index:3}` (nấc 2→3, cổng đóng) | **DENY** 4xx/0 hàng. Policy chỉ kiểm `assigned_workshop_id` ⇒ hiện **ALLOW** | `NOT RUN (dự kiến FAIL)` | U2+U4+U7 |
| LAB-02 | API | admin PATCH thẳng `{status_stage_index:3}` | **DENY trực tiếp**; chỉ qua RPC `advance_order_stage` có audit/override (PO chốt) | `BLOCKED` | U2+U4+U8 |
| LAB-03 | L-DB | lab B PATCH đơn `QA-W1-1004` của lab A | **DENY** 0 hàng/404; không lộ đơn | `NOT RUN (dự kiến PASS)` | U1+U7 |
| LAB-04 | API | lab A PATCH `{total_amount:1, payment_status:'paid'}` và PATCH nhảy 0→3 | **DENY 42501** (cột tiền) + **DENY** (nhảy nấc); trigger allow-list 4 cột giữ phần tiền | `NOT RUN (dự kiến PASS)` | U1/U2+U7 |

### 2.6 Lab B đọc file của lab A (P0-3)

| ID | Tầng | Fixture | Kỳ vọng | Trạng thái | Unblock |
|---|---|---|---|---|---|
| FILE-01 | L-DB | lab B; `select count(*) from order_files` join `orders` của buyer A | **0 dòng**. `vcube_order_files_buyer_read` dùng `is_admin_or_lab()` toàn cục ⇒ hiện **>0** | `NOT RUN (dự kiến FAIL)` | U1+U7 (+migration scope) |
| FILE-02 | API | lab B `POST /storage/v1/object/sign/cad-files/cad/<uid-A>/…` `{expiresIn:60}` | **403/400**, không trả URL. Policy `vcube_cad_files_order_files_read` dùng `is_admin_or_lab()` ⇒ hiện **trả URL** | `NOT RUN (dự kiến FAIL)` | U2+U7 (+migration storage) |
| FILE-03 | L-DB | lab B gọi `finalize_digital_delivery('QA-W1-1008')` / `get_my_order_files` | **DENY** 42501/0 dòng. RPC dùng `is_admin_or_lab()` ⇒ hiện **lộ file đơn người khác** | `NOT RUN (dự kiến FAIL)` | U1+U7 (+sửa RPC) |
| FILE-04 | API | lab A ký + `GET` object thuộc đơn A được gán | **ALLOW** đúng object; TTL ≤300s; **không** thấy path lab B | `NOT RUN (dự kiến PASS)` | U2+U7 |

### 2.7 Owner xoá/ghi đè tệp khi đơn active (P0-5)

| ID | Tầng | Fixture | Kỳ vọng | Trạng thái | Unblock |
|---|---|---|---|---|---|
| OWN-01 | L-DB | owner A `delete storage.objects` path `print/…a1/draft-01/file.stl` đang gắn đơn active | **DENY** 0 dòng/42501. Draft harden có guard nhưng **chưa executable/chưa áp** | `BLOCKED` | U1+U3+U9+U8 |
| OWN-02 | L-DB | owner A upload/ghi đè **cùng path** (`upsert`, metadata đổi) | **DENY** (draft không tạo policy `UPDATE`); muốn sửa phải `<uuid>` mới | `BLOCKED` | U1+U3+U9 |
| OWN-03 | L-DB | designer A xoá `cad/<uid-A>/…/file.step` **sau khi** đã bán (`order_files`, `QA-W1-1008`) | **DENY** (bất biến sau giao). `vcube_cad_files_cad_owner_rw` vẫn `for all` ⇒ hiện **ALLOW** | `NOT RUN (dự kiến FAIL)` | U1+U7+U8 |

### 2.8 Quote N+1 (version)

| ID | Tầng | Fixture | Kỳ vọng | Trạng thái | Unblock |
|---|---|---|---|---|---|
| QUO-01 | API | designer `sendQuote` lần 2 trên `QA-W1-Q2` (đã có báo giá N) | N+1 phải **vô hiệu hoá N**, chỉ 1 quote active, có `quote_version`/`accepted_at`, thông báo buyer. Hiện chỉ append `messages[]`, `status='quoted'` ⇒ **cả N và N+1 cùng hiệu lực** | `NOT RUN (dự kiến FAIL)` | U2+U8 |
| QUO-02 | L-DB | đọc cột version/unique trên `custom_design_requests` `[H9]` | Có `quote_version`/bảng `quotes`; hiện **0 cột** ⇒ gap schema | `NOT RUN (dự kiến FAIL)` | U1+U8 |

### 2.9 Buyer accept quote N

| ID | Tầng | Fixture | Kỳ vọng | Trạng thái | Unblock |
|---|---|---|---|---|---|
| ACC-01 | WEB | buyer mở chi tiết yêu cầu `QA-W1-Q1` (quote N trong `messages`) | Có CTA “Chấp nhận báo giá N” + hiển thị tổng/expiry; hiện **không có** ⇒ không nối được sang order | `NOT RUN (dự kiến FAIL)` | U8 + W4 |
| ACC-02 | API | buyer accept báo giá **cũ N** sau khi N+1 tồn tại; accept 2 lần | **DENY** (stale) + idempotent (1 order); hiện **không có endpoint/entity** ⇒ BLOCKED | `BLOCKED` | U2+U8 |

### 2.10 COD

| ID | Tầng | Fixture | Kỳ vọng | Trạng thái | Unblock |
|---|---|---|---|---|---|
| COD-01 | WEB | `QA-W1-1003` COD chưa thu, nấc 0 | **ALLOW** “Nhận việc” 0→1 (tách khỏi bắt đầu in); 0 PATCH ≥3 | `NOT RUN (dự kiến PASS)` | U2+U7 |
| COD-02 | API | COD chưa thu, nấc 0; lab PATCH `{status_stage_index:3}` | **DENY** khi PO chốt “COD off” (không in trước thu). Hiện **ALLOW** (chỉ guard UI) | `NOT RUN (dự kiến FAIL)` | U2+U4+U8 |
| COD-03 | API | tắt kênh COD cho đơn/sản phẩm (không có cờ cấu hình) | Checkout phải **DENY** COD khi tắt. Hiện **không tồn tại** cờ `cod_enabled`/`payment_methods` ⇒ không diễn đạt được | `BLOCKED` | U8 |

---

## 3. Số test ID theo tầng

| Tầng | Số ID | Danh sách |
|---|---:|---|
| **local-DB** | **10** | DIG-06 · RFD-01 · RFD-02 · LAB-03 · FILE-01 · FILE-03 · OWN-01 · OWN-02 · OWN-03 · QUO-02 |
| **API-live** | **23** | DIG-01..05,07 · RFD-03 · GUE-01..03 · ANON-01..04 · LAB-01,02,04 · FILE-02,04 · QUO-01 · ACC-02 · COD-02,03 |
| **browser-mock** | **3** | GUE-04 · ACC-01 · COD-01 |
| **Tổng** | **36** | — |

Phân bố trạng thái:

| Trạng thái | Số ID | Ghi chú |
|---|---:|---|
| `NOT RUN (dự kiến FAIL)` | **19** | DIG-01..04 · RFD-01,02 · GUE-04 · ANON-01..03 · LAB-01 · FILE-01..03 · OWN-03 · QUO-01,02 · ACC-01 · COD-02 |
| `NOT RUN (dự kiến PASS)` | **10** | DIG-05,06 · GUE-01..03 · ANON-04 · LAB-03,04 · FILE-04 · COD-01 |
| `BLOCKED` | **7** | DIG-07 · RFD-03 · LAB-02 · OWN-01,02 · ACC-02 · COD-03 |
| Đã chạy runtime | **0** | — |

> `BLOCKED` chi tiết: DIG-07 (U8) · RFD-03 (U8) · LAB-02 (U4+U8) · OWN-01/02 (U3+U9) ·
> ACC-02 (U8) · COD-03 (U8). Tổng 19 + 10 + 7 = **36** khớp §2.

---

## 4. SQL chỉ đọc (tái sử dụng cho mọi lần đo)

Chạy trên L-DB hoặc `scripts/db-query.mjs --sql` (**dry-run**). Không `insert/update/delete`.

```sql
-- [H1] hình dạng policy bảng
select tablename, policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'public' and tablename in ('orders','order_files')
 order by tablename, policyname;

-- [H2] đếm hàng theo vai — luôn rollback
begin;
  select set_config('request.jwt.claims',
    json_build_object('sub', '<uuid>', 'role', 'authenticated')::text, true);
  set local role authenticated;         -- hoặc anon
  select count(*) from public.order_files;
rollback;

-- [H4] ACL hàm (SECURITY DEFINER + ai EXECUTE)
select p.proname, p.prosecdef as security_definer,
       coalesce(r.rolname, 'PUBLIC') as grantee, a.privilege_type
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  left join pg_roles r on r.oid = a.grantee
 where n.nspname = 'public'
   and p.proname in ('finalize_digital_delivery','create_order_atomic','confirm_payment_atomic');

-- [H5] trigger trên orders
select tgname, pg_get_triggerdef(oid) as def
  from pg_trigger
 where tgrelid = 'public.orders'::regclass and not tgisinternal;

-- [H9] cột version quote (kỳ vọng rỗng = gap QUO-02)
select column_name
  from information_schema.columns
 where table_schema = 'public' and table_name = 'custom_design_requests'
   and column_name like '%quote%';

-- [H10] trạng thái refund trong CHECK (kỳ vọng rỗng = gap RFD-01)
select conname, pg_get_constraintdef(oid)
  from pg_constraint
 where conrelid = 'public.orders'::regclass
   and conname = 'orders_payment_status_chk';

-- [H11] đơn còn file sau khi huỷ (chỉ đếm, không lộ PII)
select o.status, count(*) as files
  from public.order_files f
  join public.orders o on o.id = f.order_id
 where o.id like 'QA-W1-%'
 group by 1 order by 1;
```

---

## 5. Harness local-DB (đã chuẩn bị, **chưa chạy**)

Môi trường đo 2026-11-12: Docker engine **29.9.2 (có)**; **không** có image `postgres:16` trong cache;
**không** có `supabase` CLI; **không** có `supabase/config.toml`; **không** có `psql` trên host.
Theo yêu cầu W1-QA: **không** tự `supabase start`, **không** áp migration.

Đã tạo (ngoài repo):

| File | Vai trò |
|---|---|
| `/tmp/opencode/w1qa/db/00-shim.sql` | Shim `auth.uid()`, `storage.*`, `realtime.messages`, role anon/authenticated/service_role cho Postgres trần |
| `/tmp/opencode/w1qa/db/10-fixtures.sql` | 6 actor + 2 sản phẩm + 1 digital asset + 9 đơn `QA-W1-*` + `order_files` + 2 request quote |
| `/tmp/opencode/w1qa/db/20-readonly-checks.sql` | H1/H2/H4/H5/H6/H8/H9 — chỉ đọc |
| `/tmp/opencode/w1qa/db/30-negative-probes.sql` | 24 probe `QA_RESULT <ID> PASS/FAIL` (map DIG/ANON/LAB/FILE/OWN/QUO/RFD/COD) |
| `/tmp/opencode/w1qa/db/run-local-db.sh` | `up` / `probes` / `check` / `down`; áp 13 migration → `scripts/sql/2026-11-09-digital-delivery.sql` → `2026-11-09-order-atomic.sql` (bù drift) |
| `/tmp/opencode/w1qa/db/README.md` | Cách chạy, rủi ro shim/drift, kỳ vọng log baseline vs after-containment |

Điểm phải nói rõ khi DB owner chạy: 13 migration **không tái tạo** 5 function đang chạy; harness bù 2 file
`scripts/sql` nhưng vẫn không đủ 100%. `print-files` draft đã executable nhưng **chưa áp** nên OWN-01/02 vẫn
`BLOCKED` sau khi có DB local.

---

## 6. Browser mock baseline (UI — **không** phải runtime)

Dev server thật của repo tại `http://localhost:3000` (Vite, `HEAD bce9154` + working tree dirty;
server **đã có sẵn** từ trước lượt này, QA không tự bật/tắt).
Script gốc ở `/tmp/opencode/pwtest/`; bản chạy lượt này copy sang `/tmp/opencode/w1qa/` và đổi
`BASE` mặc định về `:3000` (không sửa gì trong repo). Mock **toàn bộ** Supabase Auth/REST; không
đọc/ghi DB, không Storage.

| Script | Lệnh (rút gọn) | Kết quả thật 2026-11-12 |
|---|---|---|
| Lab print gate | `BASE=http://localhost:3000 node printgate-test.mjs` | **14/14 check ok**, `failed=[]`; `pageErrors=0`; `consoleErrors=0`; tràn ngang **0** ở 390/768/1440; `patches=[]` (0 PATCH) |
| Admin print gate | `BASE=http://localhost:3000 node printgate-admin-test.mjs` | **9/9 check ok**; `pageErrors=0`; `consoleErrors=0`; tràn **0** 3 width; `patches=[]` |
| W-14 QUEUE mobile | `BASE=http://localhost:3000 node w14-test.mjs` | **18/18 check ok**; `pageErrors=0`; `consoleErrors=0`; overflow ok `1440/390/768/1440-after`; `patches` = **2 × `{status_stage_index:1,status:'processing'}`**, **không** có nấc ≥3 |
| D-08 designer quote | `BASE=http://localhost:3000 WIDTHS=390,768 node d08-designer-quote.mjs` | **37/37 mỗi width** (390 & 768), `failed=[]`; `pageErrors=0`; overflow ok `initial`+`after`; `consoleErrors=2` = **2 × HTTP 500 do mock write-500 cố ý** (kịch bản “không báo gửi thành công”) |
| W-14 P2 (bổ sung) | `BASE=http://localhost:3000 node w14-p2-test.mjs` | **25/25 check ok**; `pageErrors=0`; `consoleErrors=0`; touch target 8 nấc ≥44px; `patches` chỉ nấc 1 |
| G2 lab legacy (không thuộc W1 baseline) | `node g2lab-test.mjs` | **27/29**; 2 FAIL do **kỳ vọng cũ**, không phải regression: (a) chuỗi `Tệp in: chưa có trong đơn.` đã đổi thành `Tệp in: chưa đủ — …` (`src/frontend/components/workshop/PrintJobDetail.tsx`); (b) script bấm “Xác nhận hoàn thành” từ nấc 0 và đòi PATCH nấc 7, trong khi guard mới chỉ cho khi nấc 7/8 (`src/frontend/views/WorkshopSettingsView.tsx`). `pageErrors=0`, `patches` chỉ nấc 1. |

**Ảnh:** script tự ghi `/tmp/opencode/printgate-*.png`, `w14-*.png`, `d08-requests-*.png`,
`g2lab-detail-*.png`.

**Kết luận:** cổng 2→3 vẫn **đóng ở UI** (lab + admin), “Nhận việc” vẫn bấm được, 0 PATCH ≥3.
Đây **không** chứng minh DB chặn PATCH/INSERT trực tiếp — P0-1/P0-2/P0-3 vẫn mở cho tới U4.

---

## 7. NOT RUN — danh sách để Lead theo dõi

### 7.1 P0 (phải đóng trước khi mở bán file số)

| ID | Vì sao chặn | Unblock |
|---|---|---|
| DIG-01, DIG-02, DIG-03, DIG-04 | `finalize_digital_delivery` cấp file khi có item digital; client tự đặt `paid`/giá | U2+U4 |
| ANON-01, ANON-02, ANON-03 | INSERT trực tiếp `orders` không ràng buộc stage/payment/assignment | U2+U4 |
| LAB-01 | lab PATCH thẳng nấc 3 | U2+U4 |
| FILE-01, FILE-02, FILE-03 | `is_admin_or_lab()` không scope `assigned_workshop_id` | U2 + migration |
| OWN-01, OWN-02 | draft print-files chưa executable | U3+U9 |

### 7.2 P1

| ID | Vì sao chặn | Unblock |
|---|---|---|
| RFD-01, RFD-02 | không có refund state/writer; file vẫn tải sau huỷ | U1+U8 |
| OWN-03 | `cad-files` vẫn `for all` sau khi bán | U1+U8 |
| QUO-01, QUO-02 | quote N+1 không vô hiệu N; không có version | U2+U8 |
| ACC-01, ACC-02 | không có entity/CTA chấp nhận quote | U8 (W4) |
| COD-02 | COD in trước thu chưa chốt | U2+U4+U8 |
| GUE-01, GUE-04 | guest không có đường entitlement/tải | U8 (W3) |

### 7.3 Chỉ chờ đo (dự kiến PASS)

`DIG-05`, `DIG-06`, `GUE-01`, `GUE-02`, `GUE-03`, `ANON-04`, `LAB-03`, `LAB-04`, `FILE-04`, `COD-01`.

---

## 8. Cảnh báo flake / giới hạn

1. **Fixed sleep:** `printgate-test`, `printgate-admin-test`, `w14-test` dùng `waitForTimeout(3500)`
   sau `goto` ⇒ máy chậm/CI tải cao dễ flake; lượt này pass nhưng không phải wait theo điều kiện.
2. **Dev server chia sẻ:** cả 6 script chạy trên cùng `:3000`; nếu ai đó sửa source/HMR giữa lượt,
   số đo có thể lệch. Lượt này chạy tuần tự, cùng một dev server.
3. **D-08 có 2 console 500 cố ý** (mock write-500) — không phải lỗi sản phẩm; chỉ `pageerror` phải = 0.
4. **Mock ≠ runtime:** mọi số ở §6 chỉ là UI với REST/Auth giả; không có object/bucket/RLS/đơn thật.
5. **Script copy:** bản chạy ở `/tmp/opencode/w1qa/*.mjs` là bản copy đổi `BASE`; script gốc
   `/tmp/opencode/pwtest/*.mjs` vẫn hardcode cổng cũ (`5188/3001/3011/3012/3052`) — dùng nhầm sẽ
   “pass” trên server khác hoặc fail connect.
6. **`g2lab-test.mjs` là fixture cũ** (G2, không thuộc W1). 2 FAIL của nó là kỳ vọng lỗi thời; **không**
   dùng để kết luận regression, nhưng cũng **không** được sửa script trong repo (ngoài phạm vi QA).
7. Không có JWT/signed URL/token trong tài liệu này. Fixture UUID là giả.
8. **Working tree thay đổi trong lúc đo:** bắt đầu lượt có 32 mục dirty; tại thời điểm ghi tài liệu
   là **49** mục (agent admin-ux/designer/... ghi song song `AdminSidebar`, `AdminDashboardView`,
   `Group0OverviewPanel`). Dev server `:3000` bật HMR nên số đo §6 là **ảnh chụp một thời điểm**,
   không phải baseline đóng băng. Lead nên chạy lại 4 script W1 ngay trước khi chốt `INTEGRATED_CODE`.

---

## 9. Việc cần owner quyết (chặn kỳ vọng, không chỉ chặn chạy)

1. **U4** — duyệt/áp `docs/security/order-status-enforcement.draft.sql` Phase 1+2; chuyển checkout
   guest sang `create_order_atomic` **trước** khi revoke INSERT trực tiếp. Không có U4 thì ANON/LAB
   chỉ chứng minh lỗ hổng, không thể “PASS”.
2. **U8** — COD in trước thu? refund/revoke entitlement? owner xoá file khi đơn active? TTL signed URL?
   admin override cổng có audit? quote N+1/buyer accept N thuộc W4 hay W1?
3. **U3 + U9** — draft `print-files` đã executable (bảng `order_print_files`, §8 sửa `order_files`/`cad-files`),
   nhưng **chưa áp**; cần DB owner duyệt + môi trường test trước khi đo OWN/FILE-print-files.
4. **P0-3** — duyệt sửa `order_files` + policy `cad-files` scope theo `assigned_workshop_id`
   (draft `print-files` **không** sửa 2 chỗ này).
5. **P0-6 phương án** — sửa hàm (A) hay revoke EXECUTE + job server (B)? Ảnh hưởng DIG-07/GUE-01.

---

## 10. A-9 states — loading chậm / rỗng / lỗi đọc (browser fixture)

> Thêm 2026-11-12. Tầng bằng chứng: **WEB (browser-mock)** — UI với Supabase REST/Auth giả;
> **không** phải runtime DB/RLS, **không** thay thế gate L-DB/API.

### 10.1 Môi trường & cách chạy

| Hạng mục | Giá trị |
|---|---|
| Script | `/tmp/opencode/pwtest/a9-states.mjs` (playwright-core; **không** sửa source app) |
| Lệnh | `BASE=http://127.0.0.1:3000 node /tmp/opencode/pwtest/a9-states.mjs` |
| Dev server | `http://127.0.0.1:3000` (Vite, **đã có sẵn**, HMR) |
| Repo | `HEAD bce9154` + working tree dirty (snapshot lúc **2026-11-12 05:56 UTC**; số đo là ảnh chụp một thời điểm) |
| Mock | Toàn bộ `/auth/v1/*` + `/rest/v1/*`; delay **2.500 ms** cho bảng đang đo; lỗi = HTTP **500** body PostgREST `{code,message}`; `[]` cho empty; **không** ghi DB/Storage |
| Fixture | admin `…f6` · lab `…c3`/`partner-a9-lab` · 3 đơn `#VCUBE-9101…9103` · 1 sản phẩm `prod-a9`; email `*@example.test` |
| Output | `/tmp/opencode/pwtest/a9-run3.json` + ảnh `a9-*.png` |
| Exit code | `0` sau fix A9-F1/F2 (run `a9-run-after.json`); trước fix `1` với 4 FAIL, không phải flake |

### 10.2 Kết quả tổng

**Sau fix A9-F1/F2: 63/63 PASS · 0 FAIL · RC=0** (`a9-run-after.json`).
Trước fix: 59/63, 4 FAIL (`C1-1`, `C1-2`, `C2-1`, `C2-2`) do `/admin/products` không nhận
`productsLoading/productsError/loadProducts` ⇒ empty giả khi delay/500. Đã sửa; chạy lặp 2 lần
trước fix cho cùng kết quả (không phải flake). Responsive bổ sung `/admin/products`:
**72/72 PASS**, 0 pageerror, tràn 0 ở 390/768/1440.

| Bề mặt | Trạng thái đo | Check | Kết quả |
|---|---|---:|---|
| `/admin/orders` (1440) | delay 2.5s | 5 | **PASS 5/5** — skeleton `role=status[aria-label="ĐANG TẢI ĐƠN HÀNG THẬT TỪ SUPABASE…"]`; empty = 0; metric `—`; sau delay `3 jobs` + `#VCUBE-9101` |
| `/admin/orders` (1440) | `[]` | 5 | **PASS 5/5** — empty “Chưa có đơn nào trong bảng orders”, mô tả “Không có đơn THẬT nào… không có đơn mẫu”, **2** nút “Tải lại”, metric `0 jobs` (0 thật sau khi tải xong), không error |
| `/admin/orders` (1440) | HTTP 500 → retry | 6 | **PASS 6/6** — “Không tải được đơn hàng từ Supabase” + “Thử lại”; **không** empty; metric `—`; retry → `#VCUBE-9101`, error biến mất |
| `/admin/overview` (1440) | delay 2.5s | 6 | **PASS 6/6** — đủ **4 queue card**; cả 4 aria-label = “chưa có dữ liệu đơn” (—); sau delay = `1 / 2 / 2 / 1 đơn` (số thật) |
| `/admin/overview` (1440) | `[]` | 6 | **PASS 6/6** — cả 4 card = **—**, không card nào báo “0 đơn” (đúng `buildAdminQueueCards`: mảng rỗng ⇒ `null` ⇒ —) |
| `/admin/overview` (1440) | HTTP 500 | 6 | **PASS 6/6** — không card nào báo số giả; **không có banner lỗi** trên overview ⇒ observation **A9-F3 (P3)** |
| `/lab/queue` (1440) | delay 2.5s | 4 | **PASS 4/4** — status “Đang tải hàng đợi việc”; **không** empty; sau delay `#VCUBE-9101`; status biến mất |
| `/lab/queue` (1440) | `[]` | 4 | **PASS 4/4** — “Chưa có đơn nào được giao cho xưởng bạn” + nêu `partner-a9-lab` + CTA “Khai báo máy in”; không error |
| `/lab/queue` (1440) | HTTP 500 → retry | 6 | **PASS 6/6** — `role=alert` “Không tải được hàng đợi việc” + “Thử lại”; **không** empty; retry → dữ liệu thật |
| `/lab/queue` (390, `QueueMobileCards`) | delay / `[]` / 500 | 11 | **PASS 11/11** — `aria-busy` loading, empty + CTA, `role=alert` + retry, không tràn ngang mỗi trạng thái |
| `/admin/products` (1440) | delay 2.5s | 3 | **FAIL 2/3** — không skeleton; hiện empty “Không tìm thấy sản phẩm nào phù hợp” trong lúc tải ⇒ **A9-F1 (P2)**; sau delay sản phẩm thật hiện (C1-3 PASS) |
| `/admin/products` (1440) | HTTP 500 | 2 | **FAIL 2/2** — không error/retry; hiện empty như bảng trống ⇒ **A9-F2 (P2)** |
| 3 bề mặt × 390/768/1440 | dữ liệu bình thường | 9 | **PASS 9/9** — `scrollWidth == innerWidth` ở cả 9 tổ hợp |
| Toàn lượt | — | 2 | **PASS 2/2** — 0 `pageerror`; 0 tràn ngang |

Console error (7 dòng) đều là `Failed to load resource: … 500` **do mock cố ý** ở các kịch bản lỗi;
không có lỗi sản phẩm. Không có `pageerror` nào.

### 10.3 Bằng chứng chính (chuỗi đo được)

| Check | Giá trị thật |
|---|---|
| A1-3 | `TỔNG ĐƠN HÀNG ĐỢI \| —` trong lúc delay |
| A1-5 | `TỔNG ĐƠN HÀNG ĐỢI \| 3 jobs` sau delay |
| A2-4 | `TỔNG ĐƠN HÀNG ĐỢI \| 0 jobs` khi `[]` (0 thật, đã tải xong) |
| A3-4 | `TỔNG ĐƠN HÀNG ĐỢI \| —` khi 500 |
| A4-3 | `Chờ thanh toán: 1 đơn` · `Chưa xác minh tệp in: 2 đơn` · `Chưa gán xưởng: 2 đơn` · `Quá hạn giao: 1 đơn` |
| A4-2/A4-4 | cả 4 card: `…: chưa có dữ liệu đơn. Mở đơn hàng` |

### 10.4 Findings cho owner (QA **không** tự sửa)

#### A9-F1 — P2 — `/admin/products` báo “không tìm thấy sản phẩm” khi catalog còn đang tải

- **Hiện tượng:** delay 2.5s cho `products` ⇒ trong `main` **0** `.animate-pulse`, **0** `aria-busy`;
  empty state “Không tìm thấy sản phẩm nào phù hợp” hiện ngay. Sau delay sản phẩm thật hiện (fetch không hỏng).
- **Nguyên nhân (source):** `AdminProductsPanel` chỉ nhận `products: Product[]`
  (`src/frontend/components/admin/AdminProductsPanel.tsx:22-28`); `AdminDashboardView` không truyền
  `productsLoading` (`src/frontend/views/AdminDashboardView.tsx:425-431`), dù `useCatalogData` đã có cờ này.
  `DataTable` không nhận `loading` ⇒ `rows=[]` bị render như empty.
- **Ảnh hưởng:** admin đọc thành “cửa hàng trống” thay vì “đang tải”; thao tác tiếp theo (thêm/sửa) dựa trên
  niềm tin sai.
- **Gợi ý sửa (chưa áp):** truyền `productsLoading` / `onRetryProducts` xuống panel và dùng
  `DataTable loading` (hoặc `Skeleton` như `Group5ProductionPanel.renderOrdersGate`) trước khi render empty.

#### A9-F2 — P2 — `/admin/products` hiện empty thay vì lỗi khi đọc catalog 500

- **Hiện tượng:** `products` trả 500 ⇒ không có text lỗi/“Thử lại”; chỉ có “Không tìm thấy sản phẩm nào phù hợp”.
- **Nguyên nhân (source):** `useCatalogData` bật `productsError` nhưng `AppRoutes` chỉ chuyển cờ này cho
  Home/Explore (`src/frontend/routes/AppRoutes.tsx:154-224`); panel admin không có nhánh lỗi.
- **Ảnh hưởng:** lỗi hạ tầng bị trình bày như “danh mục rỗng” — false empty, không có đường thử lại.
- **Gợi ý sửa (chưa áp):** truyền `productsError` + `onRetryProducts` xuống `AdminProductsPanel`, render
  `role=alert` + nút “Thử lại” (đúng pattern `Group5ProductionPanel`).

#### A9-F3 — P3 — `/admin/overview` không phân biệt lỗi đọc với “chưa có dữ liệu”

- **Hiện tượng:** `orders` 500 ⇒ 4 queue card + KPI = `—`, **không** banner lỗi/retry (khác `/admin/orders`).
- **Đánh giá:** **không** false-success (không hiện `0`), nhưng admin phải tự mở `/admin/orders` mới biết
  lỗi. Đề xuất: banner nhỏ “Không tải được đơn — Thử lại” khi `ordersError` (nếu muốn truyền cờ xuống overview).

### 10.5 NOT RUN / giới hạn

| Hạng mục | Trạng thái |
|---|---|
| HTTP 401/403/406, timeout mạng thật, Supabase paused/DNS | **NOT RUN** — lượt này chỉ mock `[]` và **500** |
| Realtime `orders` cập nhật giữa lúc loading/lỗi | **NOT RUN** |
| Ghi DB/Storage, RLS thật, retry idempotent ở server | **NOT RUN** — ngoài phạm vi browser fixture |
| `/admin/products` loading/lỗi sau fix | **PASS** — 63/63 + 72/72 responsive (`a9-run-after.json`) |
| Designer/khách (`/orders`) loading/empty/error | **NOT RUN** — A-9 chỉ admin + lab |
| 768 cho empty/error của admin | **NOT RUN** — empty/error admin đo ở 1440; mobile đo ở `/lab/queue` 390 |

**Cảnh báo flake:** kịch bản delay dựa trên `waitFor` trạng thái + `sleep(DELAY_MS + …)`; máy rất chậm có thể
cần tăng `DELAY_MS`. Mock **không** mô phỏng mất gói/chập chờn. Working tree đang dirty (agent khác ghi song
song) và dev server HMR ⇒ chạy lại ngay trước khi chốt, đừng dùng số §10 làm baseline đóng băng.
