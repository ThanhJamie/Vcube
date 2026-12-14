<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=vcube-security -->
# ADMIN-CONTRACTS — hợp đồng DB cho panel admin (W0)

> Read-only. KHÔNG sửa source, KHÔNG apply DB, KHÔNG chạm Storage.
> Base `main` @ `bd12183`. `DEPLOYED-READ` = có trong chuỗi **16 migration** đã dựng sạch trên DB trắng (2026-11-13; #15 đã áp project hiện tại — xem `docs/security/applied/2026-11-13-migration-chain.md`); `NOT RUN` = chưa đo.

**TL;DR:** hoàn tiền chỉ có nghĩa **toàn bộ** (RPC từ chối số tiền lệch tổng đơn); chuyển nấc **có
cổng DB cho cả admin** — chỉ +1 nấc, nấc ≥3 cần `paid` và chặn COD (migration #15); thanh toán chỉ
một nguồn `confirm_payment_atomic`; chỉ **1 role `admin`**, chưa tách Ops/Catalog/Finance/Support.

---

## 1. Refund contract

`public.refund_order(p_order_id text, p_amount numeric default null, p_reason text default null)` —
`supabase/migrations/20261114_w21_containment.sql:267-311` (`DEPLOYED-READ`; bản trước ở
`20261113_admin_containment.sql:11-58`, gốc `20261112_runtime_reconciliation.sql:988-1013`).

| Khía cạnh | Thực tế | Bằng chứng |
|---|---|---|
| Điều kiện gọi | `is_admin()` hoặc JWT `service_role` | `:275` |
| Trạng thái nguồn | chỉ `paid`; `refunded` ⇒ trả **bản ghi cũ**, không raise; khác ⇒ `22023` | `:280-293` |
| Số tiền | `p_amount` null ⇒ `total`; lệch quá **0,5đ** ⇒ `22023` (**full-only**); `<= 0` ⇒ `22023` | `:295-300` |
| Lý do | bắt buộc, `null`/rỗng ⇒ `22023` | `:301` |
| Đơn | **luôn** `payment_status='refunded'` + `payment.status` + `refundedDate` | `:303-305` |
| File | revoke mọi `order_files` **chưa** revoke của đơn | `:306-308` |
| Sổ | 1 dòng `order_refunds(order_id, amount, reason, actor)` | `:309` |
| Idempotency | **retry idempotent**: lần 2 trả đúng bản ghi sổ cũ; `23505` khi đơn `refunded` mà **thiếu** dòng sổ (`:284`) **hoặc** `p_amount` khác số đã hoàn >0,5đ (`:285-287`) | `:280-291` |
| Grant | `revoke` khỏi `public`/`anon`; `authenticated` + `service_role` execute | `:313-315` |

RPC **chỉ hỗ trợ hoàn toàn phần**: `p_amount` lệch `orders.total_amount` quá 0,5đ bị từ chối ngay
(`:296-298`), nên không còn đường "hoàn 30% nhưng khoá 100%". Không có bảng phân bổ, không hoàn theo
`order_items`, không hoàn 2 lần, không hoàn bù.

**Đơn mixed (in + file số):** revoke theo `order_id`, không theo `order_items.fulfillment`
(`:306-307`) ⇒ hoàn trước khi in xong vẫn revoke file số; khách đã tải file vẫn bị revoke —
không có "giữ quyền tải, hoàn phần in". Chấp nhận ở W1, không phải bug.

**UI được phép ở W1:**

| Cho phép | Cấm |
|---|---|
| Ô số tiền **read-only = `orders.total_amount`** (`RefundOrderDialog.tsx:71-79`) | ô nhập tự do, sửa số tiền |
| Nhãn "Hoàn toàn bộ" + lý do bắt buộc | "Hoàn một phần", "hoàn 50%", "hoàn phí ship" |
| Cảnh báo revoke toàn bộ file số, không hoàn nguyên từ UI | hoàn lần 2 như thao tác mới, hoàn bù |
| Ẩn nút khi `payment_status <> 'paid'` hoặc `refunded` | gọi RPC với `p_amount` khác total |

`OrderService.refundOrder` (`src/backend/services/orderService.ts:642`) chỉ chuyển tiếp RPC và **không**
báo thành công khi RPC lỗi/không trả `refund_id`. Partial refund chỉ mở khi có **bảng allocation**
(theo `order_items`/kỳ thanh toán) **và** ledger đối soát.

---

## 2. Stage transition contract

Nguồn nấc: `src/backend/services/workshop/constants.ts:20-29`; chi tiết `docs/po/V1-ORDER-STATUS-ENFORCEMENT.md:82-97`.

| Nấc | Nhãn | `orders.status` | Điều kiện vào (PO) | Nguồn DB hôm nay |
|---:|---|---|---|---|
| 0 | Chờ thanh toán | `pending_payment` | — | có |
| 1 | Nhận việc / kiểm hồ sơ | `processing` | nhận việc, không cần payment/proof | **thiếu** "ai nhận, lúc nào" |
| 2 | Sẵn sàng in | `processing` | hồ sơ đủ, chờ cổng | `items` jsonb (một phần) |
| 3 | Bắt đầu in | `printing` | payment **và** proof tệp in | payment có; proof **thiếu** (`order_print_files` còn draft) |
| 4 | Đang in | `printing` | xưởng accepted + `layer_progress` | `assigned_workshop_id` có; "accepted" **thiếu** |
| 5 | Hậu kỳ | `post_processing` | in xong | `layer_progress` (không ràng buộc) |
| 6 | QC / đóng gói | `post_processing` | QC pass | **thiếu** (không bảng/cột QC) |
| 7 | Xuất xưởng / giao | `shipping` | đã ship | `carrier`/`estimated_delivery` (không kiểm) |
| — | `completed` | `completed` | chỉ từ nấc 7 + `shipping` | không cưỡng chế |
| — | `cancelled` | `cancelled` | admin, cần lý do | không cưỡng chế, **không** cột lý do |

`packaging` có trong CHECK nhưng **không nấc nào map tới** ⇒ không dùng.

**Cưỡng chế hiện có** — `fn_orders_stage_gate`, `20261113_admin_containment.sql:64-90` (bản gốc
`20261112_runtime_reconciliation.sql:844-862`):

- `:71-73` — **chỉ** JWT `service_role` bypass; `is_admin()` **không còn** bypass (migration #15 bỏ).
- `:75-78` — cấm nhảy cóc: `new > old + 1` ⇒ `42501`. Chỉ cho **+1 nấc**.
- `:80-87` — `new > old AND new >= 3` ⇒ bắt buộc `payment_status='paid'` (`:81-83`) **và**
  `payment_method <> 'cod'` (`:84-86`), cả hai đều `42501`. COD bị chặn vĩnh viễn ở nấc in.
- **Không** chặn lùi nấc/giữ nguyên, terminal; không kiểm xưởng được gán (việc đó ở RLS + trigger chặn
  cột đặc quyền — `V1-ORDER-STATUS-ENFORCEMENT.md:60-66`). Đường ghi nấc đều là PostgREST UPDATE:
  admin `orderStatus.ts:51-63`, xưởng `workshop/queue.ts:39-50`.

**API đọc luồng — ĐÃ CÓ:** `allowed_order_transitions(p_order_id text) returns table(next_stage int,
allowed boolean, reason text)` — `20261113_admin_containment.sql:95-136`, `stable security definer`,
chỉ `is_admin()`/`service_role` (`:102-104`), **không** ghi dữ liệu.

- `next_stage = coalesce(status_stage_index,0)+1` (`:109`); quá 7 ⇒ `(7,false,'Đơn đã ở nấc cuối.')`.
- `false` + lý do khi: `completed`/`cancelled` (`:114-117`), `payment_status='refunded'` (`:118-121`),
  nấc ≥3 thiếu `paid` (`:122-125`), nấc ≥3 mà `payment_method='cod'` (`:126-129`).
- `(v_next, true, null)` khi đủ điều kiện (`:130`).
- UI đọc `reason` để disable nút + hiện lý do; **không** tự suy luật trong component.

### 2.1 Cổng tệp in (print-file) — vẫn DRAFT, fail-closed

`print-files` bucket + `order_print_files` + verification **chưa áp**: file
`docs/security/print-files-storage-policy.draft.sql` là DRAFT / BLOCKED_RUNTIME, **không** nằm trong
`supabase/migrations/`, chưa có lần chạy DB/Storage nào (RUNTIME-NEGATIVE-TEST = NOT RUN).

⇒ **Cổng in fail-closed:** nấc 3 mở theo `payment_status='paid'` (không COD), nhưng "đủ tệp in" **không** có nguồn DB.
UI xưởng/admin dùng `src/lib/printFileReadiness.ts`: chỉ mở khi có **xác minh máy chủ** cho đúng nguồn;
`path`/`productId`/`verifiedAt` client khai không mở cổng. Thiếu nguồn ⇒ chặn bắt đầu in, không suy diễn.

`NOT RUN`: quyết định COD cho tương lai, nguồn proof tệp in, mốc áp cho đơn cũ (§6).

---

## 3. PII / quyền

Hiện **một role `admin`** (`20261010_harden_rls.sql:68-79`), chưa tách Ops/Catalog/Finance/Support —
cột "Vai trò" là **đề xuất tương lai**.

| Field | Nguồn | Panel | Nhạy cảm | Vai trò cần |
|---|---|---|---|---|
| `orders.secure_access_token` | `baseline:678` | orders | **cao** — token = quyền xem đơn guest | chỉ backend; **không** render/copy/log |
| `orders.customer_phone/email/name` | `baseline:670-673` | orders, users | TB | Support/Ops |
| `orders.shipping_address` | `baseline:681` | orders | **cao** — địa chỉ nhà | Ops/Finance; Support chỉ mask |
| `orders.payment`, `payment_transactions` | `baseline:684`, `:376-391` | orders | **cao** — tiền | Finance |
| `designer_payout_info.bank_account/tax_id` | `20261013090000_sec01_payout_table.sql:31-38` | designers | **cao** | Finance, qua `admin_get_designer_payout`; **không** SELECT thẳng (`:52-53` revoke) |
| `kyc_records.*` (`doc_number`, `tax_id`, `bank_*`, `payload`) | `baseline:887-902` | designers/users | **cao** | Finance/Compliance có audit |
| `user_profiles.role/phone` | baseline (profile) | users | TB | Support; sửa role = Finance/Owner |
| `order_refunds.amount/reason/actor` | `:955-962` | audit-log | **cao** — tiền | Finance; hiện chỉ `is_admin()` đọc (`:966-968`) |
| `order_files.storage_path/revoked_*` | `:952-953`, `:970-984` | orders | TB | Support (trạng thái); tải file = chủ đơn |

Luật chung: panel **không** hiển thị token; field nhạy cảm đọc qua RPC/`select` cột hẹp, không `select *`; `order_refunds` chỉ có policy SELECT ⇒ audit-log read-only.

`NOT RUN`: JWT/runtime role thật, Storage object listing, policy chi tiết `user_profiles` (§6).

---

## 4. Payment contract

- **Nguồn duy nhất:** `confirm_payment_atomic(p_order_id, p_ref)` — `20261112_runtime_reconciliation.sql:312-443` (`DEPLOYED-READ`):
  chặn non-admin/service (`:333-335`), idempotent theo `transaction_id` + trạng thái `paid`
  (`:347-369`), ghi `payment_transactions`, set `paid` + `status_stage_index >= 1`, gọi
  `finalize_digital_delivery` cùng transaction nếu có item `digital` (`:425-433`).
- **Client không được set `paid`.** Không panel nào PATCH `payment_status='paid'`; `orders.payment`
  fallback chỉ để hiển thị. `vcube_orders_admin_all` (`harden_rls.sql:354-355`) vẫn cho PATCH ⇒ lỗ cần
  đóng bằng quy ước "chỉ dùng RPC", chưa cưỡng chế DB. Refund là RPC riêng, không PATCH `payment_status`.
- **COD bị chặn ở nấc in (DB):** DB từ chối mọi lần vào nấc ≥3 khi `payment_method='cod'`
  (`20261113_admin_containment.sql:84-86`), `allowed_order_transitions` trả `(next,false,'COD chưa bật.')`
  (`:126-129`). UI chỉ disable **bắt đầu sản xuất** (`canStartProduction` = `paid`); nút "Xác nhận đã
  nhận tiền" **vẫn hiển thị** cho đơn COD (`AdminOrderDetailPanel.tsx:389` — không lọc COD,
  `handleConfirmPayment` không chặn COD) ⇒ **gap UI cần đóng**.

---

## 5. Checklist W1 cho UI

Suy ra trực tiếp từ §1–§4, không mở rộng:

1. Refund: khoá số tiền = tổng đơn, nhãn "Hoàn toàn bộ", lý do bắt buộc, cảnh báo revoke file.
2. Refund: ẩn nút khi `payment_status <> 'paid'` hoặc `refunded`; sau khi hoàn panel chỉ đọc.
3. Refund: không hiện "số tiền còn lại" — đơn là `refunded` toàn bộ.
4. Stage: mỗi nút chuyển nấc phải hiện **lý do chặn** từ `allowed_order_transitions` (§2); không disable im lặng. `refunded`/`cancelled`/`completed` ⇒ disable mọi thao tác + badge.
5. Stage: UI chỉ mở **+1 nấc** (DB đã chặn nhảy cóc, kể cả admin); không lùi nấc, không tự suy luật payment/COD trong component.
6. Payment: chỉ nút "Xác nhận đã nhận tiền" gọi `confirm_payment_atomic`; không ô nhập `payment_status`. Đơn `cod`: DB chặn nấc ≥3, UI chỉ disable bắt đầu sản xuất — nút xác nhận thanh toán còn hiển thị (gap UI cần đóng, §4).
7. PII: không render `secure_access_token`; `shipping_address`/bank/MST/KYC chỉ ở panel tương ứng (§3),
   không vào list view.
8. Audit: panel audit-log hiển thị `order_refunds` read-only, không nút sửa/xoá.

---

## 6. Điều kiện owner (PO + DB owner) phải duyệt

| # | Việc | Trạng thái |
|---|---|---|
| D1 | Partial refund có mở không; nếu có thì bảng allocation + ledger thế nào | **ĐÃ CHỐT full-only** (migration #15, giữ ở #16 — từ chối số tiền lệch tổng đơn); mở partial vẫn cần allocation + ledger |
| D2 | Giữ "hoàn tiền ⇒ revoke toàn bộ file" cho đơn mixed không | mở — ảnh hưởng quyền lợi khách |
| D3 | Bỏ bypass `is_admin()` ở `fn_orders_stage_gate` không | **ĐÃ BỎ** (migration #15: chỉ `service_role` bypass) |
| D4 | COD có tính là đủ điều kiện sản xuất không | **ĐÃ CHỐT: KHÔNG** — COD bị chặn ở nấc ≥3 |
| D5 | Nguồn proof tệp in (`order_print_files` draft) + bảng QC | mở — bucket/verification vẫn draft, cổng in fail-closed (§2.1) |
| D6 | Tách role Ops/Catalog/Finance/Support hay giữ 1 `admin` | mở — quyết định §3 |
| D7 | Ai được `execute` `allowed_order_transitions` | **ĐÃ CHỐT** — `is_admin()`/`service_role` (migration #15 `:102-104`) |

`NOT RUN` (read-only, không đo được): role/JWT runtime production, Storage object listing, hành vi
partial refund trên dữ liệu thật, số policy hiệu lực trên DB sống (`node scripts/verify-rls.mjs`).
