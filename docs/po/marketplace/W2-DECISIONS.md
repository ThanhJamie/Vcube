<!-- doc-meta: status=active; verified=2026-11-12; owner=vcube-po; wave=W2-A; release_status=NOT_YET -->
# W2 — Decision register C-1…C-11

> **Nguồn:** `W2-TASK-BOARD.md` §1.3/§5 · `PO-ACCEPTANCE-W1-R2.md` §4(c) (70/100 `NOT_YET`) ·
> `docs/VCUBE-MASTER-CONTEXT.md` §1.2/§1.4 · `BUSINESS-RULES.md` §12.
> **Quy tắc của file này:** PO **không chốt hộ**. Không mục nào dưới đây được chuyển sang `DECIDED`
> trong lượt W2-A; mọi mục giữ `OPEN` (kèm đề xuất nếu đã có, đề xuất **không** phải cam kết).
> Không có deadline trong file này — deadline chỉ do owner đặt.

**Đọc bảng:** cột *trạng thái* = trạng thái **tại thời điểm 2026-11-12**.
`OPEN (đề xuất …)` nghĩa là master context §1.2 có một **đề xuất chưa ký** (DOC-03), không phải quyết định.
`C-10`/`C-11` chưa có đề xuất nào trong tài liệu.

| ID | Câu hỏi quyết định | Trạng thái hiện tại | Owner | Đầu vào cần trước khi chốt | Chặn task nào | Hành vi UI tạm thời khi chưa chốt |
|---|---|---|---|---|---|---|
| **C-1** | Designer có hưởng **% trên bản in** không? Nếu có: % trên base nào (line_total hay sau phí nền tảng), áp cho đơn cũ hay chỉ đơn mới? | **OPEN** (đề xuất: 10% `line_total` trích từ phí nền tảng — MASTER-CONTEXT §1.2) | owner (Lead + Finance) | biên lợi nhuận kênh in; rate card xưởng dự kiến; quy tắc áp đơn cũ; xác nhận của designer mẫu | `C4-01` ledger dòng in · `orderMoney` nhánh print · W4 | Giữ nhãn A-2: % royalty **chỉ** trong khối tệp số, dưới giá in ghi “kênh in chưa chốt — % không áp dụng cho bản in”; **không** render số tiền royalty dòng in (đang `null`) |
| **C-2** | Mẫu **license** file số: Personal mặc định + Commercial add-on? Cấm chia sẻ/bán lại? Ranh giới entitlement (số thiết bị, thời hạn)? | **OPEN** (đề xuất: Personal mặc định, Commercial add-on) | owner (Lead + pháp lý) | mẫu điều khoản; giá add-on; cách ghi license lên order item | `C1-01` (snapshot license) · `C2-01` (publish gate) · hoàn tiền file số | PDP/checkout **không** công bố điều khoản license; chỉ hiện “Mua tệp CAD” + `license_type` nội bộ; không hứa “dùng thương mại được” |
| **C-3** | Nghĩa chính xác của “hoàn trong 24h”: hạn **gửi yêu cầu**, thời gian **chờ xử lý**, hay mốc **bắt đầu** hoàn? Ai duyệt? Log tải dùng thế nào? | **OPEN** (đề xuất: chỉ hoàn khi **chưa** tải thành công trong 24h) | owner (Lead + CSKH) | định nghĩa “lần tải thành công”; log download hiện có; mốc tính 24h (paid_at) | `C1-02d` refund parity · `C4-01` điều chỉnh ledger · copy chính sách | **Không** hiện “hoàn trong 24h” ở PDP/checkout/OrderSuccess; modal hoàn tiền admin vẫn hoàn toàn phần + lý do (writer B-6 đã có), không hẹn SLA |
| **C-4** | COD: bật hay không? Nếu bật: có cho **in trước thu** không, cho nhóm nào, ai gánh rủi ro? | **OPEN** (đề xuất: COD tắt MVP; “chưa bật” = DECIDED 12/11 theo BUSINESS-RULES §5) | owner (Lead + Finance) | chính sách cọc; tỷ lệ từ chối nhận; điều kiện start print | `C3-04`/`C3-05` (start print) · `productionRules.canStartProduction` (đang trả `true` cho COD — lệch) | Checkout: COD **disabled + lý do** “chưa hỗ trợ”; lab **không** được bắt đầu in cho đơn `cod` (hiển thị “chờ xác nhận thanh toán”), không sửa luật tiền |
| **C-5** | Provider/payout/kỳ settlement: ai giữ tiền, kỳ nào, ngưỡng rút, chứng từ, payout thủ công hay tự động? | **OPEN** (đề xuất: payout **thủ công** có ledger + audit) | owner (Lead + Finance) | provider được duyệt; kỳ đối soát; ngưỡng rút; mẫu chứng từ | `C4-01` ledger/settlement · `C4-02` finance queue · W4 | Không hiện “đã trả”/số dư khả dụng; chỉ trạng thái nội bộ (`unpaid/partial/paid`) + nhãn “chưa đối soát”; mục “Đối soát” **disabled + lý do** |
| **C-6** | MVP **có bán bản in** không? Nếu không: khoá kênh in ở đâu (PDP/cart/checkout)? Nếu có: bắt buộc file nguồn + verifier? | **OPEN** (đề xuất: chỉ bán in khi có file nguồn + verifier) | owner (Lead) | quyết định mở/khoá kênh; nếu mở: tiêu chí file nguồn | `C3-02` print-files/verifier · `C3-03` resolver · `C1-01` checkout eligibility · `C4-02` | CTA “Đặt in 3D” **disabled + lý do** “kênh in chưa mở — thiếu tệp nguồn được xác minh” (fail-closed, hiện rõ); **không nhận tiền** đơn in; demo bằng fixture |
| **C-7** | Guest **mua file số**: cho phép hay bắt **đăng nhập trước thanh toán**? Nếu cho: entitlement/claim sau paid thế nào? | **OPEN** (đề xuất: guest phải đăng nhập trước thanh toán) | owner (Lead + CSKH) | chính sách claim; chống chia sẻ token; hoàn tiền cho guest | `C2-03` guest digital entitlement · `C1-01` checkout shape | Giữ đường hiện có: claim bằng **mã đơn + mã truy cập** (copy đã verify S3b); **không** thêm CTA “mua không cần tài khoản”; không hứa “tải ngay” |
| **C-8** | QC/giao/SLA/reprint: ai xác nhận giao, carrier/tracking lưu ở đâu, ai chịu phí in lại (lỗi sản xuất vs vận chuyển)? | **OPEN** (đề xuất: xưởng bàn giao VCUBE, VCUBE QC + ship; phí reprint **chưa** chốt) | owner (Lead + Ops) | tiêu chí QC (ảnh/video đủ); carrier; mức SLA; phân bổ phí | `C3-05` QC/handover/tracking · warranty/`cases` | Không hiện field carrier/tracking giả; QC notes chỉ trong RAM ⇒ UI **không** hứa “đã lưu”; timeline chỉ hiện nấc có thật |
| **C-9** | Version sản phẩm: ai tạo/duyệt version; đơn đang in giữ version nào; có cấm xoá product khi còn đơn active? | **OPEN** (đề xuất: designer tạo version, admin duyệt) | owner (Lead + Catalog) | quy trình duyệt version; quy tắc đổi xưởng; xử lý đơn cũ | `C2-01` (asset/version guard) · `C3-03` resolver · `C3-02` version trên `order_print_files` | PDP **không** hiện nhãn “phiên bản N/mới nhất”; đơn giữ snapshot mô tả hiện tại; nút xoá sản phẩm **disabled + lý do** “chờ quy tắc version (C-9)” khi sản phẩm còn đơn active |
| **C-10** | Quote gia công **từng job**: xưởng báo giá thế nào, quote N+1 thay N ra sao, buyer accept bản nào, ai được sửa trước/sau paid, thu/hoàn chênh lệch? | **OPEN** (chưa có đề xuất trong tài liệu; hướng “xưởng tự báo giá từng job” là DECIDED 12/11, chi tiết còn OPEN) | owner (Lead + Ops) | mẫu quote (version/expiry); luật thay thế N+1; xử lý chênh lệch sau paid | `C3-01` quote per job · checkout đơn in | `/quote` giữ nhãn **“Dự toán — chưa phải giá chốt”**; **không** CTA thanh toán từ quote; không tạo paid order từ dự toán |
| **C-11** | Giỏ **mixed** (in + file số): tách order theo kênh hay charge nguyên tử có allocation? Hoàn một phần thế nào? | **OPEN** (chưa có đề xuất; board §5.4 để owner quyết) | owner (Lead + Finance) | mô hình hoàn/refund theo kênh; cách ghi `order_items.fulfillment`; ảnh hưởng `payment_transactions` | `C1-01` shape order · `orderService`/`orderGateway` · refund | Cart/checkout hiện **nhãn tách quyền lợi từng dòng** (in vs tệp số); **không** hứa “một lần thanh toán cho cả hai”; giỏ mixed **chỉ demo bằng fixture, không nhận tiền** (board §3) |

## Nguồn từng dòng

| ID | Nguồn (path:line) |
|---|---|
| C-1 | `W2-TASK-BOARD.md:63` · `PO-ACCEPTANCE-W1-R2.md:310` · `MASTER-CONTEXT §1.2:96` · `MONEY-AND-SETTLEMENT.md:30-31` · `BUSINESS-RULES.md:97` |
| C-2 | `PO-ACCEPTANCE-W1-R2.md:311` · `MASTER-CONTEXT §1.2:96-98` · `BUSINESS-RULES.md:18,96` |
| C-3 | `PO-ACCEPTANCE-W1-R2.md:312` · `BUSINESS-RULES.md:71-72,102` · `MASTER-CONTEXT §1.2:97` |
| C-4 | `PO-ACCEPTANCE-W1-R2.md:313,186` · `BUSINESS-RULES.md:44-46,101` · `src/frontend/lib/productionRules.ts` (`canStartProduction` COD) |
| C-5 | `PO-ACCEPTANCE-W1-R2.md:314` · `MONEY-AND-SETTLEMENT.md:52-58,77-80` · `MASTER-CONTEXT §1.2:98` |
| C-6 | `PO-ACCEPTANCE-W1-R2.md:315,328-331` · `MASTER-CONTEXT §1.2:98` · `PO-ACCEPTANCE-W1-R2.md:90` (không có bucket `print-files`) |
| C-7 | `PO-ACCEPTANCE-W1-R2.md:316` · `MASTER-CONTEXT §1.2:98` · `W2-TASK-BOARD.md:44` |
| C-8 | `PO-ACCEPTANCE-W1-R2.md:317` · `BUSINESS-RULES.md:57-60,99` · `FOUR-ACTOR-JOURNEYS.md:19,56` |
| C-9 | `PO-ACCEPTANCE-W1-R2.md:318` · `BUSINESS-RULES.md:30-33` · `MASTER-CONTEXT §1.5:111-112` |
| C-10 | `MASTER-CONTEXT §1.4:101-107` · `BUSINESS-RULES.md:50,98` · `W2-TASK-BOARD.md:53` |
| C-11 | `W2-TASK-BOARD.md:37,66,125` · `BUSINESS-RULES.md:14,17` · `OBJECT-ACCESS-MATRIX.md:59` |

## Hệ quả chung khi còn OPEN

1. **Không bật tiền thật.** Board §3: chưa đủ gate ⇒ chỉ demo bằng fixture, **không nhận tiền**;
   `VITE_ATOMIC_ORDER` chưa set (`orderGateway.ts:81`) nên đường tiền vẫn legacy.
2. Mọi UI nêu ở cột cuối là **hành vi tạm** (ẩn CTA / disabled + lý do / nhãn “dự toán”), **không** phải
   quyết định nghiệp vụ; khi owner chốt thì task card tương ứng đổi theo.
3. `PO_ACCEPTANCE` vẫn **70/100 `NOT_YET`** cho tới khi có ít nhất C-1/C-2/C-3/C-4/C-6 được ký
   (`PO-ACCEPTANCE-W1-R2.md:365`).
4. Ai trả lời: **owner (Lead)** cho C-6/C-9/C-10/C-11; **Lead + Finance** cho C-1/C-5/C-11;
   **Lead + pháp lý** cho C-2; **Lead + CSKH** cho C-3/C-7; **Lead + Ops** cho C-4/C-8.
   Agent chỉ được **đề xuất**, không được ghi `DECIDED`.
