/** Nhãn và hệ quả của việc đổi vai trò — chỉ viết điều RLS/trigger hiện tại thực sự làm. */

export const ROLE_OPTIONS = ['customer', 'designer', 'lab', 'admin'] as const;
export type RoleOption = (typeof ROLE_OPTIONS)[number];

const ROLE_LABELS: Record<string, string> = {
  customer: 'Khách hàng',
  designer: 'Tác giả 3D',
  lab: 'Xưởng in',
  workshop: 'Xưởng in',
  admin: 'Quản trị viên',
};

export const roleLabel = (role: string): string => ROLE_LABELS[role] ?? role;

const GAINS: Record<RoleOption, string[]> = {
  customer: ['Tài khoản trở về quyền của khách mua hàng.'],
  designer: [
    'Được đăng tải mô hình (quản trị viên vẫn là người xuất bản).',
    'Hồ sơ nhà thiết kế được tạo nếu chưa có; hồ sơ cũ giữ nguyên trạng thái.',
  ],
  lab: [
    'Được vào cổng xưởng in; chỉ xử lý đơn và yêu cầu bảo hành của đơn được giao cho xưởng.',
    'Chưa đủ để nhận đơn: người này phải nộp hồ sơ xưởng và được duyệt, khi đó mới có mã đối tác.',
  ],
  admin: [
    'Toàn quyền quản trị: đơn hàng, thanh toán, hoàn tiền, giá, dữ liệu khách hàng.',
    'Người này đổi hoặc gỡ được vai trò của người khác, kể cả của bạn.',
  ],
};

const LOSSES: Record<string, string> = {
  admin: 'Mất toàn bộ quyền quản trị.',
  designer:
    'Hồ sơ nhà thiết kế và sản phẩm được giữ lại; tài khoản vẫn sửa, xoá được sản phẩm chưa xuất bản của mình.',
  lab: 'Hồ sơ xưởng và mã đối tác không bị xoá: tài khoản vẫn đọc, cập nhật được đơn đã giao cho xưởng đến khi đơn được chuyển đi.',
};

export function roleConsequences(from: string, to: RoleOption): string[] {
  const loss = LOSSES[from === 'workshop' ? 'lab' : from];
  return [
    ...GAINS[to],
    ...(loss ? [loss] : []),
    'Máy chủ áp dụng ngay; giao diện của người đó cập nhật khi tải lại trang.',
  ];
}
