<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# SEC-GATE — audit cổng tệp in V1 (read-only, 2026-11-11)

> Nguồn: Agent A (SEC-GATE), đọc source tại `bce9154` + patch V1-GATE **chưa commit**.
> **Không chạy DB/Storage/API.** Mọi kết luận là *kiểm từ source*; dòng ghi `CHƯA RUNTIME`
> phải giữ nguyên nhãn cho tới khi có JWT thật + bucket/RLS live.
> Unit 224/224 và browser mock **không** chứng minh chống direct API.

## 1. Kết luận tổng

Cổng hiện tại là **UI + service-side**, chưa phải **DB-level enforcement**:

- 2 đường UI + 2 đường service đều gọi `evaluatePrintFileGate` (fail-closed, không verification).
- **PostgREST PATCH trực tiếp** của xưởng được gán hoặc admin **bỏ qua toàn bộ**; DB không có trigger/RPC kiểm tệp.
- **PostgREST INSERT (anon)** cho phép client tự đặt `status`, `status_stage_index`, `assigned_workshop_id`, `items`.
- **Chưa có producer** `verifiedPaths`/`verifiedCatalogProductIds`; mọi call site truyền 1 tham số.

## 2. Phát hiện

| ID | Mức | Tóm tắt | Bằng chứng | Tầng |
|---|---|---|---|---|
| P0-1 | P0 | Xưởng được gán PATCH thẳng `orders.status_stage_index=3`; vào nấc 3 rồi thì gate không chạy lại | `harden_rls.sql:820-825,944-985`; `queue.ts:77`; `orderStatus.ts:40` | CHƯA RUNTIME |
| P0-2 | P0 | Anon INSERT đơn tự đặt `status='printing'`, `stage=3`, `assigned_workshop_id`, `items` | `harden_rls.sql:357-388`; `database.ts:391-405` | CHƯA RUNTIME |
| P1-1 | P1 | Không có verifier server; mọi đơn physical bị chặn 2→3 vĩnh viễn (fail-closed đúng chủ đích) | `printFileReadiness.ts:57-60`; 7 call site | Source |
| P1-2 | P1 | Service không kiểm state machine: nhảy nấc, lùi từ terminal, sửa đơn cancelled/completed | `queue.ts:39-94`; `orderStatus.ts:51-76` | CHƯA RUNTIME |
| P1-3 | P1 | `completed` lặp ⇒ trừ kho lặp (không idempotent) | `queue.ts:103-111`; `inventory.ts:345-353` | CHƯA RUNTIME |
| P1-4 | P1 | `PrintFileVerification` không scope theo item/order; `printFile.productId` không đối chiếu `item.productId` | `printFileReadiness.ts:138-156` | Source |
| P1-5 | P1 | Draft Storage policy dựa `orders.items` client ghi ⇒ forge order để đọc path nếu biết path | `print-files-storage-policy.draft.sql:51-66` | CHƯA RUNTIME |
| P2-1 | P2 | Draft: owner `for all` xoá/ghi đè file active; admin `for all`; `octet-stream` + 500MB | draft `:13-46,62-73` | CHƯA RUNTIME |
| P2-2 | P2 | Không re-verify sau khi vào nấc 3, reassign, xoá/ghi đè object | `queue.ts:77`; `database.ts:454-467` | Source |
| P2-3 | P2 | Last-write-wins; `status`↔`stage` không ràng buộc; `items=[]` chặn vĩnh viễn; digital legacy thiếu `type` bị coi physical | `queue.ts:89-94`; `baseline_schema.sql:777-809` | Source |

## 3. Việc phải làm trước đơn in thật

1. **DB hardening (owner/DB):** trigger `BEFORE UPDATE` chặn `old.stage<3 → new.stage>=3` khi thiếu marker server-side, hoặc RPC `advance_order_stage` SECURITY DEFINER + thu hồi UPDATE trực tiếp; siết INSERT (`status='pending_payment'`, `stage=0`, `assigned_workshop_id is null`) hoặc áp `create_order_atomic`.
2. **Verifier server scoped theo đơn/item** (bucket + object + quyền xưởng), truyền set vào đúng 2 đường ghi; không nhận set từ JSON/component.
3. **State machine + optimistic lock** ở service/RPC; idempotent trừ kho.
4. **Hardening draft Storage** (owner delete, admin select-only, MIME/ext/size) trước khi áp.

## 4. Giới hạn

- Không có lần chạy DB/Storage/API nào trong phiên audit.
- 224 unit PASS và browser mock chỉ chứng minh hàm thuần + UI mock.
- P0-1/P0-2 là **blocker trước khi dùng cổng với đơn thật**, không phải lỗi mới của patch V1-GATE (tồn tại từ RLS baseline).
