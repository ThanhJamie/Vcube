import React, { useState } from 'react';
import { Order } from '../../types';
import { Icon, Button, Badge, Card } from '@frontend/ui';
import { EMPTY_VALUE, formatCurrency, formatDateTime } from '../lib/format';
import { safeImageUrl } from '../lib/productImage';
import { TransferInstructionsCard } from '../components/orders/TransferInstructionsCard';

/**
 * `Order.date` đến từ HAI nguồn khác nhau:
 *   * `/checkout` ghi một CHUỖI HIỂN THỊ (`dd/mm/yyyy hh:mm` theo `toLocaleDateString`).
 *   * Đơn ĐỌC LẠI từ DB mang ISO/timestamptz (cột `orders.date` → `rowToOrder` ở mappers).
 * Chỉ định dạng lại giá trị ISO; chuỗi đã là bản hiển thị thì giữ nguyên — đem `new Date()` đi
 * đoán `dd/mm` sẽ bị đọc thành `mm/dd`, tức là HIỂN SAI NGÀY. Giá trị trống hoặc không đọc
 * được thì in nguyên văn thứ đang có, KHÔNG bịa một ngày.
 *
 * (Đây là bản sao có chủ đích ở `InvoiceModal.tsx`; gộp lại cần sửa `src/frontend/lib/format.ts`,
 * nằm ngoài phạm vi 2 file này.)
 */
function orderDateText(value: string | null | undefined): string {
  const raw = (value ?? '').trim();
  if (!raw) return EMPTY_VALUE;
  if (!/^\d{4}-\d{2}-\d{2}([T ]|$)/.test(raw)) return raw;
  const formatted = formatDateTime(raw);
  return formatted === EMPTY_VALUE ? raw : formatted;
}

import { PrintFileNotice } from '../components/checkout/PrintFileNotice';

interface OrderSuccessViewProps {
  order: Order;
  onNavigate: (screen: string, payload?: any) => void;
  onOpenInvoice: (order: Order) => void;
}

export const OrderSuccessView: React.FC<OrderSuccessViewProps> = ({
  order,
  onNavigate,
  onOpenInvoice
}) => {
  const [copiedToken, setCopiedToken] = useState(false);

  const hasDigitalItems = order.items.some(i => i.type === 'digital');
  const hasPhysicalItems = order.items.some(i => i.type === 'physical');

  // Trạng thái thanh toán ĐỌC TỪ ĐƠN ĐÃ LƯU, không suy diễn.
  const isCod = order.payment?.status === 'cod' || /cod/i.test(order.payment?.method || '');
  const isPaid = order.payment?.isPaid === true || order.payment?.status === 'paid';
  // D4: COD không còn được coi là đã thanh toán — chỉ đơn ĐÃ thu tiền mới vào sản xuất.
  const canStartProduction = isPaid;

  return (
    <div className="min-h-dvh bg-canvas text-fg py-8 sm:py-12 px-4 sm:px-6 md:px-12">
      <div className="max-w-3xl mx-auto space-y-6 sm:space-y-8">
        {/* Main Success Card — reading template (§4.3 v3): soft panel */}
        <Card variant="soft" padding="lg" className="mx-auto max-w-3xl text-center space-y-6 sm:p-8">
          {/* Success Icon */}
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-positive-tint text-positive">
            <Icon name="check_circle" size={24} />
          </div>

          <div>
            <div className="flex items-center justify-center gap-2 font-mono text-xs uppercase tracking-wider text-fg-muted mb-2">
              <span className="w-2 h-2 rounded-full bg-positive"></span>
              <span>Đơn Hàng Đã Được Khởi Tạo Thành Công</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-fg">
              Xác Nhận Đơn Hàng Thành Công
            </h1>
            <p className="text-xs font-mono text-fg-subtle mt-2">
              Mã đơn: <strong className="text-fg text-sm tabular-nums">{order.orderNumber}</strong> • Ngày tạo: {orderDateText(order.date)}
            </p>
          </div>

          <PrintFileNotice items={order.items} />

          {/* Guest Checkout Access Token Badge */}
          {order.secureAccessToken && (
            <div className="rounded-lg border border-dashed border-line bg-surface-muted p-4 text-left space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-fg-muted flex items-center gap-1.5 uppercase tracking-wider">
                  <Icon name="key" size={16} className="text-fg-muted" />
                  <span>Mã tra cứu khách vãng lai</span>
                </span>
                <Badge variant="neutral" size="sm">
                  Không Cần Mật Khẩu
                </Badge>
              </div>
              <p className="text-xs text-fg-muted font-sans">
                Bạn đang đặt hàng ở chế độ Khách Vãng Lai. Hãy lưu mã này để tra cứu trạng thái in và tiến độ đơn hàng bất kỳ lúc nào:
              </p>
              <div className="flex items-center gap-2 pt-1">
                <code className="px-3 py-2 bg-surface border border-line rounded-md text-xs font-mono font-semibold text-fg select-all flex-1 truncate">
                  {order.secureAccessToken}
                </code>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    navigator.clipboard?.writeText(order.secureAccessToken!);
                    setCopiedToken(true);
                    setTimeout(() => setCopiedToken(false), 2000);
                  }}
                  leadingIcon={<Icon name={copiedToken ? 'check' : 'content_copy'} size={16} />}
                >
                  <span>{copiedToken ? 'Đã chép' : 'Sao chép'}</span>
                </Button>
              </div>
            </div>
          )}

          {/* OPS-01 — hướng dẫn thanh toán đọc từ SNAPSHOT của chính đơn (không đọc app_settings). */}
          <TransferInstructionsCard order={order} />

          {/* Next-steps stepper — trạng thái lấy từ ĐƠN ĐÃ LƯU, không hứa trước.
              OT-08: trước đây màn này khẳng định "Thanh toán — Đã xác nhận" cho một
              đơn vừa tạo trong trình duyệt vài trăm ms trước đó. */}
          <div className="py-6 border-y border-line-subtle grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs font-mono">
            {/* Stage 1 — phụ thuộc phương thức thanh toán thật */}
            <div className={`space-y-1.5 p-3 rounded-lg border ${
              isPaid ? 'bg-positive-tint border-positive/20' : 'bg-warning-tint border-warning/20'
            }`}>
              <div className={`mx-auto grid size-6 place-items-center text-xs font-bold rounded-full ${
                isPaid ? 'bg-positive text-primary-fg' : 'bg-warning text-primary-fg'
              }`}>
                {isPaid ? <Icon name="check" size={14} aria-hidden="true" /> : <Icon name="warning" size={14} aria-hidden="true" />}
              </div>
              <p className={`font-bold text-xs ${isPaid ? 'text-positive' : 'text-warning'}`}>1. Thanh toán</p>
              <p className={`text-xs ${isPaid ? 'text-positive' : 'text-warning'}`}>
                {isPaid
                  ? ('Đã xác nhận')
                  : isCod
                  ? ('COD chưa bật — chờ xác nhận thanh toán.')
                  : ('Đang chờ thanh toán')}
              </p>
            </div>

            {/* Stage 2 — chỉ "đang duyệt" khi đơn đã qua bước thanh toán */}
            <div className={`space-y-1.5 p-3 rounded-lg border ${
              canStartProduction
                ? 'bg-info-tint border-info/20'
                : 'bg-surface-muted border-line'
            }`}>
              <div className={`mx-auto grid size-6 place-items-center text-xs font-bold rounded-full ${
                canStartProduction ? 'bg-primary text-primary-fg' : 'bg-line text-fg-muted'
              }`}>
                2
              </div>
              <p className={`font-bold text-xs ${canStartProduction ? 'text-fg' : 'text-fg-muted'}`}>{'2. Duyệt tệp & cắt lớp'}</p>
              <p className={canStartProduction ? 'text-xs text-info' : 'text-xs text-fg-muted'}>
                {canStartProduction
                  ? ('Xưởng sẽ tiếp nhận')
                  : ('Chờ xác nhận thanh toán')}
              </p>
            </div>

            {/* Stage 3 */}
            <div className="space-y-1.5 p-3 rounded-lg bg-surface-muted border border-line">
              <div className="mx-auto grid size-6 place-items-center bg-line text-fg-muted text-xs font-bold rounded-full">
                3
              </div>
              <p className="font-bold text-xs text-fg-muted">3. Lên bàn in 3D</p>
              <p className="text-xs text-fg-muted">Chưa gán máy in</p>
            </div>

            {/* Stage 4 — không hứa hẹn dung sai khi chưa có hồ sơ đo kiểm */}
            <div className="space-y-1.5 p-3 rounded-lg bg-surface-muted border border-line">
              <div className="mx-auto grid size-6 place-items-center bg-line text-fg-muted text-xs font-bold rounded-full">
                4
              </div>
              <p className="font-bold text-xs text-fg-muted">4. Giao hàng</p>
              <p className="text-xs text-fg-muted">Chưa có mã vận đơn</p>
            </div>
          </div>

          {/* Instant Digital CAD Download Box (If order contains CAD items) */}
          {hasDigitalItems && (
            <div className="p-4 bg-surface-muted border border-line rounded-lg flex flex-col sm:flex-row items-center justify-between gap-3 text-left">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-md bg-primary text-primary-fg flex items-center justify-center shrink-0">
                  <Icon name="folder_zip" size={20} />
                </div>
                <div>
                  <h4 className="font-bold text-xs text-fg">Bản quyền tệp CAD trong đơn</h4>
                  <p className="text-xs text-fg-muted font-mono">
                    Tệp nằm trong Kho Tệp CAD. Tình trạng tải trực tiếp hiển thị theo quyền thực tế của từng tệp.
                  </p>
                </div>
              </div>
              {order.secureAccessToken ? (
                // Đơn khách (guest): `order_files`/Storage chỉ khớp `user_id` — KHÔNG có đường
                // "đăng nhập bằng email đặt hàng" để mở tệp. Đường đúng: gắn đơn khách vào tài khoản.
                <p className="text-xs font-mono text-fg-muted max-w-[18rem] text-left sm:text-right">
                  Nếu bạn đặt hàng với tư cách khách, hãy đăng nhập/đăng ký tài khoản rồi vào Tài khoản → “Liên kết
                  đơn khách”, nhập mã đơn + mã truy cập để mở quyền tải.
                </p>
              ) : (
                <Button
                  size="md"
                  variant="primary"
                  onClick={() => onNavigate('assets')}
                  leadingIcon={<Icon name="download" size={18} />}
                >
                  <span>Mở Kho Tệp CAD</span>
                </Button>
              )}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 pt-2 font-mono">
            {hasPhysicalItems && (
              <Button
                size="lg"
                variant="primary"
                className="w-full sm:w-auto font-mono"
                onClick={() => onNavigate('tracking', { orderId: order.id, token: order.secureAccessToken })}
                leadingIcon={<Icon name="sensors" size={18} />}
              >
                <span>THEO DÕI TIẾN ĐỘ ĐƠN HÀNG</span>
              </Button>
            )}

            <Button
              size="lg"
              variant="secondary"
              className="w-full sm:w-auto font-mono"
              onClick={() => onOpenInvoice(order)}
              leadingIcon={<Icon name="receipt_long" size={18} />}
            >
              <span>Xem / In hoá đơn</span>
            </Button>
          </div>
        </Card>

        {/* Order Details & Summary Card */}
        <Card variant="soft" padding="md" className="sm:p-6 space-y-5">
          <h2 className="flex items-center gap-2 border-b border-line-subtle pb-3 font-mono text-sm font-semibold uppercase tracking-wider text-fg">
            <Icon name="inventory_2" size={18} className="text-fg-muted" />
            <span>Danh Sách Linh Kiện & Dịch Vụ ({order.items.length})</span>
          </h2>

          <div className="divide-y divide-line-subtle">
            {order.items.map((item) => (
              <div key={item.id} className="py-3.5 flex items-center justify-between text-xs font-mono">
                <div className="flex items-center gap-3.5 truncate">
                  {safeImageUrl(item.image) ? (
                    <img
                      src={safeImageUrl(item.image)}
                      alt={item.name}
                      className="w-12 h-12 rounded-md object-cover border border-line bg-surface-muted shrink-0"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex w-12 h-12 shrink-0 items-center justify-center rounded-md border border-line bg-surface-muted text-fg-subtle"
                    >
                      <Icon name="photo_library" size={18} />
                    </span>
                  )}
                  <div className="truncate">
                    <h3 className="font-bold text-xs text-fg truncate">{item.name}</h3>
                    <p className="text-xs text-fg-subtle">
                      {item.type === 'digital' ? 'Bản quyền CAD (.STL + .STEP)' : `${item.quantity}x • ${item.material} • ${item.color || ''}`}
                    </p>
                  </div>
                </div>
                <span className="font-bold text-xs text-fg shrink-0 ml-3 font-mono tabular-nums text-right">
                  {formatCurrency(item.price * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-line-subtle flex items-center justify-between text-xs font-mono">
            <span className="text-xs text-fg-subtle uppercase">Phương thức thanh toán:</span>
            <span className="font-bold text-fg">{order.payment.method || '—'}</span>
          </div>

          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-xs text-fg-subtle uppercase">Tổng tiền đơn hàng:</span>
            <span className="font-mono font-semibold text-base sm:text-lg text-fg tabular-nums text-right">
              {formatCurrency(order.payment.total)}
            </span>
          </div>
        </Card>
      </div>
    </div>
  );
};
