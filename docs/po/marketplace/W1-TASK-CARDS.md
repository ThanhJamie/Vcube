<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# W1 — Task cards & file ownership

> Chỉ giao **sau** khi W0 evidence map được chấp nhận. Không áp migration production.
> Mỗi file có đúng **một** owner trong wave. Security giữ độc quyền DB/RLS/RPC.

## 1. File ownership (W1)

| Vùng | Owner | Ghi chú |
|---|---|---|
| `docs/security/digital-delivery-guard.draft.sql` (mới) | security | Draft containment P0-6 |
| `docs/security/order-status-enforcement.draft.sql` | security | Đã có; chỉ sửa nếu P0-6 cần phối hợp |
| `supabase/migrations/**` | **chưa ai** | Chỉ sau DB owner duyệt; một writer duy nhất |
| `src/frontend/components/admin/AdminSidebar.tsx`, `AdminDashboardView.tsx`, `Group0OverviewPanel.tsx`, `navConfig.ts` | admin-ux | A0 IA/dashboard |
| `src/frontend/components/admin/AdminProductsPanel.tsx` | designer | W3; chưa mở ở W1 |
| `src/backend/supabase/orderStatus.ts`, `src/backend/services/workshop/queue.ts` | security | Chỉ khi sửa write path; admin-ux không chạm |
| `docs/po/marketplace/**` | po | W0/W1 docs |
| Tests/scripts QA | qa | Không sửa source |

## 2. W1-SEC-01 — Containment P0-6 (ưu tiên 0)

**Mục tiêu:** user không thể tự cấp `order_files`/quyền tải khi chưa có thanh toán do server xác nhận.

| Trường | Nội dung |
|---|---|
| Actor × object × action | buyer/authenticated × `order_files` × cấp quyền tải |
| Precondition | DB owner duyệt draft; môi trường local/staging có fixture; không chạy trên production |
| Input | body `finalize_digital_delivery` deployed; policy `orders`/`order_files`; `create_order_atomic` |
| Output | draft SQL sửa `v_ready` (chỉ `payment_status='paid'`) + phương án tạm revoke EXECUTE authenticated; test âm/dương |
| File owner | security |
| Không chạm | UI, orderMoney, checkout |
| Acceptance âm | user mới tạo đơn digital 0đ/`awaiting_payment` → gọi finalize = **0 dòng/42501**; user khác không gọi được |
| Acceptance dương | đơn đã `paid` do admin/service xác nhận → finalize đúng `order_files`; retry idempotent; buyer tải được |
| Rollback | khôi phục function cũ + grant EXECUTE; không xoá `order_files` đã cấp hợp lệ |
| Gate | `a8-sql-syntax-check` PASS + negative/positive trên local/staging; **VERIFIED_RUNTIME chỉ khi chạy thật** |

> Lưu ý: chỉ sửa `payment_status='paid'` **chưa đủ** nếu anon vẫn INSERT được `payment_status='paid'` (P0-2). W1-SEC-01 và W1-SEC-02 phải đóng cùng đợt trước khi mở bán file số.

## 3. W1-SEC-02 — Đóng P0-1/2/3

| Trường | Nội dung |
|---|---|
| Input | `order-status-enforcement.draft.sql`; `print-files-storage-policy.draft.sql`; SEC-DB |
| Output | một migration draft duy nhất (hoặc chuỗi có thứ tự): chặn INSERT tự đặt status/stage/assignment/payment; chặn lab PATCH nấc 3; scope `order_files`/`cad-files`/warranty theo assigned |
| File owner | security |
| Acceptance âm | anon INSERT stage 3/paid = 0/42501; lab PATCH 2→3 = 0 hàng/42501; lab B đọc file A = 0/403 |
| Acceptance dương | guest checkout qua `create_order_atomic` PASS; lab được gán đọc file đúng job; admin điều phối bình thường |
| Rollback | drop trigger/policy mới, khôi phục policy cũ; giữ dữ liệu |
| Gate | local DB 13 migration + fixture; API live chỉ trên project test |

## 4. W1-UX-01 — Admin A0 (source-only, song song)

| Trường | Nội dung |
|---|---|
| Scope | canonical `/admin/orders` vs `/admin/queue`; một nguồn nhãn sidebar/breadcrumb; dashboard 4 queue thay “doanh thu”; nhãn nguồn kho catalog vs xưởng |
| File owner | admin-ux (4 file ở §1) |
| Acceptance | deep link cũ còn sống; 4 queue đếm đúng; 0 vs `—`; 390/768/1440 không tràn; 0 pageerror; không đổi DB |
| Gate | `npm run lint/build/test:unit/check` + browser mock; **không** gọi là runtime |
| Không chạm | checkout, orderStatus, RLS |

## 5. W1-QA-01 — Negative matrix

| Trường | Nội dung |
|---|---|
| Scope | `docs/po/V1-NEGATIVE-TEST-PLAN.md` + test local/staging: digital 0đ/unpaid/forged paid; lab B file A; anon stage 3; lab PATCH; refund/revoke |
| File owner | qa |
| Acceptance | mỗi test có fixture, expected allow/deny, log ẩn PII; positive guest/lab/buyer PASS |
| Gate | chạy trên môi trường được cấp; nếu chưa có → BLOCKED_RUNTIME |

## 6. Thứ tự & gate W1

```
W1-SEC-01 (draft + test local) ─┐
W1-SEC-02 (draft + test local) ─┼─→ DB owner review → staging negative/positive
W1-UX-01 (source + browser mock)┘
W1-QA-01 (matrix) ───────────────→ chứng nhận từng gate
```

- **INTEGRATED_CODE:** draft/code hợp nhất, lint/build/unit/check PASS.
- **VERIFIED_RUNTIME:** chỉ khi negative/positive chạy trên local/staging với JWT/fixture, có log.
- Không mở bán file số khi W1-SEC-01/02 chưa đạt runtime.

---

## 7. Trạng thái thực thi (12/11, sau wave)

| Task | Trạng thái | Bằng chứng |
|---|---|---|
| W1-SEC-01 (P0-6) | **APPLIED (deployed + runtime probe)** | Function paid-only đã áp 12/11; probe unpaid=0/paid=1; forged paid DENY; rollback files trong `~/vcube-db-backups/20261112/` |
| W1-SEC-02 (P0-1/2/3) | **APPLIED (partial)** | P0-2 interim + P0-1 trigger + P0-3 file/warranty policies đã áp 12/11; probe DENY/ALLOW. Print-files/verifier chưa có |
| W1-UX-01 (A0) | **INTEGRATED_CODE + browser mock** | 16 route + 1 disabled/6 nhóm; dashboard 4 queue; 250/250 unit; browser 23/23; `check` 24/24 |
| W1-QA-01 | **PASS (local disposable)** | 13 migration + 2 script + reconciliation apply sạch; 11 probe P0-1/2/3/6 + warranty PASS trên Supabase local; production vẫn NOT RUN |
| W1-HOTFIX-01 (Explore deep link) | **INTEGRATED_CODE + browser runtime** | Bỏ auto-reset filter khi catalog rỗng; `/explore?tag=mechanical` giữ URL, scroll ổn định, 0 pageerror; local + sandbox |

## 8. Review độc lập — fix sau RV (12/11)

| Finding | Sửa | Trạng thái |
|---|---|---|
| RV-01 (P1) PHASE 2A comment 100% | Đã **uncomment** block 2A + ghi rõ “executable, cần VITE_ATOMIC_ORDER + precheck”; syntax PASS (3 begin/commit) | ĐÓNG |
| RV-02 (P1) QA nói draft print-files comment | Cập nhật W1-QA-EVIDENCE: draft executable (bảng `order_print_files`, §8 sửa `order_files`/`cad-files`) nhưng chưa áp | ĐÓNG |
| RV-03 (P2) quá hạn lệch 1 ngày | `dueTimestamp`: ngày-only = cuối ngày; +2 unit test (hôm nay chưa quá hạn, hôm qua quá hạn) | ĐÓNG |
| RV-05 (P2) nhãn “Thiếu hồ sơ” gây hiểu nhầm | Đổi thành **“Chưa xác minh tệp in”** + mô tả “path/productId không đủ” | ĐÓNG |
| RV-07 (P2) copy “trong đường dẫn” | Đổi “Bộ lọc đang bật…” (đúng cho mọi filter) | ĐÓNG |
| RV-09 (P3) docs admin cũ (7 nhóm/17 mục, revenue) | Cập nhật `docs/pages/admin-portal.md` theo 6 nhóm + 4 queue, bỏ revenue KPI | ĐÓNG |
| RV-10 (P3) QA base 32 dirty | Ghi “snapshot tại thời điểm soạn; hiện ~50, số động” | ĐÓNG |
| RV-04 (P2) CTA không filter | Đã thêm `?queue=` + chip/Bỏ lọc + empty state; browser 31/31; A0 regression 23/23 | ĐÓNG |
| RV-06 (P3) mảng rỗng = `—` vs `0` | Defer — cần PO chốt “0 vs chưa có dữ liệu” | DEFER |
| RV-08 (P3) A0 phụ thuộc `printFileReadiness.ts` untracked | Giữ W2 trong cùng đợt commit; ghi trong báo cáo | NOTE |

Re-run: `check 24/24`; unit **251** (thêm 1 test overdue); Explore giữ `?tag=mechanical`/scroll 900; Admin A0 **23/23**, 0 pageerror.

| P0-9 attribution | **INTEGRATED_CODE** | `designerId` product→cart→order→`order_items`; 5 test; không đổi royalty/giá |
| RV-04 queue CTA | **INTEGRATED_CODE + browser mock** | `?queue=`, chip, empty state; 31/31; `/admin/queue` giữ nguyên |

| A-2 royalty label | **INTEGRATED_CODE** | % chuyển sang khối tệp số; kênh in ghi “chưa chốt” |
| A-4 product editor | **INTEGRATED_CODE + browser mock** | Form tách riêng (panel 797→396), mô tả/specs/nhiều ảnh/sellerType; payload đúng; 282 unit; 0 tràn |
| A-7 royalty by id | **INTEGRATED_CODE** | id→rate, default, name chỉ khi không id; +5 test; check 24/24 |
