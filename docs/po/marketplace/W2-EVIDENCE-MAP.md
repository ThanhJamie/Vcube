<!-- doc-meta: status=active; verified=2026-11-12; owner=vcube-evidence; wave=W2-A; scope=read-only (source + SELECT-only DB); release_status=NOT_YET -->
# W2-EVIDENCE-MAP — blocker nào đã có gì, thiếu gì, đo ở đâu

> **Snapshot 2026-11-12:** 14 migration / 27 function / 34 bảng (gồm backup `_bak_designer_profiles_20260924`). Chuỗi hiện tại 2026-11-13: 16 migration / 32 function / 33 bảng — xem `AGENTS.md`. Số đo trong tài liệu này giữ nguyên giá trị lịch sử.

> **Mục đích:** chốt bằng chứng cho các blocker còn lại của W2 để W2-B/W2-C/W2-D **không làm lại việc đã có**.
> Không sửa source, không migration, không ghi DB/Storage. Mọi truy vấn DB dưới đây là **SELECT-only**.
>
> **Nhãn bằng chứng (dùng đúng 3 nhãn, không nới):**
> - `FACT` — đọc được từ file (`path:line`) hoặc từ kết quả SQL trả về trong lượt này.
> - `INFERENCE` — suy ra từ FACT, chưa có phép đo trực tiếp.
> - `NOT RUN` — chưa chạy trên môi trường cần thiết (production/Storage/JWT thật).
>
> **Mốc đo:** `2026-11-12`, HEAD `bce9154`, working tree **89 entry dirty**.
> DB đọc qua MCP `supabase.execute_sql` (project đang cấu hình — `INFERENCE`: cùng project `vcxarjwzbihvurpkcufa` như `PO-ACCEPTANCE-W1-R2.md:16`; SQL không trả về project ref).
> Nguồn đối chiếu: `W2-TASK-BOARD.md`, `PO-ACCEPTANCE-W1-R2.md`.

---

## 1. Baseline — repo, migration, số đo DB

| # | Actor | Kỳ vọng | Bằng chứng (path:line / SQL) | Loại | Gap | Impact | Fix | Owner |
|---|---|---|---|---|---|---|---|---|
| 1.1 | repo | HEAD đúng mốc bàn giao | `git rev-parse --short HEAD` → `bce9154` | FACT | — | mọi số dưới đây neo vào mốc này | — | — |
| 1.2 | repo | đếm dirty | `git status --porcelain \| wc -l` → **89** (board ghi 87, số động) | FACT | board lệch 2 | không ảnh hưởng kết luận | cập nhật số khi chốt wave | orchestrator |
| 1.3 | repo | chuỗi migration | `ls supabase/migrations/*.sql \| wc -l` → **14**, file cuối `20261112_runtime_reconciliation.sql` | FACT | — | nguồn tái lập duy nhất vẫn là #14 | — | — |
| 1.4 | DB | **#14 đã áp chưa** | `supabase_migrations.schema_migrations` **không tồn tại** (42P01) ⇒ không có version ledger. Artifact của #14 **đủ 6/6**: `pg_proc` có `create_order_atomic, confirm_payment_atomic, claim_guest_order, finalize_digital_delivery, get_my_order_files, fn_orders_stage_gate`; `to_regclass('public.order_refunds')='order_refunds'`; `order_files` có `revoked_at`, `revoked_reason`; `pg_trigger orders` có `trg_orders_refund_payment` | FACT (artifact-level) | không có ledger để so version | **#14 = ĐÃ ÁP, chứng minh bằng artifact, không bằng ledger** — ghi rõ nhãn này trong mọi báo cáo sau | evidence |
| 1.5 | DB | số bảng | SQL `pg_tables` → **34**, trong đó `_bak_designer_profiles_20260924` là bảng backup tay | FACT | AGENTS.md ghi 32; 34 = 33 canonical (32 + `order_refunds` của #14) + 1 bảng backup | không phải drift schema, nhưng là rác vận hành | ghi chú khi cập nhật `docs/database/schema.md` | security |
| 1.6 | DB | số view | SQL `pg_views` → **2**: `open_design_requests`, `pricing_config` | FACT | — | — | — | — |
| 1.7 | DB | số function | SQL `pg_proc` (schema public) → **27** | FACT | khớp board | — | — | — |
| 1.8 | DB | số bucket | SQL `storage.buckets` → **2**: `cad-files` (private, 157286400), `product-images` (public, 10485760) | FACT | **không có `print-files`** | kênh in không mở được (xem §3) | tạo ở #15 | security |
| 1.9 | DB | số policy | SQL `pg_policies` → public **97**, storage **8** | FACT | AGENTS.md ghi 96/8 ⇒ +1 policy bảng | cập nhật số đo khi áp #15 | security |

> **Kết luận §1:** baseline tái lập được, `#14` coi là **đã áp** (6 function + `order_refunds` + `revoked_at` + trigger). Không wave nào cần chứng minh lại việc này.

---

## 2. B-2 — server-priced checkout

| # | Actor | Kỳ vọng | Bằng chứng (path:line) | Loại | Gap | Impact | Fix | Owner |
|---|---|---|---|---|---|---|---|---|
| 2.1 | buyer/guest | biết đang chạy đường nào | `orderGateway.ts:79-82` `isAtomicOrderEnabled()` = `env.VITE_ATOMIC_ORDER === 'true'`; `:85-87` chọn `RpcOrderGateway`/`LegacyOrderGateway`; grep `.env*` → **không có key `VITE_ATOMIC_ORDER`** | FACT | flag chưa bật ở môi trường nào | **đường đang chạy là legacy** `OrderService.createOrder` → `dbService.saveOrder` | W3 bật flag sau khi #15 áp | commerce |
| 2.2 | buyer | checkout đi qua 1 cửa | `CheckoutView.tsx:266-272` gọi `getOrderGateway().createOrder(newOrder, {userId, createdAtIso, idempotencyKey})` — **không truyền `orderItems`** | FACT | `p_items` luôn `[]` (gateway default `orderGateway.ts:202`) | không có dòng tiền do server ghi; admin chốt sau | #15 cấp `orderItems`/reprice | commerce+security |
| 2.3 | buyer | giá không do client khai | `CheckoutView.tsx:117-118` subtotal = Σ `item.price*quantity`; `:129` `totalAmount`; `:198` `price: item.price`; `:241` `total: totalAmount`; `:243` `status: paymentStatus`; `:184` `secureAccessToken` **client tự sinh** | FACT | giá/license/token đều client khai | đơn 0đ/giá bịa vẫn tạo được | server reprice từ `products` + sinh token server-side | commerce/security |
| 2.4 | legacy writer | không tin client | `orderService.ts:72-87` (tạo id client `VCB-…` rồi `saveOrder`); `database.ts:348` `totalAmount = order.payment.total`; `:350` token client-or-random; `:388` ghi `total_amount`; `:398` ghi `payment_status` từ `order.payment`; `:399-402` ghi `items`/`shipping_address`/`payment` | FACT | không reprice, không verify | tổng đơn = lời khai client | #15: trigger/CHECK + `pricing_source` | security |
| 2.5 | RPC atomic | giá từ server | `20261112_runtime_reconciliation.sql:191` `total_amount` ← `p_order->>'total_amount'`; `:248-249` `unit_price`/`line_total` ← `p_items` | FACT | RPC **cũng** tin client, không đọc `products` | bật flag không sửa được lỗ hổng tiền | #15: reprice trong RPC + bỏ đọc 3 trường | security |
| 2.6 | anon | ai gọi được RPC | SQL `proacl`: `create_order_atomic` = `{postgres, anon, authenticated, service_role}`; đối chiếu `#14:289-292` (`revoke all … from public; grant … to anon, authenticated`) | FACT | **anon vẫn EXECUTE** | guest checkout cần anon ⇒ không thể chỉ revoke; phải bỏ tin giá | giữ grant, đổi nguồn giá | security |
| 2.7 | DB | có cột chứng minh nguồn giá | SQL `information_schema.columns` cho `orders`: **không có** `pricing_source`, `stage_policy_version` | FACT | chưa có chỗ ghi "giá do server" | không audit được đơn nào bị reprice | #15 thêm 2 cột + backfill | security |
| 2.8 | buyer | forged input bị từ chối | — | **NOT RUN** | chưa có probe forged `unit_price`/`paid` end-to-end | không có bằng chứng runtime cho C1-01 | chạy ở W2-B local + W3 production | qa |

> **Đọc §2:** hạ tầng gateway/RPC **đã có và idempotent** (`orderGateway.ts:198-204` truyền `p_idempotency_key`); cái thiếu **chỉ là nguồn giá + cột `pricing_source`**. W2-B không cần dựng lại gateway.

---

## 3. B-3 / B-11 — nguồn tệp in

| # | Actor | Kỳ vọng | Bằng chứng | Loại | Gap | Impact | Fix | Owner |
|---|---|---|---|---|---|---|---|---|
| 3.1 | DB/Storage | bucket `print-files` tồn tại | SQL `select id from storage.buckets where id='print-files'` → **0 dòng** | FACT | không có bucket | không thể upload/đọc tệp in | #15 tạo bucket private | security |
| 3.2 | DB | bảng liên kết `order_print_files` | SQL `to_regclass('public.order_print_files')` → **null** | FACT | không có bảng | không có nguồn quyền đọc theo đơn (phải tin JSONB client) | #15 tạo bảng + policy | security |
| 3.3 | security | draft đã có, chưa áp | `docs/security/print-files-storage-policy.draft.sql:3-10` = "DRAFT / BLOCKED_RUNTIME … KHÔNG áp DB/Storage … RUNTIME-NEGATIVE-TEST = NOT RUN"; §1-§8 đã có thiết kế bucket/bảng/policy/MIME/size | FACT (draft) | draft chưa thành migration | W2-D chỉ cần review + rollback, **không viết lại từ đầu** | chuyển draft → `2026113*` | security |
| 3.4 | lab/admin | cổng in fail-closed | `printFileReadiness.ts:34-37` `PRINT_FILE_BUCKET='print-files'`, prefix `print/`; `:129-182` chỉ `verification` mở cổng; `:152-156` `catalog_unresolved`; `:173` `unverified`; `:177-181` ref cũ/không nguồn = không bằng chứng; `:244-250` `blocksEnteringPrinting` | FACT | luật đúng, nhưng **không có producer** | mọi đơn in đứng ở nấc <3 | giữ nguyên luật, chỉ thêm producer | commerce/lab |
| 3.5 | runtime | có ai cấp `PrintFileVerification`? | grep `verifiedPaths\|verifiedCatalogProductIds` ngoài `src/lib/printFileReadiness.ts` → **0 producer**; chỉ có type ở `productionRules.ts:5` | FACT | không chỗ nào tạo kết quả xác minh | cổng **đóng vĩnh viễn**, không phải "đang chờ" | viết verifier (RPC/service) khi có bucket | security+lab |
| 3.6 | 10 call-site | không tự suy luật | `orderStatus.ts:42-44` (chạy lúc ghi nấc — **không** truyền verification); `productionRules.ts:75-79`; `adminQueues.ts:126`; `workshop/queue.ts:79`; `queueRowModel.ts:70`; `PrintJobDetail.tsx:137`; `AdminOrderDetailPanel.tsx:259`; `Group5ProductionPanel.tsx:133`; `useProductionStore.ts:3` (chỉ hằng nấc); `WorkshopSettingsView.tsx:7` | FACT | 10/10 gọi không có verification | nhất quán fail-closed, nhưng khóa toàn bộ kênh in | **không** thêm call-site; chỉ nối producer vào `orderStatus.ts` + `productionRules.ts` | commerce |
| 3.7 | catalog | resolver `productId → tệp in` | 27 function public **không có** resolver; `order_print_files` null; `digital_assets` là kênh số | FACT | B-11 hoàn toàn trống (không phải "một phần") | `source='catalog_product'` không bao giờ `ready` | #15 schema + service resolver | security/pO |
| 3.8 | Storage | upload/download thật | — | **NOT RUN** | chưa có object nào | không có bằng chứng bucket/policy chạy đúng | W2-D sau khi áp | qa |

> **Đọc §3:** B-3 = "thiếu hạ tầng, luật đã xong"; B-11 = "thiếu hoàn toàn". **Không** sửa `printFileReadiness` — nó đang đúng.

---

## 4. B-7 / B-8 / B-10 — quyền actor × object còn hở

| # | Actor | Kỳ vọng | Bằng chứng | Loại | Gap | Impact | Fix | Owner |
|---|---|---|---|---|---|---|---|---|
| 4.1 | **B-7** designer (owner object) | không ghi đè/xoá tệp đã bán | SQL `pg_policies storage`: `vcube_cad_files_digital_owner_rw` **cmd=ALL**, qual = `bucket='cad-files' and foldername[1]='digital' and foldername[2]=auth.uid()` | FACT | `ALL` không phân biệt "đã bán" | designer overwrite/delete object khách đã mua | tách INSERT/SELECT/DELETE + chặn delete khi có `order_files` tham chiếu | security |
| 4.2 | **B-8** lab (đơn được gán) | không đọc PII | SQL `information_schema.column_privileges`: `anon` **và** `authenticated` có SELECT **toàn bộ cột** `orders`, gồm `shipping_address`, `secure_access_token`; row chỉ bị lọc bởi `vcube_orders_workshop_read` qual = `assigned_workshop_id = current_workshop_partner_id()` | FACT | **không có column grant**; quyền là theo bảng | lab đọc full địa chỉ/email + token claim đơn | revoke SELECT bảng khỏi `authenticated` ⇒ grant theo cột (buyer/admin giữ đủ) hoặc view `orders_lab` | security |
| 4.3 | **B-10** buyer | read bằng quan hệ thật | `vcube_order_files_buyer_read` (bảng) = `is_admin() OR (revoked_at IS NULL AND EXISTS orders o WHERE o.id=order_id AND o.user_id=auth.uid())` → **đúng**; residual ở Storage: `vcube_cad_files_buyer_read` qual = `o.items::text LIKE '%'||objects.name||'%'` | FACT | cửa read thứ hai dựa so khớp chuỗi con trên JSON client khai | path trùng chuỗi ⇒ lộ object ngoài ý muốn; không mở cho lab nhưng dễ vỡ | bỏ policy này sau khi B-3 có `order_print_files`/`order_files.storage_path` join | security |
| 4.4 | designer | ảnh listing (B-5) | SQL: `vcube_product_images_designer_rw` cmd=ALL, `foldername[1]=auth.uid()`, bucket `product-images`; + `public_read`, `admin_write` | FACT | — | B-5 policy **đã đúng**, không đụng nữa | — | — |

---

## 5. B-4 — designer đọc đơn của mình

| # | Actor | Kỳ vọng | Bằng chứng | Loại | Gap | Impact | Fix | Owner |
|---|---|---|---|---|---|---|---|---|
| 5.1 | designer | có policy đọc `orders` | SQL `pg_policies orders` → `vcube_orders_admin_all`, `vcube_orders_guest_insert`, `vcube_orders_owner_read`, `vcube_orders_workshop_read`, `vcube_orders_workshop_update_progress` ⇒ **0 policy designer** | FACT | trống 100% | không đọc được đơn ⇒ không có sao kê/thu nhập | #15 thêm policy SELECT qua `EXISTS order_items.designer_id` | security |
| 5.2 | designer | đọc `order_items` của mình | SQL `pg_policies order_items` → `vcube_order_items_admin_all`, `vcube_order_items_owner_read` ⇒ **0 designer** | FACT | trống | cùng 5.1 | cùng #15 (policy + view `designer_order_lines`) | security |
| 5.3 | DB | cột neo quyền đã có | `20260901_baseline_schema.sql:1146` `order_items.designer_id uuid` + comment `:1172-1173` | FACT | cột có sẵn, **chỉ thiếu policy** | không cần migration schema, chỉ RLS | — | — |

> **Đọc §5:** B-4 là việc **nhỏ nhất** trong danh sách: cột đã có, chỉ cần 1 policy + 1 view. Không cần đổi bảng.

---

## 6. P0-12 — onboarding xưởng

| # | Actor | Kỳ vọng | Bằng chứng | Loại | Gap | Impact | Fix | Owner |
|---|---|---|---|---|---|---|---|---|
| 6.1 | xưởng mới | có đường tự đăng ký bằng UI | `WorkshopOnboardingWizard.tsx:131` component **1425 dòng**, 4 bước + màn chờ duyệt (`:1331-1384`); mount ở `LabRoute.tsx:65` khi chưa có hồ sơ hoặc `verified_status='Pending'` | FACT | — | **UI onboarding ĐÃ CÓ** (board "chưa có signup/duyệt" là **sai một phần**) | chỉ bổ sung phần thiếu ở 6.4 | workshop |
| 6.2 | xưởng mới | lưu hồ sơ + Pending | `WorkshopOnboardingWizard.tsx:347` `saveWorkshopProfile(...)`, `:361` `verifiedStatus:'Pending'` khi tạo mới; `workshop/profiles.ts:81-129` upsert `workshop_profiles` | FACT | — | có writer thật | — | — |
| 6.3 | xưởng | không tự duyệt | `workshop/profiles.ts:105-107` `partner_id`/`verified_status` là cột đặc quyền (trigger chặn); SQL `pg_policies workshop_profiles` = owner insert/read/update + public_read + admin_all | FACT | — | tự nâng quyền bị chặn | — | — |
| 6.4 | xưởng/lab | accept/decline + SLA + reassign | grep `acceptJob\|declineJob\|acceptOrder` → **0 hàm**; chỉ có chuỗi lý do `queueRowModel.ts:82-88` và nút nhận việc theo nấc; phân xưởng vẫn admin tay `database.ts:454 assignOrderWorkshop` | FACT | không có state accept/decline, không `declined_reason`, không SLA/deadline, không reassign reason | xưởng không từ chối được; không đo SLA | C3-04: cột + RPC + UI (không phải onboarding) | workshop |

---

## 7. P0-13 — guest mua tệp số

| # | Actor | Kỳ vọng | Bằng chứng | Loại | Gap | Impact | Fix | Owner |
|---|---|---|---|---|---|---|---|---|
| 7.1 | buyer đã trả | cấp tệp theo đơn | `deliveryService.ts:105-127` `finalizeOrderDelivery` → RPC `finalize_digital_delivery`; `#14:577-579` revoke `anon`, grant **authenticated** | FACT | ACL **không cho anon** | — | — | — |
| 7.2 | guest (chưa login) | nhận tệp ngay sau trả | `CheckoutView.tsx:279` gọi `finalizeOrderDelivery(savedOrder.id, savedOrder.secureAccessToken)` cho **mọi** đơn có dòng số, kể cả guest; comment `:275-277` ghi rõ "khách vãng lai chưa có quyền `42501`" | FACT | code cố gọi nhưng ACL từ chối guest | guest mua file số **không tải được** cho tới khi tạo tài khoản | PO C-7 quyết: cấp bằng token hay buộc login-before-pay | po/security |
| 7.3 | guest | gắn đơn vào tài khoản | `deliveryService.ts:140-160` `claimGuestOrder` → RPC `claim_guest_order` (authenticated); UI `AccountView.tsx:270` + nhãn "Liên kết đơn khách" `:506` | FACT | yêu cầu **đã đăng nhập** | đường guest duy nhất = tạo tài khoản rồi claim | giữ; chỉ chặn nếu C-7 chọn token-download | po |
| 7.4 | buyer | thư viện tệp | `AssetLibraryView.tsx:58` dùng RPC `get_my_order_files` (authenticated-only, `#14:619-621`) | FACT | — | — | — | — |
| 7.5 | guest | tra cứu đơn không login | RPC `get_order_by_guest_token` (27 function) + `OrderTrackingView.tsx:96,223` buộc mã đơn + mã truy cập | FACT | chỉ đọc **hàng orders**, không cấp file | — | — | — |
| 7.6 | guest | E2E paid → claim → download | — | **NOT RUN** | chưa có probe JWT guest/claim/signed URL | không có bằng chứng runtime | W3 (B-9) | qa |

> **Đọc §7:** entitlement **đã có** (finalize + claim + library). Thiếu duy nhất là **quyết định C-7** và bằng chứng runtime — không phải code mới.

---

## 8. Bảng kết luận — mỗi blocker: đã có gì / thiếu gì / môi trường bằng chứng

| Blocker | Đã có (không làm lại) | Thiếu (việc thật của wave sau) | Môi trường bằng chứng |
|---|---|---|---|
| **B-2** server-priced | `orderGateway` 1 cửa + idempotency (`orderGateway.ts:166-204`); RPC `create_order_atomic` tồn tại + grant; legacy `saveOrder` | reprice server; bỏ đọc `total_amount`/`unit_price`/`line_total` từ client (`#14:191,248-249`; `database.ts:348,388,398`); cột `pricing_source`/`stage_policy_version`; forged-test | SOURCE + DEPLOYED-READ; **NOT RUN** forged checkout |
| **B-3** print bucket | luật cổng đúng + fail-closed (`printFileReadiness.ts`); draft đầy đủ (`print-files-storage-policy.draft.sql`) | bucket `print-files`; bảng `order_print_files`; verifier producer (hiện **0**); policy storage | SOURCE + DEPLOYED-READ; **NOT RUN** Storage object |
| **B-11** print resolver | trạng thái `catalog_unresolved` đã có trong luật | resolver `productId → tệp nguồn` (0 hàm, 0 bảng) + eligibility checkout | SOURCE + DEPLOYED-READ; **NOT RUN** |
| **B-7** owner overwrite | policy tồn tại (đúng path scheme) | tách cmd + chặn update/delete object đã bán | DEPLOYED-READ (qual) |
| **B-8** PII lab | row policy đã scoped theo `assigned_workshop_id` | column grant (đang full bảng cho `anon`+`authenticated`) | DEPLOYED-READ (`column_privileges`) |
| **B-10** buyer_read | `order_files` policy đúng (join `order_id` + `revoked_at`) | bỏ Storage policy so khớp `items::text` | DEPLOYED-READ (qual) |
| **B-4** designer orders | `order_items.designer_id` có sẵn | 1 policy SELECT + view sao kê (0 policy hiện tại) | DEPLOYED-READ (`pg_policies`) |
| **P0-12** onboarding xưởng | wizard 1425 dòng + Pending + admin duyệt + chặn tự nâng quyền | accept/decline + lý do + SLA + reassign | SOURCE + DEPLOYED-READ (policy) |
| **P0-13** guest digital | `finalize` + `claim_guest_order` + thư viện tệp | quyết định C-7 + E2E runtime | SOURCE + DEPLOYED-READ (ACL); **NOT RUN** |

### 8.1 Điều chỉnh so với W2-TASK-BOARD (để wave sau không làm sai)
1. `W2-TASK-BOARD.md:54` ghi P0-12 "chưa có signup/duyệt" — **sai một phần**: wizard + Pending + admin duyệt đã có (`WorkshopOnboardingWizard.tsx:131,347-361`). Thiếu là accept/decline/SLA.
2. `W2-TASK-BOARD.md:43` B-11 "10 call-site dùng `printFileReadiness`" — **đúng**, nhưng 10/10 **không** truyền verification và **không có producer nào** ⇒ đây là fail-closed vĩnh viễn, không phải "đang chờ dữ liệu".
3. `#14` **đã áp** (artifact 6/6 + `order_refunds` + `revoked_at`); không có `schema_migrations` ⇒ báo cáo phải ghi "đã áp theo artifact", không được ghi "theo ledger".

---

## 9. Danh sách NOT RUN (phải đo ở wave sau, không được suy ra)

| # | Việc | Cần môi trường | Ghi chú |
|---|---|---|---|
| N1 | forged `unit_price`/`payment_status='paid'` bị từ chối | local + W3 production | B-2 |
| N2 | upload/download object `print-files` + signed URL | Storage thật | B-3 |
| N3 | lab A không đọc đơn/file của lab B sau column-grant | JWT 2 lab | B-8 |
| N4 | designer A không đọc đơn của designer B; designer B đọc đúng đơn mình | JWT 2 designer | B-4 |
| N5 | xưởng từ chối job có lý do + reassign | local | P0-12 |
| N6 | guest paid → claim → download; guest không claim bị chặn | JWT guest + Storage | P0-13 |
| N7 | refund/revoke trên **production** | production | B-6/B-9 |
