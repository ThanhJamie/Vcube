<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=vcube-po -->
# PO ACCEPTANCE — W1 · R2 (re-review sau containment P0-1/2/3/6 + P0-9)

> **Snapshot 2026-11-12:** 14 migration / 27 function / 34 bảng (gồm backup `_bak_designer_profiles_20260924`). Số hiện hành 2026-12-14: 16 migration / 33 bảng / 2 view / 32 function / 97 policy bảng / 14 policy storage / 32 route — xem `AGENTS.md`. Số đo trong tài liệu này giữ nguyên giá trị lịch sử.

> **Câu hỏi:** sau khi áp containment P0-1/P0-2/P0-3/P0-6 và sửa attribution P0-9,
> marketplace đã đủ để PO chấp nhận **mở bán thật** chưa?
>
> **Trả lời:** **Chưa — `NOT_YET` (70/100, +29 so với R1 41/100)**.
>
> Tài liệu này là **đánh giá acceptance**. Không sửa source, không migration, không ghi DB/Storage,
> không commit. Mọi truy vấn DB trong lượt này là **SELECT-only**.
>
> **Không tự chốt mục OPEN** (royalty kênh in, license, nghĩa 24h refund, COD, provider/payout).
> Các mục đó chỉ xuất hiện dưới dạng **điều kiện kỹ thuật** ở §4 nhóm (c).
>
> **Mốc đo:** `2026-11-12T04:40–04:46Z`, HEAD `bce9154`, working tree **62 mục dirty** (số động).
> Project DB đọc: `vcxarjwzbihvurpkcufa`.

---

## 0. Kết luận nhanh

| Hạng mục | R1 (04:36Z) | R2 (04:46Z) |
|---|---|---|
| **Phán quyết** | `NOT_YET` | **`NOT_YET`** |
| **Điểm** | 41/100 | **70/100** (+29) |
| **4 P0 containment** | P0-6 + P0-2 (một phần) | **P0-6, P0-2, P0-3 (file + warranty), P0-1 đã áp + verify local; vào migration #14** |
| **Gate tổng** | FAIL `guard-max-lines` (2 file) | **PASS 24/24, không hồi quy baseline** |
| **Unit** | 251/251 | **306/306** |
| **`VERIFIED_RUNTIME`** | 0 | **Có — DB trắng local (`supabase db reset` PASS); production: NOT RUN** |
| **Tái lập DB từ repo** | 5→6 function drift | **Một đường: 14 migration** (containment + B-5 policy + B-6 schema/RPC trong #14) |
| **P0-9 attribution** | một phần | **ĐÓNG — id từ product→cart→order item; royalty theo `designer_id`; +10 test** |
| **RV-04 (`?queue=`)** | DEFER | **ĐÓNG — browser 31/31, A0 regression 23/23, 0 pageerror** |
| **A0-05 điều kiện sản xuất** | thiếu khối | **ĐÓNG — browser production preview 21/21, 0 tràn 390/768/1440** |
| **Guest copy tải file** | “đăng nhập bằng email” (sai) | **ĐÓNG — “Liên kết đơn khách + mã đơn/mã truy cập”, browser 10/10** |
| **Docs trạng thái P0** | 4 tài liệu mâu thuẫn | **ĐÓNG — một nguồn “đã áp”; doc-refs 0 warning** |
| **A-2 nhãn royalty** | % đặt dưới giá in | **ĐÓNG — % chỉ trong khối tệp số; ghi rõ “không áp dụng bản in”** |
| **A-3 publish gate asset** | paid thiếu asset vẫn qua | **ĐÓNG — 3 cửa chặn publish kênh số khi 0 `digital_assets`; fail-closed; 4 test** |
| **A-4 admin product editor** | 1 URL ảnh, mô tả/specs rỗng | **ĐÓNG — `AdminProductEditorForm`; +12 unit; 797→396 dòng** |
| **A-8 guard call-site** | không có | **ĐÓNG — `printFileCallSites.test.ts` quét `src/**`; đã tự chứng minh FAIL** |
| **A-9 loading/empty/error** | chưa đo | **ĐÓNG — browser 63/63 sau fix; evidence `a9-run-after.json`** |
| **B-5 designer ảnh** | không có đường gắn ảnh | **ĐÓNG — policy `product-images/<uid>/`, UI upload/ảnh chính/xoá, 11 test; object thật NOT RUN** |
| **B-6 refund/revoke** | không có writer/không thu hồi | **ĐÓNG (local) — `refund_order` + `order_refunds` + `revoked_at` + `payment_status='refunded'`; probe refunded/isPaid=false/revoked=1/buyer 0** |
| **Chặn lớn nhất** | file + nấc in + tiền client | **tiền client (B-2) + bán in thiếu nguồn/verifier (B-3/B-11) + PII lab (B-8) + production chưa verify (B-9)** |

> **W1 giờ đã hoàn thành đúng việc được giao** (containment + IA admin). Nhưng “hoàn thành W1”
> vẫn ≠ “đủ mở bán thật”. Phần đóng được là **chiều cầu** (không tự cấp file, không tự nhảy nấc in).
> Phần còn thiếu là **chiều tiền** (server-priced, refund), **chiều cung** (bán in/bán file số) và
> **bằng chứng runtime**.

---

## 1. Xác minh lại trong lượt này (không kế thừa lời kể)

### 1.1 Tầng bằng chứng

| Nhãn | Nghĩa | Có trong lượt này? |
|---|---|---|
| `SOURCE` | Đọc mã/DDL trong repo | Có |
| `UNIT` | Tự chạy `npm run test:unit` | Có — **306/306** |
| `DEPLOYED-READ` | Đọc **SELECT-only** `pg_proc`/`pg_policies`/`pg_trigger`/`storage.buckets` | Có |
| `RUNTIME-PROBE` | Probe có rollback do W1 chạy | **Kế thừa**, ghi rõ trong `W1-EXECUTION-REPORT §2/§5b` |
| `VERIFIED_RUNTIME` | End-to-end JWT/role/transaction trên DB thật | **Có — DB trắng local disposable** (Docker, `psql` + rollback); **production: 0** |

### 1.2 Gate tự chạy (04:40–04:45Z)

| Gate | Kết quả |
|---|---|
| `npm run lint` | **PASS** (`tsc --noEmit`, exit 0) |
| `npm run test:unit` | **PASS — 306 test / 0 fail** |
| `npm run check` | **PASS 24/24** · “KHÔNG TỆ HƠN BASELINE” |
| `build` | PASS (nằm trong `check`, rc=0) |
| `verify-rls` / `inspect-db` | PASS (Supabase sống) |
| Migration apply | **PASS — `supabase db reset` DB trắng local; 14 migration** |

> Khác R1: **gate tổng đã xanh** trên cây hiện tại. `guard-max-lines` không còn fail.

### 1.3 Đối chiếu DB live (SELECT-only)

| Đối tượng | Trạng thái live | Kết luận |
|---|---|---|
| `finalize_digital_delivery` | `v_ready := payment_status='paid' and status<>'cancelled'`; ownership service/admin/owner/guest-token; **không** `is_admin_or_lab`; ACL **không** `anon` | **ĐÓNG P0-6** |
| `orders.vcube_orders_guest_insert` | WITH CHECK đủ: token≥12, email, items, `status='pending_payment'`, stage 0, layer 0, assigned null, `payment_status in (awaiting_payment,cod)`, chặn `isPaid/status=paid` | **ĐÓNG P0-2** |
| `order_files` policies | SELECT = admin **hoặc chủ đơn**; INSERT/UPDATE = **admin only**; DELETE = admin | **ĐÓNG P0-3** |
| `storage.objects` `vcube_cad_files_order_files_read` | chủ đơn **hoặc** admin (bỏ lab) | **ĐÓNG P0-3** |
| `get_my_order_files` | `is_admin() or o.user_id = auth.uid()` | **ĐÓNG P0-3** |
| `trg_orders_stage_gate` | BEFORE UPDATE, non-admin/service: `old.stage < 3 and new.stage >= 3` ⇒ **42501** | **ĐÓNG P0-1 (nấc in)** |
| `warranty_claims` policies | staff read/update = admin **hoặc xưởng được gán đơn**; customer insert phải sở hữu `order_id`. Probe: lab read=1 (chỉ assigned), update assigned=1, update other=0, customer insert non-owned=**DENY 42501** | **ĐÓNG P0-3 (warranty)** |
| `pg_proc` `advance_order_stage` / `order_*_gate_open` | **không tồn tại** | Cổng nấc chỉ là trigger, chưa có RPC chuẩn |
| `pg_policies` `orders`/`order_items` | **vẫn 0 policy designer** | P0-9 phần “designer đọc đơn của mình” **còn hở** |
| `storage.buckets` | `cad-files`, `product-images`; **không `print-files`** | Kênh in **vẫn không mở được** |
| `orders` constraints | `payment_status ∈ {…, unpaid, **refunded**}` | **ĐÓNG — refund có chỗ ghi** |
| `orders.pricing_source` / `stage_policy_version` | **không tồn tại** | Phase 1 **chưa áp**; tiền vẫn client khai |
| `create_order_atomic` | ACL cho **anon**; `total_amount`/`unit_price` đọc thẳng từ `p_order`/`p_items` | **Tiền vẫn client khai** |

### 1.4 So sánh P0 trước/sau (chỉ mục đã thay đổi)

| P0 | R1 | R2 | Bằng chứng |
|---|---|---|---|
| P0-6 tự cấp file số | MỘT PHẦN (mới có function) | **ĐÓNG** | DEPLOYED-READ + probe unpaid=0/paid=1/forged-paid=DENY |
| P0-2 anon INSERT paid/stage/assign | MỘT PHẦN | **ĐÓNG (interim)** | DEPLOYED-READ + probe valid guest ALLOW |
| P0-3 lab đọc/tự chèn file | **HỞ NẶNG** | **ĐÓNG (gồm warranty)** | DEPLOYED-READ + probe lab=0/admin=1; warranty lab read=1 (assigned), update other=0, customer non-owned=DENY |
| P0-1 lab PATCH nấc 3 | **HỞ** | **ĐÓNG (nấc ≥3)** | DEPLOYED-READ + probe lab 2→3 DENY, admin ALLOW, lab 0→1 ALLOW |
| P0-9 attribution designer | MỘT PHẦN | **ĐÓNG (attribution + rate)** | SOURCE + 10 unit test; `designer_id` từ product→cart→order item; royalty tra theo id, thiếu id mới fallback tên |
| P0-4 verifier/bucket in | OPEN | **OPEN** | bucket `print-files` không tồn tại |
| P0-5 owner sửa/xoá file đã bán | OPEN | **OPEN** | `vcube_cad_files_digital_owner_rw` = ALL trên `digital/<uid>` |
| P0-7 ảnh listing | OPEN | **MỘT PHẦN (admin)** | admin editor đủ trường/nhiều ảnh; **designer wizard vẫn `images: []`** |
| P0-8 bán file số thiếu asset | OPEN | **ĐÓNG (publish)** | 3 cửa admin chặn publish kênh số khi 0 `digital_assets` (`digitalChannelRequiresAsset`, `countDigitalAssets` fail-closed); checkout vẫn chỉ cảnh báo |
| P0-10 royalty dòng in | OPEN | **Nhãn trung thực** | UI ghi “kênh in chưa chốt — % không áp dụng bản in”; **công thức dòng in vẫn chưa có → PO quyết** |
| P0-11 quote CAD | OPEN | **OPEN** | chỉ message JSONB |

---

## 2. Scorecard 0–100 (so sánh R1 → R2)

**Thang neo giữ nguyên:** `0` không có · `40` có luật/UI nhưng cổng thật còn hở · `60` vận hành
nội bộ có kiểm soát · `80` đủ mở bán thật · `100` đã `VERIFIED_RUNTIME` toàn bộ.

| # | Trục | W | R1 | **R2** | Δ | Đạt? | Lý do cốt lõi |
|---|---|---:|---:|---:|---:|---|---|
| a | An toàn tiền & tệp | 25% | 50 | **84** | +34 | Không | Tự cấp file + warranty + **refund/revoke** đã đóng (verify local); **tiền vẫn client khai (B-2)**, owner còn ghi đè file đã bán, policy `buyer_read` residual |
| b | Quyền actor × object | 20% | 40 | **60** | +20 | Không | Lab không đọc file số/warranty ngoài đơn; **designer vẫn 0 policy** trên `orders`/`order_items`; **lab vẫn full PII đơn (B-8)** |
| c | Vòng đời đơn in | 20% | 30 | **45** | +15 | Không | Cổng nấc + **refund writer có thật**; **không có bucket/verifier ⇒ không đơn in nào chạy được**; không accept/decline/SLA; COD vẫn cho in trước thu |
| d | Designer/catalog | 15% | 25 | **70** | +45 | Không | P0-9 + A-2/A-3/A-4/A-7 + **B-5 upload ảnh (policy+UI+11 test)**; còn **object thật NOT RUN**, chưa có resolver nguồn in |
| e | Admin vận hành | 10% | 65 | **88** | +23 | **Gần đạt** | RV-04 + A0-03/05 + **refund UI/badge (B-6)**; còn audit chung + đo đủ 17 màn mobile |
| f | Bằng chứng/runtime | 10% | 40 | **86** | +46 | **Đạt một phần lớn** | Runtime local + **một đường 14 migration** + 306 unit + evidence A-9; **production NOT RUN**, upload object thật NOT RUN |
| | **Tổng có trọng số** | 100% | **41** | **70** | **+29** | **`NOT_YET`** | 21,0 + 12,0 + 9,0 + 10,5 + 8,8 + 8,6 |

### (a) An toàn tiền & tệp — 84/100 (R1: 50)

**Đã đóng (đo được):**
1. `finalize_digital_delivery` chỉ cấp khi `paid` và chưa `cancelled`; forged `payment.isPaid`
   bị chặn từ gốc bởi guest-insert WITH CHECK; probe unpaid=0, paid=1.
2. `order_files` INSERT/UPDATE chỉ admin; SELECT chỉ admin/chủ đơn ⇒ **lab tự chèn dòng rồi ký URL
   không còn khả thi**; storage `cad-files` read + `get_my_order_files` đã bỏ lab; probe lab=0/admin=1.
3. **`warranty_claims` đã scoped:** staff read/update chỉ admin hoặc xưởng được gán đơn; customer
   insert phải sở hữu `order_id`; probe lab read=1 (chỉ assigned), update other=0,
   customer non-owned = **DENY 42501**.
4. Guest insert không còn tự khai paid/stage/assignment.
5. **Refund/revoke (B-6)** — `refund_order` + `order_refunds` + `order_files.revoked_at` +
   `payment_status='refunded'`; trigger set `payment.isPaid=false`; probe local: refunded /
   `isPaid=false` / `revoked=1` / **buyer đọc file = 0**; chặn hoàn lần 2.

**Còn hở (chặn mở bán):**
1. **Tiền vẫn client khai:** `create_order_atomic` (grant cả `anon`) ghi `total_amount` từ
   `p_order->>'total_amount'` và `unit_price/line_total` từ `p_items`; legacy `saveOrder` cũng
   `total_amount = order.payment.total`. Không có cột `pricing_source`, không reprice server.
   ⇒ Đơn 0đ/giá thấp vẫn tạo được; `confirmManualPayment` tin tổng trên đơn.
2. **Owner ghi đè/xoá file đã bán:** `vcube_cad_files_digital_owner_rw` = `ALL` trên `digital/<uid>`.
3. **Policy residual dễ vỡ:** `vcube_cad_files_buyer_read` dùng
   `o.items::text LIKE '%' || objects.name || '%'` — so khớp chuỗi con trên JSON `items`. Không mở
   cho lab, nhưng là cửa read thứ hai dựa trên dữ liệu client khai.
4. **Hoàn một phần/điều chỉnh ledger** chưa có (chỉ hoàn toàn phần + đánh dấu); nghĩa 24h do PO (C-3).

### (b) Quyền actor × object — 60/100 (R1: 40)

| Object | Kỳ vọng | Live | Kết luận |
|---|---|---|---|
| Đơn của buyer | R own | owner theo `user_id` hoặc `customer_email` | Đạt |
| File số đã mua | D theo license | `order_files` + `cad-files` chỉ chủ đơn/admin | **Đạt (mới)** |
| File số — lab | không đọc | 0 dòng (probe) | **Đạt (mới)** |
| Đơn của designer | R phần liên quan | **0 policy** | **Hở** |
| Đơn được gán — lab | R đơn của mình | `assigned_workshop_id = current_workshop_partner_id()` | Đạt, nhưng **full cột** (xem dưới) |
| Warranty | scoped job | `is_admin()` **hoặc** xưởng được gán; customer insert phải sở hữu đơn | **Đạt (mới, có probe)** |
| Ảnh listing — designer | W folder của mình | policy `product-images/<uid>/…` (B-5) | **Đạt (policy + UI; object thật NOT RUN)** |
| Nhiều vai trò | actor × resource × action | `user_profiles.role` đơn trị | Chưa có |

**Residual PII:** lab đọc `orders` được **toàn bộ cột** của đơn được gán, gồm `shipping_address`
(email/địa chỉ đầy đủ) và `secure_access_token` — token này dùng để `claim_guest_order`.
Chưa có column grant để cắt.

### (c) Vòng đời đơn in — 45/100 (R1: 30)

**Đã đóng:** `trg_orders_stage_gate` chặn non-admin/service nhảy `stage<3 → >=3` (42501);
lab 0→1 vẫn qua ⇒ nhận việc không gãy. **B-6:** `refund_order` là writer thật cho hoàn tiền +
`order_files.revoked_at` chặn tải sau hoàn (probe local buyer=0), chặn hoàn lần 2.

**Còn hở:**
1. **Không bán bản in được:** không có bucket `print-files`, không `order_print_files`, không
   verifier, không resolver `productId → tệp nguồn`. Cổng fail-closed nghĩa là **mọi đơn in đứng ở
   nấc 2**. An toàn nhưng **0 doanh thu bản in**.
2. Trigger chỉ là **một nấc**: không có state machine đầy đủ (thứ tự, lùi nấc, lý do), không có
   `advance_order_stage` RPC để mọi client đi qua một cửa.
3. Không accept/decline + lý do + SLA + reassign; QC chỉ trong RAM; không writer carrier/tracking;
   `cancelled` (huỷ đơn chưa in) vẫn chưa có writer riêng — B-6 chỉ phủ hoàn tiền.
4. **COD vẫn cho bắt đầu sản xuất trước thu tiền** (`productionRules.canStartProduction` trả true
   cho `cod`), trái quyết định “COD chưa bật” 12/11 — đây là **quyết định OPEN**, chưa tự chốt.

### (d) Designer/catalog — 70/100 (R1: 25)

**Đã đóng:**
1. **P0-9 attribution** — `product.designerId` → cart → `orders.items[].designerId` →
   `order_items.designer_id`; `products.designer_id` **thắng** snapshot (kể cả khi DB null).
2. **A-7 royalty theo id** — tra `designer_profiles.royalty_percent` bằng `designer_id`; id không có
   rate ⇒ default; **chỉ dòng không có id** mới fallback tên. Dòng in vẫn 0. **+5 test**.
3. **A-2 nhãn trung thực** — % royalty chỉ nằm trong khối tệp số; dưới giá in ghi rõ
   “kênh in chưa chốt — % không áp dụng cho bản in”.
4. **A-4 admin editor** — tạo/sửa listing đủ mô tả, 5 specs, nhiều ảnh, sellerType; publish guard giữ.
5. **A-3 publish gate asset** — helper `digitalChannelRequiresAsset` + `countDigitalAssets` fail-closed;
   admin chặn publish kênh số khi 0 `digital_assets` ở **3 cửa** (tạo mới, modal sửa, select trạng thái);
   lưu nháp vẫn được. **4 test**.
6. **B-5 designer ảnh** — policy `product-images/<uid>/…`; wizard + models manager upload
   (PNG/JPEG/WEBP ≤10MB, preview/ảnh chính/xoá), service + **11 test**. Designer **có đường gắn ảnh
   thật** để thoả publish gate (object thật chưa upload — NOT RUN).

**Còn hở:**
1. **Upload/download ảnh thật chưa chạy** (B-5 NOT RUN object) ⇒ chưa chứng minh end-to-end publish
   bằng ảnh thật.
2. **Checkout** chưa re-check `digital_assets` (chỉ cảnh báo) — publish đã chặn nên rủi ro giảm mạnh.
3. **Không resolver nguồn in của catalog** ⇒ đơn catalog không mở được cổng in.
4. Chưa có sao kê designer (không đọc được `orders`/`order_items` của mình).
5. Quote CAD chỉ là message JSONB (không amount/expiry/accept/order link).
6. `orderMoney` dòng in `designerPayoutAmount=null` — đúng vì PO chưa chốt, nhưng chưa có công thức.

### (e) Admin vận hành — 88/100 (R1: 65)

**Đã đóng:**
- **RV-04:** 4 card queue mở `/admin/orders?queue=<id>`; dispatcher lọc đúng predicate, có chip
  “Đang lọc + Bỏ lọc”, empty state nêu đúng lý do; `/admin/queue` vẫn Kanban. Browser **31/31**,
  A0 regression **23/23**, 0 pageerror.
- **A0-05:** `AdminOrderDetailPanel` có khối “Điều kiện sản xuất” (thanh toán / tệp in / phân xưởng)
  + “Việc tiếp theo”; browser production preview **21/21**, 0 pageerror, 0 tràn 390/768/1440; đơn
  stage 5 không còn báo “cổng đang đóng” sai.
- **A0-03:** `AdminProductsPanel` 797→396 dòng, tách `AdminProductEditorForm` (mô tả, 5 trường specs,
  nhiều URL ảnh, sellerType); publish guard giữ; browser mock payload đúng, 0 pageerror/tràn
  390/768/1440; **+12 unit**.
- **B-6 refund UI:** nút “Hoàn tiền” + modal lý do/số tiền, badge `refunded` ở admin và buyer,
  chặn hoàn lần 2; browser 390/768/1440 PASS.

**Còn thiếu:** audit chung cho publish/payment/order/assign/payout (chỉ có `setting_audit`);
mobile 17 màn chưa đo đủ 3 viewport.

### (f) Bằng chứng/runtime — 86/100 (R1: 40)

**Điểm mạnh:**
- **`VERIFIED_RUNTIME` trên DB trắng local** (`supabase db reset` + `psql` rollback): toàn bộ negative
  matrix P0 (anon paid, lab 2→3, lab file 0/0, finalize 0/1, warranty 1/1/0/DENY) **và B-6 refund**
  (refunded / `isPaid=false` / `revoked=1` / buyer 0).
- **Một đường apply:** **14 migration**, `#14 20261112_runtime_reconciliation.sql` gộp 6 function drift +
  containment P0-6/2/1/3 + B-5 policy + B-6 schema/RPC; DB trắng reset PASS ⇒ G7/B-1 đóng.
- Gate 24/24, unit **306**, guard call-site A-8; evidence A-9 sau fix đã ghi (`a9-run-after.json`).

**Điểm trừ:**
1. **Production chưa chạy runtime** (project `vcxarjwzbihvurpkcufa`): signed URL/object Storage thật
   chưa probe, chưa có đơn thật đi xuyên 4 bên.
2. **Upload object thật (B-5) NOT RUN** — chỉ có UI + policy + test; chưa upload/download ảnh thật.
3. Migration #14 mới áp local; **production chưa chạy chuỗi 14 file từ đầu**.

---

## 3. Điều kiện tối thiểu trước khi mở bán thật (cập nhật)

| # | Điều kiện | Tầng cần | R1 | R2 |
|---|---|---|---|---|
| S1 | Một bảng trạng thái P0 duy nhất, không còn “đã áp/chưa áp” mâu thuẫn | source | Chưa | **Đạt** (docs hợp nhất, doc-refs 0 warning) |
| S2 | UI không hứa royalty/% trên bản in khi PO chưa chốt | source | Chưa | **Đạt** (A-2: % chỉ trong khối tệp số) |
| S3 | Publish/checkout **chặn** kênh số thiếu `digital_assets` | source + unit | Chưa | **Đạt** phía publish (3 cửa, fail-closed, 4 test); checkout chỉ cảnh báo |
| S3b | Guest được hướng dẫn đúng đường tải (liên kết đơn + mã) | source | Sai | **Đạt** (browser 10/10) |
| S4 | Đường gắn ảnh thật cho listing (UI + quyền ghi) | source + deployed | Chưa | **Đạt** policy `product-images/<uid>/` + UI; **upload object thật NOT RUN** |
| S5 | Card queue mở đúng tập + “Bỏ lọc” | source | Một nửa | **Đạt** |
| D1 | P0-6 paid-only trong migration + rollback trong repo | deployed + source | Deployed, chưa source | **Đạt** — trong migration **#14**, DB trắng reset PASS |
| D2 | Guest insert chặn paid/stage/assignment | deployed | Đạt interim | **Đạt** |
| D3 | P0-3 file scope | deployed | Chưa | **Đạt** |
| D4 | P0-1 nấc in | deployed | Chưa | **Đạt (≥3)** |
| D5 | Giá/fulfillment đơn paid do **server** quyết | deployed | Chưa | **Chưa** |
| D6 | `print-files` + `order_print_files` + verifier scoped | deployed | Chưa | **Chưa** |
| D7 | Catalog print source resolver (hoặc PO chốt MVP không bán in) | deployed + PO | Chưa | **Chưa** |
| D8 | Refund/cancel writer + thu hồi quyền tải | deployed + PO | Chưa | **Đạt (local)** — `refund_order` + `revoked_at`; buyer 0 sau hoàn; **nghĩa 24h vẫn OPEN (C-3)** |
| R1 | Negative: digital 0đ/unpaid/forged-paid; lab B file A; lab PATCH 2→3 | runtime | 0 | **Đạt trên DB trắng local** (rollback); production 0 |
| R2 | Positive: guest checkout; paid cấp đúng file; lab được gán ký URL 300s | runtime | 0 | **Một phần** — guest + paid cấp file PASS (local); **signed URL thật chưa probe** |
| R3 | Một đơn thật đi hết 4 bên | runtime | 0 | **0** |
| R4 | Browser 390/1440 trên **bản deploy** | runtime | 0 | **0** |

**Đọc bảng này:** 13 điều kiện đã đạt hoặc đạt một phần (S1–S5, D1/D2/D3/D4, D8-local, R1-local …).
Phần còn lại đúng là điều kiện “mở bán thật”: **tiền server (D5)**, **cung in (D6/D7)**, và
**chứng minh trên production** (R2-signedURL, R3, R4). Vì vậy `NOT_YET`.

---

## 4. P0/P1 còn chặn PO satisfaction — phân loại theo người giải được

### (a) Agent làm được ngay — **TRỐNG (không còn việc sản phẩm/code)**

Toàn bộ A-1…A-9 đã đóng: A-1 docs, A-2 nhãn royalty, A-3 publish gate asset, A-4 admin editor,
A-5 guest copy, A-6 order detail, A-7 royalty theo id, A-8 guard call-site, A-9 loading/empty/error.
Evidence A-9 sau fix (63/63) đã ghi vào `W1-QA-EVIDENCE §10` (`a9-run-after.json`).
**Không còn thay đổi source nào chờ agent** để tiến gần `PO_SATISFIED`; mọi blocker còn lại đều cần
DB owner (b) hoặc PO (c).

### (b) Cần DB owner / migration / staging (agent chuẩn bị draft, owner duyệt)

| ID | Việc | Đóng | Vì sao cần DB |
|---|---|---|---|
| B-2 | **Server-priced checkout**: thêm `orders.pricing_source`/`stage_policy_version`; `create_order_atomic` đọc giá từ `products`/rate card, **bỏ** tin `p_items.total_amount/unit_price`; revoke đường ghi tổng từ client | **D5** | RPC/DDL + backfill |
| B-3 | **`print-files` bucket + `order_print_files` + policy + verifier** scoped `orderId+itemId+object version/checksum` | **D6** | Bucket/policy/Storage |
| B-4 | **Designer read** `orders`/`order_items` của mình (policy hoặc view `designer_order_lines`) + RPC sao kê | P0-9 | RLS |
| B-7 | **Thu hẹp `vcube_cad_files_digital_owner_rw`**: designer không update/delete object đã bán | P0-5 | Storage policy |
| B-8 | **Giảm PII cho lab**: column grant trên `orders` (bỏ `shipping_address`, `secure_access_token` khỏi SELECT của lab) | Trục b | GRANT theo cột |
| B-9 | **Chạy negative/positive trên production/staging thật** (JWT 4–5 vai trò, object, signed URL 300s, đơn fixture) + log/cleanup | **R1–R4** | Môi trường + role |
| B-10 | **Dọn policy residual** `vcube_cad_files_buyer_read` (bỏ so khớp chuỗi con `items::text`) | Trục a | Policy |
| B-11 | **Catalog print source resolver** (`productId → tệp nguồn`) + eligibility checkout | **D7** | Schema + policy |

> **Đã đóng trong vòng này:** **B-1** (migration #14 gộp drift + containment; DB trắng reset PASS),
> **B-5** (policy `product-images/<uid>/` + UI + 11 test), **B-6** (`refund_order` + `revoked_at` +
> `order_refunds` + `payment_status='refunded'`; probe local buyer=0).

### (c) Cần quyết định PO (tài liệu này **không** chọn phương án)

| ID | Quyết định | Chặn gì | Nếu chưa chốt thì |
|---|---|---|---|
| C-1 | Designer hưởng **% trên bản in** hay chỉ tệp số? Trên base nào? | `orderMoney` dòng in, payout (nhãn đã đúng — A-2) | Giữ nhãn “chỉ tệp số”, **không** mở royalty dòng in |
| C-2 | **License mẫu** (cá nhân/thương mại, cấm chia sẻ/bán lại) | publish/entitlement/refund | Không công bố điều khoản; giữ `license_type` nội bộ |
| C-3 | Nghĩa **24h refund**: hạn gửi yêu cầu / thời gian chờ / mốc bắt đầu hoàn; ai duyệt; log download | chính sách hoàn (writer B-6 đã có, chưa có luật) | Không hứa “hoàn trong 24h” trên UI |
| C-4 | **COD**: bật hay không; nếu bật thì có cho in trước thu? | `canStartProduction`, start print | Khoá COD trong checkout/UI hoặc ghi rõ “chưa hỗ trợ” |
| C-5 | **Provider/payout/ledger/kỳ settlement** | B-6, A3-02/03/04 | Không hiện “đã trả”; chỉ trạng thái nội bộ |
| C-6 | **MVP có bán bản in không?** Nếu không: khoá kênh in trong UI/checkout | D6/D7, B-11 | Kênh in tiếp tục “đóng im lặng” ⇒ khách thấy nút nhưng không đơn nào chạy |
| C-7 | **Guest mua file số** có cho phép? (code đã có `claim_guest_order`) | entitlement/claim | Giữ claim bằng mã đơn + token (copy đã đúng, S3b) |
| C-8 | Ai xác nhận giao hàng, carrier/tracking lưu ở đâu? | Vòng đời đơn in | Ngoài W1, không chấm |
| C-9 | Version do ai tạo/duyệt; có cấm xoá product khi còn đơn active? | A2-01 | Ngoài W1, không chấm |

---

## 5. Top 3 việc lớn nhất (theo thứ tự tác động)

1. **Đưa tiền về server (B-2).**
   Điều kiện *bắt buộc* của “mở bán thật”: `total_amount`/`unit_price` vẫn do client gửi ở cả
   `create_order_atomic` lẫn legacy `saveOrder`; cột `pricing_source` đã có từ #14 (mặc định `legacy`) nhưng chưa reprice server.
   Refund/revoke đã xong nên đây là **lỗ hổng tiền duy nhất còn lại**.
2. **Chốt và đóng kênh cung (B-3 + B-11 **hoặc** C-6).**
   Nếu bán in: cần `print-files` + verifier + resolver nguồn catalog. Nếu MVP **không** bán in:
   PO chốt và UI/checkout khoá kênh in rõ ràng — hiện trạng “nút bấm được nhưng mọi đơn đứng nấc 2”
   là tệ nhất cho niềm tin.
3. **Chứng minh trên production (B-9).**
   Đã có `VERIFIED_RUNTIME` trên **DB trắng local** + một đường 14 migration; còn thiếu: chạy cùng bộ
   probe trên project thật (JWT 4–5 vai trò, object Storage thật, signed URL 300s, upload ảnh thật).

> Ba việc này **không thay nhau**: (1) là tiền, (2) là cung, (3) là bằng chứng. PO satisfaction cần
> cả ba. Nhóm (a) đã trống ⇒ **không còn gì agent tự làm** để tăng điểm; chỉ còn (b)/(c).

---

## 6. Kết luận

### `NOT_YET` — 70/100

**Đã tiến bộ thật và đo được:** 4 containment P0 (+ warranty) **và B-6 refund/revoke** verify runtime
trên DB trắng local (anon paid DENY, lab file 0, finalize 0/1, refunded/revoked/buyer 0); **một đường
14 migration** apply sạch; B-5 designer upload ảnh (policy+UI+11 test); attribution + royalty theo
`designer_id`; publish kênh số chặn thiếu asset; A-8 guard; RV-04 + A0-03/05 + guest copy; gate 24/24,
**unit 306**. Nhóm (a) **trống**.

**Vẫn chưa đủ mở bán thật vì 3 khoảng trống (đều ngoài tay agent):**
1. **Tiền không do server quyết** (D5) — `total_amount`/`unit_price` vẫn client gửi.
2. **Không bán được bản in** (D6/D7) — thiếu bucket/verifier/resolver nguồn in.
3. **Production chưa verify** (0 runtime trên project thật; signed URL/upload ảnh thật chưa probe) +
   **PII lab (B-8)**.

### Điều kiện để chuyển `PO_SATISFIED`

PO chỉ nên chuyển khi **đồng thời** có:
- (i) B-2 lên DB: đơn paid luôn có tổng do server chốt (refund/revoke B-6 đã xong + verify local);
- (ii) một quyết định cung: hoặc B-3+B-11 hoàn chỉnh (bán in được), hoặc C-6 (khoá kênh in rõ);
- (iii) B-9: **production** runtime (không chỉ local): R1 toàn bộ + R2 signed URL 300s thật + upload
  ảnh thật + một đơn đi xuyên 4 bên; log/cleanup, không log JWT/URL;
- (iv) B-8: column-grant PII cho lab (bỏ `shipping_address`/`secure_access_token`);
- (v) PO chốt tối thiểu C-1/C-2/C-3/C-4/C-6 (royalty in, license, 24h refund, COD, có bán in không).

### Điều kiện mở lại đánh giá

Một snapshot **đóng băng** (working tree sạch, `npm run check` xanh) + **log runtime trên production**
(B-2/B-6/B-9). Đã có runtime trên DB trắng local — đó là điều kiện **cần**, chưa **đủ** để ký mở bán.
Các mục OPEN (C-1..C-9) vẫn do PO quyết; điểm số R2 **không** suy ra phương án nào trong số đó.

---

## Phụ lục A — Bằng chứng đo trong lượt này

**Mốc**
- HEAD `bce9154` · `supabase/migrations/*.sql` = **14** (`#14 20261112_runtime_reconciliation.sql`).
- `docs/security/applied/` giữ bản đã chạy tay (containment, warranty, B-5, B-6) để đối chiếu; **nguồn
  tái lập là #14**.

**Gate tự chạy**
- `npm run test:unit` → `# tests 306 · # pass 306 · # fail 0`.
- `npm run lint` → exit 0.
- `npm run check` → 24/24 OK; kết luận “KHÔNG TỆ HƠN BASELINE”.

**DB trắng local — `VERIFIED_RUNTIME` (Docker, `supabase db reset` + `psql` + rollback, KHÔNG production)**
- Nguồn: `W1-EXECUTION-REPORT §5d`, `docs/security/migration-reconciliation/RESTORE-WHITE-DB.md`.
- Apply sạch **14 migration** (containment + B-5 policy + B-6 schema/RPC trong #14); baseline đã sửa
  **3 lỗi thứ tự DDL** (chỉ thứ tự).

| Probe | Kết quả |
|---|---|
| anon INSERT order `paid` | **DENIED 42501** |
| anon INSERT guest hợp lệ | **ALLOW** |
| lab PATCH 2→3 | **DENIED** |
| lab PATCH 0→1 | **ALLOW** |
| admin PATCH 2→3 | **ALLOW** |
| lab `order_files` / RPC | **0 / 0** |
| admin `order_files` / RPC | **1 / 1** |
| finalize unpaid / paid | **0 file / 1 file** |
| warranty lab read / update-assigned / update-other / customer-non-owned | **1 / 1 / 0 / DENY 42501** |
| **refund** | `refunded` / `isPaid=false` / `revoked=1` / **buyer đọc file = 0**; hoàn lần 2 bị chặn |
| **B-5 policy** | write `product-images/<uid>/…` cho designer; UI upload/preview/xoá (object thật NOT RUN) |

**DB chỉ đọc (project `vcxarjwzbihvurpkcufa`)**

| Probe | Kết quả |
|---|---|
| `pg_policies order_files` | SELECT `is_admin() OR o.user_id = auth.uid()`; INSERT/UPDATE `is_admin()`; DELETE admin |
| `pg_policies storage.objects cad-files` | `vcube_cad_files_order_files_read` = chủ đơn/admin (bỏ lab); còn `buyer_read` so khớp chuỗi con `items::text`; `digital_owner_rw` = ALL |
| `pg_proc finalize_digital_delivery` | paid-only + `status<>'cancelled'` + ownership 4 nhánh; `search_path=public,pg_temp` |
| ACL `finalize` / `get_my_order_files` | `postgres, authenticated, service_role` (không `anon`) |
| `pg_trigger orders` | 4 trigger: broadcast, **stage_gate**, protect columns, touch |
| `pg_proc fn_orders_stage_gate` | chặn `old<3 and new>=3` cho non-admin/service (42501) |
| `pg_policies orders/order_items` | admin/owner/workshop; **0 designer** |
| `pg_policies warranty_claims` | customer own read/insert; admin **hoặc xưởng được gán** |
| `storage.buckets` | `cad-files` (private, 150MB), `product-images` (public, 10MB); **không `print-files`** |
| `orders` CHECK | `payment_status` ∈ {awaiting_payment, paid, cod, cancelled, unpaid, **refunded**} |
| `information_schema.columns` | **không có** `orders.pricing_source` / `stage_policy_version` (B-2 chưa áp) |
| `pg_proc` / bảng | **27 function · 34 bảng**; chuỗi 14 migration định nghĩa đủ ⇒ **0 drift** |
| `create_order_atomic` body | grant `anon`; `total_amount` ← `p_order->>'total_amount'`; items ← `p_items` |
| `warranty_claims` probe | lab read=1 (chỉ đơn được gán), update assigned=1, update other=**0**, customer insert non-owned=**DENY 42501** |

**Browser (kế thừa báo cáo cuối, không tự chạy lại)**
- RV-04: 4 card queue mở đúng `/admin/orders?queue=…`; dispatcher lọc đúng predicate; chip
  “Đang lọc + Bỏ lọc”; empty state đúng lý do; `/admin/queue` giữ Kanban. **31/31**, A0 **23/23**,
  0 pageerror.
- A0-05: khối “Điều kiện sản xuất” (thanh toán / tệp in / phân xưởng) + “Việc tiếp theo”;
  production preview **21/21**, 0 pageerror, 0 tràn 390/768/1440; stage 5 không báo “cổng đang đóng”.
- A0-03: editor mới payload đúng (mô tả/specs/nhiều ảnh/sellerType), 0 pageerror, 0 tràn
  390/768/1440; publish guard giữ.
- A-9: **63/63 PASS** sau fix A9-F1/F2 (`/admin/products` skeleton khi delay, `role=alert` + “Thử lại”
  khi 500; admin orders/overview/lab queue 390/768/1440); evidence đã ghi `W1-QA-EVIDENCE §10`
  (`a9-run-after.json`).
- Guest copy: OrderSuccess hướng dẫn “Tài khoản → Liên kết đơn khách + mã đơn/mã truy cập”;
  **10/10**, 0 pageerror.
- Tài liệu: `check-doc-refs` 0 warning; `npm run check` 24/24; unit **306/306**.

**Source đã đối chiếu**
- `supabase/migrations/20260901_baseline_schema.sql` — **sửa 3 lỗi thứ tự DDL** (warranty_claims/
  order_files sau `orders`; `designer_profiles` trước DO constraint) để DB trắng apply sạch; không đổi cột.
- `src/backend/supabase/digitalAssets.ts` — `countDigitalAssets` (fail-closed, 0 khi lỗi/không có);
  `src/frontend/components/admin/AdminProductsPanel.tsx` — `digitalChannelRequiresAsset` chặn publish
  kênh số khi 0 asset ở 3 cửa (tạo mới, modal sửa, select trạng thái), cho lưu nháp.
- `tests/unit/printFileCallSites.test.ts` — **A-8** quét `src/**`, fail nếu `evaluatePrintFileGate`/
  `canStartPrinting`/`printFileGateFields` nhận verification ngoài allowlist (đã tự chứng minh FAIL).
- `src/backend/services/orderMoney.ts` — `designerId = meta ? meta.designerId ?? null : item.designerId ?? null`;
  dòng in `designerPayoutAmount=null` (PO chưa chốt).
- `src/backend/services/orderService.ts` — tra `id` + `productId`; `products.designer_id` thắng snapshot;
  **A-7:** `getDesignerRoyaltyByIds(designer_id)` là nguồn chính, id không rate ⇒ default, chỉ dòng
  không có id mới fallback tên; cảnh báo dòng số thiếu chủ; `order_files` chỉ khi có `storage_path` thật.
- `src/frontend/views/CheckoutView.tsx` — `total_amount`/`price` từ client; snapshot `designerId`.
- `src/frontend/views/ProductDetailView.tsx` — hai CTA “Đặt in 3D” / “Mua tệp CAD”, khoá theo
  `pricePhysical`/`priceDigital`, copy giải thích lý do khoá.
- `src/frontend/components/designer/DesignerUploadWizardTab.tsx` — `images: []` (P0-7 phía designer còn);
  **A-2:** % royalty chỉ trong khối tệp số, ghi rõ “% này không áp dụng cho bản in”.
- `src/frontend/components/admin/AdminProductEditorForm.tsx` (mới) — mô tả, 5 specs, nhiều URL ảnh,
  sellerType; `AdminProductsPanel` 797→396 dòng; publish guard giữ.
- `src/frontend/lib/productionRules.ts` — `canStartProduction` trả true cho COD.
- `src/frontend/lib/adminQueues.ts` + `tests/unit/adminQueues.test.ts` — 4 queue.
- `tests/unit/orderMoney.test.ts` — **+10 test** khoá attribution + royalty theo id.
- `src/frontend/views/OrderSuccessView.tsx` — **đã sửa**: bỏ “Đăng nhập bằng email…”, trỏ
  “Tài khoản → Liên kết đơn khách” + mã đơn/mã truy cập.
- `src/frontend/components/admin/orders/AdminOrderDetailPanel.tsx` — **đã có** khối “Điều kiện sản
  xuất” 3 mục + “Việc tiếp theo”.

## Phụ lục B — Docs drift (đã đóng trong vòng này)

| Tài liệu | Trước | Trạng thái |
|---|---|---|
| `W1-SECURITY-REVIEW.md §0` | “DRAFT · CHƯA ÁP” cho P0-1/2/3/6 | **ĐÃ SỬA** — ghi “đã áp” theo DB |
| `MASTER-PLAN-V3.1-STATUS.md §4f` | “Security drafts … **DRAFT, chưa áp**” | **ĐÃ SỬA** — ghi “đã áp” |
| `W1-TASK-CARDS.md §8` | RV-04 “DEFER” | **ĐÃ SỬA** — RV-04 đóng |
| `W1-TASK-CARDS.md §7/§8` | unit 250/251 | **ĐÃ SỬA** — 306/306 |
| `W1-TASK-CARDS.md §7` | “`warranty_claims` lab-wide” | **ĐÃ SỬA** — scoped theo xưởng được gán |
| `W1-EXECUTION-REPORT §5b` | “warranty vẫn `is_admin_or_lab()`” | **ĐÃ SỬA** — scoped + probe DENY |

## Phụ lục C — Vì sao không tự chốt mục OPEN

| OPEN | Ảnh hưởng acceptance | Tài liệu này làm gì |
|---|---|---|
| Royalty bản in | `orderMoney` dòng in + lời hứa UI | Chỉ nêu gap + điều kiện (C-1) |
| License mặc định | Entitlement/refund/quote | Chỉ nêu điều kiện (C-2) |
| Nghĩa 24h refund | State machine + revoke + log | Chỉ nêu điều kiện (C-3) |
| COD in trước thu | `canStartProduction` | Chỉ nêu mismatch (C-4) |
| Provider/payout | Ledger, “đã trả” | Chỉ nêu điều kiện (C-5) |
| MVP bán in? | Mở/khoá kênh in | Chỉ nêu 2 nhánh (C-6) |

> Điểm R2 đo **mức sẵn sàng mở bán**, không đo mức “đúng ý PO” của lựa chọn chưa chốt.
