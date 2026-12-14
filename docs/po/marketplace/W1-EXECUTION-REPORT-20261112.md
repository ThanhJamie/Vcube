<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# W1 Execution Report — 12/11/2026

> **Owner đã duyệt và yêu cầu chạy 2 SQL containment.** Đã áp trực tiếp lên project
> `vcxarjwzbihvurpkcufa` bằng SQL editor/MCP, **không** qua `supabase/migrations/`.
> Không commit/push. Không chạy E2E giao dịch.
>
> Mức bằng chứng: **DEPLOYED** (định nghĩa/policy đọc lại từ DB) + **RUNTIME-PROBE**
> (transaction rolled back). Không phải end-to-end với object Storage.

## 1. Phạm vi đã chạy

File ghi lại đúng câu lệnh: `docs/security/applied/2026-11-12-w1-containment.sql`.

| Thành phần | Trước | Sau |
|---|---|---|
| `public.finalize_digital_delivery` | cấp `order_files` khi `paid` **hoặc** có item digital; ownership `is_admin_or_lab()` | chỉ cấp khi `payment_status='paid'` **và** đơn chưa `cancelled`; ownership `service_role / admin / chủ đơn / guest token`; `search_path=public,pg_temp` |
| Policy `vcube_orders_guest_insert` | chỉ kiểm token/email/items/user | thêm `status='pending_payment'`, stage 0, layer 0, `assigned_workshop_id is null`, `payment_status in ('awaiting_payment','cod')`, `payment->>'isPaid' <> 'true'`, `payment->>'status' <> 'paid'` |

**Không** áp: Phase 1/Phase 2 của `order-status-enforcement` (cột mới, trigger, revoke, RPC advance), `print-files` bucket/policy, P0-1 lab PATCH, P0-3 file scope. Lý do ở §5.

## 2. Bằng chứng RUNTIME-PROBE (đã rollback)

| Probe | Kết quả |
|---|---|
| anon INSERT order `payment_status='paid'`, `payment.isPaid=true` | **DENIED_RLS_42501** |
| anon INSERT guest hợp lệ (`pending_payment`, stage 0, `awaiting_payment`) | **ALLOW_VALID_GUEST** |
| `finalize_digital_delivery` đơn digital **chưa paid** (user = owner) | **0 file** |
| `finalize_digital_delivery` cùng đơn sau khi `payment_status='paid'` | **1 file** |
| Dọn fixture | `qa_orders=0, qa_items=0, qa_assets=0, qa_files=0` |
| Định nghĩa function sau áp | `paid_gate=true`, `calls_lab=false`, `has_service=true`, `search_path=public, pg_temp` |
| Policy sau áp | WITH CHECK chứa đủ 7 điều kiện mới |

Các probe chạy trong transaction `begin … rollback`; không để lại đơn/file/asset.

## 3. Tác động tới app đang chạy

- **Guest checkout legacy** (`saveOrder`) ghi `status='pending_payment'`, stage 0, layer 0, assigned null, `payment_status` `cod|awaiting_payment` ⇒ **vẫn qua** policy mới.
- **`create_order_atomic`** ép đúng các giá trị trên ⇒ vẫn qua.
- **Admin xác nhận thanh toán** không phụ thuộc policy INSERT; `finalize` cho admin/service vẫn chạy sau paid.
- **Digital chưa paid** không còn tự sinh `order_files` (đúng ý định; UI có thể hiện “chờ thanh toán/cấp sau”).
- Không thay đổi schema/cột; không ảnh hưởng `orders.items`/giá.

## 4. Rollback

```
~/vcube-db-backups/20261112/finalize.old.sql
~/vcube-db-backups/20261112/guest_insert.old.sql
```

- Function cũ khôi phục bằng `create or replace` (body deployed trước 12/11).
- Policy cũ khôi phục bằng `drop/create`.
- Không xoá `order_files` đã cấp hợp lệ.

## 5. Vì sao KHÔNG áp phần còn lại

1. **`VITE_ATOMIC_ORDER` không được set** ⇒ checkout vẫn dùng legacy PostgREST. Phase 2/2A bản đầy đủ yêu cầu cột `stage_policy_version`/`pricing_source` (Phase 1) và revoke/trigger; áp bây giờ sẽ chặn checkout hoặc gãy admin confirm.
2. Chưa có môi trường staging/fixture để chạy T1–T12/N1–N8/P3.
3. `print-files` cần bucket mới + `order_print_files` + policy Storage; chưa có object/role fixture.
4. P0-1 (lab PATCH nấc 3) và P0-3 (lab đọc file) **vẫn mở** — cần Phase 1/2 + §8 sau review.

## 5b. Đợt 2 — P0-1 + P0-3 (đã áp)

Câu lệnh: `docs/security/applied/2026-11-12-p0-1-p0-3.sql`; rollback: `~/vcube-db-backups/20261112/p0-1-3.old.sql`.

| Thay đổi | Kết quả |
|---|---|
| `order_files` SELECT/INSERT/UPDATE: `is_admin_or_lab()` → `is_admin()` | lab không còn đọc/ghi metadata file số |
| Storage `vcube_cad_files_order_files_read`: bỏ lab | lab không ký URL file số qua `order_files` |
| `get_my_order_files`: chỉ admin hoặc chủ đơn | lab gọi RPC = 0 |
| Trigger `trg_orders_stage_gate`: non-admin/service không được `stage<3 → >=3` | lab 2→3 = **DENIED_42501**; admin = ALLOWED |

Probe (transaction rolled back): `lab_files=0`, `lab_rpc=0`, `admin_files=1`, `admin_rpc=1`, `admin_stage=ALLOWED`; lab **0→1 nhận việc = ALLOWED** (trigger chỉ chặn vào nấc in).
**Warranty scope (đợt 2b):** `warranty_claims` staff read/update chỉ admin hoặc xưởng được gán đơn; customer insert yêu cầu sở hữu `order_id`. Probe: lab read=1 (chỉ đơn assigned), update assigned=1, update other=0, customer insert non-owned=DENIED_42501. Câu lệnh: `docs/security/applied/2026-11-12-warranty-scope.sql`; rollback `~/vcube-db-backups/20261112/warranty.old.sql`.
Chưa xử lý: bucket `print-files`/verifier.

## 5c. Nguồn (source-only) đã tích hợp

- **P0-9 attribution:** `designerId` từ `Product` → `CartItem` → `orders.items` → `order_items.designer_id`; `orderService` ưu tiên `products.designer_id` (kể cả NULL) rồi snapshot; không suy từ tên; 5 unit test.
- **RV-04:** 4 card dashboard mở `/admin/orders?queue=…`; dispatcher lọc đúng predicate, chip “Đang lọc” + “Bỏ lọc”, empty state theo lý do; `/admin/queue` vẫn Kanban.
- Gate cuối: `npm run check` 24/24; unit 265; max-lines PASS; browser RV-04 31/31, A0 23/23.

## 5d. VERIFIED_RUNTIME trên DB trắng local (12/11)

Dựng Supabase local disposable (`npx supabase init/start`, Docker), áp **13 migration** + 2 script drift + reconciliation. Kết quả: **apply sạch** sau khi sửa 3 lỗi thứ tự trong baseline:
1. `warranty_claims` và `order_files` được tạo trước `orders` → chuyển xuống sau block `orders`.
2. `designer_profiles` được tham chiếu trong DO constraint trước khi tạo → chuyển block tạo bảng lên trước DO.

Probe bằng `psql` trong transaction rollback (local, không production):

| Probe | Kết quả |
|---|---|
| anon INSERT order `paid` | **DENIED_42501** |
| anon INSERT guest hợp lệ | **ALLOW_VALID_GUEST** |
| lab PATCH 2→3 | **DENIED_42501** |
| lab PATCH 0→1 | **ALLOWED_0_TO_1** |
| admin PATCH 2→3 | **ALLOWED_ADMIN** |
| lab đọc `order_files` / RPC | **0 / 0** |
| admin đọc `order_files` / RPC | **1 / 1** |
| finalize unpaid / paid | **0 file / 1 file** |
| warranty: lab read / update assigned / update other / customer non-owned | **1 / 1 / 0 / DENIED_42501** |

Đây là **VERIFIED_RUNTIME (local disposable)**, không phải production. Repo migration đã được sửa thứ tự để tái lập DB trắng; chưa push/deploy.

## 6. Trạng thái P0 sau áp

| ID | Trạng thái |
|---|---|
| P0-6 self-grant file số | **MITIGATED (deployed + probe)**: forged paid bị chặn; unpaid finalize = 0; paid = 1 |
| P0-2 anon INSERT paid/stage/assignment | **MITIGATED (interim policy)**: probe DENY; valid guest PASS |
| P0-1 lab PATCH nấc 3 | **MITIGATED (deployed + probe)** — trigger chặn non-admin/service; admin bypass |
| P0-3 lab đọc file số | **MITIGATED (deployed + probe)** — order_files/storage/RPC bỏ lab; **warranty claims còn hở** |
| P0-4 verifier/bucket in | **OPEN** |
| P0-5 draft Storage delete/overwrite | **OPEN (draft)** |
| P0-7..13 designer/commerce/workshop | **OPEN** |

## 7. Việc tiếp theo (cần owner/DB owner)

1. Bật `VITE_ATOMIC_ORDER=true` trên môi trường test + smoke guest checkout.
2. Áp Phase 1 (cột/trigger/RPC) → 2A đầy đủ/Phase 2 → test T1–T12.
3. Duyệt §8 print-files + lab scope; test P3-N1–N8 với JWT lab A/B.
4. Chạy negative/positive trên staging; chỉ khi đó chuyển `VERIFIED_RUNTIME`.

## 8. Ghi chú

- Không có secret/PII trong báo cáo; project ref là công khai.
- App build/dev server không cần restart cho thay đổi policy/function.
- `npm run check` và browser smoke vẫn PASS sau áp (không phụ thuộc thay đổi này).
