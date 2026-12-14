<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=agent-arch-order -->
# V1 — ORDER-01: Cưỡng chế trạng thái đơn ở tầng DB (draft)

> **Phạm vi:** CHỈ đọc source + viết tài liệu + draft SQL. **Không** sửa source app,
> **không** gọi DB/Storage/API, **không** đặt file vào `supabase/migrations/`,
> **không** commit/push.
> Base: `main` @ `bce9154` + patch V1-GATE chưa commit.
> **Không phải bằng chứng runtime.** Mọi câu "đã chặn/đã chạy" trong tài liệu này là
> *thiết kế*; trạng thái thật là **DRAFT / CHƯA ÁP**. Không dùng PII hay đơn thật.
>
> Draft SQL đi kèm: [`docs/security/order-status-enforcement.draft.sql`](../security/order-status-enforcement.draft.sql).

---

## 0. TL;DR (15 dòng)

1. Cổng tệp in hiện là **UI + service-side**; DB không có trigger/RPC kiểm
   (`orderStatus.ts:51-76`, `workshop/queue.ts:39-94`).
2. **P0-2**: anon INSERT được đặt `status`, `status_stage_index`, `assigned_workshop_id`,
   `items`, `payment_status` (`harden_rls.sql:357-388`; `database.ts:379-408`).
3. **P0-1**: xưởng được gán PATCH thẳng `status_stage_index = 3`; vào nấc 3 xong thì
   cổng không chạy lại (`queue.ts:77`; `harden_rls.sql:820-825`).
4. Draft này đóng cả hai **mà vẫn giữ guest checkout**: khách đi qua
   `create_order_atomic` (SECURITY DEFINER), server ép trạng thái + sinh token + id.
5. Xưởng/admin đi qua `advance_order_stage` cho **mọi** thay đổi nấc; không tham số
   `verified`, proof đọc từ bảng `order_print_files` (server-written, dùng CHUNG với policy Storage).
6. Vào nấc 3 (bắt đầu in) cần **hai cổng**: thanh toán theo policy PO **và** proof
   khớp `orderId + itemId + storagePath|productId` + `verified_at`; `objectVersion/checksum` do verifier đối chiếu, gate không tự so.
7. `0→1` (nhận việc/kiểm hồ sơ) **được phép** không cần thanh toán/proof.
8. Không nhảy nấc, không lùi quá 1 nấc; **completed/cancelled terminal**.
9. Lùi qua **biên in** (3→2) chỉ khi **cổng in đang đóng** và phải ghi lý do.
10. Optimistic lock bằng `p_expected_stage` (CAS `where status_stage_index = old`) ⇒
    hai người bấm cùng lúc: một thắng, một nhận `40001`.
11. Idempotent bằng `order_stage_events(order_id, idempotency_key)` UNIQUE ⇒
    double-click/retry không tạo sự kiện thứ hai.
12. Trừ kho: ledger `order_inventory_ledger` PK `order_id` ⇒ `completed` lặp không trừ 2 lần.
13. Draft SQL chia **3 phase**; Phase 2 (đóng đường ghi trực tiếp) chỉ chạy **sau khi**
    app đã dùng RPC.
14. Chưa có verifier tệp in và chưa có bucket `print-files` ⇒ cổng nấc 3 **luôn đóng**
    với đơn mới. Đây là fail-closed đúng chủ đích, không phải lỗi.
15. Còn 10 điểm PO/DB owner phải chốt (§10), trong đó nặng nhất: **COD trước khi thu
    tiền**, **nguồn proof catalog**, **mốc bật cho đơn cũ**.

---

## 1. Hiện trạng — các đường ghi trạng thái

| # | Đường ghi | File:line | Cổng hiện có | Lỗ |
|---|---|---|---|---|
| W1 | Khách tạo đơn (PostgREST INSERT, anon/authenticated) | `src/backend/supabase/database.ts:379-408` | policy `vcube_orders_guest_insert` chỉ đòi token ≥12 + email + items + `user_id` | client đặt `status`/`stage`/`assigned_workshop_id`/`payment_status` |
| W2 | RPC `create_order_atomic` (draft) | `scripts/sql/2026-11-09-order-atomic.sql:64-276` | RPC ép `pending_payment`/0 | chưa áp; vẫn còn W1 song song |
| W3 | Xưởng cập nhật tiến độ (PostgREST UPDATE) | `src/backend/services/workshop/queue.ts:39-94` | service đọc DB + `evaluatePrintFileGate` | **bypass được** bằng PATCH trực tiếp; chỉ chặn khi `old.stage < 3` (`:77`) |
| W4 | Admin cập nhật trạng thái (PostgREST UPDATE) | `src/backend/supabase/orderStatus.ts:51-76` | cùng cổng service | admin PATCH trực tiếp bỏ qua service |
| W5 | `confirm_payment_atomic` (draft) | `scripts/sql/2026-11-09-order-atomic.sql:299-426` | admin/service only | chưa áp |
| W6 | `dbService.updateOrderStatus` | `src/backend/supabase/database.ts:420-428` | uỷ quyền W4 | cùng lỗ W3/W4 |

**Cổng DB hiện có (đã áp):**

- `trg_protect_order_privileged_columns` (`20261010_harden_rls.sql:944-1000`) — xưởng chỉ
  đổi `status/status_stage_index/layer_progress/updated_at`. **Đây là chặn cột, không
  phải chặn chuyển trạng thái.**
- `vcube_orders_workshop_read` / `_update_progress` (`:814-825`) — RLS theo
  `assigned_workshop_id`, **không** kiểm giá trị mới.
- CHECK `orders_status_chk` + `orders_status_stage_index_range_chk` (`baseline:777-809`)
  — chỉ kiểm miền giá trị.
- CHECK `orders_payment_status_chk` (`20261012100000_check_constraints.sql:29-30`) —
  `NOT VALID`.

**Kết luận §1:** DB chỉ kiểm *miền giá trị* và *cột nào được sửa*, không kiểm
*chuyển từ đâu tới đâu*, *ai được chuyển*, *đã đủ điều kiện chưa*. Đó chính là P0-1/P0-2
trong `docs/po/SEC-GATE-AUDIT-2026-11-11.md`.

---

## 2. Mô hình trạng thái

### 2.1 Nấc (stage) ↔ status

Nguồn: `MY_ORDER_STATUS_BY_STAGE` (`src/backend/services/workshop/constants.ts:20-29`),
`PRINTING_STAGE_INDEX = 3` (`src/lib/printFileReadiness.ts:40`),
`MES_PIPELINE_STAGES` (`OrderProgress.tsx:13-22`).

| stage | Nhãn vận hành | `orders.status` hợp lệ | Ghi chú |
|---:|---|---|---|
| 0 | Chờ thanh toán | `pending_payment` | trạng thái tạo đơn duy nhất |
| 1 | Đã nhận việc / kiểm hồ sơ | `processing` | **nhận việc không cần proof** |
| 2 | Sẵn sàng in (chờ cổng) | `processing` | chưa được in |
| 3 | Bắt đầu in | `printing` | **cổng kép: payment + proof** |
| 4 | Đang in | `printing` | |
| 5 | Hậu kỳ | `post_processing` | |
| 6 | QC / đóng gói | `post_processing` | `layer_progress` ép 100 từ nấc 6 |
| 7 | Xuất xưởng / giao | `shipping` | |
| — | Hoàn tất | `completed` | terminal, chỉ từ nấc 7 |
| — | Huỷ | `cancelled` | terminal, admin/service |

**Drift đã biết (không tự sửa):** `packaging` nằm trong CHECK nhưng **không** có nấc nào
map tới (`constants.ts:20-29`). Draft coi `packaging` là giá trị **không dùng được** cho
tới khi PO chốt (§10 D-6). Tương tự `orderService.ts:78-90` map `printing → 2` trong khi
cổng dùng `PRINTING_STAGE_INDEX = 3` (đã ghi trong `V1-CATALOG-FILE-SOURCE-CONTRACT.md`
§10 P1-3).

### 2.2 Terminal

- `completed`: chỉ vào từ `stage = 7` **và** `status = 'shipping'`.
- `cancelled`: admin/service, mọi nấc trước terminal, bắt buộc lý do.
- Cả hai **không mở lại** bằng RPC trong draft này. Retry cùng đích = no-op idempotent.
- Huỷ một đơn `completed` cần luồng hoàn tiền/trả hàng riêng (ngoài phạm vi).

---

## 3. Ma trận chuyển trạng thái OLD → NEW × role

Ký hiệu: ✓ cho phép · ✗ từ chối (`42501`) · ✓\* cho phép kèm điều kiện · **I** =
idempotent no-op (không ghi sự kiện mới).

### 3.1 Tiến nấc (chỉ +1)

| OLD → NEW | anon | customer (chủ đơn) | designer | lab **được gán** | lab khác | admin | service_role |
|---|---|---|---|---|---|---|---|
| 0 → 1 (nhận việc/kiểm hồ sơ) | ✗ | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ |
| 1 → 2 | ✗ | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ |
| **2 → 3 (bắt đầu in)** | ✗ | ✗ | ✗ | ✓\* payment + proof | ✗ | ✓\* payment + proof | ✓\* payment + proof |
| 3 → 4 · 4 → 5 · 5 → 6 · 6 → 7 | ✗ | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ |
| 7 → `completed` | ✗ | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ |
| bất kỳ → `cancelled` | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ + lý do | ✓ + lý do |

- **"lab được gán"** = `orders.assigned_workshop_id = current_workshop_partner_id()` và
  role DB ∈ (`lab`, `workshop`). Không có assignment ⇒ **không ai** ngoài admin/service.
- **0→1 không cần thanh toán/proof** (đúng yêu cầu "nhận việc kiểm hồ sơ được").
  Đây là **khác** `productionRules.canAcceptJob` hiện tại (đang đòi
  `canStartProduction`) — xem §10 D-2.
- Admin **không có** cờ bỏ qua proof trong draft. Muốn bỏ qua phải là RPC riêng ghi
  proof nguồn `admin_override` + audit, không phải boolean.

### 3.2 Lùi nấc (chỉ −1)

| OLD → NEW | anon | customer | designer | lab được gán | lab khác | admin | service_role |
|---|---|---|---|---|---|---|---|
| 7 → 6 | ✗ | ✗ | ✗ | ✗ (đơn đã `shipping`) | ✗ | ✓ | ✓ |
| 6 → 5 · 5 → 4 · 4 → 3 | ✗ | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ |
| **3 → 2 (qua biên in)** | ✗ | ✗ | ✗ | ✓\* **chỉ khi cổng in ĐÓNG** + lý do | ✗ | ✓ + lý do | ✓ + lý do |
| 2 → 1 | ✗ | ✗ | ✗ | ✓ | ✗ | ✓ | ✓ |
| 1 → 0 (bỏ nhận việc) | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ |
| `completed`/`cancelled` → bất kỳ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |

- **Biên in (3→2):** nếu `order_print_gate_open(order) = true` (proof còn hiệu lực) thì
  xưởng **không** được lùi — phải admin xử lý. Nếu cổng đóng (proof mất/thu hồi/thiếu)
  thì xưởng được lùi **kèm lý do** để xin tệp mới. Đây là cách hiểu "rollback qua biên in
  khi cổng đóng"; **PO cần xác nhận** (§10 D-5).
- Lùi không được vượt quá 1 nấc/lần; retry cùng đích = **I**.

### 3.3 Thay đổi không đổi nấc

| Thay đổi | anon | customer | designer | lab được gán | lab khác | admin | service_role |
|---|---|---|---|---|---|---|---|
| `payment_status` → `paid` | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ (qua `confirm_payment_atomic`) | ✓ |
| `layer_progress` (0..100) | ✗ | ✗ | ✗ | ✓ (qua `set_order_layer_progress`) | ✗ | ✓ | ✓ |
| `items`, `total_amount`, `assigned_workshop_id`, `customer_*`, `notes` | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ |
| `status`: `shipping → completed` | ✗ | ✗ | ✗ | ✓ (qua `complete_order`) | ✗ | ✓ | ✓ |
| `status`: bất kỳ → `cancelled` | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ (qua `cancel_order`) | ✓ |

> Customer/designer **không có** đường ghi nào lên `orders` trong draft — họ chỉ đọc qua
> `vcube_orders_owner_read` / token guest. Designer không liên quan vòng đời đơn in.

---

## 4. P0-2 — chặn INSERT trực tiếp, vẫn giữ guest checkout

### 4.1 Vì sao không thể chỉ "siết policy"

Policy `vcube_orders_guest_insert` (`20261010_harden_rls.sql:357-388`) chỉ kiểm
token/email/items/`user_id`; thêm điều kiện `status='pending_payment'` vào `WITH CHECK`
là **bắt buộc** nhưng chưa đủ: client vẫn tự sinh `id`, `secure_access_token`, `items`
(jsonb không kiểm schema), `payment` (`isPaid`), `assigned_workshop_id`… và **double-click**
tạo 2 đơn. Cần một **ranh giới server**.

### 4.2 `create_order_atomic` (SECURITY DEFINER)

Hợp đồng giữ nguyên như `scripts/sql/2026-11-09-order-atomic.sql:64-284`, bản draft
**siết thêm**:

| Hạng mục | Bản cũ | Bản draft |
|---|---|---|
| `id`, `order_number` | nhận từ client nếu có | **luôn server sinh** |
| `secure_access_token` | server sinh | server sinh (≥ 32 ký tự) |
| `status`, `stage`, `layer_progress` | ép `pending_payment`/0 | ép + **trigger INSERT** kiểm lại |
| `assigned_workshop_id` | admin mới được gán | giữ, + trigger |
| `payment_status` | `awaiting_payment` \| `cod` \| `unpaid` | **chỉ** `awaiting_payment` \| `cod` |
| `payment` jsonb | copy nguyên | bỏ `isPaid/status/paidDate/amountPaid/transactionId`, server set lại |
| `items` jsonb | copy nguyên | whitelist field; bỏ `printFile.verifiedAt/verifiedBy` |
| `user_id` | `auth.uid()` | giữ; guest = null |
| `customer_type` | client khai | server suy (`guest`/`registered`) |
| idempotency | UNIQUE có điều kiện | giữ; replay trả `created=false` |
| guest | luôn cho | theo `order_policy.allow_guest_checkout` (mặc định true) |

- `SECURITY DEFINER` + `set search_path = public`; `revoke all from public`, grant
  `anon, authenticated, service_role`.
- Vì hàm chạy bằng owner, **không cần** grant INSERT bảng cho khách ⇒ Phase 2 thu hồi
  được `insert/update/delete` của `anon` và `insert` của `authenticated`.
- **Chống replay/double-click:** khoá idempotency 16+ ký tự (client: `crypto.randomUUID()`),
  UNIQUE `ux_orders_idempotency_key`; retry cùng khoá trả đơn cũ, **không** tạo đơn 2.
- Gateway đã có sẵn 2 nhánh (`orderGateway.ts:84-264`) và flag `VITE_ATOMIC_ORDER`
  (`:79-82`). Chỉ cần bật flag sau khi RPC áp.

### 4.3 Vẫn giữ guest checkout

- Khách **không cần tài khoản**: `create_order_atomic` grant cho `anon`, `user_id = null`,
  trả `secure_access_token` để tra cứu (`get_order_by_guest_token`).
- Hệ quả UX: nếu RPC lỗi, checkout **báo lỗi thật**, không fallback legacy
  (`orderGateway.ts:11-13`) — đúng luật trung thực dữ liệu.
- Token vẫn chỉ hiện ở checkout/success/tracking; **không** đưa vào URL
  (`docs/po/GROUP-1-ORDERS.md`).

---

## 5. P0-1 — chặn xưởng PATCH thẳng nấc 3

### 5.1 `advance_order_stage`

```
advance_order_stage(
  p_order_id text, p_target_stage int, p_expected_stage int,
  p_idempotency_key text, p_note text default null
) returns (o_order_id, o_from_stage, o_to_stage, o_status,
           o_applied, o_idempotent, o_proof_ok, o_payment_ok)
```

Thứ tự kiểm (mỗi bước có mã lỗi riêng):

1. Tham số: nấc 0..7, `p_expected_stage` bắt buộc, khoá ≥ 16 ký tự → `22023`.
2. `select ... for update` hàng đơn → khoá tuần tự 2 request.
3. Replay: `(order_id, idempotency_key)` đã có ⇒ trả `o_idempotent = true`,
   `o_applied = false`.
4. Quyền: admin/service **hoặc** role `lab|workshop` + `assigned_workshop_id` khớp.
5. Terminal: cùng nấc ⇒ idempotent; khác ⇒ `23514`.
6. Optimistic lock: `v_cur <> p_expected_stage` ⇒ `40001`.
7. Chỉ ±1 nấc; `7→6` khi `shipping` chỉ admin ⇒ `23514`/`42501`.
8. Lùi qua biên in: gate còn mở + không phải admin ⇒ `42501`; thiếu lý do ⇒ `22023`.
9. Vào nấc ≥3: `order_payment_gate_open` + `order_print_gate_open` ⇒ `42501`.
10. `UPDATE ... WHERE status_stage_index = p_expected_stage AND status NOT IN (...)`.
    0 hàng ⇒ `40001` (ai đó vừa đổi).
11. Ghi `order_stage_events` (`ON CONFLICT DO NOTHING`) + trả trạng thái mới.

- **Không** nhận mảng `verifiedPaths`/`verifiedCatalogProductIds` từ client. Proof đọc
  từ bảng; client chỉ gửi `target/expected/key/note`.
- `complete_order`, `cancel_order`, `set_order_layer_progress` là 3 RPC nhỏ cùng khuôn
  (ownership + terminal + CAS), để không phải nới `advance` cho các ca đặc biệt.

### 5.2 Trigger phòng thủ (Phase 2)

- `trg_orders_insert_guard` (BEFORE INSERT): non-admin ⇒ bắt buộc
  `pending_payment`/stage 0/layer 0/không assignment/`payment_status ∈ {awaiting_payment, cod}`
  /token ≥16. Vi phạm ⇒ `42501`. Bảo vệ cả khi grant bị nới lại do lỗi tương lai.
- `trg_orders_transition_guard` (BEFORE UPDATE): đọc OLD/NEW, lặp lại ma trận §3
  (ownership, ±1, status↔stage, terminal, biên in, cổng payment/proof).
- **Vẫn giữ** `trg_protect_order_privileged_columns`; draft **mở rộng allowlist** thêm
  `completed_at/cancelled_at/cancelled_reason` (nếu không, chính RPC `complete_order`
  bị trigger cũ chặn — xem SQL §1.16).
- Phase 2 **bỏ policy** `vcube_orders_workshop_update_progress` ⇒ xưởng không còn đường
  PostgREST UPDATE; chỉ admin còn UPDATE trực tiếp (và vẫn bị trigger kiểm).

### 5.3 Vì sao vẫn cần trigger khi đã có RPC

RLS/GRANT là cấu hình, có thể bị nới nhầm (tiền lệ W1b: policy thiếu ⇒ hàng đợi chết âm
thầm; `rls-runbook.md` §10). Trigger là fail-closed ở tầng cuối, không phụ thuộc việc
app có gọi đúng RPC hay không.

---

## 6. Bằng chứng tệp in (proof)

### 6.1 Bảng `order_print_files` (một nguồn duy nhất)

Bảng nằm trong draft file-policy (`docs/security/print-files-storage-policy.draft.sql` §2)
và được gate in đọc trực tiếp — **không** có bảng proof song song (review J2-01).

| Cột | Ý nghĩa |
|---|---|
| `order_id` | FK `orders` |
| `item_id` | `items[].id` nếu có, ngược lại `idx:<ordinality-1>` — **quy ước bắt buộc** cho verifier |
| `source` | `custom_upload` \| `catalog_product` |
| `product_id` | catalog: product đã resolve; custom: NULL |
| `storage_path` | object path private `print/...` (cả custom lẫn bản copy catalog) |
| `object_version`, `checksum` | định danh nội dung do server xác minh (không dùng `fileVersion` client) |
| `verified_at`, `verified_by` | CHỈ server set sau khi kiểm object/quyền |
| `file_ext`, `size_bytes`, `owner_uid` | metadata object |

- UNIQUE `(order_id, item_id, storage_path)`; trigger bất biến không cho đổi định danh.
- **Không** policy INSERT/UPDATE/DELETE cho `anon`/`authenticated`; chỉ `service_role`
  (bypass RLS) hoặc RPC ghi.
- Gate khớp **đồng thời**: `item_id` + `verified_at IS NOT NULL` + (`storage_path` với
  `printFile.path` **hoặc** `product_id` với `printFile.productId`).
- `printFile.fileVersion` **không** có trong contract app; gate dùng `storage_path`/
  `product_id` + `object_version`/`checksum` của dòng server (review J2-02).

### 6.2 Ai sinh proof

1. Verifier server (service-role/Edge Function) đọc nguồn in theo `productId/assetId`
   hoặc path upload.
2. Kiểm object tồn tại + quyền tải của xưởng được gán.
3. So checksum/version.
4. Ghi 1 dòng proof cho **từng dòng cần in**.
5. RPC đọc proof; **không** nhận kết quả từ JSON/component.

Chưa có verifier ⇒ mọi đơn mới dừng ở nấc 2. Đây là **P1-1** đã ghi trong
`SEC-GATE-AUDIT-2026-11-11.md`; draft này không tự tạo verifier.

### 6.3 Liên hệ với V1-CATALOG

`V1-CATALOG-FILE-SOURCE-CONTRACT.md` kết luận hiện **không có nguồn in được chỉ định**
cho catalog. Draft này không phá kết luận đó: proof `source='catalog_product'` chỉ hợp lệ
khi contract catalog có source file thật và verifier ghi được dòng `order_print_files`
(`source='catalog_product'`, `product_id`, `storage_path` bản copy, `verified_at`). Trước đó, chỉ `custom_upload` (bucket `print-files`, cũng **chưa áp**)
mới có thể có proof.

---

## 7. Kho — chống trừ 2 lần

- `order_inventory_ledger` PK `order_id`; trạng thái `claimed → posted` (hoặc `failed`).
- `complete_order` gọi `claim_order_inventory_deduction` **bên trong** transaction:
  - lần đầu ⇒ `true` ⇒ service được phép trừ kho;
  - retry/đơn đã completed ⇒ `false` ⇒ bỏ qua.
- `post_order_inventory_deduction` chỉ chuyển `claimed → posted`; gọi lại trả `false`.
- Service TS hiện tại trừ kho best-effort sau khi update (`queue.ts:103-111`,
  `inventory.ts:345-353`) — cần đổi sang: claim trước, post sau, và **không** trừ nếu
  claim trả `false`. Đây là việc dev, không phải SQL.

---

## 8. Rollout / rollback

### 8.1 Thứ tự

| Bước | Việc | Điều kiện dừng (gate) |
|---:|---|---|
| 0 | Preflight read-only: đếm đơn theo stage/payment, liệt kê đơn `stage>=1` thiếu assignment | DB owner xác nhận số liệu |
| 1 | Áp `scripts/sql/2026-11-09-order-atomic.sql` (nếu chưa) | RPC tồn tại, chưa đổi hành vi |
| 2 | Áp **file-policy §2** (M1–M4: bucket `print-files`, bảng `order_print_files`, helper, policy) **trước** Phase 1 gate; sau đó áp **Phase 1** draft này (cột, helper, RPC, allowlist trigger 6c) | `npm run check` + RPC gọi được từ staging + `advance 0→1` không lỗi 42P01 |
| 3 | Dev chuyển app sang RPC: checkout (`VITE_ATOMIC_ORDER=true`), lab/admin dùng `advance/complete/set_progress` | test tay 390/1440, 0 `pageerror` |
| 4 | Verify staging: mọi luồng tiến/lùi/terminal; double-click; 2 tab | danh sách test §9 xanh |
| 5 | Áp **Phase 2** (revoke + drop policy + trigger) | xưởng PATCH trực tiếp trả 0 hàng; checkout vẫn tạo đơn |
| 6 | **Phase 3** backfill: đánh dấu legacy + audit payment/assignment | PO ký danh sách |
| 7 | Theo dõi 48h: `order_stage_events`, lỗi 42501/40001 trong log app | ngưỡng lỗi do PO chốt |

**Feature flag:** dùng `VITE_ATOMIC_ORDER` cho checkout (đã có). Đề xuất thêm
`VITE_ORDER_RPC_ADVANCE` cho lab/admin — nếu tắt, app quay lại PostgREST (chỉ an toàn
**trước** Phase 2). Sau Phase 2, tắt flag này sẽ làm lab/admin lỗi; muốn rollback phải
chạy RB-1/RB-2 trước.

### 8.2 Backfill đơn cũ

- **Đơn `stage >= 3`:** không thể có proof hồi tố ⇒ gán `stage_policy_version = 1`
  (grandfather) theo mốc bật. Vẫn ghi event khi tiến/lùi; **không** cấp giá trị 1 cho
  đơn mới.
- **Thanh toán:** **không** tự set `paid`. Audit danh sách `stage>=1 AND payment_status
  NOT IN ('paid','cod')`; từng đơn phải có chứng từ, admin dùng `confirm_payment_atomic`.
- **Định tuyến:** đơn `stage>=1` mà `assigned_workshop_id IS NULL` sẽ **không ai cập nhật
  được** sau Phase 2 (RPC kiểm quyền, không tự gán). Admin phải gán trước.
- **Đơn `stage = 2` legacy:** vẫn bị cổng proof chặn khi 2→3 (đúng fail-closed). Nếu PO
  muốn "đơn cũ được in tiếp", cần quyết định riêng (§10 D-5).
- Mọi câu backfill là **template chạy tay**, không nằm trong transaction DDL.

### 8.3 Ảnh hưởng

| Đối tượng | Trước | Sau Phase 2 | Ghi chú |
|---|---|---|---|
| Guest checkout | INSERT trực tiếp | RPC `create_order_atomic` | cùng UX; lỗi RPC ⇒ báo lỗi thật |
| Khách đã đăng nhập | INSERT trực tiếp | RPC | `user_id` do server suy |
| Buyer xem đơn | RLS/token | không đổi | chỉ đọc |
| Lab được gán | PATCH trực tiếp | `advance_order_stage` + 3 RPC phụ | UI phải đổi; PATCH trả 0 hàng |
| Lab khác | 0 hàng (RLS) | 0 hàng + `42501` nếu gọi RPC | |
| Admin | PATCH trực tiếp | RPC (khuyến nghị) hoặc PATCH (trigger kiểm) | PATCH thiếu proof sẽ `42501` |
| Realtime admin | `{id,status}` | không đổi | payload vẫn tối giản |
| Báo cáo/BI | đọc bảng | thêm bảng event/proof | không phá schema cũ |

### 8.4 Rollback (tóm tắt; chi tiết §RB trong file SQL)

1. RB-1: tạo lại policy `vcube_orders_workshop_update_progress`.
2. RB-2: trả grant `anon/authenticated` + tắt `VITE_ATOMIC_ORDER` (theo thứ tự: tắt flag
   trước, trả grant sau).
3. RB-3: drop 2 trigger + 2 function trigger.
4. RB-4: drop RPC mới (giữ `create_order_atomic` trừ khi thật sự cần).
5. RB-5/RB-6: giữ bảng/cột audit; chỉ drop khi DB owner đồng ý.

> Rollback **không** xoá `order_stage_events`/`order_print_files` theo mặc định —
> đó là bằng chứng vận hành.

---

## 9. Test âm bản (local/staging)

Chạy trên **local Supabase hoặc project staging**, **không** production. Dùng fixture
UUID tổng hợp + đơn giả; **không** PII, không đơn thật.

### 9.1 Chuẩn bị

```sql
-- 3 user tổng hợp: customer, lab-a (assigned), lab-b (khác)
-- order mẫu: stage 2, payment_status='awaiting_payment',
--            items = [{"id":"it-1","type":"physical"}]
-- proof mẫu: insert qua service_role (mô phỏng verifier)
```
Gọi RPC với JWT giả: `set local role authenticated;`
`select set_config('request.jwt.claims', json_build_object('sub','<uuid>','role','authenticated')::text, true);`

### 9.2 Danh sách

| # | Test | Kỳ vọng |
|---:|---|---|
| T1 | anon `insert into orders (status,status_stage_index,...) values ('printing',3,...)` | `42501` (permission denied) — hoặc `42501` từ trigger nếu grant bị nới |
| T2 | anon gọi `create_order_atomic` với `status='printing'`, `payment_status='paid'`, `assigned_workshop_id=...` | Tạo đơn **`pending_payment`/0/null/awaiting_payment**; input bị bỏ qua |
| T3 | lab-a PATCH `orders` set `status_stage_index=3,status='printing'` (PostgREST) | **0 hàng** cập nhật (RLS) — đơn vẫn nấc 2; nếu grant bị nới ⇒ `42501` từ trigger |
| T4 | lab-b PATCH cùng đơn | 0 hàng / `42501` |
| T5 | customer (chủ đơn) PATCH `status_stage_index=4` | 0 hàng / `42501` |
| T6 | lab-a `advance_order_stage(..., 3, 2, key)` khi đơn **đã paid** nhưng **chưa có proof** | `42501` "cổng tệp in ĐÓNG" |
| T7 | lab-a 2→3 khi có proof nhưng `payment_status='awaiting_payment'` | `42501` "chưa đủ điều kiện thanh toán" |
| T8 | lab-a 2→3 khi `payment_status='cod'` và `order_policy.cod_start_before_payment=false` | `42501` (fail-closed) |
| T9 | lab-a 2→3 khi COD=true (PO bật) + proof hợp lệ | `o_applied=true`, status `printing`, 1 dòng event |
| T10 | lab-a gọi lại **cùng** `idempotency_key` | `o_applied=false`, `o_idempotent=true`; **không** thêm event |
| T11 | lab-a 1→3 (nhảy nấc) | `23514` "chỉ được tiến MỘT nấc" |
| T12 | lab-a `p_expected_stage=1` khi DB đang 2 | `40001` |
| T13 | 2 request song song cùng `expected=2` khác key | 1 thành công; 1 nhận `40001`; tổng event = 1 |
| T14 | lab-a lùi 3→2 khi proof **còn hiệu lực** | `42501` (chỉ admin) |
| T15 | lab-a lùi 3→2 khi proof đã `revoked_at` + `p_note` | Thành công; event ghi lý do |
| T16 | lab-a lùi 2→1 | Thành công; `status=processing` |
| T17 | lab-a 1→0 | `42501` (admin only) |
| T18 | lab-a `complete_order` khi stage 6 | `23514` |
| T19 | lab-a `complete_order` stage 7 shipping | `completed`; ledger **1** dòng `claimed` |
| T20 | gọi lại `complete_order` cùng key / khác key | `I` (idempotent) / `o_applied=false`; ledger vẫn **1** dòng |
| T21 | admin PATCH đơn `completed` → stage 6 | `23514` (terminal) |
| T22 | `cancel_order` bởi lab | `42501`; bởi admin thiếu lý do ⇒ `22023` |
| T23 | anon `select advance_order_stage(...)` | `42501` permission denied for function |
| T24 | customer `select advance_order_stage(...)` | `42501` trong hàm (role) |
| T25 | lab-b `select advance_order_stage(...)` | `42501` "đơn không được giao" |
| T26 | service_role gọi `advance` đơn bất kỳ | Thành công (actor_role=`service_role` trong event) |
| T27 | double-click checkout: 2 request cùng `idempotency_key` | **1** đơn; request 2 `created=false` |
| T28 | checkout 2 lần **khác** key (user bấm lại sau reload) | 2 đơn — đúng nghĩa "2 lần đặt"; UI phải chặn bằng khoá phiên |

Ghi lại **mã lỗi thật** (SQLSTATE + message) vào báo cáo QA; không suy diễn.

---

## 10. Điểm PO / DB owner phải chốt

| ID | Câu hỏi | Mặc định draft | Ảnh hưởng nếu sai |
|---|---|---|---|
| **D-1** | **COD có được bắt đầu in trước khi thu tiền?** `productionRules.ts:27-30` đang cho; draft mặc định **không** (`cod_start_before_payment=false`) | fail-closed | Bật ⇒ rủi ro không thu được tiền; tắt ⇒ COD không in được |
| **D-2** | 0→1 có cần thanh toán? Yêu cầu hiện tại: **không** (nhận việc kiểm hồ sơ) | không cần | Nếu PO muốn đòi paid ở 0→1, sửa 1 điều kiện |
| **D-3** | Thời điểm "bắt đầu in" là 2→3 hay 3→4? Draft chặn ở **2→3** | 2→3 | Lệch với `PRINTING_STAGE_INDEX`/UI sẽ tạo cổng "ma" |
| **D-4** | Nguồn proof catalog: `digital_assets` + `usage='print'` hay bảng mới `product_print_files`? Version/checksum ai sinh? | chưa có | Không có nguồn ⇒ mọi đơn physical kẹt nấc 2 |
| **D-5** | Đơn legacy `stage>=3` và đơn `stage=2` cũ: grandfather hay chặn tới khi bổ sung proof? | `stage>=3` grandfather | Chặn hết ⇒ dừng sản xuất; grandfather hết ⇒ lọt đơn không proof |
| **D-6** | `packaging` map vào nấc nào (hoặc bỏ khỏi union)? | không dùng | RPC từ chối `packaging` cho tới khi chốt |
| **D-7** | Ai được "admin override proof"? Draft **không** cho; nếu cần ⇒ RPC riêng ghi proof `admin_override` + audit | không có | Bypass âm thầm nếu làm boolean |
| **D-8** | Môi trường test: local Supabase (Docker) hay staging? Ai chạy §9 và ký kết quả? | chưa chốt | Không có môi trường ⇒ không được áp Phase 2 |
| **D-9** | Kênh in còn `legacy` (`pricing_source`; giá trị thực `legacy`/`server`/`mixed`); khi nào chuyển pricing server-side cho kênh in? | giữ `legacy` + nhãn | Gian lận giá kênh in nếu mở bán thật |
| **D-10** | Role xưởng dùng `lab` hay `workshop` (DB CHECK có cả hai)? | chấp nhận cả hai | Ma trận quyền lệch nếu chỉ cấp một |

Ngoài ra DB owner cần xác nhận:

1. Chủ sở hữu hàm `SECURITY DEFINER` trên project thật (draft giả định owner có
   `INSERT` trên `orders`; nếu owner là role khác phải kiểm lại).
2. `service_role` có grant trên 3 bảng mới (draft đã grant tường minh).
3. Việc **thay** `fn_protect_order_privileged_columns` (§1.16) — đây là sửa hàm đã áp,
   cần review diff.
4. Có bật Realtime Authorization không (không bắt buộc cho draft này, nhưng
   `trg_orders_broadcast` phụ thuộc `realtime.send`).

---

## 11. Giới hạn bằng chứng

- Không có lần chạy DB/Storage/API nào. Không có JWT thật, không có bucket.
- Mọi kết luận về hành vi RLS/trigger là **suy từ DDL**, chưa phải runtime.
- Unit test hiện có (236) và browser mock **không** chứng minh chống PATCH trực tiếp.
- Chưa có verifier tệp in ⇒ nhánh "2→3 thành công" của §9 chỉ kiểm được bằng proof
  **chèn tay qua service_role**, không phải bằng luồng thật.
- Draft SQL chưa qua `psql --single-transaction` parse; DB owner cần chạy trên nhánh
  local trước.
- Không có PII/đơn thật trong tài liệu này; các UUID/đơn trong §9 là giả định.

---

## 12. Việc cần làm ở các nhánh khác (không thuộc draft này)

| Vùng | Việc | Owner |
|---|---|---|
| App checkout | Bật `VITE_ATOMIC_ORDER`, truyền `idempotencyKey`, bỏ fallback legacy | Dev |
| App lab | `queue.ts` gọi `advance_order_stage`/`complete_order`/`set_order_layer_progress` | Dev |
| App admin | `orderStatus.ts` gọi RPC thay UPDATE | Dev |
| Inventory | claim → trừ → post; không trừ khi claim=false | Dev |
| Verifier | service-role đọc nguồn in, kiểm object/quyền, ghi proof | Dev + DB owner |
| Storage | áp `print-files-storage-policy.draft.sql` (sửa policy khớp `productId`) | DB owner |
| Docs | cập nhật `schema-notes.md`, `docs/database/schema.md`, `rls-policies.md` sau khi áp thật | Docs |
| QA | chạy §9 trên môi trường D-8, lưu log SQLSTATE | QA |
