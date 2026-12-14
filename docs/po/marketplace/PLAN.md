<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# PLAN — Admin/marketplace revision (4 vai trò)

> **Snapshot lịch sử (2026-11-12).** Kế hoạch thi công hiện hành (2026-12-07): [W0 plan](../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md) + [QC report](../../review/2026-12-07-qc-qa/00-QC-REPORT.md). Nội dung dưới đây giữ nguyên trạng thái lúc lập plan.

> Đầu vào: brief PO 12/11, `FOUR-ACTOR-JOURNEYS.md`, `BUSINESS-RULES.md`,
> `OBJECT-ACCESS-MATRIX.md`, `MONEY-AND-SETTLEMENT.md`, `ADMIN-IA-REVISION.md`, `UX-FINDINGS.md`.
> Base `bce9154` + working tree chưa commit. Không có migration/ghi DB trong các phase A0.
> Trạng thái: **INTEGRATED_CODE** ≠ **VERIFIED_RUNTIME**.

## 1. Nguyên tắc

- Ưu tiên chặn mất dữ liệu/báo thành công giả/lộ quyền trước UI đẹp.
- Mỗi thay đổi phải nói rõ actor × resource × action; UI ẩn menu không phải cổng.
- Không mở bán bản in nếu chưa có file nguồn + khả năng sản xuất; không thu tiền cho đơn không in được.
- File số là kênh riêng: license/entitlement/version, không suy từ đơn in.
- Không tự động assign xưởng khi chưa có năng lực/SLA dữ liệu thật.

## 2. Phase A0 — IA & UX không cần DB (làm ngay)

| ID | Việc | File owner | Acceptance |
|---|---|---|---|
| A0-01 | Canonical route + một nguồn nhãn sidebar/breadcrumb (`orders`↔`queue`, `partners`↔`machines`, `customers`→`users`, pricing aliases) | `AdminSidebar`, `AdminDashboardView`, `navConfig` | Deep link cũ còn sống; active state đúng; không panel trùng |
| A0-02 | Dashboard → 4 queue việc + 6 chỉ số có định nghĩa; bỏ “doanh thu” chưa định nghĩa | `Group0OverviewPanel` | Số đếm đúng từ `orders/products/workshops`; 0 vs `—`; CTA mở filter |
| A0-03 | Product editor: ≥2 ảnh, mô tả, specs, license, preview, lý do publish | `AdminProductsPanel`, `adminProductColumns` | Tạo/sửa listing thiếu nội dung được; publish vẫn qua guard |
| A0-04 | Nhãn nguồn dữ liệu: kho catalog vs xưởng; `printer_fleet` vs máy xưởng; link chéo | `WarehouseInventoryPanel`, `Group1WorkshopsPanel` | Không còn 2 số “kho/máy” mơ hồ |
| A0-05 | Khối “Điều kiện sản xuất” (payment + file gate + assignment) trong admin order detail | `AdminOrderDetailPanel` | Lý do chặn đọc được, không cần hover |
| A0-06 | Mobile audit 17 màn × 390/768/1440; sửa tràn/CTA khuất | admin panels | 0 tràn, 0 pageerror; bảng rộng có card/scroll rõ |
| A0-07 | PDP/checkout: tách “Đặt in” vs “Mua file”; checkout hiển thị quyền lợi từng dòng | `ProductDetailView`, `CheckoutView` | Hai CTA đúng kênh; không bán in khi thiếu nguồn (theo policy) |

**Gate A0:** lint/build/236 unit/check 24/24; browser mock 390/768/1440; không DB write.

## 2b. URGENT — P0-6 self-grant file số (trước A0/A1)

Phát hiện 12/11 từ body **deployed**: `finalize_digital_delivery` cấp `order_files` khi
`payment_status='paid'` **HOẶC** đơn có bất kỳ dòng `fulfillment='digital'`. Kết hợp
`create_order_atomic` nhận `p_items` client ⇒ user đã đăng nhập tự tạo đơn digital 0đ rồi tải file.
Chi tiết + containment trong `docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md §3b`.

| Việc | Owner | Gate |
|---|---|---|
| Sửa `finalize_digital_delivery` chỉ khi `payment_status='paid'`; bỏ nhánh `OR digital item` | DB owner | negative test user mới → 0 dòng |
| Hoặc tạm revoke EXECUTE authenticated + job server finalize | DB owner | checkout buyer vẫn có đường cấp file sau paid |
| `create_order_atomic` không nhận `p_items`/giá tuỳ ý cho digital; server đọc product | BE/DB | đơn digital 0đ không tạo được |
| Audit + test negative | QA | NOT RUN đến khi có môi trường |

**Không tự áp migration.** Đây là blocker doanh thu nghiêm trọng hơn A0.

## 2c. URGENT — designer publish & attribution (P0 từ audit B)

| Việc | Owner | Gate |
|---|---|---|
| **B-P0-01** Ảnh listing: thêm đường upload/sửa ảnh cho designer + admin (bucket own-folder hoặc RPC signed upload) | Dev + DB owner | Tạo listing có ≥1 ảnh thật → publish được |
| **B-P0-02** Publish/checkout chặn file số thiếu asset | Dev + PO | Product không asset không bán được; paid luôn có `order_files` hoặc lỗi rõ |
| **B-P0-03** `order_items.designer_id` map từ `designerId`; cấm royalty theo tên; thêm view/RPC doanh thu designer | Dev + DB | Designer thấy đúng đơn của mình; payout đúng người |
| **B-P0-04** Chốt royalty kênh in hoặc đổi nhãn “% chỉ cho tệp số” | PO | UI không hứa quá số sẽ trả |
| **B-P0-05** Quote CAD: entity amount/expiry + màn khách chấp nhận → order | PO + Dev | Khách xem/chấp nhận được; quote nối order |
| **B-P1-04** Bỏ public read `royalty_percent`/`total_sales` | DB owner | Anon không đọc bí mật kinh doanh |

Đây là blocker theo chiều **cung** (designer không đăng bán được) — song song với P0-6 theo chiều **cầu**.

## 3. Phase A1 — quyền & trạng thái (chờ PO/DB owner)

| ID | Việc | Điều kiện | Acceptance |
|---|---|---|---|
| A1-01 | Đóng P0-3: bỏ lab khỏi `order_files`/`cad-files`; scope `order_print_files` + assigned; siết `get_my_order_files`/`finalize_digital_delivery` | owner duyệt policy + môi trường test | Lab B không đọc file A; buyer/designer không hồi quy |
| A1-02 | Đóng P0-1/P0-2: trigger/RPC `advance_order_stage`, revoke INSERT trực tiếp, giữ guest checkout qua `create_order_atomic` | DB owner duyệt draft | Anon không đặt stage 3; lab PATCH thẳng 0 hàng; guest đặt đơn PASS |
| A1-03 | Print-file policy + bucket `print-files` (một nguồn `order_print_files`) | PO chốt bucket/path/delete/size | Owner không xoá file active; lab chỉ tải đơn được gán |
| A1-04 | Verifier server scoped `orderId+itemId+object version/checksum`; gate chỉ mở khi có proof | contract F + môi trường | Path/productId/verifiedAt client không mở; re-verify khi đổi xưởng/xoá file |
| A1-05 | Audit chung cho publish/payment/order/assign/payout | schema audit + RPC | Actor/time/before/after; không audit khi save fail |

**Gate A1:** local-DB negative tests + một fixture xuyên vai trò trên môi trường được cấp; chưa đủ thì BLOCKED_RUNTIME.

## 4. Phase A2 — designer/catalog & xưởng

| ID | Việc | Acceptance |
|---|---|---|
| A2-01 | Version/asset: `digital_assets` version + active; order giữ version; designer cập nhật không đổi đơn cũ | Reprint/rollback được; product gỡ không phá đơn active |
| A2-02 | Catalog print source resolver + eligibility checkout | Product thiếu file không bán in; guest đủ điều kiện vẫn checkout |
| A2-03 | License/entitlement file số | Buyer tải đúng version sau paid; link ngắn hạn cấp lại được |
| A2-04 | Quote gia công: xưởng báo giá từng job, VCUBE tổng hợp, buyer chấp nhận N, N+1 hết hiệu lực | Không thu/không in khi quote chưa được chấp nhận; thông báo bên bị ảnh hưởng |
| A2-04b | Accept/decline + lý do + SLA + reassign | Xưởng từ chối có lý do; admin giao lại; ETA khách thấy |
| A2-05 | QC/reprint/case + VCUBE nhận bàn giao & ship | Checklist + ảnh + attempt lưu bền; VCUBE QC/ship; ai chịu phí rõ |
| A2-06 | Partner onboarding/duyệt/tạm dừng/công suất | Chỉ xưởng active nhận job; dữ liệu năng lực có nguồn |

## 5. Phase A3 — tiền & đối soát

| ID | Việc | Acceptance |
|---|---|---|
| A3-01 | Chốt phần designer trên dòng **in** (PO) | Một công thức duy nhất; snapshot item |
| A3-02 | Ledger append-only + idempotency | Retry không trả 2 lần; refund điều chỉnh đúng item |
| A3-03 | Available/pending/paid; payout request + duyệt | Không hiện “đã trả” khi chưa có giao dịch |
| A3-04 | Kỳ settlement + đối soát + export | Finance đối soát được từng order item |
| A3-05 | Cancel/refund state machine + refund file số 24h (nếu chốt) | Trước/sau in/sau giao khác nhau; chặn tải sau refund; audit |

## 6. Phase A4 — role nội bộ, CMS, báo cáo

- Role Ops/Catalog/Partner/Finance/Support: schema + RLS + audit; menu chỉ là UI.
- CMS section/version/preview/publish; SEO; reports/cohort.

## 7. Thứ tự & phụ thuộc

```
A0-01..A0-07 (song song, source-only)
   ↓
A1-01..A1-05 (cần PO/DB owner + môi trường)  → A2-02/A2-04/A2-05
   ↓                                            ↓
A2-01/A2-03                                 A3-01..A3-05
   ↓
A4
```

Không chạy A1 khi chưa có: policy review + môi trường test + fixture cleanup.
Không chặn A0 vì thiếu quyết định DB.

## 8. Quyết định PO cần trước từng phase

| Quyết định | Cần cho |
|---|---|
| Designer hưởng % trên bản in? | A3, pricing snapshot |
| COD có được in trước thu? | A1-02, A1-04 |
| Ai giao hàng/tracking? | A2-05, A3 |
| Version do ai tạo/duyệt; xoá product khi có đơn? | A2-01 |
| License mặc định | A2-03 |
| Bucket/path/delete/TUS/size | A1-03 |
| Kỳ settlement/ngưỡng rút/provider | A3-03/A3-04 |
| Có mở auto-assign khi nào | A2-04 |

## 9. Trạng thái hiện tại của plan

- **A0:** chưa bắt đầu; source hiện có nhiều quick win độc lập.
- **A1:** draft SQL + audit deployed đã có; **chưa áp**, negative tests NOT RUN.
- **A2/A3/A4:** thiết kế/khảo sát; chưa có contract đủ để code.
- **VERIFIED_RUNTIME:** không; chưa có JWT/object/đơn fixture.
