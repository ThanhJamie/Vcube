import React, { useEffect, useMemo } from 'react';
import { Order, Product } from '@/types';
import { Card, Icon, InfoTip } from '@frontend/ui';
import { EMPTY_VALUE } from '@frontend/lib/format';
import { buildAdminQueueCards, type AdminQueueId } from '@frontend/lib/adminQueues';
import { isUnderReviewStatus } from '@frontend/lib/productStatus';
import { useWorkshopAdminStore } from '@frontend/stores/useWorkshopAdminStore';

interface Group0OverviewPanelProps {
  orders?: Order[];
  /** Danh mục đã nạp — đếm sản phẩm chờ duyệt. `undefined` = chưa có dữ liệu ⇒ “—”. */
  products?: Product[];
  productsLoading?: boolean;
  productsError?: boolean;
  /** Đơn đang tải / lỗi tải — queue hiện “—” + lý do, KHÔNG hiện `0` như bảng rỗng thật. */
  ordersLoading?: boolean;
  ordersError?: boolean;
  /** Mở danh sách đơn ĐÃ LỌC theo đúng hàng đợi của card (`/admin/orders?queue=<id>`). */
  onNavigateQueue: (queueId: AdminQueueId) => void;
  /** Mở một mục quản trị (sản phẩm chờ duyệt, xưởng chờ duyệt). */
  onNavigateSection: (path: string) => void;
}

/** "Việc cần làm": các hàng đợi đếm trên đơn đã nạp, mỗi card mở đúng tập đơn vừa đếm. */
export const Group0OverviewPanel: React.FC<Group0OverviewPanelProps> = ({
  orders = [],
  products,
  productsLoading,
  productsError,
  ordersLoading,
  ordersError,
  onNavigateQueue,
  onNavigateSection,
}) => {
  const { workshops, workshopsLoading, workshopsError, loadWorkshops, pendingReviews, pendingWarranty, loadPendingWork } =
    useWorkshopAdminStore();
  useEffect(() => {
    void loadWorkshops();
    void loadPendingWork();
  }, [loadWorkshops, loadPendingWork]);

  // Đếm thật; đang tải/lỗi ⇒ null (“—”), không hiện 0 giả.
  const pendingProducts =
    products && !productsLoading && !productsError
      ? products.filter((p) => isUnderReviewStatus(p.status)).length
      : null;
  const pendingWorkshops =
    workshopsLoading || workshopsError ? null : workshops.filter((w) => w.verifiedStatus === 'Pending').length;
  const approvalCards = [
    {
      id: 'products',
      label: 'Sản phẩm chờ duyệt',
      description: 'Sản phẩm nhà thiết kế gửi lên, chưa hiển thị công khai.',
      icon: 'inventory_2',
      count: pendingProducts,
      path: 'products',
      ctaLabel: 'Mở sản phẩm',
    },
    {
      id: 'workshops',
      label: 'Xưởng chờ duyệt',
      description: 'Xưởng mới đăng ký, chưa nhận được đơn.',
      icon: 'factory',
      count: pendingWorkshops,
      path: 'partners',
      ctaLabel: 'Mở đối tác',
    },
    {
      id: 'reviews',
      label: 'Đánh giá chờ duyệt',
      description: 'Đánh giá của khách chưa hiển thị trên sản phẩm.',
      icon: 'star',
      count: pendingReviews,
      path: 'products?view=reviews',
      ctaLabel: 'Mở đánh giá',
    },
    {
      id: 'warranty',
      label: 'Bảo hành chờ xử lý',
      description: 'Yêu cầu bảo hành khách đã gửi, chưa có phản hồi.',
      icon: 'shield',
      count: pendingWarranty,
      path: 'orders?view=warranty',
      ctaLabel: 'Mở bảo hành',
    },
  ];

  // Định nghĩa nằm ở module thuần `adminQueues`. `loaded` = đã tải xong và không lỗi ⇒ bảng đơn
  // RỖNG vẫn là 0 thật; lỗi/đang tải ⇒ null (“—”).
  const queueCards = useMemo(
    () =>
      buildAdminQueueCards(ordersError ? null : orders, Date.now(), {
        loaded: !ordersLoading && !ordersError,
      }),
    [orders, ordersLoading, ordersError],
  );

  const ordersUnknownReason = ordersError
    ? 'Chưa tải được đơn — lỗi tải.'
    : ordersLoading
      ? 'Đang tải đơn hàng…'
      : 'Chưa tải được đơn.';

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold tracking-tight text-fg">Việc cần làm</h2>
        <InfoTip label="Các hàng đợi này đếm từ đâu?">
          Đếm trực tiếp trên đơn đã nạp (không cộng đơn huỷ). Chưa có dữ liệu đơn ⇒ hiển thị “—”;
          có dữ liệu mà không đơn nào khớp ⇒ hiển thị 0.
        </InfoTip>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {queueCards.map((card) => (
          <Card
            key={card.id}
            as="button"
            interactive
            padding="md"
            onClick={() => onNavigateQueue(card.id)}
            className="flex w-full flex-col gap-2 text-left"
            aria-label={
              card.count === null
                ? `${card.label}: ${ordersUnknownReason} ${card.ctaLabel}`
                : `${card.label}: ${card.count} đơn. ${card.ctaLabel} kèm bộ lọc hàng đợi`
            }
          >
            <div className="flex items-start justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-fg">
                <Icon name={card.icon} size={18} className="shrink-0 text-primary" />
                <span className="min-w-0 break-words">{card.label}</span>
              </span>
              <span className="shrink-0 font-mono text-2xl font-bold tabular-nums text-fg">
                {card.count === null ? EMPTY_VALUE : card.count}
              </span>
            </div>
            <p className="text-xs text-fg-muted">
              {card.count === null ? ordersUnknownReason : card.description}
            </p>
            <span className="mt-auto inline-flex items-center gap-1 text-xs font-semibold text-primary">
              {card.ctaLabel}
              <Icon name="arrow_forward" size={14} />
            </span>
          </Card>
        ))}
      </div>

      <h3 className="pt-2 text-sm font-semibold text-fg-muted">Chờ duyệt</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {approvalCards.map((card) => (
          <Card
            key={card.id}
            as="button"
            interactive
            padding="md"
            onClick={() => onNavigateSection(card.path)}
            className="flex w-full flex-col gap-2 text-left"
            aria-label={`${card.label}: ${card.count === null ? 'chưa tải được' : card.count}. ${card.ctaLabel}`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-fg">
                <Icon name={card.icon} size={18} className="shrink-0 text-primary" />
                <span className="min-w-0 break-words">{card.label}</span>
              </span>
              <span className="shrink-0 font-mono text-2xl font-bold tabular-nums text-fg">
                {card.count === null ? EMPTY_VALUE : card.count}
              </span>
            </div>
            <p className="text-xs text-fg-muted">{card.description}</p>
            <span className="mt-auto inline-flex items-center gap-1 text-xs font-semibold text-primary">
              {card.ctaLabel}
              <Icon name="arrow_forward" size={14} />
            </span>
          </Card>
        ))}
      </div>
    </div>
  );
};

export default Group0OverviewPanel;
