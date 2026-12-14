<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# VCUBE — FULL REVIEW HANDOFF — 2026-11-16

> **Trạng thái:** báo cáo hiện trạng, read-only. Không sửa source, không apply migration, không ghi DB/Storage, không commit/push.
> **Mục đích:** để một reviewer độc lập (ChatGPT) kiểm chứng bằng chứng, bác/chỉnh priority và lập plan. Đây **không** phải kế hoạch triển khai đã được duyệt.
> **Ngôn ngữ:** tiếng Việt; nhãn bằng chứng giữ nguyên tiếng Anh (`SOURCE`, `DB_READ`, `RUNTIME`, `TEST`, `HISTORICAL_DOC`).

> **Snapshot lịch sử (đo 2026-11-16).** Số hiện hành 2026-12-14: 16 migration · 33 bảng · 2 view ·
> 97 policy bảng · 14 policy storage · 32 route · 670 test. Nguồn: AGENTS.md §"Số liệu DB
> thực tế" + `docs/pages/_routes.generated.md`. Báo cáo giữ nguyên số đo lịch sử để giữ bằng
> chứng (ví dụ "11 storage policy", "29 primitive", "App 343 dòng" là số tại HEAD `261d429`,
> không phải HEAD hiện tại `4d86a17`).

---

## 0. Phạm vi, snapshot, mức bằng chứng, điều không kiểm được

### 0.1 Snapshot

| Hạng mục | Giá trị đo |
|---|---|
| Thời điểm đo | `2026-11-16T03:26Z` (snapshot git); DB/browser/test trong khoảng `03:26–03:59Z` |
| Repo | repo thật tại `/home/agent/workspace/Vcube` (WSL2/Linux); remote URL không in |
| Branch / HEAD | `main` / `261d429260d99eaec8b1815c99e2adf0588a2e33` |
| Working tree | **bẩn 7 file**, 0 untracked; không reset/clean/checkout |
| File bẩn | `scripts/lint-rls-migration.mjs`, `src/backend/services/orderMoney.ts`, `src/backend/services/orderService.ts`, `supabase/migrations/20261010_harden_rls.sql`, `supabase/migrations/20261013110000_storage_scheme.sql`, `supabase/migrations/20261114_w21_containment.sql`, `tests/unit/orderMoney.test.ts` |
| Diff | `7 files changed, 174 insertions(+), 32 deletions(-)` — WIP tiền/RLS/storage của owner; **coi là giả thuyết chưa chốt**, không dùng làm trạng thái deployed |
| Supabase | project sống, ref được che `vcx…ufa`; chỉ `SELECT`/metadata; **không** chạy `--apply`, không upload/download object |
| Môi trường DB | **Tạm xử lý như production**: `docs/security/rls-runbook.md:31,219` gọi chính project ref này là production; không có Vercel env trong repo để xác nhận độc lập. Project duy nhất trong `.env`, management API `current_database=postgres`, `current_user=postgres`, PostgreSQL 17.11. Mọi chữ “deployed” = “DB của project đang cấu hình tại thời điểm đo”; chỉ SELECT/metadata, không write |
| Dev server | Vite `http://localhost:3000` đang chạy; browser public read-only |
| Toolchain | React 19, Vite 6, TS 5.8, Tailwind 4, Zustand 5, react-router 7, Supabase JS 2.114, Three 0.185; **không** Next.js |

**Lưu ý WIP:** 3 file migration bẩn có thay đổi **chưa áp** lên DB (đặc biệt 4 policy `vcube_cad_files_cad_owner_*`). Mọi kết luận “deployed” dưới đây lấy từ DB hiện tại, không lấy từ file bẩn. Kết luận “HEAD” lấy từ `git show HEAD:<file>`, không lấy từ working tree.

### 0.2 Bảng mức bằng chứng

| Mức | Cách dùng trong báo cáo | Số mẫu |
|---|---|---|
| **SOURCE** | `path:line`, đọc nhánh điều kiện/đối tượng thật; ưu tiên HEAD, ghi rõ nếu là WIP | ~60 file đọc đầy đủ/đoạn chính + ~180 file grep/đọc mẫu |
| **DB_READ** | `SELECT`/metadata qua project đang cấu hình, timestamp; không đọc PII/token/object | 20+ truy vấn aggregate/policy/function |
| **RUNTIME** | 17 URL **chọn mẫu** (12 public + 5 guard private) × 2 viewport (390/1440), dev server local; không đăng nhập. **Không đo 768**, không đo mọi variant | 34 lượt đo |
| **TEST** | `npm run lint`, `test:unit`, `build`, `check`, `verify-rls` | 1 lượt mỗi lệnh; unit 345 test |
| **HISTORICAL_DOC** | báo cáo 13/11, `docs/po/marketplace/**`, `docs/security/**`; chỉ là mốc đối chiếu | ~15 file |

**Coverage thật:** `git ls-files` = **822 file**. Inventory theo thư mục: `src/frontend` 206, `src/backend` 43, `src/frontend/views` 17, `components` 132, `services` 31, `stores` 6, `hooks` 6; `docs` 287; `tests` 26; `supabase` 39 (16 migration + diagnostics/legacy/scripts). Tôi **không** đọc từng dòng 822 file và không đọc toàn bộ 287 file docs; các lane đọc thêm các vùng Commerce/Designer/Workshop/Admin/Trust. Phần chưa mở chủ yếu là docs lịch sử, ảnh/screenshot, component trang trí và test fixture.

**Quy ước path:** các shorthand `#14`, `20261112…`, `w21` được mở rộng đầy đủ ở **Phụ lục C.2**; hash/body function, trigger binding, view definition và grant ở **Phụ lục C.3–C.11**. E-xxx chỉ là index; evidence gốc nằm ở Phụ lục C + DB_READ timestamp.

### 0.3 NOT RUN (và cách xác minh tiếp)

| Không kiểm được | Lý do | Cách xác minh ở vòng sau |
|---|---|---|
| Phiên Buyer/Designer/Workshop/Admin thật | không có credential fixture; không dùng tài khoản thật | tạo 5 tài khoản fixture trên project tách biệt; JWT role matrix; browser 390/768/1440 |
| Ghi đơn/confirm/refund/stage/upload | lệnh ghi DB/Storage; bị cấm trong review | local Supabase hoặc project disposable; seed + cleanup; positive/negative |
| Signed URL/download file thật | bucket object = 0; không có file fixture | upload object test vào bucket tách biệt, kiểm TTL/revoke/owner |
| E2E tiền thật / payment gateway / email | không có gateway, không gửi email | sandbox provider; webhook test; không dùng tiền thật |
| Migration apply / rollback | cấm apply | DB trắng local theo chuỗi 16 migration; so artifact |
| RLS negative với JWT từng role | cần fixture token | Supabase local + JWT signing; probe `SELECT/INSERT/UPDATE` |
| `npm run check` live sâu hơn | chỉ chạy manifest read-only; `verify-rls` không `--writes` | chạy lại trên staging có fixture |

---

## 1. Tóm tắt cho PO

### 1.1 Cái gì đang dùng được thật (theo mức bằng chứng)

- **Public storefront/empty states:** 12 URL public chọn mẫu render đúng ở 390/1440, 0 tràn ngang, 0 `pageerror`; 5 URL private chỉ kiểm redirect guard. `/explore` báo “Kho bản vẽ đang cập nhật”, `/quote` báo chưa có tệp, `/cart`/`/checkout` rỗng, `/tracking` yêu cầu mã + token. **RUNTIME PASS** cho empty/public; không đo 768/mọi variant.
- **Auth/role shell:** route `/admin`, `/designer`, `/lab`, `/orders`, `/assets` redirect `/auth/login?redirectTo=…` khi chưa đăng nhập; `RoleGuard` đọc role từ `user_profiles.role`; RLS là cổng chặn thật. **SOURCE + RUNTIME** cho redirect; **private runtime NOT RUN**.
- **DB/RLS nền:** 33 bảng canonical + 1 backup, 2 view, 32 function, 97 policy bảng, 11 storage policy; `verify-rls` 30 PASS/0 FAIL (anon). **DB_READ + TEST**.
- **Admin confirm/refund code path:** `confirmManualPayment` (legacy, client-side nhiều bước) và RPC `refund_order` (full-only, idempotent same amount, revoke `order_files`) tồn tại; refund conflict `23505` đã có. **SOURCE + DB_READ**; **private runtime NOT RUN**.
- **Workshop queue/stage/inventory:** đọc đơn được gán, cập nhật stage/layer, trừ kho khi `completed`, quản lý máy/vật liệu/phụ kiện. **SOURCE + DB_READ**; **private runtime NOT RUN**.

### 1.2 Blocker ra mắt thật (phân loại, không gộp)

| Loại | Blocker | Mức |
|---|---|---|
| **Dữ liệu** | **0 sản phẩm `published`** (9 draft, 1 under review); 10/10 `designer_id` null, 8 `seller_type=designer` bị publish guard chặn; storefront không có gì để mua | P0 launch |
| **Tiền/quyền** | Giá in/mixed và `total_amount` vẫn do client khai; legacy checkout là mặc định; admin confirm tính tiền trên snapshot client | P0 security |
| **Tiền/quyền** | `create_order_atomic` nhận **hai payload** (`orders.items` để kiểm giá digital, `p_items` để ghi `order_items`/giao file). Về lý thuyết gửi item rẻ + item đắt để nhận file; **UI hiện gửi `p_items=[]`/legacy đọc `orders.items`**, chưa chứng minh chuỗi qua UI | P0 invariant; runtime UNVERIFIED |
| **Tiền/quyền** | Designer có **đường ghi** DELETE/INSERT lại `designer_profiles` để đặt `royalty_percent=100`; trigger chống nâng quyền chỉ `BEFORE UPDATE`, không INSERT/DELETE. Chưa chứng minh đã nhận tiền | P0 write path; runtime NOT RUN |
| **Quyền/file** | Asset số đã bán vẫn sửa/xoá được ở path `cad/<uid>/…` (policy DB `ALL`, WIP chưa áp); `digital_assets` row cũng `ALL` | P0 policy; runtime NOT RUN |
| **Quyền/file** | Workshop được gán đọc `secure_access_token` của đơn guest rồi gọi `claim_guest_order` → `get_my_order_files`/signed URL: **chuỗi chiếm quyền tải file số** (latent; cần guest assigned+paid+finalized+object) | P1 impact / P0 containment |
| **Kênh in** | `/quote` không upload CAD; không bucket `print-files`, không `order_print_files`, không producer xác minh; mọi đơn in kẹt trước nấc 3; nhưng UI vẫn nhận đơn/tiền in | P0 launch |
| **Guest digital** | Guest mua file số không tải được sau paid: `finalize_digital_delivery`/`get_my_order_files` chỉ grant authenticated; `/assets` protected; token chỉ dùng tra cứu, không cấp file | P0/P1 launch |
| **Designer** | Không có policy/UI đọc đơn/`order_items` của mình; `availableBalance` không được truyền; không có sao kê/royalty; payout chỉ là form bank | P1 product |
| **Workshop** | Không có quote per-job/accept/decline/expiry/SLA; `partner_id` không có UI writer; QC/proof/shipment chỉ RAM | P1 ops |
| **Tài chính** | Không có ledger/payout transaction; “Đối soát” disabled; không có role Finance/Support; refund full-only, 24h OPEN | P1 product |
| **Dữ liệu nhạy cảm** | `workshop_materials/machines/profiles` public read `true`, lộ giá vốn/đơn giá/contact của xưởng Verified; workshop đọc toàn bộ cột `orders` (gồm token/địa chỉ) | P1 security |

### 1.3 Độ chắc chắn

- **CONFIRMED (SOURCE + DB_READ, policy/static):** 0 published; 0 `order_files`/`order_refunds`/`payment_transactions`; `cad_owner_rw` ALL; không bucket/table print/QC; policy public workshop/app_settings; policy workshop đọc orders 43 cột; service_role bypass stage; refund full-only; không policy designer đọc orders; **dual-payload là invariant gap** (chưa chứng minh exploit); **designer DELETE/INSERT royalty là đường ghi mở** (chưa chứng minh tiền); `open_design_requests` DML ACL; 8 sản phẩm `seller_type=designer` thiếu `designer_id`.
- **CONFIRMED (SOURCE + RUNTIME):** 34 lượt URL chọn mẫu không tràn/pageerror (12 public + 5 guard redirect ×2); guest order-success không token hiện “Không tải được” + retry.
- **INFERRED (SOURCE, chưa có JWT/ghi):** khai thác sửa giá in; dual-payload qua RPC trực tiếp; royalty 100; workshop token chain; replay storage sau refund; workshop vượt print gate bằng PATCH; email-match owner_read.
- **UNVERIFIED:** private UI thật, signed URL thật, payment/email, production env có bật `VITE_ATOMIC_ORDER` hay không, **project DB có đúng là production như docs ghi hay không** (chưa có Vercel env để đối chiếu).
- **CONTRADICTED:** một số tài liệu nói “đã bảo mật/đã chạy” nhưng code/DB hiện tại không chứng minh; ghi ở §13.

---

## 2. Inventory repo

### 2.1 Cây rút gọn

```
AGENTS.md, README.md, package.json, vite.config.ts, vercel.json, index.html
src/
  App.tsx                     # shell 343 dòng; route table ở routes/
  main.tsx
  frontend/
    routes/                   # AppRoutes.tsx, routeWrappers.tsx
    views/                    # 17 view
    components/               # 132 file: admin/, designer/, workshop/, checkout/, shell/, ui/
    hooks/                    # useCatalogData, useSiteSettings, useOrdersData, useAppNavigation, ...
    stores/                   # 6 Zustand store
    context/                  # AuthContext
    lib/                      # productPublish, productionRules, adminQueues, ...
    ui/                       # 29 primitive + Icon/iconMap
  backend/
    supabase/                 # client, database, mappers, digitalAssets, orderStatus
    services/                 # orderService, orderMoney, orderGateway, deliveryService, workshop/*, ...
    integrations/             # fileStorage, paymentProvider, notificationProvider, payoutProvider
  data/                       # seed/mock content
  lib/                        # printFileReadiness, productPublish, productStatus
  types/                      # domain types
  workers/                    # cadParser.worker
supabase/
  migrations/                 # 16 file, chạy theo thứ tự tên
  diagnostics/, scripts/, legacy/
tests/unit/                   # 26 file, 345 test
docs/                         # 287 file; README, architecture, database, security, po, tasks
scripts/                      # gate/check/seed/import
graphify-out/                 # knowledge graph
```

### 2.2 Entrypoint & runtime

`index.html` → `src/main.tsx` → `src/App.tsx` → `src/frontend/routes/AppRoutes.tsx`. `App.tsx` giữ provider stack, shell chrome, FAB/toast/footer; route table tách riêng. `AuthContext` khôi phục session Supabase và đọc `user_profiles.role`; `RoleGuard`/`ProtectedRoute` chỉ là UI guard, quyền thật ở RLS.

### 2.3 Stack & lệnh

| Hạng mục | Giá trị |
|---|---|
| Build/dev | `npm run dev` (Vite 3000), `npm run build` |
| Typecheck | `npm run lint` (`tsc --noEmit`) |
| Unit | `npm run test:unit` (`tsx --test tests/unit/*.test.ts`) |
| Gate | `npm run check` (24 gate, baseline `docs/tasks/baseline.json`) |
| DB check | `npm run db:check` / `node scripts/db-query.mjs` (SELECT) |
| RLS | `node scripts/verify-rls.mjs --json` (anon, read-only) |
| Live integration | `npx tsx scripts/test-catalog-sync.ts` (mock, không DB) |

### 2.4 Docs stale — cách xác định

- `AGENTS.md` và `docs/README.md` ghi 33 bảng/2 view/32 function/97 policy/11 storage/16 migration. **DB_READ 2026-11-16:** 34 quan hệ `r` (gồm `_bak_designer_profiles_20260924`), 2 view, **32 function**, **33 trigger public + 1 trigger `auth.users` = 34 runtime / 14 tên**, **97 table policy**, **11 storage policy**. Không có `supabase_migrations.schema_migrations` ⇒ không có version ledger; chỉ suy từ artifact.
- `docs/po/marketplace/W2-EVIDENCE-MAP.md` đo HEAD `bce9154` (12/11), `docs/architecture/current-architecture.md` đo 13/11; HEAD hiện `261d429` có thêm admin IA, workshop print gate, designer royalty, refund RPC. Các số cũ **không** dùng làm kết luận.
- Báo cáo “13/11 public 54/54” **không tìm thấy nguồn trong repo**; báo cáo gần nhất trong repo là `W1-QA-EVIDENCE.md`/`W2-QA-EVIDENCE.md` (5 route × 2 viewport, mock/local). Ghi là HISTORICAL_DOC/UNVERIFIED, không bê số 54/54 vào kết luận.
- `docs/plans/**` đã archive/superseded; chỉ tra cứu lịch sử.

---

## 3. Architecture và runtime

### 3.1 Hệ thống

```
Browser (React 19 SPA, Vite)
  ├─ AuthContext ── Supabase Auth (JWT)
  ├─ hooks/useCatalogData ── PostgREST SELECT (products/materials/printers/...)
  ├─ hooks/useOrdersData ── PostgREST SELECT orders/order_items/order_files (RLS)
  ├─ services/* ── PostgREST INSERT/UPDATE + RPC SECURITY DEFINER
  ├─ integrations/fileStorage ── Supabase Storage `cad-files` (private)
  └─ Zustand cart/UI ── localStorage (chỉ state UI/cart; không cache DB)
                │
                ▼
Supabase (Postgres 17.11 tại thời điểm đo) — 33 bảng canonical + 1 backup, 2 view, 32 function, 97 table policy, 11 storage policy
  ├─ RLS theo user_profiles.role + auth.uid()
  ├─ SECURITY DEFINER RPC: create_order_atomic, confirm_payment_atomic, finalize_digital_delivery,
  │  get_my_order_files, get_order_by_guest_token, refund_order, claim_guest_request, ...
  ├─ Trigger: touch_updated_at, stage_gate, insert_guard, protect_order_privileged_columns,
  │  digital_price, order_items_digital_price, refund_payment_flag, profile guards
  └─ Storage: `cad-files` (private), `product-images` (public)
```

**Không có server runtime riêng:** Vercel chỉ serve SPA + rewrite `/(.*)` → `index.html`; mọi thao tác ghi đi thẳng Supabase bằng publishable key + RLS. `SUPABASE_SECRET_KEY` chỉ dùng script server-side, không vào bundle (Vite chặn key `sb_secret_`).

### 3.2 Nguồn sự thật

| Dữ liệu | Nguồn | Ghi bởi | Ghi chú |
|---|---|---|---|
| Catalog/sản phẩm | `products` | admin `saveProduct`; designer `insertProduct` draft/under review | `products.status` lowercase; public chỉ `published` |
| Giá cấu hình | `pricing_configs`/`pricing_config` view + `pricing_global_settings` | admin settings/pricing | `pricing_config` là compatibility view `security_invoker=true` |
| Đơn | `orders` + `orders.items` JSONB | checkout legacy/RPC; admin update | `total_amount`, `items` snapshot |
| Dòng tiền | `order_items` | admin confirm (legacy) / RPC | `seller_type`, fulfillment, payout/royalty |
| Giao dịch | `payment_transactions` | admin confirm | UNIQUE `transaction_id`; actor trong payload |
| File số | `digital_assets` metadata + Storage `cad-files` | designer upload; admin confirm tạo `order_files` | `order_files` là entitlement |
| File in | **không có bảng/bucket** | **không có writer** | `printFileReadiness` chỉ đọc JSONB client |
| Xưởng | `workshop_profiles` + `workshop_partners` + machines/materials/accessories | onboarding/admin | `partner_id` là khoá gán job |
| CMS | `site_content`, `app_settings`, `pricing_configs` | admin settings service | audit `setting_audit` |
| Role | `user_profiles.role` | trigger signup/admin | không dùng metadata/email |

### 3.3 Ranh giới client/server & side effect

- **Client tin được:** hiển thị, validate UX, chọn giỏ; **không** tin giá/tổng/status/token.
- **Server tin được:** RLS, trigger, RPC SECURITY DEFINER, Storage policy.
- **Side effect thật:** insert order; admin confirm (4 bước legacy, có compensation); refund RPC; stage update trigger; inventory log; settings audit; upload Storage; product upsert.
- **Side effect giả/RAM:** QC pass/fail, operator notes, quote-calc, một số admin filters; ghi rõ ở §7.

---

## 4. Data/permission

### 4.1 Số đo DB (DB_READ, 2026-11-16)

| Hạng mục | Số thực | Ghi chú |
|---|---:|---|
| Bảng `public` | **34** | 33 canonical + `_bak_designer_profiles_20260924` (backup tay, không phải schema) |
| View | **2** | `pricing_config` (`security_invoker=true`), `open_design_requests` (`security_invoker=false`, chỉ designer/admin) |
| Function `public` | **32** | gồm `create_order_atomic`, `confirm_payment_atomic`, `finalize_digital_delivery`, `get_my_order_files`, `get_order_by_guest_token`, `refund_order`, `claim_guest_order`, `claim_design_request`, `allowed_order_transitions`, `fn_*` |
| Trigger | **14 tên / 34 runtime** | 33 instance public (21 `trg_touch_updated_at` + 12 chuyên biệt) + 1 `auth.trg_create_profile_for_new_user`; khớp `AGENTS.md` nếu đếm cả auth |
| Table policy | **97** | khớp `AGENTS.md` |
| Storage policy | **11** | 7 baseline + product_images designer + 4 digital_owner (sau #16); **chưa có 4 cad_owner** của WIP |
| Bucket | **2** | `cad-files` private 150 MB, `product-images` public 10 MB; **không có `print-files`** |
| Storage object | **0** | `storage.objects` rỗng — 3 `digital_assets` có `storage_path` nhưng không có object |

### 4.2 Trạng thái dữ liệu thực (không PII)

| Bảng | Trạng thái |
|---|---|
| `products` | 10 dòng: **9 `draft`, 1 `under review`, 0 `published`** |
| `orders` | 6 dòng: 1 completed/paid, 1 shipping/paid, 1 printing/unpaid, 3 pending_payment (1 payment.status `cod`, 2 unpaid) |
| `order_items` | 8 dòng: 3 `digital`, 5 `print` |
| `payment_transactions` | **0 dòng** — trong khi 2 đơn `payment_status='paid'` |
| `order_files` | **0 dòng** |
| `order_refunds` | **0 dòng** |
| `digital_assets` | 3 dòng, cả 3 có `storage_path` và `product_id`; storage object = 0 |
| `user_profiles` | 7: 2 admin, 2 customer, 2 designer, 1 lab |
| `workshop_profiles` | 2: cả 2 `Verified`; chỉ 1 có `partner_id`; 1 có `electricity_rate_override`; 2 có contact email |
| `designer_profiles` | 3: 2 `Pending`, 1 `Verified` |
| `designer_payout_info` | 1 dòng (bank/tax; RLS owner/admin) |
| `workshop_machines/materials` | 4/4; 3 machine có `hourly_rate`, 4 material có `price_per_kg` — **public read** |

### 4.3 Local migration ↔ deployed

- **16 migration local** `20260900…20261114`; DB không có `schema_migrations` ⇒ chỉ suy artifact.
- **Artifact tương thích một phần với #14/#15/#16** trên DB đang cấu hình: `order_refunds`, `pricing_source`, `fn_orders_stage_gate`, `refund_order`, `fn_asset_sold`, 4 policy `digital_owner_*`, trigger insert guard. **Không** xác nhận toàn bộ file đã chạy đúng thứ tự, không xác nhận HEAD sạch hay production.
- **#11 `drop_designer_bank_columns` CHƯA ÁP**: `designer_profiles.bank_account/bank_name/tax_id` vẫn tồn tại; `designer_payout_info` đã có. Đây là “cổng H” đã biết, không phải drift mới.
- **WIP #16 chưa áp:** file bẩn thêm 4 policy `vcube_cad_files_cad_owner_select/insert/update/delete` + sửa allowlist harden. DB vẫn chỉ có `vcube_cad_files_cad_owner_rw` dạng `ALL`; storage policy 11 (nếu WIP áp sẽ thành 15).
- **Rủi ro rerun harden:** `20261010_harden_rls.sql` (local) vẫn định nghĩa `vcube_order_files_buyer_read` với `is_admin_or_lab()` và không lọc `revoked_at`; policy đọc được trên DB hiện tại đã contained hơn. Nếu ai chạy lại **riêng** harden sau #14/#16, policy có thể mở lại cho lab/không revoke. Đã có cảnh báo tương tự cho storage; **chưa có guard tự động** cho bảng.

### 4.4 Ma trận role × resource (R=read, W=write, S=signed URL)

| Resource | anon | Buyer | Designer A | Workshop A | Admin | service_role |
|---|---|---|---|---|---|---|
| `products` | R published | R published | R own + W draft/pending/delete own | R published | RW all | bypass |
| `orders` | **INSERT pending only**; no SELECT | R own (user_id/email) | **none** | R assigned; W 4 cột (status/stage/layer/updated) | RW all | bypass stage gate |
| `order_items` | none | R own | **none** | none (đọc qua orders.items snapshot) | RW all | bypass |
| `order_files` | none | R own, `revoked_at is null` | none | none | RW + delete | bypass |
| `digital_assets` | none | none | **RW ALL own** (kể cả sau bán); `product_id` **không FK/unique** | none | RW all | bypass |
| Storage `cad-files` | none | R qua order_files/admin; S | **ALL `cad/<uid>` deployed**; legacy `digital/<uid>` 4 policy guarded | none | ALL | bypass |
| `designer_profiles` | R all (public_read `true`; SELECT cột hạn chế) | same | **ALL own** (kể cả INSERT/DELETE); trigger chỉ UPDATE; bank columns revoked SELECT | — | RW all | bypass |
| `designer_payout_info` | none | none | R/W own | none | all | bypass |
| `workshop_profiles` | R `Verified` (gồm cost/contact) | same | — | R/W own; trigger chặn partner_id/verified | all | bypass |
| `workshop_partners` | **R all `using(true)`** (address/phone/email) | R all | R all | R all | RW all | bypass |
| `printer_fleet` | **R all `using(true)`** (cost/hourly/consumables) | R all | R all | R all | RW all | bypass |
| `materials`/`accessories` | **R all `using(true)`** (cost_per_kg/cost_price) | R all | R all | R all | RW all | bypass |
| `app_settings` | **R all `using(true)`** (bank/tax/invoice khi điền) | R all | R all | R all | RW all | bypass |
| `workshop_machines/materials/accessories` | **R all `using(true)`** | R all | R all | RW own | RW all | bypass |
| `quotes` | none | R/W own | none | **none** | all | bypass |
| `custom_design_requests` | none | R/W own | R open/assigned; W messages/status | none | all | bypass |
| view `open_design_requests` | none | **I/U/D via view ACL** (owner-rights, `security_invoker=false`) | **I/U/D** | none | all | bypass |
| `payment_transactions` | none | none | none | none | all | bypass |
| `order_refunds` | none | none | none | none | R only | bypass |
| `setting_audit` | none | none | none | none | R/I | bypass |

**Kết luận quyền:** RLS là cổng thật; **column grant không phải cổng**. `authenticated` có SELECT/UPDATE **toàn bộ 43 cột** `orders`; anon có INSERT **43 cột** nhưng with_check + trigger giới hạn status/stage/assigned/payment. Không kết luận “lộ PII” chỉ từ grant; chỉ kết luận khi policy row + API đọc được (ví dụ workshop public read bên dưới).

### 4.5 Storage policy thực tế

| Policy | Cmd | Đối tượng | Guard |
|---|---|---|---|
| `vcube_cad_files_cad_owner_rw` | ALL | authenticated | `cad/<uid>/…`, chống `..`; **không** `fn_asset_sold` |
| `vcube_cad_files_digital_owner_select/insert` | S/I | authenticated | `digital/<uid>/…` |
| `vcube_cad_files_digital_owner_update/delete` | U/D | authenticated | `digital/<uid>/…` + `not fn_asset_sold(name)` |
| `vcube_cad_files_admin_all` | ALL | authenticated | admin |
| `vcube_cad_files_buyer_read` | SELECT | authenticated | `orders.user_id = auth.uid()` + `orders.items::text LIKE '%path%'` (heuristic) |
| `vcube_cad_files_order_files_read` | SELECT | authenticated | join `order_files` + owner/admin + `revoked_at is null` |
| `vcube_product_images_*` | ALL/SELECT | authenticated/anon | public read, admin write, designer own folder |

**Thiếu:** bucket `print-files`, policy print, bảng `order_print_files`, proof/QC, shipment. **Không có object nào** trong Storage tại thời điểm đo.

---

## 5. Bốn actor journeys

### 5.1 Buyer — digital-only

**Mục tiêu:** mua license file số, tải đúng file sau paid.
**Precondition:** sản phẩm `published`, `price_digital > 0`, có `digital_assets.storage_path`.

| Bước | Actor/UI | State/DB | Bằng chứng | Trạng thái |
|---|---|---|---|---|
| 1 | PDP `handleAddDigital` | cart item `productId`, `priceDigital` | `ProductDetailView.tsx:325-350` | SOURCE |
| 2 | `/cart` → `/checkout` | subtotal/total client; VAT config | `CheckoutView.tsx:120-132` | SOURCE |
| 3 | Submit | gateway legacy mặc định → `saveOrder`; hoặc RPC nếu flag | `orderGateway.ts:79-87`, `database.ts:331-409` | SOURCE; **flag chưa set** |
| 4 | DB | `orders` pending; `orders.items` digital; trigger `fn_orders_digital_price` kiểm giá nếu có `productId` | `20261114_w21_containment.sql:11-40` | SOURCE + DB_READ |
| 5 | Admin confirm | legacy `confirmManualPayment` ghi `order_items` + `payment_transactions` + `order_files`; hoặc `confirm_payment_atomic` | `orderService.ts:342-620`, `20261112…:426-443` | SOURCE; **private NOT RUN** |
| 6 | Buyer download | `/assets` → `get_my_order_files` → signed URL 60s | `AssetLibraryView.tsx:101-114`, `deliveryService.ts:167`, `assetService.ts:42-55` | SOURCE |
| **Gap** | 0 published; guest không tải được; `order_files` 0; storage object 0; `download_limit` không enforce; license chỉ hiển thị | | | **P0/P1** |

### 5.2 Buyer — print-only

**Mục tiêu:** gửi CAD, nhận báo giá xưởng, theo dõi in/QC/giao.
**Precondition:** sản phẩm in hoặc file upload; xưởng được gán; tệp in đã xác minh.

| Bước | Actor/UI | State/DB | Bằng chứng | Trạng thái |
|---|---|---|---|---|
| 1 | PDP `handleAddPhysical` hoặc `/quote` | cart item `type=physical`, `productId` = product id hoặc `ana-*` | `ProductDetailView.tsx:294-318`, `QuoteSummaryPanel.tsx:374-385` | SOURCE |
| 2 | `/quote` upload | **chỉ parse trong browser**, không Storage; file mất khi reload | `Tool3DView.tsx:176-260`, `:238` | SOURCE; **P0 gap** |
| 3 | Checkout | total client; address bắt buộc; COD disabled | `CheckoutView.tsx:536-609`, `:683-705` | SOURCE |
| 4 | DB order | `pricing_source='legacy'` cho in; trigger chỉ kiểm digital | `20261114…:24`, `:37` | SOURCE + DB_READ |
| 5 | Admin assign | `assigned_workshop_id` nếu có `partner_id` | `database.ts:455` | SOURCE |
| 6 | Workshop accept | “Nhận việc” = stage 0→1, chỉ khi paid | `WorkshopSettingsView.tsx:254`, `productionRules.ts:44-52` | SOURCE |
| 7 | Print gate | `printFileReadiness` fail-closed; **không producer**; không bucket/table | `printFileReadiness.ts:34-37`, `:185-214`, `:244-250` | SOURCE + DB_READ |
| 8 | QC/ship | QC chỉ RAM; carrier/tracking không writer | `Group5ProductionPanel.tsx:230`, `:1277-1335` | SOURCE |
| **Gap** | Không file in, không gate DB, không quote/accept/decline/SLA, không QC proof, không shipment; **UI vẫn nhận đơn/tiền in** | | | **P0** |

### 5.3 Buyer — mixed

- Digital line được kiểm giá máy chủ; **print line không**. `pricing_source='mixed'` nghĩa là file số vẫn được cấp khi paid dù dòng in bị khai giá thấp (`20261114…:37`; `fn_orders_digital_price` chỉ loop item digital).
- `computeOrderMoney` tính payout xưởng + royalty designer trên snapshot client; `order_items` do admin confirm dựng lại (`orderService.ts:465-471`).
- Refund full-only; không allocation theo kênh; C-11 OPEN. **Tiền mixed chưa an toàn để nhận.**

### 5.4 Buyer — guest

| Bước | Kết quả | Bằng chứng |
|---|---|---|
| Checkout không login | tạo `customer_type='guest'`, token client `sec_<timestamp>_<random>`; legacy insert | `CheckoutView.tsx:185-186`, `database.ts:351` |
| Success | hiện **orderNumber** + token một lần; token copy được | `OrderSuccessView.tsx:68-95` |
| F5/deep-link không token | `orders` anon SELECT bị revoke → 401 → màn “Không tải được + Thử lại”, không ô nhập token | `routeWrappers.tsx:330-390`; **RUNTIME 401** |
| Tra cứu | `/tracking` yêu cầu **mã đơn + token**, gọi `get_order_by_guest_token` | `OrderTrackingView.tsx:78-120` |
| Claim | form “Mã đơn hàng” placeholder `ORD-2026-000123`; RPC `claim_guest_order(p_order_id, token)` khớp **id** | `AccountView.tsx:530-546`, `20261112…:630-657` |
| Download sau claim | `/assets` → `get_my_order_files` authenticated | `AssetLibraryView.tsx:101-114` |
| **Gap** | Guest không tải file số trước khi claim; claim lệch khoá; không email/SMTP; token mất là mất đường | **P0/P1** |

### 5.5 Designer

**Mục tiêu:** đăng bán file/bản in, theo dõi đơn/royalty, nhận payout.

| Bước | Kết quả | Bằng chứng | Trạng thái |
|---|---|---|---|
| Đăng ký/duyệt | `designer_profiles` Pending/Verified; role `designer` | `designerService.ts`, DB 3 rows | SOURCE + DB_READ |
| Upload wizard | upload `cad/<uid>/<uuid>/<file>` + `digital_assets`; ảnh `product-images/<uid>/…` | `fileStorage.ts:buildCadStoragePath`, `assetService.ts:58-94` | SOURCE |
| Listing/publish | designer insert/update/delete **chưa publish**; admin publish | `20261024090000_designer_publish.sql:22-41` | SOURCE + DB_READ |
| Bán hàng | **không có policy** designer đọc `orders`/`order_items`; dashboard không nhận orders | DB 0 policy; `DesignerDashboardView.tsx:74,123`; `DesignerOverviewTab.tsx:26-37` | **CONFIRMED** |
| Royalty/balance | `availableBalance` không được truyền ⇒ luôn `—`; payout tab chỉ bank info | `DesignerOverviewTab.tsx:121-126`, `DesignerPayoutsTab.tsx:55/187` | **CONFIRMED** |
| Royalty escalation | `owner_all` cho **DELETE/INSERT** own profile; trigger chống nâng quyền chỉ `BEFORE UPDATE` → xoá rồi tạo lại với `royalty_percent=100` | DB policy `owner_all`; `pg_trigger tgtype=19`; `fn_protect_designer...` def | **CONFIRMED policy**; exploit NOT RUN |
| Asset sau bán | table `digital_assets` ALL; storage `cad_owner_rw` ALL không guard; `digital/` 4 guard; `product_id` không FK/unique | `harden_rls.sql:637`, `storage_scheme.sql:61`, `w21:140-225`; DB constraints | **CONFIRMED policy**; data 0 order_files |
| Attribution/social proof | designer UPDATE row-level không guard cột `rating/reviews_count/badge/designer`; 10 products `designer_id` null, 8 `seller_type=designer` → publish guard chặn | `database.ts:210-239`; DB products aggregate; `productPublish.ts:86-141` | **P1** |
| Version/license | `products` chỉ `license_type`; không bảng version; checkout hardcode `version:'v2.1'`; license hiển thị (`products`) khác license giao (`digital_assets`) | `CheckoutView.tsx:212`; DB product cols; `assetService.ts:86` | **P2** |

### 5.6 Workshop

**Mục tiêu:** nhận job, báo giá, in, QC, bàn giao, đối soát.

| Bước | Kết quả | Bằng chứng | Trạng thái |
|---|---|---|---|
| Onboarding | wizard 4 bước ghi `workshop_profiles` Pending; admin duyệt `verified_status` | `LabRoute.tsx`, `Group1WorkshopsPanel` | SOURCE |
| `partner_id` | **không UI writer**; insert không gửi; policy insert buộc null; chỉ 1/2 profile có | `useWorkshopAdminStore.ts:201-213`, `Group1WorkshopsPanel.tsx:381-399` | **P1** |
| Queue | đọc đơn assigned; “Nhận việc” stage 0→1; stage +1; layer | `workshop/queue.ts:18-111`, `WorkshopSettingsView.tsx:210-337` | SOURCE |
| Quote per-job | **không có bảng/RPC/UI**; `quotes` chỉ buyer save; `expires_at` không writer | baseline `quotes`, `database.ts:511-527` | **P1** |
| Accept/decline/SLA | accept = stage; **không decline**, không reassign, không due_at/SLA | `queueRowModel.ts:69-93`; grep 0 | **P1** |
| File in | không bucket/table/verifier; gate fail-closed | `printFileReadiness.ts`; DB buckets | **P0** |
| QC/proof | chỉ `sessionPatches` RAM; toast nói “chưa có cột DB” | `Group5ProductionPanel.tsx:230,1277-1335` | **P1** |
| Ship/handover | chỉ stage 7 + completed; không carrier/tracking/ảnh | `WorkshopSettingsView.tsx:277-311` | **P1** |
| Cross-workshop | orders/order_items/order_files: không; machines/materials/profiles: **public read chéo**; workshop assigned đọc token guest | DB policy; `inspect-db` rows; `harden_rls.sql:815` | **P1 security** |
| Token chain | đọc `secure_access_token` đơn guest được gán → `claim_guest_order` (chỉ cần id+token) → `get_my_order_files`/signed URL | `20261112…:630-657`, `:1017-1030`; DB column grant | **P0 security (chain)**; runtime NOT RUN |
| Suspended | `current_workshop_partner_id` không lọc status; `LabRoute` chỉ Pending → onboarding, Suspended = ready | DB function; `LabRoute.tsx:41` | **P1** |

### 5.7 Admin

**Mục tiêu:** điều phối 4 queue, xác nhận tiền, gán xưởng, duyệt catalog/designer/KYC, CMS/pricing, refund.

| Nhóm | Writer thật | Ghi chú |
|---|---|---|
| Overview 4 queue | đọc orders/products/printers/materials; `—` khi chưa tải/lỗi | `Group0OverviewPanel.tsx:76-149`; A9-F1/F2 đã sửa ở `AdminProductsPanel` (loading/error) |
| Orders/Kanban | confirm payment legacy; assign workshop; stage +1; refund RPC | `AdminOrderDetailPanel.tsx:130,176`; `Group5ProductionPanel` |
| Production/QC | stage thật; **QC/notes RAM** | `Group5:230,1277-1335` |
| Catalog | product upsert/publish; delete | `dbService.saveProduct/deleteProduct`; publish guard |
| Designers | verify/badge/royalty; **payout không có bảng** | `Group2DesignersPanel.tsx:144-180,616` |
| Customers | KYC approve/reject; NDA; promote designer | `Group3CustomersPanel.tsx:165-316` |
| Pricing | pricing config/BOM calculator | `Group4PricingEnginePanel`; form |
| CMS/settings | `settingsService` writes + `setting_audit` | `AdminSettingsPanel.tsx:173-194`; `AdminStorefrontPanel` |
| Audit | chỉ `setting_audit`; không audit order/payment/payout | `AdminAuditLogPanel` |
| Đối soát | **disabled “sắp có”**; quote-calc không phải RFQ | `AdminSidebar.tsx` placeholder; `Group3:942` |
| Role | chỉ `admin`; **không Ops/Catalog/Finance/Support** | DB `user_profiles.role` 4 giá trị |

---

## 6. Full route/screen matrix

### 6.1 Route thật (đếm từ `AppRoutes.tsx`, không dùng số docs)

Tổng **32 entry `<Route path>`**: **24 render + 8 redirect**; riêng `*` là 404. Runtime đã đo **17 URL chọn mẫu** (12 public + 5 guard) × 2 viewport; private thật NOT RUN.

| # | Path | Role/guard | UI / CTA chính | Writer cuối | Data / states | Evidence | Runtime |
|---:|---|---|---|---|---|---|---|
| 1 | `/` | public | Home hero, CAD dropzone, 4 dịch vụ, catalog grid | không (CTA → quote/explore) | products published; empty/loading/error | `AppRoutes.tsx:154-184`; RUNTIME | PASS 390/1440, empty |
| 2 | `/explore` | public | catalog/filter, quick 3D | không (add cart qua PDP) | products published; empty “đang cập nhật” | `AppRoutes.tsx:186-201`; RUNTIME | PASS, empty |
| 3 | `/products/:productId` | public | PDP, 3D, material, “Đặt in 3D” / “Mua file” | cart | product published; 404 nếu không thấy | `routeWrappers.tsx:91-236`; RUNTIME | PASS 404 `DEMO-P10` |
| 4 | `/personalize` | public | chọn mẫu, tuỳ biến | cart | products[0]; empty/loading/error | `routeWrappers.tsx:238-330`; RUNTIME | PASS empty |
| 5 | `/personalize/:productId` | public | tuỳ biến theo id | cart | 404 nếu id sai | same | SOURCE |
| 6 | `/quote` | public | upload/parse CAD, pricing, “Thêm vào giỏ”, “Đặt in ngay” | cart + `quotes` save | file chỉ RAM; no Storage | `Tool3DView.tsx`, `QuoteSummaryPanel.tsx:491-500`; RUNTIME | PASS empty; upload NOT RUN |
| 7 | `/tool-3d` | redirect | → `/quote` | — | — | `AppRoutes.tsx:249` | PASS |
| 8 | `/cart` | public | cart lines, qty, shipping, VAT | Zustand/localStorage | empty/loading | `AppRoutes.tsx:253-265`; RUNTIME | PASS empty |
| 9 | `/checkout` | public | form address, VietQR/COD disabled, submit | `orderGateway` → orders | empty; total client; address required | `CheckoutView.tsx`; RUNTIME | PASS empty; submit NOT RUN |
| 10 | `/order-success` | public | success state; token | — | RAM/DB order by id | `AppRoutes.tsx:280-291`; RUNTIME | PASS “không tìm thấy” |
| 11 | `/order-success/:orderId` | public | success by id; `?token=` | — | DB order; 401 without token | `routeWrappers.tsx:330-374`; RUNTIME | PASS error+retry |
| 12 | `/tracking` | public | guest lookup form code+token | RPC `get_order_by_guest_token` | order; empty/error | `OrderTrackingView.tsx`; RUNTIME | PASS |
| 13 | `/tracking/:orderId` | public | lookup by id + token | same | order; not found | `routeWrappers.tsx:376-500`; RUNTIME | PASS form |
| 14 | `/orders` | Protected | my orders, filters, warranty | read orders; warranty insert | RLS owner; empty/loading/error | `AppRoutes.tsx:322-336`; RUNTIME redirect | private NOT RUN |
| 15 | `/my-orders` | redirect | → `/orders` | — | — | `AppRoutes.tsx:337` | PASS |
| 16 | `/assets` | Protected | digital vault; signed URL | read `get_my_order_files`; download | RLS/RPC; empty | `AssetLibraryView.tsx`; RUNTIME redirect | private NOT RUN |
| 17 | `/library` | redirect | → `/assets` | — | — | `AppRoutes.tsx:351` | PASS |
| 18 | `/account` | Protected | profile, quotes, claim guest order | profile/claim/quotes | RLS owner; empty | `AccountView.tsx`; RUNTIME redirect | private NOT RUN |
| 19 | `/profile` | redirect | → `/account` | — | — | `AppRoutes.tsx:360` | PASS |
| 20 | `/designer` | designer/admin | 5-tab studio | products/upload/payout | own products; empty | `DesignerDashboardView`; RUNTIME redirect | private NOT RUN |
| 21 | `/designer/:tab` | designer/admin | overview/models/wizard/payouts/requests | same | tab invalid → overview | `DesignerDashboardView.tsx:14-58` | private NOT RUN |
| 22 | `/creator` | redirect | → `/designer` | — | — | `AppRoutes.tsx:398` | PASS |
| 23 | `/creator/*` | redirect | → `/designer` | — | — | same | PASS |
| 24 | `/admin` | admin | overview console | read/write admin | 6 groups/16 active nav + 1 disabled | `AdminDashboardView`; RUNTIME redirect | private NOT RUN |
| 25 | `/admin/:section` | admin | 23 valid sections + aliases; unknown EmptyState | many writers | see §6.2 | `AdminDashboardView.tsx:164-183` | private NOT RUN |
| 26 | `/lab` | lab/workshop/admin | onboarding or MES shell | workshop writes | profile gate | `LabRoute.tsx`; RUNTIME redirect | private NOT RUN |
| 27 | `/lab/:tab` | lab/workshop/admin | 7 tabs | workshop writes | see §6.3 | `WorkshopSettingsView.tsx:82-90` | private NOT RUN |
| 28 | `/auth/login` | public | login, redirectTo | Supabase Auth | error/loading | `LoginView`; RUNTIME | PASS |
| 29 | `/login` | redirect | → `/auth/login` giữ query | — | — | `AppRoutes.tsx:428` | PASS |
| 30 | `/auth/register` | public | register customer/designer | Supabase Auth + profile trigger | role designer only | `RegisterView`; RUNTIME | PASS |
| 31 | `/register` | redirect | → `/auth/register` giữ query | — | — | `AppRoutes.tsx:432` | PASS |
| 32 | `*` | public | NotFoundView | — | 404 | `AppRoutes.tsx:435` | PASS (NOPE) |

### 6.2 Admin sections thật (23 valid; 16 active nav + 1 disabled = 17 dòng / 6 nhóm)

| Section/alias | Panel | Writer cuối | Trạng thái |
|---|---|---|---|
| `overview`, `group0-overview` | Group0OverviewPanel | read only; 4 queues | thật; `—` khi lỗi/tải |
| `orders`, `queue` | Group5ProductionPanel | confirm payment, assign, stage, refund | thật; QC RAM |
| `users`, `customers` | Group3CustomersPanel | KYC, NDA, promote designer | thật |
| `designers` | Group2DesignersPanel | verify/badge/royalty; payout absent | thật phần profile; payout gap |
| `products` | AdminProductsPanel | upsert/delete/publish | thật; 0 published |
| `partners`, `workshops` | Group1WorkshopsPanel | partner/profile verify | thật; partner_id UI gap |
| `machines` | Group1WorkshopsPanel | printer fleet | thật |
| `inventory` | WarehouseInventoryPanel | materials/accessories stock | thật |
| `materials`, `hardware` | Group4PricingEnginePanel | catalog materials/accessories | thật |
| `pricing`, `pricing-engine`, `pricing-setup`, `cost-rules` | Group4PricingEnginePanel | pricing config | thật (form) |
| `quote-calc` | Group4 BOM | **local calculator**, not RFQ | không phải quote per-job |
| `storefront` | AdminStorefrontPanel | site_content | thật + audit |
| `seo` | AdminSeoPanel | site_content | thật + audit |
| `settings` | AdminSettingsPanel | app_settings | thật + audit |
| `audit-log` | AdminAuditLogPanel | read setting_audit | chỉ config audit |
| placeholder `money-coming-soon` | — | — | **disabled** “Đối soát (sắp có)” |

### 6.3 Designer tabs / Lab tabs

| Portal | Tabs | Ghi chú |
|---|---|---|
| `/designer` | `overview`, `models`, `wizard`, `payouts`, `requests` | 5 tab; `availableBalance` không được truyền; sales/royalty absent |
| `/lab` | `queue`, `machines`, `materials`, `accessories`, `warranty`, `audit_trail`, `preferences` | 7 tab (không phải 6); queue/print gate; QC/ship absent |

---

## 7. Action-to-writer matrix

| CTA/action | Component:line | Service:line | Writer/RPC | Bảng/Storage | Side effect/audit | Role | Trạng thái |
|---|---|---|---|---|---|---|---|
| Thêm vào giỏ (PDP in) | `ProductDetailView.tsx:294-318` | Zustand | localStorage `vcube_cart_store` | — | chỉ RAM/local | buyer | thật UI; không DB |
| Thêm vào giỏ (digital) | `ProductDetailView.tsx:325-350` | Zustand | localStorage | — | chỉ RAM/local | buyer | thật UI |
| `/quote` thêm job | `QuoteSummaryPanel.tsx:374-385` | Zustand + `dbService.saveQuote` | `quotes` INSERT | `quotes` | không upload file; quote không order_id | buyer | **partial** |
| Tạo đơn | `CheckoutView.tsx:268` | `orderGateway.ts:85-101` | legacy `saveOrder` / RPC `create_order_atomic` | `orders` (+`order_items` nếu RPC p_items) | idempotency legacy bỏ; token client | buyer/guest | **thật nhưng legacy** |
| Xác nhận tiền | `AdminOrderDetailPanel.tsx:130` | `orderService.ts:342-620` | 4 bước client + `payment_transactions`/`order_items`/`order_files`/`orders` | các bảng trên | compensation thủ công; không atomic | admin | thật; private NOT RUN |
| Xác nhận tiền atomic | chưa có call site | `orderGateway.ts:244-276` | RPC `confirm_payment_atomic` | payment/orders/order_files | idempotent ref | admin/service | **dead code UI** |
| Hoàn tiền | `AdminOrderDetailPanel.tsx:176` | `orderService.ts:635-680` | `refund_order` | `orders`, `order_files`, `order_refunds` | full-only; revoke; conflict 23505 | admin | thật; private NOT RUN |
| Đổi stage/status | `WorkshopSettingsView.tsx:210-337`; `Group5` | `workshop/queue.ts:39-57`; `orderStatus.ts` | UPDATE `orders` | trigger stage gate + column guard | tier +1; no history | lab assigned/admin | thật; private NOT RUN |
| Gán xưởng | `Group5ProductionPanel` | `database.ts:455` | UPDATE `assigned_workshop_id` | orders | cần partner_id | admin | thật |
| Nhận việc | `QueueTab.tsx:150` | `queue.ts:39` | UPDATE stage 0→1 | orders | UI paid guard; DB only ≥3 gate | lab | thật |
| Trừ kho | `WorkshopSettingsView.tsx:277-311` | `inventory.ts:246` | UPDATE workshop_materials + log | material_inventory_logs | chỉ khi `completed` | lab | thật |
| Upload digital asset | `DesignerUploadWizardTab.tsx` | `fileStorage.ts`/`assetService.ts:58-94` | Storage upload + INSERT `digital_assets` | `cad-files` | path `cad/<uid>/<uuid>` | designer | thật source; no object fixture |
| Publish product | `AdminProductsPanel` | `database.ts:297` | upsert `products.status=published` | products | publish guard UI; no DB trigger | admin | thật; 0 published |
| Designer sửa listing | wizard/models | `dbService.insertProduct/saveProduct` | products insert/update draft | products | policy #13 | designer | thật |
| Payout info | `DesignerPayoutsTab.tsx` | RPC `upsert_my_payout_info` | `designer_payout_info` | table | bank/tax only; no balance | designer | thật |
| KYC approve/reject | `Group3CustomersPanel.tsx:165-188` | `dbService.updateUserKyc` | `user_profiles.kyc_status` | profiles | setting? no audit | admin | thật |
| CMS/settings save | `AdminSettingsPanel.tsx:173` | `settingsService` | `app_settings`/`site_content`/`pricing_configs` | tables | `setting_audit` | admin | thật |
| Quote save | `Tool3DView.tsx:432-457` | `database.ts:511-527` | `quotes` INSERT | quotes | buyer own only | buyer | thật; not RFQ |
| Claim guest order | `AccountView.tsx:270` | `deliveryService.ts:140-160` | RPC `claim_guest_order` | orders.user_id | phải nhập id, không phải orderNumber | authenticated | thật; UX bug |
| Download file | `AssetLibraryView.tsx:190` | `deliveryService.ts:167` | RPC `get_my_order_files` + signed URL | `order_files`/Storage | TTL 60s; no counter | buyer | thật source; runtime NOT RUN |
| Warranty claim | `MyOrdersView.tsx:143-148` | `warrantyService` | INSERT `warranty_claims` | table | buyer own; staff update | buyer | thật source |
| QC pass/fail | `Group5ProductionPanel.tsx:1314,1333` | — | **RAM only** | — | toast nói chưa có cột | admin | **RAM** |
| Ship/handover | `WorkshopSettingsView.tsx:277-311` | `queue.ts` | UPDATE stage 7/completed | orders | no carrier/tracking | lab | partial |
| Cancel order | `MyOrdersView.tsx:99` filter only | — | **no writer** | — | — | buyer/admin? | **missing** |

---

## 8. Giá và tiền

### 8.1 Nguồn giá

| Kênh | Nguồn hiện tại | Server validate? | Bằng chứng |
|---|---|---|---|
| Digital | `products.price_digital`; PDP lấy `product.priceDigital` | **Một phần**: trigger `fn_orders_digital_price` chỉ kiểm item `type='digital'` **có `productId`**, giá lệch >0.5đ; thiếu `productId`/giá <=0 ⇒ trả `pricing_source='legacy'` (không cấp file), nhưng **không kiểm** quantity/status published/owner/tổng. `fn_order_items_digital_price` override `unit_price/line_total` từ product nhưng không đối chiếu `orders.total_amount`/`p_items`. | `20261114…:11-40`; DB `fn_order_items_digital_price`; `ProductDetailView.tsx:152,338` |
| Print từ PDP | `pricingEngine` client (material/machine/quantity), `item.price` | **Không**; trigger bỏ qua non-digital | `ProductDetailView.tsx:151-172`; `20261114…:24` |
| Print từ `/quote` | `calculateDetailedPricing` client; gói `pricePerUnit` | **Không**; `total_amount`/`unit_price` client | `QuoteSummaryPanel.tsx:304-385`; `20261112…:193,250-251` |
| Mixed | Digital line validated; print line client; `pricing_source='mixed'` | **Một phần** (chỉ digital) | `20261114…:37` |
| Shipping | `computeShippingFee` client từ `site_content` | Không | `CheckoutView.tsx:124-125` |
| VAT | `pricing_global_settings.vat_percent` client; snapshot | Không (client) | `CheckoutView.tsx:81-86`; `vat.ts` |
| Quote per-job | **không có** | — | `quotes` schema |

**Kết luận:** `total_amount`, `subtotal_amount`, `platform_fee_amount`, `workshop_payout_amount`, `designer_payout_amount` có thể bị client khai; admin confirm `computeOrderMoney` đọc `orders.items[].price` (`orderService.ts:432-450`), không đọc lại giá sản phẩm cho dòng in. Thêm nữa, RPC atomic nhận **hai payload**: `orders.items` để trigger kiểm giá digital, `p_items` để ghi `order_items`/`finalize_digital_delivery` cấp file; hai payload không bị buộc khớp. Đây là **P0 tiền**.

### 8.2 Quote/version/expiry

- `quotes` có `expires_at` nhưng `saveQuote` không ghi (`database.ts:511-527`); không `workshop_id`, status, accepted_by.
- `custom_design_requests` quote = append `messages[]`, status `quoted`; không `quote_version`, không vô hiệu hoá N khi N+1 (`customDesignService.ts:283-306`).
- Không có bảng `job_quotes/work_quotes`; `to_regclass` null.
- Buyer không có CTA “Chấp nhận báo giá N” gắn order.

### 8.3 Fee/royalty

- Print: `platform_fee = line_total × workshopCommissionPercent`; `workshop_payout = line_total − fee`; **designer payout = null** (`orderMoney.ts:143-168`). C-1 OPEN: designer không hưởng dòng in.
- Digital: `designer_payout = line_total × royalty%`; `platform_fee = line_total × marketplaceFee%`; workshop null (`orderMoney.ts:172-213`).
- Shipping cộng vào payout xưởng nếu có dòng in (`orderMoney.ts:250-260`).
- Missing config ⇒ `null` + `missingConfig`, UI `—`; không bịa 0.
- `payout_status` chỉ là cờ `unpaid/paid/partial`; **không có giao dịch chi/ledger**.

### 8.4 Thu tiền / COD / payout

- Payment: manual VietQR; `payment_transactions` chỉ admin; `payment_gateway='manual'`; không gateway/webhook/email.
- COD: UI disabled + copy “COD chưa bật”; stage gate chặn stage ≥3 nếu `payment_method='cod'`; policy vẫn cho `payment_status='cod'` lúc insert. Fixture có 1 đơn `payment.status='cod'` nhưng `payment_status='unpaid'`.
- Payout: `designer_payout_info` bank/tax; `orders.designer_payout_status/workshop_payout_status`; **không** bảng payout request/transaction/ledger; admin “Đối soát” disabled; `Group2DesignersPanel` nói không có bảng yêu cầu rút.
- Settlement/available: không có; UI designer `—`.

### 8.5 Refund/idempotency

| Case | Hiện tại | Bằng chứng |
|---|---|---|
| Full refund paid order | RPC `refund_order(p_order_id,p_amount,p_reason)`; `p_amount` null = full; `p_amount` khác total >0.5 ⇒ 22023 | DB function; `20261113…:11-58` |
| Same order refunded again, same amount | Trả bản ghi cũ + revoked count | DB function; `orderRefundResult.ts` |
| Same order refunded again, different amount | **Raise 23505** “xung đột” | DB function; unit test `orderRefundResult.test.ts`; **FIXED** |
| Concurrent refund | `refund_order` không `FOR UPDATE`; `order_refunds` **không UNIQUE(order_id)** → 2 admin có thể tạo 2 refund | DB function; `pg_indexes` chỉ PK | **INFERRED** |
| Refunded → confirm again | `confirm_payment_atomic` chỉ chặn `paid`, **không chặn `refunded`** → có thể set `paid` lại, thêm payment row; file vẫn revoked | DB function | **CONFIRMED static**; runtime NOT RUN |
| Revoke entitlement | `order_files.revoked_at/reason`; trigger `isPaid=false` | DB function + `fn_orders_refund_payment_flag` |
| Partial refund | **Không**; chỉ full | DB function |
| 24h condition | **Không code**; C-3 OPEN | `BUSINESS-RULES.md:70-72` |
| Buyer request refund/cancel | **Không UI/writer** | `MyOrdersView`; no cancel writer |
| Refund asset file | File object vẫn tồn tại; `order_files` revoked; buyer storage heuristic có thể replay (§9) | DB policies |

### 8.6 Tax/invoice

`InvoiceModal` in VAT document phía client; không e-invoice/tax authority; VAT rate từ `pricing_global_settings`; thiếu config ⇒ ẩn dòng VAT, không bịa 8%. `payment_transactions` không có invoice id.

### 8.7 Đối chiếu quyết định PO (nguồn: `BUSINESS-RULES.md`, `W2-DECISIONS.md`)

| Quyết định | Trạng thái | Code hiện tại |
|---|---|---|
| Hai kênh bán | **DECIDED** | Có UI/DB; print chưa vận hành được |
| Designer nộp, admin publish | **DECIDED + CURRENT** | #13 + admin save; 0 published |
| Version bất biến | **DECIDED, GAP** | Không bảng version; checkout hardcode `v2.1`; asset sau bán mutable |
| Snapshot giá, khách chấp nhận lại nếu đổi | **DECIDED, CODE-DIVERGES** | Snapshot có; giá in client; không re-accept |
| COD chưa bật | **DECIDED 12/11** | UI disabled; gate ≥3; policy vẫn nhận COD stage 0 |
| Xưởng tự báo giá per-job, N+1 thay N | **DECIDED 12/11, GAP** | Không bảng/RPC/UI; `quotes` không phải RFQ |
| Xưởng accept/decline + reassign + ETA | **DECIDED, GAP** | Chỉ accept = stage 1; không decline |
| VCUBE QC + ship + warranty | **DECIDED, GAP** | QC RAM; no carrier/tracking |
| Settlement pending/available/paid | **DECIDED, GAP** | Chỉ cờ; no ledger |
| Refund 24h | **OPEN C-3** | Chỉ full refund admin; no 24h |
| Guest digital | **OPEN C-7** | Claim sau login; no direct download |
| Print MVP | **OPEN C-6** | **Đang nhận đơn/tiền in** dù không in được — CODE-DIVERGES |
| Mixed | **OPEN C-11** | Digital validated, print not; full refund only |
| License | **OPEN C-2** | `license_type` hiển thị; `download_limit` không enforce |

---

## 9. Bảo mật / tính toàn vẹn

### 9.1 Đã xác nhận (SOURCE + DB_READ)

1. **Giá in/mixed/total client-controlled** — P0. `CheckoutView.tsx:120-132,243`; `database.ts:349,389`; `20261112…:193,250-251`; trigger chỉ kiểm digital (`20261114…:11-40`). Hệ quả: underpay, payout/royalty sai; admin confirm trên snapshot client.
2. **Asset số đã bán mutable ở path `cad/`** — P0 policy. `vcube_cad_files_cad_owner_rw` `FOR ALL` (`storage_scheme.sql:61`), không `fn_asset_sold`; upload hiện tại dùng `cad/<uid>/<uuid>` (`fileStorage.ts`). `digital_assets` row cũng `ALL` (`harden_rls.sql:637`). WIP thêm 4 policy `cad_owner_*` nhưng **chưa áp**. Data hiện 0 `order_files` ⇒ chưa có nạn nhân thực; policy gap đã xác nhận. **Kiểm policy song song:** trong 11 storage policy, không có policy permissive thứ hai cho UPDATE/DELETE `cad/` ngoài `cad_owner_rw`; nhưng signed URL đã phát vẫn sống tới TTL 60s, revoke `order_files` không thu hồi URL đã ký.
3. **Workshop public read lộ giá vốn/đơn giá/contact** — P1. `workshop_machines/materials/accessories` policy `using(true)` cho anon (`harden_rls.sql:407-413`); `workshop_profiles` public `verified_status='Verified'` (`:415-418`). `inspect-db` đọc được 4 material/4 machine/2 profile bằng publishable key; cột gồm `price_per_kg`, `hourly_rate`, `cost_price`, `electricity_rate_override`, `labor_rate_override`, `contact_email/phone`. UI `PreferencesTab` lại nói đây là số riêng của xưởng.
4. **Workshop assigned đọc toàn bộ cột `orders`** — P1. Policy row `assigned_workshop_id = current_workshop_partner_id()` (`harden_rls.sql:815`); `authenticated` có SELECT 43/43 cột gồm `secure_access_token`, `shipping_address`, `platform_fee_amount`, `designer_payout_amount`. RUNTIME chưa đo vì thiếu JWT; **CONFIRMED policy/DB**, exploit cần fixture.
5. **Storage `buyer_read` heuristic mở lại sau refund** — P1 latent. `vcube_cad_files_buyer_read` dùng `orders.items::text LIKE '%path%'`, không `revoked_at` (`harden_rls.sql:1208-1226`); buyer authenticated có thể tạo đơn mới `pending_payment` chứa path cũ (guest insert policy) rồi `createSignedUrl`. `order_files`/RPC thì đã revoke đúng. Hiện 0 `order_files`/0 object nên chưa có path thật; exploit **INFERRED**, cần project test. URL đã ký trước refund vẫn sống tới TTL 60s — ghi là rủi ro tồn dư riêng, không hứa revoke tức thời.
6. **`owner_read` so khớp email JWT** — P1 conditional. `vcube_orders_owner_read`: `user_id = auth.uid() OR customer_email = auth.jwt()->>'email'` (DB). Guest email không xác thực (`CheckoutView.tsx:558-567`). Nếu auth email confirmation tắt, đăng ký email nạn nhân có thể đọc đơn guest. **UNVERIFIED config**; cần test project disposable.
7. **service_role bypass stage gate** — P1 defense-in-depth. `20261113…:71` `if jwt role='service_role' return new`; DB function xác nhận. Insert guard `fn_orders_insert_guard` **không** bypass, nhưng service_role update stage được. Secret key server-only; không lộ client.
8. **Print gate không được DB cưỡng chế** — P1 integrity. `fn_orders_stage_gate` chỉ +1 và paid/COD; không đọc `order_print_files`/verification. Workshop assigned PATCH stage 3 nếu paid ⇒ bypass app gate. **SOURCE + DB_READ**; write NOT RUN.
9. **Stage gate cho lùi/đổi status tự do** — P2 integrity. `fn_orders_stage_gate` chỉ chặn `v_new > v_old + 1`; không chặn lùi/terminal; `status` nằm trong allowlist workshop (`fn_protect_order_privileged_columns`). Workshop có thể set `completed` ở stage 0 (RLS/trigger cho qua), kho không trừ.
10. **Default legacy checkout/idempotency** — P1/P2. `VITE_ATOMIC_ORDER` không có trong `.env`; `orderGateway.ts:79-101` mặc định legacy, idempotency key bị bỏ; retry sau timeout có thể tạo 2 đơn. Token guest client sinh (`CheckoutView.tsx:186`). Prod flag **UNVERIFIED**.
11. **Guest claim lệch khoá** — P1 functional/security adjacent. `claim_guest_order` khớp `orders.id`; UI hiện `orderNumber` và placeholder `ORD-2026-000123`; token chỉ hiện một lần, không email. **CONFIRMED source + browser success screen**.
12. **Refund full-only/24h** — P1 business gap. `refund_order` từ chối amount khác total; không 24h; C-3 OPEN. Không phải lỗi bảo mật, nhưng không đáp ứng lời hứa refund file.
13. **Anon broad grants** — P3 hardening. `orders` anon INSERT 43 cột (RLS with_check hạn chế), `designer_profiles` anon SELECT một số cột; RLS chặn row. Không kết luận leak nếu chưa có API response.

### 9.1b Bổ sung từ 5 lane (SOURCE + DB_READ, 2026-11-16)

14. **Dual payload `orders.items` vs `p_items`** — **P0 bất biến, mức khai thác chưa xác minh**. `create_order_atomic` kiểm giá digital trên `p_order->'items'` (`20261112…:198`; trigger `fn_orders_digital_price`) nhưng ghi `order_items` từ `p_items` riêng (`:238-258`); `finalize_digital_delivery` cấp file theo `order_items` (`20261114…:100-127`). Về lý thuyết gửi `items` rẻ + `p_items` đắt → đơn rẻ nhận asset đắt. **Nhưng:** checkout hiện gửi `p_items=[]`; Admin UI dùng legacy `confirmManualPayment` đọc `orders.items` chứ không đọc `p_items`; chỉ khi caller gọi RPC trực tiếp + `confirm_payment_atomic`/server path dùng `p_items` mới chạm chuỗi. Vì vậy: **CONFIRMED static invariant gap; exploit end-to-end UNVERIFIED** — cần project disposable.
15. **Royalty escalation qua DELETE/INSERT `designer_profiles`** — **P0 quyền ghi; chưa chứng minh đã nhận 100%**. Policy `owner_all` (`harden_rls.sql:479-484`) cho ALL own; `authenticated` có table `DELETE/INSERT` và 15/15 column grant; trigger `fn_protect_designer_profile_privileged_columns` chỉ `BEFORE UPDATE` (`pg_trigger tgtype=19`; `#6:20-22`) → xoá row rồi insert `royalty_percent=100` là **đường ghi mở**. FK duy nhất trỏ tới `designer_profiles` là `designer_payout_info` `ON DELETE CASCADE`; không có RESTRICT chặn. `collectDesignerRoyaltyRates` thấy 1 rate 100 nếu row cũ đã xoá. **CONFIRMED policy/grant/trigger; exploit chưa chạy, chưa chứng minh tiền đã trả.**
16. **Workshop token → claim guest order → file** — **P1 latent chain (containment P0)**. Workshop assigned đọc full row `orders` kể cả `secure_access_token` (`harden_rls.sql:815`; DB 43 cột); `claim_guest_order` chỉ cần id+token (`20261112…:630-657`); sau claim gọi `get_my_order_files`/signed URL. Điều kiện: guest order được gán, đã paid, đã finalize, object tồn tại; hiện DB có **0 guest order, 0 order_files, 0 object** nên **chưa có chuỗi chạy được**. Vẫn phải thu hẹp token ngay.
17. **`open_design_requests` view owner-rights DML** — P1. View `security_invoker=false`, owner `postgres`, định nghĩa chỉ `designer_id IS NULL AND current_app_role() IN ('designer','admin')`; `authenticated` có INSERT/UPDATE/DELETE/TRUNCATE qua ACL; `information_schema.views.is_updatable=YES`; #7 chỉ revoke `public, anon`, thiếu `authenticated` (`20261012090000_sec02_open_requests.sql:37-63`). Đây là **view owner-rights**, không phải `SECURITY DEFINER` function. Designer/admin có thể DML qua view; customer nhiều khả năng bị view WHERE chặn. **CONFIRMED ACL; runtime NOT RUN** — chưa nói brief đã bị sửa.
18. **Public data surface rộng** — P1. `app_settings` public read `true` (bank/tax/invoice khi admin điền), `workshop_partners` public `true` (address/phone/email), `printer_fleet` public (acquisition/hourly/consumables), `materials.cost_per_kg`, `accessories.cost_price`, `designer_profiles` royalty/total_sales. DB 1 app_settings row hiện bank null/`{}` nhưng **latent**; 2 partner có contact; 4 material/4 machine/2 profile đọc được. **CONFIRMED policy + inspect-db**.
19. **`digital_assets.product_id` không FK/unique** — P1. Chỉ PK/FK designer/check download_limit; designer có thể insert asset cho product người khác; admin confirm chọn **first match** (`orderService.ts:515-517`), DB finalize giao **tất cả** asset cùng product → giao không tất định/sai file. **CONFIRMED DB constraints + source**.
20. **Designer tự bơm social proof/attribution** — P1. `products` UPDATE row-level không guard cột; payload ghi `rating/reviews_count/prints_count/badge/designer` (`database.ts:210-239`); publish gate không kiểm các cột này. 10 products `designer_id` null, 8 `seller_type=designer` → 8 sản phẩm bị publish guard chặn. **CONFIRMED source+DB**.
21. **Refund re-pay/concurrent** — P1. `confirm_payment_atomic` không chặn `refunded`; `refund_order` không `FOR UPDATE`; `order_refunds` không UNIQUE(order_id). **CONFIRMED static**; race INFERRED.
22. **Rerun harden xoá policy #13** — P1 ops. `v_keep` không có 4 `vcube_products_designer_*`; `v_tables` có `products` → rerun `20261010_harden_rls.sql` **drop** 4 policy designer; đồng thời revert `order_files`/storage về bản lab/no-revoke. WIP lint chỉ quét storage sibling, không quét table policy. **CONFIRMED source/DB metadata**.
23. **Admin data-honesty** — P1/P2. Toast success trước khi DB xác nhận (products/materials/accessories; printers fire-and-forget), dispatcher gắn “Chưa phân bổ” cho cả đơn completed, “Kho xưởng” ghi catalog thay vì `workshop_materials`, payout bank block dead (`bankName=null` luôn), `total_royalties_earned` gắn nhãn “Đã trả”, admin invoice missing. **CONFIRMED source; admin runtime mock only**.
24. **Legacy admin confirm bỏ gate `pricing_source`** — P1. `confirmManualPayment` ghi `order_files` trực tiếp (`orderService.ts:510-556`); `AdminOrderDetailPanel.tsx:130` dùng legacy; `finalize_digital_delivery` gate chỉ có ở RPC (`20261114…:89-95`), còn `confirm_payment_atomic` không được UI gọi. **CONFIRMED source+DB**; runtime NOT RUN.

### 9.2 Trust boundary

- **Client là untrusted:** mọi giá/tổng/status/token/print path đến từ client phải bị server kiểm. Hiện digital price được kiểm; print/mixed/total chưa.
- **Workshop là trusted partner nhưng không toàn quyền:** RLS row assigned; trigger cột; vẫn đọc PII/token và public cost fields.
- **Designer là seller nhưng không đọc order:** cần policy/view có kiểm `order_items.designer_id = auth.uid()`; hiện không có.
- **service_role là root:** chỉ server/script; nếu lộ secret, stage gate/print gate không bảo vệ.
- **Storage path:** `cad/` và `digital/` scheme; `..`/3 cấp guard có; sold guard chỉ `digital/` + WIP `cad/`.

---

## 10. UX/UI

### 10.1 Public runtime (RUNTIME, dev local)

- **17 URL chọn mẫu** (12 public + 5 guard private) × 390/1440 = **34 lượt**: 0 tràn ngang, 0 `pageerror`, 0 ảnh thiếu `alt`; 1 console 401 ở `/order-success/DEMO-O02` (guest không token, đúng sau revoke anon). **Không đo 768**, không đo mọi variant/alias. Các empty state:

| Route | 390 | 1440 | Ghi chú |
|---|---|---|---|
| `/`, `/explore` | PASS | PASS | catalog rỗng “đang cập nhật” — **không chứng minh PDP có hàng** |
| `/products/DEMO-P10` | PASS 404 | PASS 404 | sản phẩm under review, đúng |
| `/personalize` | PASS empty | PASS empty | “Chưa có mẫu nào” |
| `/quote` | PASS empty | PASS empty | “Chưa có bản vẽ nào để phân tích” |
| `/cart`, `/checkout` | PASS empty | PASS empty | form không render khi giỏ rỗng |
| `/tracking`, `/tracking/:id` | PASS | PASS | cổng tra cứu |
| `/order-success/:id` | PASS error | PASS error | “Không tải được” + retry, không ô token |
| `/auth/login`, `/auth/register` | PASS | PASS | form |
| `/admin`,`/designer`,`/lab`,`/orders`,`/assets` | PASS redirect | PASS redirect | `/auth/login?redirectTo=…` |

### 10.2 Vấn đề UX đã xác nhận (source)

1. **Digital-only vẫn bắt địa chỉ giao hàng** (`CheckoutView.tsx:536-609`): fullName/phone/email/city/district/address required; không conditional theo `physicalItems.length`; copy “nhận hàng” cho file số. P2 conversion.
2. **Guest `/order-success/:id` không có token** hiện “Không tải được + Thử lại” vĩnh viễn, không hướng dẫn nhập token/`/tracking` (RUNTIME 401). P2.
3. **Claim guest order** label “Mã đơn hàng” + placeholder `ORD-2026-000123`, nhưng RPC cần `orders.id` (`VCB-…`), trong khi success hiện `#VCUBE-…`. P1 functional UX.
4. **Pipeline 8 nấc không nhất quán:** khách/lab `OrderProgress.tsx:13-22` nấc 3 “Gia nhiệt”, 4 “Đang in”, 6 “QC”; admin `useProductionStore.ts:49-154` nấc 3 “Đang in”, 5 “QC”, 6 “Đóng gói”; status map lab vs admin lệch. P2.
5. **Designer dashboard** hiện “Doanh thu & hoa hồng khả dụng —”, “Lượt tải” từ `salesCount` không map DB (luôn 0), “Đơn in” từ `prints_count` catalog (demo), QC “—”. Dữ liệu không phải sales thật; ghi rõ nguồn. P2/P3.
6. **Admin “Đối soát (sắp có)” disabled**; quote-calc là calculator, không RFQ; Group3 ghi rõ `quotes` không phải RFQ. P2 product.
7. **Print CTA vẫn mở** dù print channel không vận hành: PDP “Đặt in 3D”, `/quote` “Đặt in ngay (chuyển đến thanh toán)”; C-6 yêu cầu disabled/lý do nếu chưa mở. **CODE-DIVERGES P0**.
8. **QC toast nói “chưa có cột DB”** — trung thực, nhưng UI vẫn cho thao tác; reload mất. P1.
9. **Admin không có field `partner_id`** trong form xưởng/duyệt; dropdown phân bổ chỉ lấy profile có `partner_id`; xưởng mới không nhận job. P1.
10. **Admin toast “thành công” trước DB** (products/materials/accessories; printers fire-and-forget), dispatcher gắn “Chưa phân bổ” cho đơn completed, “Kho xưởng” ghi catalog thay vì `workshop_materials`, payout bank block dead + “Đã trả” từ `total_royalties_earned`, admin order detail thiếu hoá đơn. P1/P2.

### 10.3 Accessibility / responsive

- Public: h1 duy nhất mỗi trang, 0 ảnh thiếu alt, focus/aria cơ bản có; chưa chạy axe/keyboard đầy đủ.
- Private: **NOT RUN** — không có phiên; không đánh giá admin/designer/workshop 390/768/1440 với DB thật.
- Admin **mock-only**: 24 section × 390/768/1440 = 72 lượt, REST/Auth intercept, 0 pageerror/0 console error/0 tràn; h1 khớp nav. Đây **không** phải runtime DB/RLS.
- Các nút disabled có `title`/aria-disabled; COD disabled có lý do; empty state có CTA.

---

## 11. QA

### 11.1 Lệnh & kết quả (TEST)

| Lệnh | Kết quả | Ghi chú |
|---|---|---|
| `npm run lint` | **PASS** (tsc 0 lỗi) | HEAD + dirty tree |
| `npm run test:unit` | **PASS 345/345**, 0 fail/skip | 26 file test; gồm WIP `orderMoney` |
| `npm run build` | **PASS** 15.12s | index 755.61 kB / gzip 206.26; three 531.66 / 133.24; supabase 221.01 / 57.75 |
| `npm run check` | **PASS 24/24 gate**, 0 hồi quy baseline | gồm `verify-rls`, `inspect-db`; live read-only; **không** `--writes` |
| `node scripts/verify-rls.mjs --json` | **30 PASS / 0 FAIL / 1 info** | anon; 0 bảng hở RLS; storage 0 file |
| `node scripts/inspect-db.mjs` | 32/32 mục tồn tại; 0 bảng hở | products publishable 0 dòng / secret 10 ⇒ 0 published |
| Browser 17 URL chọn mẫu ×2 | **34 PASS**, 0 pageerror/tràn; 1 console 401 | 12 public + 5 guard; dev local; catalog rỗng; không 768 |
| E2E guest order | **NOT RUN** (dry-run chỉ đọc; 0 product published; ghi DB SKIP) | không submit |

### 11.2 Scenario matrix

| Actor | Digital | Print | Mixed | Guest | Positive | Negative | Trạng thái |
|---|---|---|---|---|---|---|---|
| Buyer | Có source; 0 published; 0 file; guest no download | Có source; no file/gate | Có source; price gap | Có source; claim mismatch | NOT RUN | NOT RUN | SOURCE; runtime public only |
| Designer | Listing/upload source; no sales read | Print royalty null | — | — | NOT RUN | NOT RUN | SOURCE + DB policy |
| Workshop | — | Queue/stage source; no print file/QC | — | — | NOT RUN | NOT RUN | SOURCE + DB policy |
| Admin | Confirm/refund source; no ledger | Assign/stage source; QC RAM | — | — | NOT RUN | NOT RUN | SOURCE + DB policy |
| Anon | RLS 0 rows | — | — | Redirect | **PASS** verify-rls | n/a | TEST |

### 11.3 Route coverage

- Đã đo **17 URL chọn mẫu**: 12 public (render/empty) + 5 guard (`/admin`, `/designer`, `/lab`, `/orders`, `/assets` → redirect login), 2 viewport 390/1440. **Không** đo 768, không đo toàn bộ alias/variant; 32 entry route gồm 24 render + 8 redirect.
- Private **0/…** route đã đo với phiên thật: `/orders`, `/assets`, `/account`, `/designer/*`, `/admin/*`, `/lab/*` → **NOT RUN**.
- Vì vậy **không** dùng “public 54/54” hay “redirect guard PASS” để kết luận private/DB/authorization đúng.
- Môi trường: **local dev + project Supabase trong `.env`**; docs `rls-runbook` gọi là production nhưng **chưa có Vercel env để xác nhận độc lập**; chỉ SELECT/metadata, không chạy write.

---

## 12. Findings registry

> Mức: **SECURITY** / **LAUNCH_BLOCKER** / **FUNCTIONAL** / **UX** / **TECH_DEBT** + priority. `CONFIRMED` = evidence trực tiếp; `INFERRED` = suy luận có kiểm; `UNVERIFIED` = cần fixture. Repro chỉ mô tả, **không chạy** trên shared/prod.

| ID | Mức/prio | Actor/flow | Hiện trạng → expected | Evidence | Mức | Tác động | Repro an toàn | Đề xuất/acceptance |
|---|---|---|---|---|---|---|---|---|
| **SEC-01** | SECURITY P0 | Buyer checkout, admin confirm | `total_amount`, print/mixed unit price, fee/payout do client khai → server reprice từ product/quote/version | `CheckoutView.tsx:120-132,243`; `database.ts:349,389`; `20261112…:193,250-251`; `20261114…:11-40` | SOURCE+DB_READ CONFIRMED | Underpay; payout/royalty sai; ledger sai | sửa localStorage giá rồi reload `/checkout`, không submit; so số | server reprice; reject forged total; positive paid đúng, negative lệch >0.5 |
| **SEC-02** | SECURITY P0 | Designer asset sau bán | `digital_assets` ALL; `cad_owner_rw` ALL không sold guard; WIP 4 policy chưa áp → owner không được sửa/xoá file đã bán | `harden_rls.sql:637`; `storage_scheme.sql:61`; `w21:140-225`; DB storage 11 | SOURCE+DB_READ CONFIRMED | Buyer tải file khác/404; mất bằng chứng | policy/DB only; không upload/delete thật | migration sạch có review (không apply WIP nguyên trạng); guard row `digital_assets`; negative designer B/đã bán |
| **SEC-03** | SECURITY P1 | Workshop/public | `workshop_machines/materials/accessories` public `using(true)`; `workshop_profiles` Verified public; lộ cost/rate/contact | `harden_rls.sql:407-418`; DB policies; `inspect-db` 4/4/2 rows | DB_READ CONFIRMED | Lộ giá vốn/biên lợi nhuận/contact cho đối thủ | anon GET aggregate trên project test (không đọc PII thật) | bỏ public read hoặc view cột công khai; owner decision |
| **SEC-04** | SECURITY P1 | Workshop assigned | SELECT 43/43 cột orders gồm `secure_access_token`, address, fee/payout → chỉ cột cần | `harden_rls.sql:815`; column privileges 43 | DB_READ CONFIRMED | Lộ PII/token/biên lợi nhuận | JWT workshop fixture GET select cột; NOT RUN | revoke table SELECT, grant cột/view `orders_lab` |
| **SEC-05** | SECURITY P1 | Buyer refund/file | `buyer_read` dùng `items LIKE path`, không revoked → tạo đơn mới chứa path cũ để ký lại | `harden_rls.sql:1208-1226`; DB policy | SOURCE+DB_READ; exploit INFERRED | Tải file sau refund nếu biết path | project disposable: user+object test, refund, tạo order mới, sign; NOT RUN | bỏ heuristic; chỉ `order_files` + revoked; negative |
| **SEC-06** | SECURITY P1 | Buyer/guest | `owner_read` match `customer_email` JWT; guest email không xác thực → đọc đơn nếu email confirmation off | DB policy; `CheckoutView.tsx:558-567` | SOURCE+DB_READ; exploit UNVERIFIED | Lộ PII/đơn guest | project test bật/tắt confirm; NOT RUN | bỏ email fallback hoặc xác thực email; token-only guest |
| **SEC-07** | SECURITY P1 | Workshop/admin stage | `service_role` bypass stage gate; print gate không có DB rule → PATCH stage 3 nếu paid | `20261113…:71`; DB function; `printFileReadiness.ts` | SOURCE+DB_READ CONFIRMED | Bỏ qua cổng in/tiến trình nếu secret/lab lạm dụng | JWT workshop fixture PATCH stage; NOT RUN | bỏ service_role bypass hoặc audit; đưa print gate vào RPC/trigger |
| **SEC-08** | SECURITY P1 | Checkout | legacy mặc định; idempotency bị bỏ; token guest client sinh → retry 2 đơn/token yếu. **Chỉ chứng minh local `.env` không flag; prod build/env chưa đọc.** | `orderGateway.ts:79-101`; `.env` local không flag; `CheckoutView.tsx:186` | SOURCE CONFIRMED (local); **production UNVERIFIED** | Đơn trùng/thanh toán 2 lần; đoán token | code/unit; không submit; kiểm deployed build/env | bật RPC + bắt buộc idempotency; token server; revoke legacy |
| **FUNC-01** | LAUNCH P0 | Buyer print / workshop | `/quote` không lưu CAD; no print-files/order_print_files/verifier; UI vẫn nhận đơn/tiền in; gate chặn nấc 3 | `Tool3DView.tsx:176-260,238`; `QuoteSummaryPanel.tsx:374-385,491-500`; `printFileReadiness.ts:34-37`; DB buckets/tables | SOURCE+DB_READ CONFIRMED | Bán job không in được; mất file khi reload; tiền treo | upload STL rồi xem cart (không submit); NOT RUN submit | C-6 fail-closed: disable print CTA/nhận tiền; hoặc print-files + verifier + quote per-job |
| **FUNC-02** | LAUNCH P0/P1 | Buyer guest digital | Guest paid không tải file: RPC authenticated-only; `/assets` protected; checkout finalize trước paid trả 0 | `#14:581,623`; `AssetLibraryView.tsx:101-114`; `CheckoutView.tsx:279-297`; `OrderSuccessView.tsx:196` | SOURCE+ACL CONFIRMED; runtime NOT RUN | Guest không nhận được hàng | tạo guest order fixture paid; mở `/assets`; NOT RUN | C-7: login-before-pay hoặc token download; positive/negative |
| **FUNC-03** | LAUNCH P0 | Catalog/public | 0 sản phẩm published; 9 draft/1 under review; 10/10 `designer_id` null, 8 `seller_type=designer` bị guard chặn → storefront rỗng | DB `products`; `20261010…:320`; `productPublish.ts:128-134`; RUNTIME `/explore` | DB_READ+RUNTIME CONFIRMED | Không thể bán/demo PDP/checkout | mở `/explore`, `/products/DEMO-P10` | gán `designer_id` + publish 1 sản phẩm đủ điều kiện; data seed |
| **FUNC-04** | FUNCTIONAL P1 | Designer | 0 policy designer đọc orders/order_items; dashboard không nhận orders; balance luôn `—`; payout chỉ bank | DB policies; `DesignerDashboardView.tsx:74,123`; `DesignerOverviewTab.tsx:26-37,121-126` | SOURCE+DB_READ CONFIRMED | Designer không thấy doanh thu/royalty; không tin được marketplace | JWT designer fixture GET orders; NOT RUN | policy/view `designer_order_lines`; UI sao kê; acceptance A/B |
| **FUNC-05** | FUNCTIONAL P1 | Workshop/Admin | No quote per-job/version/expiry/accept/decline/SLA/reassign; “accept” = stage 0→1 | `quotes` baseline; `database.ts:511-527`; `queueRowModel.ts:69-93`; grep 0 | SOURCE+DB_READ CONFIRMED | Không vận hành mạng xưởng; C-10/C-3 | source/DB; runtime NOT RUN | schema quote + RPC + UI; PO C-10 |
| **FUNC-06** | FUNCTIONAL P1 | Admin/Workshop | QC pass/notes/proof chỉ RAM; no order_qc/proof table; carrier/tracking no writer; assigned_printer no writer | `Group5:230,1277-1335`; DB no columns; `WorkshopSettingsView.tsx:277-311` | SOURCE+DB_READ CONFIRMED | Không có bằng chứng QC/giao; tranh chấp | source; runtime NOT RUN | bảng QC/proof + handover/shipment; C-8 |
| **FUNC-07** | FUNCTIONAL P1 | Finance/Designer/Workshop | No ledger/payout transaction/available; only status flags; “Đối soát” disabled | DB tables; `AdminSidebar.tsx`; `Group2DesignersPanel.tsx:616`; `MONEY-AND-SETTLEMENT.md` | SOURCE+DB_READ CONFIRMED | Không trả/đối soát được; “paid” vô nghĩa | source/DB | ledger append-only + settlement + payout idempotent; C-5 |
| **FUNC-08** | FUNCTIONAL P1 | Guest | Claim requires `orders.id`, UI shows/asks orderNumber; token one-time; no email | `claim_guest_order` DB; `AccountView.tsx:530-546`; `OrderSuccessView.tsx:68` | SOURCE+DB_READ CONFIRMED | Guest không claim được; mất token = mất đơn | source; browser success screen | fix copy/id or claim by orderNumber+token; email/resend |
| **FUNC-09** | FUNCTIONAL P1/P2 | Buyer/Admin | No buyer cancel; refund RPC full-only; no 24h; cancelled filter dead | `MyOrdersView.tsx:99,108`; `refund_order` DB; grep 0 writer | SOURCE+DB_READ CONFIRMED | Không xử lý huỷ/hoàn một phần/24h | source; runtime NOT RUN | C-3/C-4 policy; cancel writer; refund rules |
| **FUNC-10** | FUNCTIONAL P2 | Buyer license | `download_limit`/license chỉ hiển thị; signed URL không counter/watermark | `deliveryService.ts:76`; `AssetLibraryView.tsx:45`; `assetService.ts:42-55` | SOURCE CONFIRMED | License không enforceable | source | enforce counter/watermark hoặc bỏ claim |
| **UX-01** | UX P2 | Buyer digital | Digital-only vẫn bắt address/phone/city/district; copy “nhận hàng” | `CheckoutView.tsx:536-609` | SOURCE CONFIRMED | Giảm conversion; sai ngữ cảnh | source | conditional required theo `physicalItems.length` |
| **UX-02** | UX P2 | All | 8-stage labels/status maps lệch giữa khách/lab/admin | `OrderProgress.tsx:13-22`; `useProductionStore.ts:49-154`; `workshop/constants.ts:20-29` | SOURCE CONFIRMED | Cùng đơn hiểu khác nhau | source | một pipeline constant + test |
| **UX-03** | UX P2 | Guest | `/order-success/:id` no token → error+retry, no token entry | `routeWrappers.tsx:330-390`; RUNTIME 401 | RUNTIME CONFIRMED | Guest tưởng lỗi mạng | browser | CTA nhập token/`/tracking`; copy |
| **DATA-01** | DATA P2 | Finance | 2 paid orders nhưng 0 `payment_transactions`; fixture inconsistency | DB counts | DB_READ CONFIRMED | Không đối soát được; seed gây hiểu sai | SELECT aggregate | seed payment rows or mark demo; report source |
| **DATA-02** | UX P3 | Designer | `prints_count` catalog/demo (17–210) hiển thị “Đơn in đã xuất”; `salesCount` không map DB → 0 | `DesignerOverviewTab.tsx:73-90`; DB prints_count; mapper | SOURCE+DB_READ CONFIRMED | Số liệu không phải sales thật | source/DB | label catalog metric or compute from orders |
| **DEBT-01** | TECH_DEBT P2 | Ops/security | Rerun harden after #14/#16 có thể mở lại `order_files` lab/no-revoke; storage ALL; WIP cad chưa áp | `20261010…:581` vs DB policy; WIP diff | SOURCE+DB_READ CONFIRMED | Regression bảo mật khi rebuild | so file/DB; không apply | runbook “không rerun harden đơn lẻ”; migration guard |
| **DEBT-02** | TECH_DEBT P2 | Catalog/order | No version table; checkout hardcode `version:'v2.1'`; `order_items` no license/version | `CheckoutView.tsx:212`; DB product cols | SOURCE+DB_READ CONFIRMED | Order không chứng minh version/license | source/DB | C-9; snapshot version/license |
| **DEBT-03** | TECH_DEBT P2 | Admin | Audit chỉ `setting_audit`; no order/payment/payout history/version | `AdminAuditLogPanel`; DB tables | SOURCE+DB_READ CONFIRMED | Không truy vết tài chính | source/DB | audit/event ledger |
| **DEBT-04** | TECH_DEBT P3 | DB | Anon broad column grants; table TRUNCATE/TRIGGER ACL (PostgREST không dùng) | column privileges; DB ACL | DB_READ CONFIRMED | Bề mặt tấn công rộng; RLS vẫn chặn | metadata | revoke least privilege; verify |

### 12.2 Bổ sung từ 5 lane (không lặp lại các row ở §12.1)

| ID | Mức/prio | Actor/flow | Hiện trạng → expected | Evidence | Mức | Tác động | Acceptance |
|---|---|---|---|---|---|---|---|
| **SEC-09** | SECURITY P0 (invariant) | Checkout/RPC | `orders.items` dùng kiểm giá; `p_items` dùng ghi `order_items`/giao file → lý thuyết gửi rẻ nhận đắt; UI hiện gửi `p_items=[]`/legacy đọc `orders.items` | `20261112…:198,238-258`; `20261114…:100-127`; DB defs; `CheckoutView.tsx:268` | SOURCE+DB_READ; exploit **UNVERIFIED** | Underpay/price substitution **nếu** caller RPC trực tiếp + confirm atomic; chưa chứng minh qua UI | một payload duy nhất; server reprice `order_items` từ `orders.items` + product/version; test project disposable |
| **SEC-10** | SECURITY P1 (containment P0) | Workshop → guest | Workshop assigned đọc token → `claim_guest_order` → `get_my_order_files`/signed URL; cần guest assigned+paid+finalized+object | `harden_rls.sql:815`; `20261112…:630-657,1017-1030`; DB 43 cột; 0 guest/0 file/0 object | SOURCE+DB_READ; chain **UNVERIFIED** | Chiếm quyền tải file guest nếu điều kiện đủ | revoke token/column; claim chỉ buyer; audit; test A/B |
| **SEC-11** | SECURITY P0 (write path) | Designer | `designer_profiles` ALL own + authenticated DELETE/INSERT + trigger chỉ UPDATE → có thể DELETE/INSERT `royalty_percent=100`; FK payout cascade, không RESTRICT | `harden_rls.sql:479-484`; `#6:20-22`; `pg_trigger tgtype=19`; table grants; `pg_constraint` | SOURCE+DB_READ CONFIRMED; exploit NOT RUN | Royalty 100%, xoá payout info cascade | trigger BEFORE INSERT/UPDATE/DELETE; cấm delete; verify rate + test role |
| **SEC-12** | SECURITY P1 | Customer/Designer | View `open_design_requests` `security_invoker=false`, owner `postgres`, authenticated DML ACL; view WHERE chỉ `designer_id is null` + role designer/admin → designer/admin có thể DML qua view; customer nhiều khả năng bị WHERE chặn | `20261012090000_sec02_open_requests.sql:37-63`; DB ACL `authenticated=arwdDxtm`; view def/owner | SOURCE+DB_READ CONFIRMED ACL; runtime NOT RUN | Sửa/xoá brief ngoài RLS base nếu role designer/admin | revoke DML authenticated, chỉ grant SELECT; test I/U/D role |
| **SEC-13** | SECURITY P1 | Public | `app_settings` bank/tax, `workshop_partners` contact, `printer_fleet` cost, `materials.cost_per_kg`, `designer_profiles` royalty public | `harden_rls.sql:307-312,536`; DB policies `using(true)`; inspect-db rows | DB_READ CONFIRMED (bank hiện null/`{}`) | Lộ COGS/contact/bank khi điền | public view cột an toàn; owner chốt |
| **SEC-14** | SECURITY P1 | Admin/refund | `confirm_payment_atomic` không chặn `refunded`; refund race không unique/for update | DB function; `pg_indexes order_refunds` chỉ PK | SOURCE+DB_READ; race INFERRED | Re-pay/2 refund row | check `refunded`; `FOR UPDATE` + UNIQUE(order_id) |
| **SEC-15** | SECURITY P1 | Designer/product | Designer UPDATE row-level set `rating/reviews_count/badge/designer`; publish gate client-only | `database.ts:210-239`; #13 policy; DB grants | SOURCE+DB_READ CONFIRMED | Social proof/attribution giả | column guard/trigger; admin-only fields |
| **SEC-16** | SECURITY P2 | Designers/public | `designer_profiles` public read `true` + SELECT `royalty_percent,total_sales,user_id` | DB policy; column grants | DB_READ CONFIRMED | Lộ rate đàm phán | public view cột an toàn |
| **FUNC-11** | FUNCTIONAL P1 | Digital delivery | `digital_assets.product_id` no FK/unique; admin first-match, DB all-match | DB constraints; `orderService.ts:515-517`; `20261114…:100-127` | SOURCE+DB_READ CONFIRMED | Giao sai/không tất định | unique active asset/product; designer match |
| **FUNC-12** | FUNCTIONAL P1 | Admin | Toast success trước DB; printers fire-and-forget | `AdminProductsPanel`; `PricingConfigPanel`; `useCatalogData.ts:287-357` | SOURCE CONFIRMED | Admin mất dữ liệu | await + rollback + inline error |
| **FUNC-13** | FUNCTIONAL P1 | Admin inventory | “Kho xưởng” ghi `materials` catalog, không ghi `workshop_materials`; tab xưởng RAM | `AdminSidebar.tsx`; `WarehouseInventoryPanel`; `Group1 MaterialsTab` | SOURCE CONFIRMED | Sửa nhầm tồn kho | một nguồn `workshop_materials` + writer |
| **FUNC-14** | FUNCTIONAL P1 | Finance | Payout bank block dead (`bankName=null`); `total_royalties_earned` labeled “Đã trả”; no ledger | `Group2DesignersPanel.tsx:556-578`; `useDesignerAdminStore.ts:114-181` | SOURCE CONFIRMED | Không xem bank; báo “đã trả” sai | gọi `admin_get_designer_payout`; ledger |
| **FUNC-15** | FUNCTIONAL P1 | Catalog publish | 10 products `designer_id` null; 8 `seller_type=designer` → publish guard chặn 8 | DB aggregate; `productPublish.ts:128-134` | DB_READ CONFIRMED | 0 published một phần do data | admin gán designer_id từ `designer_profiles` |
| **FUNC-16** | UX P2 | Admin dispatcher | Assigned/completed vẫn badge “Chưa phân bổ”; assign được terminal | `Group5ProductionPanel.tsx:242-244,922-985`; mock 1440 | SOURCE+MOCK CONFIRMED | Assign lại đơn xong | filter/label theo assigned/terminal |
| **FUNC-17** | UX P2 | Admin | Admin invoice missing; tracking handoff ignores `payload.order` | `AdminOrderDetailPanel`; `Group5:1351-1363`; `routeWrappers.tsx:402-453` | SOURCE; tracking INFERRED | Không xuất hoá đơn; tracking 404 | thêm CTA invoice; đọc order payload/token |
| **FUNC-18** | UX P2 | Admin | KPI `—` vs queue `0` cùng empty; 3 nhãn cho 1 màn settings; audit chỉ config | `Group0OverviewPanel.tsx:116-143`; `AdminSidebar`; `AdminSettingsPanel` | SOURCE+MOCK CONFIRMED | Hiểu sai empty/audit | thống nhất loaded-empty; label; audit scope |
| **SEC-17** | SECURITY P1 | Admin confirm/digital | Legacy `confirmManualPayment` ghi `order_files` trực tiếp, **không qua gate `pricing_source`**; `confirm_payment_atomic`/`finalize_digital_delivery` không được Admin UI gọi | `orderService.ts:510-556`; `AdminOrderDetailPanel.tsx:130`; `20261114…:89-95`; `orderGateway.ts:244-276` | SOURCE+DB_READ CONFIRMED; runtime NOT RUN | Đơn legacy/tampered vẫn được cấp file | dùng RPC atomic hoặc lặp gate trong legacy; test negative |
| **OPS-01** | TECH_DEBT P1 | Admin bootstrap | `bootstrap_admin.sql` update role bị trigger profile chặn vì không có nhánh `auth.uid() is null` | `supabase/scripts/bootstrap_admin.sql`; trigger def | SOURCE CONFIRMED; runtime NOT RUN | Không cấp được admin trên profile tồn tại | bypass có kiểm soát hoặc script riêng |

---

## 13. Legacy findings reconciliation

> Nguồn cũ: `W1-QA-EVIDENCE.md`, `W2-QA-EVIDENCE.md`, `W1-SECURITY-REVIEW.md`, `W2-EVIDENCE-MAP.md` (12–13/11), `FOUR-ACTOR-JOURNEYS.md`. `HISTORICAL_DOC`; đo lại tại HEAD/DB 2026-11-16.

| # | Claim cũ | Trạng thái | Bằng chứng mới |
|---:|---|---|---|
| 1 | Public browser 54/54 sạch, private chưa kiểm | **PARTIAL / NOT REPRODUCIBLE** | Không thấy nguồn 54/54 trong repo; run hiện tại 17 URL chọn mẫu ×2 (12 public + 5 guard) PASS render/redirect; private thật NOT RUN |
| 2 | Không có sản phẩm published | **STILL_OPEN** | DB 9 draft, 1 under review, 0 published |
| 3 | Chưa có print-files/order_print_files/proof; QC trong RAM | **STILL_OPEN** | DB không bucket/table; `Group5` QC RAM |
| 4 | Giá print/mixed vẫn client khai | **STILL_OPEN** | `total_amount`/print unit vẫn client; chỉ digital line validated |
| 5 | Thiếu xưởng accept/decline/quote/SLA | **PARTIAL** | accept = stage 0→1; không decline/quote/SLA |
| 6 | Designer UPDATE/DELETE asset đã bán | **STILL_OPEN (cad/); PARTIAL (digital/)** | DB project `cad_owner_rw` ALL; `digital_*` 4 guard; WIP chưa áp |
| 7 | anon/auth column privilege token/address; cần API+RLS | **PARTIAL / CONFIRMED for workshop** | anon không đọc orders; workshop authenticated đọc 43 cột; email-match policy |
| 8 | Designer thiếu quyền đọc đơn mình | **STILL_OPEN** | 0 policy orders/order_items cho designer; dashboard không orders |
| 9 | Refund same-key khác amount im lặng trả bản cũ | **FIXED** | `refund_order` raise 23505; unit test |
| 10 | service_role bypass stage/INSERT stage cao | **PARTIAL** | stage gate bypass còn; insert guard chặn paid/stage>0 |
| 11 | Ledger/payout/CMS version chưa có | **STILL_OPEN** | no ledger/payout; setting_audit only; no CMS version |
| 12 | Lab đọc file mọi đơn | **FIXED** | `order_files`/storage buyer admin/owner; no lab |
| 13 | Anon forged paid/stage/assign | **FIXED (policy+trigger)** | guest insert with_check + insert guard; runtime negative NOT RUN |
| 14 | Guest digital không tải được | **STILL_OPEN** | RPC authenticated-only; `/assets` protected |
| 15 | Quote N+1 không version | **STILL_OPEN** | messages append; no quote_version |
| 16 | Buyer accept quote N | **STILL_OPEN** | no CTA/RPC |
| 17 | COD start print | **FIXED/PARTIAL** | UI disabled; gate ≥3 blocks COD; policy still accepts cod stage 0 |
| 18 | Admin reconciliation/RFQ disabled | **STILL_OPEN** | placeholder disabled; quote-calc not RFQ |
| 19 | Invoice not tax-authority | **UNCHANGED / HISTORICAL** | InvoiceModal client print |
| 20 | “Private runtime/RLS verified” | **NOT_VERIFIABLE** | không có fixture JWT; chỉ DB policy metadata |

**Vấn đề mới tìm được:** SEC-03/13 public cost/bank/contact; SEC-04/10 workshop 43 cột + token chain; SEC-05 storage replay; SEC-06 email owner read; SEC-09 dual payload; SEC-11 royalty escalation; SEC-12 view definer DML; SEC-14 refund re-pay/race; SEC-15 designer social proof; FUNC-01 `/quote` no file; FUNC-08 claim mismatch; FUNC-10 download limit; FUNC-11 asset product binding; FUNC-12..18 admin data honesty/inventory/payout; DEBT-01/rerun harden; DATA-01 paid without transactions.

---

## 14. Quyết định cần owner (không agent nào tự chốt)

| ID | Câu hỏi tối thiểu | Lựa chọn/trade-off | Ảnh hưởng schema/UI/policy | Tạm thời fail-closed |
|---|---|---|---|---|
| **C-1** | Designer có hưởng % trên dòng in? % trên line_total hay sau phí? Áp đơn cũ? | Chỉ digital (hiện tại) vs % print (cần payout/ledger) | `orderMoney` print branch; `order_items.designer_payout_amount`; UI royalty | Giữ `null` + nhãn “kênh in chưa chốt”; không hứa thu nhập |
| **C-2** | License Personal/Commercial/Exclusive: quyền, thời hạn, cấm chia sẻ? | Mẫu license + add-on; snapshot order | `order_files.license`, product license, download limit | Chỉ hiển thị `license_type`; không hứa quyền thương mại |
| **C-3** | “Refund trong 24h” nghĩa gì? Ai duyệt? Log tải? | Yêu cầu vs chờ vs bắt đầu; full/partial | `refund_order`, `order_refunds`, UI | Không hiện “24h” ở PDP/checkout; admin full refund + lý do |
| **C-4** | COD bật? Cho in trước thu? Nhóm nào? | Tắt MVP (hiện) vs bật có cọc | checkout, stage gate, `payment_status` | UI disabled; lab không start COD; gate >=3 |
| **C-5** | Provider/payout/kỳ settlement/ngưỡng/chứng từ | Thủ công có ledger vs tự động | ledger, payout table, finance role | Không hiện available/paid; “Đối soát” disabled |
| **C-6** | MVP có bán bản in? Nếu không, khoá ở đâu? | Tắt print (an toàn) vs mở có file+verifier | PDP/cart/checkout CTA; print-files; stage gate | **Disable “Đặt in 3D” + “Đặt in ngay”**; không nhận tiền in |
| **C-7** | Guest mua file số: login trước hay token download? | Login-before-pay vs token entitlement | `/assets`, `get_my_order_files`, claim | Không hứa tải ngay; chỉ claim sau login; fix claim copy |
| **C-8** | QC/ship/SLA/reprint: ai xác nhận, carrier, phí? | VCUBE QC+ship vs xưởng direct | QC/proof/shipment tables; UI | QC chỉ RAM + nhãn “chưa lưu”; không hứa tracking |
| **C-9** | Version sản phẩm: ai tạo/duyệt; đơn giữ version nào; cấm xoá? | Version table vs snapshot only | products/version, order_items, asset | Không hiện “phiên bản”; checkout hardcode cần bỏ |
| **C-10** | Quote per-job: ai báo, N+1 thay N, buyer accept? | Schema mới + RPC + UI | `quotes`/job_quotes; checkout print | `/quote` chỉ dự toán; **không CTA thanh toán** (hiện đang có) |
| **C-11** | Mixed: tách order hay charge nguyên tử + allocation? Refund partial? | Tách vs gộp | order shape, `pricing_source`, refund | Chỉ demo fixture; không nhận tiền mixed |
| **PUB-1** | Public được thấy gì của xưởng/designer/nền tảng? (giá vốn, hourly rate, contact, bank, royalty) | Công khai profile vs chỉ view cột an toàn | public policies/views; `app_settings`; `workshop_*`; `designer_profiles` | Bỏ public read `using(true)`; chỉ view cột công khai; bank/cost/royalty không public |

**Nguyên tắc:** các mục OPEN **chặn bật tiền thật/payout/refund tự động/mở file**; không chặn UI demo. Ghi rõ trong mọi task card.

---

## 15. Thứ tự sửa đề xuất (chỉ đề xuất, chờ reviewer/PO)

| Wave | Mục tiêu | Việc tối thiểu | Dependency | Owner đề xuất | Gate/acceptance |
|---|---|---|---|---|---|
| **W0** | Bảo toàn & bằng chứng | chốt HEAD/diff 7 WIP; **định danh project là local/staging/production**; dump deployed function/trigger/policy/grant/Storage + migration artifact; dựng project disposable + fixture Buyer A/B, guest, Designer A/B, Workshop A/B, Admin, 1 digital asset/object; sửa R1–R13; không apply WIP | owner cấp môi trường | QA/evidence + security | reviewer truy ngược 5 claim P0; 0 write shared/prod; fixture positive/negative; route/QA counts đúng |
| **W1** | Chặn leak/giá/quyền | server reprice `total_amount` + print/mixed + **một payload**; migration sold-asset guard cho `cad/` + row `digital_assets` (không apply WIP nguyên trạng); **chặn designer DELETE/INSERT `designer_profiles`**; revoke workshop token/column overread; **revoke `open_design_requests` DML**; siết public `app_settings`/partner/cost; bỏ email owner fallback; bỏ service_role stage bypass/print gate DB; refund re-pay/unique | SEC-01..16; PO C-6/C-7 | security + commerce + designer | forged total/dual payload/royalty 100/asset owner/workshop token/view DML/refund replay **DENY**; positive buyer paid đúng |
| **W2** | Digital thật | publish ≥1 product có asset object; guest entitlement quyết định; claim copy/id; download limit/license; signed URL test; `order_files` parity | C-2/C-7; W1 | designer + commerce | E2E digital paid → file; refund revoke; guest positive/negative |
| **W3** | In/xưởng/QC | C-6 quyết định; print-files + verifier + `order_print_files`; quote per-job; accept/decline/SLA; QC/proof/handover/carrier; partner_id UI; Suspended block | C-6/C-8/C-10; W1 | workshop + security | print paid → file verified → stage 3 → QC persisted → ship; cross-workshop deny |
| **W4** | Tiền/role/CMS/UX | ledger + settlement + payout; Finance/Ops/Support role; audit order/payment/payout; refund 24h/partial; pipeline single source; digital checkout conditional; version/license snapshot; admin toast/await, inventory source, invoice, dispatcher label, payout bank | C-1/C-3/C-5/C-9/C-11; W1–W3 | money + admin + designer | ledger idempotent; payout audit; buyer cancel/refund; admin private 390/768/1440 |

**Dependency:** W1 trước mọi lần bật tiền; W2 có thể song song W3 sau W1; W4 chờ quyết định tiền. **Không** đưa ra ngày/estimate.

---

## 16. HANDOFF CHO CHATGPT

### 16.1 Tóm tắt 1–2 trang

VCUBE hiện là **SPA React + Supabase** với RLS/trigger/RPC khá dày, nhưng **chưa có một luồng thương mại end-to-end nào được chứng minh bằng runtime**. Public pages sạch ở empty state; DB có 10 sản phẩm nhưng **0 published**; 6 đơn mẫu nhưng **0 `order_files`, 0 `order_refunds`, 0 `payment_transactions`**, Storage **0 object**. Vì vậy mọi tuyên bố “đã bán/đã giao file/đã refund/đã QC” chỉ là source-level hoặc fixture, không phải hành vi đã đo.

Ba rủi ro lớn nhất:
1. **Tiền:** giá in/mixed và `total_amount` vẫn do client khai; legacy checkout là mặc định ở local (`VITE_ATOMIC_ORDER` không có trong `.env`; production chưa xác minh); admin confirm tính lại từ snapshot client. Digital line có trigger kiểm giá **một phần** (chỉ khi có `productId`), print line thì không. `create_order_atomic` nhận **hai payload** — `orders.items` để kiểm giá digital, `p_items` để ghi `order_items`/giao file — là **invariant gap**; UI hiện gửi `p_items=[]`/legacy đọc `orders.items`, nên chưa chứng minh được chuỗi “rẻ nhận đắt” qua UI. Đây là P0 phải test trước khi nhận tiền.
2. **Quyền/file:** DB project hiện có `vcube_cad_files_cad_owner_rw` là `FOR ALL`, không có guard “đã bán”; upload hiện tại dùng `cad/<uid>/…`. WIP 4 policy `cad_owner_*` trong working tree **chưa áp**. `digital_assets` row cũng `ALL`; designer có **đường ghi** DELETE/INSERT lại `designer_profiles` để đặt royalty 100 vì trigger chỉ UPDATE (chưa chứng minh tiền). Workshop assigned đọc 43/43 cột `orders` gồm token/địa chỉ (latent chain); public đọc được giá vốn/đơn giá/contact/bank surface.
3. **Kênh in:** `/quote` chỉ parse CAD trong browser, không upload; không bucket `print-files`, không `order_print_files`, không producer verification. Cổng in fail-closed ở app nhưng DB không cưỡng chế; UI vẫn cho “Đặt in 3D/Đặt in ngay” và nhận tiền. Đơn in không thể vào nấc 3. Đây là P0 launch, không chỉ UX.

Digital/guest cũng chưa xong: guest paid không tải file (RPC authenticated-only, `/assets` protected); claim guest order yêu cầu `orders.id` nhưng UI hiện/asks orderNumber; token chỉ hiện một lần, không email. Designer không đọc được orders/order_items của mình, không thấy royalty/available balance; payout chỉ là form bank. Workshop không có quote per-job/accept/decline/SLA; QC/proof/shipment chỉ RAM. Finance không có ledger/payout transaction; “Đối soát” disabled.

Các điểm **đã tốt**: RLS row-level cho order/file/digital; anon bị chặn đọc orders/order_items/digital_assets; `finalize_digital_delivery` kiểm paid + `pricing_source`; refund RPC full-only có revoke + conflict 23505; stage gate + column guard; `verify-rls` 30 PASS; unit 345; gate 24/24. Nhưng các điểm này **không** chứng minh private runtime hay production flag.

### 16.2 10 finding quan trọng nhất

| # | ID | Mức | Bằng chứng chính | Mức xác minh |
|---:|---|---|---|---|
| 1 | SEC-01 | SECURITY P0 | `CheckoutView.tsx:120-132,243`; `database.ts:349,389`; `20261112…:193,250` | SOURCE+DB_READ CONFIRMED |
| 2 | SEC-09 | SECURITY P0 invariant | `orders.items` kiểm giá vs `p_items` ghi/giao file; `20261112…:198,238-258`; UI hiện `p_items=[]`/legacy đọc `orders.items` | SOURCE+DB_READ; exploit **UNVERIFIED** |
| 3 | SEC-02 | SECURITY P0 | `storage_scheme.sql:61`; `harden_rls.sql:637`; WIP chưa áp | SOURCE+DB_READ CONFIRMED |
| 4 | SEC-11 | SECURITY P0 write path | designer DELETE/INSERT own profile; trigger chỉ UPDATE; grant DELETE/INSERT 15/15; FK payout cascade | SOURCE+DB_READ CONFIRMED; exploit NOT RUN |
| 5 | FUNC-01 | LAUNCH P0 | `Tool3DView.tsx:176-260`; no print bucket/table; `printFileReadiness.ts` | SOURCE+DB_READ CONFIRMED |
| 6 | FUNC-02 | LAUNCH P0/P1 | `#14:581,623`; `/assets` protected; `OrderSuccessView.tsx:196` | SOURCE+ACL CONFIRMED; runtime NOT RUN |
| 7 | SEC-10 | SECURITY P1 (containment P0) | workshop reads token → claim guest → file; cần guest assigned+paid+finalized+object; DB 0/0/0 | SOURCE+DB_READ; chain UNVERIFIED |
| 8 | SEC-03/13 | SECURITY P1 | public `using(true)` workshop/app_settings/costs; inspect-db rows | DB_READ CONFIRMED |
| 9 | FUNC-03 | LAUNCH P0 | DB 0 published; 8 seller_type=designer null designer_id; `/explore` empty | DB_READ+RUNTIME CONFIRMED |
| 10 | FUNC-04 | FUNCTIONAL P1 | 0 designer policies; balance not passed; no royalty view | SOURCE+DB_READ CONFIRMED |

### 16.3 Năm mâu thuẫn code-vs-doc

1. **“Public 54/54 sạch”** vs repo chỉ có QA 5 route ×2/mock; run hiện tại 17 URL chọn mẫu (12 public + 5 guard) ×2, private thật NOT RUN. Không có bằng chứng 54/54.
2. **“Đã có print-files/QC/proof”** trong một số docs/task card vs DB không bucket/table; `Group5` tự ghi “chỉ trong phiên/chưa có cột DB”.
3. **“Designer chỉ sửa bản chưa publish / không tự nâng quyền”** vs **asset đã bán vẫn sửa/xoá được** (`cad_owner_rw` ALL; `digital_assets` ALL), **designer DELETE/INSERT profile để đặt royalty 100**, và **tự set rating/badge** trên product của mình.
4. **“Guest có thể claim/tải file”** vs `claim_guest_order` khớp id trong khi UI hiện orderNumber; `get_my_order_files` authenticated-only; `/assets` protected.
5. **“C-6 print fail-closed / không nhận tiền”** vs UI vẫn “Đặt in 3D/Đặt in ngay”, checkout nhận đơn in; chỉ stage gate chặn ở nấc 3 (sau khi đã thu tiền).

### 16.4 Năm vùng chưa biết

1. Production env có bật `VITE_ATOMIC_ORDER=true` không? `.env` local không có; Vercel env chưa đọc.
2. Supabase Auth có bật email confirmation không? Quyết định SEC-06 có khai thác được không.
3. Có account fixture/secret hợp lệ cho 4 role và object test không? Nếu không, private runtime mãi NOT RUN.
4. Print channel có quyết định mở không (C-6), và file nguồn in lấy từ đâu (CAD khách hay catalog)?
5. Payout/settlement provider/kỳ/ngưỡng (C-5) và royalty dòng in (C-1) — chưa có quyết định, nên không thể chốt ledger.

### 16.5 File/line cần đọc tiếp

- `src/backend/services/orderGateway.ts:79-101`, `CheckoutView.tsx:120-132,243,268`, `database.ts:331-409`.
- `supabase/migrations/20261112_runtime_reconciliation.sql:77-296`, `20261114_w21_containment.sql:11-40,140-225,244-260`.
- `src/lib/printFileReadiness.ts:34-37,185-250`; `src/frontend/views/WorkshopSettingsView.tsx:210-337`; `Group5ProductionPanel.tsx:230,1277-1335`.
- `src/frontend/views/AccountView.tsx:250-270,530-546`; `routeWrappers.tsx:330-390`; `deliveryService.ts:105-180`.
- `src/frontend/components/designer/DesignerOverviewTab.tsx:26-37,121-126`; `DesignerDashboardView.tsx:74,123`; `Group2DesignersPanel.tsx:144-180,616`.
- `supabase/migrations/20261010_harden_rls.sql:320-321,407-418,581,637,815-826,1208-1226`; `20261013110000_storage_scheme.sql:61`.
- `docs/po/marketplace/BUSINESS-RULES.md`, `W2-DECISIONS.md`, `MONEY-AND-SETTLEMENT.md` (đọc như giả thuyết, không phải sự thật).

### 16.6 Câu hỏi rõ để ChatGPT review

1. SEC-01: server reprice nên đọc giá từ `products` hiện tại, version snapshot, hay quote per-job? Với mixed, allocation thế nào để refund partial? (C-11)
2. SEC-02: sold-asset guard nên chặn ở Storage, bảng `digital_assets`, hay cả hai? Có cần giữ bản ghi asset để buyer tải lại sau refund không?
3. SEC-03/SEC-04: workshop public read có phải chủ ý (marketplace profile) hay nên chuyển sang view cột công khai? Workshop cần `shipping_address`/token ở mức nào?
4. FUNC-01: có nên tắt hoàn toàn print CTA đến khi có print-files/verifier? Hay giữ “gửi yêu cầu báo giá” không nhận tiền?
5. FUNC-02/FUNC-08: guest digital nên login-before-pay (C-7) hay token download? Nếu token, token sinh/rotate/thu hồi thế nào?
6. FUNC-04/FUNC-07: designer/workshop cần thấy số nào (doanh thu, pending, available, royalty) và ai là owner của payout?
7. DEBT-01: có cấm rerun harden đơn lẻ trong runbook/CI không? Có cần migration guard idempotent + bổ sung 4 policy designer vào `v_keep`?
8. SEC-09/SEC-11: có chấp nhận yêu cầu “một payload duy nhất” + trigger INSERT/DELETE cho `designer_profiles` là điều kiện bắt buộc trước mọi lần bật tiền không?
9. SEC-13/PUB-1: public được thấy field nào của xưởng/designer/nền tảng? Có cần view cột an toàn thay vì `using(true)` không?
10. W0: owner có cấp project disposable + fixture 5 role để đóng private runtime không? Nếu không, báo cáo phải giữ NOT RUN.

### 16.7 Danh mục bằng chứng E-xxx

| ID | Nguồn | Thời điểm |
|---|---|---|
| E-001 | git snapshot HEAD/branch/dirty (`git rev-parse`, `git status --porcelain`) | 2026-11-16 03:26Z |
| E-002 | `package.json`, `scripts/gate-manifest.json`, `vite.config.ts`, `vercel.json` | 03:27Z |
| E-003 | `src/frontend/routes/AppRoutes.tsx` 32 path; `routeWrappers.tsx` | 03:28Z |
| E-004 | `src/frontend/views/AdminDashboardView.tsx:164-183`; `AdminSidebar.tsx` layout | 03:33Z |
| E-005 | DB metadata counts: 34 rels/2 views/32 funcs/14 tên trigger (34 runtime)/97 policy/11 storage | 03:31Z |
| E-006 | DB status counts: products/orders/order_items/digital_assets/order_files/refunds/profiles | 03:32Z |
| E-007 | DB buckets `cad-files`,`product-images`; 0 storage objects; no `print-files` | 03:33Z |
| E-008 | DB column privileges orders 43; policies owner/workshop/guest | 03:34Z |
| E-009 | DB policy `digital_assets_designer_all`; storage `cad_owner_rw`; 4 digital owners | 03:35Z |
| E-010 | DB functions `fn_orders_stage_gate`, `fn_orders_insert_guard`, `fn_protect_order_privileged_columns` | 03:36Z |
| E-011 | `20261114…:11-40` digital price trigger; `20261112…:193,250-251`; DB function defs | 03:37Z |
| E-012 | DB `refund_order`, `confirm_payment_atomic`, `finalize_digital_delivery`, `get_my_order_files` | 03:40Z |
| E-013 | `src/lib/printFileReadiness.ts`; DB no print bucket/table; grep 0 producer | 03:45Z |
| E-014 | `CheckoutView.tsx` total/token/address; `database.ts:349,389,399` | 03:47Z |
| E-015 | `orderGateway.ts:79-101`; `.env` keys (no VITE_ATOMIC_ORDER) | 03:48Z |
| E-016 | `CheckoutView.tsx:536-609`; `OrderSuccessView.tsx:68`; `AccountView.tsx:530-546` | 03:50Z |
| E-017 | designer dashboard/payout code; DB 0 designer order policies | 03:52Z |
| E-018 | `AssetLibraryView.tsx:101-114`; `deliveryService.ts:105-180`; RPC ACL | 03:54Z |
| E-019 | `Group5ProductionPanel.tsx:230,1277-1335`; DB no QC columns | 03:56Z |
| E-020 | `quotes` schema baseline; `database.ts:511-527`; `customDesignService.ts:283-306` | 03:57Z |
| E-021 | DB public policies workshop tables/profiles; inspect-db anon rows; cost/contact columns | 03:58Z |
| E-022 | DB `current_workshop_partner_id`; `LabRoute.tsx:41` | 03:59Z |
| E-023 | `AdminSidebar.tsx` placeholder; Group2 no payout table; DB roles | 03:35Z |
| E-024 | `OrderProgress.tsx:13-22`; `useProductionStore.ts:49-154`; `workshop/constants.ts:20-29` | 03:36Z |
| E-025 | WIP diff harden/storage; DB 11 storage policy | 03:37Z |
| E-026 | `npm run lint` PASS; `test:unit` 345/345; `build` PASS | 03:45Z |
| E-027 | `npm run check` 24/24; `verify-rls` 30 PASS/0 FAIL | 03:46Z |
| E-028 | Browser 17 URL chọn mẫu ×2 (12 public + 5 guard), 0 overflow/pageerror; 1 console 401; không 768 | 03:48Z |
| E-029 | DB 2 paid orders / 0 payment_transactions; 0 order_files/refunds | 03:49Z |
| E-030 | `products.prints_count` demo values; `DesignerOverviewTab` metrics | 03:50Z |
| E-031 | `docs/po/marketplace/W1-QA-EVIDENCE.md`, `W2-QA-EVIDENCE.md`, `W2-EVIDENCE-MAP.md`, `W2-DECISIONS.md` | 03:51Z |
| E-032 | `BUSINESS-RULES.md` C-1..C-11; `MONEY-AND-SETTLEMENT.md` | 03:51Z |
| E-033 | `20261024090000_designer_publish.sql:22-41`; `20261011110000_designer_profile_column_guard.sql` | 03:52Z |
| E-034 | DB `products` 0 published; `explore` runtime empty | 03:52Z |
| E-035 | `Tool3DView.tsx:238`; `QuoteSummaryPanel.tsx:374-385,491-500` | 03:53Z |
| E-036 | `20261112…:198,238-258`; `20261114…:100-127`; dual payload defs | 03:54Z |
| E-037 | `pg_trigger` designer `tgtype=19`; `fn_protect_designer...` def; policy `owner_all` | 03:54Z |
| E-038 | `claim_guest_order` def; `harden_rls.sql:815`; 43 order column grants | 03:55Z |
| E-039 | `open_design_requests` ACL `authenticated=arwdDxtm`; view updatable | 03:55Z |
| E-040 | public policies `app_settings/workshop_partners/printer_fleet/materials/accessories` `using(true)`; inspect-db rows | 03:56Z |
| E-041 | `digital_assets` constraints: no product FK/unique; admin first-match code | 03:56Z |
| E-042 | `order_refunds` chỉ PK; `confirm_payment_atomic` refunded branch; refund no FOR UPDATE | 03:57Z |
| E-043 | `bootstrap_admin.sql` + `fn_protect_profile_privileged_columns` no `auth.uid() is null` branch | 03:57Z |
| E-044 | Admin lane mock 24 section × 3 viewport: 0 pageerror/overflow; F1/F3/F8 | 03:58Z |
| E-045 | Designer lane: 0 designer policies; 10 products 0 designer_id/8 seller_type designer; 3 profile rates | 03:59Z |
| E-046 | W0 hashes/body/trigger/view/grant: 10 function md5; `open_design_requests` def/owner; designer grants/FK | 04:42Z |

> Mốc thời gian E-xxx là **thời điểm ghi nhận xấp xỉ trong cùng phiên 03:26–03:59Z**, không phải chronology tuyệt đối; thứ tự ID là thứ tự chứng cứ.

---

## 17. QA phản biện (Prompt 2)

> Tự kiểm bản nháp bằng cách đọc lại evidence + đối chiếu 5 lane, không sửa source/DB. **Không dùng số claim tự báo làm bằng chứng**; registry §12 + W0 Appendix C là nguồn đếm. Các mục R1–R13 của reviewer độc lập đã được tiếp thu ở bản này.

### 17.1 Claim giữ nguyên
- SEC-01 giá client; SEC-02 asset mutable `cad/`; SEC-03 public workshop cost; SEC-04 workshop 43 cột; FUNC-01 print no file; FUNC-02 guest no download; FUNC-03 0 published; FUNC-04 designer no sales; FUNC-05 no quote/SLA; FUNC-06 QC RAM; FUNC-07 no ledger; FUNC-08 claim mismatch; FUNC-09 cancel/refund gap; UX-01 address; UX-02 pipeline; DATA-01 paid no transactions; DEBT-01 harden rerun; DEBT-02 version hardcode.

### 17.2 Hạ độ tin cậy
- **SEC-05** storage replay: giữ P1 nhưng hạ từ “CONFIRMED exploit” → **INFERRED**; chỉ policy là confirmed, cần project disposable.
- **SEC-06** email owner read: hạ P1 → **P1 conditional/UNVERIFIED**; phụ thuộc email confirmation; DB hiện 8/8 auth user confirmed nên **hiện chưa khai thác được**, nhưng không phải invariant.
- **SEC-07** print gate DB bypass: giữ P1 nhưng ghi rõ cần JWT workshop; chưa chứng minh PATCH thật.
- **SEC-10** workshop token chain: policy/function confirmed, nhưng cần guest order được gán + paid + finalized; **P1 impact/P0 containment**, runtime NOT RUN.
- **SEC-14** refund race: race là INFERRED; re-pay `refunded` là CONFIRMED static.
- **FUNC-02** guest digital: giữ P0/P1; runtime NOT RUN, chỉ source+ACL.
- **FUNC-04** designer: giữ P1; DB policy confirmed, UI chưa mở private.
- **FUNC-13/14** admin inventory/payout: admin runtime chỉ mock; source confirmed, DB writer chưa đo thật.

### 17.3 Sửa sai
- **“33 bảng”** trong AGENTS/docs vs DB 34 rels: sửa thành **33 canonical + 1 backup**; không dùng 34 như schema count.
- **“11 storage policy khớp local”**: sửa thành **deployed 11**, local WIP sẽ 15; WIP chưa áp. Không nói “đã có cad_owner 4 policy”.
- **“Public 54/54”**: sửa thành **không tìm thấy nguồn**; báo cáo dùng 17 URL chọn mẫu ×2 (12 public + 5 guard), không đo 768/mọi variant.
- **Trigger count**: sửa 33 → **33 public + 1 auth = 34 runtime / 14 tên**; khớp AGENTS nếu đếm cả auth.
- **Admin nav**: sửa “15 active + 1 disabled” → **16 active + 1 disabled = 17 dòng / 6 nhóm**; 23 section values (16 canonical + 7 alias).

### 17.4 Phát hiện mới trong phản biện + 5 lane
- **SEC-09** dual payload; **SEC-10** workshop token chain; **SEC-11** royalty DELETE/INSERT; **SEC-12** view definer DML; **SEC-13** public app_settings/partner/cost; **SEC-14** refund re-pay/race; **SEC-15** social proof; **SEC-16** public royalty; **SEC-17** legacy confirm bypass pricing_source.
- **FUNC-11** asset product binding; **FUNC-12** toast-before-DB; **FUNC-13** inventory source; **FUNC-14** payout bank/label; **FUNC-15** 8 product null designer; **FUNC-16** dispatcher label; **FUNC-17** admin invoice/tracking; **FUNC-18** KPI/labels/audit; **OPS-01** bootstrap admin.
- **FUNC-08** claim mismatch; **FUNC-10** download limit; **SEC-05** storage replay; **DEBT-01** rerun harden; **DATA-01** paid without transactions.

### 17.5 NOT RUN còn lại
- Private routes/role matrix (5 role × digital/print/mixed × positive/negative).
- Forged total/dual payload/royalty 100/asset/refund replay/email/print gate PATCH.
- Storage upload/download/sign/revoke thật.
- Payment/email/refund provider.
- Migration apply/rollback; rerun harden test.
- Production env flag.
- Admin/designer/workshop 390/768/1440 với data thật (admin hiện chỉ mock 72 lượt).
- Bootstrap admin trên profile tồn tại.

### 17.6 Bảng bao phủ 4 actor × flow × tầng (theo Prompt 2)

| Actor | Flow | UI | API/RPC | DB/RLS | Storage | Positive | Negative |
|---|---|---|---|---|---|---|---|
| Buyer | Digital-only | SOURCE (`PDP/cart/checkout`) | SOURCE (`orderGateway`, RPC/finalize) | DB_READ policy; RUNTIME public empty | NOT RUN (0 object) | **NOT RUN** | **NOT RUN** |
| Buyer | Print-only | SOURCE (`PDP/quote/cart/checkout`) | SOURCE (RPC/legacy) | DB_READ; RUNTIME public empty | N/A (no print bucket) | **NOT RUN** | **NOT RUN** |
| Buyer | Mixed | SOURCE | SOURCE | DB_READ | NOT RUN | **NOT RUN** | **NOT RUN** |
| Guest | Digital/print/mixed | SOURCE (`order-success/tracking/claim`) | SOURCE (`get_order_by_guest_token`, `claim_guest_order`) | DB_READ; RUNTIME 401 no token | NOT RUN | **NOT RUN** | **NOT RUN** |
| Designer | Digital listing/license | SOURCE (5 tab) | SOURCE (upload/insert/publish) | DB_READ #13; 0 published | NOT RUN | **NOT RUN** | **NOT RUN** |
| Designer | Print/royalty | SOURCE | SOURCE (`computeOrderMoney`) | DB_READ (no designer order policy) | N/A | **NOT RUN** | **NOT RUN** |
| Workshop | Print job/QC | SOURCE (7 tab) | SOURCE (queue/stage/inventory) | DB_READ (assigned RLS) | N/A (no print bucket) | **NOT RUN** | **NOT RUN** |
| Workshop | Quote/accept/decline/SLA | SOURCE (accept only) | **missing** | DB_READ (no quote table) | N/A | **NOT RUN** | **NOT RUN** |
| Admin | Orders/confirm/refund | SOURCE + MOCK 72 | SOURCE (legacy/RPC) | DB_READ | N/A | **NOT RUN** | **NOT RUN** |
| Admin | Catalog/designer/KYC/CMS/pricing | SOURCE + MOCK 72 | SOURCE | DB_READ | product-images NOT RUN | **NOT RUN** | **NOT RUN** |
| Anon | Public read/guard | RUNTIME 34 URL set (12 public + 5 guard ×2) | N/A | TEST `verify-rls` 30 PASS | RUNTIME no object | **PASS** render/empty/guard | **PASS** (RLS deny) |

**Đọc bảng:** ô `SOURCE` chỉ là code path; `DB_READ` chỉ là policy/data; **không** thay thế positive/negative runtime. Mọi ô positive/negative private đều **NOT RUN**.

### 17.7 Kiểm P0/P1: môi trường & mức severity

> “DB deployed” trong bảng = DB của project đang cấu hình; docs `rls-runbook` gọi là production nhưng **chưa có Vercel env để xác nhận độc lập**. “HEAD” = code đọc từ git, không phải deployed build.

| ID | path:line | Môi trường | Deployed/local | Repro an toàn | Severity điều chỉnh |
|---|---|---|---|---|---|
| SEC-01 | `CheckoutView.tsx:120-132,243`; `20261112…:193,250` | HEAD + DB deployed | deployed RPC/trigger | sửa localStorage, không submit; test project | **P0 giữ** |
| SEC-09 | `20261112…:198,238-258` | HEAD + DB def | deployed function | project disposable gửi 2 payload | **P0 giữ** |
| SEC-02 | `storage_scheme.sql:61`; `harden_rls.sql:637` | DB deployed | deployed ALL; WIP local | policy read; không xoá object thật | **P0 giữ** (data 0 order_files) |
| SEC-11 | `harden_rls.sql:479-484`; trigger def | DB deployed | deployed trigger | project test DELETE/INSERT profile | **P0 giữ** |
| SEC-10 | `harden_rls.sql:815`; `20261112…:630-657` | DB deployed | deployed | project test guest order assigned + token | **P1 impact/P0 containment**, runtime NOT RUN |
| SEC-03/13 | `harden_rls.sql:307-312,536` | DB deployed | deployed | anon aggregate trên project test | **P1 giữ**; bank hiện null |
| SEC-04 | `harden_rls.sql:815` | DB deployed | deployed | JWT workshop select cột | **P1 giữ** |
| SEC-05 | `harden_rls.sql:1208-1226` | HEAD + DB policy | deployed | project refund/replay | **P1**, exploit INFERRED |
| SEC-06 | DB `owner_read` | DB deployed; auth config unknown | deployed | project email confirm on/off | **P1 conditional**; 8/8 confirmed hiện tại |
| SEC-07 | `20261113…:71` | DB deployed | deployed | JWT workshop PATCH stage | **P1**; runtime NOT RUN |
| SEC-12 | `20261012090000…:37-63` | DB ACL | deployed | JWT designer PATCH view | **P1**; runtime NOT RUN |
| SEC-14 | DB function/index | DB deployed | deployed | 2 session refund; refund→confirm | **P1**; race INFERRED |
| FUNC-01 | `Tool3DView.tsx:176-260` | HEAD + DB | deployed no bucket/table | upload STL, xem cart, không submit | **P0 giữ** |
| FUNC-02 | `#14:581,623` | DB ACL | deployed | guest fixture paid, mở `/assets` | **P0/P1 giữ** |
| FUNC-03 | DB products | DB deployed | data | `/explore` | **P0 giữ** (data/ops) |
| FUNC-04 | DB policies | DB deployed | deployed | JWT designer select orders | **P1 giữ** |
| FUNC-05/06/07 | `quotes`/`Group5`/DB | HEAD + DB | deployed | source/DB; runtime project | **P1 giữ** |
| FUNC-08 | `AccountView.tsx:530-546` | HEAD + DB function | deployed | guest fixture claim | **P1 giữ** |

**Quy tắc severity:** P0 chỉ dành cho (a) mất tiền/quyền trực tiếp, (b) không thể bán/giao hàng, (c) bypass entitlement. P1 là vận hành/tin cậy/COGS. P2/P3 là UX/nợ. Không gộp column grant thành P0 khi chưa có API response.

### 17.8 Trust-boundary checklist (Prompt 2)

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Giá print/mixed | **UNVERIFIED** | client-declared; chỉ digital line validated |
| Hoàn đơn mixed/entitlement | **UNVERIFIED** | full refund only; no allocation; buyer_read replay INFERRED |
| Asset đã bán | **CONFIRMED policy gap** | `cad_owner_rw` ALL; `digital_assets` ALL; WIP chưa áp |
| Signed URL | **NOT RUN** | 0 object; TTL 60s source only |
| RLS + column grants | **DB_READ CONFIRMED** | 43 order cols; workshop token; public costs |
| Order INSERT/UPDATE + service_role | **PARTIAL** | anon insert guard; service_role stage bypass |
| Quote version | **STILL_OPEN** | no version/expiry writer |
| QC reload | **STILL_OPEN** | RAM only |
| Payout ledger | **STILL_OPEN** | no ledger/payout table |
| Designer royalty guard | **CONFIRMED bypass** | DELETE/INSERT; trigger UPDATE only |
| View definer DML | **CONFIRMED ACL** | `open_design_requests` authenticated DML |
| Rerun harden | **CONFIRMED hazard** | drops #13 policies/reverts containment |

### 17.9 Deep link / menu / route guard

- Public redirect aliases `/tool-3d`, `/my-orders`, `/library`, `/profile`, `/creator`, `/creator/*`, `/login`, `/register` đã đọc; runtime public chỉ đo các route chính, không đo từng alias.
- Admin: 23 section values + `__bogus__` đã render trong **mock** (24×3), alias `/admin/queue` filter test 30/30; **không** phải DB/RLS. Unknown section hiện EmptyState, không redirect im lặng.
- Designer 5 tab và Lab 7 tab đã đọc source; tab lạ fallback tab đầu; private runtime **NOT RUN**.
- Không gọi “verified” cho Admin/Designer/Workshop chỉ vì redirect guard public PASS.

**Kết luận phản biện:** báo cáo đủ 4 actor + digital/print/mixed + public/private/DB/security/money/UX; các claim lớn đều có path:line hoặc DB_READ; các claim chưa đo được đã ghi NOT RUN/INFERRED; không có secret/PII/token/CAD trong báo cáo. **Path:** `docs/review/VCUBE-FULL-REVIEW-HANDOFF-2026-11-16.md` · **HEAD:** `261d429260d99eaec8b1815c99e2adf0588a2e33` · **Dirty:** 7 file (WIP owner) + report mới.

---

### Phụ lục A — Những gì **không** được làm trong review này

- Không sửa/xoá/format source, không đổi config, không cài package.
- Không apply migration, không ghi DB/Storage, không chạy `--writes`, không upload/download file người dùng.
- Không commit/push/deploy.
- Không đọc/in token, signed URL, địa chỉ/SĐT/email cá nhân, nội dung CAD.
- Không dùng tài khoản thật; không submit checkout/refund/confirm trên shared/prod.

### Phụ lục B — Cách tái lập nhanh (read-only)

```bash
git rev-parse HEAD; git status --porcelain
npm run lint; npm run test:unit; npm run build; npm run check
node scripts/verify-rls.mjs --json   # read-only by design
node scripts/inspect-db.mjs          # read-only by design
# browser read-only: 12 public + 5 guard × 390/1440 (script tạm ngoài repo)
```

> **Không dùng `scripts/db-query.mjs --apply` trong review read-only**: flag đó gửi SQL thật và có thể bị dùng cho DML/DDL. Với SELECT tuỳ ý, dùng role DB read-only/psql hoặc Supabase MCP chỉ với câu SELECT; mọi kết quả phải kèm timestamp/project ref che.

### Phụ lục C — W0 evidence excerpts (để reviewer tái kiểm R1–R13)

**C.1 Môi trường DB_READ (2026-11-16 04:42Z):** `current_database=postgres`, `current_user=postgres`, `PostgreSQL 17.11`; project là project duy nhất trong `.env` (ref che `vcx…ufa`). `docs/security/rls-runbook.md:31,219` gọi ref này là production; **chưa có Vercel env để xác nhận độc lập**. Đây là management API, không phải DB local.

**C.2 Migration shorthand → full path** (mọi `#n`/`2026xxxx…` trong báo cáo phải đọc qua bảng này):

| Shorthand | Full path |
|---|---|
| `#3` / `harden_rls.sql` | `supabase/migrations/20261010_harden_rls.sql` |
| `#6` | `supabase/migrations/20261011110000_designer_profile_column_guard.sql` |
| `#7` | `supabase/migrations/20261012090000_sec02_open_requests.sql` |
| `#12` / `storage_scheme.sql` | `supabase/migrations/20261013110000_storage_scheme.sql` |
| `#13` | `supabase/migrations/20261024090000_designer_publish.sql` |
| `#14` | `supabase/migrations/20261112_runtime_reconciliation.sql` |
| `#15` | `supabase/migrations/20261113_admin_containment.sql` |
| `#16` / `w21` | `supabase/migrations/20261114_w21_containment.sql` |

**C.3 Function hash/binding (DB_READ; `md5(pg_get_functiondef(oid))`):**

| Function | md5 (32 hex) | Len | SECURITY DEFINER | search_path |
|---|---|---|---:|---|
| `create_order_atomic` | `aabc94c4c4bdc9362f7090959adbcef0` | 8594 | true | public |
| `fn_orders_digital_price` | `08972ae04116c9d8c4d75728ded62523` | 1084 | true | public |
| `fn_order_items_digital_price` | `268ac7f6e96ab56300d64c16d709df87` | 478 | true | public |
| `confirm_payment_atomic` | `a3e8ba46bd6813e6d23505a9836dd809` | 4074 | true | public |
| `finalize_digital_delivery` | `0696da8159622a9be6de295e87bd2ae7` | 2641 | true | public, pg_temp |
| `refund_order` | `92942fbc84c8bfe29021b15115d182e2` | 2884 | true | public, pg_temp |
| `claim_guest_order` | `57e451c8394e9f9680edcc869d6bc715` | 778 | true | public |
| `fn_protect_designer_profile_privileged_columns` | `53c1b1f1ae43b8291f4e18611d879e03` | 1735 | true | public |
| `fn_orders_insert_guard` | `8367fe1fd8e145bf38352f69291d917b` | 493 | true | public |
| `fn_orders_stage_gate` | `a0fc71b36adb950e7a69e14e004db4b4` | 892 | true | public |

**C.4 Trigger binding (DB_READ):**

```text
order_items  trg_order_items_digital_price  BEFORE INSERT OR UPDATE FOR EACH ROW
             EXECUTE fn_order_items_digital_price()
orders       trg_orders_digital_price       BEFORE INSERT OR UPDATE OF items
             EXECUTE fn_orders_digital_price()
orders       trg_orders_insert_guard        BEFORE INSERT
orders       trg_orders_stage_gate          BEFORE UPDATE
orders       trg_protect_order_privileged_columns BEFORE UPDATE
designer_profiles trg_protect_designer_profile_privileged_columns BEFORE UPDATE
designer_profiles trg_touch_updated_at      BEFORE UPDATE
```

**C.5 `open_design_requests` view (DB_READ):** owner `postgres`, `reloptions=[security_invoker=false]`; definition:

```sql
SELECT id, title, budget, deadline, service_type, status, created_at, updated_at,
       jsonb_build_object(
         'material', coalesce(target_specs->>'material',''),
         'infill', coalesce(target_specs->>'infill',''),
         'nozzle', coalesce(target_specs->>'nozzle','')
       ) AS target_specs
FROM custom_design_requests r
WHERE designer_id IS NULL
  AND current_app_role() = ANY (ARRAY['designer','admin']);
```

`information_schema.views`: `is_updatable=YES`, `is_insertable_into=YES`; ACL `authenticated=arwdDxtm` (INSERT/UPDATE/DELETE/TRUNCATE). Đây là **view owner-rights**, không phải SECURITY DEFINER function.

**C.6 `designer_profiles` write path (DB_READ):**

- Table grants `authenticated`: `DELETE`, `INSERT`, `UPDATE`, `TRUNCATE`; column grants INSERT/UPDATE 15/15 (gồm `royalty_percent`, `verified_status`).
- Policy `vcube_designer_profiles_owner_all`: `cmd=ALL`, qual/with_check `user_id = auth.uid() OR is_admin()`.
- Trigger duy nhất bảo vệ cột đặc quyền: `BEFORE UPDATE`; **không** INSERT/DELETE.
- FK duy nhất trỏ tới `designer_profiles`: `designer_payout_info.designer_id` `ON DELETE CASCADE`; không có RESTRICT.
- `royalty_percent` default 10; `verified_status` default `Pending`.

**C.7 `fn_order_items_digital_price` (full body):**

```sql
if new.fulfillment = 'digital' then
  select p.price_digital into v_pd from public.products p where p.id = new.product_id;
  if v_pd is not null and v_pd > 0 then
    new.unit_price := v_pd; new.line_total := v_pd * new.quantity;
  end if;
end if;
return new;
```
Không kiểm `orders.total_amount`, không kiểm `p_items` khớp `orders.items`, không kiểm status/owner/quantity.

**C.8 `fn_orders_digital_price` (key branch):**

```sql
new.pricing_source := 'legacy';
for v_item in select * from jsonb_array_elements(new.items) loop
  if coalesce(v_item->>'type','') <> 'digital' then v_has_other := true; continue; end if;
  v_has_digital := true;
  select p.price_digital into v_pd from public.products p where p.id = v_item->>'productId';
  if v_pd is null or v_pd <= 0 then return new; end if;
  if abs(coalesce((v_item->>'price')::numeric,0) - v_pd) > 0.5 then
    raise exception 'Giá tệp số không khớp giá máy chủ.' using errcode='22023';
  end if;
end loop;
if v_has_digital then new.pricing_source := case when v_has_other then 'mixed' else 'server' end; end if;
```
Thiếu `productId` hoặc giá <=0 ⇒ trả `legacy` (không cấp file), nhưng không kiểm tổng/quantity/status.

**C.9 `finalize_digital_delivery` gate (key branch):**

```sql
v_ready := (v_order.payment_status = 'paid' and v_order.status <> 'cancelled');
if v_ready and v_order.pricing_source not in ('server','mixed') then v_ready := false; end if;
if not v_ready then return; end if;
insert into public.order_files (...) select distinct ... from order_items oi
join digital_assets da on da.product_id = oi.product_id
 and (oi.designer_id is null or da.designer_id = oi.designer_id) ...
on conflict (order_id, storage_path) do nothing;
```
Cấp theo `order_items`, không đối chiếu `orders.items`/total.

**C.10 `claim_guest_order` (full relevant):**

```sql
update public.orders
   set user_id = v_uid, updated_at = now()
 where id = p_order_id
   and secure_access_token = btrim(p_token)
   and (user_id is null or user_id = v_uid);
return found;
```
Chỉ cần id + token; không kiểm caller role/workshop.

**C.11 Storage policy cho `cad/` (DB_READ):** 11 policy; `vcube_cad_files_cad_owner_rw` `cmd=ALL`, `cad/<uid>/…`, **không** `fn_asset_sold`; không có policy UPDATE/DELETE permissive thứ hai cho `cad/`. `digital_owner_update/delete` có guard; signed URL TTL 60s.

**C.12 Cách tái lập hash:** `SELECT p.proname, md5(pg_get_functiondef(p.oid)) FROM pg_proc p ...` (chỉ SELECT); với view `SELECT c.relname, pg_get_viewdef(c.oid,true), c.reloptions, pg_get_userbyid(c.relowner) ...`.

> Các excerpt trên là **body hiện tại trên DB đang cấu hình**, không phải file migration local. Không có hash của response/HTTP; không có artifact Playwright trong repo. Vì vậy R1–R13 vẫn cần test cô lập để chuyển từ “policy/static confirmed” sang “runtime confirmed”.

---

## 18. Tiếp thu review độc lập R1–R13 (bản 2026-11-16)

| R | Đã sửa trong báo cáo | Còn thiếu / điều kiện |
|---|---|---|
| R1 SEC-09 | Hạ “khai thác đã chứng minh” → **invariant gap, exploit UNVERIFIED**; nêu UI hiện `p_items=[]`/legacy đọc `orders.items`; thêm body/hash C.7–C.9 | Cần test RPC trực tiếp + `confirm_payment_atomic` trên project disposable |
| R2 SEC-01 digital | Ghi rõ trigger chỉ kiểm item digital **có productId**, không kiểm quantity/status/owner/tổng; thiếu productId ⇒ `legacy` (không cấp file) | Cần test payload thiếu productId/product draft/tổng lệch |
| R3 SEC-11 | Thêm table grant DELETE/INSERT, 15/15 column grant, FK payout cascade, trigger chỉ UPDATE; hạ “đã nhận 100%” → **đường ghi mở, exploit NOT RUN** | Cần test DELETE/INSERT profile + confirm order |
| R4 SEC-10 | Đổi thành **P1 latent chain (containment P0)**; nêu điều kiện guest assigned+paid+finalized+object; DB hiện 0 guest/0 file/0 object | Cần fixture guest order + workshop A/B |
| R5 SEC-12 | Thêm view definition/owner; đổi “view definer” → **view owner-rights (`security_invoker=false`)**; DML ACL confirmed, runtime NOT RUN | Cần test designer/customer DML qua view |
| R6 SEC-02/05 | Thêm “không có policy permissive thứ hai cho cad/”; signed URL TTL 60s residual; refund replay latent | Cần test overwrite/delete cả `cad/` và `digital/`; URL đã ký |
| R7 public data | Ghi bank `app_settings` hiện null/`{}` là **latent**, không phải leak bank đang xảy ra; đề xuất allowlist view, không revoke hàng loạt | Cần API response đã che PII + danh sách cột public owner chốt |
| R8 legacy flag | Ghi rõ local `.env` không flag; **production build/env UNVERIFIED** | Cần đọc Vercel/deployed build |
| R9 route | Sửa thành **17 URL chọn mẫu = 12 public + 5 guard**, 390/1440, **không 768/mọi variant**; 32 entry = 24 render + 8 redirect | Cần đo 768 và alias/variant nếu muốn claim toàn bộ |
| R10 QA count | Bỏ số claim tự báo; registry + Appendix C là nguồn đếm | Cần reviewer đếm lại registry |
| R11 path:line | Thêm bảng shorthand → full path (C.2), hash/body/trigger/view (C.3–C.11) | Chưa có HTTP artifact/hash response; cần test project |
| R12 lệnh read-only | Bỏ `db-query --apply` khỏi Phụ lục B; chỉ `verify-rls`/`inspect-db`/role read-only | Cần script SELECT read-only riêng nếu muốn tái lập tự động |
| R13 migration | Đổi “đã áp” → **artifact tương thích một phần**, không xác nhận toàn bộ/thứ tự/production | Cần migration ledger/deployed snapshot |

### 18.1 W0 package — trạng thái hiện có

| Hạng mục | Trạng thái |
|---|---|
| (a) HEAD + diff 7 WIP + env | **Có** HEAD/diff; env DB là project trong `.env`, docs `rls-runbook` gọi là production; **chưa có Vercel env để xác nhận độc lập** |
| (b) body function | **Có hash + excerpt** cho 10 function; full-body dump bị **401 `Invalid access token`** lúc ~04:43Z, cần refresh credential/MCP session |
| (c) trigger/grant/policy/storage | **Có** trigger binding, 43 order grants, designer grants/FK, view def, 11 storage policy; chưa dump toàn bộ 97 table policy |
| (d) negative/positive project disposable | **NOT RUN** — chưa có project/fixture; đây là điều kiện để xác nhận SEC-09/10/11/12 |
| (e) route coverage + decisions | **Có** 17 URL mẫu/390-1440 + C-1..C-11/PUB-1; private/768 NOT RUN |

**Kết luận:** R1–R13 đã được sửa ở mức báo cáo; **chưa đủ** để xác nhận runtime SEC-09/10/11/12 hay production. CH0-02 full-body dump đang bị 401 token; cần refresh credential. Cần W0 disposable + fixture 5 role trước khi viết migration/implementation task cards.

---

## 19. CH0 — snapshot, hash, WIP classification

### 19.1 CH0-01: HEAD/diff/WIP (read-only)

| Hạng mục | Giá trị |
|---|---|
| HEAD | `261d429260d99eaec8b1815c99e2adf0588a2e33` |
| Branch | `main` |
| Diff SHA-256 (working vs HEAD) | `936eb1960eec1c0dd1d92f7af17b302f03e07c485221ef104657ac8d438f460f` |
| Status SHA-256 | `29acb305fce6621b2376321689211acc2b4820f1e86fe77ada89389bdc27b468` |
| DB project | project trong `.env` (ref che `vcx…ufa`); docs `rls-runbook` gọi là production; **chưa có Vercel env để xác nhận độc lập** |
| DB version | PostgreSQL 17.11, `current_user=postgres` |

**Per-file SHA-256 (working / HEAD):**

```text
scripts/lint-rls-migration.mjs
  working e3d4b5a1e12f3dd406dccb7abe8f74d2dd73da7ddfc94016a4a8256886dabded
  HEAD    abbc40d36a80172a051c48ad0256cf4c57368acdf42171b56c3d891757fb6be5
src/backend/services/orderMoney.ts
  working 8e26521edd037e70bece15c07d9ac6d96d99d4cdeb173867136c53368d966d6b
  HEAD    2eba90172d23cc9275b4fccb6109e5510e94d569b29518e86e8cdfc33784b602
src/backend/services/orderService.ts
  working 4fbe5e1b872f48c71d02a8eafe6dd9531851dd6685851dc4ed9f4f7f04b1dd1f
  HEAD    2affeacc164e92b25a38e9236ebe301da2fc049af8d499ba52f8007e375e6127
supabase/migrations/20261010_harden_rls.sql
  working 04fbfc3afd725c3e8f16be3af77ba2c0ac1c3f3074748480477041ee5ad914e2
  HEAD    4fe75494cdc91f17210463be81e8b9347e61113731522ce458257d950a040456
supabase/migrations/20261013110000_storage_scheme.sql
  working 15ac0a6774ad94b49e1a78f7f90998cf9d5a5e14d4dd73cc498712aed4c70584
  HEAD    c2d89e9bac0d83fc5f797cb4c4e1132028ff486804481b1cf4d4b6db687b520c
supabase/migrations/20261114_w21_containment.sql
  working c1cba3542df6049de6d16f3ea70cced9711e91536a93cd257971f02c5869b68e
  HEAD    346e34c33a5fa2d6e6fb724f2a6d8e41e2f54ff5326c12a167092c5208070917
tests/unit/orderMoney.test.ts
  working 663280309a53039183104ac92810089856bd2bba3f2d7748c75297862acfe3e4
  HEAD    ae7cf35cec3735e7b2992937180341cbdb0815ad4222a55f80043e621e541aeb
```

### 19.2 WIP classification (không merge mù)

| File | Thay đổi | Owner đề xuất | Quyết định CH0 |
|---|---|---|---|
| `orderMoney.ts` | thêm `orderItemProductId` (productId thắng id giỏ) | Commerce/Finance | Giữ WIP; tách khỏi migration; cần test I-2 trước khi dùng |
| `orderService.ts` | dùng `orderItemProductId` cho attribution/royalty/order_items | Commerce/Finance | Giữ WIP; không trộn release DB |
| `tests/unit/orderMoney.test.ts` | 4 test I-2 | Commerce/QA | Giữ; chạy 345 đã PASS |
| `20261010_harden_rls.sql` | allowlist cad + bỏ tạo cad_owner_rw | DB/Security | **Không apply**; WIP chưa đủ (xem §18/Phụ lục C) |
| `20261013110000_storage_scheme.sql` | warning #16 thay thế | DB/Security | **Không apply**; chỉ là comment/cảnh báo |
| `20261114_w21_containment.sql` | thêm 4 policy cad_owner_* + comment | DB/Security | **Không apply nguyên trạng**; cần migration mới có review/rollback |
| `lint-rls-migration.mjs` | quét storage sibling | DB/Security | Giữ làm tooling; cần quét cả table policy trước khi tin |

**CH0-01 kết luận:** PASS read-only. Không reset/clean/apply. 7 WIP được phân loại, không file nào bị mất.

### 19.3 CH0-02/03/04

| Task | Trạng thái | Ghi chú |
|---|---|---|
| CH0-02 deployed body/hash | **PARTIAL — blocked** | 10 function hash + excerpt C.3–C.10; trigger binding C.4; view C.5; grant/FK C.6. Full-body dump lần 2 bị **HTTP 401 `Invalid access token`** lúc ~04:43Z; cần owner refresh `SUPABASE_ACCESS_TOKEN`/MCP session. Chưa dump đủ 97 table policy/HTTP artifact |
| CH0-03 project disposable + fixture | **NOT RUN** | Không có project Supabase riêng/JWT fixture; không tạo tài khoản, không ghi DB/Storage |
| CH0-04 sync report §1/§9/§12/§17 | **PASS** | Đã hạ claim dual-payload/royalty/token; route 17 URL = 12 public + 5 guard; bỏ `--apply`; thêm C.1–C.12 |
| **G0** | **NOT MET** | CH0-01/02/04 đủ để thiết kế CH1/CH2; CH0-03 thiếu nên chưa có negative/positive runtime |

---

## 20. Contract đề xuất cho CH1/CH2 (chưa implement)

> Đây là contract **đề xuất**, chưa có bảng/field nào được tạo. Owner/Lead phải duyệt trước khi DB writer viết migration.

### 20.1 Contract tối thiểu

| Contract | Trường/điều kiện không được thiếu | Owner ký |
|---|---|---|
| **OrderIntent v1** | `productId` + `assetVersion` + `quantity`; hoặc `acceptedQuoteVersion`; server trả `normalizedLines`, `total`, `currency`, `fee`, `ship`, `vat`, `status`, `idempotencyKey`. Không nhận `line_total`/`total` từ client làm sự thật. | DB + Commerce + Finance |
| **Payment/Entitlement v1** | `orderId`, verified transaction ref/actor/time, state hợp lệ, canonical digital lines, license/version, storage path; retry/revoke theo policy. | DB + Admin + Designer |
| **PrintRFQ v1** | `printFileRef` + version/checksum, specs, workshop assignments, quote N/expiry, VCUBE fee/ship, buyer acceptance, event/reason. | Workshop + Buyer + DB + PO |
| **OrderStage/QC v1** | allowed transition, prerequisite paid/assigned/accepted/file verified, QC attempt, handover, shipment; actor/time/audit. | DB + Admin + Workshop |
| **Finance v1** | item-level allocation, fees, refund balance, partner payout, paid timestamp/source; COD disabled until contract; display fields chỉ khi ledger có. | Finance + DB + PO |

### 20.2 Gate matrix (CH0 draft — tất cả runtime NOT RUN)

| ID | Positive bắt buộc | Negative bắt buộc | Trạng thái |
|---|---|---|---|
| **T-PRICE** | digital đúng giá/version; quote print đã accept tính đúng tổng | RPC hai payload lệch, thay tổng/quantity/productId rỗng/draft, line print chưa quote | `NOT RUN` — cần disposable |
| **T-FILE** | Buyer A paid tải đúng version; Designer A upload version mới | Buyer B/unpaid/refunded ký URL mới; designer overwrite/delete sold cad/ + row; URL cũ TTL | `NOT RUN` |
| **T-ROLE** | Workshop A xem job A tối thiểu; Designer A xem doanh thu A | A đọc token/đơn B; workshop claim guest; designer chỉnh royalty/social proof; customer DML view | `NOT RUN` |
| **T-STATE** | paid + file verified + assigned → in; QC pass → ship | unpaid/COD, missing file, quote cũ, stage skip/lùi, completed sớm, service bypass | `NOT RUN` |
| **T-MONEY** | confirm/refund/payout hợp lệ, retry idempotent | same key khác payload, refunded→paid, concurrent refund, partial khi chưa cho, payout trùng | `NOT RUN` |
| **T-UX** | digital listing/PDP/checkout/assets; RFQ/in/QC; Admin 4 queue | error/loading/0, keyboard/mobile, 390/768/1440, thiếu quyền sau redirect | `NOT RUN` |

**Điều kiện mở CH1:** CH0-03 PASS + owner xác nhận project đích + DB writer được chỉ định + contract OrderIntent/Payment/PrintRFQ được Lead duyệt. Hiện **chưa đủ**, nên chưa có source/DB change nào ngoài báo cáo.
