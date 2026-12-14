<!-- doc-meta: status=active; verified=2026-12-14; owner=thanh -->

# Kịch bản demo MOCK — 4 actor (LOCAL/MOCK)

> **Phạm vi:** chỉ mock mode (`VITE_MOCK_MARKETPLACE=true`). Không DB, không Supabase, không tiền thật.
> **Nguồn sự thật:** plan `docs/superpowers/plans/2026-11-16-mock-first-marketplace.md` (M5-03),
> `src/backend/marketplace/**`, fixtures seed, và evidence `.loop/task-machine-evidence/M5-02.json`.
> Mọi bản ghi hiển thị là hư cấu có nhãn `[DEMO]`; không PII, không CAD thật, không số tài khoản.

> **Đối chiếu 2026-12-14:** mock layer hiện có **14 module / 5.193 dòng** trong
> `src/backend/marketplace/mock/`, port `MarketplacePort` hoạt động với `VITE_MOCK_MARKETPLACE=true`
> (mặc định tắt; live giữ nguyên). **Nợ W0:** **31 deep-import `marketplace/mock/*` ở 17 file**
> vẫn đi vòng `getMarketplace()`; demo này không phụ thuộc số đó, nhưng UI mới phải gọi port.

**Kết quả mong đợi:** chạy hết 4 kịch bản dưới đây trong **một tab** trình duyệt, không có
`pageerror`, không tràn ngang ở 390/768/1440, và **0 request** ra host ngoài dev server
(không Supabase Auth/PostgREST/RPC/Storage).

---

## 0. Chuẩn bị

1. Chạy dev server ở mock mode:

   ```bash
   VITE_MOCK_MARKETPLACE=true npm run dev
   ```

2. Mở `http://localhost:3000` bằng **đúng một tab**. State demo nằm trong `sessionStorage`
   (`vcube_mock_marketplace_v1`) nên **mỗi tab là một phiên riêng**; mở tab mới sẽ thấy seed mới,
   không đồng bộ với tab đang demo (mock không dùng BroadcastChannel).
3. Thanh **DEMO** ở đầu trang phải hiện: 4 nút vai trò + nút **“Đặt lại dữ liệu demo”**.
   Đổi vai trò bằng thanh này; không đăng nhập Supabase.
4. Mở DevTools → Network, lọc `supabase`: các module `/src/backend/supabase/*.ts` do Vite tải
   là mã nguồn, **không phải** request REST/Auth/Storage. Evidence M5-02 đo 0 request ra host ngoài.
5. Tạo một tệp STL mẫu rất nhỏ để dùng cho `/quote` và wizard designer (không phải CAD thật).
   Lưu thành `demo-part.stl` (ASCII STL, tứ diện kín 10 mm) với nội dung:

   ```text
   solid demo_part
     facet normal 0 0 -1
       outer loop
         vertex 0 0 0
         vertex 0 10 0
         vertex 10 0 0
       endloop
     endfacet
     facet normal 0 -1 0
       outer loop
         vertex 0 0 0
         vertex 10 0 0
         vertex 0 0 10
       endloop
     endfacet
     facet normal 1 1 1
       outer loop
         vertex 10 0 0
         vertex 0 10 0
         vertex 0 0 10
       endloop
     endfacet
     facet normal -1 0 0
       outer loop
         vertex 0 10 0
         vertex 0 0 0
         vertex 0 0 10
       endloop
     endfacet
   endsolid demo_part
   ```

   File chỉ để parser đọc tên/dung lượng/thể tích; **không upload** lên Storage.
   Kỳ vọng sau parse (đo bằng `src/utils/meshParser.ts`): **10 × 10 × 10 mm**, **4 tam giác**,
   thể tích **0,17 cm³**, lưới kín.

---

## 1. Trạng thái seed (deterministic, trước mọi thao tác)

Seed có **6 sản phẩm published**, **1 hồ sơ chờ duyệt**, **6 actor**, **4 đơn**, **2 quyền tải**,
**2 RFQ**, **2 báo giá**, **2 job in**, **1 bản ghi QC**, **0 vận chuyển**, **4 bút toán ledger**.

| Thực thể | Seed | Ghi chú `[DEMO]` |
|---|---|---|
| Sản phẩm published | 6 | `demo-product-01` … `demo-product-06`; 3 bán tệp số, 3 bán in |
| Hồ sơ chờ duyệt | 1 | `demo-product-review-01` — chỉ admin thấy, storefront không thấy |
| Actor | 6 | buyer, designer A/B, workshop A/B, admin |
| Đơn | 4 | `DEMO-ORD-0001` digital đã trả; `0002` đã hoàn; `0003` đang in (xưởng A); `0004` guest chưa trả |
| Quyền tải | 2 | `demo-ent-01` còn hiệu lực (3 lượt); `demo-ent-02` đã thu hồi |
| RFQ / báo giá / job | 2 / 2 / 2 | `demo-job-01` queued; `demo-job-02` đang QC |
| QC / vận chuyển | 1 / 0 | Chỉ có QC đạt seed của `demo-job-02`; chưa có vận đơn |
| Ledger | 4 | 3 `charge` + 1 `refund` đã posted |
| Royalty | A 15%, B 12% | Chỉ để hiển thị luồng; phase D mới có luật thật |
| Khách hàng | 3 (lazy seed) | Email `@demo.invalid`, không SĐT/giấy tờ thật |

Không có đơn “quá hạn giao” trong seed (`estimatedDelivery` rỗng) ⇒ hàng đợi **Quá hạn giao = 0**.

---

## 2. Buyer — Khách hàng

Vai trò: **Khách hàng** (`demo-buyer`).

| # | Route | Thao tác | Màn hình mong đợi | Dữ liệu `[DEMO]` | Giới hạn / không phải thật |
|---|---|---|---|---|---|
| B1 | `/` và `/explore` | Mở catalog, lọc/tìm thử | `/explore` liệt kê **6 sản phẩm published** (trang chủ dùng cùng catalog), mỗi tên có nhãn `[DEMO]` | `demo-product-01` … `06` | Ảnh/đánh giá là placeholder; không có ảnh sản phẩm thật |
| B2 | `/products/demo-product-03` | Mở **“Khớp nối tham số”**, xem giá tệp số | Tên `[DEMO] Khớp nối tham số`, giá **129.000 ₫**, giấy phép **Exclusive**, định dạng **3MF**, nút **“Mua tệp CAD”** | `priceDigital=129000` | Không có CAD thật; preview/chi tiết chỉ là metadata |
| B3 | `/cart` | Bấm **“Mua tệp CAD”**, sau đó mở giỏ hàng | 1 dòng tệp số, tạm tính 129.000 ₫ + VAT 8% = **139.320 ₫**, **không hỏi địa chỉ**; nút **“TIẾN HÀNH THANH TOÁN”** | Dòng `[DEMO] Khớp nối tham số` | Giỏ là state UI + mock store của tab; không giữ sau khi đóng tab |
| B4 | `/checkout` | Kiểm email (mặc định `demo-user@demo.vcube.local`), bấm **“XÁC NHẬN & TẠO ĐƠN DEMO”** | Tiêu đề **“1. Thông Tin Liên Hệ Nhận Tệp”**, ghi chú **“Đơn tệp số demo không cần địa chỉ giao hàng”**, khối **“Thanh toán DEMO — đã xác nhận”**, mã đơn `DEMO-DH-XXXXXXXX`, toast **“Đơn demo … đã thanh toán DEMO.”**; màn thành công hiện tổng theo mock order **129.000 ₫** (không có dòng VAT) | Đơn mới `demo-ord-<hash>`, trạng thái processing, paid bằng mock; `payment.tax=0` | Không có VietQR/chuyển khoản/gateway; “paid” là event mock ngay sau tạo, không phải giao dịch thật. VAT 8% chỉ là dòng tạm tính ở checkout — xem Known limits |
| B5 | `/orders` | Mở **Lịch sử đơn hàng** | Thấy đơn vừa tạo (đã trả) + `DEMO-ORD-0001` (đã trả), `0002` (đã hoàn), `0003` (đang in) | Chỉ đơn của `demo-buyer` | Đơn demo chỉ nằm trong tab; không có trên DB/server |
| B6 | `/assets` | Bấm **“Tải Giấy Phép DEMO”** 3 lần cho tệp vừa mua | Bộ đếm **0/3 → 1/3 → 2/3 → 3/3**; tải về `DEMO-LICENSE.txt`; lần 4 nút bị khoá, hiện **“Đã hết lượt tải”** | `maxDownloads=3`, license `Exclusive`, version `v1.0-demo` | Tệp tải về là giấy phép văn bản, **không phải CAD**; tải mock không tạo signed URL Storage |
| B7 | `/quote` | Tải `demo-part.stl`, chờ parse xong, bấm **“Gửi yêu cầu báo giá (DEMO)”** | Toast **“Đã gửi yêu cầu báo giá (DEMO) …”** + mã RFQ; khối nói rõ **chỉ metadata, không upload CAD, không tạo đơn payable** | RFQ mới `demo-rfq-<hash>` (tên tệp `demo-part.stl`) | Không upload tệp; không có giá chốt; nút **“So sánh máy”** bị tắt trong mock |
| B8 | `/tracking/<orderId>` | Mở đơn vừa tạo bằng nút chi tiết/tiến độ | Trang theo dõi đọc đúng đơn theo id, không lỗi DB; đơn số hiện tiến độ theo `status` mock | `orderId` lấy từ `/orders` | Không có vận đơn/carrier cho đơn số; không tra cứu guest token |
| B9 | `/explore?search=zzzznotfound` *(tuỳ chọn)* | Tìm chuỗi không tồn tại | Empty state **“Không có bản vẽ nào khớp bộ lọc”**, không có thẻ giả | — | Chỉ kiểm empty state; không phải dữ liệu thật |

**Kiểm chứng chéo:** RFQ vừa gửi ở B7 xuất hiện ở đầu `/lab/queue` của xưởng A với trạng thái
chờ báo giá (vì RFQ `submitted` chưa có quote/job). RFQ **không** tạo đơn hay khoản tiền nào.

---

## 3. Designer — Nhà thiết kế

Vai trò: **Nhà thiết kế** (`demo-designer-a`). Nếu chạy ngay sau Buyer, đơn B4 cộng thêm
129.000 ₫ doanh thu và 19.350 ₫ royalty (15%) vào tab này.

| # | Route | Thao tác | Màn hình mong đợi | Dữ liệu `[DEMO]` | Giới hạn / không phải thật |
|---|---|---|---|---|---|
| D1 | `/designer/overview` | Xem 4 thẻ số liệu | **Doanh thu gộp tệp số (DEMO)**, **Hoa hồng tác giả (DEMO)**, **Đơn số đã bán (DEMO)** | Chỉ từ seed: 189.000 ₫ / 28.350 ₫ / 1 đơn. Sau B4: 318.000 ₫ / 47.700 ₫ / 2 đơn | Không đọc DB; “doanh thu” là mock ledger, không phải tiền thật |
| D2 | `/designer/models` | Mở **Tải ấn phẩm mới** (hoặc `/designer/wizard`), chọn `demo-part.stl`, điền tên/giá bán > 0/giấy phép, lưu | Wizard báo **“DEMO — không upload file thật”**; lưu xong về tab **Ấn phẩm** với bản nháp mới | Tên tệp/dung lượng metadata; `status=draft` | Không upload Storage, không đọc lưới; ảnh chỉ là URL/placeholder |
| D3 | `/designer/models` | Trên dòng nháp, bấm **“Đăng bán (demo)”** | Trạng thái chuyển **Đã đăng**; toast **“DEMO — đã đăng bán …”** | Sản phẩm của chính designer A | Mock đóng vai admin duyệt; live designer **không** tự publish. Ấn phẩm đã bán là bất biến file/giấy phép/version |
| D4 | `/designer/payouts` | Xem 3 thẻ, bấm **“Tạo payout DEMO”**, bấm lần 2 | **Khả dụng** 28.350 ₫ (đơn seed đã quá 24h); lịch sử có 1 payout **Đã trả (DEMO)** 28.350 ₫; lần 2 không tạo batch mới (nút khoá/idempotent) | Ledger `payout` mới cho designer A | Không lưu ngân hàng/PII; không chuyển tiền thật; refund sau payout **không clawback** (shortcut mock, phase D) |

Lưu ý: bản nháp mới ở D3 làm storefront có **7 sản phẩm published** trong tab này
(seed là 6). Đây là thay đổi mock; **Đặt lại dữ liệu demo** đưa về 6.

---

## 4. Workshop — Xưởng in

Vai trò: **Xưởng in** (`demo-workshop-a`), vào `/lab/queue`.

| # | Route | Thao tác | Màn hình mong đợi | Dữ liệu `[DEMO]` | Giới hạn / không phải thật |
|---|---|---|---|---|---|
| W1 | `/lab/queue` | Xem hàng đợi | Tiêu đề **“Hàng đợi báo giá in (DEMO)”**; thấy RFQ `demo-rfq-01` (báo giá v1 active), RFQ `demo-rfq-02` (đã chấp nhận, có job), và RFQ mới từ B7 nếu có | Xưởng A; dữ liệu `sessionStorage` | Không gọi Supabase/không tạo đơn; “chấp nhận” mô phỏng khách |
| W2 | `/lab/queue` | Trên `demo-rfq-01`, bấm **“Báo giá (DEMO)”**, nhập đơn giá/ETA/hạn, gửi | Báo giá **v2** thành active; **v1 thành superseded**; toast xác nhận | `demo-quote-01` v1 → superseded; quote v2 mới | Không phải báo giá thật, không có hợp đồng/thanh toán |
| W3 | `/lab/queue` | Bấm **“Chấp nhận”** trên v2, rồi **“Nhận việc”** | v2 `accepted`; job `demo-job-01` nhận `acceptedQuoteId`, sang nấc 1 (`accepted`) | `demo-job-01` | “Chấp nhận” mô phỏng phía khách (không có màn buyer accept riêng). Job-01 không gắn đơn ⇒ cổng thanh toán đóng, không tiến tiếp được — đúng thiết kế mock |
| W4 | `/lab/queue` | Trên dòng có job **`demo-job-02`**, mở khối **“Kiểm QC & giao hàng (DEMO)”** ngay dưới dòng, chọn kết quả **“Chưa đạt”**, nhập ghi chú + nhãn bằng chứng, bấm **“Lưu QC (DEMO)”** | Badge **“QC chưa đạt”**; form giao hàng không hiện, thông báo **“QC gần nhất chưa đạt — không thể ghi nhận giao hàng.”** | Bản ghi QC văn bản mới cho `demo-job-02` | Bằng chứng chỉ là **nhãn chữ**, không upload ảnh; không phải QC thật |
| W5 | `/lab/queue` | Lưu QC **“Đạt”** | Badge **“QC đạt”**; form **“Ghi nhận giao hàng (DEMO)”** xuất hiện | QC pass thứ 2 của job | “QC đạt” chỉ có sau khi bản ghi được ghi, không suy từ trạng thái |
| W6 | `/lab/queue` | Nhập đơn vị `[DEMO] GHN`, mã `DEMO-ABC123`, bấm **“Ghi nhận vận chuyển (DEMO)”** | Khối **“Đã ghi nhận vận chuyển (DEMO)”** + carrier/mã/ngày; job sang `shipped` | `demo-ship-<hash>`; 1 shipment | Không tạo vận đơn thật. Shipment mock **không** ghi ngược `orders.carrier` hay `orders.status`; buyer `/tracking` của `DEMO-ORD-0003` không thấy mã này (phase D) |

---

## 5. Admin — Quản trị

Vai trò: **Quản trị** (`demo-admin`). Chạy sau Buyer/Designer/Workshop để thấy dữ liệu tích lũy.

| # | Route | Thao tác | Màn hình mong đợi | Dữ liệu `[DEMO]` | Giới hạn / không phải thật |
|---|---|---|---|---|---|
| A1 | `/admin/overview` | Xem 4 hàng đợi | **Chờ thanh toán = 1**, **Chưa xác minh tệp in = 2**, **Chưa gán xưởng = 1**, **Quá hạn giao = 0** (`0` là số thật, không phải `—`) | `demo-order-04` (guest, chưa trả, chưa gán); thiếu tệp in: `demo-order-03` + `demo-order-04` | Chỉ đếm đơn mock; không đọc DB |
| A2 | `/admin/orders` | Mở `DEMO-ORD-0004`, bấm **“Xác nhận đã nhận tiền”** | Toast/ghi chú **“Đã xác nhận thanh toán mock (DEMO) — không có giao dịch thật”**; đơn sang đã trả | Ledger `charge` mock mới | Đây là xác nhận thủ công mô phỏng, không phải cổng thanh toán |
| A3 | `/admin/orders` | Mở đơn `DEMO-DH-…` vừa tạo ở B4, bấm **“Hoàn tiền”**, xác nhận | Toast **“Đã hoàn tiền mock (DEMO) — thu hồi quyền tải demo; không có tiền thật.”**; đơn sang refunded | Ledger `refund`; `demo-ent-*` của đơn bị thu hồi | Chỉ hoàn toàn bộ; đơn trộn in + tệp số và hoàn một phần bị khoá. Không có tiền thật |
| A4 | `/admin/orders` | Tab **“Danh Sách Đơn & Điều Phối”**, chọn `DEMO-ORD-0004`, chọn **`[DEMO] Xưởng in A`**, bấm **“Phân bổ”** | `assigned_workshop_id` = `demo-workshop-a`; hàng đợi **Chưa gán xưởng** về 0 | Xưởng A | Không ghi DB/không điều phối thật; **Chưa xác minh tệp in** vẫn 2 vì admin không xác minh tệp trong mock |
| A5 | `/admin/products` | Mở **`[DEMO] Kẹp giữ cáp (chờ duyệt)`**, đổi **Trạng thái hiển thị = Đang bán**, lưu | Sản phẩm sang **Đang bán**; storefront **+1 published** (7 nếu chưa làm D3, 8 nếu đã làm D3); toast DEMO | `demo-product-review-01`, có metadata `cadFileUrl` | Cổng publish chỉ kiểm metadata tệp demo; không có tệp thật/`digital_assets` DB |
| A6 | `/admin/designers` | Mở designer B, đổi hoa hồng **12% → 14%**, lưu | Toast **“DEMO — Đã lưu hoa hồng 14% …”**; giá trị cột cập nhật | `demo-designer-b`; biên 5–25 | Chỉ mock; không ghi `designer_profiles`/DB |
| A7 | `/admin/customers` | Duyệt KYC `[DEMO] Khách hàng`; ghi NDA **Đã ký**; bấm **“Cấp quyền nhà thiết kế”** | Badge KYC/NDA đổi; toast DEMO; promote idempotent (bấm lại không tạo trùng) | `demo-buyer`, `demo-customer-01`, email `@demo.invalid` | Không PII/giấy tờ thật; promote chỉ tạo hồ sơ mock, không đổi role DB |
| A8 | `/admin/settings` | Mở **Cài đặt hệ thống** | Banner **“Chế độ DEMO — cài đặt đọc từ fixture [DEMO], không ghi cơ sở dữ liệu.”**; không có nút lưu DB | `DEMO_APP_SETTINGS` | Read-only mock; không đọc/ghi `app_settings` |
| A9 | `/admin/*` | Ở selector **“Vai trò admin (demo)”**, chọn lần lượt **DEMO · Vận hành**, **DEMO · Danh mục**, **DEMO · Tài chính**, **DEMO · Hỗ trợ**; thử deep-link ngoài quyền | Nav chỉ hiện mục được mô phỏng; deep-link ngoài quyền hiện màn **403 mock “Không có quyền xem mục”** | `vcube_demo_admin_role` | **Chỉ mô phỏng UI**: không cấp quyền DB/live, không thay auth. Ví dụ: Hỗ trợ mở `/admin/products` → 403; Tài chính mở `/admin/designers` → 403 |

Sau A3, quay lại vai trò **Khách hàng** → `/assets`: quyền tải của đơn vừa hoàn **biến mất**
(port chỉ trả quyền còn hiệu lực), không còn nút tải. Đây là bằng chứng refund mock thu hồi
entitlement, không phải “đã thu hồi” suy diễn.

---

## 6. Đặt lại dữ liệu demo

- Nút **“Đặt lại dữ liệu demo”** nằm trong thanh DEMO (không có banner thứ hai).
- Nút gọi `getMarketplace().reset()`: xoá/seed lại `sessionStorage['vcube_mock_marketplace_v1']`
  rồi reload trang.
- **Giữ nguyên vai trò:** `vcube_demo_role` và `vcube_demo_admin_role` không bị xoá
  (đổi vai trò xong reset vẫn ở đúng actor/subrole).
- State là **per-tab** (`sessionStorage`): mở tab mới = seed mới; đóng tab = mất state demo.
- Evidence M5-02: sau một mutation thật qua UI (ghi NDA), bấm reset → state trùng seed
  byte-for-byte, `vcube_demo_role=admin`, `vcube_demo_admin_role=full`, 0 lỗi.
- Reset **không** gọi Supabase/DB, không xoá dữ liệu thật, không đụng `.env`.

Quy trình demo khuyến nghị: chạy Buyer → Designer → Workshop → Admin, sau đó reset và chạy lại
một nhánh bất kỳ. Không cần xoá cache trình duyệt.

---

## 7. Known limits / NOT RUN

### 7.1 Giới hạn đã biết (chấp nhận trong mock phase)

1. **Guest token:** mock không có phiên khách vãng lai và không cấp token. `/tracking` từ chối
   tra cứu guest, không gọi `get_order_by_guest_token`; không bịa đơn.
2. **Thanh toán/VietQR thật:** không có gateway, không QR, không số tài khoản. Checkout demo
   tự ghi “đã thanh toán DEMO” sau khi tạo đơn mock; admin confirm/refund chỉ ghi mock ledger.
3. **Upload CAD/Storage thật:** `/quote` parse tệp cục bộ để lấy metadata; designer wizard chỉ
   lưu tên/dung lượng; tải xuống ở `/assets` là `DEMO-LICENSE.txt`; không đọc/ghi bucket.
4. **DB/RLS live gates:** M5-02 chỉ chạy offline gate + browser mock; **live RLS/DB gates bị bỏ**.
   M5-03 không chạy `npm run build`/`npm run check`. Không có bằng chứng production.
5. **Payout xưởng chưa có luật:** mock không ghi payout cho workshop vì chưa chốt commission
   (P0 M-01/M-02); chỉ có payout designer.
6. **Refund sau payout không clawback:** mock không sửa lịch sử payout; UI có thể hiện lệch
   “Đã trả” với đối soát (đã ghi chú trong panel), phase D mới xử lý.
7. **So sánh máy ở `/quote` tắt trong mock:** lý do hiển thị là “Chế độ demo chưa nối bảng so
   sánh máy in — tránh đọc cấu hình giá từ Supabase.”
8. **Job/QC mock không đồng bộ ngược đơn:** `demo-job-02` có thể `shipped` nhưng
   `DEMO-ORD-0003` vẫn ở nấc in và `orders.carrier` rỗng; buyer tracking không thấy vận đơn.
9. **3 phát hiện a11y nhỏ từ M5-02** (1 `low` + 2 `info`, chưa sửa trong mock phase):
   - Storefront (`/`, buyer) **không có skip link**; chỉ dashboard shell (admin/designer/lab) có.
     Vị trí: `src/App.tsx:238-278` vs `src/frontend/ui/AppShell.tsx:113`.
   - Skip link **không phải stop Tab đầu tiên** vì thanh DEMO (5 control) render trước shell;
     chỉ xảy ra ở mock, live không có banner.
   - Sau khi kích hoạt skip link, `activeElement` là `BODY` vì `<main>` **không có
     `tabindex="-1"`**; Chromium vẫn Tab tiếp vào nội dung nên không chặn bàn phím.
10. **VAT của đơn demo:** checkout hiển thị VAT 8% theo fixture (tổng 139.320 ₫) nhưng mock order
    ghi `payment.tax=0`, `payment.total=129.000 ₫`; màn thành công/hoá đơn hiện tổng mock, **không
    phải hoá đơn VAT**. Phase D server mới tính và lưu thuế trên đơn.
11. **Một tab:** không đồng bộ đa tab; không BroadcastChannel. Demo 1 tab.
12. **403 subrole chỉ là UI:** không phải kiểm soát truy cập thật; DB/live không đổi quyền.

### 7.2 NOT RUN (không có bằng chứng trong task này)

- Live Supabase: Auth, PostgREST, RPC, Storage, RLS, migration — **không chạy**.
- Payment provider/VietQR sandbox — **không có code** trong mock.
- Upload/download CAD thật qua Storage — **không chạy**.
- `npm run build`, `npm run check`, `npm run test:unit` toàn bộ — **không chạy** ở M5-03;
  verifier chạy gate riêng.
- Error-state harness của mock (không có công cụ bơm lỗi) — M5-02 ghi `notRun`.
- Keyboard probe ở 768 — M5-02 chỉ đo 390/1440.
- 403 subrole bằng browser automation — M5-02 ngoài phạm vi; kịch bản A9 là kiểm tay.

---

## 8. Evidence và tiêu chí verifier

- Evidence browser của M5-02: `.loop/task-machine-evidence/M5-02.json` (+ `.browser.json`,
  `.browser2.json`, `.a11y.json`): **42 lượt route×viewport**, 0 tràn ngang, 0 `pageerror`,
  0 `consoleError`, reset giữ role, 0 request ra host ngoài.
- Task này chỉ tạo tài liệu + test đọc file; **không** sửa source/DB.
- Verifier nên kiểm:
  1. `npx tsx --test tests/unit/mockDemo.test.ts` PASS.
  2. `npm run lint` PASS (0 lỗi TypeScript).
  3. Script có đủ 4 actor + 12 route chính + reset + `[DEMO]` + Known limits/NOT RUN.
  4. Không có URL Supabase, không hứa tiền thật; mọi màn “đã trả/đã giao/QC đạt” đều gắn
     với thao tác mock tạo event tương ứng.
  5. Browser smoke 390/768/1440 (nếu chạy): 0 tràn, 0 `pageerror`, banner DEMO xuất hiện.

**Trạng thái bằng chứng:** `LOCAL/MOCK` only. Không có bằng chứng production/DB.
