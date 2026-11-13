<!-- doc-meta: status=draft; verified=2026-11-12; owner=vcube-security; wave=W1 -->
# W1-SECURITY-REVIEW — gói migration draft P0-1 / P0-2 / P0-3 / P0-6

> **Trạng thái 12/11: ĐÃ ÁP MỘT PHẦN (owner duyệt).**
> P0-6 + P0-2 interim + P0-1 trigger + P0-3 file/warranty đã chạy trên project;
> **Phase 1/2 đầy đủ và print-files/verifier vẫn DRAFT/CHƯA ÁP.**
> Không có lần chạy DB/Storage/API nào trong wave này. Không sửa `src/**`, không sửa
> `supabase/migrations/**`, không commit/push, không tạo migration mới.
> Mọi câu "đã vá" trong tài liệu này **không tồn tại** — chỉ có "draft sẵn sàng để
> DB owner duyệt". Negative test **NOT RUN** cho tới khi có môi trường test + JWT +
> fixture (xem §6).
>
> **Ngoại lệ F0 (12/11): ĐÃ ÁP DB + probe thật** — `docs/security/applied/2026-11-12-f0-digital-price.sql`,
> append vào cuối `supabase/migrations/20261112_runtime_reconciliation.sql`; chi tiết §11.
>
> Nguồn bằng chứng:
> * `docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md` (DEPLOYED-POLICY-READ: `pg_policies`,
>   `pg_proc`, `pg_trigger`, grants, `pg_get_functiondef`) — ngày 11/11.
> * `docs/po/SEC-GATE-AUDIT-2026-11-11.md` (đọc source `bce9154` + patch V1-GATE).
> * `docs/po/marketplace/OBJECT-ACCESS-MATRIX.md` (ma trận đích 4 vai trò).
> * `docs/po/marketplace/W0-EVIDENCE-MAP.md` (baseline/dirty/snapshot).
> * Source: `scripts/sql/2026-11-09-digital-delivery.sql`, `scripts/sql/2026-11-09-order-atomic.sql`,
>   `supabase/migrations/20261010_harden_rls.sql`, `src/backend/services/deliveryService.ts`,
>   `src/backend/services/orderService.ts`, `src/backend/services/workshop/queue.ts`,
>   `src/backend/supabase/database.ts`, `src/backend/services/orderGateway.ts`.

---

## 0. Tóm tắt cho người ký

| Hạng mục | Kết luận W1-SEC |
|---|---|
| P0-6 `finalize_digital_delivery` | **ĐÃ ÁP 12/11**: paid-only + bỏ lab + `pg_temp`; probe unpaid=0/paid=1. |
| P0-2 INSERT trực tiếp | **ĐÃ ÁP interim 2A** (WITH CHECK, không cần cột Phase 1); probe paid giả DENY, guest hợp lệ PASS. **PHASE 2 chưa áp.** |
| P0-1 lab PATCH nấc | **ĐÃ ÁP trigger** `trg_orders_stage_gate`; lab 2→3 DENY, admin ALLOW, lab 0→1 ALLOW. **2026-11-13 (D3/D4):** bỏ bypass admin, cấm nhảy cóc, cổng paid/COD ở nấc ≥3 — §12. RPC `allowed_order_transitions` đã có. |
| P0-3 lab đọc tệp số | **ĐÃ ÁP** bỏ lab khỏi `order_files`/storage `cad-files`/`get_my_order_files` + warranty scope; probe lab=0/admin=1. `print-files`/verifier vẫn draft. |
| P0-6 + P0-2 | **Phải cùng một đợt.** Chỉ một trong hai ⇒ chuỗi "tải file số miễn phí" vẫn mở (chứng minh ở §5). |
| Phát hiện mới W1-SEC-01 | Lab **tự INSERT** `order_files` (path biết trước) rồi đọc object ⇒ leo thang 2 bước. Đóng ở `print-files §8.1b`. |
| Phát hiện mới W1-SEC-02 | Bản nháp cũ `revoke ... on public.order_items` sẽ **phá admin confirm** (client-side). Đã gỡ khỏi PHASE 2, chuyển thành 2.3b có điều kiện. |
| Điều kiện tiên quyết lớn nhất | App phải chạy `VITE_ATOMIC_ORDER=true` (checkout qua `create_order_atomic`). Nếu không, không có bản vá SQL-only nào an toàn. |
| Còn mở (không thuộc W1-SEC) | Underpayment do giá client khai (D-9), verifier tệp in (P0-4), guest mua file số (P0-13), audit log tải file. |
| F0 kênh tệp số (12/11) | **ĐÃ ÁP DB**: `orders.pricing_source` + 2 trigger (orders `BEFORE INSERT/UPDATE OF items`, order_items `BEFORE INSERT/UPDATE`). Probe: giá thấp ⇒ `22023`; giá đúng ⇒ `server`; đơn có dòng in ⇒ `legacy` không chặn; `order_items` digital 1 ⇒ 70000. Chi tiết §11. |

---

## 1. Artefact của gói

| File | Loại | Đụng dữ liệu đang chạy? | Nội dung W1-SEC |
|---|---|---|---|
| `docs/security/digital-delivery-guard.draft.sql` | draft SQL | **Có** (`finalize_digital_delivery`, `order_files` writer) | Viết lại: preflight (§0), chỉ cấp khi `paid` (§1), ownership service/admin/owner/guest-token, `search_path = public, pg_temp`, phương án B (revoke EXECUTE) tắt sẵn (§2), rollback (§3–§4), N1–N8 (§5) |
| `docs/security/order-status-enforcement.draft.sql` | draft SQL | **Có** (orders/order_items grants, policies, trigger) | Thêm preflight grant + cổng Phase 2 (§0.f–0.h), **PHASE 2A interim** (WITH CHECK), gỡ revoke `order_items` (2.3b), ghi 0-row semantics, §2.5 cross-ref P0-3, §1.10b phụ thuộc P0-6, T1–T12 (§TEST), RB-2A |
| `docs/security/print-files-storage-policy.draft.sql` | draft SQL | **Có** (§8) | Thêm **§8 P0-3 containment**: `order_files` read/insert/update bỏ lab; `cad-files` read bỏ lab; thay body `get_my_order_files`; siết `order_print_files` theo `verified_at`; P3-N1–N8; rollback §8.8 |
| `docs/po/marketplace/W1-SECURITY-REVIEW.md` | review (file này) | Không | Thứ tự áp, phụ thuộc, rollout/rollback, test matrix, điều kiện ký, rủi ro vá một phần |

Không có file nào nằm trong `supabase/migrations/**`. Không có dependency mới.

---

## 2. Nội dung từng bản vá (đọc kèm diff)

### 2.1 P0-6 — `finalize_digital_delivery`

| Trước (deployed) | Sau (draft §1) |
|---|---|
| `v_ready := payment_status='paid' OR exists(order_items.fulfillment='digital')` | `v_ready := payment_status='paid'` **và** đơn không `cancelled` |
| ownership: `is_admin_or_lab() OR owner OR guest-token` | `service_role OR is_admin() OR owner OR guest-token` |
| `set search_path = public` | `public, pg_temp` |
| trả 0 dòng khi chưa đủ điều kiện | giữ nguyên (UI đọc là "chưa có tệp", không phải lỗi) |
| unique index `ux_order_files_order_path` là điều kiện ngầm | preflight §0.c kiểm trước (thiếu ⇒ `on conflict` 42P10) |

Bất biến giữ nguyên: chữ ký `(text, text)`, danh sách 10 cột trả về, nguồn cấp tệp là
`order_items` + `digital_assets` (không dùng `orders.items`), `on conflict do nothing`,
mã lỗi `22023`/`42501`, guest token ≥12.

**Không đóng:** underpayment (giá client khai) — xem §5.4 và `order-status §1.10b`.

### 2.2 P0-2 / P0-1 — `order-status-enforcement`

Thay đổi so với bản nháp W0:

1. **PHASE 2A (mới, interim).** Chỉ `drop/create policy vcube_orders_guest_insert` với
   `WITH CHECK` bổ sung: `status='pending_payment'`, `stage=0`, `layer_progress=0`,
   `assigned_workshop_id is null`, `payment_status in ('awaiting_payment','cod')`,
   `payment->>'isPaid' <> 'true'`, `payment->>'status' <> 'paid'`,
   `stage_policy_version=2`, `pricing_source='client_declared'`.
   Không revoke grant ⇒ không cần deploy app RPC, **nhưng** cần `VITE_ATOMIC_ORDER=true`
   (vì checkout legacy ghi `payment_status='paid'`/`assigned_workshop_id` — chính là lỗi).
2. **2.3b — gỡ revoke `order_items`.** `src/backend/services/orderService.ts`
   (`confirmManualPayment` bước 3) ghi `order_items` bằng JWT admin qua PostgREST;
   revoke sẽ làm admin không xác nhận thanh toán được. Về bảo mật revoke này **không cần**
   (chỉ có 2 policy: owner-read + admin-all ⇒ non-admin đã bị RLS chặn ghi).
3. **2.3 — ghi rõ hệ quả admin mất INSERT/DELETE `orders`** (grant là tầng trước RLS).
   Repo hiện không có call site admin insert/delete `orders`, nên chấp nhận; DB owner phải
   xác nhận không có script vận hành nào làm việc đó.
4. **0-row semantics.** Sau 2.4, lab PATCH trả 0 dòng (không lỗi) — service phải so rowcount
   (`queue.ts` đã có `.select('id')` + kiểm `updatedRows === 0`).
5. **Preflight 0.f–0.h**: chụp grant, liệt kê 4 call site phải chuyển sang RPC trước Phase 2,
   và buộc chạy N1/N5 của P0-6 ngay sau Phase 2.
6. **§TEST T1–T12** + **RB-2A**.

Không đổi: DDL Phase 1, `create_order_atomic` siết status/stage/assignment/payment,
`advance_order_stage` (+ optimistic lock, idempotency, proof đọc từ DB), `complete_order`,
`cancel_order`, ledger kho, trigger transition guard, backfill template.

**Không đóng:** P1-1 (chưa có verifier ⇒ đơn physical dừng ở nấc 2 — fail-closed đúng
thiết kế), P1-5/P2-1 (draft storage `print-files` chưa áp), D-9 (server-priced).

### 2.3 P0-3 — `print-files-storage-policy §8`

| Đối tượng | Trước | Sau |
|---|---|---|
| `order_files` SELECT | `is_admin_or_lab() OR owner` | `is_admin() OR owner` |
| `order_files` INSERT | `is_admin_or_lab()` | `is_admin()` (giữ **tên** policy để khớp allowlist `v_keep`) |
| `order_files` UPDATE | `is_admin_or_lab()` | `is_admin()` |
| storage `cad-files` (theo `order_files`) | owner OR `is_admin_or_lab()` | owner OR `is_admin()` |
| storage `cad-files` (heuristic `orders.items LIKE`) | giữ | **để DB owner quyết định drop** (8.2b, cần đếm object legacy) |
| `get_my_order_files` (definer) | `is_admin_or_lab() OR owner` | `is_admin() OR service_role OR owner` |
| `order_print_files` SELECT (bảng mới) | admin/owner/assigned | nhánh assigned **+ `verified_at is not null`** + đơn chưa cancelled |

GRANT `order_files` cho `authenticated` **giữ nguyên** có chủ ý: admin UI ghi trực tiếp
(`database.ts → insertOrderFiles` trong `orderService.confirmManualPayment`). Tầng chặn lab
là policy, không phải grant.

**Cảnh báo definer:** policy không che `SECURITY DEFINER` ⇒ phải thay **body** của
`get_my_order_files`; `finalize_digital_delivery` do file P0-6 quản lý (một nguồn duy nhất);
`create_order_atomic`/`confirm_payment_atomic`/`claim_guest_order` đã kiểm ở SEC-DB §5 và
không sửa trong W1-SEC.

---

## 3. Đồ thị phụ thuộc

```
[App: VITE_ATOMIC_ORDER=true]  ──────────────┐
        │                                    │
        ├──> order-status PHASE 1 (DDL+helper+RPC, behavior-neutral)
        │            │
        │            ├──> order-status PHASE 2A (interim WITH CHECK) ──┐
        │            │        (dùng cột stage_policy_version/pricing_source)
        │            │                                               │
        │            └──> order-status PHASE 2 (revoke+trigger+drop policy)
        │                     │  cần: app đã gọi advance_order_stage/complete_order
        │                     │  cần: print-files §2 (bảng order_print_files) cho
        │                     │        order_print_gate_open — nếu chưa có ⇒ 42P01
        │                     │        khi vào nấc 3 (fail-closed nhưng lỗi xấu)
        │                     └──> PHASE 3 backfill (tay, sau audit)
        │
        └──> digital-delivery §1 (P0-6 paid-only)  ── phải CÙNG ĐỢT với 2A/PHASE 2
                                                       (xem §5)

print-files §2 (bảng+bucket) ──> §4 (storage policy print-files) ──> §3a/3b helpers
print-files §8 (P0-3, dữ liệu đang chạy) ── độc lập, không cần app, nên chạy SỚM
```

Điểm cắt quan trọng:

* **P0-6 ↔ P0-2**: hai chiều, cả hai chiều đều cho tải file miễn phí (§5.1/§5.2).
* **PHASE 2 → `order_print_files`**: trigger gọi `order_print_gate_open`; bảng chưa có ⇒
  `42P01`. Vì vậy nếu muốn bật trigger trước khi áp print-files §2, phải chấp nhận lỗi
  42P01 (không phải 42501) khi lab cố vào nấc 3 — vẫn fail-closed nhưng thông báo xấu.
* **`get_my_order_files` ↔ `order_files` policy**: phải đổi cả hai; chỉ đổi policy ⇒ lab
  vẫn đọc qua RPC definer.

---

## 4. Thứ tự áp (đề xuất, một cửa sổ bảo trì)

> Mỗi bước = 1 transaction riêng, có verify + rollback riêng. Không gộp PHASE 2 vào
> cùng transaction với P0-6 nếu DB owner muốn rollback độc lập — nhưng khoảng cách
> giữa hai bước phải tính bằng **phút**, không phải ngày (§5).

### Step 0 — Snapshot (chỉ đọc, bắt buộc)

| Việc | Lệnh / nguồn |
|---|---|
| Chụp 5 function definer | `select pg_get_functiondef(...)` cho `finalize_digital_delivery`, `get_my_order_files`, `create_order_atomic`, `confirm_payment_atomic`, `claim_guest_order` |
| Chụp policy `orders`/`order_files`/`storage.objects` | `pg_policies` (qual + with_check) |
| Chụp grant | `information_schema.role_table_grants` cho `orders`, `order_items`, `order_files` |
| Đếm nghiệp vụ | `orders` theo status/stage/payment; số đơn stage≥3; số đơn digital chưa paid; số dòng `order_files` |
| Snapshot repo | `~/vcube-snapshots/<date>/` (đã có quy ước W0) |

Rollback Step 0: không cần (không ghi).

### Step 1 — P0-3 containment (`print-files §8`, độc lập, nên làm trước)

* Prereq: không (không phụ thuộc app/bucket). `§8.2` tự bỏ qua nếu `storage.objects` không tồn tại.
* Chạy: `§8.1` → `§8.2a` → `§8.3` (một transaction).
* Verify:
  * `pg_policies` không còn `is_admin_or_lab` trên `order_files`;
  * `get_my_order_files` body chỉ còn `is_admin()`/`service_role`/owner;
  * P3-N1..N8 (§6) trên staging.
* Rollback: `§8.8` (khôi phục 3 policy + body đã chụp).
* Rủi ro: admin confirm thanh toán là call site duy nhất ghi `order_files` — test P3-N8
  bắt buộc. Nếu 8.2b bật: kiểm object legacy trước.

### Step 2 — PHASE 1 (DDL/helper/RPC, chưa đổi hành vi)

* Prereq: `scripts/sql/2026-11-09-order-atomic.sql` đã áp (đúng như header draft).
* Chạy: PHASE 1 (toàn bộ, 1 transaction).
* Verify: 5 cột mới tồn tại; `order_policy` 1 dòng; 6 RPC mới tồn tại; grant EXECUTE đúng;
  **chưa** cần test hành vi vì app chưa gọi.
* Rollback: RB-4 → RB-6 (chỉ drop khi chắc chắn; `stage_policy_version` vô hại nếu để).

### Step 3 — P0-6 + PHASE 2A (cùng cửa sổ, khuyến nghị cùng transaction)

* Prereq: `VITE_ATOMIC_ORDER=true` đã deploy + smoke guest checkout trên staging.
* Chạy: `digital-delivery §1` **rồi** `order-status PHASE 2A` (hoặc ngược; không phụ thuộc). Block 2A **đã uncomment và executable** (RV-01); vẫn phải chạy precheck `VITE_ATOMIC_ORDER=true` + smoke guest trước.
  Nếu muốn rollback độc lập: 2 transaction liền nhau, không nghỉ giữa.
* Verify ngay (bắt buộc):
  * N1 = 0 dòng **và** `order_files` delta = 0;
  * N5 = 401/403 (không còn tự khai paid);
  * N3/N4 = cấp đúng + idempotent;
  * T3/T4 = guest checkout qua RPC vẫn OK.
* Rollback: `digital §4` (dán lại `pg_get_functiondef`) + `RB-2A`.
* **Không được dừng ở Step 3 nếu chưa lên kế hoạch Step 4**: P0-1 (lab PATCH nấc 3) vẫn mở.

### Step 3B (tuỳ chọn, chỉ khi Step 4 còn xa) — trigger-only interim cho P0-1

* Chạy `PHASE 2 §2.1 + §2.2` **không** chạy 2.3/2.4 (giữ grant + policy workshop-update).
* Prereq: `print-files §2` (bảng `order_print_files`) đã áp, nếu không `order_print_gate_open`
  ném 42P01 khi lab vào nấc 3.
* Verify: T5/T6 (PATCH trực tiếp 2→3 bị 42501), T7/T8/T9 (RPC/queue hiện tại vẫn chạy — queue.ts
  gửi status+stage khớp map nên trigger không chặn oan), T10/T11.
* Rollback: RB-3 (drop 2 trigger + 2 function).
* Rủi ro: chưa có RUNTIME test ⇒ **bắt buộc rehearse trên staging** với 1 đơn lab thật;
  nếu trigger chặn oan, rollback ngay (RB-3 nhanh, không mất dữ liệu).

### Step 4 — PHASE 2 đầy đủ (sau khi app đã deploy RPC)

* Prereq gate (0.g): không còn call site PostgREST ghi `orders` cho checkout/lab.
* Chạy: `§2.3` (revoke orders) + `§2.4` (drop policy workshop-update).
* Verify: T1/T2/T5 (bị chặn), T3/T4 (guest qua RPC), T12 (N1/N5 lại lần nữa).
* Rollback: RB-1 (policy) + RB-2/RB-2A (grant) — nhanh, không mất dữ liệu.

### Step 5 — PHASE 3 backfill (tay, sau audit)

* Chỉ (c) GRANDFATHER + (d) đối soát paid. Không tự set `paid`. Không tự set proof.
* Rollback: `update ... set stage_policy_version = 2` theo danh sách id đã ghi (giữ log id).

### Step 6 — (ngoài W1-SEC) D-9 server-priced + P0-4 verifier

* D-9: `create_order_atomic` đọc giá từ `products`/`pricing_configs`, bỏ 5 field tiền khỏi
  `p_items`, bump `pricing_source='server_priced'`.
* P0-4: verifier ghi `order_print_files` + `verified_at`; khi đó cổng in mới mở.
* Rollback: version bump + giữ `pricing_source` để phân biệt đơn cũ/mới.

---

## 5. Rủi ro nếu chỉ sửa một phần (đây là lý do P0-6 + P0-2 phải cùng đợt)

### 5.1 Chỉ P0-6 (paid-only) — chuỗi vẫn mở qua P0-2

1. User đăng ký tài khoản (miễn phí).
2. `POST /rest/v1/orders` với `user_id = auth.uid()`, `payment_status='paid'`,
   `secure_access_token` tự đặt (≥12), `items=[...]`.
   Policy `vcube_orders_guest_insert` hiện **cho phép** (chỉ kiểm token/email/items/user_id).
3. `rpc/finalize_digital_delivery(order, token)` → `paid` ⇒ cấp `order_files`.
4. Storage policy `vcube_cad_files_order_files_read` cho owner ⇒ tải object.

⇒ Bản vá P0-6 **không có tác dụng** trước một tài khoản đã đăng nhập. Severity giữ nguyên P0.

### 5.2 Chỉ P0-2/2A (chặn tự khai paid) — chuỗi vẫn mở qua P0-6

1. User đăng nhập gọi `rpc/create_order_atomic` với 1 item `fulfillment='digital'`,
   `unit_price=0`.
2. `finalize_digital_delivery` chạy trên body **cũ**: `v_ready=true` vì có item digital.
3. `order_files` được cấp; owner đọc được object ⇒ tải file **chưa trả một đồng**.

⇒ Bản vá P0-2 một mình **không có tác dụng** với tệp số. Severity giữ nguyên P0.

### 5.3 Bảng tổ hợp

| Tổ hợp đã áp | Tự khai `paid` | Đơn digital 0đ chưa trả | Lab đọc tệp số | Lab PATCH nấc 3 |
|---|---|---|---|---|
| Không áp (hiện tại) | ✗ mở | ✗ mở | ✗ mở | ✗ mở |
| Chỉ P0-6 | ✗ mở | ✓ đóng | ✗ mở | ✗ mở |
| Chỉ P0-2/2A | ✓ đóng | ✗ mở | ✗ mở | ✗ mở |
| P0-6 + 2A | ✓ đóng | ✓ đóng | ✗ mở | ✗ mở |
| P0-6 + 2A + P0-3 (§8) | ✓ | ✓ | ✓ đóng | ✗ mở |
| + PHASE 2 (đầy đủ) | ✓ | ✓ | ✓ | ✓ đóng |
| Tất cả + print-files §4 | ✓ | ✓ | ✓ | ✓ (+ lab chỉ thấy tệp in đã verify) |

(Ký hiệu: ✓ = đã đóng, ✗ = còn mở.)

### 5.4 Residual sau khi áp đủ gói W1-SEC (phải ghi vào biên bản)

1. **Underpayment (D-9)**: `create_order_atomic` vẫn nhận `unit_price`/`line_total`/
   `total_amount` từ client. Đơn 500.000đ có thể được khai 1.000đ; admin xác nhận thủ công
   theo số tiền client khai ⇒ cấp tệp đúng giá trị catalog. Không sửa được bằng policy/trigger.
   Test N8 ghi nhận hành vi này.
2. **Không có verifier (P0-4)**: đơn physical dừng ở nấc 2 vĩnh viễn (fail-closed). Đây là
   lựa chọn có chủ đích, không phải bug; nhưng phải nói với PO là "chưa in thật được".
3. **Không có audit tải file**: `digital_assets.download_limit` chỉ được trả về, không đếm.
4. **Guest mua file số (P0-13)**: guest có token gọi được `finalize` nhưng storage policy
   yêu cầu `auth.uid()` ⇒ không tải được. Cần entitlement cho guest ở W3.
5. **Lab PII**: lab vẫn đọc `orders` của đơn được gán (đúng nghiệp vụ) ⇒ thấy địa chỉ/SĐT.
   Cắt cột cần view/RPC riêng.
6. **Reassign xưởng**: lab cũ mất quyền đọc ngay (policy join live), nhưng file đã tải trước
   đó không thu hồi được.
7. **`owner_delete`/`admin_delete` của `print-files`** (P0-5) vẫn là draft §4; chưa áp.
8. **`warranty_claims`**: `vcube_warranty_claims_staff_read/update` vẫn `is_admin_or_lab()`
   ⇒ mọi lab đọc/ghi mọi claim bảo hành (PII). W1-TASK-CARDS §3 có nhắc "warranty" trong
   phạm vi P0-3 nhưng **không nằm trong 3 file draft của wave này** — cần draft riêng
   (scope theo `order.assigned_workshop_id`) hoặc bổ sung vào §8 khi DB owner đồng ý.

---

## 6. Test matrix

Tất cả **NOT RUN**. Chạy trên project test (không phải production), dọn fixture sau khi xong.
Ghi kết quả thật + `tier=RUNTIME` vào handoff; không suy từ unit test/browser mock.

### 6.1 P0-6 (`digital-delivery-guard §5`)

| ID | Loại | Thao tác | Kỳ vọng | Trạng thái |
|---|---|---|---|---|
| N1 | âm | buyerA finalize đơn digital `awaiting_payment` | 0 dòng + `order_files` delta 0 | NOT RUN |
| N2 | âm | buyerB / lab bất kỳ finalize đơn buyerA | 42501, không ghi dòng | NOT RUN |
| N3 | dương | admin confirm paid → buyerA finalize | >0 dòng đúng `order_items` digital | NOT RUN |
| N4 | dương | gọi lại N3 2–3 lần | không nhân đôi, không lỗi | NOT RUN |
| N5 | âm (P0-2) | anon INSERT `orders` `payment_status='paid'` | 401/403 hoặc 42501 | NOT RUN |
| N6 | âm | finalize đơn đã `cancelled` | 0 dòng | NOT RUN |
| N7 | âm/dương | guest token đúng/sai (<12) | 0 dòng / 42501 / sau paid thì OK | NOT RUN |
| N8 | quan sát | đơn digital `unit_price=1` (catalog 500k) → admin confirm 1đ → finalize | **thành công** ⇒ chứng minh underpayment còn mở | NOT RUN |

### 6.2 P0-1 / P0-2 (`order-status §TEST`)

| ID | Loại | Thao tác | Kỳ vọng | Trạng thái |
|---|---|---|---|---|
| T1 | âm | anon INSERT orders `stage=3/paid/assigned` | 401/403 | NOT RUN |
| T2 | âm | grant insert tạm → INSERT bằng JWT buyer | 42501 (insert guard) | NOT RUN |
| T3 | dương | guest checkout `create_order_atomic` | pending_payment/stage 0/chưa gán/token server | NOT RUN |
| T4 | dương | replay cùng idempotency_key | cùng order_id, `created=false` | NOT RUN |
| T5 | âm | labA PATCH stage 3 đơn được gán | 0 dòng / 42501, DB vẫn stage 2 | NOT RUN |
| T6 | âm | grant update tạm → PATCH 2→3 không proof | 42501 "cổng tệp in ĐÓNG" | NOT RUN |
| T7 | dương | `advance_order_stage(2→3)` có proof verified | stage 3, 1 event | NOT RUN |
| T8 | âm | nhảy nấc (2→5) và lùi terminal | 23514 | NOT RUN |
| T9 | âm | labB advance đơn labA | 42501 | NOT RUN |
| T10 | dương/âm | 2 lần song song `p_expected_stage=2` | 1 thành công, 1 23514/40001 | NOT RUN |
| T11 | dương | `complete_order` 2 lần | ledger 1 dòng, không trừ kho 2 lần | NOT RUN |
| T12 | cầu nối | chạy N1 + N5 ngay sau PHASE 2 | N5 chặn, N1 = 0 dòng | NOT RUN |

### 6.3 P0-3 (`print-files §8.7`)

| ID | Loại | Thao tác | Kỳ vọng | Trạng thái |
|---|---|---|---|---|
| P3-N1 | âm | labB `select * from public.order_files` | 0 dòng | NOT RUN |
| P3-N2 | âm | labB `rpc/get_my_order_files(null)` | 0 dòng | NOT RUN |
| P3-N3 | âm | labB `createSignedUrl` object đơn labA | lỗi/không URL | NOT RUN |
| P3-N4 | âm (leo thang) | labB INSERT `order_files` path bất kỳ | 42501/0 dòng, URL vẫn fail | NOT RUN |
| P3-N5 | dương | labA (assigned, verified) đọc metadata + signed URL | OK; dòng `verified_at NULL` không thấy | NOT RUN |
| P3-N6 | dương | buyerA đọc `order_files`/RPC | chỉ dòng của mình | NOT RUN |
| P3-N7 | âm | anon REST `order_files`/RPC | 401/0 dòng | NOT RUN |
| P3-N8 | hồi quy | admin confirm thanh toán (PostgREST như hiện tại) | vẫn thành công | NOT RUN |

Thứ tự chạy khuyến nghị: N5/T1 (chứng minh lỗ hổng trước khi vá) → áp từng bước → chạy lại
toàn bộ (trừ N5/T1 giờ phải fail) → P3-N8 hồi quy admin → smoke browser (guest checkout 390/1440).

---

## 7. Điều kiện DB owner ký + câu hỏi mở

### 7.1 Checklist ký (bắt buộc đủ)

- [ ] Đã chụp `pg_get_functiondef` 5 function + policy + grant (Step 0) vào kho file.
- [ ] Xác nhận **app đang chạy `VITE_ATOMIC_ORDER=true`** và không còn call site PostgREST
      ghi `orders` (checkout legacy, `queue.ts`, `orderStatus.ts`).
- [ ] Chấp nhận **P0-6 + PHASE 2A/2 trong cùng cửa sổ** (không tách đợt).
- [ ] Rehearse Steps 1→4 trên staging với fixture; tất cả test §6 PASS (hoặc ghi rõ ngoại lệ).
- [ ] Chấp nhận `search_path = public, pg_temp` cho 2 definer function.
- [ ] Chấp nhận service_role bypass trong `finalize_digital_delivery`/`get_my_order_files`.
- [ ] Xác nhận không có script vận hành delete `orders` bằng JWT admin (do 2.3 revoke).
- [ ] Xác nhận `order_print_files` (§2) sẽ áp trước khi bật trigger §2.2 (nếu chạy Step 3B).
- [ ] Quyết định 8.2b: drop hay giữ `vcube_cad_files_buyer_read` (kèm số object legacy).
- [ ] Nếu sau này chạy lại `20261010_harden_rls.sql`: thêm policy mới/đổi tên vào `v_keep`/`v_ok`.
- [ ] Có người trực + rollback owner trong cửa sổ; log không chứa PII.
- [ ] Ghi biên bản residual §5.4 và giao owner theo dõi.

### 7.2 Câu hỏi mở

| # | Câu hỏi | Ảnh hưởng nếu chưa chốt |
|---|---|---|
| Q1 | Chọn **2A** (interim) hay đi thẳng **PHASE 2**? | 2A cần atomic flag nhưng không revoke grant; PHASE 2 cần app deploy RPC |
| Q2 | Có chấp nhận admin mất DELETE trực tiếp `orders` (2.3) không? | Nếu không, phải giữ grant delete + thêm policy admin delete hẹp |
| Q3 | D-9: chuyển sang server-priced khi nào? | Underpayment (§5.4.1) không đóng được bằng SQL thuần |
| Q4 | 8.2b: còn object `cad-files` nào chỉ dựa heuristic `orders.items`? | Drop sớm ⇒ đơn legacy mất quyền tải |
| Q5 | Phương án B cho P0-6 (revoke EXECUTE authenticated) có cần cho giai đoạn chờ job server? | Nếu có, checkout phải đổi copy + job server phải tồn tại trước |
| Q6 | Ai là người xác nhận `paid` và có đối chiếu giá catalog không? | Đây là chốt chặn cuối của underpayment |
| Q7 | Môi trường test nào được ghi (project tách biệt? branch Supabase?) | Không có staging ⇒ toàn bộ §6 vẫn NOT RUN |
| Q8 | Có cần audit log tải file ngay trong W1 không? | Nếu có, cần bảng + RPC mới (ngoài phạm vi draft này) |
| Q9 | Đơn đang ở stage ≥3 khi áp PHASE 2: grand­father hết hay xử lý từng đơn? | PHASE 3 (c) là template, cần danh sách id thật |
| Q10 | Có đồng ý giữ tên policy `*_staff_*` (nghĩa đã đổi thành admin-only) không? | Đổi tên ⇒ phải cập nhật `v_keep` của harden + tài liệu RLS |

---

## 8. Ngoài phạm vi (ghi rõ để không hiểu nhầm)

* Không sửa `src/**` (UI/checkout/orderMoney/service) — kể cả call site cần chuyển sang RPC.
  Việc đó thuộc wave khác; W1-SEC chỉ **liệt kê** call site trong `order-status §0.g`.
* Không tạo `supabase/migrations/*` mới, không áp migration, không gọi DB/Storage.
* Không xử lý P0-4 (verifier), P0-5 (owner delete/overwrite), P0-7/8/9/10/11/12/13.
* Không sửa `warranty_claims` (vẫn `is_admin_or_lab()`): cần draft riêng — xem §5.4.8.
* Không chốt giá/gói (250 MiB vẫn là placeholder §1 file print-files).
* Không tuyên bố "đã vá" ở bất kỳ đâu: mọi thứ là **DRAFT**, hiệu lực chỉ sau khi DB owner
  chạy + test RUNTIME.

---

## 9. Kiểm cú pháp tĩnh (đã chạy trong wave này)

```bash
node scripts/a8-sql-syntax-check.mjs \
  docs/security/digital-delivery-guard.draft.sql \
  docs/security/order-status-enforcement.draft.sql \
  docs/security/print-files-storage-policy.draft.sql
```

| File | Dòng | Câu lệnh | begin/commit | Kết quả |
|---|---:|---:|---|---|
| `digital-delivery-guard.draft.sql` | 293 | 7 | 1/1 | PASS |
| `order-status-enforcement.draft.sql` | 1872 | 90 | 2/2 | PASS |
| `print-files-storage-policy.draft.sql` | 753 | 40 | 1/1 | PASS |

Lưu ý giới hạn của checker: đây là kiểm **cú pháp tĩnh** (dollar-quote, nháy, comment,
ngoặc, `begin/commit`, dấu phẩy trước `]`). Nó **không** chứng minh SQL chạy được trên
Postgres thật, không kiểm quyền, không kiểm RLS, không thay được PGLite/`psql` (repo không
có Postgres/psql/supabase CLI — xem header script). `PASS` ≠ "đã vá".

---

## 10. Thay đổi trong wave (so với bản W0)

| File | Thay đổi chính |
|---|---|
| `digital-delivery-guard.draft.sql` | Viết lại: preflight table/index/quyền; ownership `service_role + is_admin()` (bỏ lab); paid-only + chặn cancelled; `pg_temp`; comment mới; grant `service_role`; phương án B tắt sẵn; rollback rõ; N1–N8 chi tiết; §3 "việc không làm"; phụ thuộc P0-2/D-9 |
| `order-status-enforcement.draft.sql` | Thêm PHASE 2A interim; 0.f/0.g/0.h preflight; 1.10b (P0-6/D-9); 2.3 ghi hệ quả admin; **gỡ revoke `order_items`** (2.3b); 2.5 cross-ref P0-3; 0-row semantics; §TEST T1–T12; RB-2A; header trạng thái |
| `print-files-storage-policy.draft.sql` | Header phân tầng P0-3; §2 siết `order_print_files` (verified + not cancelled); **§8 mới** (8.1–8.8): order_files/cad-files/get_my_order_files + cảnh báo definer + P3-N1–N8 + rollback |
| `W1-SECURITY-REVIEW.md` | File này |

---

## 11. F0 — chặn client tự khai giá kênh TỆP SỐ (ĐÃ ÁP DB 2026-11-12)

Phạm vi: **chỉ kênh tệp số**. Kênh in (cần quote) để F3 — không đổi hành vi.

| Hạng mục | Nội dung |
|---|---|
| File áp | `docs/security/applied/2026-11-12-f0-digital-price.sql` (idempotent) |
| Chuỗi migration | append cuối `supabase/migrations/20261112_runtime_reconciliation.sql`; `a8-sql-syntax-check` PASS (1114 dòng, 82 câu lệnh) |
| Object mới | cột `orders.pricing_source text not null default 'legacy'`; `fn_orders_digital_price` + `trg_orders_digital_price` (`before insert or update of items`); `fn_order_items_digital_price` + `trg_order_items_digital_price` (`before insert or update`) |
| Rule | đơn **toàn** dòng `type='digital'` + mọi `products.price_digital > 0` ⇒ so `items[].price` với giá server, lệch > 0.5 ⇒ `raise 22023 'Giá tệp số không khớp giá máy chủ.'`; qua ⇒ `pricing_source='server'`. Có dòng in / thiếu product / `price_digital ≤ 0` ⇒ `legacy`, không chặn. `order_items` digital ⇒ `unit_price/line_total` lấy từ `products.price_digital`. |
| Không đụng | `total_amount`/`payment` (client total đúng khi unit price đúng), `create_order_atomic`, `finalize_digital_delivery`, B-7/B-8/B-10, print-files, `w2-15-permissions.draft.sql` |

Probe (1 transaction, `rollback`; product `DEMO-P10` `price_digital=70000`):

| Case | Kỳ vọng | Thực tế |
|---|---|---|
| a) digital `price=1` | lỗi `22023` | `error 22023: Giá tệp số không khớp giá máy chủ.` |
| b) digital `price=70000` | OK, `server` | `insert OK, pricing_source=server` |
| c) 1 dòng physical (+digital sai giá) | OK, `legacy` | `insert OK, pricing_source=legacy (không chặn)` |
| d) `order_items` digital `unit_price=1, qty=2` | `70000 / 140000` | `unit_price=70000, line_total=140000` |
| e) `order_items` print `180000` | giữ nguyên | `unit_price=180000` |

Sau apply: `trg_orders_digital_price` + `trg_order_items_digital_price` tồn tại; cột `pricing_source` tồn tại; 6 đơn cũ = `legacy`.

Rollback: `~/vcube-db-backups/20261112-f0/README.md` (trước apply: cột/trigger/function **chưa tồn tại**
⇒ rollback = drop 2 trigger + 2 function + `drop column if exists pricing_source`, khối lệnh ở cuối file applied).

**Rủi ro còn lại (P1, ghi nhận, không thuộc F0):**
1. Lách bằng đơn trộn: thêm 1 dòng `type='physical'` rẻ ⇒ toàn đơn `legacy`, dòng digital không bị đối chiếu. F3 phải chặn khi quote kênh in.
2. Lách bằng dòng `productId` không tồn tại / `price_digital = 0` ⇒ `legacy` (spec: thiếu giá ⇒ không chặn).
3. Chưa chặn over-price (giá client cao hơn server): hiện `abs(diff) > 0.5` ⇒ có chặn cả chiều cao; nếu F1 muốn cho phép thì nới.
4. `orders.pricing_source` mới chỉ là cờ tin cậy nội bộ; chưa dùng trong `finalize_digital_delivery` (P0-6 đã paid-only, độc lập).

---

## 12. Admin containment — D1 (refund full-only) · D3/D4 (stage gate) · D7 (transitions) — ĐÃ ÁP 2026-11-13

| Hạng mục | Nội dung |
|---|---|
| File | `supabase/migrations/20261113_admin_containment.sql` (idempotent, không sửa `#14`) |
| Apply | MCP `execute_sql`, 3 block (refund / gate / transitions+grants), 0 lỗi; DB: PostgreSQL 17.11 |
| Backup | `~/vcube-db-backups/20261113-admin/{refund_order,fn_orders_stage_gate}.old.sql` (`pg_get_functiondef` trước apply) |
| Gate | `node scripts/a8-sql-syntax-check.mjs supabase/migrations/20261113_admin_containment.sql` → PASS (144 dòng, 9 câu lệnh) |

**D1 `refund_order(text,numeric,text)`** — chỉ hoàn toàn phần: `p_amount` NULL hoặc lệch `total_amount` > 0.5 ⇒ `22023`; `<= 0` ⇒ `22023`. Đơn đã `refunded` ⇒ trả bản ghi `order_refunds` gần nhất (cùng `refund_id`/`amount`) thay vì `23505`; thiếu bản ghi ⇒ `23505`. Phần còn lại (set `refunded`, revoke `order_files`, insert `order_refunds`) giữ nguyên.

**D3/D4 `fn_orders_stage_gate()`** — bypass `is_admin()` **đã bỏ**; **`service_role` vẫn bypass** (migration/seed chạy bằng khoá server — ghi rõ để không ngạc nhiên khi script bỏ qua cổng). **Cấm nhảy bước tuyệt đối**: chỉ cho `new = old + 1`, mọi bước nhảy `new > old + 1` ⇒ `42501` (kể cả `1→3`); lùi nấc và giữ nguyên nấc không chặn. Tiến vào `>= 3` yêu cầu `payment_status='paid'` ("Chưa xác nhận thanh toán — không vào nấc sản xuất.") và `payment_method <> 'cod'` ("COD chưa bật.").

**D7 `allowed_order_transitions(text)` → `(next_stage int, allowed boolean, reason text)`** — 1 dòng cho `coalesce(status_stage_index,0)+1` (`>7` ⇒ `7/false/'Đơn đã ở nấc cuối.'`); `security definer`, `stable`; non-admin ⇒ `42501`. Reason: `completed|cancelled` → "Đơn đã kết thúc — không chuyển nấc."; `refunded` → "Đơn đã hoàn tiền — không chuyển nấc."; `next>=3` + chưa paid → "Chưa xác nhận thanh toán — không vào nấc sản xuất."; `next>=3` + `cod` → "COD chưa bật.".

**Grants**: `revoke all ... from public, anon` + `grant execute` to `authenticated` **và `service_role`** (nhánh `v_is_service` bên trong cần quyền mới có nghĩa). Không đụng grant/policy khác của `orders`.

Probe (1 transaction + `rollback`, fixture `PRB-*`, JWT `sub=9c4bfa4a…` role `authenticated`):

| Case | Kỳ vọng | Thực tế |
|---|---|---|
| a) refund `total-1000` | `22023` | `22023 Chỉ hỗ trợ hoàn toàn phần (tổng đơn 100000).` |
| b) refund `0` | `22023` | `22023 Chỉ hỗ trợ hoàn toàn phần (tổng đơn 100000).` |
| b2) `total=0`, `p_amount NULL` | `22023` | `22023 Số tiền hoàn không hợp lệ.` |
| c) refund `NULL` trên paid | OK | `OK id=a473a027… amount=100000 revoked=0` |
| d) gọi lần 2 | cùng id, không raise | `OK id=a473a027… same_as_c=true` |
| e) admin 1→5 | `42501` (skip) | `42501 VCUBE: không được nhảy cóc nấc sản xuất (1 → 5).` |
| f) admin 1→3 | `42501` (cấm nhảy bước tuyệt đối) | `42501 VCUBE: không được nhảy cóc nấc sản xuất (1 → 3).` |
| f2) admin 2→3 `awaiting_payment` | `42501` | `42501 Chưa xác nhận thanh toán — không vào nấc sản xuất.` |
| g) admin 2→3 paid / 1→2 paid / 3→2 (lùi) | OK | `OK rows=1` ×3 |
| h) COD 2→3 (paid) | `42501` | `42501 COD chưa bật.` |
| h2) admin 2→5 | `42501` | `42501 VCUBE: không được nhảy cóc nấc sản xuất (2 → 5).` |
| i) transitions: stage1/paid | allowed cho nấc 2 | `next=2 allowed=true` — đúng: 1→2 không phải bước nhảy |
| i2) transitions: stage2/awaiting | false + reason của f2 | `next=3 allowed=false reason=Chưa xác nhận thanh toán — không vào nấc sản xuất.` |
| priv) non-admin | `42501` cả 2 RPC | `42501 Chỉ quản trị viên…` / `42501 Chỉ quản trị viên được xem luồng chuyển nấc.` |
| priv2) quyền | anon=false, auth=true | `anon_exec=false auth_exec=true anon_exec_tr=false svc_exec_tr=true` |

**Rollback** (chạy tay, ngoài migration): chạy 2 file trong `~/vcube-db-backups/20261113-admin/` rồi `drop function if exists public.allowed_order_transitions(text);` (grant `refund_order` giữ nguyên).

**Rủi ro còn lại:**
1. `service_role` bypass stage gate ⇒ script server-side vẫn đẩy được đơn unpaid vào nấc ≥3. Cần rà `orderService`/seed nếu muốn đóng hẳn (ngoài phạm vi DB-only).
2. Cấm nhảy bước tuyệt đối ⇒ mọi đơn phải đi lần lượt từng nấc; UI/admin phải bấm từng bước (nếu UI đang nhảy thẳng tới nấc sản xuất thì nó sẽ fail — cần kiểm ở tầng app, ngoài phạm vi DB-only).
3. `allowed_order_transitions` chỉ trả nấc kế tiếp (+1) — UI cần "được tới đâu" phải gọi lặp; chưa có endpoint liệt kê toàn bộ.
4. Đơn `refunded` retry trả `revoked_files` = số file **đang** bị revoke (có thể 0 nếu đơn không có file) — không phải số file đã revoke ở lần đầu.

---

## APPLIED — migration #16 `20261114_w21_containment.sql` (2026-11-13, owner duyệt)

**sha256** `346e34c33a5fa2d6e6fb724f2a6d8e41e2f54ff5326c12a167092c5208070917` · backup trước khi áp: `~/vcube-db-backups/20261114-w21/` (5 file + NOTES + sha).
Áp qua MCP `execute_sql`, 5 block A1/A2/B/C/D/E, không lỗi. Project **không có** `supabase_migrations.schema_migrations` ⇒ không có bookkeeping để ghi (giống #15).

**Probe trên project (mỗi case 1 transaction + ROLLBACK; sau probe: orders 6, order_files 0, order_refunds 0, storage.objects 0 — sạch):**

| Case | Kỳ vọng | Thực tế |
|---|---|---|
| mixed (digital khớp giá + dòng in) | `pricing_source='mixed'` | `mixed` |
| digital sai giá (`price=1`) | `22023` | `22023 Giá tệp số không khớp giá máy chủ.` |
| digital-only | `server` | `server` |
| `finalize_digital_delivery('DEMO-O03')` (paid, legacy) | 0 dòng, không raise | `rows=0 files_after=0` |
| anon `select orders` | `42501` | `42501 permission denied for table orders` |
| guest insert stage0/`awaiting_payment` (anon) | OK | OK, `rows=1` |
| insert `payment_status='paid'` | `42501` | `42501 Không được tạo đơn ở trạng thái đã thanh toán.` |
| insert `status_stage_index=3` | `42501` | `42501 Không được tạo đơn đã qua nấc sản xuất.` |
| refund full lần 1 | OK | `id=a03f2b0b… amount=855000` |
| refund retry cùng amount | cùng id | cùng id |
| refund retry khác amount | `23505` | `23505 Yêu cầu hoàn tiền xung đột với bản ghi đã có.` |
| storage: `update` path đã bán / path chưa bán | 0 / 1 dòng | 0 / 1 dòng |
| storage: `fn_asset_sold` sold/free | true/false | `true` / `false` |
| storage: designer khác đọc path | 0 | 0 |
| storage: designer insert path của uid khác | RLS deny | `42501 new row violates row-level security policy` |
| storage: DELETE qua SQL | — | **NOT RUN** — storage chặn DML trực tiếp: `42501 Direct deletion from storage tables is not allowed. Use the Storage API instead.` (predicate `not fn_asset_sold(name)` đã xác minh qua `update` 0/1 + eval USING) |

Hậu kiểm cấu trúc: 4 policy `vcube_cad_files_digital_owner_{select,insert,update,delete}`; policy ALL cũ `…_rw` = 0; `fn_asset_sold` + `trg_orders_insert_guard` tồn tại; `anon` trên `orders` chỉ còn `INSERT,TRIGGER,TRUNCATE`.

**Gate app**: `npm run lint` 0 lỗi · `npm run test:unit` 310/310 pass · `a8-sql-syntax-check` PASS · `curl :3000` = 200. Không sửa `src/**`.

**Rủi ro đã biết (chấp nhận):**
1. `scripts/seed-sample-data.mjs` insert đơn `stage>0` và `payment_status='paid'` ⇒ nay fail `42501`; phải seed stage 0/awaiting rồi UPDATE.
2. Đơn cũ `pricing_source='legacy'` sẽ **không bao giờ** được cấp file mới qua `finalize_digital_delivery` (kể cả đã paid) cho tới khi có backfill giá server.
