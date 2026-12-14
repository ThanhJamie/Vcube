<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# Rà tính năng theo vai trước release (2026-12-14)

## Phạm vi và cách kiểm

- Bản thật, khách chưa đăng nhập: mở trên trình duyệt với DB vừa dọn.
- Bốn vai (khách, designer, xưởng, admin): mở trên trình duyệt ở **bản mock**.
- Luồng thật của các vai đã đăng nhập: **chỉ đọc code**, chưa bấm thử (không có tài khoản từng vai).
  Mock khác bản thật, nên "mock có nút" không có nghĩa bản thật làm được.

## Dữ liệu đã dọn

Giữ 2 tài khoản admin và cấu hình (`site_content`, `app_settings`, `pricing_configs`,
`pricing_global_settings`). Mọi bảng còn lại trống, 6 tài khoản không phải admin đã xoá.
Bản sao lưu: `.loop/backups/db-2026-12-14/` (git bỏ qua; có email và thông tin ngân hàng, xoá khi không cần nữa).

## Phải xử lý trước khi release

1. **Lỗ hổng đọc file CAD (đã vá 2026-12-14: policy đã xoá trên DB thật và trong migration).** Policy `vcube_cad_files_buyer_read` cho đọc file nếu tên file xuất hiện trong
   `orders.items` của người đó. `items` do client gửi, không cần trả tiền, không xét thu hồi. Ai từng biết đường dẫn
   (ví dụ khách đã hoàn tiền) tạo một đơn mới chứa đường dẫn đó là tải lại được.
   Đường đúng đã có: `vcube_cad_files_order_files_read`. Đề xuất: drop policy cũ (`20261010_harden_rls.sql` ~1212).
   Phần tách `cad_owner_rw` của migration #16 cũng đã áp: designer không còn sửa/xoá được file CAD đã bán.
2. ~~Xưởng không cập nhật được đơn.~~ **Nhận định này sai:** màn hàng đợi của xưởng đã có nút chuyển nấc. Vấn đề thật là
   cổng tệp in chặn mọi đơn in; **đã mở 2026-12-14** cho sản phẩm trong danh mục (tệp khách tự tải lên vẫn chặn).
3. ~~Không ai nhập được mã vận đơn.~~ **Đã làm 2026-12-14:** xưởng nhập khi chuyển sang nấc giao hàng.
4. **Tệp in của khách không được lưu** (đã ghi ở PO review).
5. **Chưa thu được tiền:** chưa nhập tài khoản ngân hàng; COD tắt; VNPAY chưa nối.
6. **Không có trang Điều khoản và Chính sách bảo mật**, nhưng đăng ký bắt đồng ý với cả hai.
7. **Không tạo được tài khoản xưởng từ giao diện:** đăng ký chỉ ra khách hoặc designer, admin không có chỗ đổi vai.
8. **Danh mục trống:** chưa có máy in, vật liệu nên `/quote` không báo giá được.

## Cập nhật 2026-12-14: khách chọn xưởng

Đã code và **đã áp SQL lên DB thật**: đăng ký vai xưởng, duyệt xưởng tự cấp `partner_id`, checkout có ô chọn
xưởng, `create_order_atomic` chỉ nhận xưởng đã duyệt (giải quyết mục 7 ở trên).
Xưởng đổi trạng thái và nhập mã vận đơn được; luật ở trigger `fn_protect_order_privileged_columns` đã siết
và áp lên DB thật (chỉ đơn đã trả tiền, tiến từng nấc, trạng thái khớp nấc).

## Theo vai

| Vai | Đã có | Thiếu hoặc chưa chạy trên bản thật |
|---|---|---|
| Khách | Xem kho, báo giá từ tệp, giỏ, đặt đơn, tra cứu bằng mã, lịch sử đơn, tải tệp đã mua, đánh giá sản phẩm, gửi bảo hành, gửi yêu cầu thiết kế | Thanh toán; gửi tệp in; **xem phản hồi và báo giá** của yêu cầu thiết kế; tự huỷ đơn; quên mật khẩu (cờ tắt, chưa có SMTP); đăng nhập Google (tắt); email thông báo đơn |
| Designer | Đăng tải tệp CAD, sửa ấn phẩm chưa đăng, nhận yêu cầu, nhắn và gửi báo giá, khai tài khoản nhận tiền | **Lịch sử và yêu cầu rút tiền** (danh sách cứng, luôn rỗng); trạng thái hồ sơ không ai duyệt được |
| Xưởng | Khai hồ sơ, máy, vật liệu, phụ kiện, sổ kho, bảo hành, cấu hình; xem hàng đợi đơn | Nhận tệp khách tự tải lên; xem đối soát của mình |
| Admin | Đơn, xác nhận tiền, hoàn tiền, phân xưởng, khách và KYC, sản phẩm và publish, duyệt xưởng, giá, nội dung, SEO, cài đặt, nhật ký | **Đổi vai tài khoản; duyệt designer** (chỉ sửa hoa hồng, hạng); **ghi nhận đã trả tiền** designer/xưởng; màn "Đối soát" còn là chỗ trống |

## Nội dung chủ sở hữu cần xác nhận

Trang chủ và chân trang đang viết cứng: hai địa chỉ xưởng (Hoà Lạc, Thủ Đức), "mạng lưới xưởng đạt chuẩn",
"giao hàng nhanh toàn quốc", "bảo mật chuẩn NDA". DB hiện có 0 xưởng.

## Lỗi riêng của mock (không ảnh hưởng bản thật)

- `/account` báo `Auth session missing!`; `/lab/warranty` báo `permission denied`: hai màn này vẫn gọi Supabase thật.

## Thứ tự đề xuất

1. ~~Vá hai lỗ hổng quyền trên file CAD~~ (xong).
2. Cấu hình: ngân hàng, máy in, vật liệu, điều khoản, tài khoản xưởng (tạm bằng SQL).
3. Upload tệp in.
4. Lưu tệp khách tự tải lên để in được (sản phẩm danh mục đã in được).
5. SMTP: quên mật khẩu, email đơn hàng.
6. Admin: đổi vai, duyệt designer, ghi nhận chi trả; khách xem phản hồi yêu cầu thiết kế và huỷ đơn.
