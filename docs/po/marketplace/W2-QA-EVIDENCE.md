<!-- doc-meta: status=active; verified=2026-11-12; owner=vcube-qa; scope=tests+docs-only; release_status=NOT_YET -->
# W2-QA-EVIDENCE — baseline test + ma trận âm/dương (W2-A)

> Vai trò: **vcube-qa** (read-only với `src/**`, không commit/push, không ghi DB).
> Nhãn bằng chứng: **R** = đo runtime · **S** = policy/function trong source · **N** = `NOT RUN`.
> Browser/DB local **không** được gọi là production. Mọi thứ không chạy ghi `NOT RUN`, không suy đoán.

## 1. Môi trường

| Hạng mục | Giá trị đo được |
|---|---|
| Repo | `/home/agent/workspace/Vcube`, branch `main`, working tree **dirty** (đang ở giữa W2-A) |
| Node / npm | v22.22.1 / 9.2.0 |
| Dev server | `http://localhost:3000` → **HTTP 200** (`curl`, 2026-11-12) |
| Supabase | project `vcxarjwzbihvurpkcufa` — **remote, KHÔNG phải local**; chỉ đọc (anon key, không `--writes`) |
| Migration đang có | #1–#14 (`supabase/migrations/`), chưa áp #15 |
| Browser | Playwright MCP (Chromium), 2 viewport 390×844 và 1440×900 |

> ⚠️ Không có Supabase **local** trong phiên này. Mọi phép thử cần JWT theo vai trò ⇒ `NOT RUN` (không được ghi vào project remote).

## 2. Gate baseline — số thật

| # | Lệnh | Kết quả | Số đo |
|---:|---|---|---|
| 1 | `npm run lint` (`tsc --noEmit`) | **PASS** | 0 lỗi TypeScript |
| 2 | `npm run test:unit` | **PASS** | **306 test / 95 suite / 0 fail** (trước khi thêm test) |
| 3 | `node scripts/check-max-lines.mjs` | **PASS** | quét 260 file · >800 dòng: 20 (baseline 21) · RC=0 |
| 4 | `node scripts/check-doc-refs.mjs` | **PASS (advisory)** | lần 1: 182 doc · link chết 0 · path backtick sai **0** · RC=0<br>lần 2 (sau khi ghi file này): path sai **2**, đều ở `docs/po/marketplace/W2-TASK-CARDS.md:54-55` (path "docs/security/w2-" bị ngắt dòng; "w2-print-files.draft.sql" chưa tồn tại). **Không phải file của QA**, advisory RC=0 |
| 5 | `npm run test:unit` (sau khi thêm test §6) | **PASS** | **308 test / 96 suite / 0 fail** |
| 6 | `node scripts/verify-rls.mjs` (read-only) | **PASS** | **30 PASS · 0 FAIL · 0 SKIP · 1 INFO** |

Không chạy trong lượt này: `npm run build`, `npm run check` (gate tổng), `po:audit` — xem §8.

## 3. Browser smoke — 5 route × 2 viewport

Điều kiện PASS: HTTP 200 · `document.documentElement.scrollWidth <= innerWidth + 1` · đúng 1 `<h1>` · 0 `pageerror`.

| Route | 390×844 HTTP | 390 scrollW/innerW | 390 h1 | 390 pageerror | 1440×900 HTTP | 1440 scrollW/innerW | 1440 h1 | 1440 pageerror |
|---|---|---|---|---|---|---|---|---|
| `/` | 200 | 390/390 | 1 | 0 | 200 | 1440/1440 | 1 | 0 |
| `/explore` | 200 | 390/390 | 1 | 0 | 200 | 1440/1440 | 1 | 0 |
| `/cart` | 200 | 390/390 | 1 | 0 | 200 | 1440/1440 | 1 | 0 |
| `/checkout` | 200 | 390/390 | 1 | 0 | 200 | 1440/1440 | 1 | 0 |
| `/tracking` | 200 | 390/390 | 1 | 0 | 200 | 1440/1440 | 1 | 0 |

**10/10 ô PASS.** Heading thật mỗi trang: `/` = "CHẾ TÁC CƠ KHÍ IN 3D CÔNG NGHIỆP CHÍNH XÁC" · `/explore` = "Bộ Sưu Tập & Bản Vẽ Kỹ Thuật CAD" · `/cart` = "Giỏ Hàng" · `/checkout` = "Thanh Toán" · `/tracking` = "Tra Cứu Đơn Hàng".

Console (R): **0 error**, 4 warning — toàn bộ là dữ liệu trống trên DB đích: `site_content` rỗng và `pricing_configs` rỗng (`getSiteContent`/`getPricingConfig`). Không phải lỗi code, nhưng nghĩa là **trang render bằng nội dung fallback**, không phải dữ liệu DB.

Lưu ý (R): `verify-rls` báo `anon đọc products đã publish` = **0 dòng** ⇒ catalog thật đang trống; smoke `/explore` chỉ chứng minh khung trang, **không** chứng minh có listing.

## 4. RLS runtime read-only (anon) — bằng chứng nền

30 PASS / 0 FAIL. Các dòng then chốt:

| Phép thử | Kết quả | Ý nghĩa cho ma trận §5 |
|---|---|---|
| anon đọc `orders` | PASS 0 dòng | anon không đọc đơn ⇒ ALLOW/deny ở tầng bảng đúng |
| anon đọc `user_profiles` / `payment_transactions` | PASS 0 dòng | — |
| anon đọc `order_items` / `cart_items` / `digital_assets` | PASS bị chặn **42501** | nền cho mọi case anon = **DENY** |
| anon `designer_profiles` (bảng + cột bank/tax) | PASS 42501 | SEC-01 còn hiệu lực |
| anon `open_design_requests`, `designer_payout_info` | PASS 42501 | — |
| RPC tra cứu đơn với token sai | PASS 0 dòng | token là cổng thật |
| storage liệt kê `cad-files` / `product-images` | PASS 0 file | anon không liệt kê được object |

## 5. Ma trận test âm/dương (fixture + kỳ vọng)

Quy ước: **Expected** = hành vi đích của hợp đồng; **Source** = source hiện tại cho phép/chặn gì; **Runtime** = đã đo hay chưa.
Actor: `anon`, `buyerA/buyerB`, `designerA/designerB`, `labA/labB`, `admin`.

### 5.1 Đọc đơn (`orders` SELECT)

| ID | Fixture | Expected | Source hiện tại | Runtime |
|---|---|---|---|---|
| O-1 | anon, bất kỳ đơn | **DENY** | không có policy SELECT cho anon (§`orders` harden) | **R: DENY** (0 dòng) |
| O-2 | buyerA, đơn của A | **ALLOW** | owner policy | N (cần JWT buyer) |
| O-3 | buyerB, đơn của A | **DENY** | owner policy không khớp `user_id` | N |
| O-4 | labA, đơn `assigned_workshop_id=labA` | **ALLOW** (đúng phạm vi) | chỉ khi khớp assignment | N |
| O-5 | labB, đơn của labA | **DENY** | — | N |
| O-6 | designerA, đơn có item của A | **DENY** (target: ALLOW theo C2-02) | **0 policy designer trên `orders`** | N — đây là GAP C2-02 |
| O-7 | admin, mọi đơn | **ALLOW** | `is_admin()` | N |

### 5.2 Ghi đơn / chống mạo danh & forged paid

| ID | Fixture | Expected | Source hiện tại | Runtime |
|---|---|---|---|---|
| W-1 | anon INSERT đơn có `status='paid'`, `payment.isPaid=true` | **DENY** | policy guest insert ép `status='pending_payment'`, `payment_status in ('awaiting_payment','cod')`, chặn `payment->>'isPaid'='true'` / `payment->>'status'='paid'` (#14 L780-796) | N |
| W-2 | anon INSERT đơn `total_amount=0` + item digital | **ALLOW** (đơn 0đ vẫn tạo được) nhưng **DENY cấp file** | insert cho phép; `finalize_digital_delivery` chỉ cấp khi `payment_status='paid'` (#14 L745-746) | N |
| W-3 | anon INSERT với `user_id` của người khác | **DENY** | `user_id is null or = auth.uid()` | N |
| W-4 | anon INSERT `secure_access_token` ngắn (<12) | **DENY** | policy yêu cầu ≥12 | N |
| W-5 | buyerA UPDATE `payment_status='paid'` trên đơn mình | **DENY** | không có policy UPDATE cho buyer | N |
| W-6 | labA PATCH thẳng `status_stage_index` 0→3 | **DENY** | trigger `fn_orders_stage_gate` raise 42501 (#14 L844-857) | N (lab PATCH) |
| W-7 | labA PATCH 0→1 | **ALLOW** | gate chỉ chặn bước vào ≥3 | N |
| W-8 | labA PATCH 3→4 khi chưa đủ hồ sơ tệp in | **ALLOW** (gate chỉ chặn 0→3) | `fn_orders_stage_gate` chỉ so `<3 → >=3` | N — **lỗ biên cần verifier B-3** |
| W-9 | admin xác nhận tiền `confirm_payment_atomic` | **ALLOW** | chỉ admin/service_role (#14 L333) | N |
| W-10 | buyer tự gọi `confirm_payment_atomic` | **DENY** 42501 | cùng chỗ | N |

### 5.3 Quyền tệp số (`order_files` / `digital_assets` / storage `cad-files`)

| ID | Fixture | Expected | Source hiện tại | Runtime |
|---|---|---|---|---|
| F-1 | anon đọc `digital_assets` / `order_files` | **DENY** | revoke anon + admin/owner policy | **R: DENY 42501** |
| F-2 | buyerA, đơn paid, file digital | **ALLOW** | `vcube_order_files_buyer_read` (owner) | N |
| F-3 | buyerB đọc file của đơn A | **DENY** | owner-only | N |
| F-4 | buyerA, đơn **refunded** | **DENY** | policy lọc `revoked_at is null`; `refund_order` set `revoked_at` (#14 L969-975, L1006-1007) | N |
| F-5 | labA đọc file của bất kỳ đơn | **DENY** | P0-3 **đã contained**: buyer_read/storage = `is_admin()` hoặc owner, bỏ `is_admin_or_lab` (#14 L798-820) | N |
| F-6 | designerA đọc `digital_assets` của A | **ALLOW** | `designer_id = auth.uid()` | N |
| F-7 | designerB đọc asset của A | **DENY** | cùng policy | N |
| F-8 | designerA **ghi đè** asset đã bán (version N) | **DENY** (bất biến version) | **ALLOW** — policy `for all` không có guard “đã bán”, bảng không có cột version | N — **GAP B-7/C1-02a** |
| F-9 | buyer đã mua version N; designer thêm N+1 (path mới) | **ALLOW** N · **DENY** N+1 | `order_files` unique `(order_id, storage_path)`, `on conflict do nothing` ⇒ N+1 không tự vào | N |
| F-10 | buyer N; designer ghi đè **cùng path** bằng bytes N+1 | **DENY** (đáng lẽ phải khoá) | **ALLOW** — signed URL trỏ cùng path ⇒ buyer nhận bytes mới | N — cùng gốc F-8 |
| F-11 | admin đọc/hoàn tiền | **ALLOW** | `is_admin()` + `refund_order` | N |

### 5.4 Khách vãng lai + token

| ID | Fixture | Expected | Source hiện tại | Runtime |
|---|---|---|---|---|
| G-1 | anon + token đúng, gọi `finalize_digital_delivery` | **DENY** (hiện tại) / target ALLOW sau claim | `revoke ... from anon`, chỉ grant `authenticated` (#14 L577-579) | N — xác nhận GAP C2-03: guest không tự lấy được file, checkout chỉ toast “xem Thư viện tệp” |
| G-2 | anon + token sai/ngắn | **DENY** | raise 42501 / 22023 | N (RPC token sai đã đo 0 dòng ở tầng tra cứu) |
| G-3 | user đã login gọi `claim_guest_order(token)` | **ALLOW** | yêu cầu `auth.uid()`, token ≥12, `user_id is null or self` | N |
| G-4 | anon gọi `claim_guest_order` | **DENY** | raise 42501 nếu `v_uid is null` | N |
| G-5 | userB claim đơn đã thuộc userA bằng token của A | **DENY** | `user_id is null or user_id = v_uid` | N |

### 5.5 Payment → trạng thái sản xuất (unit-testable, đã đo)

| ID | Fixture | Expected | Kết quả |
|---|---|---|---|
| P-1 | `paymentStatus='paid'` | **ALLOW** sản xuất | PASS (unit) |
| P-2 | `paymentStatus='unpaid'` | **DENY** | PASS (unit) |
| P-3 | `paymentStatus='refunded'` **+ `isPaid=true` còn sót** | **DENY** | PASS (unit, test mới §6) |
| P-4 | `paymentStatus='cod'` | **ALLOW** (giả định tạm, chờ PO C-4) | PASS (unit) |

> P-3 là case quan trọng: `refund_order` chỉ đổi `payment_status`/`payment.status` mà **không** xoá `payment.isPaid` (#14 L1005-1008). Guard `refunded` trong `isPaidPayment` là thứ duy nhất chặn lab/admin bắt đầu in lại đơn đã hoàn tiền.

## 6. Lỗ hổng test đã rà & đóng

**Câu hỏi:** có unit test nào phủ `isPaidPayment` với `payment_status='refunded'` không?
**Trả lời: KHÔNG.** Trước lượt này `tests/unit/productionRules.test.ts` chỉ phủ `canStartPrinting` / `canSaveLayerProgress` / `blocksEnteringPrinting`; `isPaidPayment` (guard ở `src/frontend/lib/productionRules.ts:31-35`, dòng 33 `refunded`) không có test nào. `grep -rn "isPaidPayment" tests/` = 0 kết quả.

Đã thêm **2 test** (không sửa `src/**`), vào `tests/unit/productionRules.test.ts`:

```ts
describe('isPaidPayment — refunded thắng mọi cờ isPaid còn sót', () => {
  test('payment_status=refunded ⇒ KHÔNG coi là đã trả, kể cả isPaid=true', ...);
  test('paid/cod vẫn đúng nhánh cũ', ...);
});
```

Kết quả: file riêng **14 test PASS**; toàn bộ **308 test / 96 suite / 0 fail** (từ 306).

## 7. Phát hiện cần bàn giao (FACT, chưa sửa)

1. **#14 định nghĩa `finalize_digital_delivery` HAI lần** — bản đầu `L486` (còn cho phép `exists digital item`, tức P0-6), bản sau `L705` đã contained (`payment_status='paid' and status<>'cancelled'`, `L745-746`). Bản sau thắng vì chạy sau. **Rủi ro:** ai đó sửa/di chuyển block theo thứ tự khác là **mở lại P0-6**. Nên xoá bản `L486-585` hoặc thêm comment “SUPERSEDED”.
2. **`get_my_order_files` cũng 2 bản** (`L586` còn `is_admin_or_lab`, `L825` đã contained `is_admin`). Cùng rủi ro thứ tự.
3. **Grant đứng TRƯỚC định nghĩa cuối** (`L577-579` trước `L705`). `create or replace` giữ ACL nên hiện tại vẫn đúng, nhưng nếu tách file/migration sau này thì ACL có thể trôi.
4. **`OBJECT-ACCESS-MATRIX.md` đã lạc hậu**: nói P0-3 còn mở ở `order_files` + storage + `get_my_order_files`, nhưng #14 đã contained cả 3 (`L798-820`, `L823-841`). Đề nghị PO cập nhật matrix (tôi không sửa file của PO).
5. **Chính sách `orders` INSERT lệch với RPC**: policy chỉ cho `('awaiting_payment','cod')` (`L794`) trong khi `create_order_atomic` cho thêm `'unpaid'` (`L143`). Đơn `unpaid` tạo qua RPC sẽ **không** tạo được qua INSERT trực tiếp — cần chốt một nguồn.
6. **`fn_orders_stage_gate` chỉ chặn 0→3**, không chặn 3→4 khi thiếu hồ sơ (W-8). Cần verifier B-3 trước khi coi là “cổng in”.
7. **Legacy checkout vẫn là đường mặc định**: `VITE_ATOMIC_ORDER` chưa set ⇒ `orderService.createOrder` → `dbService.saveOrder` (L78), `total_amount` do client khai (C1-01 chưa xong). Guard forged-paid hiện nằm ở **RLS**, không ở service.

## 8. NOT RUN (và lý do)

| Hạng mục | Lý do |
|---|---|
| Mọi case cần JWT theo vai trò (§5.1–5.4 trừ dòng có **R**) | Không có Supabase **local**; project đích là remote, không được ghi/tạo user |
| lab PATCH `status_stage_index` thật | cần 2 phiên JWT (lab + đơn được gán) |
| Storage upload/download thật, signed URL hạn | cần object + service_role |
| Refund end-to-end trên DB | là WRITE, không được phép |
| ~~`npm run build`~~ | **đã chạy bởi verifier** (cuối wave): PASS (`✓ built in 14.50s`) |
| ~~`npm run check`~~ | **đã chạy bởi verifier**: PASS 24/24, không hồi quy baseline |
| 768px viewport | task yêu cầu 390/1440; 768 chưa đo |

## 9. Lệnh đã chạy (nguyên văn)

```bash
cd /home/agent/workspace/Vcube
curl -s -o /dev/null -w "%{http_code}" --max-time 5 http://localhost:3000          # 200
npm run lint                                                                        # PASS
npm run test:unit                                                                   # 306/95/0 fail
node scripts/check-max-lines.mjs                                                    # 20 >800 (baseline 21), RC=0
node scripts/check-doc-refs.mjs                                                     # 0 link chết, 0 path sai, RC=0
npx tsx --test tests/unit/productionRules.test.ts                                   # 14/5/0 fail
npm run test:unit                                                                   # 308/96/0 fail
timeout 180 node scripts/verify-rls.mjs                                             # 30 PASS · 0 FAIL · 1 INFO
# Playwright MCP: 5 route × 2 viewport, đo scrollWidth/innerWidth/h1/pageerror
```

**File đã ghi trong lượt này:** `tests/unit/productionRules.test.ts` (+2 test) · `docs/po/marketplace/W2-QA-EVIDENCE.md` (file này). Không sửa `src/**`, không commit.
