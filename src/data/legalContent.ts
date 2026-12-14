/**
 * Bản DỰ THẢO điều khoản và chính sách bảo mật, chờ chủ dự án duyệt.
 * Chỉ mô tả điều sản phẩm đang làm thật. Sự thật chỉ chủ dự án biết (pháp nhân, địa chỉ,
 * liên hệ, thời hạn, điều kiện hoàn tiền...) KHÔNG được điền đoán ở đây;
 * xem `docs/review/2026-12-14-legal-draft-notes.md`.
 */

export const TERMS_PATH = '/dieu-khoan';
export const PRIVACY_PATH = '/chinh-sach-bao-mat';
export const LEGAL_DRAFT_NOTICE = 'Bản dự thảo — chờ duyệt';

export interface LegalSection {
  title: string;
  paragraphs?: string[];
  items?: string[];
}

export interface LegalDocument {
  path: string;
  title: string;
  intro: string;
  sections: LegalSection[];
}

export const TERMS_DOCUMENT: LegalDocument = {
  path: TERMS_PATH,
  title: 'Điều khoản dịch vụ',
  intro:
    'Điều khoản này áp dụng khi bạn dùng Laytr1x: sàn mua tệp thiết kế 3D, đặt in 3D và gửi yêu cầu thiết kế CAD. Phần "Chế tác" và "Bản quyền thương mại" là nội dung được dẫn tới ở bước đặt hàng.',
  sections: [
    {
      title: 'Tài khoản',
      items: [
        'Bạn đăng ký bằng email và mật khẩu, chọn một trong ba loại: khách hàng, tác giả 3D hoặc xưởng in. Hồ sơ tác giả và hồ sơ xưởng cần được Laytr1x duyệt; quyền sử dụng do hồ sơ trên máy chủ quyết định.',
        'Bạn chịu trách nhiệm giữ kín mật khẩu và khai thông tin đúng.',
        'Có thể đặt hàng không cần tài khoản. Khi đó mã truy cập đơn là thứ dùng để xem lại đơn: ai có mã đều có thể xem đơn, nên hãy giữ kín.',
      ],
    },
    {
      title: 'Giá, đơn hàng và thanh toán',
      items: [
        'Giá niêm yết chưa gồm VAT. Thuế VAT và phí vận chuyển (nếu có) được hiển thị ở bước đặt hàng.',
        'Đơn mới ở trạng thái chờ thanh toán. Đặt đơn chưa có nghĩa là đã thanh toán.',
        'Chuyển khoản ngân hàng (VietQR) được Laytr1x đối soát thủ công. Thanh toán khi nhận hàng (COD) chỉ áp dụng cho đơn có hàng in 3D.',
        'Cổng VNPAY chưa được kết nối. Laytr1x không thu thập số thẻ thanh toán.',
      ],
    },
    {
      title: 'Chế tác (in 3D)',
      items: [
        'Vật liệu, thông số và số lượng được lấy theo lựa chọn của bạn trên đơn. Hãy kiểm tra kỹ trước khi xác nhận.',
        'Tệp 3D bạn mở ở màn báo giá được phân tích ngay trong trình duyệt. Khi bạn thêm vào giỏ hoặc đặt in, tệp được tải lên để gửi kèm đơn; bước này cần đăng nhập.',
        'Đơn in có thể được giao cho một xưởng in trong hệ thống. Xưởng được giao xem được thông tin cần thiết của đơn đó để sản xuất và giao hàng.',
        'Nếu sản phẩm in không đạt, bạn có thể gửi yêu cầu bảo hành cho đơn của mình trong mục đơn hàng. Laytr1x xem xét từng yêu cầu.',
      ],
    },
    {
      title: 'Tệp thiết kế số',
      items: [
        'Tệp mua được mở quyền tải trong thư viện của tài khoản sau khi thanh toán của đơn được xác nhận.',
        'Đường dẫn tải chỉ có hiệu lực trong thời gian ngắn và được tạo lại mỗi lần tải. Không chia sẻ đường dẫn hoặc tài khoản cho người khác.',
      ],
    },
    {
      title: 'Bản quyền thương mại',
      paragraphs: [
        'Mua tệp là nhận quyền sử dụng theo loại giấy phép ghi ở sản phẩm, không phải mua lại bản quyền thiết kế. Nếu sản phẩm ghi là chưa khai báo giấy phép, đừng mặc định rằng bạn được dùng cho mục đích thương mại.',
      ],
      items: [
        'Giấy phép Tiêu chuẩn (cá nhân): chỉ dùng in cá nhân. Không được bán lại thành phẩm vật lý hoặc chia sẻ tệp nguồn.',
        'Giấy phép Thương mại: cho phép sản xuất và thương mại hóa thành phẩm vật lý.',
      ],
    },
    {
      title: 'Nội dung bạn đăng hoặc gửi',
      items: [
        'Khi đăng hoặc gửi tệp, hình ảnh, mô tả, bạn xác nhận mình có quyền sử dụng chúng và chúng không xâm phạm quyền của người khác.',
        'Tác giả gửi sản phẩm ở trạng thái chờ duyệt; chỉ Laytr1x công bố sản phẩm lên sàn.',
        'Đánh giá được kiểm duyệt trước khi hiển thị công khai.',
      ],
    },
    {
      title: 'Hoàn tiền',
      items: [
        'Hoàn tiền do quản trị viên Laytr1x thực hiện. Hệ thống hiện chỉ hỗ trợ hoàn toàn bộ giá trị đơn, không hoàn một phần.',
        'Khi đơn đã được hoàn tiền, quyền tải tệp số của đơn đó bị thu hồi.',
      ],
    },
  ],
};

export const PRIVACY_DOCUMENT: LegalDocument = {
  path: PRIVACY_PATH,
  title: 'Chính sách bảo mật',
  intro: 'Chính sách này mô tả dữ liệu Laytr1x thu thập, nơi dữ liệu được lưu và ai xem được.',
  sections: [
    {
      title: 'Dữ liệu chúng tôi thu thập',
      items: [
        'Tài khoản: email, mật khẩu (do dịch vụ xác thực xử lý), tên hiển thị, loại tài khoản.',
        'Hồ sơ bạn tự điền: số điện thoại, tên doanh nghiệp, mã số thuế, địa chỉ.',
        'Đơn hàng: họ tên, số điện thoại, email, địa chỉ nhận hàng, ghi chú, thông tin xuất hóa đơn, sản phẩm và tuỳ chọn đã đặt, số tiền, trạng thái thanh toán.',
        'Báo giá bạn bấm lưu: tên tệp, vật liệu, thông số in, thể tích và giá ước tính.',
        'Yêu cầu thiết kế CAD: họ tên, số điện thoại, email, công ty, mô tả ý tưởng, vật liệu, ngân sách, thời hạn mong muốn và trao đổi liên quan.',
        'Yêu cầu bảo hành và đánh giá bạn gửi.',
        'Tác giả và xưởng in: thông tin hồ sơ; tác giả còn có thông tin nhận tiền (ngân hàng, số tài khoản, mã số thuế); xưởng có địa chỉ, liên hệ và thiết bị.',
      ],
    },
    {
      title: 'Tệp 3D và hình ảnh',
      items: [
        'Tệp bạn mở ở màn báo giá được phân tích trong trình duyệt và chỉ được tải lên khi bạn thêm vào giỏ hoặc đặt in. Tệp nằm trong kho riêng tư; bạn, quản trị viên Laytr1x và xưởng được giao đơn đã thanh toán tải được. Ở màn tuỳ biến, ứng dụng chỉ ghi nhận tên tệp logo.',
        'Tệp CAD tác giả đăng bán được lưu trong kho riêng tư. Ảnh sản phẩm được lưu trong kho công khai, ai có đường dẫn đều xem được.',
      ],
    },
    {
      title: 'Mục đích sử dụng',
      items: [
        'Tạo và quản lý tài khoản; xử lý, sản xuất, giao và đối soát đơn hàng.',
        'Cấp quyền tải tệp đã mua; phản hồi yêu cầu thiết kế và bảo hành.',
        'Thanh toán cho tác giả và xưởng in.',
      ],
    },
    {
      title: 'Ai xem được dữ liệu',
      items: [
        'Quản trị viên Laytr1x xem được dữ liệu cần thiết để vận hành.',
        'Xưởng in được giao đơn xem được thông tin của đơn đó, gồm họ tên, số điện thoại và địa chỉ nhận hàng.',
        'Yêu cầu thiết kế chưa có người nhận: tác giả chỉ thấy tiêu đề, ngân sách, thời hạn và thông số kỹ thuật, không thấy thông tin liên hệ. Tác giả nhận yêu cầu sẽ xem được toàn bộ nội dung, gồm thông tin liên hệ.',
        'Nội dung công khai: sản phẩm đã công bố, hồ sơ công khai của tác giả và đánh giá đã được duyệt.',
      ],
    },
    {
      title: 'Nơi lưu trữ',
      items: [
        'Dữ liệu tài khoản, đơn hàng và tệp được lưu trên Supabase, nhà cung cấp dịch vụ cơ sở dữ liệu, xác thực và lưu trữ tệp. Quyền đọc được giới hạn theo tài khoản và vai trò.',
        'Trình duyệt của bạn lưu phiên đăng nhập và giỏ hàng (bộ nhớ cục bộ). Một số màn quản trị, tác giả, xưởng có thể lưu thêm bản đệm dữ liệu vận hành. Bạn có thể xoá trong cài đặt trình duyệt; khi đó sẽ mất giỏ hàng và phải đăng nhập lại.',
        'Website hiện không nhúng công cụ phân tích hành vi hay quảng cáo của bên thứ ba.',
        'Trợ lý tự động trên trang không lưu và không gửi nội dung bạn nhập.',
      ],
    },
    {
      title: 'Chỉnh sửa và xoá dữ liệu',
      paragraphs: [
        'Bạn xem và sửa thông tin hồ sơ ở trang Tài khoản. Ứng dụng hiện chưa có chức năng tự xoá tài khoản.',
      ],
    },
  ],
};
