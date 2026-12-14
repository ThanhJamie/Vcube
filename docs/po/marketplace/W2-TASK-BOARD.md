<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# W2 — Danh sách việc chưa làm + chia task cho toàn bộ agent

> **Snapshot 2026-11-12:** 14 migration / 27 function / 34 bảng (gồm backup `_bak_designer_profiles_20260924`). Số hiện hành 2026-12-14: 16 migration / 33 bảng / 2 view / 32 function / 97 policy bảng / 14 policy storage / 32 route — xem `AGENTS.md`. Số đo trong tài liệu này giữ nguyên giá trị lịch sử.

> **Đầu vào:** HEAD `bce9154`, working tree **87 entry dirty** (số động), PO acceptance **70/100 NOT_YET**,
> migration **#14** đã áp + DB trắng local PASS, gate `npm run check` 24/24, unit **306**.
> **Trạng thái wave:** **W2-A DONE** (2026-11-12) — 4 file, 0 source writer:
> `W2-EVIDENCE-MAP.md` · `W2-DECISIONS.md` + `W2-TASK-CARDS.md` · `w2-15-permissions.draft.sql` (756 dòng, SQL syntax PASS) · `W2-QA-EVIDENCE.md`.
> Gate: lint PASS · unit **308** · build PASS · check 24/24 · browser 10/10 (0 pageerror, 0 tràn).
> Số đo mới: `#14` đã áp **theo artifact** (không có `schema_migrations`); DB 34 bảng (1 bảng backup tay) / 2 view / 27 function / 2 bucket; `print-files` + `order_print_files` = 0.
>
> **Quy tắc:** một file = một writer/wave · tối đa 3 source writer song song · security độc quyền DB draft ·
> QA/evidence read-only · **không commit/push** · **không ghi DB/Storage production** khi chưa có owner duyệt.

---

## 0. Tooling — ponytail (đã cài trong lượt này)

| Hạng mục | Giá trị |
|---|---|
| Nguồn | `@dietrichgebert/ponytail` v5.3.3 (`DietrichGebert/ponytail`, MIT, npm official) |
| Cách cài | `opencode plugin add @dietrichgebert/ponytail` → `~/.config/opencode/opencode.json` (`{"plugins":["@dietrichgebert/ponytail"]}`) |
| Phạm vi | **global** (mọi project), không sửa repo; gỡ: `opencode plugin remove @dietrichgebert/ponytail` |
| Đang bật | level `full`; đổi bằng `/ponytail lite|full|ultra|off` |
| Skills thêm | `ponytail`, `ponytail-review`, `ponytail-audit`, `ponytail-debt`, `ponytail-gain`, `ponytail-help` |
| Ràng buộc khi dùng | vẫn phải theo `AGENTS.md`: file ≤800 dòng, UI VI-only, icon qua `<Icon>`, không thêm dependency, không bỏ validation/error handling/security/a11y |

> **Hallmark** (skill thiết kế, đã cài `npx skills add nutlope/hallmark -g --agent opencode` → `~/.agents/skills/hallmark`):
> dùng `/hallmark redesign <file>|audit <file>`. Brief đầy đủ UI hiện có + bất biến + lát H0–H7:
> `docs/design/HALLMARK-UI-BRIEF.md`. Không đổi material v3 nếu chưa có quyết định owner.
>
> Ponytail chỉ đổi **cách viết code** (diff nhỏ nhất đủ đúng), không miễn gate. Mọi task dưới đây vẫn
> phải qua `lint` + `build` + `test:unit` + `check` + browser 390/768/1440.

---

## 1. Việc chưa làm (nguồn: PO R2 §(b)/(c), master context §6, đo lại hôm nay)

### 1.1 Chặn tiền / quyền (P0)

| ID | Việc | Hiện trạng đo được | Chặn bởi |
|---|---|---|---|
| **C1-01** | **B-2 server-priced checkout**: server đọc product/version/license/giá; bỏ tin `total_amount`/`unit_price`/`payment_status` từ client; cột `pricing_source` | `VITE_ATOMIC_ORDER` **chưa set** ⇒ `OrderService.createOrder` → `dbService.saveOrder` (legacy, dòng 78); `orderGateway.ts:81` chỉ bật RPC khi flag `'true'` | PO C-11 + cột `pricing_source`; gateway/idempotency đã xong |
| **C1-02a** | **B-7** thu hẹp `digital_owner_rw`: designer không ghi đè asset/version đã bán | Policy còn cho phép overwrite | DB draft |
| **C1-02b** | **B-8** column-grant PII: lab không đọc `shipping_address`, `secure_access_token` | Còn grant cả bảng `orders` cho lab assigned | DB draft |
| **C1-02c** | **B-10** bỏ heuristic `buyer_read` (so khớp email/tên) | Còn fallback attribution | DB draft |
| **C1-02d** | **B-6 production parity**: refund/revoke chạy trên môi trường đích | Local PASS (`refunded/isPaid=false/revoked=1/buyer 0`); **production NOT RUN** | B-9 |
| **C3-02** | **B-3** `print-files` (private) + `order_print_files` + verifier/proof (orderId+itemId+version+checksum) | Bucket **không tồn tại**; draft #15 đã có (`docs/security/w2-15-permissions.draft.sql`); **10/10 call-site fail-closed vì 0 producer verification** | DB + Storage |
| **C3-03** | **B-11** catalog print source resolver: sản phẩm in phải trỏ version nguồn đã kiểm | Chưa có resolver; 10 call-site dùng `printFileReadiness` | B-3 |
| **C2-03** | **P0-13 / C-7** guest mua file số: entitlement/claim rõ | `finalize_digital_delivery` + `claim_guest_order` + thư viện tệp **đã có**; thiếu quyết định C-7 + E2E | PO C-7 |
| **B-9** | **Production runtime**: JWT 4–5 vai trò, signed URL thật, upload ảnh thật, E2E một đơn | **NOT RUN** (mọi thứ mới ở source + local) | owner cấp môi trường |

### 1.2 Kênh bán (P1, cần trước khi mở bán thật)

| ID | Việc | Hiện trạng |
|---|---|---|
| **C2-01** | B-5 **object thật**: upload ảnh listing lên Storage thật + publish thật | Policy áp, UI + 11 test xong; **upload object thật NOT RUN** |
| **C2-02** | **B-4** designer đọc `orders`/`order_items` của mình + sao kê thu nhập | 0 policy designer; `order_items.designer_id` **đã có sẵn** ⇒ việc nhỏ nhất trong danh sách |
| **C3-01** | Quote gia công theo job: version/expiry/accept, VCUBE cộng phí+ship, re-quote N+1 | Chưa có bảng/RPC/UI; `/quote` chỉ là dự toán |
| **C3-04** | **P0-12** onboarding xưởng bằng UI + accept/decline + SLA + reassign | Wizard onboarding + `Pending` + admin duyệt **đã có**; thiếu accept/decline + lý do + SLA + reassign |
| **C3-05** | QC/reprint bền + handover xưởng→VCUBE + carrier/tracking | Chưa có trạng thái/bằng chứng |
| **C4-01** | Ledger tiền append-only + settlement + payout idempotent | Chưa có; `order_items` chỉ có cột snapshot |
| **C4-02** | Finance queue: “đã thu có chứng từ / nghĩa vụ / đã chi” | “Tiền & đối soát” = pricing calculator; mục “Đối soát” **disabled** |
| **C5-01** | Role nội bộ (Ops/Catalog/Finance/Support), CMS version, audit order/payment/payout | 1 role chính; audit chỉ `setting_audit` |
| **P1-khác** | Inventory ledger idempotent · invoice VAT · CMS lost-update · báo cáo có công thức | Chưa có |

### 1.3 Quyết định PO còn OPEN (không agent nào được tự chốt)

`C-1` royalty kênh in · `C-2` license Personal/Commercial · `C-3` nghĩa “refund trong 24h” ·
`C-4` COD · `C-5` provider/payout/kỳ đối soát · `C-6` catalog in fail-closed ·
`C-7` guest digital login-before-pay · `C-8` QC/ship/SLA/reprint · `C-9` version sản phẩm ·
`C-10` quote từng job + re-quote sau paid · `C-11` giỏ mixed (tách hay charge nguyên tử).

---

## 2. Chia task theo agent (mỗi agent ≥1 việc)

| Agent | Task | File được ghi | Gate / acceptance |
|---|---|---|---|
| **vcube-orchestrator** | Điều phối W2-A→W2-D; snapshot dirty trước/sau; giữ bảng file-owner; ghép evidence; báo cáo gate | W2-A-WAVE-REPORT.md (tạo mới) | 0 commit/push; không 2 writer cùng file; report nêu môi trường từng dòng |
| **vcube-evidence** *(read-only)* | **C0-01**: inventory source ↔ local ↔ project cho 34 bảng/2 view/27 function/2 bucket; xác nhận #14 = deployed, không drift; map path:line cho B-2/B-3/B-7/B-8/B-10/P0-12/P0-13 | W2-EVIDENCE-MAP.md (tạo mới) | FACT/INFERENCE/NOT RUN cho từng dòng; 0 suy đoán |
| **vcube-po** | **C0-02**: register C-1…C-11 (owner, deadline, phụ thuộc, hành vi UI tạm); task card cho W2; không tự chốt OPEN | W2-DECISIONS.md + W2-TASK-CARDS.md (tạo mới) | mỗi decision có trạng thái DECIDED/PROPOSED/OPEN + hệ quả UI |
| **vcube-security** *(draft-only, DB writer duy nhất)* | Draft migration **#15**: B-7, B-8 column-grant, B-10, `print-files` bucket + `order_print_files` + verifier, guest-digital entitlement; kèm rollback từng phần | docs/security/w2-*.draft.sql (tạo mới; **không** sửa `supabase/migrations`) | `a8-sql-syntax-check` PASS; mỗi block có rollback; **không apply** khi chưa có owner duyệt |
| **vcube-commerce** | **C1-01**: trace checkout legacy end-to-end, nối `orderGateway`, bỏ phụ thuộc giá client ở shape order, chỉ bắt địa chỉ khi có dòng in, lỗi khôi phục được | `CheckoutView.tsx`, `orderService.ts`, `orderGateway.ts`, `cartStore` | positive guest/buyer trên local; forged `unit_price`/`paid` bị từ chối; retry không tạo đơn đôi; 390/768/1440 |
| **vcube-admin-ux** | **C1-03 + C4-02**: 4 queue dùng dữ liệu thật, “trễ” chỉ khi có due_at (thiếu nguồn = `—`), finance nhãn “chưa đối soát” + disabled reason, CTA đúng hồ sơ | `views/AdminDashboardView.tsx`, `components/admin/Group0OverviewPanel.tsx`, `admin/orders/*` | không KPI tiền thiếu nguồn; deep link cũ sống; 0 vs —; 0 tràn; 0 pageerror |
| **vcube-designer** | **C2-01**: hoàn thiện publish reason, asset/version guard hiển thị, ảnh listing (không lộ file gốc); chuẩn bị **B-4** UI sao kê (chờ policy) | `components/designer/*`, `lib/productPublish.ts` | thiếu ảnh/asset ⇒ không publish (fail-closed hiện rõ); designer B không sửa A; 390/768/1440 |
| **vcube-workshop** | **C3-04**: onboarding xưởng + hàng đợi accept/decline/cần rõ + lý do reassign + hiển thị điều kiện chặn file/paid | `views/WorkshopSettingsView.tsx`, `components/workshop/**` | xưởng active nhận job; từ chối có lý do; thiếu gate không vào in; lab B không thấy job A |
| **vcube-money** | **C4-01** thiết kế (docs + draft, chưa code cam kết số): ledger append-only, obligation/available/paid, refund adjustment, payout idempotent; kế hoạch snapshot royalty-in **chờ C-1/C-5** | MONEY-LEDGER-PLAN.md (tạo mới) | không hiển thị available/paid khi chưa có nguồn; retry/refund không tạo 2 nghĩa vụ |
| **vcube-qa** *(no source write)* | Ma trận âm/dương: anon/buyer A-B/designer A-B/lab A-B/admin; order digital/print/mixed; unpaid/paid/refunded; asset version N/N+1; browser 390/768/1440 | `tests/` + W2-QA-EVIDENCE.md (tạo mới) | negative: tự khai paid/giá 0/lab khác/overwrite version đã bán = DENY; positive: paid đúng người/đúng item |
| **machine-reviewer** *(read-only)* | Soi tiêu chí PO fail nặng nhất (B-2) → root cause + phương án + test plan trước khi implementer sửa | — | plan có file:line và rủi ro rollback |
| **machine-implementer** | Một task nhỏ/lượt theo plan reviewer (ưu tiên: parity test checkout flag + guard `pricing_source`) | file do orchestrator giao | `tsc` xanh, diff tối thiểu, có test |
| **machine-verifier** *(no write)* | Đo trước/sau mỗi lượt implementer: gate + `po:audit` + browser smoke | — | kết luận đạt/hồi quy kèm số |
| **loop-orchestrator** | Chạy `node scripts/loop-audit.mjs` khi **không có source writer** (W2-A và sau W2-D); 1 mục/lượt, backup `.loop/backups/` | theo skill `web-improvement-loop` | score không tăng; revert nếu gate fail |

**Không giao**: sửa `supabase/migrations/**` (chỉ security draft, owner duyệt mới áp), commit/push, reset/clean.

---

> **Thứ tự đã đổi theo owner (2026-11-12):** xem `W3-FEATURE-FIRST-PLAN.md` — **F0→F6 làm tính năng chạy trước**,
> **hallmark (U0–U4) chỉ sau feature freeze**. Bảng wave dưới đây vẫn đúng về file-ownership, chỉ khác thứ tự.

## 3. Wave & thứ tự (file ownership tuyệt đối)

| Wave | Writer | File | Điều kiện vào |
|---|---|---|---|
| **W2-A** (docs, 0 source writer) | evidence, po, security (draft), money (design), qa (harness) | `docs/po/marketplace/*`, docs/security/w2-*.draft.sql, `tests/` | chạy ngay |
| **W2-B** (3 source writer, disjoint) | commerce · admin-ux · designer | checkout/order · `admin/**` · `designer/**` | W2-A xong evidence map |
| **W2-C** (1 source writer + QA) | workshop, qa, machine-verifier | `workshop/**` | W2-B gate xanh |
| **W2-D** (DB) | security áp #15 sau **owner duyệt** | `supabase/migrations/2026113*` | draft review + rollback sẵn sàng |
| **W3** | commerce bật `VITE_ATOMIC_ORDER`, B-9 production runtime | `vite.config.ts`/env | W2-D PASS local |
| **W4** | money + admin finance queue | ledger, admin finance | PO chốt C-1/C-5 |

Thứ tự mở kênh: **Digital** = C1-01 + C1-02 + C2-01/02 + C-2/C-3/C-7 → **Print** = thêm C3-01/02/03/04/05 + C-6/C-8/C-10.
Chưa đủ gate ⇒ chỉ demo bằng fixture, **không nhận tiền**.

---

## 4. Định nghĩa “xong” cho từng item

1. `npm run lint` · `npm run build` · `npm run test:unit` · `npm run check` — PASS, không hồi quy baseline.
2. Có test cho logic mới (branch/loop/money/security) — ponytail không miễn test.
3. Browser 390/768/1440: 0 tràn ngang, 0 `pageerror`, đủ loading/empty/error/data.
4. Ghi đúng nhãn: `INTEGRATED_CODE` / `LOCAL_VERIFIED` / `STAGING_VERIFIED` / `PROJECT_VERIFIED`.
   Browser mock **không** được gọi là runtime; DB local **không** được gọi là production.
5. Không commit/push; Lead commit theo phase.

---

## 5. Việc Lead/owner phải làm (không giao agent)

1. Duyệt/từ chối draft migration **#15** trước khi security áp.
2. Chốt `C-1`/`C-2`/`C-3`/`C-7`/`C-10`/`C-11` (đường digital + quote print).
3. Cấp môi trường để **B-9** chạy thật (JWT 4–5 vai trò + object Storage + signed URL).
4. Quyết định giỏ mixed: tách order theo kênh hay charge nguyên tử có allocation.
