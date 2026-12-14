<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=po-discovery -->
# VCUBE Marketplace Blueprint — hợp nhất 4 vai trò

> **Tài liệu hợp nhất** từ 7 file trong `docs/po/marketplace/` (12/11/2026).
> Các file gốc vẫn được giữ để tra cứu lịch sử; bản này là bản đọc một mạch.
> Base `bce9154` + working tree chưa commit. Không có migration/ghi DB trong quá trình soạn.
>
> **Mức bằng chứng:** `FACT` = source/DDL/policy deployed đọc được · `INFERENCE` = suy ra từ source ·
> `UNKNOWN/NOT RUN` = chưa có JWT/object/đơn fixture. Browser mock **không** phải runtime.

## 0. Đọc nhanh — 6 quyết định và 12 P0

### 0.1 Sáu quyết định PO chặn build

1. Designer hưởng **% trên bản in** hay chỉ trên file số?
2. Version file do ai tạo/duyệt; có cấm xoá product khi còn đơn active?
3. COD có được **bắt đầu in trước khi thu tiền**? Cho nhóm nào?
4. Ai xác nhận giao hàng (xưởng hay VCUBE), carrier/tracking lưu ở đâu?
5. Huỷ/hoàn trước in / sau in / sau giao: ai duyệt, hoàn bao nhiêu, ledger điều chỉnh thế nào?
6. License mặc định cho file số; có cấm dùng thương mại/bán lại?

### 0.2 P0 register (hợp nhất, đã bỏ trùng)

| ID | Vấn đề | Nguồn |
|---|---|---|
| P0-1 | Xưởng được gán PATCH thẳng `status_stage_index=3`; DB không có cổng tệp | SEC-DB; OBJECT-ACCESS |
| P0-2 | Anon INSERT `orders` tự đặt status/stage/assignment/payment | SEC-DB; OBJECT-ACCESS |
| P0-3 | Mọi role `lab` đọc toàn bộ `order_files`/`cad-files` + warranty xưởng khác | SEC-DB; audit A/C |
| P0-4 | Chưa có verifier/bucket `print-files` ⇒ không đơn physical nào vào in (fail-closed có chủ đích) | V1 docs; audit C |
| P0-5 | Draft Storage cho owner DELETE/overwrite file đang gắn đơn active | Draft policy |
| P0-6 | `finalize_digital_delivery` cấp file khi có item digital **hoặc** paid; RPC nhận `p_items` client ⇒ tự cấp quyền tải chưa trả tiền | SEC-DB §3b |
| P0-7 | Designer **không publish được**: không có đường gắn ảnh listing (wizard rỗng, admin editor không có ô ảnh, bucket ảnh admin-only) | Audit B |
| P0-8 | Bán file số dù chưa có `digital_assets`; paid vẫn 0 `order_files` | Audit B |
| P0-9 | `order_items.designer_id` luôn null; royalty theo **tên client gửi**; designer không đọc được đơn của mình | Audit B |
| P0-10 | UI hứa % royalty trên giá in nhưng công thức trả **0** cho dòng in | Audit B; MONEY |
| P0-11 | Quote CAD là ngõ cụt: khách không có màn xem/chấp nhận, không amount/expiry/order link | Audit B |
| P0-12 | Onboarding xưởng không chạy bằng UI: không signup xưởng, duyệt không gán `partner_id`/role | Audit C |
| P0-13 | Guest mua file số: UI hứa “đăng nhập bằng email”, policy/RPC chỉ khớp `user_id` ⇒ không đường mở quyền tải | Audit A |

> P0-4 và P0-5 là **blocker có chủ đích/thiết kế**, không phải sự cố production. P0-1/2/3/6 là policy
> **đang chạy** (deployed-policy-read), khai thác runtime **chưa chạy** (NOT RUN).

### 0.3 Mục lục

1. [Business rules](#1-business-rules)
2. [Hành trình 4 vai trò & service blueprint](#2-hành-trình-4-vai-trò--service-blueprint)
3. [Ma trận quyền truy cập](#3-ma-trận-quyền-truy-cập)
4. [Tiền & đối soát](#4-tiền--đối-soát)
5. [Admin IA](#5-admin-ia)
6. [UX findings](#6-ux-findings)
7. [Kế hoạch triển khai](#7-kế-hoạch-triển-khai)
8. [Câu hỏi PO & NOT RUN](#8-câu-hỏi-po--not-run)
9. [Cập nhật PO 12/11](#9-cập-nhật-po-1211)

> **Cách đánh số:** số mục bên trong mỗi phần (### 1, ### 2, …) giữ nguyên từ tài liệu gốc để
> không phá các tham chiếu `§2b`, `§3b`, ID finding (B01, S1, P0-6…). Dùng mục lục phần ở trên
> để nhảy giữa 8 phần.

| File gốc | Phần trong bản hợp nhất |
|---|---|
| `BUSINESS-RULES.md` | Phần 1 |
| `FOUR-ACTOR-JOURNEYS.md` | Phần 2 |
| `OBJECT-ACCESS-MATRIX.md` | Phần 3 |
| `MONEY-AND-SETTLEMENT.md` | Phần 4 |
| `ADMIN-IA-REVISION.md` | Phần 5 |
| `UX-FINDINGS.md` | Phần 6 |
| `PLAN.md` | Phần 7 |

---

## 1. Business rules

> Nguồn chi tiết: `docs/po/marketplace/BUSINESS-RULES.md` — Quy tắc sản phẩm, hai kênh bán, publish, version, giá, thanh toán, assign/SLA, QC, settlement, huỷ/hoàn, đa vai trò.

> Nguồn: brief PO 12/11/2026 + source tại `bce9154` (+ working tree chưa commit).
> Nhãn: **DECIDED** (PO đã chốt trong brief) · **CURRENT** (source đang làm) · **GAP** (source chưa có) · **NEED PO**.
> Không có runtime verification trong tài liệu này.

### 1. Hai kênh bán (DECIDED)

| Kênh | Khách mua | Tệp nguồn | Ai thực hiện | Ghi chú |
|---|---|---|---|---|
| Đặt in | Sản phẩm vật lý theo vật liệu/kích thước/màu, thời gian giao | Designer/VCUBE giữ; xưởng chỉ nhận bản cho job | Designer → VCUBE → xưởng → khách | Khách **không** mặc nhiên tải file |
| Mua file số | Quyền tải/dùng một version theo license | Khách có quyền sau khi thanh toán hợp lệ | Designer → VCUBE → khách | Entitlement riêng, không suy từ đơn in |
| Cả hai | Hai quyền lợi ghi tách trên order item và giá | Quyền tải số chỉ phát sinh nếu chọn & thanh toán kênh số | Cả hai nhánh | Một đơn có thể chứa cả hai |

- **CURRENT:** `Product.pricePhysical` / `priceDigital` > 0 quyết định kênh (`src/lib/productPublish.ts`); `CartItem.type` do view gán khi thêm giỏ; order item có `fulfillment: 'print' | 'digital'` trong `order_items` (draft/deployed RPC).
- **GAP:** UI/checkout chưa tách quyền lợi hai kênh trên cùng một đơn item rõ ràng; chưa có entitlement bảng riêng (dùng `order_files` sau paid).
- **NEED PO:** license cụ thể (cá nhân/thương mại, cấm bán lại) trước khi công bố.

### 2. Listing & publish (DECIDED + CURRENT)

- **DECIDED:** designer nộp file/quyền/ảnh/mô tả; admin duyệt trước khi public. Listiing nói rõ “Đặt in” và “Mua file”.
- **CURRENT:** `products.status` (`draft`, `under review`, `pending`, `published`) + `products.designer_id`; migration #13 cho designer tạo/sửa bản **chưa publish**; admin publish qua `saveProduct` (policy admin-all). `validateProductForPublish` chặn thiếu ảnh/giá/license.
- **GAP P0:** không có đường gắn ảnh cho listing designer (wizard `images: []`, admin edit không có ô ảnh, bucket ảnh admin-only) ⇒ gate publish ≥1 ảnh **không thể thoả** ⇒ designer không publish được. Admin editor cũng không thêm được mô tả/specs/ảnh.
- **GAP:** chưa có màn duyệt hàng chờ riêng; duyệt hiện “mù” (không xem file/asset/checksum).
- **GAP:** file nguồn in của catalog chưa được chỉ định (xem `V1-CATALOG-FILE-SOURCE-CONTRACT.md`).

### 3. Version & bất biến (DECIDED)

- **DECIDED:** order in phải tham chiếu **version đã chốt**; designer cập nhật listing không đổi file của đơn đang in; version mới không tự thay đơn cũ.
- **CURRENT:** `digital_assets` append-only nhưng không có version/active; `orders.items` snapshot mô tả hàng, `order_items` snapshot tiền; chưa có bảng version/`file_version` trong app (J2-02/J3-05).
- **GAP:** chưa có cột/khóa version trên order item; chưa có quy trình reprint/rollback version.
- **NEED PO/F:** ai được tạo version (designer hay admin), có cấm xoá product khi còn đơn active không.

### 4. Giá & snapshot (DECIDED + CURRENT)

- **DECIDED:** pricing V1: designer đề xuất phần quyền thiết kế; VCUBE quản rate card in/phí nền tảng/vận chuyển; xưởng chấp nhận rate khi nhận việc; **snapshot toàn bộ phần giá trên order**; nếu tổng đổi, khách phải chấp nhận lại.
- **CURRENT:** `orderMoney` tính `line_total`, `workshop_payout_amount`, `designer_payout_amount`, `platform_fee_amount`; `Order.money` là **read model dẫn xuất** từ cột snapshot trên `orders`/`order_items` khi map (không có cột jsonb `orders.money`). `orders.pricing_source` mặc định **`legacy`**; trigger #16 `fn_orders_digital_price` ghi `server` (toàn bộ dòng là tệp số và giá khớp `products.price_digital`) hoặc `mixed` (có dòng tệp số khớp giá + dòng kênh in); `fn_orders_insert_guard` chặn INSERT ở `paid`/`stage>0`.
- **GAP:** kênh **in** chưa bị ép giá máy chủ (đơn có dòng in ⇒ `legacy`; chỉ kênh tệp số được #16 kiểm giá); chưa có bảng rate card theo xưởng; chưa có re-quote khi tổng đổi. Giá dòng in vẫn do client khai tới khi có quote server (**F3**).
- **GAP nghiệp vụ lớn:** công thức hiện chỉ trả royalty designer cho dòng **file số**; dòng **in** không có phần designer (`orderMoney.ts` ~116-164). Trái mô hình “designer bán bản in” trong brief → **NEED PO** (designer hưởng % trên bản in hay chỉ phí thiết kế một lần?).

### 5. Thanh toán trước sản xuất (DECIDED thay COD cũ)

- **DECIDED:** V1 ưu tiên xác nhận thanh toán/đặt cọc đủ trước khi bắt đầu in; COD chỉ mở cho phân khúc có chính sách đảm bảo rủi ro; ảnh chuyển khoản tự khai **không** xác nhận đã thu.
- **CURRENT:** `orders.payment` snapshot + `payment_transactions`; `confirm_payment_atomic` chỉ admin/service, idempotent theo `transaction_id`; UI `confirmManualPayment` nhiều bước client-side.
- **GAP:** UI lab vẫn cho COD bắt đầu sản xuất (`productionRules.canStartProduction`) theo giả định cũ → phải đồng bộ với quyết định mới (NEED PO xác nhận chốt).

### 6. Giao việc & SLA (DECIDED + GAP)

- **DECIDED:** admin phân công theo năng lực/khu vực/khả dụng/SLA; xưởng **nhận hoặc từ chối** kèm lý do; từ chối có giao lại + ETA mới; chưa auto-assign khi dữ liệu xưởng chưa đủ.
- **CURRENT:** admin gán `orders.assigned_workshop_id`; xưởng chỉ thấy đơn được gán; **không có** cột/action accept/decline, không lưu lý do từ chối, không SLA/deadline.
- **GAP P1:** cần bảng `production_jobs` hoặc cột assignment status (offered/accepted/declined) + reason + SLA; hiện “Nhận việc” chỉ là tiến nấc 0→1.

### 7. QC / reprint / tranh chấp (DECIDED + GAP)

- **DECIDED:** QC checklist + ảnh + người/lúc; reprint tạo attempt và tiêu hao riêng; case owner/deadline/chứng cứ; ai chịu phí rõ.
- **CURRENT:** QC notes/ảnh chỉ trong RAM admin; lab chỉ đổi nấc; không có case/ticket thật (chatbot không tạo ticket).
- **GAP P1:** bảng `production_attempts`/`cases` + lưu trữ; nối warranty claim.

### 8. Settlement (DECIDED + GAP)

- **DECIDED:** hiển thị phần designer/xưởng/VCUBE trên từng item; phân biệt pending/available/paid; refund điều chỉnh ledger; payout thật phụ thuộc provider/quy trình owner; không hiện “đã trả” khi mới duyệt tay.
- **CURRENT:** `designer_payout_info` (bank/tax), `orders.designer_payout_status`/`workshop_payout_status` (unpaid/paid/partial), `designer_payout_amount`/`workshop_payout_amount`; **không có** ledger, không có available balance, không có payout request/approval, không provider.
- **GAP P0:** xem `MONEY-AND-SETTLEMENT.md`.

### 9. Hủy/hoàn (DECIDED + GAP)

- **DECIDED:** quy tắc khác nhau trước in / sau bắt đầu in / sau giao file số / sau giao thành phẩm; tiền và job điều chỉnh bằng sự kiện có audit.
- **CURRENT:** `status='cancelled'` có UI nhưng **không có writer** từ admin; không refund; không credit note.
- **GAP P1:** state machine + case + ledger điều chỉnh.

### 10. Đa vai trò & quyền (DECIDED + CURRENT)

- **DECIDED:** một user có thể giữ nhiều vai trò; quyền theo **actor × resource × action**, không chỉ một enum role; tổ chức xưởng có thể nhiều thành viên.
- **CURRENT:** `user_profiles.role` đơn trị (`admin/lab/designer/customer/workshop`), RLS dùng `current_app_role()`; menu ẩn theo role nhưng DB mới là cổng.
- **GAP:** chưa có bảng membership/roles phụ; admin không tách Ops/Catalog/Finance/Support.

### 11. Câu hỏi PO phải trả lời trước khi build

1. Designer hưởng % trên **bản in** hay chỉ trên file số?
2. Version do ai tạo/duyệt; có cấm xoá product khi còn đơn active?
3. COD còn được bắt đầu in trước thu tiền không, cho nhóm nào?
4. Ai xác nhận giao hàng (xưởng hay VCUBE) và carrier/tracking lưu ở đâu?
5. Hủy trước in/sau in/sau giao: ai duyệt, hoàn bao nhiêu, ledger điều chỉnh thế nào?
6. License mặc định cho file số; có cấm dùng thương mại/bán lại?
7. Có mở auto-assign khi nào; tiêu chí năng lực/SLA nào?

---

## 2. Hành trình 4 vai trò & service blueprint

> Nguồn chi tiết: `docs/po/marketplace/FOUR-ACTOR-JOURNEYS.md` — Blueprint 7 bước và 4 hành trình buyer/designer/workshop/admin, điểm bàn giao, failure modes.

> Mô hình 4 vai trò: **Buyer** (mua in hoặc file số) · **Designer** (đăng bán) ·
> **Workshop** (nhận job) · **Admin** (đội VCUBE điều phối/duyệt/đối soát/hỗ trợ).
> Nguồn: brief PO 12/11 + source `bce9154` (+ working tree chưa commit).
> Nhãn: **FACT** (source chứng minh) · **GAP** (source chưa có) · **UNKNOWN/NOT RUN** (chưa kiểm runtime).

### 1. Service blueprint 7 bước

| # | Ai kích hoạt | Điều kiện & dữ liệu chuyển tay | Ai nhận | Ngoại lệ & người xử lý | Hiện trạng |
|---:|---|---|---|---|---|
| 1 | Designer | File private, ảnh, metadata/đơn vị, license, version, kênh bán, giá đề xuất | Admin catalog | Thiếu file/quyền/chất lượng → yêu cầu sửa có lý do | **MỘT PHẦN**: wizard + `products.under review`; chưa có version/license đầy đủ (**GAP**) |
| 2 | Admin catalog | Duyệt listing; kênh in phải có file nguồn giao được xưởng + giá/sản xuất hợp lệ | Buyer | Sau publish phát hiện vi phạm/thiếu nguồn → ngừng nhận đơn mới, giữ đơn cũ | **MỘT PHẦN**: `saveProduct` + guard publish; **chưa có nguồn in catalog** (`V1-CATALOG-FILE-SOURCE-CONTRACT.md` P0) |
| 3 | Buyer | Chọn in/file số, vật liệu/màu/kích thước/số lượng/khu vực; snapshot giá + version | Hệ thống/Ops | Giá đổi, thiếu năng lực, payment fail → giữ draft, giải thích | **MỘT PHẦN**: checkout tạo order + snapshot; chưa tách quyền lợi 2 kênh; giá chỉ ép cho tệp số (`server`/`mixed`), kênh in còn `legacy` (F3) |
| 4A | Xác nhận tiền | Buyer entitlement theo license/order item/version | Buyer | Link hết hạn → cấp lại sau kiểm quyền; refund/dispute | **MỘT PHẦN**: `confirm_payment_atomic` + `order_files`; chưa có entitlement/license rõ, URL ký chưa có |
| 4B | Xác nhận tiền/cọc | Job scope, trả xưởng, file/version riêng, deadline, khu vực, quyền | Admin phân xưởng → xưởng nhận | Xưởng từ chối/quá tải → giao lại + ETA | **THIẾU**: admin gán được; xưởng **không có accept/decline**; không SLA |
| 5 | Workshop | Nhận job, tải file theo quyền, cập nhật in/QC, chứng cứ | Admin/khách theo dõi | File/in lỗi/reprint → case, ai chịu phí, ETA mới | **MỘT PHẦN**: queue + 8 nấc + cổng tệp fail-closed; chưa file access thật, QC không lưu |
| 6 | Workshop hoặc VCUBE | Bàn giao, carrier, tracking có nguồn | Buyer/CSKH | Trễ/mất/hỏng → ticket order/job | **GAP**: không writer carrier/tracking; không ticket |
| 7 | Sự kiện tiền + hoàn tất | Tiền khách, royalty, chi phí xưởng, phí VCUBE, refund/điều chỉnh | Designer/xưởng/finance | Refund sau payout → ledger điều chỉnh | **GAP**: chỉ cờ `payout_status`, không ledger |

### 2. Bốn hành trình

#### J1 — Buyer đặt in mẫu
`Explore/PDP → Personalize (vật liệu/màu/kích thước) → Quote/giá → Cart → Checkout → Payment → Admin assign → Workshop accept → file/version → in/QC → giao → hoàn tất`
- **FACT:** PDP/Personalize/Quote/Cart/Checkout tồn tại; order snapshot items + money; admin Kanban/dispatcher; lab queue + gate.
- **GAP/P0:** catalog chưa có file in nguồn; checkout không kiểm eligibility; xưởng không accept/decline; không carrier/tracking; gate in fail-closed vì thiếu verifier.
- **Điểm gãy:** listing bị gỡ sau đặt; xưởng từ chối; payment fail; file thiếu/hỏng; QC fail.
- **NOT RUN:** một đơn thật đi xuyên 4 bên; RLS/Storage.

#### J2 — Buyer mua file số
`PDP chọn Mua file → Checkout (digital) → paid → entitlement/order_files → tải theo license → refund/dispute`
- **FACT:** `fulfillment='digital'`, `order_files`, `finalize_digital_delivery` deployed, royalty designer cho dòng số.
- **GAP/P0:** chưa có license/version/entitlement rõ; link tải/signed URL chưa có; buyer policy `order_files` đúng nhưng lab đọc quá rộng (P0-3).
- **Điểm gãy:** guest F5/đổi thiết bị; URL hết hạn; refund sau tải; file đổi sau bán.

#### J3 — Designer đăng mẫu kiếm tiền
`Đăng ký → tạo listing → upload file/ảnh → chọn kênh/giá → gửi duyệt → admin duyệt → published → có đơn → earnings/payout → version/gỡ`
- **FACT:** wizard/models/requests/payouts; `products.designer_id`; designer chỉ sửa bản chưa publish; admin publish.
- **GAP/P1:** admin editor thiếu ảnh/mô tả; chưa version/active asset; design-in royalty = 0; payout không có số dư; chưa có luồng gỡ/vi phạm.
- **Điểm gãy:** upload hỏng để lại asset mồ côi; product bị gỡ khi có đơn; ảnh khác file.

#### J4 — Xưởng đăng ký nhận việc
`Đăng ký hồ sơ → admin duyệt → nhận đề nghị job → accept/decline → tải file đúng version → sản xuất/QC → giao → đối soát`
- **FACT:** workshop profile/máy/vật liệu/kho/queue; admin gán `assigned_workshop_id`; xưởng thấy đơn được gán.
- **GAP/P0:** không accept/decline; file access chưa có (P0-3); inventory trừ lặp; không SLA/QC bền; không settlement.
- **Điểm gãy:** từ chối/quá tải; thiếu vật tư; file xưởng khác; reprint; chậm giao.

### 3. Điểm bàn giao xuyên vai trò cần chốt

| Điểm | Câu hỏi | Trạng thái |
|---|---|---|
| File version | Ai tạo/duyệt; order giữ version nào; đổi xưởng có đổi version? | **NEED PO/F** |
| Accept/decline | Xưởng từ chối thế nào; ai giao lại; ETA ai cập nhật? | **GAP P1** |
| Tiền trước in | COD còn được in trước thu? cọc bao nhiêu? | **NEED PO** |
| Giao hàng | Xưởng hay VCUBE giao; tracking lưu đâu? | **NEED PO** |
| QC/reprint | Tiêu chí, ai chịu phí, case owner? | **GAP P1** |
| Settlement | Designer hưởng phần in? kỳ chi? | **NEED PO** |
| Quyền xem file | Lab chỉ đơn được gán; buyer chỉ file đã mua | **P0-3 hiện quá rộng** |

### 4. Mức bằng chứng

- **FACT:** đọc source + policy deployed (SEC-DB) trong repo.
- **UNKNOWN/NOT RUN:** chưa có JWT 4 vai trò, chưa có object Storage, chưa có một đơn fixture xuyên 4 bên.
- Browser mock chỉ chứng minh UI; không chứng minh DB/RLS/Storage.

---

## 3. Ma trận quyền truy cập

> Nguồn chi tiết: `docs/po/marketplace/OBJECT-ACCESS-MATRIX.md` — 6 role × 9 tài nguyên, đối chiếu policy deployed và khoảng trống P0.

> Nguồn quyền hiện tại: **policy deployed đọc bằng SELECT-only** (`docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md`)
> + source service/UI. Không có RUNTIME negative test trong tài liệu này.
> Ký hiệu: **R** đọc · **W** ghi · **D** xoá/tải · **—** không · **△** có nhưng quá rộng/chưa đủ.

### 1. Ma trận đích (từ brief PO)

| Tài nguyên | Buyer | Designer | Lab được gán | Lab khác | Admin | Anon |
|---|---|---|---|---|---|---|
| Ảnh/preview listing public | R | R/W bản mình | R khi cần | R | R/W duyệt/ẩn | R (published) |
| Source file gốc chưa bán | — | R/W bản mình | — | — | △ role kiểm duyệt hữu hạn | — |
| File số đã mua | D theo license/order item | R bản mình | — | — | △ support có kiểm quyền | — |
| File sản xuất trong job | — (chỉ mua bản in) | R theo contract | R đúng job/version | — | △ ops theo policy + log | — |
| Đơn của mình | R | R phần liên quan | R đơn được gán | — | R theo phạm vi | — |
| Địa chỉ/SĐT khách | R bản mình | △ phần cần xử lý | △ trường cần sản xuất/giao | — | △ ops/support đúng phạm vi | — |
| Tiền/đối soát | R phần mình trả/hoàn | R phần mình | R phần xưởng | — | R/W finance + audit | — |
| Job/sản xuất | R trạng thái | R trạng thái | R/W job được gán | — | R/W điều phối | — |
| Audit/case | R case mình | R case mình | R case job mình | — | R/W theo quyền | — |

### 2. Hiện trạng policy deployed (đối chiếu)

| Tài nguyên / hành động | Policy deployed | Đánh giá |
|---|---|---|
| `orders` SELECT | owner (`user_id`/email) **hoặc** workshop `assigned_workshop_id = current_workshop_partner_id()` **hoặc** admin | Đúng hướng; workshop thấy đơn được gán |
| `orders` INSERT | `vcube_orders_guest_insert`: chỉ token ≥12, email, items not null, user_id null/self | **P0**: không chặn `status/stage/assigned_workshop_id/items/payment` |
| `orders` UPDATE | workshop assigned (mọi cột trong allowlist `status/stage/layer/updated_at`); admin all | **P0**: lab PATCH thẳng nấc 3 |
| `order_files` SELECT | `is_admin_or_lab() OR owner` | **P0-3**: **mọi** lab đọc toàn bộ file số |
| `order_files` INSERT/UPDATE | `is_admin_or_lab()` | Lab ghi metadata file số — quá rộng |
| `order_files` DELETE | admin | Ổn |
| `digital_assets` | admin all; designer chỉ `designer_id = auth.uid()` | Đúng; buyer **không** đọc trực tiếp |
| `products` | public read published; designer own (draft/under review/pending); admin all | Đúng hướng; publish do admin |
| `storage cad-files` SELECT | `order_files` owner **hoặc** `is_admin_or_lab()`; buyer theo `orders.items LIKE name`; owner prefix `cad/<uid>`/`digital/<uid>` | **P0-3**: lab đọc mọi object gắn order_files; buyer dùng LIKE thô |
| `storage cad-files` INSERT | owner prefix `cad/<uid>`; admin all | Chưa tách “file in” khỏi “file bán” |
| `storage print-files` | **chưa tồn tại** | Draft riêng chưa áp |
| `get_my_order_files` RPC | `is_admin_or_lab() OR owner` | Cùng lỗi P0-3 |
| `finalize_digital_delivery` | security definer, **cấp file khi `payment_status='paid'` HOẶC có item digital** | **P0-6**: user tự tạo đơn digital 0đ rồi tự cấp quyền tải; xem SEC-DB §3b |
| `get_my_order_files` | `is_admin_or_lab() OR owner` | P0-3: lab đọc mọi file |
| `confirm_payment_atomic` | chỉ admin/service_role | Đúng |
| `create_order_atomic` | anon EXECUTE, ép stage 0/status/token/assignment | Đúng, nhưng INSERT trực tiếp vẫn mở |
| `designer_payout_info` | owner + admin (4 policy) | Chưa có payout thật |
| `workshop_*` (máy/vật liệu/log) | xưởng sở hữu theo `user_id`/`partner_id` | Đúng hướng; admin đọc rộng |

### 3. Khoảng trống cần đóng (theo thứ tự)

1. **P0-3**: bỏ `lab` khỏi `order_files` + `cad-files` read; scope lab theo `order_print_files` + `assigned_workshop_id`; siết `get_my_order_files`/`finalize_digital_delivery`.
2. **P0-1/P0-2**: DB-level gate cho nấc in + chặn INSERT tự đặt trạng thái (draft đã có).
3. **File in tách khỏi file bán**: bucket `print-files` + bảng `order_print_files` (draft đã có).
4. **Buyer entitlement** đúng license/version: chỉ buyer + order item digital + paid; link ngắn hạn lấy qua RPC/Edge, không lưu URL.
5. **PII**: lab chỉ thấy trường cần sản xuất; admin theo role Ops/Support; không select toàn bộ địa chỉ cho mọi lab.
6. **Payout/settlement**: quyền finance tách khỏi admin chung; audit actor/time/before/after.
7. **Đa vai trò**: nếu một user vừa designer vừa buyer, policy phải theo resource + ownership, không chỉ `user_profiles.role`.

### 4. Ghi chú

- `is_admin_or_lab()` là nguồn của P0-3; sửa policy phải sửa **cả** bảng, storage và RPC definer.
- Không có policy anon cho `order_files`/`products` (products chỉ published read).
- `orders` grant thô của anon gồm INSERT/UPDATE/DELETE/SELECT; RLS mới là cổng — cần revoke INSERT sau khi chuyển checkout sang RPC.
- Ma trận này là **đích thiết kế**; chưa áp DB, chưa chạy negative test. Xem `V1-NEGATIVE-TEST-PLAN.md`.

---

## 4. Tiền & đối soát

> Nguồn chi tiết: `docs/po/marketplace/MONEY-AND-SETTLEMENT.md` — Hiện trạng tiền, công thức, phát hiện royalty kênh in, mô hình ledger đích.

> Source: `src/backend/services/orderMoney.ts`, `orderService.ts`, `src/types/orderRecords.ts`,
> migration `20260901_baseline_schema.sql`, policy deployed (SEC-DB audit).
> Không có giao dịch thật/đối soát runtime trong tài liệu này.

### 1. Hiện trạng dữ liệu tiền

| Nơi lưu | Trường | Ý nghĩa hiện tại |
|---|---|---|
| `orders` | `total_amount`, `shipping_fee`, `subtotal_amount`, `vat_amount`, `vat_percent_snapshot` | Tổng khách trả + VAT tách |
| `orders` | `platform_fee_percent_snapshot`, `platform_fixed_fee_snapshot`, `platform_fee_amount` | Phí nền tảng (tính từ `order_items`) |
| `orders` | `workshop_payout_amount/status/paid_at/paid_by` | Phần xưởng + trạng thái chi |
| `orders` | `designer_payout_amount/status/paid_at/paid_by` | Phần designer + trạng thái chi |
| `order_items` | `seller_type`, `fulfillment`, `unit_price`, `line_total`, `workshop_commission_percent_snapshot`, `royalty_percent_snapshot`, `workshop_payout_amount`, `designer_payout_amount`, `platform_fee_amount` | Snapshot tiền từng dòng |
| `Order.money` (read model) | `OrderMoneySnapshot` | Dẫn xuất từ cột `orders`/`order_items` khi map; **không** có cột jsonb trong DB |
| `payment_transactions` | `transaction_id` UNIQUE, `amount`, `gateway`, `payload`, `status` | Giao dịch thu tiền |
| `designer_payout_info` | bank/tax (1-1 designer) | Thông tin nhận tiền, **không phải số dư** |

### 2. Công thức hiện tại (`computeOrderMoney`)

- **Dòng in:** `platform_fee_amount = line_total × workshopCommissionPercent`; `workshop_payout_amount = line_total − platform_fee`; **`designer_payout_amount = null`** (comment: “chỉ royalty cho file số”).
- **Dòng file số:** `designer_payout_amount = line_total × royalty%`; `platform_fee_amount = line_total × marketplaceFee%`; `workshop_payout_amount = null`.
- `shipping_fee` cộng vào payout xưởng khi đơn có dòng in.
- Thiếu cấu hình (commission/royalty/marketplace fee) ⇒ trường `null` + `missing` list, **không bịa 0**.

#### Hệ quả nghiệp vụ (P0)

Brief PO nói designer bán **cả bản in** và nhận phần quyền thiết kế. Source hiện **không trả designer đồng nào cho dòng in** — chỉ trả cho file số. Nếu giữ nguyên, mô hình “designer → VCUBE → xưởng → khách” không có thu nhập cho designer ở kênh in.
→ **NEED PO** trước khi build settlement: designer hưởng % trên giá in, phí thiết kế cố định/item, hay chỉ hưởng kênh file số?

### 3. Luồng thu tiền hiện tại

1. Checkout tính tiền client-side, lưu `orders` + `order_items` + snapshot; trigger #16 đặt `pricing_source` = `server`/`mixed` khi các dòng tệp số khớp giá máy chủ, còn `legacy` cho đơn kênh in/thiếu dữ liệu (F3).
2. Admin xác nhận thủ công (`OrderService.confirmManualPayment`, 4 bước client-side; RPC `confirm_payment_atomic` đã deploy, chỉ admin/service, idempotent theo `transaction_id`).
3. `payment_status='paid'`, `payment.isPaid=true`, stage `max(cur,1)`; nếu có dòng digital ⇒ `finalize_digital_delivery` tạo `order_files` idempotent.
4. Payout chỉ là **trạng thái** trên `orders` (`unpaid/paid/partial`) — không có giao dịch chi, không có kỳ đối soát.

### 4. Phân biệt nghĩa tiền (đích)

| Khái niệm | Định nghĩa | Hiện có? |
|---|---|---|
| Đã thu | Tiền khách đã thanh toán hợp lệ, gắn giao dịch | Một phần (`payment_status`, `payment_transactions`) |
| Phải trả designer | Nghĩa vụ phát sinh khi item được bán/hoàn tất theo policy | Có số `designer_payout_amount` nhưng **chỉ file số** |
| Phải trả xưởng | Phần xưởng theo job (gồm ship nếu thỏa thuận) | Có số, chưa có ledger |
| Phí VCUBE | Phần nền tảng giữ lại | Có số `platform_fee_amount` |
| Khả dụng | Đã trừ pending/refund, được rút | **Không có** |
| Đã chi | Có giao dịch chi + chứng từ | **Không có** (chỉ cờ `paid`) |
| Hoàn/điều chỉnh | Credit note/refund làm giảm nghĩa vụ | **Không có** |

### 5. Mô hình đích đề xuất (conceptual, chưa phải schema)

1. **`money_events`/ledger** (append-only): `id`, `order_id`, `order_item_id`, `party` (`customer|designer|workshop|platform`), `kind` (`charge|refund|payout_accrual|payout|adjustment|fee`), `amount`, `status` (`pending|posted|void`), `idempotency_key UNIQUE`, `created_by`, `created_at`, `ref`.
2. **Settlement period:** kỳ đối soát, tổng hợp theo party; trạng thái `draft|approved|paid`; chứng từ.
3. **Payout request:** designer/xưởng yêu cầu ≤ available; admin finance duyệt; provider thực chi (nếu có).
4. **Refund/cancel:** tạo event điều chỉnh, không sửa dòng lịch sử; đơn cancelled không cộng doanh thu.
5. **Định nghĩa KPI:** “tiền đã thu” chỉ từ `payment_transactions status=paid`; “doanh thu” tách khỏi “đã thu”; COD còn phải thu để riêng; refund trừ đúng item.

### 6. Gap P0/P1

| ID | Gap | Impact |
|---|---|---|
| M-01 | Dòng in không có thu nhập designer | Không đúng lời hứa 4 vai trò; designer không muốn bán bản in |
| M-02 | Không có ledger/idempotency chi tiền | Nguy cơ trả 2 lần/không đối soát được; retry |
| M-03 | `payout_status='paid'` không có giao dịch/chứng từ | UI có thể báo “đã trả” sai |
| M-04 | Không có refund/cancel writer | Không xử lý được ngoại lệ |
| M-05 | Không có available/pending | Designer/xưởng không biết rút được bao nhiêu |
| M-06 | Kênh **in** chưa bị ép giá máy chủ (`pricing_source='legacy'` cho đơn có dòng in; chỉ kênh tệp số được #16 kiểm giá) | Giá dòng in vẫn do client khai tới khi có quote server (F3) |
| M-07 | VAT/hoá đơn chưa có chứng từ | Legal/finance chưa đối soát được |

### 7. Câu hỏi PO/Finance

1. Designer hưởng phần nào trên **dòng in**?
2. Tỷ lệ platform fee cho in và cho file số có tách không?
3. Ai giữ tiền ship; xưởng hay VCUBE giao?
4. Kỳ settlement (tuần/tháng), ngưỡng rút tối thiểu?
5. Refund trước/sau payout: điều chỉnh kỳ sau hay thu hồi?
6. Đơn COD: khi nào ghi “đã thu”, ai đối soát?
7. Provider payout/e-invoice nào được duyệt?

---

## 5. Admin IA

> Nguồn chi tiết: `docs/po/marketplace/ADMIN-IA-REVISION.md` — 17 mục/7 nhóm hiện tại → 4 hàng đợi + 1 khu quản trị, canonical route, quick wins.

> Source: `src/frontend/components/admin/AdminSidebar.tsx`, `src/frontend/views/AdminDashboardView.tsx`,
> các panel trong `src/frontend/components/admin/**` tại `bce9154` (+ working tree chưa commit).
> Chưa chạy browser với dữ liệu thật; mọi kết luận là source/UI mock.

### 1. Hiện trạng (FACT)

- **17 mục nav / 7 nhóm** (`AdminSidebar.tsx`):
  Tổng quan · Xưởng in & Thiết bị (2) · Nhà thiết kế (1) · Khách hàng (1) ·
  Danh mục & Định giá (4) · Vận hành sản xuất (3) · Cửa hàng & Hệ thống (5).
- **5 route alias** (`AdminDashboardView.validSections`): `group0-overview`, `workshops`,
  `customers`, `pricing-engine`/`pricing-setup`/`cost-rules` → cùng panel, khác sub-tab.
- **`/admin/queue` và `/admin/orders` dùng chung `Group5ProductionPanel`** (prop `section` chỉ đổi tab mặc định Kanban/Dispatcher).
- Breadcrumb dùng **map riêng** (`sectionBreadcrumbs`) với nhãn nhóm khác sidebar (ví dụ
  “CỬA HÀNG & HỆ THỐNG” viết hoa, “Xưởng in & Thiết bị” vs tiêu đề dài) ⇒ hai nguồn nhãn.
- Toàn bộ admin dùng **một role `admin`** qua `RoleGuard`; không có Ops/Catalog/Finance/Support.
- Dashboard (`Group0OverviewPanel`) tính “doanh thu” bằng `sum(order.payment.total)` cho **mọi đơn trong kỳ**, không lọc `cancelled/unpaid` (`Group0OverviewPanel.tsx:78-84`).
- Audit log chỉ đọc `setting_audit` (`AdminAuditLogPanel.tsx:23`), không có audit order/product/payment/publish/payout.

### 2. Vấn đề IA hiện tại

| ID | Vấn đề | Ảnh hưởng |
|---|---|---|
| IA-01 | Menu theo **đối tượng dữ liệu** (máy, vật liệu, sản phẩm) không theo **việc cần làm** | Người vận hành phải nhớ 17 mục mới xử lý 1 đơn |
| IA-02 | `/admin/queue` vs `/admin/orders` trùng panel, không rõ canonical | Deep-link/filter mơ hồ, badge lệch |
| IA-03 | “Kho vật liệu” (catalog) và kho xưởng; “Đội máy in” (`printer_fleet`) và máy xưởng | Dễ sửa sai nguồn, số liệu không khớp |
| IA-04 | Dashboard là số liệu, không phải hàng đợi; doanh thu gộp đơn huỷ/chưa thu | KPI sai, không dẫn tới hành động |
| IA-05 | Không có màn “chờ duyệt” tập trung (designer/product/payout/catalog) | Bỏ sót việc, không có tuổi backlog/owner |
| IA-06 | Không có case/support/ticket; chat không tạo ticket | Ngoại lệ không có nơi xử lý |
| IA-07 | Một role admin; menu ẩn không phải cổng DB | Không tách nhiệm vụ; rủi ro thao tác tiền/publish |
| IA-08 | Product editor tạo mới chỉ 1 ảnh, `description=''`, specs rỗng (`AdminProductsPanel.tsx` ~145-200) | Admin không cứu được listing thiếu nội dung để publish |

### 3. IA đích — 4 hàng đợi + 1 khu quản trị

| Khu vực | Người phụ trách | Câu hỏi màn hình trả lời | Nguồn hiện có |
|---|---|---|---|
| **1. Đơn & khách** | Ops + CSKH | Đơn nào chờ tiền/file/xưởng/QC/giao/hỗ trợ; next action & owner? | `Group5ProductionPanel`, `Group3CustomersPanel` |
| **2. Designer & sản phẩm** | Catalog | Ai chờ xác minh; mẫu nào cần sửa/duyệt/gỡ; kênh in/file nào bán được? | `Group2DesignersPanel`, `AdminProductsPanel` |
| **3. Xưởng & sản xuất** | Partner ops | Xưởng nào chờ duyệt/quá tải/tạm dừng; job nào cần chuyển? | `Group1WorkshopsPanel`, `Group5ProductionPanel` |
| **4. Tiền & đối soát** | Finance | Đã thu/chưa thu; nghĩa vụ designer/xưởng; refund/payout chờ? | Chưa có panel; dữ liệu ở `orders`/`order_items` |
| **5. Nội dung & quản trị** | Marketing + owner | Storefront/SEO/pricing/settings/audit/permissions | `AdminStorefrontPanel`, `AdminSeoPanel`, `PricingConfigPanel`, `AdminSettingsPanel`, `AdminAuditLogPanel` |

#### Nav đích (giữ deep link cũ)

- Giữ route cũ `/admin/:section`; thêm nhóm hiển thị theo 5 khu, **map alias về canonical**:
  - `orders` + `queue` → canonical **`/admin/orders`** (Kanban/Dispatcher là view/filter trong URL, ví dụ `?view=kanban`), hoặc giữ 2 route nhưng cùng một tab id.
  - `partners` + `machines` + `workshops` → canonical **`/admin/partners`**, máy là sub-tab.
  - `customers` → `users`; `pricing-engine|pricing-setup|cost-rules` → `pricing`.
- Một nguồn nhãn duy nhất cho sidebar + breadcrumb (dùng `buildAdminNavGroups`).
- Menu hiển thị theo role nội bộ (Ops/Catalog/Partner/Finance/Support) **chỉ là UI**; DB/RPC là cổng.

### 4. Dashboard V1 — 4 queue + 6 chỉ số có định nghĩa

| Khối | Nội dung | CTA |
|---|---|---|
| Đơn chờ xử lý | chờ tiền, thiếu hồ sơ in, chờ phân xưởng, xưởng chưa nhận, quá hạn, khiếu nại | mở đơn/job |
| Designer/catalog chờ duyệt | hồ sơ, listing, version, báo vi phạm | mở hồ sơ |
| Xưởng/công suất | chờ duyệt, đang in, quá tải, từ chối, QC lỗi | mở xưởng/job |
| Tiền/đối soát | đã thu, phải trả designer, phải trả xưởng, phí VCUBE, refund chờ | mở kỳ đối soát |
| 6 chỉ số | đơn mới, đơn trễ, tỷ lệ từ chối xưởng, reprint, tiền đã thu, nghĩa vụ phải trả | mỗi số có công thức + kỳ |

- **Bỏ “doanh thu” hiện tại** khỏi vị trí KPI chính cho tới khi có định nghĩa (đơn huỷ/chưa thu không được cộng).
- Mỗi item có: mã, tuổi backlog, ưu tiên, owner, CTA tới hồ sơ gốc.

### 5. Quick wins không cần DB (làm ngay)

1. Hợp nhất nhãn sidebar/breadcrumb; canonicalize `queue|orders`, `partners|machines`, `customers|users`.
2. Dashboard: thay “doanh thu” bằng 4 queue đếm được từ dữ liệu hiện có (chờ tiền, thiếu hồ sơ in, chưa gán xưởng, quá hạn) + link tới filter.
3. Nhãn nguồn dữ liệu: “Kho catalog” vs “Kho xưởng”, “Máy in nền tảng” vs “Máy xưởng”.
4. Product editor: thêm ảnh thứ 2+, mô tả, specs, license, lý do publish (source-only).
5. Audit: ghi thêm order status/payment/publish/payout (cần schema audit chung — có thể trì hoãn).
6. Mobile 390/768: bảng dispatcher → card; Kanban đã 1 cột; đo lại toàn admin.

### 6. Lộ trình

| Vòng | Việc | Điều kiện |
|---|---|---|
| A0 (ngay) | IA/nhãn/canonical + dashboard queue + product editor media | source-only, browser mock 390/768/1440 |
| A1 | Audit actor/time/before/after cho publish/payment/order | cần bảng audit chung + RPC |
| A2 | Role nội bộ Ops/Catalog/Finance/Support | cần schema role phụ + RLS; không chỉ ẩn menu |
| A3 | Case/support + SLA + settlement panel | cần contract tiền/job (MONEY doc) |
| A4 | CMS section/version, reports/export | sau A1/A2, dữ liệu thật |

### 7. Acceptance cho A0

- 390/768/1440: mỗi khu có **một** đường vào rõ, không deep-link chết; alias redirect/canonical.
- Dashboard: 4 queue đếm đúng từ `orders/products/workshops` hiện có; số 0 hiển thị `0`, thiếu dữ liệu hiển thị `—`; CTA mở đúng filter/đơn.
- Không còn nhãn “doanh thu” chưa định nghĩa; không cộng đơn huỷ/chưa thu.
- Product editor tạo/sửa được ≥2 ảnh, mô tả, specs; publish vẫn qua guard.
- Browser mock 0 pageerror/tràn; không thay đổi DB/migration.

---

## 6. UX findings

> Nguồn chi tiết: `docs/po/marketplace/UX-FINDINGS.md` — Finding admin + audit Buyer/Workshop/Designer, mức P0/P1/P2.

> Mức bằng chứng: **FACT** = source/route/component; **MOCK** = browser mock đã chạy (390/768/1440);
> **NOT RUN** = chưa đo với dữ liệu/role thật. Không dùng mock làm bằng chứng DB/RLS.

### 1. Admin — cấu trúc & điều hướng

| ID | Mức | Finding | Bằng chứng | Đề xuất |
|---|---|---|---|---|
| UX-A01 | P1 | 17 mục/7 nhóm theo đối tượng dữ liệu, không theo việc cần làm; nhãn dài (“Mạng Lưới Xưởng In MES”, “Công Thức Giá Inkiri v3.4”) | `AdminSidebar.tsx` | Nhóm lại theo 5 khu ở `ADMIN-IA-REVISION.md`; giữ deep link |
| UX-A02 | P2 | Sidebar và breadcrumb dùng 2 map nhãn khác nhau | `AdminDashboardView.sectionBreadcrumbs` | Một nguồn `buildAdminNavGroups` cho cả hai |
| UX-A03 | P2 | `/admin/queue` và `/admin/orders` mở cùng panel, không rõ canonical | `productionTab('queue'/'orders')` | Canonical `/admin/orders`, view/filter qua URL |
| UX-A04 | P2 | Alias `pricing-engine/setup/cost-rules` đều mở `formula` | `validSections` + `initialSubTab` | Alias redirect về canonical hoặc mở đúng sub-tab |
| UX-A05 | P1 | Dashboard “doanh thu” cộng mọi `payment.total` trong kỳ, không lọc cancelled/unpaid | `Group0OverviewPanel.tsx:78-90` | Đổi thành 4 queue việc; chỉ hiện “đã thu” khi có `payment_transactions paid` |

### 2. Admin — nội dung & thao tác

| ID | Mức | Finding | Bằng chứng | Đề xuất |
|---|---|---|---|---|
| UX-A06 | P1 | Product editor tạo mới chỉ nhận **1 ảnh**, `description=''`, specs rỗng; không sửa được nội dung listing thiếu | `AdminProductsPanel.tsx:145-200` | Form đầy đủ: nhiều ảnh, mô tả, specs, license, preview |
| UX-A07 | P1 | Audit log chỉ có `setting_audit`; không thấy publish/payment/order/assign/payout | `AdminAuditLogPanel.tsx:23` | Audit chung actor/time/before/after cho hành động nhạy cảm |
| UX-A08 | P2 | Storefront save theo patch (same-session đã sửa), nhưng 2 admin cùng row vẫn có thể lost update | `AdminStorefrontPanel` | Version check/optimistic lock; hiện “Chưa lưu” rõ |
| UX-A09 | P2 | “Kho vật liệu” (catalog) và kho xưởng; “Đội máy in” (`printer_fleet`) và máy xưởng không được ghi nguồn | `WarehouseInventoryPanel`, `Group1WorkshopsPanel` | Nhãn “Nguồn: catalog nền tảng / xưởng X” + link chéo |
| UX-A10 | P2 | Dispatcher và Kanban đã hiện lý do khoá tệp in; admin **chi tiết đơn** vẫn chỉ có payment | `Group5ProductionPanel` (card), `AdminOrderDetailPanel` | Thêm khối “Điều kiện sản xuất” vào panel chi tiết |
| UX-A11 | P2 | Chưa có màn “chờ duyệt” tập trung (designer/listing/payout/catalog) | — | Queue + filter + badge tuổi backlog |
| UX-A12 | P2 | Mobile admin chưa có bằng chứng 390/768 cho toàn bộ panel; bảng dispatcher/pricing có thể tràn | **NOT RUN** | Đo 17 màn × 3 viewport; card/scroll cho bảng rộng |

### 3. Cross-actor UI (đã có / còn thiếu)

| ID | Mức | Finding | Bằng chứng | Đề xuất |
|---|---|---|---|---|
| UX-X01 | P1 | Lab queue mobile đã card, lọc “Thiếu hồ sơ (n)”, lý do khoá inline; admin dispatcher hiện hồ sơ tệp in | `QueueTab`, `QueueMobileCards`, `Group5ProductionPanel` (MOCK 390/768/1440) | Giữ; đo lại khi có dữ liệu thật |
| UX-X02 | P1 | Phiếu việc hiện “Tham chiếu tệp (chưa xác minh)” nhưng **không tải được** (chưa verifier) | `PrintJobDetail.tsx` | Khi V1a có signed URL: nút tải + trạng thái hết hạn |
| UX-X03 | P1 | Designer brief drawer `<xl` đã sửa (chat 768: 110→398px); D-08 giá giữ đúng | `DesignerRequestsTab`, `DesignerProjectBrief` (MOCK) | Giữ; thêm luồng gửi file/version khi có contract |
| UX-X04 | P2 | Buyer chưa thấy “Đặt in” vs “Mua file” như hai quyền lợi tách trên cùng PDP/checkout | `ProductDetailView`, `CheckoutView` | PDP 2 CTA + checkout tách dòng quyền lợi |
| UX-X05 | P2 | Guest token không khôi phục sau F5/đổi thiết bị (chỉ router state) | `OrderSuccessView`, `OrderTrackingView` | PO chọn kênh gửi/lưu token |
| UX-X06 | P2 | Không có case/support ticket; chatbot không tạo ticket | Support/chat | Tạo ticket từ đơn/job; owner/status |
| UX-X07 | P2 | Trạng thái/definition tiền hiển thị khác nhau giữa khách/admin/lab | `orders` tabs, `paymentBadgeOf` | Một bảng nhãn canonical + tooltip định nghĩa |
| UX-X08 | P3 | Copy/empty state tốt ở nhiều màn (data-honesty); còn vài placeholder “—” chưa giải thích lý do | nhiều panel | Thêm `InfoTip` lý do thiếu dữ liệu |

### 4. Ưu tiên sửa (không cần DB)

1. Dashboard 4 queue + bỏ “doanh thu” chưa định nghĩa (UX-A05).
2. Product editor đầy đủ media/mô tả/specs (UX-A06).
3. Canonical route + một nguồn nhãn (UX-A02/A03).
4. Nhãn nguồn kho/máy (UX-A09).
5. Khối điều kiện sản xuất trong admin order detail (UX-A10).
6. Đo mobile toàn admin (UX-A12).

### 5. NOT RUN

- 17 màn admin × 390/768/1440 với dữ liệu/role thật.
- Cross-session storefront save, audit ghi thật, payout panel (chưa có).
- Buyer/designer/workshop journey với object thật (xem `FOUR-ACTOR-JOURNEYS.md`).

### 6. Audit Buyer (agent A) — top findings

| ID | Mức | Finding | Evidence |
|---|---|---|---|
| B19 | **P0** | Guest mua file số: UI hứa “đăng nhập bằng email đặt hàng”, nhưng `order_files`/storage/RPC chỉ khớp `user_id` ⇒ không có đường tự mở quyền tải; tiền thu, file không mở | `OrderSuccessView.tsx:172-199`; `harden_rls.sql:585` |
| A07 | **P0** | `finalize_digital_delivery` cấp file khi có item digital **hoặc** paid; kết hợp `create_order_atomic` nhận `p_items` client ⇒ tự cấp quyền tải chưa trả tiền | body deployed; SEC-DB §3b |
| B05 | P1 | Checkout bắt địa chỉ/ĐT/Thành phố cả khi giỏ chỉ có file số | `CheckoutView.tsx:534-607` |
| B07/B08 | P1 | Token guest chỉ ở router state; `onNavigate('order_success')` không kèm token; F5 ⇒ not_found dù đơn tồn tại | `useAppNavigation.ts:169-175`; `routeWrappers.tsx:324-399` |
| B12/F09 | P1 | Confirm thanh toán client-side 4 bước, admin panel bỏ qua gateway/RPC atomic; legacy gateway bỏ idempotency | `orderService.ts:288-566`; `orderGateway.ts:79-102` |
| B16/B17 | P1 | Không có retry cấp file sau paid; `/assets` empty-state nói sai trạng thái | `orderService.ts:455-501`; `AssetLibraryView.tsx:185-211` |
| B20/A03 | P1 | Predicate quyền lệch: `orders` khớp email, `order_files`/storage chỉ `user_id` | `harden_rls.sql:347-355,581-586` |
| F02 | P1 | Designer `for all` trên `digital/<uid>` ⇒ ghi đè object đã bán; checksum không dùng | `harden_rls.sql:1224-1232` |
| F07 | P1 | Không `refunded`, không revoke `order_files`; refund vẫn tải được | `check_constraints:24-32` |
| F11 | P1 | Dữ liệu VAT nhồi trong `shippingAddress.note` dạng `[VAT: …]` | `CheckoutView.tsx:217-219` |

### 7. Audit Workshop (agent C) — top findings

| ID | Mức | Finding | Evidence |
|---|---|---|---|
| S1/S2/S3 | **P0** | Không có signup xưởng; wizard sau `/lab` (role); admin duyệt chỉ set `verified_status`, không gán `partner_id`/`user_id`/role ⇒ onboarding không chạy bằng UI | `RegisterView.tsx:28-30`; `Group1WorkshopsPanel.tsx:362-377`; `useWorkshopAdminStore.ts:201-233` |
| P0-C | **P0** | Xưởng B đọc file/claim của A (`is_admin_or_lab()`) | `harden_rls.sql:581-599,1180-1191,569-574` |
| S6/S8 | P1 | Không accept/decline/lý do/reassign audit; “Nhận việc” chỉ là tiến nấc | `WorkshopSettingsView.tsx:254-261` |
| S7 | P1 | `canAcceptJob` đòi payment ⇒ xưởng không “nhận để kiểm hồ sơ” đơn VietQR, trái draft 0→1 | `productionRules.ts:42-50` |
| S13/S14 | P1 | Trừ kho lặp + read-modify-write (lost update) | `inventory.ts:157-210,246-367` |
| S15/S17 | P1 | QC chỉ trong RAM; không `due_at`/SLA; reprint chỉ toast | `Group5ProductionPanel.tsx:1290-1346`; `Baseline:676` |
| D1/D2 | P1 | Lab nhận full `shipping_address` (gồm email) + `secure_access_token` qua select bảng | `workshop/queue.ts:23`; `Baseline:1338` |
| S5 | P2 | Dispatcher “đề xuất” luôn rỗng vì store không load `workshop_profiles` | `useProductionStore.ts:405,480-495` |

### 8. Audit Designer (agent B) — top findings

| ID | Mức | Finding | Evidence |
|---|---|---|---|
| B-P0-01 | **P0** | **Không có đường gắn ảnh listing**: wizard `images: []`, admin edit không có field ảnh, bucket `product-images` chỉ admin ghi ⇒ gate publish (≥1 ảnh) không thể thoả ⇒ **mọi sản phẩm designer bị chặn publish** | `DesignerUploadWizardTab.tsx:201`; `AdminProductsPanel.tsx:420-580`; `productPublish.ts:85-91` |
| B-P0-02 | **P0** | Publish không kiểm có `digital_assets`; bán file số vẫn thu tiền rồi `order_files` 0 dòng | `productPublish.ts:73-127`; `orderService.ts:460-468` |
| B-P0-03 | **P0** | `order_items.designer_id` luôn `null`; royalty tra theo **tên client gửi**; designer không có policy đọc `orders/order_items`; không có số dư/payout | `orderService.ts:229-231,251-258`; `harden_rls:349,702-714` |
| B-P0-04 | **P0** | UI đặt % royalty ngay dưới giá in, nhưng công thức trả **0** cho dòng in → hứa sai thu nhập | `DesignerUploadWizardTab.tsx:610-638`; `orderMoney.ts:141-147` |
| B-P0-05 | **P0** | Quote CAD chỉ là message JSONB + status; khách **không có UI xem/chấp nhận**; không amount/expiry/order link | `customDesignService.ts:285-319`; `DesignerRequestsTab.tsx:179-232` |
| B-P1-01 | P1 | Không version/immutability: asset append-only, giao “dòng đầu”, designer ghi đè object đã bán | `baseline:1063-1078`; `orderService.ts:462`; `20261013110000:56-67` |
| B-P1-02 | P1 | Duyệt mù: admin không xem file/asset/checksum/ảnh; preview là geometry giả | `DesignerModelsManagerTab.tsx:638-641`; `adminProductColumns.tsx:126-174` |
| B-P1-03 | P1 | Xoá product hard delete, không dọn asset/Storage; UI cho xoá cả published | `database.ts:312-324`; `DesignerModelsManagerTab.tsx:318-326` |
| B-P1-04 | P1 | Anon đọc `designer_profiles.royalty_percent`/`total_sales` | `harden_rls:309,407-413`; `20261011090000:7` |
| B-P1-05 | P1 | Policy `products` không kiểm role; publish guard chỉ client, direct API bỏ qua | `20261024090000:28-43`; `publishGuard.ts:11-16` |
| B-P1-07 | P1 | Khách/designer UPDATE cả hàng `custom_design_requests` (messages/status/designer_id) | `harden_rls:746-756` |
| B-P1-09 | P1 | Orphan product khi asset insert lỗi (comment mô tả ngược thứ tự) | `DesignerUploadWizardTab.tsx:239-266` |
| B-P1-10 | P1 | Không audit duyệt/publish (`reviewed_by/at` không tồn tại) | `baseline:26-52` |
| B-P1-11 | P1 | Published ⇒ designer không sửa/gỡ được; không luồng takedown | `20261024090000:34-43` |

---

## 7. Kế hoạch triển khai

> Nguồn chi tiết: `docs/po/marketplace/PLAN.md` — A0 → A1 → A2 → A3 → A4, urgent P0, gate và quyết định PO.

> Đầu vào: brief PO 12/11, `FOUR-ACTOR-JOURNEYS.md`, `BUSINESS-RULES.md`,
> `OBJECT-ACCESS-MATRIX.md`, `MONEY-AND-SETTLEMENT.md`, `ADMIN-IA-REVISION.md`, `UX-FINDINGS.md`.
> Base `bce9154` + working tree chưa commit. Không có migration/ghi DB trong các phase A0.
> Trạng thái: **INTEGRATED_CODE** ≠ **VERIFIED_RUNTIME**.

### 1. Nguyên tắc

- Ưu tiên chặn mất dữ liệu/báo thành công giả/lộ quyền trước UI đẹp.
- Mỗi thay đổi phải nói rõ actor × resource × action; UI ẩn menu không phải cổng.
- Không mở bán bản in nếu chưa có file nguồn + khả năng sản xuất; không thu tiền cho đơn không in được.
- File số là kênh riêng: license/entitlement/version, không suy từ đơn in.
- Không tự động assign xưởng khi chưa có năng lực/SLA dữ liệu thật.

### 2. Phase A0 — IA & UX không cần DB (làm ngay)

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

### 2b. URGENT — P0-6 self-grant file số (trước A0/A1)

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

### 2c. URGENT — designer publish & attribution (P0 từ audit B)

| Việc | Owner | Gate |
|---|---|---|
| **B-P0-01** Ảnh listing: thêm đường upload/sửa ảnh cho designer + admin (bucket own-folder hoặc RPC signed upload) | Dev + DB owner | Tạo listing có ≥1 ảnh thật → publish được |
| **B-P0-02** Publish/checkout chặn file số thiếu asset | Dev + PO | Product không asset không bán được; paid luôn có `order_files` hoặc lỗi rõ |
| **B-P0-03** `order_items.designer_id` map từ `designerId`; cấm royalty theo tên; thêm view/RPC doanh thu designer | Dev + DB | Designer thấy đúng đơn của mình; payout đúng người |
| **B-P0-04** Chốt royalty kênh in hoặc đổi nhãn “% chỉ cho tệp số” | PO | UI không hứa quá số sẽ trả |
| **B-P0-05** Quote CAD: entity amount/expiry + màn khách chấp nhận → order | PO + Dev | Khách xem/chấp nhận được; quote nối order |
| **B-P1-04** Bỏ public read `royalty_percent`/`total_sales` | DB owner | Anon không đọc bí mật kinh doanh |

Đây là blocker theo chiều **cung** (designer không đăng bán được) — song song với P0-6 theo chiều **cầu**.

### 3. Phase A1 — quyền & trạng thái (chờ PO/DB owner)

| ID | Việc | Điều kiện | Acceptance |
|---|---|---|---|
| A1-01 | Đóng P0-3: bỏ lab khỏi `order_files`/`cad-files`; scope `order_print_files` + assigned; siết `get_my_order_files`/`finalize_digital_delivery` | owner duyệt policy + môi trường test | Lab B không đọc file A; buyer/designer không hồi quy |
| A1-02 | Đóng P0-1/P0-2: trigger/RPC `advance_order_stage`, revoke INSERT trực tiếp, giữ guest checkout qua `create_order_atomic` | DB owner duyệt draft | Anon không đặt stage 3; lab PATCH thẳng 0 hàng; guest đặt đơn PASS |
| A1-03 | Print-file policy + bucket `print-files` (một nguồn `order_print_files`) | PO chốt bucket/path/delete/size | Owner không xoá file active; lab chỉ tải đơn được gán |
| A1-04 | Verifier server scoped `orderId+itemId+object version/checksum`; gate chỉ mở khi có proof | contract F + môi trường | Path/productId/verifiedAt client không mở; re-verify khi đổi xưởng/xoá file |
| A1-05 | Audit chung cho publish/payment/order/assign/payout | schema audit + RPC | Actor/time/before/after; không audit khi save fail |

**Gate A1:** local-DB negative tests + một fixture xuyên vai trò trên môi trường được cấp; chưa đủ thì BLOCKED_RUNTIME.

### 4. Phase A2 — designer/catalog & xưởng

| ID | Việc | Acceptance |
|---|---|---|
| A2-01 | Version/asset: `digital_assets` version + active; order giữ version; designer cập nhật không đổi đơn cũ | Reprint/rollback được; product gỡ không phá đơn active |
| A2-02 | Catalog print source resolver + eligibility checkout | Product thiếu file không bán in; guest đủ điều kiện vẫn checkout |
| A2-03 | License/entitlement file số | Buyer tải đúng version sau paid; link ngắn hạn cấp lại được |
| A2-04 | Accept/decline + lý do + SLA + reassign | Xưởng từ chối có lý do; admin giao lại; ETA khách thấy |
| A2-05 | QC/reprint/case | Checklist + ảnh + attempt lưu bền; ai chịu phí |
| A2-06 | Partner onboarding/duyệt/tạm dừng/công suất | Chỉ xưởng active nhận job; dữ liệu năng lực có nguồn |

### 5. Phase A3 — tiền & đối soát

| ID | Việc | Acceptance |
|---|---|---|
| A3-01 | Chốt phần designer trên dòng **in** (PO) | Một công thức duy nhất; snapshot item |
| A3-02 | Ledger append-only + idempotency | Retry không trả 2 lần; refund điều chỉnh đúng item |
| A3-03 | Available/pending/paid; payout request + duyệt | Không hiện “đã trả” khi chưa có giao dịch |
| A3-04 | Kỳ settlement + đối soát + export | Finance đối soát được từng order item |
| A3-05 | Cancel/refund state machine | Trước/sau in/sau giao khác nhau; audit |

### 6. Phase A4 — role nội bộ, CMS, báo cáo

- Role Ops/Catalog/Partner/Finance/Support: schema + RLS + audit; menu chỉ là UI.
- CMS section/version/preview/publish; SEO; reports/cohort.

### 7. Thứ tự & phụ thuộc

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

### 8. Quyết định PO cần trước từng phase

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

### 9. Trạng thái hiện tại của plan

- **A0:** chưa bắt đầu; source hiện có nhiều quick win độc lập.
- **A1:** draft SQL + audit deployed đã có; **chưa áp**, negative tests NOT RUN.
- **A2/A3/A4:** thiết kế/khảo sát; chưa có contract đủ để code.
- **VERIFIED_RUNTIME:** không; chưa có JWT/object/đơn fixture.

---
## 8. Câu hỏi PO & NOT RUN

### 8.1 Câu hỏi PO (hợp nhất)

**Sản phẩm & quyền**
1. Designer hưởng % trên **bản in** hay chỉ file số? Tính trên giá bán, `line_total`, hay sau phí xưởng?
2. Version file: ai tạo/duyệt; order giữ version nào; designer có được ghi đè file đã bán không?
3. Published rồi, designer có được gỡ/ẩn tác phẩm không; đơn cũ xử lý thế nào?
4. License mặc định; có cấm dùng thương mại/bán lại; `royalty_percent`/`total_sales` có phải bí mật kinh doanh?
5. Ảnh listing: designer tự upload vào bucket riêng hay admin upload hộ; ảnh có cần duyệt riêng?
6. Quote CAD: có cần entity báo giá (amount/expiry/accept → order) hay chỉ chat?
7. Catalog in: file nguồn do designer hay admin chỉ định; có bắt buộc verify trước khi mở bán bản in?

**Đơn & xưởng**
8. COD có được bắt đầu in trước thu tiền? Cho nhóm nào; ai chịu rủi ro?
9. Assignment: xưởng có accept/decline + SLA phản hồi; reassign cần lý do/audit/thông báo?
10. Ai xác nhận giao hàng; carrier/tracking lưu ở đâu?
11. QC do xưởng hay VCUBE ký; tiêu chí/ảnh bắt buộc; reprint ai chịu phí?
12. Settlement: kỳ quyết toán, điều kiện chi, ai mark-paid, xưởng/designer có màn sao kê riêng?

**Buyer & dữ liệu**
13. Guest mua file số: cho phép hay bắt đăng nhập trước khi trả tiền; cơ chế claim/TTL token?
14. Quyền tải file số thuộc `user_id`, email đã verify, hay token guest? Refund thu hồi thế nào?
15. Mua file số có bắt buộc địa chỉ/ĐT không? Có mở ticket support gắn `orderId` không?
16. Refund: cần trạng thái `refunded` + lịch sử giao dịch cho buyer xem hay chỉ admin nội bộ?

### 8.2 NOT RUN (chưa có bằng chứng runtime)

| Nhóm | Việc chưa chạy |
|---|---|
| API live | JWT lab PATCH nấc 3; anon INSERT stage 3; self-grant file số qua RPC; lab B đọc file A; guest checkout hợp lệ |
| Storage/RLS live | Bucket `print-files` chưa tồn tại; list/get/signed URL theo role; owner delete file active |
| DB local | `psql --single-transaction` cho 2 draft SQL; ledger/idempotency; state machine |
| Browser | 17 màn admin × 390/768/1440; 4 journey với dữ liệu/role thật |
| Tiền | Một đơn thật đi hết: tạo → paid → assign → in → giao → settlement; refund |

### 8.3 Nguồn gốc

- `docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md` (policy/functions deployed, SELECT-only)
- `docs/po/SEC-GATE-AUDIT-2026-11-11.md` (source audit cổng tệp in)
- Các tài liệu V1 và draft trong docs/security (contract/policy chưa áp)
- 7 file gốc trong `docs/po/marketplace/`

> Không có credential, signed URL hay PII trong tài liệu này.

---

## 9. Cập nhật PO 12/11 (chốt hướng, còn OPEN)

Nguồn: owner cung cấp cùng kit điều phối 12/11. Bảng này **bổ sung** cho Phần 1 và không thay
các quyết định đã ghi trước đó.

| Chủ đề | Đã chốt hướng | Còn OPEN (chặn code) |
|---|---|---|
| License file | Designer chọn loại quyền + giá file; VCUBE thu phí theo thỏa thuận (markup % hoặc membership) | Mẫu license, quyền sử dụng/cấm chia sẻ, entitlement, phần designer |
| Royalty bản in | **Chưa chốt** | Có trả designer trên bản in không; giá cố định/bản hay % trên base nào; đơn cũ |
| Báo giá xưởng | Xưởng tự báo từng job; VCUBE tổng hợp; quote N+1 thay N; thông báo bên bị ảnh hưởng | Ai sửa trước/sau thanh toán; khách chấp nhận bản nào; thu/hoàn chênh lệch |
| QC & giao | Xưởng bàn giao VCUBE; VCUBE QC ảnh/video hoặc vật lý, vận chuyển, bảo hành | Khi nào ảnh đủ; ai chịu in lại/chi phí hoàn |
| Trung gian | VCUBE điều phối, kiểm soát tiền/đối soát/khiếu nại, thu phí | Bên bán trên hợp đồng/hóa đơn, tài khoản thu, payout/refund, tranh chấp |
| COD | **Chưa bật**, đang planning MVP | Rủi ro từ chối nhận, cọc/bảo đảm, điều kiện start print, payout |
| Refund file số | 24h nếu chưa tải thành công; file lỗi có bảo hành | Nghĩa chính xác của 24h; tự động hoá; log download |
| Bảo vệ file | Private Storage, entitlement theo buyer/order item/job, URL có hạn, log | Cơ chế leak/vi phạm; chính sách pháp lý |

**Hệ quả cho kế hoạch:**
- COD không còn là giả định “được in trước thu”; mọi đơn in MVP cần thanh toán/cọc **do server xác nhận**.
- A2 phải thêm **quote gia công theo job** (version/expiry/accept) trước khi nối buyer requote.
- A2-05 mở rộng: VCUBE nhận bàn giao, QC và ship; xưởng không tự giao mặc định.
- A3 refund file số phụ thuộc nghĩa 24h; chưa tự động hoá.

**Tài liệu thi hành W0/W1:** `docs/po/marketplace/W0-EVIDENCE-MAP.md`,
`docs/po/marketplace/W1-TASK-CARDS.md`, draft containment `docs/security/digital-delivery-guard.draft.sql`
(chưa áp DB).
