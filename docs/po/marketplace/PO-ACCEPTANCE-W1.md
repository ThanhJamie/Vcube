<!-- doc-meta: status=active; verified=2026-11-12; owner=vcube-po; wave=W1 -->
# PO ACCEPTANCE — W1 (containment P0-6/P0-2 + Admin A0)

> **⚠️ BẢN CŨ (R1) — đã được thay bằng [`PO-ACCEPTANCE-W1-R2.md`](./PO-ACCEPTANCE-W1-R2.md).**
> R1 đo lúc 04:36Z khi P0-3/P0-1 còn hở và gate tổng FAIL. R2 (cùng HEAD `bce9154`) ghi nhận
> 4 containment + warranty + **B-5 ảnh designer + B-6 refund/revoke** đã áp và verify trên DB trắng
> local; RV-04, A0-03/05, guest copy, docs hợp nhất; nhóm (a) trống; gate 24/24, unit **306**:
> **`NOT_YET` 70/100** (production vẫn NOT RUN).
> Giữ file này để tra lịch sử; **không dùng số 41/100** để quyết định.

> **Câu hỏi:** W1 đã đủ để PO “hài lòng” và chấp nhận **mở bán thật** chưa?
> **Trả lời:** **Chưa — `NOT_YET` (41/100)**.
>
> Tài liệu này là đánh giá acceptance, **không** phải kế hoạch thi công. Không sửa source,
> không migration, không ghi DB/Storage, không commit.
>
> **Không tự chốt các mục OPEN** (royalty kênh in, license, nghĩa 24h refund, COD). Các mục đó
> chỉ xuất hiện dưới dạng **điều kiện kỹ thuật**; PO/owner vẫn là bên quyết.
>
> **Mốc đo:** `2026-11-12T04:30–04:36Z`, HEAD `bce9154`, working tree **chưa commit và đang được
> ghi song song** (61+ mục dirty tại lúc đo; con số động).

---

## 0. Kết luận nhanh

| Hạng mục | Kết quả |
|---|---|
| **Phán quyết** | **`NOT_YET`** — chưa đủ điều kiện PO chấp nhận mở bán thật |
| **Điểm tổng** | **41/100** (trọng số 6 trục, xem §2) |
| **W1 có làm đúng việc được giao?** | **Phần lớn có**: containment P0-6 + P0-2 tạm thời đã lên DB; Admin A0 đạt mục tiêu IA/dashboard; QA đã chuẩn bị nhưng **chưa chạy**. |
| **Vì sao vẫn NOT_YET** | 3 lỗ hổng sống ngoài phạm vi W1: (1) **mọi lab đọc/tự chèn `order_files` + `cad-files`**; (2) **không có cổng DB cho nấc in**; (3) **tiền vẫn do client khai**. Cộng với **0 bằng chứng runtime** và **designer không publish được**. |
| **Việc lớn nhất** | Xem §6 |

> Phân biệt quan trọng: **W1 hoàn thành task** ≠ **marketplace đủ điều kiện mở bán**.
> W1 là wave *containment + IA*, không phải wave *sales readiness*. Các P0-4/5/7–13 nằm ở W2/W3/W5
> theo chính `W0-EVIDENCE-MAP.md`. Điểm 41 đo **mức sẵn sàng mở bán**, không đo “W1 có siêng không”.

---

## 1. Phạm vi, mốc đo, mức bằng chứng

### 1.1 Tài liệu đã đọc

- Brief/blueprint: `VCUBE-MARKETPLACE-BLUEPRINT.md`, `BUSINESS-RULES.md`, `PLAN.md`,
  `MONEY-AND-SETTLEMENT.md`, `OBJECT-ACCESS-MATRIX.md`, `ADMIN-IA-REVISION.md`.
- Thực thi W1: `W0-EVIDENCE-MAP.md`, `W1-TASK-CARDS.md`, `W1-EXECUTION-REPORT-20261112.md`,
  `W1-SECURITY-REVIEW.md`, `W1-QA-EVIDENCE.md`.
- QA/trạng thái: `docs/po/V1-QA-MATRIX.md`, `docs/po/V1-PRIVATE-PRINT-FILES.md`,
  `docs/po/MASTER-PLAN-V3.1-STATUS.md`, `docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md`.
- Source/DB: `src/frontend/lib/adminQueues.ts`, `AdminSidebar.tsx`, `Group0OverviewPanel.tsx`,
  `AdminDashboardView.tsx`, `ExploreView.tsx`, `src/lib/printFileReadiness.ts`,
  `src/backend/supabase/orderStatus.ts`, `orderService.ts`, `orderMoney.ts`,
  `docs/security/applied/2026-11-12-w1-containment.sql`.

### 1.2 Tầng bằng chứng dùng trong tài liệu này

| Nhãn | Nghĩa | Có trong lượt này? |
|---|---|---|
| `SOURCE` | Đọc mã/DDL trong repo | Có |
| `UNIT` | Unit test chạy thật tại máy | Có — **251/251 pass** |
| `MOCK` | Browser mock (REST/Auth giả) | Kế thừa báo cáo QA, **không tự chạy lại** |
| `DEPLOYED-READ` | Đọc **chỉ SELECT** định nghĩa/policy đang chạy trên project `vcxarjwzbihvurpkcufa` | Có (12/11, không ghi) |
| `RUNTIME-PROBE` | Probe có transaction rollback (báo cáo W1) | Kế thừa — không tự chạy |
| `VERIFIED_RUNTIME` | End-to-end với JWT/object/đơn thật | **0** — chưa từng có |

> Các truy vấn DB trong lượt này **chỉ đọc** (`pg_proc`, `pg_policies`, `storage.buckets`,
> `pg_trigger`, `aclexplode`). Không `insert/update/delete`, không tạo object.

### 1.3 Gate tại thời điểm đo

| Gate | Kết quả | Ghi chú |
|---|---|---|
| `npm run lint` | **PASS** (chạy lại 04:35Z) | Lượt `check` đầu ghi `lint RC=2` do file đang được agent khác ghi dở; chạy lại ngay sau đó PASS. |
| `npm run test:unit` | **PASS — 251/251, 78 suite** | Tự chạy trong lượt này. |
| `npm run check` | **FAIL 2 gate** | `lint` hồi quy **tạm thời**; `guard-max-lines` **thật**: `ProductDetailView.tsx` 1.460 dòng (+22), `src/types/index.ts` 1.014 dòng (+24). Hai file **ngoài W1**, đang được sửa song song (A0-07). |
| `npm run build` | **PASS** (chạy trong `npm run check`) | `vite build` OK; `verify-rls` + `inspect-db` cũng chạy được (Supabase sống). |
| Browser mock | Kế thừa: lab 14/14 · admin 9/9 · W-14 18/18 · D-08 37/37 · A0 23/23 | Mock **không phải** runtime. |
| Negative matrix 36 ID | **NOT RUN** | Thiếu môi trường/JWT/Storage; harness local-DB đã soạn nhưng chưa chạy. |

> Hệ quả: tại đúng thời điểm đo, cây làm việc **không xanh gate tổng**. Dù lỗi nằm ngoài W1,
> PO không thể ký trên một snapshot không tái lập được. Cần đo lại khi cây đứng yên.

### 1.4 W1 đã giao gì (để không đánh giá sai phạm vi)

| Task W1 | Trạng thái thật | Bằng chứng |
|---|---|---|
| W1-SEC-01 — P0-6 paid-only | **ĐÃ ÁP DB + probe** | Function live chỉ cấp khi `payment_status='paid' and status<>'cancelled'`; ownership service/admin/owner/guest-token; **không còn** `is_admin_or_lab()`. Đọc lại định nghĩa 12/11 khớp `docs/security/applied/2026-11-12-w1-containment.sql`. |
| W1-SEC-02 — P0-1/2/3 | **MỘT PHẦN** | P0-2 interim `WITH CHECK` **đã live** (xác nhận qua `pg_policies`). P0-1 và P0-3 **chưa áp** — xác nhận live bên dưới. |
| W1-UX-01 — Admin A0 | **INTEGRATED_CODE + mock** | 6 nhóm + 1 mục “sắp có”; alias canonical; 4 queue có định nghĩa + unit test; bỏ KPI “doanh thu”. |
| W1-QA-01 — Negative matrix | **CHUẨN BỊ, CHƯA CHẠY** | 36 ID; 0 `VERIFIED_RUNTIME`. |
| W1-HOTFIX-01 — Explore deep link | **ĐẠT (mock/runtime local)** | Bỏ effect auto-reset; `/explore?tag=…` giữ URL; có CTA “Xoá bộ lọc”. |

---

## 2. Scorecard 0–100 theo 6 trục

**Thang neo:** `0` = không có; `40` = có luật/UI nhưng cổng thật còn hở; `60` = vận hành nội bộ
có kiểm soát; `80` = đủ mở bán thật; `100` = đã `VERIFIED_RUNTIME` toàn bộ.

| # | Trục | Trọng số | Điểm | Đạt? | Lý do cốt lõi |
|---|---|---:|---:|---|---|
| a | An toàn tiền & tệp | 25% | **50** | **Không** | P0-6/P0-2 đã chặn đường tự cấp file; nhưng **P0-3 còn hở** (lab đọc/tự chèn `order_files`), tiền vẫn `client_declared`, refund không thu hồi file. |
| b | Quyền actor × object | 20% | **40** | **Không** | Buyer ổn; **designer 0 policy** trên `orders`/`order_items`; **lab khác đọc toàn bộ file**; chưa đa vai trò. |
| c | Vòng đời đơn in | 20% | **30** | **Không** | Không có bucket/verifier ⇒ **không đơn in nào được bắt đầu in**; DB không có state machine/cổng nấc; không accept/decline/SLA; không cancel/refund writer. |
| d | Designer/catalog | 15% | **25** | **Không** | **Không có đường gắn ảnh** ⇒ publish gate không thể thoả; bán file số không kiểm asset; quote CAD ngõ cụt; royalty dòng in = 0. |
| e | Admin vận hành | 10% | **65** | **Một phần** | IA/dashboard đúng hướng, có test; còn thiếu CTA `?queue=` nối đủ, product editor đầy đủ, khối điều kiện sản xuất, audit. |
| f | Bằng chứng/runtime | 10% | **40** | **Không** | Unit/lint tốt; nhưng **0 end-to-end**, 36 test âm NOT RUN, containment nằm ngoài migration, tài liệu trạng thái mâu thuẫn. |
| | **Tổng có trọng số** | 100% | **41** | **`NOT_YET`** | 12,5 + 8,0 + 6,0 + 3,75 + 6,5 + 4,0 |

### (a) An toàn tiền & tệp — 50/100 — KHÔNG ĐẠT

**Đã đúng:**
- `finalize_digital_delivery` live: chỉ `payment_status='paid'` và đơn chưa `cancelled`. Không còn
  nhánh “có item digital là cấp”. `EXECUTE` chỉ cho `authenticated`/`service_role`/`postgres`
  (không `anon`).
- `vcube_orders_guest_insert` live: bắt `status='pending_payment'`, stage 0, layer 0,
  `assigned_workshop_id is null`, `payment_status in ('awaiting_payment','cod')`, chặn
  `payment.isPaid=true`/`payment.status='paid'`. Không còn tự khai “đã trả” lúc INSERT.
- `confirm_payment_atomic` có guard nội bộ `is_admin() or service_role` (grant cho authenticated
  không mở quyền vì thân hàm chặn).
- `create_order_atomic` **ép** `payment_status` về `awaiting_payment|cod|unpaid` (không nhận
  `paid`), sinh token/idempotency phía server, chỉ admin được gán xưởng ⇒ không bypass P0-2
  bằng RPC.

**Còn hở (chặn mở bán):**
1. **P0-3 (live):** `order_files` SELECT/INSERT/UPDATE đều dùng `is_admin_or_lab()`. Nghĩa là
   **mọi tài khoản lab** đọc được file số của mọi buyer; và có thể **tự INSERT** một dòng
   `order_files` trỏ tới path đã biết rồi ký URL đọc object (`cad-files` read cũng
   `is_admin_or_lab()`). Đây là leo thang 2 bước, không cần quyền designer.
2. **Tiền do client khai (M-06/D-9):** checkout vẫn ghi `pricing_source='client_declared'`;
   `create_order_atomic` nhận `p_items`/giá từ client. Anon tạo được đơn 0đ/giá thấp; admin
   `confirmManualPayment` tin `orders.total_amount`. Không có bước server reprice.
3. **Refund không thu hồi:** không có trạng thái `refunded`, không writer cancel/refund; policy
   `order_files` **không lọc** `orders.status` ⇒ đơn `cancelled` vẫn tải được file (RFD-02).
4. **Owner ghi đè/xoá file đã bán:** `vcube_cad_files_digital_owner_rw` là `ALL` trên
   `digital/<uid>`; designer có thể thay object đã bán. `print-files` bucket **chưa tồn tại**
   nên guard delete-active trong draft chưa có hiệu lực.

**Evidence:** `pg_get_functiondef(finalize_digital_delivery)` (paid-only); `pg_policies`
`orders.vcube_orders_guest_insert` (7 điều kiện); ACL `finalize` không có `anon`;
`pg_policies` `order_files` + `storage.objects` (`is_admin_or_lab()`);
`pg_proc` `confirm_payment_atomic` (guard admin/service); `W1-EXECUTION-REPORT §2` (probe
rollback); `orderService.ts` `pricing_source='client_declared'`; `V1-QA-MATRIX` RFD-01/02.

### (b) Quyền actor × object — 40/100 — KHÔNG ĐẠT

| Object | Kỳ vọng (blueprint) | Live/source | Kết luận |
|---|---|---|---|
| Đơn của buyer | R own | `owner_read` theo `user_id` hoặc email | Đạt |
| Đơn của designer | R phần liên quan | **0 policy** trên `orders`/`order_items` (chỉ admin/owner/workshop) | **Hở** |
| File số đã mua | D theo license | `order_files` + `cad-files` mở cho **mọi** lab | **Hở nặng** |
| File in của job | R đúng job/version | Chưa có bucket/`order_print_files` áp dụng | **Chưa có** |
| Lab được gán | R đơn được gán | `assigned_workshop_id = current_workshop_partner_id()` | Đạt (đơn), hở (file) |
| Lab khác | — | Đọc được file qua `is_admin_or_lab()` | **Hở** |
| Anon | R published, không file | Guest insert đã siết; không grant finalize | Đạt phần lớn |
| Nhiều vai trò | actor × resource × action | `user_profiles.role` đơn trị | **Chưa có** |

Thêm: lab nhận full `shipping_address` (gồm email) và `secure_access_token` qua select bảng
(D1/D2) — PII quá rộng so với “trường cần sản xuất”.

**Evidence:** `pg_policies` `orders` (owner/workshop/admin, **0 designer**) và `order_items`
(tương tự); `pg_policies` `order_files`/`storage.objects` (`is_admin_or_lab()`);
`OBJECT-ACCESS-MATRIX.md §3`; `W1-QA-EVIDENCE` FILE-01/02/03, LAB-03 (NOT RUN).

### (c) Vòng đời đơn in — 30/100 — KHÔNG ĐẠT

- Luật cổng dùng chung (`printFileReadiness`) đúng và **fail-closed**: path/productId/verifiedAt
  do client khai **không** mở cổng; chỉ `PrintFileVerification` do server tạo mới mở. Unit 21 test.
- Nhưng **chưa có verifier + chưa có bucket `print-files`** ⇒ **mọi đơn physical bị chặn ở 2→3**
  vĩnh viễn. Trạng thái an toàn nhưng **không bán bản in được**.
- DB **không có** cổng nấc: live chỉ có 3 trigger (`trg_orders_broadcast`,
  `trg_protect_order_privileged_columns`, `trg_touch_updated_at`); **không tồn tại**
  `advance_order_stage`, `order_print_gate_open`, `order_payment_gate_open`. Policy lab UPDATE
  chỉ kiểm `assigned_workshop_id`; trigger chỉ giới hạn cột ⇒ lab/admin vẫn PATCH thẳng
  `status_stage_index=3`.
- Thiếu accept/decline + lý do + SLA + reassign; QC chỉ trong RAM; không writer carrier/tracking;
  `status='cancelled'` có UI nhưng **không có writer**; không ledger/optimistic lock/trừ kho
  idempotent.
- COD: `productionRules.canStartProduction` **vẫn cho COD bắt đầu sản xuất trước thu tiền**,
  trái hướng “COD chưa bật” trong brief 12/11. Đây là **quyết định OPEN**, chưa tự chốt.

**Evidence:** `printFileReadiness.ts` + 21 unit; `pg_trigger` trên `orders` chỉ 3 trigger;
`pg_proc` không có `advance_order_stage`/`order_*_gate_open`; `pg_policies`
`vcube_orders_workshop_update_progress` (chỉ assigned); `V1-QA-MATRIX` STG-03/API-01/02;
`productionRules.ts` (`canStartProduction` nhận COD); `storage.buckets` thiếu `print-files`.

### (d) Designer/catalog — 25/100 — KHÔNG ĐẠT

- **P0-7 (nguồn cung bị khoá):** wizard `images: []`; admin editor chỉ có **ô URL** `images[0]`;
  bucket `product-images` chỉ `is_admin()` ghi. Designer không có đường gắn ảnh thật ⇒
  `validateProductForPublish` (yêu cầu ≥1 ảnh thật) **không thể thoả** ⇒ không publish được.
- **P0-8:** publish/checkout **không kiểm `digital_assets`**. `orderService` có cảnh báo khi
  paid mà không có asset, nhưng đơn vẫn được xác nhận paid với **0 `order_files`**.
- **P0-9 (một phần đã sửa trong working tree):** `order_items.designer_id` nay map từ
  `products.designer_id` (fallback snapshot) — tốt. Nhưng **tỷ lệ royalty vẫn tra theo TÊN**
  (`designerRoyaltyByName`), và designer **không đọc được** `orders`/`order_items` của mình ⇒
  chưa có sao kê/doanh thu.
- **P0-10:** công thức dòng in trả `designer_payout_amount = null` trong khi UI đặt % ngay dưới
  giá in ⇒ hứa sai thu nhập. **PO chưa chốt royalty kênh in** — không tự quyết.
- **P0-11:** quote CAD chỉ là message JSONB; không amount/expiry/accept/order link.
- **Catalog print source:** chưa có resolver `productId → tệp nguồn`; đơn catalog không thể mở
  cổng in.

**Evidence:** `productPublish.ts` (yêu cầu ảnh thật); `DesignerUploadWizardTab.tsx:201`
(`images: []`); `AdminProductsPanel.tsx` (ô URL `images[0]`, `description:''`, specs rỗng);
`storage.objects` `product-images` chỉ admin ghi; `orderService.ts` (paid thiếu asset → cảnh báo,
không chặn); `orderMoney.ts` (dòng in `designerPayoutAmount=null`, royalty theo tên);
`V1-CATALOG-FILE-SOURCE-CONTRACT.md`; `W1-QA-EVIDENCE` QUO-01/02.

### (e) Admin vận hành — 65/100 — ĐẠT MỘT PHẦN

**Đã đúng:**
- `AdminSidebar`: 6 nhóm theo việc; 1 mục “Đối soát (sắp có)” `disabled` (không tạo route chết);
  alias `queue→orders`, `customers→users`, `workshops/partners`, pricing aliases; một nguồn nhãn
  (`buildAdminNavGroups` + `findAdminNavEntry`) cho sidebar/breadcrumb/h1.
- `adminQueues`: 4 hàng đợi có định nghĩa đếm rõ; `null` = chưa có dữ liệu (“—”), `0` = 0 thật;
  terminal `completed/cancelled` bị loại; dùng chung `evaluatePrintFileGate`. Có unit test.
- Dashboard bỏ “doanh thu” chưa định nghĩa; nhãn nguồn “Kho catalog” vs “Kho xưởng”, “Máy in nền tảng”.
- Explore deep link: bỏ effect auto-reset khi catalog rỗng tạm thời; giữ `?tag=`; CTA xoá lọc.

**Còn thiếu:**
- Card hàng đợi **chưa nối đủ** `?queue=`: panel đơn đã nhận `queueFilter`/`onClearQueueFilter`,
  nhưng dashboard **chưa truyền `onNavigateQueue`** ⇒ bấm card vẫn mở danh sách trơn (RV-04
  trong docs ghi DEFER, code đang nối dở tại lúc đo).
- A0-03 chưa đạt: form tạo mới vẫn chỉ 1 **ảnh URL**, `description: ''`, `specs` rỗng (license
  đã có ô) ⇒ admin không “cứu” được listing thiếu nội dung.
- A0-05 mới đạt một phần: `admin/orders/AdminOrderDetailPanel.tsx` có điều kiện **thanh toán**
  + snapshot tiền + file số, nhưng chưa có khối đủ 3 điều kiện (payment + **cổng tệp in** +
  **assignment**).
- Audit chỉ có `setting_audit`; không có audit publish/payment/order/assign/payout.
- Mobile mới đo các màn trọng tâm (mock), chưa đủ 17 màn × 3 viewport.

**Evidence:** `AdminSidebar.tsx` (`ADMIN_NAV_LAYOUT`, `ADMIN_SECTION_ALIASES`,
`findAdminNavEntry`); `adminQueues.ts` + `tests/unit/adminQueues.test.ts`;
`Group0OverviewPanel.tsx`; `AdminDashboardView.tsx` (`queueFilter`, `productionTab`);
`AdminOrderDetailPanel.tsx` (payment/money/files, chưa đủ 3 điều kiện);
`W1-TASK-CARDS §7` + `W1-EXECUTION-REPORT` (mock 23/23); `ExploreView.tsx` (hotfix).

### (f) Bằng chứng/runtime — 40/100 — KHÔNG ĐẠT

**Điểm mạnh:**
- Unit 251/251 (tự chạy); lint PASS; cổng tệp in có 21 unit test; adminQueues có test.
- Đã có bằng chứng **DEPLOYED-READ** cho 2 containment (không chỉ lời kể).
- Browser mock phủ lab/admin/queue/designer quote, 0 pageerror, 0 tràn 390/768/1440 (theo QA).

**Điểm trừ:**
- **0 `VERIFIED_RUNTIME`**: chưa có JWT 4–5 vai trò, chưa có object Storage, chưa có một đơn đi
  xuyên 4 bên. 36 ID W1-QA + 74 ID V1 đều NOT RUN/BLOCKED.
- Containment 12/11 **áp trực tiếp production, không nằm trong `supabase/migrations/`**; rollback
  ở `~/vcube-db-backups/` (ngoài repo). Vẫn còn **5 function deployed không có trong chuỗi 13
  migration** ⇒ **không tái lập được DB từ repo**.
- **Tài liệu trạng thái mâu thuẫn:** `W1-SECURITY-REVIEW` và `MASTER-PLAN-V3.1-STATUS` ghi
  “P0-6 chưa áp”; `W1-EXECUTION-REPORT` + `W1-TASK-CARDS §7` ghi “đã áp”. DB đọc lại xác nhận
  **đã áp**, nhưng không có một bảng trạng thái duy nhất để PO ký.
- Gate tổng hiện **FAIL `guard-max-lines`** (2 file ngoài W1 đang sửa) ⇒ snapshot chưa đóng băng.

**Evidence:** `npm run test:unit` (251/251, 04:32Z); `npm run lint` (exit 0, 04:35Z);
`npm run check` (log `/tmp/po-w1-gates.log`, FAIL `guard-max-lines`);
`W1-EXECUTION-REPORT §1/§7` (áp trực tiếp, không migration); `SEC-DB-DEPLOYED-AUDIT §4` (5
function drift); `W1-SECURITY-REVIEW §0` vs `W1-EXECUTION-REPORT §6` (mâu thuẫn trạng thái);
`W1-QA-EVIDENCE §0` (0 runtime, harness chưa chạy).

---

## 3. “PO satisfied” — điều kiện tối thiểu trước khi mở bán thật

Cách đọc: một điều kiện chỉ được coi là **ĐẠT** khi đúng ở **đủ tầng** ghi trong cột “Tầng”.
`source-only` không thay được `deployed`; `deployed` không thay được `runtime`.

| # | Điều kiện tối thiểu | Tầng cần | Hiện tại |
|---|---|---|---|
| S1 | Một **bảng trạng thái sự thật** duy nhất cho P0 (deployed/draft/source), không còn câu “đã áp/chưa áp” mâu thuẫn | source-only | **Chưa** |
| S2 | UI **không hứa** royalty/% trên bản in khi PO chưa chốt; nhãn nói rõ “% chỉ cho tệp số” | source-only | **Chưa** |
| S3 | Publish/checkout **chặn kênh số thiếu `digital_assets`**; lỗi rõ cho admin/designer | source-only + unit | **Chưa** |
| S4 | Designer/admin có **đường gắn ảnh thật** cho listing (UI + quyền ghi) | source + deployed (bucket/policy) | **Chưa** |
| S5 | Card hàng đợi mở đúng tập đơn (`?queue=`) và có “Bỏ lọc” | source-only | **Một nửa** |
| D1 | `finalize_digital_delivery` paid-only **nằm trong chuỗi migration** + rollback trong repo | deployed + source | **Deployed, chưa source** |
| D2 | Guest insert bị chặn paid/stage/assignment; guest checkout hợp lệ vẫn qua | deployed | **Đạt (interim)** |
| D3 | **P0-3:** `order_files` + `cad-files` chỉ buyer/đơn được gán/admin; lab không tự INSERT | deployed | **Chưa** |
| D4 | **P0-1:** nấc in chỉ qua RPC/trigger; lab/admin PATCH trực tiếp `stage>=3` = 0 hàng/42501 | deployed | **Chưa** |
| D5 | Giá/fulfillment của đơn paid do **server** quyết; `create_order_atomic` không nhận giá/items tuỳ ý | deployed | **Chưa** |
| D6 | `print-files` bucket + `order_print_files` + policy + verifier scoped `orderId+itemId+object` | deployed | **Chưa** |
| D7 | Catalog print source resolver `productId → tệp nguồn` (hoặc PO chốt MVP không bán in) | deployed + PO | **Chưa** |
| D8 | Refund/cancel có writer + **thu hồi quyền tải**; `refunded`/credit note có chỗ ghi | deployed + PO | **Chưa** |
| R1 | Negative: digital 0đ/unpaid/forged-paid = 0 file; anon stage 3 = deny; lab B file A = 0/403; lab PATCH 2→3 = deny | runtime | **0** |
| R2 | Positive: guest checkout hợp lệ PASS; paid digital cấp đúng file; lab được gán ký URL 300s; admin confirm đúng | runtime | **0** |
| R3 | **Một đơn thật** đi hết: tạo → paid → assign → in/QC → giao → settlement (hoặc digital → tải) | runtime | **0** |
| R4 | Browser 390/1440 trên **bản deploy**, 0 pageerror/tràn | runtime | **0** |

**Kết luận §3:** không điều kiện nào đạt đủ tầng. Nhanh nhất để “PO satisfied” là **D3 + D4 + R1**
(an toàn file/quyền) và **D5 + D8 + R2** (tiền/hoàn). S3/S4/D6/D7 là điều kiện **mở kênh bán**
(nếu PO muốn bán bản in hoặc file số của designer).

---

## 4. Gap chặn PO satisfaction (chỉ cái chặn)

> Không liệt lại toàn bộ backlog. Chỉ các mục mà nếu không đóng thì PO **không thể** chấp nhận
> mở bán thật. Owner theo `W1-TASK-CARDS §1`.

### P0 — chặn mở bán

| ID | Gap | Owner | Điều kiện đóng (phải chứng minh được) |
|---|---|---|---|
| **G1** | **P0-3 + W1-SEC-01:** mọi lab đọc `order_files`/`cad-files`; lab tự INSERT `order_files` rồi ký URL | security + DB owner | Policy live bỏ lab khỏi read/insert/update; `FILE-01/02/03` = 0/403; lab B không tự chèn được; buyer/designer không hồi quy |
| **G2** | **P0-1:** không có cổng DB cho nấc in; lab/admin PATCH thẳng `stage=3` | security + DB owner | `advance_order_stage` + trigger + revoke UPDATE trực tiếp; `LAB-01/02` deny; `ANON-04` guest checkout PASS |
| **G3** | **Tiền client khai:** `pricing_source='client_declared'`; `create_order_atomic` nhận `p_items`/giá | BE + DB + PO | Server đọc product/price; đơn paid luôn có tổng do server chốt; test sửa giá/0đ = deny hoặc reprice |
| **G4** | **Không bán được bản in:** thiếu bucket `print-files` + verifier + catalog source resolver | F + DB owner + PO | Bucket/policy/verifier áp; `CUS-06`/`CAT-04` runtime PASS; hoặc PO chốt “MVP không bán in” và UI/checkout khoá kênh in |
| **G5** | **Designer không publish / bán file số thiếu asset:** P0-7 + P0-8 | designer + commerce | Có đường gắn ≥1 ảnh thật; publish/checkout chặn thiếu `digital_assets`; test paid luôn có `order_files` hoặc lỗi rõ |
| **G6** | **Hoàn/huỷ không thu hồi:** P0-13 + RFD-01/02; file vẫn tải sau cancel | PO + commerce + DB owner | PO chốt guest digital; có `refunded`/writer; `order_files` lọc trạng thái; `RFD-01/02` runtime |
| **G7** | **Không tái lập được DB:** containment ngoài migration; 5 function drift; docs mâu thuẫn | DB owner + security + lead | Đưa 2 containment + 5 function vào chuỗi migration; dựng DB trắng → chạy 13+ migration → policy/function khớp; một bảng trạng thái duy nhất |
| **G8** | **0 bằng chứng runtime:** 36 ID NOT RUN; không môi trường/JWT/object | QA + lead | Chạy negative/positive trên **project test**; log + cleanup; không log JWT/URL; nâng đúng dòng sang `PASS (runtime)` |

### P1 — chặn “hài lòng” về vận hành/niềm tin (không chặn kỹ thuật tuyệt đối)

| ID | Gap | Owner | Điều kiện đóng |
|---|---|---|---|
| **G9** | P0-9 còn lại: royalty vẫn theo **tên**; designer không đọc được đơn/doanh thu của mình | money + DB owner | Royalty tra theo `designer_id`; policy/view cho designer đọc đơn của mình; sao kê khớp item |
| **G10** | Quote CAD không có accept/expiry → order (P0-11) | PO + designer/commerce | Có entity quote N + accept N + N+1 vô hiệu hoá N; hoặc PO tuyên bố ngoài MVP |
| **G11** | COD: source vẫn cho bắt đầu in trước thu; brief nói COD chưa bật | PO + workshop | PO xác nhận; sau đó khoá `canStartProduction`/copy cho COD hoặc mở có điều kiện |
| **G12** | Admin: card queue chưa nối `?queue=`; product editor thiếu media/mô tả/specs; thiếu audit publish/payment/payout | admin-ux + designer | Card mở đúng tập + “Bỏ lọc”; editor đủ trường; audit actor/time/before/after |
| **G13** | Gate tổng chưa xanh + UI-04/05/06 (loading/empty/error) chưa đo | QA + lead | `npm run check` xanh trên snapshot đóng băng; bổ sung fixture delay/empty/đọc-lỗi |

> Ghi chú: **G6 và G7 chứa quyết định OPEN** (guest digital, nghĩa 24h refund). Tài liệu này
> **không chọn** phương án; chỉ nêu rằng nếu bán file số/hoàn tiền thì phải chốt trước.

---

## 5. Những gì **KHÔNG cần chờ** (quick win source-only)

Có thể giao ngay cho orchestrator, không cần DB owner/PO, không chạm migration:

1. **Nối nốt `?queue=`**: truyền `onNavigateQueue` từ `AdminDashboardView` → `Group0OverviewPanel`;
   thêm nút “Bỏ lọc” hiển thị khi có `queue`. (Đã có `parseAdminQueueId`/`filterOrdersByQueue`.)
2. **Hợp nhất trạng thái tài liệu**: một bảng “P0 nào đã áp/chưa áp” + sửa `W1-SECURITY-REVIEW`
   và `MASTER-PLAN-V3.1-STATUS` theo DB thực; ghi rõ nguồn sự thật là `pg_proc`/`pg_policies`.
3. **Nhãn trung thực royalty**: đổi copy wizard “% royalty” thành “% chỉ cho tệp số — kênh in
   chưa chốt” (không cần biết PO chọn gì).
4. **Chặn mềm kênh số thiếu asset**: `validateProductForPublish`/checkout kiểm `digital_assets`
   ở tầng service + unit test; chưa cần DB trigger.
5. **Guest order-success**: bỏ lời hứa “đăng nhập bằng email để tải”; hiện “liên hệ hỗ trợ/đang
   hoàn thiện quyền tải” cho tới khi entitlement có thật.
6. **Admin product editor**: thêm mô tả/specs/license + cho phép admin upload ảnh qua bucket
   `product-images` (admin đã có quyền ghi). Đây là workaround hợp lệ cho P0-7 **phía admin**;
   phía designer vẫn cần policy riêng.
7. **`printFileReadiness` call-site guard**: thêm test/grep chặn tương lai truyền
   `verifiedPaths` từ component/JSON (R2/CUS-05/CAT-03).
8. **Fixture browser**: thêm delay 2–5s, `orders=[]`, lỗi **đọc** `orders` để đóng UI-04/05/06.
9. **Dead-link/route check**: đảm bảo 7 alias redirect còn sống sau khi ẩn mục “Đối soát”.
10. **Dọn gate**: tách `ProductDetailView`/`types/index.ts` hoặc cập nhật trần có lý do để
    `guard-max-lines` xanh — việc này chặn mọi tuyên bố “gate xanh”.

> Các mục trên **không** thay được G1–G8. Chúng chỉ làm PO đọc/duyệt nhanh hơn và giảm rủi ro
> hiểu nhầm khi chưa có runtime.

---

## 6. Kết luận

### `NOT_YET`

W1 đã làm đúng phần khó nhất của **chiều cầu** (chặn tự cấp file số) và làm tốt **IA admin**.
Nhưng marketplace **chưa thể mở bán thật** vì 3 lỗ hổng sống + 1 khoảng trống bằng chứng:

1. **File không được bảo vệ theo đơn/vai:** mọi lab đọc và tự chèn được `order_files`, rồi ký URL
   đọc `cad-files`.
2. **Trạng thái in không được DB bảo vệ:** lab/admin PATCH thẳng nấc in; không state machine.
3. **Tiền không do server quyết:** giá/fulfillment vẫn client khai; hoàn/huỷ không thu hồi file.

Cộng thêm: **0 `VERIFIED_RUNTIME`** và **containment không nằm trong migration** ⇒ không thể
chứng minh/tái lập điều đã vá.

### 3 việc lớn nhất (theo thứ tự)

1. **Đóng G1 + G2 trong MỘT gói DB có migration + negative runtime**: scope `order_files`/
   `cad-files` theo buyer/đơn được gán; thêm `advance_order_stage`/trigger/revoke; chứng minh
   “lab B không đọc file A, không PATCH nấc 3” trên project test.
2. **Đưa tiền về server + thu hồi quyền khi hoàn/huỷ (G3 + G6 + G8)**: server-priced checkout,
   chặn giá/0đ client khai, `refunded` + revoke `order_files`, chạy RFD/DIG positive-negative.
3. **Mở được cung hoặc tuyên bố không bán (G4 + G5)**: designer có ảnh + publish gate asset +
   print source/verifier; nếu PO chưa muốn mở bản in thì khoá kênh in rõ trong UI/checkout và
   ghi thành quyết định MVP.

### Điều kiện mở lại đánh giá

PO chỉ nên xem lại acceptance khi có **một snapshot đóng băng** (working tree sạch, `npm run check`
xanh) + **log runtime** của ít nhất G1/G2/G3/G6 trên project test. Khi đó tài liệu này sẽ được
đánh lại từng trục; các mục OPEN (royalty in, license, 24h refund, COD) vẫn do PO quyết, không
được suy ra từ điểm số.

---

## Phụ lục A — Bằng chứng đo trong lượt này

**Source/status**

- HEAD `bce9154` — *docs(plan): v3.1 reconcile + catalog print-file source gap; show designer
  quote input on mobile*.
- Dirty tại 04:33Z: **61** mục (29 modified + 32 untracked); tại 04:36Z thêm
  `ProductDetailView.tsx`, `src/types/index.ts` (agent khác đang sửa). **Số động.**
- `supabase/migrations/*.sql` = **13**; `docs/security/applied/2026-11-12-w1-containment.sql` có
  nhưng **không** nằm trong `supabase/migrations/`.

**Gate đã tự chạy**

- `npm run test:unit` → `# tests 251 · # pass 251 · # fail 0 · # suites 78` (04:32Z).
- `npm run lint` → exit 0 (04:35Z).
- `npm run check` → 22/24 OK; **FAIL** `guard-max-lines` (2 file, chi tiết §1.3); `lint` fail
  tạm thời trong lượt chạy do file đang ghi, chạy lại PASS.
- Không tự chạy lại browser mock/build; số liệu mock lấy từ `W1-QA-EVIDENCE.md`,
  `V1-QA-MATRIX.md` và ghi rõ là **kế thừa**.

**DB chỉ đọc (project `vcxarjwzbihvurpkcufa`, 12/11)**

| Probe | Kết quả |
|---|---|
| `pg_get_functiondef(finalize_digital_delivery)` | `v_ready := payment_status='paid' and status<>'cancelled'`; ownership service/admin/owner/guest-token; comment nêu “KHÔNG dùng is_admin_or_lab()” |
| ACL `finalize_digital_delivery` | EXECUTE: `postgres`, `authenticated`, `service_role` — **không** `anon` |
| `pg_policies` `orders.vcube_orders_guest_insert` | WITH CHECK có đủ 7 điều kiện (pending_payment, stage 0, layer 0, assigned null, awaiting_payment/cod, chặn isPaid/status paid) |
| `pg_policies` `orders.vcube_orders_workshop_update_progress` | chỉ `assigned_workshop_id = current_workshop_partner_id()` — **không** kiểm cột/nấc |
| `pg_trigger` trên `public.orders` | chỉ 3 trigger; **không** có trigger cổng tệp/state machine |
| `pg_proc` `advance_order_stage` / `order_print_gate_open` / `order_payment_gate_open` | **không tồn tại** |
| `pg_policies` `order_files` | SELECT/INSERT/UPDATE = `is_admin_or_lab()`; DELETE = `is_admin()` |
| `pg_policies` `orders`/`order_items` | chỉ admin/owner/workshop — **không có policy designer** |
| `storage.buckets` | `cad-files` (private), `product-images` (public) — **không có `print-files`** |
| `storage.objects` policies | `cad-files` read qua `order_files` + `is_admin_or_lab()`; `product-images` ghi chỉ admin |
| `confirm_payment_atomic` body | guard nội bộ `is_admin() or service_role` (grant authenticated không mở quyền) |

**Source đã đối chiếu**

- `src/lib/printFileReadiness.ts`: fail-closed; `verifiedAt` bị bỏ qua; path scheme
  `print/<uid>/<draft>/<file>`; `PRINTING_STAGE_INDEX=3`.
- `src/backend/supabase/orderStatus.ts`: guard đọc lại `items`/`status_stage_index` từ DB trước
  khi ghi; **không** thay được enforcement DB.
- `src/backend/services/orderMoney.ts`: dòng in `designerId=null`, `designerPayoutAmount=null`;
  dòng số royalty theo `designerName`.
- `src/backend/services/orderService.ts`: `designer_id` nay map từ `products.designer_id`;
  royalty vẫn tra theo tên (comment nêu ngoài phạm vi P0-9); paid digital thiếu asset chỉ cảnh báo.
- `src/frontend/views/ExploreView.tsx`: đã bỏ effect auto-reset; thêm CTA “Xoá bộ lọc”.
- `src/frontend/components/admin/AdminSidebar.tsx`: 6 nhóm + alias + một nguồn nhãn.
- `src/frontend/lib/adminQueues.ts`: 4 queue + `parseAdminQueueId`/`filterOrdersByQueue` (file
  đang tăng dòng trong lúc đo).

## Phụ lục B — Vì sao không tự chốt các mục OPEN

| Mục OPEN | Ảnh hưởng tới acceptance | Tài liệu này làm gì |
|---|---|---|
| Designer hưởng % trên bản in? | Công thức `orderMoney` và lời hứa UI | Chỉ nêu **gap**, không chọn % |
| License mặc định | Entitlement/refund/quote | Chỉ nêu điều kiện kỹ thuật |
| Nghĩa “24h” refund file số | State machine + revoke + log download | Chỉ nêu RFD gap |
| COD có in trước thu? | `canStartProduction` + start print | Chỉ nêu mismatch, không quyết |
| Ai giao/QC/ai chịu phí | A2/A3 | Ngoài W1, không chấm điểm |

> Mọi điểm số ở §2 đo **mức sẵn sàng mở bán**, không đo mức độ “đúng ý PO” của các lựa chọn
> chưa chốt.
