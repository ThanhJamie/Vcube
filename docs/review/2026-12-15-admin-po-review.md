# Review trang quản trị theo góc nhìn PO (2026-12-15)

Phạm vi: `/admin/*`. Nguồn: đọc mã, ảnh chụp 1440/390 với dữ liệu mẫu, đếm bản ghi trên DB. Hiện có 17 mục menu, khoảng 18.000 dòng mã.

## Đã chốt

- Phần thừa: **xoá hẳn** mã và màn hình; dữ liệu DB giữ nguyên.
- Sàn **không giữ máy in hay tồn kho riêng**. Nếu sàn tự in thì tạo một tài khoản xưởng "Laytr1x" và nhận đơn như mọi xưởng.

Ký hiệu: **Giữ** · **Sửa** (giữ việc, làm lại) · **Bỏ** · **Thêm**.

## Menu mới: 7 mục

1 Việc cần làm · 2 Đơn hàng · 3 Sản phẩm · 4 Đối tác · 5 Người dùng · 6 Giá · 7 Cài đặt

## 1. Việc cần làm (thay Tổng quan)

| Mã | Tính năng hiện có / đề xuất | Quyết định | Lý do |
|---|---|---|---|
| V1 | Hàng đợi: chờ thanh toán, chưa gán xưởng, quá hạn | Giữ | Việc thật hằng ngày |
| V2 | Hàng đợi: chưa xác minh tệp in | Sửa | Đang báo sai mọi đơn danh mục (xem D9) |
| V3 | Hàng đợi: sản phẩm, xưởng, đánh giá, bảo hành chờ xử lý | Thêm | Đang phải tự đi tìm |
| V4 | 4 thẻ số liệu + chọn Hôm nay/Tuần/Tháng/Quý | Bỏ | Lặp lại hàng đợi |
| V5 | Cơ cấu chi phí (Inkiri) | Bỏ | Không có dữ liệu |
| V6 | Cảnh báo vận hành | Bỏ | Trùng V1 |
| V7 | Phân bổ đội máy in, đếm sản phẩm/vật liệu/phụ kiện | Bỏ | Không dẫn tới việc gì |

## 2. Đơn hàng

| Mã | Tính năng | Quyết định | Lý do |
|---|---|---|---|
| D1 | Danh sách đơn dạng thẻ lớn | Sửa | Đổi thành bảng gọn; 6 đơn đang dài hơn 2 màn |
| D2 | Tìm kiếm, lọc miền, lọc xưởng | Sửa | Thêm lọc theo trạng thái và thanh toán; bỏ lọc miền |
| D3 | Chi tiết đơn: xác nhận tiền, ghi chú đối soát | Giữ | |
| D4 | Chi tiết đơn: hoàn tiền | Giữ | |
| D5 | Gán / đổi xưởng | Giữ | Chuyển vào chi tiết đơn |
| D6 | Bảng Kanban 8 nấc, tiến / lùi nấc | Bỏ | Tiến độ là việc của xưởng; admin đổi nấc ngay trong chi tiết đơn |
| D7 | Tab Trạm xưởng & đội máy, gợi ý điều phối | Bỏ | Luôn rỗng |
| D8 | Ghi chú kỹ thuật, QC đạt / không đạt | Bỏ | Không lưu xuống DB, tải lại là mất |
| D9 | Xưởng tải tệp in của sản phẩm danh mục | Thêm (P0) | Hiện không có đường nào; cần đổi policy DB |
| D10 | Đơn chỉ mua tệp số không đòi gán xưởng | Sửa (P0) | Đang bị tính là chưa phân bổ |

## 3. Sản phẩm

| Mã | Tính năng | Quyết định | Lý do |
|---|---|---|---|
| S1 | Danh sách, tìm, lọc danh mục | Giữ | |
| S2 | Lọc "chuẩn in" | Bỏ | Ít dùng |
| S3 | Thêm / sửa / xoá sản phẩm | Giữ | Rút gọn form |
| S4 | Duyệt và đăng sản phẩm của nhà thiết kế | Sửa | Tách tab "Chờ duyệt" có nút Duyệt / Từ chối |
| S5 | Duyệt / ẩn đánh giá | Thêm (P0) | Đánh giá luôn ở trạng thái chờ, không bao giờ hiện |

## 4. Đối tác

| Mã | Tính năng | Quyết định | Lý do |
|---|---|---|---|
| T1 | Xưởng: danh sách, duyệt, đình chỉ | Giữ | |
| T2 | Xưởng: thêm thủ công | Giữ | Dùng để tạo xưởng "Laytr1x" |
| T3 | Tab Đối tác (bảng `workshop_partners`) | Bỏ | Khái niệm xưởng thứ hai, rỗng |
| T4 | Tab Đội máy trong màn Xưởng và menu Máy in nền tảng | Bỏ | Máy là việc của xưởng; admin chỉ xem số lượng |
| T5 | Tab Tồn kho nhựa trong màn Xưởng | Bỏ | Đã chốt không giữ kho |
| T6 | Nhà thiết kế: danh sách, xác thực, hoa hồng | Giữ | |
| T7 | Huy hiệu và 3 thẻ số liệu huy hiệu | Bỏ | DB không có cột |
| T8 | Tab Lệnh rút tiền | Bỏ | Không có luồng |
| T9 | Tab Doanh thu & bán hàng | Bỏ | Gộp số đơn đã bán vào dòng nhà thiết kế |
| T10 | Chi trả hoa hồng | Thêm (P2) | Làm khi đã chốt quy trình chuyển tiền |

## 5. Người dùng

| Mã | Tính năng | Quyết định | Lý do |
|---|---|---|---|
| N1 | Danh sách tài khoản, tìm kiếm | Sửa | Một bảng cho mọi tài khoản; hiện màn "Khách hàng" báo 0 dù có tài khoản |
| N2 | Đổi vai trò, cấp quyền nhà thiết kế | Giữ | |
| N3 | Duyệt / từ chối KYC | Giữ | Thành hành động trên dòng tài khoản |
| N4 | Phân loại B2B/B2C, mã số thuế | Sửa | Chỉ hiện trong chi tiết |
| N5 | Tab NDA | Bỏ | Khách không có luồng ký |
| N6 | Tab RFQ | Bỏ | Không có dữ liệu |

## 6. Giá (thay 6 mục giá, vật liệu, kho)

| Mã | Tính năng | Quyết định | Lý do |
|---|---|---|---|
| G1 | Công thức giá (khoảng 30 tham số), bậc giảm giá | Sửa | Chia "cơ bản" và "nâng cao" |
| G2 | Vật liệu: thêm, sửa, xoá, giá | Giữ | Bảng giá, bỏ phần tồn kho |
| G3 | Phụ kiện: thêm, sửa, xoá, giá | Giữ | Như trên |
| G4 | Thông số máy in để tính khấu hao | Giữ | Chỉ là tham số giá |
| G5 | Kho xưởng: nhập/xuất, vị trí kệ, cảnh báo tồn | Bỏ | Đã chốt không giữ kho |
| G6 | Máy tính báo giá dự toán (BOM) | Bỏ | Không lưu gì; trang Báo giá của khách làm cùng việc |
| G7 | Nút "Điền lại gợi ý Inkiri" | Bỏ | Công cụ khởi tạo một lần |

## 7. Cài đặt

| Mã | Tính năng | Quyết định | Lý do |
|---|---|---|---|
| C1 | Pháp nhân, MST, tài khoản nhận tiền, liên hệ, bảo hành, đặt cọc | Giữ | Dùng ở thanh toán và hoá đơn |
| C2 | Trang chủ: khối đầu trang, thanh thông báo, đối tác, địa chỉ, phí vận chuyển | Giữ | Đang có tác dụng |
| C3 | Trang chủ: 28 ô không trang nào đọc (ý tưởng riêng, dự toán, quy trình, 2 ô thông báo) | Bỏ | |
| C4 | Khung xem trước trang chủ | Bỏ | Thay bằng nút "Mở trang chủ" |
| C5 | SEO: tiêu đề, mô tả, ảnh chia sẻ, URL chuẩn | Giữ | Gộp thành một khối |
| C6 | SEO: từ khoá, robots, structured data, điểm tối ưu | Bỏ | Không ai đọc |
| C7 | Nhật ký thay đổi cấu hình | Giữ | Đưa thành tab trong Cài đặt |

## Ngoài bảng trên

| Mã | Việc | Quyết định | Lý do |
|---|---|---|---|
| X1 | Bảo hành: admin xem và trả lời yêu cầu | Thêm (P1) | Khách gửi được, admin không thấy |
| X2 | Ô "Tìm mục điều hướng" | Bỏ | 7 mục không cần tìm |
| X3 | Vai trò admin demo | Bỏ | Chỉ chạy ở chế độ mock |
| X4 | Nhánh dữ liệu mock trong toàn bộ màn admin | Bỏ (đề xuất) | Mỗi thao tác đang viết hai lần; phải xoá kèm một số unit test mock |

## Thứ tự làm

| Đợt | Nội dung | Đụng DB |
|---|---|---|
| 1 | Xoá mọi dòng "Bỏ"; sửa D10 | Không |
| 2 | Menu 7 mục, đường dẫn cũ chuyển hướng; gỡ mock (X3, X4) | Không |
| 3 | Đơn hàng (D1–D5) và Việc cần làm (V1, V3) | Không |
| 4 | Đối tác, Người dùng, Sản phẩm; duyệt đánh giá (S5) | Kiểm policy trước |
| 5 | Giá, Cài đặt | Không |
| 6 | Tệp in cho xưởng (D9), bảo hành (X1) | Có, hỏi trước khi áp |

Mỗi đợt: lint, test, build, gate, xem trên trình duyệt, một commit.
