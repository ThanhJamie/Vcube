<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# W3 — FEATURE-FIRST: mọi tính năng chạy trước, hallmark sau

> **Snapshot lịch sử (2026-11-12).** Kế hoạch thi công hiện hành (2026-12-07): [W0 plan](../../superpowers/plans/2026-12-07-w0-money-stock-integrity.md) + [QC report](../../review/2026-12-07-qc-qa/00-QC-REPORT.md). Nội dung dưới đây giữ nguyên trạng thái lúc lập plan.

> **Quyết định owner (2026-11-12):** ưu tiên **làm tính năng chạy thật**; **hallmark là phase sau**,
> chỉ làm UI tốt hơn sau khi luồng đã chạy. UI đẹp không được coi là "xong".
>
> **Định nghĩa "chạy" (functional acceptance)** — phải đủ 4 điều:
> 1. Actor làm được thao tác trên **DB/Storage thật** (không phải state client).
> 2. Reload/đăng nhập lại **còn dữ liệu** (đã ghi bền).
> 3. Sai quyền / thiếu điều kiện **bị chặn ở server** (RLS/RPC/trigger), không chỉ disable nút.
> 4. Có **1 bằng chứng runtime** (JWT thật hoặc object thật) — không tính browser mock.

---

## 1. Nguyên tắc để không bị chặn bởi quyết định PO

PO còn 11 mục OPEN. Thay vì chờ, mọi luật tiền/license/refund chưa chốt được đưa thành **setting có default**:

| Luật chưa chốt | Default tạm để code chạy | Đổi ở đâu | Ghi trên UI |
|---|---|---|---|
| Royalty kênh in (C-1) | 10% `line_total` trích từ phí nền tảng | `pricing_configs` | "tỉ lệ tạm — chờ chốt" |
| License (C-2) | 2 bậc Personal / Commercial | `app_settings.license_policy` | mô tả quyền theo bậc |
| Nghĩa refund 24h (C-3) | yêu cầu trong 24h, chưa tải thì hoàn | `app_settings.refund_policy` | chính sách đọc từ setting |
| COD (C-4) | **tắt** | `app_settings.payment_methods` | ẩn nút, không hứa |
| Payout (C-5) | thủ công + ledger ghi nợ | `app_settings.payout_cycle` | "quyết toán thủ công" |
| Guest digital (C-7) | login-before-pay | `app_settings.guest_digital` | yêu cầu đăng nhập trước khi trả |
| Quote từng job (C-10) | bắt buộc trước khi tạo đơn in | `app_settings.print_quote_required` | "chờ xưởng báo giá" |
| Giỏ mixed (C-11) | **tách giao dịch theo kênh** | `app_settings.mixed_cart` | 2 nút thanh toán riêng |

> Không default nào được hiển thị như "chính sách đã chốt". Owner đổi setting là hành vi đổi theo,
> không phải sửa code. Nếu owner chốt khác default ⇒ chỉ đổi dữ liệu + 1 lần đọc lại.

---

## 2. Inventory: UI đã có nhưng **chưa chạy**

| # | Tính năng | Hiện trạng đo được | Quyết định |
|---|---|---|---|
| 1 | Thanh toán online (VNPAY) | nút disabled "Chưa kết nối cổng" (`CheckoutView`) | **Cắt khỏi MVP** — ẩn, giữ COD/VietQR thủ công |
| 2 | COD | có option, cần luật C-4 + gate in | **Giữ**, default tắt qua setting |
| 3 | Payout request (designer) | CTA disabled; `PAYOUT_TRANSACTIONS = []` (`mockData.ts:189`) | **Xây** ở F4 (ledger) |
| 4 | Doanh thu/available (designer) | KPI luôn `—` vì không truyền `availableBalance` | **Xây** ở F4 hoặc **ẩn** nếu chưa có ledger |
| 5 | NDA (admin) | cột `customer_profiles.nda_signed/nda_signed_at` **có** | **Nối** ở F5 (đọc/ghi thật) |
| 6 | KYC (admin) | bảng `kyc_records` **có** + modal | **Nối** ở F5 |
| 7 | RFQ lô lớn (admin) | **không có bảng** | **Cắt khỏi MVP** — ẩn tab, ghi "chưa có nguồn" |
| 8 | Đối soát (finance) | mục sidebar disabled | **Xây** ở F4 khi có ledger |
| 9 | Mã khuyến mãi (cart) | `PROMOTIONS_AVAILABLE = false`, không backend | **Cắt khỏi MVP** — ẩn ô |
| 10 | Google OAuth | `ENABLE_GOOGLE_OAUTH` off, thiếu credential | **Cắt khỏi MVP** — ẩn nút |
| 11 | Quên mật khẩu | chỉ notice, chưa có mail service | **Cắt khỏi MVP** — ẩn, ghi hỗ trợ qua hotline |
| 12 | Hoá đơn VAT | `InvoiceModal` có, dữ liệu từ `app_settings` | **Giữ** — cần xác minh in đủ MST/địa chỉ |
| 13 | Thông báo (chuông) | `NotificationBell` có | **Xác minh** nguồn dữ liệu; nếu chỉ đếm đơn thì ghi rõ |
| 14 | Lưu/yêu thích bản vẽ | nút "Lưu" ở Explore/PDP | **Xác minh**; nếu chỉ state thì ẩn hoặc thêm bảng |
| 15 | In lại đơn | đã có `reorderItems` truyền sang `/quote` | **Giữ** — cần test 1 lượt |
| 16 | QC / ghi chú admin | "chỉ trong phiên — chưa có cột DB" | **Xây** ở F3 (bảng/thêm cột) |
| 17 | Telemetry MES (nhiệt/tốc độ/lớp) | luôn `—` "Chưa có dữ liệu từ máy in" | **Cắt khỏi MVP** — ghi rõ "chưa tích hợp MES" |
| 18 | Tệp in cho xưởng | bucket/bảng **không tồn tại**, 0 producer | **Xây** ở F2 |
| 19 | Quote gia công theo job | chưa có bảng/RPC/UI | **Xây** ở F3 |
| 20 | Xưởng accept/decline/SLA | chưa có | **Xây** ở F3 |
| 21 | Onboarding xưởng | wizard 1.425 dòng + `Pending` + admin duyệt **đã có** | **Giữ** — chỉ thiếu accept/SLA |
| 22 | Guest mua file số | `finalize` + `claim_guest_order` **đã có**, ACL chỉ `authenticated` | **Chạy** theo default C-7 |
| 23 | Upload ảnh listing | policy + UI + test có; **object thật NOT RUN** | **Xác minh** ở F1 (1 ảnh thật) |
| 24 | Refund/revoke | DB + UI + local probe có; **production NOT RUN** | **Xác minh** ở F1 |

**Nguyên tắc cắt:** cắt = **ẩn khỏi UI + giữ route/DB** (không xoá code, không xoá bảng). Không để nút giả.

---

## 3. Phase F — feature-first (thứ tự bắt buộc)

| Phase | Nội dung | Writer | Exit criteria |
|---|---|---|---|
| **F0** | Nền an toàn: migration #15 (B-7/B-8/B-10), revoke grant `anon` trên `create_order_atomic`, `pricing_source` + reprice server (B-2) | security (draft→apply sau duyệt) + commerce | Forged price/0đ/paid bị từ chối; 1 đơn thật có snapshot đúng; `#14` không còn đường vòng |
| **F1** | **Digital journey** E2E: publish (ảnh thật) → mua → `/assets` → refund → revoke; B-4 designer đọc đơn | designer + commerce | 1 hành trình chạy trên DB thật, kể cả sau reload; designer B không đọc A |
| **F2** | **Print source**: bucket `print-files` + `order_print_files` + **producer verification** (thay vì 0 producer) + B-11 resolver + chặn 3→4 | security + workshop + commerce | Đơn in thiếu proof không vào nấc 3; lab được gán tải đúng tệp; đổi xưởng thì quyền cũ hết |
| **F3** | **Quote + fulfillment**: quote theo job (version/expiry/accept), xưởng accept/decline/lý do/SLA, dispatch, QC + ghi chú **có DB** | workshop + commerce + security | Buyer accept quote N mới trả tiền; xưởng từ chối có lý do; QC lưu bền |
| **F4** | **Money**: snapshot royalty theo `designer_id`, ledger nghĩa vụ, payout request + finance queue, sao kê designer | money + admin-ux | 1 đơn → đúng 3 khoản (platform/workshop/designer); refund tạo bút toán đảo; payout idempotent |
| **F5** | **Hoàn thiện tính năng còn lại**: NDA, KYC, invoice VAT, notifications, reorder, bookmark | admin-ux + designer | Mỗi tính năng: ghi DB + reload còn + 1 test quyền |
| **F6** | **Runtime proof + PO re-score**: JWT 4–5 vai trò, signed URL, object Storage, E2E 2 kênh | qa + evidence | Bảng `PROJECT_VERIFIED` cho từng dòng; PO score cập nhật |

Thứ tự cứng: **F0 → F1 → F2 → F3 → F4**. F5/F6 có thể chạy song song phần không đụng file.
Mỗi phase tối đa **3 source writer**, file rời nhau, 1 verifier độc lập.

---

## 4. Phase U — hallmark UI (sau khi F6 xong)

**Điều kiện vào:** feature freeze cho bề mặt đó; `npm run check` xanh; có screenshot 390/1440 baseline.

| Lát | Bề mặt | Được làm | Không được làm |
|---|---|---|---|
| **U0** | Nền: container/gutter, 4 trạng thái, `Money`, `DataTable` card fallback, `tokens.ts` khớp `index.css` | đổi layout/spacing/hierarchy | đổi palette, thêm font/dependency |
| **U1** | Storefront: Home, Explore, PDP, Personalize, Quote | bố cục, mật độ, CTA duy nhất | đổi route, đổi logic giá |
| **U2** | Transaction: Cart, Checkout, Success, Tracking, Orders, Assets | hierarchy, 1 stepper, 1 format tiền | đổi hợp đồng dữ liệu/payment |
| **U3** | Designer + Lab | bảng→card 390, hành động tách khỏi dữ liệu | đổi quyền/RLS |
| **U4** | Admin 16 route | header/table/modal thống nhất, enum→VI | thêm KPI không nguồn |

Mode: **A — redesign trong material v3** (giữ palette/typography/radius). Mode B (material mới) cần owner duyệt + cập nhật `index.css`, `DESIGN-LANGUAGE.md`, 2 script contrast, `tokens.ts`.
Mỗi lát: `/hallmark redesign <file>` + `sloplint --kept` PASS + gate 390/768/1440.

---

## 5. Cần owner chốt để không chặn F0/F3/F4

1. **Duyệt migration #15** (draft `docs/security/w2-15-permissions.draft.sql`) — nếu không, F0 dừng ở draft.
2. **Cho phép default-setting** ở §1 (royalty-in 10%, license 2 bậc, refund 24h, COD off, quote bắt buộc, mixed tách kênh).
3. **Cấp môi trường runtime** cho F6 (JWT 4–5 vai trò + object Storage).
4. Xác nhận **cắt MVP**: VNPAY, RFQ, promo, Google OAuth, quên mật khẩu, MES telemetry.

---

## 6. Rủi ro

1. **"Chạy" bị hiểu là "có màn hình"** — chống bằng §0 định nghĩa 4 điều + verifier độc lập.
2. **Default-setting thành quyết định ngầm** — mọi default phải hiện trên UI là "tạm", không viết như chính sách.
3. **F2 producer**: hiện **0 producer**; nếu không viết được verifier (checksum/version), kênh in phải tiếp tục đóng thay vì nới gate.
4. **F4 không thể "chạy" nếu chưa có ledger** — nếu owner không duyệt default royalty, chỉ làm phần đọc/không hiển thị số tiền.
5. **Hallmark muộn** nghĩa là UI hiện tại còn xấu trong lúc test — chấp nhận, vì test chức năng không phụ thuộc thẩm mỹ.
