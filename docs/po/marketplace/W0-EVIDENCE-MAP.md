<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# W0 — Baseline & Evidence Map (VCUBE 4-actor)

> **Snapshot lịch sử (2026-11-12, đợt W0 baseline 4-actor).** Đây **không phải** W0 plan 2026-12-07. Kế hoạch hiện hành: [W0 plan](../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md) + [QC report](../../review/2026-12-07-qc-qa/00-QC-REPORT.md). Số hiện hành (2026-12-14): 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage.

> Trạng thái: **W0 hoàn tất (docs)**. Không sửa application code/DB/migration; không commit/push.
> Mọi kết luận runtime dưới đây là **NOT RUN** trừ khi ghi rõ.

## 0. Baseline thực tế (đã kiểm trong workspace này)

| Hạng mục | Giá trị |
|---|---|
| Repo | **Có** tại `/home/agent/workspace/Vcube` (kit giả định “không chứa checkout” là **sai** trong phiên này) |
| HEAD | `bce9154` — *docs(plan): v3.1 reconcile + catalog print-file source gap; show designer quote input on mobile* |
| Ahead origin/main | 92 |
| Dirty entries | **32** = 15 modified + 17 untracked (kit ghi 31 — chênh 1 do docs marketplace mới) |
| Staged | 0 |
| Snapshot | `~/vcube-snapshots/20261112-w0/` (patch 1.772 dòng, untracked.tgz, status.txt) |
| Commit/push/deploy | **Không** |

Core hash (đối chiếu chống trôi):
`src/lib/printFileReadiness.ts`, `src/backend/supabase/orderStatus.ts`, `tests/unit/printFileReadiness.test.ts`,
`tests/unit/productionRules.test.ts` — xem `~/vcube-snapshots/20261112-w0/` và các snapshot trước.

## 1. Deployed vs source vs draft (phân tầng bắt buộc)

| Tầng | Bằng chứng hiện có |
|---|---|
| **Deployed policy/function** | `pg_policies`, `pg_proc`, `pg_trigger`, grants đọc SELECT-only ngày 11/12/11 → `docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md` |
| **Migration repo** | 13 file trong `supabase/migrations/`; **5 function deployed không có trong chuỗi migration** (drift) |
| **Draft SQL** | `docs/security/order-status-enforcement.draft.sql`, `docs/security/print-files-storage-policy.draft.sql`, `docs/security/digital-delivery-guard.draft.sql` (mới) — **chưa áp** |
| **Source app** | `src/**` tại HEAD + working tree dirty |
| **Browser mock** | Các script `/tmp/opencode/pwtest/*.mjs`; chỉ UI |
| **Runtime** | **NOT RUN**: chưa JWT 4 vai trò, chưa object Storage, chưa đơn fixture |

## 2. P0 register → wave/owner/file

| ID | Nhóm | Tóm tắt | Bằng chứng | Vùng file dự kiến | Owner | Wave |
|---|---|---|---|---|---|---|
| P0-6 | **S0** | `finalize_digital_delivery` cấp file khi có item digital **hoặc** paid; `create_order_atomic` nhận items/giá client | body deployed (SEC-DB §3b) | `docs/security/digital-delivery-guard.draft.sql`; RPC/DB | security + DB owner | W1 |
| P0-2 | **S1** | Anon INSERT đặt status/stage/assignment/payment | policy deployed | order-status draft; orders policy/trigger | security + DB owner | W1 |
| P0-1 | **S1** | Lab PATCH thẳng nấc 3 | policy + trigger deployed | order-status draft; RLS | security + DB owner | W1 |
| P0-3 | **S1** | Mọi lab đọc `order_files`/`cad-files`/warranty | policy deployed | print-files draft; RLS file | security + DB owner | W1 |
| P0-4 | S2 | Không verifier/bucket `print-files` ⇒ fail-closed | SEC-DB bucket list | print-files draft; verifier service | security + F | W2 |
| P0-5 | S2 | Draft owner delete/overwrite file active | draft policy | print-files draft | security + DB owner | W2 |
| P0-7 | S2 | Designer không có đường gắn ảnh ⇒ không publish | audit B | `DesignerUploadWizardTab`, `AdminProductsPanel`, storage ảnh | designer + admin-ux | W3 |
| P0-8 | S2 | Bán file số dù chưa có asset | audit B | `productPublish`, `orderService` | designer + commerce | W3 |
| P0-9 | S2 | `designer_id` null; royalty theo tên | audit B | `orderService`/`orderMoney`; view designer sales | designer + money | W3 |
| P0-13 | S2 | Guest mua file số không có đường entitlement | audit A | checkout/order-success/asset policy | commerce + DB | W3 |
| P0-10 | S3 | Hứa % royalty trên in nhưng trả 0 | audit B + MONEY | `orderMoney`, wizard copy | PO + money | W5 (sau chốt) |
| P0-11 | S3 | Quote CAD thiếu buyer accept | audit B | custom design request/quote UI | designer + commerce | W4 |
| P0-12 | S3 | Xưởng không onboarding/duyệt/gán role | audit C | `Group1WorkshopsPanel`, `Register`, store | workshop + DB | W4 |

> P0-1/2/3/6 là **policy deployed**; khai thác **chưa chạy**. P0-4/5 là blocker/draft, không phải sự cố production.

## 3. Actor × object (tóm tắt từ OBJECT-ACCESS-MATRIX)

| Object | Buyer | Designer | Lab assigned | Lab khác | Admin | Anon |
|---|---|---|---|---|---|---|
| Listing public | R | R/W own | R | R | R/W | R published |
| Source file | — | R/W own | — | — | △ | — |
| File số đã mua | D theo license | R own | — | — | △ support | — |
| File in job | — | R contract | R job/version | — | △ | — |
| Order | R own | **0 policy** | R assigned | — | R | — |
| PII khách | own | — | △ hiện full | — | △ | — |
| Tiền | own | **0 policy** | — | — | R/W | — |

## 4. Điểm lệch / rủi ro của kit

1. Kit giả định “workspace không chứa checkout VCUBE” — **sai**; repo và DB đã được kiểm.
2. Kit ghi 31 dirty entries — hiện **32**; phải dùng snapshot mới, không dùng số cũ.
3. Kit nói “P0-6 body deployed” — **đúng**; đã đọc `pg_get_functiondef`.
4. “Graphlify” trong kit: repo dùng **Graphify** (`.opencode/plugins/graphify.js`); không thêm dependency lạ.
5. Không có môi trường staging; mọi test DB/JWT/Storage **NOT RUN**.

## 5. Gate W0

- [x] HEAD/status/snapshot ghi lại.
- [x] Deployed vs draft vs source tách rõ.
- [x] P0 map tới file/owner/wave.
- [x] Không sửa source/DB.
- [ ] PO ký decision register 12/11 (xem `BUSINESS-RULES.md §12`).
- [ ] Owner/DB owner cấp môi trường test cho W1.
