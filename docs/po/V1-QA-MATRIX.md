<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=qa -->
# V1 — QA matrix: cổng tệp in private (theo dõi + phân tầng kiểm)

> **Phạm vi tài liệu:** chỉ là ma trận kiểm + trạng thái bằng chứng. Không thay đổi source,
> không migration, không ghi DB/Storage.
>
> **Base:** `bce9154` + patch V1-GATE + tích hợp **W-14** (QUEUE mobile card `<lg>`:
> `QueueMobileCards.tsx`, `queueRowModel.ts`) + **D-08** (form báo giá designer `w-28 sm:w-32` +
> `flex-wrap`) — working tree **chưa commit**, gồm `src/lib/printFileReadiness.ts`,
> `src/backend/supabase/orderStatus.ts`, sửa `workshop/{queue,shared,types}.ts`, `productionRules.ts`,
> `useProductionStore.ts`, `PrintJobDetail.tsx`, `QueueTab.tsx`, `Group5ProductionPanel.tsx`,
> `DesignerRequestsTab.tsx`.
>
> **Lượt đo mới nhất:** 2026-11-11, agent E, trên **bản tích hợp** — xem §12.
>
> **Kế hoạch test đối kháng (74 ID, 4 tầng):** `docs/po/V1-NEGATIVE-TEST-PLAN.md` — tham chiếu ở §14.
> Ma trận này giữ **nguyên trạng thái** đã ghi; plan mới **không** nâng bất kỳ dòng nào lên `PASS (runtime)`.
>
> **Nguồn luật:** `src/lib/printFileReadiness.ts` · `tests/unit/printFileReadiness.test.ts` ·
> `docs/po/V1-PRIVATE-PRINT-FILES.md` · `docs/po/GROUP-3-PRINT-FILE.md` ·
> `docs/security/print-files-storage-policy.draft.sql` · `scripts/gate-manifest.json`.

## 0. Cách đọc

### 0.1 Tầng kiểm

| Tầng | Nghĩa | Bằng chứng |
|---|---|---|
| **unit** | Test thuần cho luật `evaluatePrintFile*` | `npx tsx --test tests/unit/printFileReadiness.test.ts` |
| **browser mock** | Playwright + mock REST/Auth, dev server thật, **không** ghi DB | `/tmp/opencode/pwtest/printgate-test.mjs`, `/tmp/opencode/pwtest/printgate-admin-test.mjs` |
| **API live** | Gọi REST/RPC thật trên project Supabase (JWT từng vai trò) | Chưa có script; cần môi trường |
| **RLS live** | Đo `storage.objects`/`orders` bằng JWT thật (allow/deny theo vai trò) | Chưa có script; bucket `print-files` **chưa tồn tại** |

### 0.2 Trạng thái

| Nhãn | Nghĩa |
|---|---|
| `PASS (unit)` | 21/21 test `printFileReadiness` xanh, chạy lại 2026-11-11 |
| `PASS (browser mock)` | Script mock đã chạy 2026-11-11; **phải chạy lại sau khi B/C sửa UI** |
| `PASS (source)` | Suy từ đọc mã + call site; chưa có test tự động bảo vệ hồi quy |
| `PASS (fail-closed)` | Hành vi đúng (cổng đóng) **chỉ vì** chưa có dịch vụ xác minh; chưa chứng minh được đường mở |
| `NOT RUN` | Chưa có môi trường/fixture; ghi rõ lý do ở §7 |
| `NOT RUN (dự kiến FAIL)` | Thiếu môi trường **và** đọc mã cho thấy sẽ sai khi chạy |

> Quy ước: một dòng có thể ghi `PASS (unit); NOT RUN (runtime)` — luật đúng nhưng đường thật chưa đo.

### 0.3 Bằng chứng đã dùng trong lượt soạn tài liệu

- `npx tsx --test tests/unit/printFileReadiness.test.ts` → **21 pass / 0 fail** (2026-11-11, chạy lại bởi E).
- Browser mock: kết quả ghi ở `docs/po/GROUP-3-PRINT-FILE.md` §2 (2026-11-11) + ảnh
  `/tmp/opencode/printgate-{queue,admin,detail}-{390,768,1440}.png`.
- **Không** chạy RLS/API live, **không** đọc/ghi DB, **không** tạo signed URL trong lượt này.
- Toàn bộ dòng ghi "đã chạy" là bằng chứng **mock/source**, **không phải** `VERIFIED_RUNTIME`.

## 1. Nguồn tệp `custom_upload`

| ID | loại | fixture | kỳ vọng | tầng kiểm | trạng thái hiện tại | owner |
|---|---|---|---|---|---|---|
| CUS-01 | custom | `printFile: null` (đơn cũ/không có ref) | `state=missing`, `ready=false`, lý do "chưa có tệp in" | unit | PASS (unit) | F |
| CUS-02 | custom | `source=custom_upload`, `path=print/uid/draft/file.stl`, **không** verification | `state=unverified`, cổng đóng, lý do "chưa được máy chủ xác minh" | unit + browser mock | PASS (unit) · PASS (browser mock, `#VCUBE-2001`) | F / B-C |
| CUS-03 | custom | path sai scheme: `../../etc/passwd`, `print/a/b`, `print/a/b/c/d.stl`, `stl/...`, `/print/...`, `print\...`, chuỗi rỗng | `state=invalid`, không dùng path làm bằng chứng | unit | PASS (unit) | F |
| CUS-04 | custom | `path` hợp lệ + `verifiedAt='2026-11-11T09:00:00Z'` do client khai | `verifiedAt` **bị bỏ qua**; `unverified`, cổng đóng | unit + browser mock | PASS (unit) · PASS (browser mock) | F / B-C |
| CUS-05 | custom | Caller truyền `verification.verifiedPaths=[path]` **từ dữ liệu client/JSON đơn** | **Không** được mở; `PrintFileVerification` chỉ được tạo bởi code server | source (call-site audit) | PASS (source — mọi call site hiện gọi `evaluatePrintFileGate(items)` **không** verification); NOT RUN (chưa có test/gate chặn caller tương lai) | E + lead |
| CUS-06 | custom | `verification.verifiedPaths` chứa **đúng** path đã chuẩn hoá | `ready=true`, `state=ready`, reason `null` | unit (+ runtime khi có verify) | PASS (unit); **NOT RUN (runtime)** — chưa có dịch vụ verify nên không có verification thật | F / lead |
| CUS-07 | custom | `verification.verifiedPaths` chứa path **khác** path của dòng | Không mở cổng | unit | PASS (unit) | F |

## 2. Nguồn tệp `catalog_product`

| ID | loại | fixture | kỳ vọng | tầng kiểm | trạng thái hiện tại | owner |
|---|---|---|---|---|---|---|
| CAT-01 | catalog | chỉ `source=catalog_product`, `productId='prod-01'` | `state=catalog_unresolved`, cổng đóng (có productId **không** đủ) | unit + browser mock | PASS (unit) · PASS (browser mock, `#VCUBE-2002`) | F / B-C |
| CAT-02 | catalog | `productId` + `path` + `verifiedAt` tự khai | Vẫn đóng; không dùng path/verifiedAt | unit | PASS (unit) | F |
| CAT-03 | catalog | Caller truyền `verifiedCatalogProductIds` giả từ client/JSON | Không được mở; set này phải do server resolve | source | PASS (source — không call site nào truyền verification); NOT RUN (chưa có gate chặn hồi quy) | E + lead |
| CAT-04 | catalog | Server resolve `productId → file nguồn` tồn tại + quyền tải | `ready=true` cho dòng catalog | API live | **NOT RUN** — chưa có resolver/service | lead |
| CAT-05 | catalog | Product đổi asset / thiếu object / MIME lạ / `checksum` khác ref | Cổng đóng, lý do phân biệt "thiếu object" vs "chưa resolve" | API live | **NOT RUN** — `checksum` hiện **không** được so ở bất kỳ đâu | lead |
| CAT-06 | catalog | `productId='   '` (rỗng sau trim) | `state=invalid` | unit | PASS (unit) | F |

## 3. Loại dòng hàng (digital/mixed/nhiều dòng)

| ID | loại | fixture | kỳ vọng | tầng kiểm | trạng thái hiện tại | owner |
|---|---|---|---|---|---|---|
| ITM-01 | digital-only | 1 dòng `type='digital'`, `printFile=null` | `applicable=false`, `ready=true`, **không** chặn nấc in | unit + browser mock | PASS (unit) · PASS (browser mock, `#VCUBE-2003`) | F / B-C |
| ITM-02 | mixed | physical chưa verify + digital | Chỉ chấm dòng physical; đơn đóng; digital không bị tính là thiếu | unit | PASS (unit) | F |
| ITM-03 | nhiều item | 2 physical chưa verify | Đóng cả đơn, lý do nêu `2/2 dòng` | unit | PASS (unit) | F |
| ITM-04 | nhiều item | 1 physical verified + 1 physical thiếu | Đóng, lý do `1/2 dòng`, nêu đúng tên dòng đầu bị chặn | unit | PASS (unit, gián tiếp qua logic `blocked`); **thiếu fixture 1/2 chính xác** | F |
| ITM-05 | nhiều item | 3+ dòng, nhiều dòng lỗi khác loại (missing + invalid + catalog_unresolved) | Lý do đơn lấy dòng lỗi đầu, không che các dòng còn lại; `items` trả đủ | unit | NOT RUN (chưa có fixture) | F |
| ITM-06 | items rỗng | `items=[]` | `applicable=false`, `ready=false`, lý do "chưa lưu dòng hàng" (không được coi là đủ) | unit | PASS (unit) | F |
| ITM-07 | thiếu weight | dòng physical `weightGrams=null`, đơn chuyển `completed` | Không trừ kho im lặng / báo thiếu dữ liệu; không hoàn tất giả | API live | **NOT RUN** — chưa có ledger trừ kho idempotent (GROUP-3 §3.5) | lead / PO |

## 4. Nấc 0–7, trạng thái terminal, thanh toán

Luật khoá nấc: `blocksEnteringPrinting(currentStage, targetStage, gate)` — `null` coi là `0`;
chỉ chặn **bước vào** `target >= 3` khi `current < 3` và gate đóng.

| ID | loại | fixture | kỳ vọng | tầng kiểm | trạng thái hiện tại | owner |
|---|---|---|---|---|---|---|
| STG-01 | nấc 0→1 | cổng đóng, target 1 | **Không** chặn (Nhận việc để kiểm hồ sơ vẫn được) | unit + browser mock | PASS (unit) · PASS (browser mock — nút "Nhận việc" bật ở 390/768; PATCH duy nhất là `status_stage_index:1`) | F / B-C |
| STG-02 | nấc 1→2 | cổng đóng, target 2 | Không chặn | unit (gián tiếp: `target<3`) | PASS (unit) | F |
| STG-03 | nấc 2→3 | cổng đóng, target 3 | **Chặn**, lý do "Chưa xác minh được tệp in…" | unit + browser mock | PASS (unit) · PASS (browser mock: lab nấc 4 khóa **cả 390/768**, admin "Tiếp" khóa, **0 PATCH** `status_stage_index>=3`) | F / B-C |
| STG-04 | nấc 3→4 | gate đóng nhưng đơn đã ở nấc 3 | Không áp lại cổng "bước vào" | unit (case 4→5) | PASS (unit, gián tiếp) | F |
| STG-05 | nấc 3→6 | current 3, target 6 | Không chặn bởi cổng tệp (đã trong sản xuất) | unit | NOT RUN (chưa có fixture 3→6/3→7) | F |
| STG-06 | nấc 6/7 | current 6, target 7 (giao) | Chỉ phụ thuộc `canMarkDelivered`/terminal, không phụ thuộc tệp | browser mock | NOT RUN (mock chỉ có nấc 0/2) | B-C |
| STG-07 | stage `null` | `status_stage_index=null` | UI hiện "Nấc: —", không mặc định nấc 4; cổng coi current=0 | browser mock | NOT RUN (chưa có fixture null) | B-C |
| STG-08 | completed | `status='completed'` | Không cho tiến/lùi; cổng tệp không mở lại đường ghi | unit + browser mock | NOT RUN (không có test `productionRules`/fixture terminal) | F / B-C |
| STG-09 | cancelled | `status='cancelled'`, đơn được gán | Không tiến nấc; xưởng **mất** quyền đọc object theo draft policy | RLS live | **NOT RUN** — bucket chưa có | lead |
| PAY-01 | COD | `payment_status='cod'`, chưa thu tiền | Được nhận việc/bắt đầu theo giả định tạm (PO chưa chốt); cổng tệp vẫn độc lập | browser mock | PASS (browser mock — nhận việc bật); **NOT RUN (bắt đầu in)** | B-C / PO |
| PAY-02 | VietQR paid | `payment_status='paid'` | Được tiến nấc (nếu cổng tệp mở) | browser mock + unit | NOT RUN (mock chỉ có COD; `canStartProduction` chưa có test) | F / B-C |
| PAY-03 | VietQR unpaid | `payment_status in ('unpaid','awaiting_payment')` | Chặn tiến nấc, lý do "chưa đối soát" | browser mock + unit | NOT RUN (source có guard `stageMoveOf`/`QueueTab.paidReady`; chưa đo) | F / B-C |
| PAY-04 | COD/VietQR + cổng tệp | paid **và** tệp chưa verify | **Luôn** đóng ở 2→3 (điều kiện tệp độc lập, không bị thanh toán "đè") | unit + browser mock | PASS (unit `blocksEnteringPrinting` + mock COD vẫn khóa nấc in) | F / B-C |

## 5. Vai trò (RLS/Storage live)

Chưa áp `docs/security/print-files-storage-policy.draft.sql`; **không** có bucket `print-files`.
Toàn bộ nhóm này là `NOT RUN (RLS live)` trừ khi ghi khác.

| ID | loại | fixture | kỳ vọng | tầng kiểm | trạng thái hiện tại | owner |
|---|---|---|---|---|---|---|
| ROL-01 | anon/guest | không JWT | Không upload/select/delete; guest catalog checkout vẫn được (không cần file) | RLS live | **NOT RUN** (draft: không policy anon — đúng ý đồ) | lead |
| ROL-02 | owner customer | JWT chủ đơn, path `print/<uid>/...` | Upload/select/delete đúng prefix của mình | RLS live | **NOT RUN** | lead |
| ROL-03 | other customer | JWT khách khác, path của owner | 0 dòng/403 | RLS live | **NOT RUN** | lead |
| ROL-04 | assigned lab | JWT lab có `assigned_workshop_id` khớp dòng `order_print_files` đã `verified_at` | `createSignedUrl(path,300)` thành công, mở đúng object | RLS live + API live | **NOT RUN** | lead |
| ROL-05 | other lab | JWT lab không được gán | 0 dòng/403, không tạo được signed URL | RLS live + API live | **NOT RUN** · **blocked by P0-3** (`is_admin_or_lab()` trong `order_files` + `cad-files` không scope `assigned_workshop_id`) | lead |
| ROL-06 | admin | JWT `role=admin` | Select toàn bucket để hỗ trợ; UI dùng **cùng** cổng tệp; không upload hộ khách | RLS live + browser mock | NOT RUN (RLS) · PASS (browser mock — admin "Tiếp" 2→3 khóa) | lead / B-C |
| ROL-07 | path tampered | path hợp lệ nhưng **không** có trong `order_print_files` của đơn được gán | Deny (draft dùng `order_print_files`, không dùng `orders.items`) | RLS live | **NOT RUN** | lead |
| ROL-08 | object deleted | ref còn trong `items`, object đã xoá | Verify fail, cổng đóng lại; không có "ready" cache | API live | **NOT RUN** | lead |
| ROL-09 | order reassigned | đổi `assigned_workshop_id` sau khi lab cũ đã lấy signed URL | Lab cũ 403 ngay; **URL đã cấp sống tới hết TTL 300s** (quyết định PO) | RLS live + API live | **NOT RUN** | lead / PO |
| ROL-10 | owner delete khi đang in | owner xoá object của đơn `processing/printing` | Draft 2026-11-11 đã chặn delete khi đơn active; cần test runtime + chốt retention | RLS live | **NOT RUN** — rủi ro đã ghi ở draft §review (3) | lead / PO |

## 6. Đường ghi trực tiếp / đối kháng

| ID | loại | fixture | kỳ vọng | tầng kiểm | trạng thái hiện tại | owner |
|---|---|---|---|---|---|---|
| API-01 | PATCH trực tiếp | lab được gán gọi REST `PATCH /rest/v1/orders?id=…` body `{status_stage_index:3}` khi tệp chưa verify | **Bị chặn** (4xx/không đổi) | API live | **NOT RUN (dự kiến FAIL)** — RLS `vcube_orders_workshop_update_progress` + trigger #3 cho phép đúng 4 cột `status,status_stage_index,layer_progress,updated_at`; **không có trigger/RPC cổng tệp** · **blocked by P0-1** | lead |
| API-02 | PATCH trực tiếp | admin gọi REST PATCH nấc 3 | Bị chặn hoặc phải qua service có cổng | API live | **NOT RUN (dự kiến FAIL)** — policy admin-all, không cổng DB · **blocked by P0-1** | lead |
| API-03 | leo thang dữ liệu | lab PATCH `items`/`total_amount`/`payment_status` để tự gắn `printFile`/đổi tiền | 42501 | API live | **NOT RUN** — trigger `fn_protect_order_privileged_columns` có trong migration #3 (chưa đo live) | lead |
| API-04 | concurrent | 2 phiên cùng đọc nấc 2, cùng PATCH 3 (khi cổng mở) | Một lần thắng; lần còn lại 409/không nhân đôi hiệu ứng kho | API live | **NOT RUN** — không có version/`If-Match`; last-write-wins | lead |
| API-05 | signed URL hết hạn | URL TTL 300s, mở sau 6 phút | 400/403; UI báo lỗi rõ, không lặp vô hạn, không lưu URL | API live | **NOT RUN** — chưa có endpoint cấp URL | lead |
| API-06 | reassign giữa chừng | đổi xưởng khi đơn đang nấc 2 | Lab mới thấy cổng đóng (chưa verify); lab cũ không còn quyền | API live | **NOT RUN** | lead |
| API-07 | object swap | thay object cùng path (checksum khác ref) | Verify fail/đóng cổng | API live | **NOT RUN** — `checksum` chưa được so | lead |
| API-08 | guest insert | anon `POST /orders` với `items[].printFile` tự bịa | Đơn tạo được (guest checkout) nhưng **không** mở cổng in | API live + unit | PASS (unit — luật bỏ qua field client); **NOT RUN (API live)** · **blocked by P0-2** (anon tự đặt `status`/stage/assignment) | F / lead |
| API-09 | thiếu weight | dòng `weightGrams=null` ở bước completed | Không trừ kho/không báo sai; lý do rõ | API live | **NOT RUN** (xem ITM-07) | lead / PO |

## 7. UI / trình duyệt

| ID | loại | fixture | kỳ vọng | tầng kiểm | trạng thái hiện tại | owner |
|---|---|---|---|---|---|---|
| UI-01 | responsive lab | `/lab/queue` @ 390/768/1440 | 0 tràn ngang, 0 `pageerror`, 0 console error | browser mock | PASS (browser mock 2026-11-11, **chạy lại sau tích hợp W-14/D-08**: 12/12 check; 390/768/1440 sạch) | B-C |
| UI-02 | responsive admin | `/admin/queue` @ 390/768/1440 | Như trên | browser mock | PASS (browser mock 2026-11-11, chạy lại sau tích hợp: 5/5 check; 3 width sạch) | B-C |
| UI-03 | khóa nấc @ mobile | 390/768: bấm nấc 4 của đơn custom | Nút disabled; không PATCH | browser mock | PASS (browser mock 2026-11-11 — W-14: nấc 4 `disabled` + title nêu lý do ở **cả 390 và 768**, bấm force 0 PATCH) | B-C |
| UI-04 | loading | REST `orders` trễ 2–5s | Skeleton/đang tải; không hiện "0 đơn" giả | browser mock | **NOT RUN** (mock vẫn trả tức thì — chưa có fixture delay 2–5s) | B-C |
| UI-05 | empty | `orders=[]` | Empty state trung thực, không số liệu bịa | browser mock | **NOT RUN** (mock luôn có 3 đơn; chưa có fixture `orders=[]`) | B-C |
| UI-06 | network error | REST 500/timeout | Báo lỗi rõ + thử lại; không rơi về dữ liệu giả | browser mock | **NOT RUN** (chưa mock lỗi **đọc** `orders`; D-08 chỉ đo write-500 ở `/designer/requests`) | B-C |
| UI-07 | nhận việc vs bắt đầu in | cổng đóng | "Nhận việc" bật; nấc ≥3 khóa; title nêu lý do | browser mock | PASS (browser mock: lab 12/12 + admin 5/5; title đúng lý do custom/catalog; có cả 390/768) | B-C |
| UI-08 | phiếu việc | mở "Chi tiết" đơn custom/catalog | Cổng đóng + trạng thái từng dòng + câu "nhận việc để kiểm hồ sơ… không được bắt đầu in" | browser mock | PASS (browser mock — detail inline không modal ở 390/768; lý do custom/catalog đúng) | B-C |
| UI-09 | rò rỉ secret | DOM/ảnh 390/768/1440 | Không có `token=`, `X-Amz-`, `sb_secret_`, signed URL | browser mock | PASS (browser mock — quét DOM + thuộc tính ảnh/liên kết (src, srcset, href) ở 390/768/1440: **0 hit** `token=`/`X-Amz-`/`sb_secret_`/`print-files`/`storage/v1/object/sign`; ảnh mới cùng lượt); **NOT RUN (signed URL thật)** vì chưa có dịch vụ verify | E / B-C |
| UI-10 | nhãn nấc | admin Kanban nấc 0–7 | Không lệch nhãn giữa lab/admin/khách | browser mock | NOT RUN (GROUP-3 §3 mục 3: nhãn **chưa chốt canonical**; mock không so 3 bề mặt) | B-C / PO |

## 8. Tổng hợp NOT RUN (và vì sao)

| # | Nhóm | Lý do chặn | Cần gì để chạy |
|---:|---|---|---|
| 1 | CUS-06, CAT-04, CAT-05, ROL-08, API-07 | Chưa có dịch vụ verify object/quyền (`storage.list`/`createSignedUrl`) | V1a upload + endpoint verify; bucket private |
| 2 | ROL-01…ROL-10 | Chưa áp draft policy, bucket `print-files` chưa tồn tại | Owner duyệt SQL + môi trường Supabase test |
| 3 | API-01…API-06, API-09 | Chưa có script API live; còn thiếu RPC/trigger cổng tệp | Migration RPC/trigger + JWT 5 vai trò |
| 4 | CAT-04/05, API-03, API-04 | Cần dữ liệu/asset thật và quyền ghi test | Seed test project (không phải production) |
| 5 | UI-04, UI-05, UI-06, UI-10 | Script mock chưa có fixture delay/empty/lỗi-**đọc** `orders`, chưa so nhãn 3 bề mặt (UI-03 và quét UI-09 **đã có** bằng chứng 2026-11-11) | Thêm fixture vào script mock; PO chốt nhãn canonical |
| 6 | STG-05…STG-09, PAY-02/03 | Thiếu fixture nấc 3/6/7, terminal, `paid`/`unpaid` | Thêm fixture vào script mock / unit (F) |

**Không** dòng nào ở trên được coi là "đã kiểm runtime". Mọi `NOT RUN` phải giữ nguyên nhãn cho tới khi có bằng chứng.

## 9. Hợp lệ fail-closed vs. lỗi thật

### 9.1 Fail-closed hợp lệ (đúng chủ đích, không phải bug)

- `evaluatePrintFileGate(items)` được gọi **không** truyền `verification` ở **mọi** call site production
  (`QueueTab`, `PrintJobDetail`, `useProductionStore.printFileGateFields`, `workshop/queue.updateMyOrderProgress`,
  `supabase/orderStatus.updateOrderStatus`). Vì vậy **mọi đơn physical** đang bị chặn ở 2→3.
- Đây là hành vi đã ghi ở `V1-PRIVATE-PRINT-FILES.md` §2.1 và `GROUP-3-PRINT-FILE.md` §2: chưa có
  dịch vụ Storage/verify ⇒ chỉ được "Nhận việc để kiểm hồ sơ".
- Hệ quả chấp nhận: chưa thể PASS "happy path mở cổng". Muốn PASS phải có verify thật (CUS-06/CAT-04).

### 9.2 Không được biện minh bằng fail-closed (lỗ hổng/thiếu)

| # | Vấn đề | Bằng chứng | Mức |
|---:|---|---|---|
| R1 | **Direct REST PATCH `status_stage_index=3`** bỏ qua UI + service (lab được gán hoặc admin) | RLS + trigger #3 chỉ allow-list 4 cột, **không** kiểm tệp | P0 trước đơn thật |
| R2 | `PrintFileVerification` là **đầu vào tin cậy**; không có gate nào chặn caller suy nó từ `orders.items`/client | `src/lib/printFileReadiness.ts` không kiểm nguồn verification | P1 (thêm check/grep + review) |
| R3 | Guest/khách có thể insert `items[].printFile` bịa lúc tạo đơn | luật bỏ qua field client ⇒ an toàn **hiện tại**, nhưng verify tương lai **không được** đọc từ JSON | P1 (ràng buộc thiết kế) |
| R4 | Owner được xoá object khi đơn đang in (draft policy review #3) | `print-files-storage-policy.draft.sql` | P1 (PO chốt) |
| R5 | Signed URL đã cấp vẫn sống tới 300s sau khi reassign/huỷ | TTL, không revoke | P2 |
| R6 | Không có version/`If-Match` khi ghi nấc | last-write-wins | P2 |
| R7 | `checksum` không được so ⇒ asset swap không phát hiện | `PrintFileRef.checksum` chỉ map/lưu | P2 (khi có verify) |
| R8 | Thiếu `weightGrams` không có đường báo/ledger trừ kho idempotent | GROUP-3 §3.5 | P2 (V2) |
| R9 | Admin PATCH trực tiếp cũng không bị cổng DB chặn | policy admin-all | P1 (cùng R1) |

## 10. Checklist regression **sau khi B/C xong** (bắt buộc trước khi báo hoàn tất)

Chạy tại repo root; ghi lại output từng bước, **không** commit/push.

1. `npm run lint` → 0 lỗi TypeScript.
2. `npm run test:unit` → toàn bộ pass; **≥ 21** test `printFileReadiness` (F có thể thêm file mới — không trùng).
3. `npm run build` → PASS.
4. `npm run check` → không hồi quy baseline (`scripts/gate-manifest.json`); nếu `verify-rls`/`inspect-db`
   bị bỏ qua vì Supabase paused/DNS thì **ghi rõ** trong báo cáo.
5. Browser mock (dev server thật, mock REST/Auth):
   ```bash
   BASE=http://localhost:3000 node /tmp/opencode/pwtest/printgate-test.mjs
   BASE=http://localhost:3000 node /tmp/opencode/pwtest/printgate-admin-test.mjs
   ```
   Điều kiện đạt: `checks` toàn `ok`, `pageErrors=[]`, `consoleErrors=[]`,
   `overflow` ok ở 390/768/1440, `patches` **không** có `status_stage_index >= 3`.
   (Script mặc định `BASE=http://localhost:3001` — nhớ override nếu dev server ở 3000.)
6. **Kiểm 2→3 vẫn khóa sau B/C**:
   - Lab: nút `Đặt nấc 4/8` của đơn custom + catalog `disabled`; title nêu "chưa được máy chủ xác minh" / "catalog".
   - Admin: nút "Tiếp" của đơn nấc 2 `disabled`; bấm force **không** sinh PATCH.
   - "Nhận việc" vẫn bấm được (tách khỏi bắt đầu in).
7. Chụp lại ảnh 390/768/1440; quét chuỗi `token=`, `X-Amz-`, `sb_secret_`, `print-files` trong DOM/ảnh.
8. Rà call site (chặn R2): `grep -rnE "verifiedPaths|verifiedCatalogProductIds" src` — chỉ được xuất hiện
   trong `src/lib/printFileReadiness.ts` + service verify tương lai do server sở hữu; **không** trong component/JSON mapper.
9. Xác nhận `git diff --stat` không có thay đổi source ngoài phạm vi B/C + patch V1-GATE (E chỉ sửa file docs này).

## 11. Việc cần owner quyết (chặn PASS runtime)

1. Duyệt/áp draft policy `print-files` (bucket private, MIME, 500MB) + policy owner/assigned-lab/admin.
2. Chọn dịch vụ verify: `list`/`createSignedUrl` phía server; đầu ra là `PrintFileVerification` **chỉ** từ server.
3. Resolver catalog (`productId → file nguồn`) + so `checksum`.
4. RPC/trigger cổng tệp trên `orders` (đóng R1/R9) — nếu không, mọi kết quả UI chỉ là "khuyến cáo".
5. Chốt COD in trước thu + quyền owner xoá file khi đơn active + TTL signed URL sau reassign.

## 12. Evidence tích hợp 2026-11-11 (agent E — QA độc lập)

**Bản đo:** working tree `main` **chưa commit**, gồm patch V1-GATE + **W-14 (C)** + **D-08 (B)**.
**Không** ghi DB/Storage, **không** migration, **không** commit. Dev server riêng cổng `3030`
(`npx vite --port 3030 --strictPort`), sau đo đã tắt (`pkill -f "[v]ite --port 3030"`; `pgrep` = rỗng).

### 12.1 Gate tĩnh

| Gate | Lệnh | Kết quả thật | Kết luận |
|---|---|---|---|
| Typecheck | `npm run lint` | `tsc --noEmit`, exit 0 | **PASS** |
| Unit | `npm run test:unit` | **224 pass / 0 fail**, 69 suite (~4,99s) | **PASS** |
| Build | `npm run build` | `vite build` xong 9,47s; `index-hPzKck4i.js` 751,61 kB / gzip 205,18 kB; 9 route lazy | **PASS** |
| Gate tổng | `npm run check` | **24/24 gate OK**; 18 gate so baseline không tệ hơn; `guard-any-budget` 162 vi phạm = đúng baseline; `verify-rls` + `inspect-db` chạy được (Supabase sống) | **PASS** |

### 12.2 Browser mock (Supabase REST/Auth mock — **không** DB thật)

| Script | Lệnh | Kết quả thật |
|---|---|---|
| Lab print gate | `BASE=http://localhost:3030 node /tmp/opencode/pwtest/printgate-test.mjs` | **12/12 check ok**; `pageErrors=[]`; `consoleErrors=[]`; overflow ok **390/768/1440**; `patches=[]` (0 PATCH) |
| Admin print gate | `BASE=http://localhost:3030 node /tmp/opencode/pwtest/printgate-admin-test.mjs` | **5/5 check ok**; 0 pageerror/console error; overflow ok 3 width; `patches=[]`; title "Tiếp" nêu đúng lý do catalog |
| W-14 QUEUE mobile | `BASE=http://localhost:3030 node /tmp/opencode/pwtest/w14-test.mjs` | **18/18 check ok**; 0 pageerror/console error; overflow ok 1440/390/768/1440-after; card 3 cột hiện `<lg`, DataTable ẩn; nấc 4 `disabled` ở 390/768; `patches` chỉ `{status_stage_index:1}` (Nhận việc) — **không** ≥3 |
| D-08 designer quote | `BASE=http://localhost:3030 WIDTHS=390,768 node /tmp/opencode/pwtest/d08-designer-quote.mjs` | **37/37 mỗi width (390 & 768)**, `failed=[]`; overflow ok cả `initial`+`after`; ô giá `inputWidthCss` 112px (390) / 128px (768); `pageErrors=[]`; `consoleErrors` = **2 × HTTP 500 do mock write-500 cố ý** (kịch bản kiểm "không báo gửi thành công"); RC=0 |
| UI-09 secret scan | `BASE=http://localhost:3030 node /tmp/opencode/pwtest/e-ui09-scan.mjs` | `/lab/queue` 3 width: DOM+thuộc tính ảnh/liên kết (src, srcset, href) render đủ đơn, **0 hit** `token=`/`X-Amz-`/`sb_secret_`/`print-files`/`storage/v1/object/sign`/`service_role`; 0 pageerror |

**Ảnh (mới trong lượt này, `/tmp/opencode/`):**

- `printgate-queue-{390,768,1440}.png`, `printgate-detail-1440.png`
- `printgate-admin-{390,768,1440}.png`
- `w14-queue-{390,768,1440}.png`, `w14-queue-1440-after.png`, `w14-kanban-1440.png`, `w14-before-390-table.png`
- `d08-requests-{390,768}-{initial,quoted,final}.png`, `d08-requests-390-full.png`
  (`d08-requests-1440-*` là lượt trước 06:18, **không** thuộc lượt `WIDTHS=390,768` này)

### 12.3 Kiểm tra phụ trợ

- `grep -rnE "verifiedPaths|verifiedCatalogProductIds" src tests docs` → chỉ có trong
  `src/lib/printFileReadiness.ts` (định nghĩa), `tests/unit/printFileReadiness.test.ts` (fixture) và docs.
  **Không** xuất hiện trong component / parser JSON / mapper ⇒ R2/CUS-05/CAT-03 vẫn giữ.
- Không file source nào bị E sửa: E chỉ ghi `docs/po/V1-QA-MATRIX.md` (+ script tạm
  `/tmp/opencode/pwtest/e-ui09-scan.mjs` ngoài repo). `git status` trước/sau trùng nhau.

### 12.4 Cảnh báo flake / giới hạn

1. `printgate-test`, `printgate-admin-test`, `w14-test` dùng `waitForTimeout(3500)` cố định sau
   `goto` ⇒ máy chậm/CI tải cao có thể flake; lượt này pass nhưng **không** phải wait theo điều kiện.
2. D-08 có **console 500 cố ý** (mock write-500) — **không** phải lỗi sản phẩm; chỉ `pageerror` phải = 0.
3. Toàn bộ §12 là **browser mock**: không object/bucket/RLS/đơn thật. **Không** dòng nào đổi thành
   `VERIFIED_RUNTIME`; FAIL-closed 2→3 vẫn là hành vi cố ý (xem §9.1).
4. `UI-04/05/06/10` vẫn **NOT RUN** vì script chưa có fixture tương ứng (xem §8 dòng 5).

## 13. Sau review J — fix P1-1/P1-5/P2-3 (2026-11-11, Lead)

Review J (`INTEGRATED_CODE` có điều kiện) nêu 2 lỗi hành vi trong source; đã sửa một pass:

| Finding | Sửa | Bằng chứng |
|---|---|---|
| **P1-5** `PrintJobDetail` báo "cổng đang đóng/không được bắt đầu in" cho cả đơn đã ở nấc 5–7 | thêm `printFileGateAppliesTo(stage)`; chỉ hiện cảnh báo khi chưa vào sản xuất; đơn đã vào in hiện ghi chú trung tính | unit `productionRules.test.ts`; browser mock lab thêm đơn nấc 5: không còn text "cổng sản xuất đang đóng", có "đã qua bước vào sản xuất" |
| **P1-1** "Lưu %" đơn chưa có nấc ghi nấc 4 mặc định (bị cổng chặn sai lý do / nhảy nấc khi có verifier) | `canSaveLayerProgress(stage)` + chặn với thông báo rõ, không ghi nấc | 12 unit test mới `tests/unit/productionRules.test.ts` |
| **P2-3** biên nấc in lặp + hardcode `3` ở UI | `queueRowModel`/`WorkshopSettingsView` dùng `printFileGateAppliesTo` + `PRINTING_STAGE_INDEX`; `blocksEnteringPrinting` dùng chung helper | unit: `blocksEnteringPrinting` 2→3 chặn, 3→4 không, digital/empty đúng |
| **P2-1** comment `<md` sai so với code `<lg` | sửa comment `QueueMobileCards` | source |

Re-run sau fix (dev server 3040, mock Supabase):

- `npm run lint` PASS · `npm run test:unit` **236/236** (thêm 12) · `npm run check` **24/24**.
- Lab **14/14** (thêm 2 check nấc 5), admin **5/5**, W-14 **18/18**, D-08 **37/37 × 390/768**; 0 pageerror; 0 tràn; **0 PATCH `status_stage_index>=3`**.

Vẫn **NOT RUN**: verify service/object, bucket `print-files`, RLS live, direct API. P0-1/P0-2 (DB chưa chặn PATCH/INSERT trực tiếp) và P0-3 (lab đọc `order_files`/`cad-files` toàn bộ) chưa sửa — cần migration/owner, xem `SEC-GATE-AUDIT-2026-11-11.md`.

## 14. Tham chiếu kế hoạch test đối kháng + `blocked by` P0-1/2/3 (2026-11-11)

Kế hoạch chi tiết: **`docs/po/V1-NEGATIVE-TEST-PLAN.md`** — **74 test ID**, 4 tầng:
**API-live 25 · Storage-live 24 · local-DB 15 · browser-mock 10**. Mỗi ID có fixture tổng hợp,
truy vấn **chỉ đọc** (`pg_policies`/`pg_trigger`/`pg_proc`/`storage.*`/đếm hàng có `rollback`),
kỳ vọng allow/deny, điều kiện unblock `U1–U8`, owner.

> **Trạng thái trong file này KHÔNG đổi.** Plan mới chỉ là kế hoạch; **không** nâng dòng nào lên
> `PASS (runtime)`. Các dòng đã `PASS (unit)`/`PASS (browser mock)` giữ nguyên nhãn và ngày đo.

### 14.1 Ánh xạ P0 → test ID mới → dòng trong ma trận

| P0 | Nội dung | Test ID trong plan | Dòng ma trận liên quan | `blocked by` (điều kiện) |
|---|---|---|---|---|
| **P0-1** | Lab được gán (và admin) PATCH thẳng `status_stage_index=3`; DB không có cổng tệp/state machine | `LAB-01`, `LAB-05`, `LAB-07`, `LAB-08`, `LAB-09`, `LAB-11`, `STG-04`, `STG-07`, `STG-09` | API-01, API-02, STG-03 (API live) | **U4** — `docs/security/order-status-enforcement.draft.sql` (Phase 1+2: `advance_order_stage` + trigger/revoke) **chưa áp** + PO chốt admin override có audit |
| **P0-2** | Anon INSERT đơn tự đặt `status`/`status_stage_index`/`assigned_workshop_id`/`items` | `ANON-01`, `ANON-02`, `ANON-03`, `ANON-09` (**ANON-04 guest hợp lệ phải PASS**) | API-08, ROL-01 | **U4** — `create_order_atomic` **đã deploy** (body sanitize) nhưng **INSERT trực tiếp vẫn mở**; cần revoke INSERT / siết `WITH CHECK` + chuyển checkout sang RPC |
| **P0-3** | `order_files` + `cad-files` mở cho **mọi** lab qua `is_admin_or_lab()`; draft `print-files` dùng `order_print_files` nhưng dòng catalog chưa có link/nguồn | `FILE-01`…`FILE-04`, `FILE-15`…`FILE-18`, `LAB-10`, `CAT-06` | ROL-04, ROL-05, ROL-06 (nhánh lab), CAT-04 | **U2 + migration** scope `order_files`/`cad-files` theo `assigned_workshop_id` (**draft `print-files` không sửa 2 chỗ này**); **U3** cho `print-files` (draft harden 2026-11-11, **chưa áp**) |

### 14.2 Ghi chú “blocked by” đã thêm vào bảng cũ

| Dòng ma trận | Ghi chú thêm |
|---|---|
| API-01 | `blocked by P0-1` (PATCH 2→3 không cổng DB) |
| API-02 | `blocked by P0-1` (admin-all không cổng DB) |
| API-08 | `blocked by P0-2` (anon tự đặt stage/assignment khi insert) |
| ROL-05 | `blocked by P0-3` (`is_admin_or_lab()` không scope đơn được gán) |

### 14.3 Việc **không** được suy diễn từ plan mới

1. Không có test nào đã chạy trong lượt viết plan — tất cả `NOT RUN`/`BLOCKED`/`SOURCE-ONLY`.
2. `PASS (unit)` và `PASS (browser mock)` **không** chứng minh chống direct API/RLS.
3. “Guest checkout hợp lệ vẫn PASS” là **regression guard** của U4, không phải bằng chứng hiện tại.
4. Chưa có bucket `print-files`, chưa áp draft, chưa có verifier/resolver ⇒ mọi kỳ vọng mở cổng
   (CUS-06, CAT-04, ROL-04, FILE-05/15) vẫn **NOT RUN**.

> **Cập nhật 2026-11-11 (sau ARCH-FILE):** draft `print-files` đã được viết lại
> (`docs/security/print-files-storage-policy.draft.sql`): bucket `print-files`, bảng server-written
> `order_print_files`, owner **không** có UPDATE, chặn delete khi đơn active, lab scope theo đơn,
> MIME theo đuôi thật, size đề xuất 250 MiB. Các mô tả cũ "500 MB / policy khớp `orders.items`"
> trong tài liệu này chỉ còn giá trị lịch sử; xem `V1-FILE-ACCESS-MATRIX.md` và
> `V1-NEGATIVE-TEST-PLAN.md` cho trạng thái hiện hành.

## 15. Sau review J2 — sửa draft + smoke lại (2026-11-11)

J2 (read-only) kết luận `INTEGRATED_CODE` đạt cho UX, nhưng gói draft **chưa sẵn sàng** vì 3 P1.
Đã sửa trong draft (chưa áp DB):

| Finding | Sửa |
|---|---|
| **J2-01** hai bảng proof song song | Chốt **một** nguồn `order_print_files` (file-policy draft); bỏ bảng `order_print_file_proofs` khỏi order draft; gate đọc `order_print_files`; ghi rõ thứ tự áp file-policy §2 trước gate |
| **J2-02** gate so `fileVersion` không có trong contract | Gate so `item_id + verified_at + storage_path|product_id`; bỏ `file_version`; dùng `object_version/checksum` server-side |
| **J2-03** grandfather bypass `stage_policy_version` | Draft J2 từng đề xuất chặn `stage_policy_version <> 2`/`pricing_source`; bản áp thực tế `fn_orders_insert_guard` (#16) chỉ chặn `payment_status='paid'` hoặc `status_stage_index>0` trên INSERT trực tiếp — **không** kiểm `pricing_source`/`stage_policy_version` |
| J2-04 helper definer lộ EXECUTE | `revoke ... from public, anon, authenticated` cho `order_payment_gate_open`, `order_print_gate_open`, `order_stage_to_status`, `order_sanitize_item` |
| J2-12 phiếu việc không hiện tên tệp | `PrintJobDetail` hiện dòng "Tham chiếu tệp (chưa xác minh)" cho name/path/productId |
| J2-13/14/15/16 | sửa wording grant anon (RLS 0 dòng, không phải 42501), ROL-04/07 dùng `order_print_files`, comment breakpoint `<lg`, số unit 236 |

Smoke lại: `a8-sql-syntax-check` PASS 2 draft; `npm run check` 24/24; browser lab 14/14, W-14 P2 22/22, 0 pageerror.
**Chưa áp DB, chưa có runtime.** J2-05/06/07/08/09/10/11 (ledger claim sớm, replay trước ownership, idempotency chung, cờ chết, owner xoá trước link, lab tải trước paid, admin insert) → defer, ghi trong báo cáo vòng.

## 16. Tiếp sau J2 — admin inline reason + defer list (2026-11-11)

- **Admin Kanban (P2-8):** card hiện lý do khoá **trực tiếp** (không cần hover) khi `next.ok=false`; browser mock xác nhận visible tại 390/768/1440, 0 pageerror, 0 tràn, 0 PATCH ≥3.
- `STATUS_BY_STAGE` chuyển từ `Group5ProductionPanel` sang `useProductionStore` để giữ `guard-max-lines` khi thêm dòng lý do; mapping không đổi.
- **J2-12:** `PrintJobDetail` hiện “Tham chiếu tệp (chưa xác minh)” cho name/path/productId — xưởng kiểm hồ sơ được dù chưa verify.
- **Defer (P2, cần DB owner/F):** J2-05 claim kho trước completed, J2-06 replay trước ownership, J2-07 idempotency dùng chung advance/complete, J2-08 cờ `require_paid_before_print` chết, J2-09 owner xoá trước khi link, J2-10 lab tải trước paid, J2-11 admin insert chưa chặt prefix.

## 17. Sau J3 — sửa P1 draft (2026-11-11)

| Finding | Sửa |
|---|---|
| **J3-01** gate đếm dòng thay vì item | `order_print_gate_open` dùng `NOT EXISTS` cho từng item cần in; item có nhiều file không "bù" cho item thiếu proof |
| **J3-02** terminal exemption trong trigger | bỏ miễn trừ `completed/cancelled` khi đổi nấc; thêm luật `1→0` và `7→6` (khi shipping) chỉ admin/service |
| **J3-03** `payment.isPaid` JSONB | `fn_orders_insert_guard` chặn `payment->>'isPaid'='true'` và `payment->>'status'='paid'` |
| **J3-04** gate gọi vô điều kiện | chỉ gọi `order_payment_gate_open`/`order_print_gate_open` trong nhánh `cur<3 → target>=3`; runbook thêm M1–M4 (file-policy §2 trước Phase 1) |
| **J3-05** comment/whitelist `fileVersion` | bỏ khỏi comment và sanitize whitelist; doc ghi rõ gate không tự so `objectVersion/checksum` |
| **J3-08** grant mặc định `order_policy` | `revoke all from anon, authenticated` rồi `grant select` authenticated |
| **J3-10** nhãn tham chiếu | “(đã xác minh)/(chưa xác minh)” theo `fileState.ready` |

Defer: J3-06 (metadata pre-verify — PO chốt), J3-07 (regex path/catalog copy — PO chốt), J3-09 (guest replay token — P2).
Gate: `a8-sql-syntax-check` PASS; lint PASS; browser admin inline reason 8/8; chưa áp DB.

## 18. Tiếp tục phát triển — readiness trước giao xưởng + lọc thiếu hồ sơ (2026-11-11)

- **Admin dispatcher (/admin/orders):** card hiện “Hồ sơ tệp in: đã xác minh đủ / <lý do>” trước khi phân bổ; dùng `printFilesReady`/`printFileBlockReason` sẵn có (W-01).
- **Lab queue:** chip “Thiếu hồ sơ (n)” lọc các đơn chưa kết thúc mà cổng tệp in đóng; bỏ lọc trả lại toàn bộ; empty state riêng khi không còn đơn thiếu.
- Browser mock trên dev server **http://localhost:3000**: admin 9/9; W-14 P2 **25/25** (4/4 đơn thiếu, lọc đúng, bỏ lọc đúng); 0 pageerror/console error; 0 tràn 390/768/1440; 0 PATCH nấc in.
- `npm run check` 24/24 sau thay đổi.
