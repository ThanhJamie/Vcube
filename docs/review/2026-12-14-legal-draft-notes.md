<!-- doc-meta: status=active; verified=2026-12-14; owner=thanh -->
# Ghi chú cho bản dự thảo Điều khoản và Chính sách bảo mật (2026-12-14)

Hai trang `/dieu-khoan` và `/chinh-sach-bao-mat` là **bản dự thảo chờ duyệt**. Nội dung ở
`src/data/legalContent.ts`, mô tả hành vi đọc được từ mã và migration (chưa kiểm trên trình duyệt
hay DB thật). Đây không phải tư vấn pháp lý; cần người có chuyên môn rà trước khi công bố.

## 1. Cần chủ dự án cung cấp (đang bỏ trống trên trang)

1. Pháp nhân: tên, mã số thuế, địa chỉ đăng ký, người chịu trách nhiệm.
2. Kênh liên hệ cho khiếu nại và yêu cầu về dữ liệu cá nhân.
3. Ngày hiệu lực; cách thông báo khi điều khoản thay đổi.
4. Điều kiện hoàn tiền, thời hạn yêu cầu, thời gian trả tiền, phí (nếu có). Hệ thống chỉ ghi nhận
   hoàn **toàn bộ** đơn và không tự chuyển tiền trả khách.
5. Huỷ đơn: khách được huỷ khi nào, xử lý tiền đã chuyển ra sao.
6. Bảo hành và in lại: phạm vi, thời hạn, ai chịu chi phí. Giao diện đang hứa (mục 3) nhưng dự thảo
   chỉ ghi "Laytr1x xem xét từng yêu cầu".
7. Giao hàng: phạm vi, đơn vị vận chuyển, thời gian, trách nhiệm khi hư hỏng hoặc thất lạc.
8. Giấy phép: định nghĩa đầy đủ của Tiêu chuẩn và Thương mại (dự thảo lấy nguyên mô tả ở form đăng
   sản phẩm); định nghĩa **Độc quyền** (chọn được khi sửa sản phẩm nhưng chưa có mô tả nào); quyền
   áp dụng cho sản phẩm chưa khai giấy phép.
9. Bản quyền của thiết kế làm theo yêu cầu (custom CAD) thuộc ai; khách gửi ý tưởng được bảo vệ ra sao.
10. Tác giả: tỉ lệ và kỳ chi trả hoa hồng, quyền Laytr1x được cấp trên tệp, gỡ sản phẩm đã bán.
11. Xưởng in: hoa hồng, chi trả, nghĩa vụ giữ bí mật tệp và thông tin khách.
12. Thời hạn lưu dữ liệu (đơn, hoá đơn, tệp, yêu cầu thiết kế); quy trình xoá tài khoản (ứng dụng
    chưa có chức năng tự xoá).
13. Vùng máy chủ Supabase, nhà cung cấp hosting web (repo có `vercel.json`) và nhật ký truy cập của
    họ; có chuyển dữ liệu ra ngoài Việt Nam không.
14. Căn cứ pháp luật, luật áp dụng, giải quyết tranh chấp, độ tuổi tối thiểu (dự thảo không trích
    dẫn điều luật nào).
15. Xác nhận câu "bạn xác nhận mình có quyền sử dụng nội dung đăng tải" và các mục còn lại.

## 2. Điểm dự thảo cần kiểm lại trước khi công bố

- Giá đơn in kênh báo giá hiện do client khai (C-01, QC 2026-12-07): dự thảo không hứa gì về việc
  máy chủ khoá giá. Cần chốt cách xử lý khi giá sai.
- Tệp 3D của khách chưa được tải lên. Khi bật upload, phải sửa mục "Chế tác" và "Tệp 3D và hình ảnh".
- Khi bật Google OAuth, VNPAY, công cụ phân tích hay email tự động, phải cập nhật chính sách bảo mật.
- Ở ô đồng ý lúc đăng ký chưa có lưu vết (thời điểm, phiên bản điều khoản) trên máy chủ; đặt hàng
  cũng vậy. Quyết định có cần lưu không.

## 3. Tuyên bố đang hard-code trên site, chưa có căn cứ (chỉ liệt kê, chưa gỡ)

| Tuyên bố | Vị trí |
|---|---|
| Hai địa chỉ xưởng (KCN Cao Hòa Lạc, Hà Nội; KCN Cao TP. Thủ Đức) | `src/data/mockData.ts:256-257` (hiện ở chân trang) |
| "Hà Nội (đầu mối miền Bắc)", "TP. Hồ Chí Minh (đầu mối miền Nam)" và đầu mối khác | `CheckoutView.tsx:630-632` |
| "Bảo mật dữ liệu chuẩn NDA" | `HomeView.tsx:1311` |
| "Cam kết NDA bảo mật thiết kế" | `ServiceShowcaseSection.tsx:113` |
| "Bảo mật 100% ý tưởng", báo giá "trong vòng 24 giờ làm việc" | `CustomIdeaRequestModal.tsx:225` |
| Thời hạn thiết kế 1–3 và 5–7 ngày làm việc | `CustomIdeaRequestModal.tsx:102-103, 190-191` |
| Giao hàng toàn quốc / "Giao hàng nhanh toàn quốc" | `HomeView.tsx:1319`, `ProductDetailView.tsx:775`, `CartView.tsx:184-189`, `mockData.ts:222` |
| "In lại miễn phí nếu lỗi kỹ thuật thuộc Laytr1x (theo điều khoản)" | `CartView.tsx:541` |
| Kỹ sư kiểm tra, hiệu chuẩn máy và in lại; "Hoàn tín dụng vào ví Laytr1x" (không thấy tính năng ví) | `MyOrdersView.tsx:706, 715` |
| "Bảo hành cơ khí 12 tháng"; xuất xưởng 24 giờ / 48 giờ / 5–7 ngày | `PersonalizeView.tsx:701-705, 998-1005` |
| "Hàng đầu Việt Nam", "Độ chính xác công nghiệp", "giao hàng nhanh chóng" | `index.html:7`, `HomeView.tsx:348` |
| "Mạng lưới xưởng in công nghiệp đạt chuẩn" | `HomeView.tsx:1304` |
| "Dung sai cam kết" (nhãn), "Kiểm soát dung sai kỹ thuật", "Đo kiểm theo quy trình thoả thuận" | `HomeView.tsx:539, 1315`, `AppOverlays.tsx:313` |
| Dung sai khuyến nghị ±0.1 mm theo vật liệu | `MaterialTechnicalAdvisory.tsx` |
| "Tác giả nhận hoa hồng trọn đời" | `DesignerUploadForm.tsx:380` |

Số dòng đo trên nhánh `wave2/legal`.
