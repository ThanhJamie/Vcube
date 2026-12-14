<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# SEC-DB — audit policy/grants/functions ĐANG CHẠY (2026-11-11)

> **Tầng bằng chứng: DEPLOYED-POLICY-READ.** Đọc `pg_policies`, `information_schema.role_table_grants`,
> `pg_trigger`, `pg_proc`, `storage.buckets` trên project Supabase hiện hành bằng truy vấn **SELECT-only**.
> **Không** đọc bảng dữ liệu/PII, **không** chạy JWT negative test, **không** ghi/áp gì.
> Mọi kết luận dưới đây là *metadata policy deployed*, không phải RUNTIME-NEGATIVE-TEST.

## 0. Tóm tắt

| ID | Kết luận deployed | Mức |
|---|---|---|
| P0-1 | **XÁC NHẬN**: xưởng được gán UPDATE được `status_stage_index` (kể cả 3) — policy cho phép, trigger chỉ allow-list cột | P0 |
| P0-2 | **XÁC NHẬN**: anon INSERT `orders` không bị ràng buộc `status/stage/assigned_workshop_id` | P0 |
| P0-3 | **XÁC NHẬN**: mọi role `lab` đọc được **toàn bộ** `order_files` + object `cad-files` gắn `order_files` | P0 |
| P0-5 | **CHƯA PHƠI**: bucket `print-files` **không tồn tại**; draft chưa áp | — |
| P1 | **DRIFT repo↔DB**: 5 function deployed không có trong `supabase/migrations` | P1 |

## 1. P0-1 — lab PATCH thẳng nấc in

| Bằng chứng deployed | Giá trị |
|---|---|
| Policy `vcube_orders_workshop_update_progress` | `cmd=UPDATE`, `roles={authenticated}`, USING/WITH CHECK `assigned_workshop_id = current_workshop_partner_id()`; **không giới hạn cột** |
| Trigger `trg_protect_order_privileged_columns` | `BEFORE UPDATE`, function `fn_protect_order_privileged_columns` |
| Function body | lab được đổi đúng `array['status','status_stage_index','layer_progress','updated_at']`; admin bypass |
| Constraint | `orders_status_stage_index_range_chk` chỉ `0..7`; **không** có ràng buộc chuyển nấc |
| RPC/trigger khác | Không có `advance_order_stage`/file-proof trigger |

⇒ Xưởng được gán `PATCH /rest/v1/orders?id=eq.<id>` với `{"status_stage_index":3}` **hợp lệ ở DB**.
Chưa chứng minh HTTP 204 (cần JWT lab thật + order fixture): **RUNTIME-NEGATIVE-TEST = NOT RUN**.

**Containment đề xuất (review, chưa áp):** trigger `BEFORE UPDATE` chặn `old.status_stage_index < 3 → new >= 3` khi thiếu marker server-side; hoặc chuyển sang RPC `advance_order_stage` + thu hồi UPDATE trực tiếp của lab. Rollback: drop trigger/khôi phục policy cũ (có trong `20261010_harden_rls.sql`).

## 2. P0-2 — anon INSERT tự đặt nấc/gán xưởng/items

| Bằng chứng deployed | Giá trị |
|---|---|
| Policy `vcube_orders_guest_insert` | `roles={anon,authenticated}`, WITH CHECK chỉ: `secure_access_token` not null & length ≥12, `customer_email` khác rỗng, `items is not null`, `user_id is null or = auth.uid()` |
| Grants | `anon` có INSERT (và cả UPDATE/DELETE/SELECT grant thô) trên `public.orders`; RLS mới là cổng |
| Cột | `status` default `pending_payment`, `status_stage_index` default 0 — **nhưng client được ghi đè** vì policy không chặn |
| RPC `create_order_atomic` | **ĐÃ deploy**, `SECURITY DEFINER`, `search_path=public`, anon EXECUTE=true; body ép `status='pending_payment'`, `status_stage_index=0`, token server sinh, `assigned_workshop_id` chỉ admin, idempotency ≥16 ký tự |

⇒ Đường INSERT trực tiếp vẫn mở dù RPC an toàn đã có. Fix nên là: **revoke INSERT trực tiếp** (hoặc siết WITH CHECK `status='pending_payment' AND status_stage_index=0 AND assigned_workshop_id IS NULL`) và chuyển checkout guest sang `create_order_atomic`. **Giữ guest checkout** — RPC đã hỗ trợ anon.

**RUNTIME-NEGATIVE-TEST = NOT RUN** (không tạo order thật).

## 3. P0-3 — lab đọc mọi `order_files` / `cad-files`

| Bằng chứng deployed | Giá trị |
|---|---|
| Policy `vcube_order_files_buyer_read` | SELECT `(is_admin_or_lab() OR EXISTS(orders o WHERE o.id=order_id AND o.user_id=auth.uid()))` |
| Policy `vcube_cad_files_order_files_read` | SELECT object khi `of.storage_path = objects.name AND (o.user_id = auth.uid() OR is_admin_or_lab())` |
| RPC `get_my_order_files` | WHERE `(is_admin_or_lab() OR o.user_id=auth.uid())` |
| `is_admin_or_lab()` | `current_app_role() in ('admin','lab')` — **không** kiểm assigned workshop |
| Bucket `cad-files` | private, 150 MB, MIME gồm `application/octet-stream` |
| Bucket `print-files` | **không tồn tại** |

⇒ Bất kỳ tài khoản `lab` nào cũng đọc metadata + object CAD gắn `order_files` của mọi đơn.
Policy `vcube_cad_files_buyer_read` còn so khớp `orders.items::text LIKE '%'||objects.name||'%'` (dễ khớp rộng).

**RUNTIME-NEGATIVE-TEST = NOT RUN** (cần JWT lab A/lab B + object fixture).

**Containment đề xuất:** scope `order_files`/storage read theo `assigned_workshop_id = current_workshop_partner_id()` cho lab; giữ buyer owner + designer owner; admin đúng phạm vi. Không tái dùng `cad-files` cho tệp in.


## 3b. P0-6 — self-grant quyền tải file số (phát hiện 12/11, cần owner xử lý ngay)

Đọc body **deployed** của `finalize_digital_delivery` (`pg_get_functiondef`) cho thấy điều kiện:

```sql
select (v_order.payment_status = 'paid')
       or exists (select 1 from public.order_items oi
                  where oi.order_id = v_order.id and oi.fulfillment = 'digital')
  into v_ready;
```

⇒ Chỉ cần đơn có **một dòng `fulfillment='digital'`** là hàm cấp `order_files` **dù chưa thanh toán**.

Kết hợp với `create_order_atomic` (SECURITY DEFINER, anon/authenticated EXECUTE) nhận `p_items` do client gửi
(`product_id`, `fulfillment='digital'`, `unit_price` tuỳ ý) ⇒ một tài khoản đã đăng nhập có thể:

1. Tạo đơn qua RPC với item digital của product bất kỳ (giá 0), `payment_status='awaiting_payment'`.
2. Gọi `finalize_digital_delivery(order_id)` (owner) → `v_ready=true` vì có item digital.
3. `order_files` được ghi; policy storage `order_files` cho owner ký URL → **tải file số chưa trả tiền**.

Mức bằng chứng: **FACT** (body deployed + quyền EXECUTE + policy storage) · khai thác **chưa chạy** (RUNTIME-NEGATIVE-TEST = NOT RUN).

**Containment khẩn (owner/DB owner review, KHÔNG tự áp):**
- Sửa `finalize_digital_delivery`: `v_ready := (v_order.payment_status = 'paid')` (bỏ nhánh `OR digital item`); chỉ admin/service được finalize hộ/retry.
- Hoặc tạm `revoke execute on function public.finalize_digital_delivery(text,text) from authenticated;` trong lúc chờ sửa (checkout buyer sẽ không tự finalize; cần job server).
- `create_order_atomic`: không nhận `p_items` tuỳ ý từ client; server đọc product/giá và chỉ cho `fulfillment='digital'` khi product có `price_digital>0` + payment policy.
- Kiểm `order_files` INSERT chỉ do server; thêm audit.
- Chạy negative test trên môi trường được phép: user mới → tạo đơn digital 0đ → gọi finalize → phải **0 dòng/42501**.

## 3c. Cập nhật 2026-11-12 — containment đã áp (owner duyệt)

- **P0-6 MITIGATED:** `finalize_digital_delivery` chỉ cấp khi `payment_status='paid'`; bỏ `is_admin_or_lab`; probe: unpaid=0 file, paid=1 file; forged anon paid bị `42501`.
- **P0-2 MITIGATED (interim):** policy `vcube_orders_guest_insert` thêm điều kiện pending_payment/stage 0/layer 0/assignment null/awaiting|cod/isPaid≠true; probe guest hợp lệ PASS, paid giả DENY.
- **P0-1 MITIGATED (trigger):** `trg_orders_stage_gate` chặn non-admin/service nhảy `old.stage<3 → new>=3`; probe lab `DEMO-O02` 2→3 = **DENIED_42501**, admin = ALLOWED.
- **P0-3 MITIGATED (file số):** bỏ `is_admin_or_lab()` khỏi `order_files` SELECT/INSERT/UPDATE, storage `cad-files` order-files read, và `get_my_order_files`; probe lab đọc `order_files`/RPC = **0**, admin = 1.
- **Còn hở:** `warranty_claims` vẫn `is_admin_or_lab()` (chưa scope); bucket `print-files`/verifier chưa có.
- Chi tiết + rollback: `docs/po/marketplace/W1-EXECUTION-REPORT-20261112.md`; câu lệnh: `docs/security/applied/2026-11-12-w1-containment.sql` + `2026-11-12-p0-1-p0-3.sql`.

## 4. Drift repo ↔ DB (P1)

Các function **đang chạy** nhưng **không có** trong `supabase/migrations/*.sql` (13 file):
`create_order_atomic`, `confirm_payment_atomic`, `claim_guest_order`, `finalize_digital_delivery`, `get_my_order_files`
(cùng các cột/RPC đi kèm như `idempotency_key`, `order_items`, `payment_transactions` mở rộng ở mức deployed).

Hệ quả: **repo migrations không tái tạo được DB hiện tại**; mọi thiết kế migration mới phải đối chiếu deployed, không chỉ 13 file.
Đề xuất: đưa các định nghĩa deployed vào chuỗi migration (hoặc file baseline mới) sau review, có rollback; chưa làm trong vòng này.

Ghi chú security definer: `create_order_atomic`/`confirm_payment_atomic`/`claim_guest_order`/`get_my_order_files` đặt `search_path=public` (không `pg_temp`). Cần kiểm quyền CREATE trên schema `public` của role ứng dụng; nếu public ghi được thì đây là rủi ro search_path. **Chưa đo**, ghi NOT RUN.

## 5. Đã kiểm sạch (metadata)

- `confirm_payment_atomic`: chỉ admin/service_role được xác nhận thanh toán; idempotent theo `transaction_id`/đã paid.
- `claim_guest_order`: yêu cầu đăng nhập + token ≥12 + chỉ gắn user_id khi null/self.
- `create_order_atomic` body: ép stage 0/status pending_payment/token server/assignment admin-only; `p_items` bắt buộc `product_id`, `seller_type`, `fulfillment`.
- `is_admin_or_lab`, `current_workshop_partner_id`: SECURITY DEFINER + search_path cố định.
- Không tìm thấy policy cho `print-files` (bucket chưa có) ⇒ draft P0-5 chưa phơi.

## 6. NOT RUN

| Kiểm | Lý do |
|---|---|
| JWT lab PATCH 2→3 (204?) | cần tài khoản lab + order fixture trên môi trường được phép ghi |
| anon INSERT order stage 3 | không tạo order thật |
| lab B đọc file lab A (table + signed URL) | cần object/fixture + JWT 2 lab |
| buyer license / designer owner / anon negative | cần fixture |
| search_path exploitation | cần kiểm grant CREATE trên `public` |

## 7. Việc cần PO/DB owner

1. Duyệt hướng đóng P0-1/P0-2 (trigger/RPC + revoke INSERT) **giữ guest checkout**.
2. Duyệt scope lab cho `order_files`/`cad-files` (P0-3) trước khi chọn nguồn in catalog.
3. Quyết định xử lý drift 5 function deployed (đưa vào migration chain hay baseline riêng).
4. Môi trường kiểm soát + fixture cleanup để chạy negative test (không dùng DB đang có dữ liệu thật).
