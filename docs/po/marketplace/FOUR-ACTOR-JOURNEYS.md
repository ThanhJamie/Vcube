<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=po-discovery -->
# FOUR-ACTOR-JOURNEYS — service blueprint VCUBE

> Mô hình 4 vai trò: **Buyer** (mua in hoặc file số) · **Designer** (đăng bán) ·
> **Workshop** (nhận job) · **Admin** (đội VCUBE điều phối/duyệt/đối soát/hỗ trợ).
> Nguồn: brief PO 12/11 + source `bce9154` (+ working tree chưa commit).
> Nhãn: **FACT** (source chứng minh) · **GAP** (source chưa có) · **UNKNOWN/NOT RUN** (chưa kiểm runtime).

## 1. Service blueprint 7 bước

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

## 2. Bốn hành trình

### J1 — Buyer đặt in mẫu
`Explore/PDP → Personalize (vật liệu/màu/kích thước) → Quote/giá → Cart → Checkout → Payment → Admin assign → Workshop accept → file/version → in/QC → giao → hoàn tất`
- **FACT:** PDP/Personalize/Quote/Cart/Checkout tồn tại; order snapshot items + money; admin Kanban/dispatcher; lab queue + gate.
- **GAP/P0:** catalog chưa có file in nguồn; checkout không kiểm eligibility; xưởng không accept/decline; không carrier/tracking; gate in fail-closed vì thiếu verifier.
- **Điểm gãy:** listing bị gỡ sau đặt; xưởng từ chối; payment fail; file thiếu/hỏng; QC fail.
- **NOT RUN:** một đơn thật đi xuyên 4 bên; RLS/Storage.

### J2 — Buyer mua file số
`PDP chọn Mua file → Checkout (digital) → paid → entitlement/order_files → tải theo license → refund/dispute`
- **FACT:** `fulfillment='digital'`, `order_files`, `finalize_digital_delivery` deployed, royalty designer cho dòng số.
- **GAP/P0:** chưa có license/version/entitlement rõ; link tải/signed URL chưa có; buyer policy `order_files` đúng nhưng lab đọc quá rộng (P0-3).
- **Điểm gãy:** guest F5/đổi thiết bị; URL hết hạn; refund sau tải; file đổi sau bán.

### J3 — Designer đăng mẫu kiếm tiền
`Đăng ký → tạo listing → upload file/ảnh → chọn kênh/giá → gửi duyệt → admin duyệt → published → có đơn → earnings/payout → version/gỡ`
- **FACT:** wizard/models/requests/payouts; `products.designer_id`; designer chỉ sửa bản chưa publish; admin publish.
- **GAP/P1:** admin editor thiếu ảnh/mô tả; chưa version/active asset; design-in royalty = 0; payout không có số dư; chưa có luồng gỡ/vi phạm.
- **Điểm gãy:** upload hỏng để lại asset mồ côi; product bị gỡ khi có đơn; ảnh khác file.

### J4 — Xưởng đăng ký nhận việc
`Đăng ký hồ sơ → admin duyệt → nhận đề nghị job → accept/decline → tải file đúng version → sản xuất/QC → giao → đối soát`
- **FACT:** workshop profile/máy/vật liệu/kho/queue; admin gán `assigned_workshop_id`; xưởng thấy đơn được gán.
- **GAP/P0:** không accept/decline; file access chưa có (P0-3); inventory trừ lặp; không SLA/QC bền; không settlement.
- **Điểm gãy:** từ chối/quá tải; thiếu vật tư; file xưởng khác; reprint; chậm giao.

## 3. Điểm bàn giao xuyên vai trò cần chốt

| Điểm | Câu hỏi | Trạng thái |
|---|---|---|
| File version | Ai tạo/duyệt; order giữ version nào; đổi xưởng có đổi version? | **NEED PO/F** |
| Accept/decline | Xưởng từ chối thế nào; ai giao lại; ETA ai cập nhật? | **GAP P1** |
| Tiền trước in | COD còn được in trước thu? cọc bao nhiêu? | **NEED PO** |
| Giao hàng | Xưởng hay VCUBE giao; tracking lưu đâu? | **NEED PO** |
| QC/reprint | Tiêu chí, ai chịu phí, case owner? | **GAP P1** |
| Settlement | Designer hưởng phần in? kỳ chi? | **NEED PO** |
| Quyền xem file | Lab chỉ đơn được gán; buyer chỉ file đã mua | **P0-3 hiện quá rộng** |

## 4. Mức bằng chứng

- **FACT:** đọc source + policy deployed (SEC-DB) trong repo.
- **UNKNOWN/NOT RUN:** chưa có JWT 4 vai trò, chưa có object Storage, chưa có một đơn fixture xuyên 4 bên.
- Browser mock chỉ chứng minh UI; không chứng minh DB/RLS/Storage.
