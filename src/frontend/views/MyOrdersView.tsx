import React, { useState } from 'react';
import { Order } from '@/types';
import { OrderProgress, mesStage, stageIndexFromStatus } from '../components/OrderProgress';
import { Icon, Button, Badge, Card, Modal, Field, Input, Select, EmptyState, Skeleton, type BadgeVariant } from '@frontend/ui';
import { formatCurrency, formatDateTime } from '../lib/format';
import { isFabricatedImage } from '../lib/productImage';
import { useWarrantyClaimSubmit } from '@frontend/hooks/useOrdersData';
import { isMockMarketplace } from '@backend/marketplace/mode';

interface MyOrdersViewProps {
  orders: Order[];
  onNavigate: (screen: string, payload?: any) => void;
  onOpenInvoice: (order: Order) => void;
  /** OPS-35 — đang nạp đơn từ DB. */
  loading?: boolean;
  /** OPS-35 — lần nạp gần nhất thất bại (mạng/RLS). */
  error?: boolean;
  /** OPS-35 — thử nạp lại danh sách. */
  onRetry?: () => void;
}

interface WarrantyClaimState {
  isOpen: boolean;
  order: Order | null;
  issueType: 'tolerance' | 'surface' | 'material' | 'strength';
  measuredDeviation: string;
  notes: string;
  submitted: boolean;
  submitting: boolean;
  error: string | null;
  /** `warranty_claims.id` THẬT do DB sinh sau khi gửi thành công. */
  claimId: string | null;
}

/**
 * Snapshot hướng dẫn chuyển khoản đã lưu trên ĐƠN (OPS-07). `Order['payment']` hiện chưa
 * khai trường này (types nằm ngoài phạm vi task) nên đọc bằng kiểu cấu trúc: thiếu
 * snapshot ⇒ `null`. TUYỆT ĐỐI không đọc `app_settings` hiện tại và không bịa số tài khoản;
 * thiếu snapshot thì CTA chỉ hứa "xem chi tiết đơn".
 */
interface TransferInstructionSnapshot {
  configured?: boolean;
  bankName?: string | null;
  bankAccount?: string | null;
  accountHolder?: string | null;
  amount?: number | null;
  transferContent?: string | null;
}

function readTransferSnapshot(order: Order): TransferInstructionSnapshot | null {
  const raw = (order.payment as Order['payment'] & { transferInstructions?: unknown })
    .transferInstructions;
  if (!raw || typeof raw !== 'object') return null;
  return raw as TransferInstructionSnapshot;
}

export const MyOrdersView: React.FC<MyOrdersViewProps> = ({
  orders,
  onNavigate,
  onOpenInvoice,
  loading = false,
  error = false,
  onRetry
}) => {
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const { submit: submitWarrantyClaim } = useWarrantyClaimSubmit();
  // Mock (M1-04): bảo hành cần dịch vụ DB thật ⇒ ẩn hành động, không giả "đã gửi".
  const mockMode = isMockMarketplace();
  const [warrantyModal, setWarrantyModal] = useState<WarrantyClaimState>({
    isOpen: false,
    order: null,
    issueType: 'tolerance',
    // OT-10: KHÔNG prefill một số đo khách chưa từng đo. Trường này bắt buộc và trống.
    measuredDeviation: '',
    notes: '',
    submitted: false,
    submitting: false,
    error: null,
    claimId: null
  });
  const [reorderSuccessId, setReorderSuccessId] = useState<string | null>(null);

  /**
   * OPS-35 — phân biệt "đang tải" / "lỗi tải" / "rỗng thật". Lỗi + còn danh sách cũ thì
   * KHÔNG thay danh sách, chỉ cảnh báo; "Bạn chưa có đơn hàng" chỉ hiện khi đã nạp xong
   * và không lỗi.
   */
  const showLoading = loading && orders.length === 0;
  const showError = error && orders.length === 0;
  const showWarning = error && orders.length > 0;
  /** Ẩn ô tìm kiếm/tab lọc khi chưa có dữ liệu để lọc (tránh tab "0 đơn" gây hiểu sai). */
  const showDataChrome = !showLoading && !showError;

  /**
   * Nhãn tab lọc lấy từ CÙNG nguồn pipeline (`MES_PIPELINE_STAGES`) — không tự đặt
   * "Đang in"/"QC" rồi lệch với nhãn khách/lab/admin nhìn thấy.
   */
  const stageText = (id: string, key: 'label' | 'shortLabel' = 'label') => mesStage(id)?.[key] ?? '—';

  const filterTabs = [
    { id: 'all', label: 'Tất cả đơn', count: orders.length },
    { id: 'pending_payment', label: 'Chờ thanh toán', count: orders.filter(o => o.status === 'pending_payment').length },
    { id: 'printing', label: stageText('printing'), count: orders.filter(o => o.status === 'printing' || o.status === 'processing').length },
    { id: 'post_processing', label: `${stageText('post_cure', 'shortLabel')} & ${stageText('qc_check', 'shortLabel')}`, count: orders.filter(o => o.status === 'post_processing' || o.status === 'packaging').length },
    { id: 'shipping', label: 'Đang vận chuyển', count: orders.filter(o => o.status === 'shipping').length },
    { id: 'completed', label: 'Đã hoàn thành', count: orders.filter(o => o.status === 'completed').length },
    { id: 'cancelled', label: 'Đã hủy', count: orders.filter(o => o.status === 'cancelled').length },
  ];

  const filteredOrders = orders.filter((ord) => {
    if (activeFilter === 'pending_payment' && ord.status !== 'pending_payment') return false;
    if (activeFilter === 'printing' && ord.status !== 'printing' && ord.status !== 'processing') return false;
    if (activeFilter === 'post_processing' && ord.status !== 'post_processing' && ord.status !== 'packaging') return false;
    if (activeFilter === 'shipping' && ord.status !== 'shipping') return false;
    if (activeFilter === 'completed' && ord.status !== 'completed') return false;
    if (activeFilter === 'cancelled' && ord.status !== 'cancelled') return false;

    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      const matchNumber = ord.orderNumber.toLowerCase().includes(q);
      const matchItems = ord.items.some(i => i.name.toLowerCase().includes(q) || (i.material && i.material.toLowerCase().includes(q)));
      const matchTracking = ord.carrier?.trackingCode?.toLowerCase().includes(q);
      if (!matchNumber && !matchItems && !matchTracking) return false;
    }
    return true;
  });

  const handleReorder = (order: Order) => {
    setReorderSuccessId(order.id);
    setTimeout(() => {
      setReorderSuccessId(null);
      onNavigate('tool_3d', { reorderItems: order.items, reorderOrderNumber: order.orderNumber });
    }, 1200);
  };

  const handleOpenWarranty = (order: Order) => {
    setWarrantyModal({
      isOpen: true,
      order,
      issueType: 'tolerance',
      measuredDeviation: '',
      notes: '',
      submitted: false,
      submitting: false,
      error: null,
      claimId: null
    });
  };

  /**
   * Ghi yêu cầu bảo hành THẬT vào `warranty_claims` qua service. Không dựng mã hồ sơ
   * giả: chỉ hiển thị id do DB trả về, kèm trạng thái chờ xưởng tiếp nhận (không hứa SLA).
   */
  const handleSubmitWarranty = async (e: React.FormEvent) => {
    e.preventDefault();
    const { order, issueType, measuredDeviation, notes, submitting } = warrantyModal;
    if (!order || submitting) return;

    setWarrantyModal(prev => ({ ...prev, submitting: true, error: null }));
    const res = await submitWarrantyClaim({
      orderId: order.id,
      issueType,
      measuredDeviation,
      notes
    });

    if (res.success) {
      setWarrantyModal(prev => ({
        ...prev,
        submitting: false,
        submitted: true,
        claimId: res.data.id
      }));
      return;
    }

    setWarrantyModal(prev => ({ ...prev, submitting: false, error: res.error }));
  };

  const closeWarrantyModal = () => {
    setWarrantyModal({
      isOpen: false,
      order: null,
      issueType: 'tolerance',
      measuredDeviation: '',
      notes: '',
      submitted: false,
      submitting: false,
      error: null,
      claimId: null
    });
  };

  const getStatusBadge = (status: Order['status']): { label: string; variant: BadgeVariant } => {
    switch (status) {
      case 'printing':
      case 'processing':
        return { label: 'Đang Gia Công In 3D', variant: 'info' };
      case 'post_processing':
      case 'packaging':
        return { label: 'Xử Lý Bề Mặt / QC', variant: 'warning' };
      case 'shipping':
        return { label: 'Đang Giao Hàng', variant: 'info' };
      case 'completed':
        return { label: 'Đã Hoàn Thành', variant: 'success' };
      case 'pending_payment':
        return { label: 'Chờ Thanh Toán', variant: 'danger' };
      case 'cancelled':
        return { label: 'Đã Hủy Đơn', variant: 'neutral' };
      default:
        return { label: 'Đang Tiếp Nhận', variant: 'neutral' };
    }
  };

  return (
    <div className="min-h-dvh bg-canvas text-fg py-6 sm:py-10 px-4 sm:px-6 md:px-12 font-sans">
      <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8">
        {/* Header Title & Search */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 sm:gap-6 pb-6 border-b border-line">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="technical" size="sm" className="font-mono uppercase tracking-wider">
                Hồ sơ gia công của khách hàng
              </Badge>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-fg">
              Lịch Sử Đơn Hàng & Gia Công Kỹ Thuật
            </h1>
            <p className="text-xs sm:text-sm text-fg-muted mt-1">
              Theo dõi trạng thái gia công của từng đơn và xem lại chứng từ đã phát hành.
            </p>
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => onNavigate('/orders/requests')} leadingIcon={<Icon name="design_services" size={16} />}>
              Yêu cầu thiết kế của tôi
            </Button>
          </div>

          {showDataChrome && (
          <Field
            hideLabel
            label="Tìm đơn hàng theo mã đơn, mã vận đơn hoặc tên chi tiết"
            className="relative w-full md:w-80"
          >
            {(control) => (
              <>
                <Input {...control} type="text" className="pl-9"
                  placeholder="Tìm theo mã đơn, mã vận đơn, tên chi tiết..."
                  value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
                <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" />
              </>
            )}
          </Field>
          )}
        </div>

        {/* 7 Status Filter Tabs — ẩn khi chưa có dữ liệu để lọc (OPS-35). */}
        {showDataChrome && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 font-sans no-scrollbar">
          {filterTabs.map((tab) => {
            const isActive = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveFilter(tab.id)}
                aria-pressed={isActive}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors duration-200 flex items-center gap-1.5 border cursor-pointer max-md:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                  isActive
                    ? 'bg-primary text-primary-fg border-primary'
                    : 'bg-surface text-fg-muted border-line hover:text-fg hover:bg-surface-muted'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-xs font-mono px-1.5 py-0.5 rounded-full tabular-nums ${
                    isActive ? 'bg-primary-fg/20 text-primary-fg' : 'bg-surface-muted text-fg-muted'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
        )}

        {/* OPS-35 — lỗi tải khi ĐÃ có danh sách cũ: cảnh báo + giữ nguyên list. */}
        {showWarning && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/30 bg-warning-tint px-3 py-2 text-xs text-warning"
          >
            <span className="flex items-center gap-2">
              <Icon name="warning" size={16} className="shrink-0" />
              Không tải được đơn mới; danh sách bên dưới có thể cũ.
            </span>
            <Button
              variant="secondary"
              size="sm"
              loading={loading}
              loadingLabel="Đang tải…"
              onClick={() => onRetry?.()}
              leadingIcon={<Icon name="refresh" size={14} />}
            >
              Thử lại
            </Button>
          </div>
        )}

        {/* Orders Listing — OPS-35: loading/error/rỗng là ba trạng thái loại trừ nhau. */}
        {showLoading ? (
          <div className="space-y-5 sm:space-y-6" aria-busy="true">
            <p role="status" className="sr-only">Đang tải danh sách đơn hàng…</p>
            {[0, 1].map((cardIndex) => (
              <Card key={cardIndex} variant="soft" padding="md" className="sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Skeleton variant="text" width="12rem" />
                  <Skeleton variant="text" width="7rem" />
                </div>
                <Skeleton variant="rect" height="4.5rem" rounded="lg" />
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {[0, 1, 2].map((tileIndex) => (
                    <Skeleton key={tileIndex} variant="rect" height="3.25rem" rounded="lg" />
                  ))}
                </div>
              </Card>
            ))}
          </div>
        ) : showError ? (
          <div role="alert">
            <EmptyState
              bordered
              icon={<Icon name="error" size={20} />}
              title="Không tải được đơn hàng"
              description="Không kết nối được tới máy chủ dữ liệu, hoặc tài khoản không có quyền đọc đơn. Danh sách trống KHÔNG có nghĩa là bạn chưa có đơn — hãy kiểm tra mạng rồi thử lại."
              action={(
                <Button
                  variant="primary"
                  size="md"
                  loading={loading}
                  loadingLabel="Đang tải…"
                  onClick={() => onRetry?.()}
                  leadingIcon={<Icon name="refresh" size={18} />}
                >
                  Thử lại
                </Button>
              )}
            />
          </div>
        ) : orders.length === 0 ? (
          <EmptyState
            live
            icon={<Icon name="receipt_long" size={20} />}
            title="Bạn chưa có đơn hàng nào"
            description="Đơn đặt in 3D hoặc bản quyền tệp CAD sẽ xuất hiện tại đây ngay sau khi bạn hoàn tất thanh toán."
            action={(
              <Button
                variant="primary"
                size="md"
                onClick={() => onNavigate('explore')}
                leadingIcon={<Icon name="explore" size={18} />}
              >
                Khám phá kho bản vẽ
              </Button>
            )}
          />
        ) : filteredOrders.length === 0 ? (
          <EmptyState
            bordered
            live
            icon={<Icon name="receipt_long" size={20} />}
            title="Không tìm thấy đơn hàng nào phù hợp"
            description="Thử thay đổi bộ lọc trạng thái hoặc từ khoá tìm kiếm mã đơn / tên chi tiết."
            action={(
              <Button
                variant="primary"
                size="md"
                onClick={() => onNavigate('quote')}
                leadingIcon={<Icon name="add" size={18} />}
              >
                Tạo báo giá in 3D mới
              </Button>
            )}
          />
        ) : (
          <div className="space-y-5 sm:space-y-6">
            {filteredOrders.map((ord) => {
              const statusBadge = getStatusBadge(ord.status);
              // Nấc đến từ DB; nếu DB không có thì suy từ trạng thái qua ĐÚNG helper của
              // OrderProgress (một nguồn pipeline) — không bịa tiến độ lớp.
              const stageIdx = ord.statusStageIndex ?? stageIndexFromStatus(ord.status);
              // Đơn chỉ gồm tệp số: không có dây chuyền in và không có địa chỉ giao vật lý.
              const isDigitalOnly = ord.items.length > 0 && ord.items.every((item) => item.type === 'digital');
              // Chỉ hứa "theo dõi hành trình" khi đơn thật sự có mã vận đơn.
              const hasTrackingCode = Boolean(ord.carrier?.trackingCode);
              // OPS-34/OPS-07 — nhãn thanh toán & CTA phải phản ánh đúng dữ liệu của ĐƠN.
              const isRefunded = ord.payment.status === 'refunded';
              const isCancelled = ord.status === 'cancelled' || ord.payment.status === 'cancelled';
              const isCod = !isCancelled && !isRefunded && ord.payment.status === 'cod';
              const isPendingPayment = ord.status === 'pending_payment';
              const isShipping = ord.status === 'shipping';
              const isCompleted = ord.status === 'completed';
              // Chỉ đơn chờ chuyển khoản mới cần hướng dẫn. Snapshot thiếu/không configured
              // ⇒ CTA chỉ hứa "xem chi tiết đơn" (OPS-07: không hứa nội dung không tồn tại).
              const needsTransferGuide = isPendingPayment && !ord.payment.isPaid && !isCod;
              const transferSnapshot = needsTransferGuide ? readTransferSnapshot(ord) : null;
              const hasTransferGuide = transferSnapshot?.configured === true;
              const paymentStatusLabel = isRefunded
                ? 'Đã hoàn tiền'
                : isCancelled
                ? 'Đơn đã hủy — không cần thanh toán'
                : ord.payment.isPaid
                ? 'Đã thanh toán'
                : isCod
                ? 'COD — chưa hỗ trợ'
                : 'Chờ thanh toán';

              // CTA chính theo trạng thái — thao tác phụ gom vào menu "…".
              const primary: { label: string; icon: string; variant: 'primary' | 'secondary'; onClick: () => void } = isCancelled
                ? { label: 'Xem chi tiết đơn', icon: 'receipt_long', variant: 'primary', onClick: () => onNavigate('order_tracking', { order: ord }) }
                : isCod
                ? { label: 'Xem chi tiết đơn', icon: 'receipt_long', variant: 'primary', onClick: () => onNavigate('order_tracking', { order: ord }) }
                : needsTransferGuide && hasTransferGuide
                ? { label: 'Xem hướng dẫn thanh toán', icon: 'payments', variant: 'primary', onClick: () => onNavigate('order_tracking', { order: ord }) }
                : needsTransferGuide
                ? { label: 'Xem chi tiết đơn', icon: 'receipt_long', variant: 'primary', onClick: () => onNavigate('order_tracking', { order: ord }) }
                : isShipping
                ? hasTrackingCode
                  ? { label: 'Theo dõi hành trình', icon: 'local_shipping', variant: 'primary', onClick: () => onNavigate('order_tracking', { order: ord }) }
                  : { label: 'Xem chi tiết đơn', icon: 'receipt_long', variant: 'primary', onClick: () => onNavigate('order_tracking', { order: ord }) }
                : isCompleted
                ? { label: 'In lại đơn này', icon: 'replay', variant: 'primary', onClick: () => handleReorder(ord) }
                : { label: 'Xem tiến độ', icon: 'sensors', variant: 'primary', onClick: () => onNavigate('order_tracking', { order: ord }) };

              return (
                <Card key={ord.id} variant="soft" padding="md" className="sm:p-6 space-y-5">
                  {/* Card Header Row */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between pb-4 border-b border-line-subtle gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                        <h2 className="font-mono font-semibold text-sm text-fg tracking-tight tabular-nums">
                          {ord.orderNumber}
                        </h2>
                        <Badge variant={statusBadge.variant} dot>
                          {statusBadge.label}
                        </Badge>
                      </div>
                      <p className="text-xs text-fg-muted font-mono mt-1 truncate tabular-nums">
                        Đặt ngày {formatDateTime(ord.date)}
                        {ord.carrier?.trackingCode
                          ? ` • ${ord.carrier.name || 'Vận chuyển'}: ${ord.carrier.trackingCode}`
                          : ''}
                      </p>
                    </div>

                    <div className="text-left sm:text-right shrink-0">
                      <span className="text-xs text-fg-subtle uppercase tracking-wider block">
                        {paymentStatusLabel}
                      </span>
                      <span className="font-mono font-semibold text-base text-fg tabular-nums text-right">
                        {formatCurrency(ord.payment.total)}
                      </span>
                    </div>
                  </div>

                  {/* OPS-07 — dòng hướng dẫn ngắn chỉ khi ĐƠN có snapshot đã cấu hình; không
                      đọc `app_settings` hiện tại và không bịa ngân hàng/số tài khoản. */}
                  {needsTransferGuide && hasTransferGuide && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-info/20 bg-info-tint px-3 py-2 text-xs text-fg-muted font-mono">
                      <Icon name="account_balance" size={16} className="shrink-0 text-info" />
                      <span className="font-semibold text-fg">{transferSnapshot?.bankName || '—'}</span>
                      <span>STK: {transferSnapshot?.bankAccount || '—'}</span>
                      <span>ND: {ord.orderNumber}</span>
                      <span className="font-semibold text-fg tabular-nums">
                        {formatCurrency(transferSnapshot?.amount ?? ord.payment.total)}
                      </span>
                    </div>
                  )}

                  {/* 8-Stage Pipeline Progress Strip (Compact) — đơn tệp số KHÔNG có dây chuyền in. */}
                  <div className="rounded-lg border border-line-subtle bg-surface-muted p-4">
                    {isDigitalOnly ? (
                      <p className="flex items-start gap-2 text-xs font-mono text-fg-muted">
                        <Icon name="download" size={16} className="mt-0.5 shrink-0 text-fg-muted" />
                        <span>
                          {isCancelled
                            ? 'Đơn đã hủy — không có dây chuyền in 3D nào được chạy.'
                            : 'Đơn tệp số — không qua dây chuyền in 3D. Tệp được cấp trong Thư viện tệp sau khi thanh toán được xác nhận.'}
                        </span>
                      </p>
                    ) : (
                      <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono mb-3">
                      <span className="text-fg-muted font-semibold uppercase tracking-wider flex items-center gap-1.5">
                        <Icon name="precision_manufacturing" size={16} className="text-fg-muted" />
                        Tiến độ đơn hàng
                      </span>
                      {ord.status === 'printing' && (
                        <span className="text-info font-bold tabular-nums">
                          Đang đùn lớp:{' '}
                          {typeof ord.layerProgress === 'number' ? `${ord.layerProgress}%` : '—'}
                          {' • Dự kiến: '}
                          {ord.timeRemaining || '—'}
                        </span>
                      )}
                      {/* OT-07: chỉ công bố QC khi có biên bản đo kiểm được ghi. */}
                      {ord.status === 'completed' && (
                        <span className="text-fg-muted font-bold">Chưa có biên bản đo kiểm</span>
                      )}
                    </div>
                    <OrderProgress
                      currentStageIndex={stageIdx}
                      layerProgress={typeof ord.layerProgress === 'number' ? ord.layerProgress : undefined}
                      variant="compact"
                      status={ord.status}
                    />
                      </>
                    )}
                  </div>

                  {/* Ordered Parts Details */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {ord.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-3 bg-surface p-3 rounded-lg border border-line-subtle"
                      >
                        <div className="relative w-13 h-13 rounded-md border border-line shrink-0 overflow-hidden bg-surface-muted flex items-center justify-center text-fg-muted">
                          <Icon name="view_in_ar" size={20} />
                          {item.image && !isFabricatedImage(item.image) ? (
                            <img
                              src={item.image}
                              alt={item.name}
                              onError={(e) => { e.currentTarget.style.display = 'none'; }}
                              className="absolute inset-0 w-full h-full object-cover"
                            />
                          ) : null}
                        </div>
                        <div className="truncate text-xs">
                          <h4 className="font-bold text-xs sm:text-sm text-fg truncate">
                            {item.name}
                          </h4>
                          <p className="text-xs text-fg-subtle font-mono mt-0.5 truncate">
                            SL: {item.quantity}x • {item.material || '—'} • {item.color || '—'}
                          </p>
                          {item.customText && (
                            <span className="text-xs text-fg font-mono font-medium block truncate">
                              Khắc: "{item.customText}"
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Card Footer — địa chỉ + CTA chính & menu thao tác phụ */}
                  <div className="pt-4 border-t border-line-subtle flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="text-xs text-fg-muted min-w-0">
                      {isDigitalOnly ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Icon name="download" size={16} className="text-fg-subtle shrink-0" />
                          Tệp số — không giao vật lý
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <Icon name="local_shipping" size={16} className="text-fg-subtle shrink-0" />
                          Giao tới: {ord.shippingAddress.fullName || '—'}
                          {ord.shippingAddress.city ? ` (${ord.shippingAddress.city})` : ''}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 font-mono shrink-0">
                      {/* CTA chính theo trạng thái đơn */}
                      <Button
                        size="sm"
                        variant={primary.variant}
                        onClick={primary.onClick}
                        disabled={isCompleted && reorderSuccessId === ord.id}
                        leadingIcon={<Icon name={isCompleted && reorderSuccessId === ord.id ? 'check_circle' : primary.icon} size={16} />}
                      >
                        <span>{isCompleted && reorderSuccessId === ord.id ? 'Đang mở báo giá…' : primary.label}</span>
                      </Button>

                      {/* Thao tác phụ gom vào menu "…" */}
                      <details className="relative">
                        <summary
                          aria-label="Thao tác khác"
                          className="list-none [&::-webkit-details-marker]:hidden inline-flex items-center justify-center h-9 w-9 max-md:h-11 max-md:w-11 px-2 rounded-md border border-line-control bg-surface text-fg hover:bg-surface-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Icon name="more_horiz" size={18} />
                        </summary>
                        <div className="absolute right-0 z-panel mt-1 w-56 rounded-md border border-line-subtle bg-surface shadow-e2 p-1 space-y-0.5">
                          {(isPendingPayment || isCompleted) && (
                            <button type="button" onClick={() => onNavigate('order_tracking', { order: ord })} className="w-full text-left px-3 py-2 rounded-md text-sm font-medium text-fg hover:bg-surface-muted flex items-center gap-2 cursor-pointer max-md:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                              <Icon name="sensors" size={16} className="text-fg-muted" /> Xem tiến độ
                            </button>
                          )}
                          <button type="button" onClick={() => onOpenInvoice(ord)} className="w-full text-left px-3 py-2 rounded-md text-sm font-medium text-fg hover:bg-surface-muted flex items-center gap-2 cursor-pointer max-md:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            <Icon name="receipt_long" size={16} className="text-fg-muted" /> Hoá đơn
                          </button>
                          {!isCompleted && (
                            <button type="button" onClick={() => handleReorder(ord)} className="w-full text-left px-3 py-2 rounded-md text-sm font-medium text-fg hover:bg-surface-muted flex items-center gap-2 cursor-pointer max-md:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                              <Icon name="replay" size={16} className="text-fg-muted" /> In lại đơn
                            </button>
                          )}
                          {mockMode ? (
                            <span className="w-full px-3 py-2 rounded-md text-sm font-medium text-fg-subtle flex items-center gap-2">
                              <Icon name="verified_user" size={16} /> Bảo hành — chưa hỗ trợ trong demo
                            </span>
                          ) : (
                            <button type="button" onClick={() => handleOpenWarranty(ord)} className="w-full text-left px-3 py-2 rounded-md text-sm font-medium text-fg hover:bg-surface-muted flex items-center gap-2 cursor-pointer max-md:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                              <Icon name="verified_user" size={16} className="text-fg-muted" /> Kiểm tra / Bảo hành
                            </button>
                          )}
                        </div>
                      </details>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Tolerance Claim Interactive Modal — LUÔN mount, chỉ đổi prop `open`.
          Mount có điều kiện làm effect của `Modal` chạy mount→cleanup→mount dưới StrictMode;
          `dialog.close()` trong cleanup gọi `onClose` và đóng modal vừa mở (xem ChatSupportModal). */}
      <Modal
        open={warrantyModal.isOpen}
        onClose={closeWarrantyModal}
        size="lg"
        title="YÊU CẦU BẢO HÀNH DUNG SAI KỸ THUẬT"
        description="Ghi nhận sai lệch kích thước / bề mặt để xưởng kiểm tra"
      >
            {warrantyModal.submitted ? (
              <div role="status" className="p-4 text-center space-y-3">
                <div className="mx-auto grid size-12 place-items-center rounded-full bg-positive-tint text-positive">
                  <Icon name="check_circle" size={24} />
                </div>
                <h4 className="font-bold text-base text-fg">Đã gửi — chờ xưởng tiếp nhận</h4>
                <p className="text-xs text-fg-muted">
                  Yêu cầu bảo hành đã được ghi vào hệ thống cho đơn{' '}
                  <span className="font-mono text-fg">{warrantyModal.order?.orderNumber ?? '—'}</span>.
                </p>
                {warrantyModal.claimId && (
                  <p className="text-xs text-fg-subtle font-mono">
                    Mã hồ sơ:{' '}
                    <span className="text-fg" title={warrantyModal.claimId}>
                      {warrantyModal.claimId.slice(0, 8)}
                    </span>
                  </p>
                )}
                <p className="text-xs text-fg-subtle font-mono">
                  Xưởng sẽ kiểm tra số đo thực tế trước khi kết luận.
                </p>
                <div className="pt-2">
                  <Button type="button" variant="primary" size="md" onClick={closeWarrantyModal}>
                    Đóng
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitWarranty} className="space-y-4 text-xs">
                <div className="space-y-1">
                  <span className="block text-sm font-medium text-fg">
                    Đơn hàng áp dụng:
                  </span>
                  <p className="font-mono text-fg bg-surface-muted p-3 rounded-md border border-line-subtle tabular-nums">
                    {warrantyModal.order?.orderNumber} • Đặt ngày: {warrantyModal.order ? formatDateTime(warrantyModal.order.date) : '—'}
                  </p>
                </div>

                <Field id="warranty-issue-type" label="Phân loại sự cố kỹ thuật:">
                  {(control) => (
                    <Select
                      {...control}
                      value={warrantyModal.issueType}
                      onChange={(e) => setWarrantyModal(prev => ({ ...prev, issueType: e.target.value as any }))}
                    >
                      <option value="tolerance">Sai lệch kích thước so với bản vẽ</option>
                      <option value="surface">Lỗi bề mặt, tách lớp in</option>
                      <option value="material">Sai chủng loại vật liệu hoặc màu sắc yêu cầu</option>
                      <option value="strength">Độ cứng cơ tính không đạt thông số nhà sản xuất</option>
                    </Select>
                  )}
                </Field>

                <Field id="warranty-deviation" label="Độ lệch đo được bằng thước cặp:">
                  {(control) => (
                    <Input
                      {...control}
                      type="text"
                      value={warrantyModal.measuredDeviation}
                      onChange={(e) => setWarrantyModal(prev => ({ ...prev, measuredDeviation: e.target.value }))}
                      placeholder="Ví dụ: Lỗ ren thiết kế Ø10.0mm nhưng in ra Ø9.75mm (-0.25mm)"
                      required
                    />
                  )}
                </Field>

                <Field id="warranty-notes" label="Mô tả thêm & yêu cầu xử lý:">
                  {(control) => (
                    <textarea
                      {...control}
                      rows={3}
                      value={warrantyModal.notes}
                      onChange={(e) => setWarrantyModal(prev => ({ ...prev, notes: e.target.value }))}
                      placeholder="Mô tả cụ thể vị trí sai lệch và đề xuất (In lại ngay / Hoàn tín dụng vào ví Laytr1x)..."
                      className="w-full p-3 bg-surface border border-line-control rounded-md text-sm text-fg placeholder:text-fg-subtle focus:outline-none focus:border-primary focus:ring-2 focus:ring-ring"
                    />
                  )}
                </Field>

                <div className="bg-warning-tint p-3 rounded-lg border border-warning/20 text-warning text-xs flex items-start gap-2">
                  <Icon name="info" size={18} className="shrink-0 mt-0.5" />
                  <span>
                    Chính sách Laytr1x: khi chi tiết không khớp lắp ghép, kỹ sư sẽ kiểm tra nguyên nhân, hiệu chuẩn lại máy in và in lại.
                    Mọi kết luận dựa trên số đo thực tế của cả hai bên; tiêu chí nghiệm thu được thoả thuận trước khi sản xuất.
                  </span>
                </div>

                {warrantyModal.error && (
                  <div role="alert" className="bg-danger-tint p-3 rounded-lg border border-danger/20 text-danger text-xs flex items-start gap-2">
                    <Icon name="error" size={18} className="shrink-0 mt-0.5" />
                    <span>{warrantyModal.error}</span>
                  </div>
                )}

                <div className="pt-2 flex items-center justify-end gap-3 font-mono">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={closeWarrantyModal}
                    disabled={warrantyModal.submitting}
                  >
                    Đóng
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    loading={warrantyModal.submitting}
                    loadingLabel="Đang gửi…"
                  >
                    Gửi Hồ Sơ Khiếu Nại
                  </Button>
                </div>
              </form>
            )}
      </Modal>
    </div>
  );
};
