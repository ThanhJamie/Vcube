<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=po-discovery -->
# BUSINESS-RULES — VCUBE marketplace (4 vai trò)

> Nguồn: brief PO 12/11/2026 + source tại `bce9154` (+ working tree chưa commit).
> Nhãn: **DECIDED** (PO đã chốt trong brief) · **CURRENT** (source đang làm) · **GAP** (source chưa có) · **NEED PO**.
> Không có runtime verification trong tài liệu này.

## 1. Hai kênh bán (DECIDED)

| Kênh | Khách mua | Tệp nguồn | Ai thực hiện | Ghi chú |
|---|---|---|---|---|
| Đặt in | Sản phẩm vật lý theo vật liệu/kích thước/màu, thời gian giao | Designer/VCUBE giữ; xưởng chỉ nhận bản cho job | Designer → VCUBE → xưởng → khách | Khách **không** mặc nhiên tải file |
| Mua file số | Quyền tải/dùng một version theo license | Khách có quyền sau khi thanh toán hợp lệ | Designer → VCUBE → khách | Entitlement riêng, không suy từ đơn in |
| Cả hai | Hai quyền lợi ghi tách trên order item và giá | Quyền tải số chỉ phát sinh nếu chọn & thanh toán kênh số | Cả hai nhánh | Một đơn có thể chứa cả hai |

- **CURRENT:** `Product.pricePhysical` / `priceDigital` > 0 quyết định kênh (`src/lib/productPublish.ts`); `CartItem.type` do view gán khi thêm giỏ; order item có `fulfillment: 'print' | 'digital'` trong `order_items` (draft/deployed RPC).
- **GAP:** UI/checkout chưa tách quyền lợi hai kênh trên cùng một đơn item rõ ràng; chưa có entitlement bảng riêng (dùng `order_files` sau paid).
- **NEED PO:** license cụ thể (cá nhân/thương mại, cấm bán lại) trước khi công bố.

## 2. Listing & publish (DECIDED + CURRENT)

- **DECIDED:** designer nộp file/quyền/ảnh/mô tả; admin duyệt trước khi public. Listiing nói rõ “Đặt in” và “Mua file”.
- **CURRENT:** `products.status` (`draft`, `under review`, `pending`, `published`) + `products.designer_id`; migration #13 cho designer tạo/sửa bản **chưa publish**; admin publish qua `saveProduct` (policy admin-all). `validateProductForPublish` chặn thiếu ảnh/giá/license.
- **GAP P0:** không có đường gắn ảnh cho listing designer (wizard `images: []`, admin edit không có ô ảnh, bucket ảnh admin-only) ⇒ gate publish ≥1 ảnh **không thể thoả** ⇒ designer không publish được. Admin editor cũng không thêm được mô tả/specs/ảnh.
- **GAP:** chưa có màn duyệt hàng chờ riêng; duyệt hiện “mù” (không xem file/asset/checksum).
- **GAP:** file nguồn in của catalog chưa được chỉ định (xem `V1-CATALOG-FILE-SOURCE-CONTRACT.md`).

## 3. Version & bất biến (DECIDED)

- **DECIDED:** order in phải tham chiếu **version đã chốt**; designer cập nhật listing không đổi file của đơn đang in; version mới không tự thay đơn cũ.
- **CURRENT:** `digital_assets` append-only nhưng không có version/active; `orders.items` snapshot mô tả hàng, `order_items` snapshot tiền; chưa có bảng version/`file_version` trong app (J2-02/J3-05).
- **GAP:** chưa có cột/khóa version trên order item; chưa có quy trình reprint/rollback version.
- **NEED PO/F:** ai được tạo version (designer hay admin), có cấm xoá product khi còn đơn active không.

## 4. Giá & snapshot (DECIDED + CURRENT)

- **DECIDED:** pricing V1: designer đề xuất phần quyền thiết kế; VCUBE quản rate card in/phí nền tảng/vận chuyển; xưởng chấp nhận rate khi nhận việc; **snapshot toàn bộ phần giá trên order**; nếu tổng đổi, khách phải chấp nhận lại.
- **CURRENT:** `orderMoney` tính `line_total`, `workshop_payout_amount`, `designer_payout_amount`, `platform_fee_amount`; `Order.money` là **read model dẫn xuất** từ cột snapshot trên `orders`/`order_items` khi map (không có cột jsonb `orders.money`). `orders.pricing_source` mặc định **`legacy`**; trigger #16 `fn_orders_digital_price` ghi `server` (toàn bộ dòng là tệp số và giá khớp `products.price_digital`) hoặc `mixed` (có dòng tệp số khớp giá + dòng kênh in); `fn_orders_insert_guard` chặn INSERT ở `paid`/`stage>0`.
- **GAP:** kênh **in** chưa bị ép giá máy chủ (đơn có dòng in ⇒ `legacy`; chỉ kênh tệp số được #16 kiểm giá); chưa có bảng rate card theo xưởng; chưa có re-quote khi tổng đổi. Giá dòng in vẫn do client khai tới khi có quote server (**F3**).
- **GAP nghiệp vụ lớn:** công thức hiện chỉ trả royalty designer cho dòng **file số**; dòng **in** không có phần designer (`orderMoney.ts` ~116-164). Trái mô hình “designer bán bản in” trong brief → **NEED PO** (designer hưởng % trên bản in hay chỉ phí thiết kế một lần?).

## 5. Thanh toán trước sản xuất (DECIDED 12/11)

- **DECIDED 12/11:** **COD chưa bật** — đang ở planning MVP. Đường MVP dùng thanh toán/cọc **được server xác nhận trước khi bắt đầu in**; ảnh chuyển khoản tự khai **không** xác nhận đã thu. Nếu sau này bật COD phải chốt ai gánh rủi ro, điều kiện start print và thời điểm payout.
- **CURRENT:** `orders.payment` snapshot + `payment_transactions`; `confirm_payment_atomic` chỉ admin/service, idempotent theo `transaction_id`; UI `confirmManualPayment` nhiều bước client-side.
- **GAP:** UI lab vẫn cho COD bắt đầu sản xuất (`productionRules.canStartProduction`) theo giả định cũ → phải đồng bộ với quyết định mới (NEED PO xác nhận chốt).

## 6. Báo giá gia công & giao việc (DECIDED 12/11)

- **DECIDED 12/11:** **xưởng tự báo giá từng job**; VCUBE tổng hợp giá xưởng + ship + phí nền tảng và công bố tổng cho khách; khách **chấp nhận đúng phiên bản quote N** trước khi thanh toán/sản xuất. Quote N+1 làm N hết hiệu lực; mọi bên bị ảnh hưởng được thông báo; không tự thu chênh lệch khi chưa được khách chấp nhận.
- **DECIDED:** admin phân công theo năng lực/khu vực/khả dụng/SLA; xưởng **nhận hoặc từ chối** kèm lý do; từ chối có giao lại + ETA mới; chưa auto-assign khi dữ liệu xưởng chưa đủ.
- **CURRENT:** admin gán `orders.assigned_workshop_id`; xưởng chỉ thấy đơn được gán; **không có** cột/action accept/decline, không lưu lý do từ chối, không SLA/deadline.
- **GAP P1:** cần bảng `production_jobs` hoặc cột assignment status (offered/accepted/declined) + reason + SLA; hiện “Nhận việc” chỉ là tiến nấc 0→1.

## 7. QC / giao hàng / reprint (DECIDED 12/11)

- **DECIDED 12/11:** xưởng **bàn giao thành phẩm cho VCUBE**; VCUBE QC bằng ảnh/video từ xa và/hoặc QC vật lý, **VCUBE chịu vận chuyển** và là đầu mối bảo hành/khiếu hại với khách. Sau này mới mở đường xưởng giao thẳng khi tiêu chí bằng chứng/chi phí đã chốt.
- **DECIDED:** QC checklist + ảnh + người/lúc; reprint tạo attempt và tiêu hao riêng; case owner/deadline/chứng cứ; ai chịu phí rõ (phần lỗi sản xuất vs vận chuyển còn **OPEN**).
- **CURRENT:** QC notes/ảnh chỉ trong RAM admin; lab chỉ đổi nấc; không có case/ticket thật (chatbot không tạo ticket).
- **GAP P1:** bảng `production_attempts`/`cases` + lưu trữ; nối warranty claim.

## 8. Settlement (DECIDED + GAP)

- **DECIDED:** hiển thị phần designer/xưởng/VCUBE trên từng item; phân biệt pending/available/paid; refund điều chỉnh ledger; payout thật phụ thuộc provider/quy trình owner; không hiện “đã trả” khi mới duyệt tay.
- **CURRENT:** `designer_payout_info` (bank/tax), `orders.designer_payout_status`/`workshop_payout_status` (unpaid/paid/partial), `designer_payout_amount`/`workshop_payout_amount`; **không có** ledger, không có available balance, không có payout request/approval, không provider.
- **GAP P0:** xem `MONEY-AND-SETTLEMENT.md`.

## 9. Hủy/hoàn (DECIDED 12/11 + OPEN)

- **DECIDED:** quy tắc khác nhau trước in / sau bắt đầu in / sau giao file số / sau giao thành phẩm; tiền và job điều chỉnh bằng sự kiện có audit.
- **File số:** trong **24 giờ** kể từ thanh toán, khách có thể **yêu cầu** hoàn nếu hệ thống chưa ghi nhận lần tải thành công. File lỗi/khác mô tả → VCUBE phối hợp designer sửa/đổi; không khắc phục được thì xem xét hoàn. Khi hoàn: chặn tải tiếp, điều chỉnh khoản chờ trả designer.
- **OPEN:** 24h là hạn **gửi yêu cầu**, thời gian chờ, hay mốc bắt đầu được hoàn? Chưa tự động hoá. Log tải không chứng minh file chưa được sử dụng sau khi tải.
- **CURRENT:** `status='cancelled'` có UI nhưng **không có writer** từ admin; không refund; không credit note.
- **GAP P1:** state machine + case + ledger điều chỉnh.

## 10. Đa vai trò & quyền (DECIDED + CURRENT)

- **DECIDED:** một user có thể giữ nhiều vai trò; quyền theo **actor × resource × action**, không chỉ một enum role; tổ chức xưởng có thể nhiều thành viên.
- **CURRENT:** `user_profiles.role` đơn trị (`admin/lab/designer/customer/workshop`), RLS dùng `current_app_role()`; menu ẩn theo role nhưng DB mới là cổng.
- **GAP:** chưa có bảng membership/roles phụ; admin không tách Ops/Catalog/Finance/Support.

## 11. Câu hỏi PO phải trả lời trước khi build

1. Designer hưởng % trên **bản in** hay chỉ trên file số?
2. Version do ai tạo/duyệt; có cấm xoá product khi còn đơn active?
3. COD còn được bắt đầu in trước thu tiền không, cho nhóm nào?
4. Ai xác nhận giao hàng (xưởng hay VCUBE) và carrier/tracking lưu ở đâu?
5. Hủy trước in/sau in/sau giao: ai duyệt, hoàn bao nhiêu, ledger điều chỉnh thế nào?
6. License mặc định cho file số; có cấm dùng thương mại/bán lại?
7. Có mở auto-assign khi nào; tiêu chí năng lực/SLA nào?

## 12. PO decisions 12/11 (nguồn: owner)

| Chủ đề | Đã chốt hướng | Còn OPEN (chặn code) |
|---|---|---|
| License file | Designer chọn loại quyền + giá file; VCUBE thu phí theo thỏa thuận (markup % hoặc membership) | Mẫu license, quyền sử dụng/cấm chia sẻ, ranh giới entitlement, phần designer |
| Royalty bản in | **Chưa chốt** | Designer có hưởng trên bản in không; giá cố định/bản hay % trên base nào; ảnh hưởng đơn cũ |
| Báo giá xưởng | Xưởng tự báo từng job; VCUBE tổng hợp; quote N+1 thay N; thông báo bên bị ảnh hưởng | Ai được sửa trước/sau thanh toán; khách chấp nhận bản nào; thu/hoàn chênh lệch |
| QC & giao | Xưởng bàn giao VCUBE; VCUBE QC ảnh/video hoặc vật lý, vận chuyển, bảo hành | Khi nào ảnh đủ; ai chịu in lại/chi phí hoàn |
| Trung gian | VCUBE điều phối, kiểm soát tiền/đối soát/khiếu nại, thu phí | Bên bán trên hợp đồng/hóa đơn, tài khoản thu, payout/refund, tranh chấp |
| COD | **Chưa bật**, đang planning MVP | Rủi ro từ chối nhận, cọc/bảo đảm, điều kiện start print, payout |
| Refund file số | 24h nếu chưa tải thành công; file lỗi có bảo hành | Nghĩa chính xác của 24h; tự động hoá; log download |
| Bảo vệ file | Private Storage, entitlement theo buyer/order item/job, URL có hạn, log | Cơ chế leak/vi phạm; chính sách pháp lý |

> Các mục OPEN **chặn** bật tiền thật, payout/refund tự động, mở quyền file, auto-assign. Không chặn A0 UI.
