import React, { useMemo, useState } from 'react';
import { Order, Product, PrinterProfile, MaterialProfile, AccessoryItem } from '@/types';
import { AdminNavSection } from '../AdminSidebar';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Icon,
  StatCard, InfoTip } from '@frontend/ui';
import { EMPTY_VALUE, formatPercent } from '@frontend/lib/format';
import { buildAdminQueueCards, type AdminQueueId } from '@frontend/lib/adminQueues';
import { isMockMarketplace } from '../../../../backend/marketplace/mode';

interface Group0OverviewPanelProps {
  orders?: Order[];
  /** Đơn đang tải / lỗi tải — queue hiện “—” + lý do, KHÔNG hiện `0` như bảng rỗng thật. */
  ordersLoading?: boolean;
  ordersError?: boolean;
  products?: Product[];
  printers?: PrinterProfile[];
  materials?: MaterialProfile[];
  accessories?: AccessoryItem[];
  onNavigateSection?: (section: AdminNavSection) => void;
  /** Mở danh sách đơn ĐÃ LỌC theo đúng hàng đợi của card (`/admin/orders?queue=<id>`). */
  onNavigateQueue?: (queueId: AdminQueueId) => void;
  onNavigateTracking?: (order: Order) => void;
}

type Timeframe = 'today' | 'week' | 'month' | 'quarter';

/**
 * Bảng màu biểu đồ theo token (spec §2.6) — KHÔNG dùng hex cố định.
 * Dùng cho mọi thanh/phân đoạn biểu đồ trong panel này.
 */
const CHART_SERIES = [
  { key: 'printing', label: 'Đang in', color: 'var(--color-primary)' },
  { key: 'idle', label: 'Rảnh', color: 'var(--color-positive)' },
  { key: 'maintenance', label: 'Bảo trì', color: 'var(--color-warning)' }
] as const;

const PERIOD_DAYS: Record<Timeframe, number> = { today: 1, week: 7, month: 30, quarter: 90 };

const dayMs = 24 * 60 * 60 * 1000;

/** Mốc bắt đầu của kỳ hiện tại và kỳ liền trước, suy từ chính kỳ đang chọn. */
function periodWindows(timeframe: Timeframe, now: number): { start: number; prevStart: number } {
  const days = PERIOD_DAYS[timeframe];
  const span = days * dayMs;
  return { start: now - span, prevStart: now - 2 * span };
}

/** Chỉ nhận mốc thời gian hợp lệ; đơn thiếu/không đọc được ngày sẽ bị loại khỏi tổng (không đoán). */
function orderTimestamp(order: Order): number | null {
  const parsed = Date.parse(order.date ?? '');
  return Number.isFinite(parsed) ? parsed : null;
}

export const Group0OverviewPanel: React.FC<Group0OverviewPanelProps> = ({
  orders = [],
  ordersLoading,
  ordersError,
  products = [],
  printers = [],
  materials = [],
  accessories = [],
  onNavigateSection,
  onNavigateQueue,
  onNavigateTracking
}) => {
  const [timeframe, setTimeframe] = useState<Timeframe>('month');

  // ---------------------------------------------------------------------------
  // Số liệu: TÍNH từ mảng đã nạp. Không có dữ liệu ⇒ `—`, không rơi về hằng số.
  // ---------------------------------------------------------------------------
  const metrics = useMemo(() => {
    const now = Date.now();
    const { start } = periodWindows(timeframe, now);

    const knownOrders = orders
      .map((order) => ({ order, ts: orderTimestamp(order) }))
      .filter((row): row is { order: Order; ts: number } => row.ts !== null);

    const currentRows = knownOrders.filter((row) => row.ts >= start);

    // Đơn "còn mở" = chưa terminal. Dùng cho KPI "Đơn chờ xử lý" (thay "doanh thu" cũ).
    const openOrders = orders.filter(
      (order) => order.status !== 'completed' && order.status !== 'cancelled'
    );

    const inProduction = orders.filter(
      (order) => order.statusStageIndex !== null && order.statusStageIndex >= 1 && order.statusStageIndex <= 6
    ).length;

    const totalPrinters = printers.length;
    const printingPrinters = printers.filter((printer) => printer.status === 'Printing').length;
    const idlePrinters = printers.filter((printer) => printer.status === 'Idle').length;
    const maintenancePrinters = printers.filter((printer) => printer.status === 'Maintenance').length;
    const fleetUtilisation = totalPrinters > 0 ? printingPrinters / totalPrinters : null;

    // `stockRollsCount` là số đo thật; `inStock === false` là cờ hết hàng thật.
    const lowStockMaterials = materials.filter(
      (material) => material.inStock === false || material.stockRollsCount === 0
    );
    const lowStockAccessories = accessories.filter(
      (accessory) => accessory.stockCount <= accessory.lowStockThreshold
    );
    const inventoryKnown = materials.length > 0 || accessories.length > 0;
    const lowStockTotal = inventoryKnown
      ? lowStockMaterials.length + lowStockAccessories.length
      : null;

    /** Bảng đơn đã tải xong (kể cả rỗng thật) — khác "chưa có dữ liệu" (đang tải/lỗi). */
    const ordersKnown = (!ordersLoading && !ordersError) || orders.length > 0;

    return {
      // `ordersKnown` = đơn đã tải xong (kể cả rỗng thật ⇒ 0) — đang tải/lỗi ⇒ `—`.
      ordersKnown,
      openOrdersCount: openOrders.length,
      newOrdersInPeriod: ordersKnown ? currentRows.length : null,
      inProduction,
      knownOrdersCount: knownOrders.length,
      totalPrinters,
      printingPrinters,
      idlePrinters,
      maintenancePrinters,
      fleetUtilisation,
      lowStockMaterials,
      lowStockAccessories,
      lowStockTotal,
      inventoryKnown
    };
  }, [orders, ordersLoading, ordersError, printers, materials, accessories, timeframe]);

  // ---------------------------------------------------------------------------
  // 4 hàng đợi việc (A0): đếm bằng module thuần `adminQueues` — định nghĩa đã có unit test.
  // `loaded` = đã tải xong và không lỗi ⇒ bảng đơn RỖNG vẫn là 0 thật; lỗi/đang tải ⇒ null (“—”).
  // ---------------------------------------------------------------------------
  const queueCards = useMemo(
    () =>
      buildAdminQueueCards(ordersError ? null : orders, Date.now(), {
        loaded: !ordersLoading && !ordersError,
      }),
    [orders, ordersLoading, ordersError],
  );

  /** Lý do “—” cho cả 4 queue: lỗi tải, đang tải, hay chưa nhận được danh sách đơn. */
  const ordersUnknownReason = ordersError
    ? 'Chưa tải được đơn — lỗi tải.'
    : ordersLoading
      ? 'Đang tải đơn hàng…'
      : 'Chưa tải được đơn.';

  // ---------------------------------------------------------------------------
  // Cảnh báo: SINH TỪ dữ liệu đã nạp (không có mốc thời gian ⇒ không hiện giờ).
  // ---------------------------------------------------------------------------
  const alerts = useMemo(() => {
    const list: {
      id: string;
      severity: 'info' | 'warning' | 'critical';
      title: string;
      description: string;
      target: AdminNavSection;
      action: string;
    }[] = [];

    metrics.lowStockMaterials.forEach((material) => {
      list.push({
        id: `material-${material.id}`,
        severity: material.stockRollsCount === 0 ? 'critical' : 'warning',
        title: `${material.name} dưới ngưỡng tồn kho`,
        // D8: `stock_rolls_count` NULL/thiếu ⇒ KHÔNG được in "Còn undefined cuộn".
        // Ba trạng thái phải khác nhau: chưa ghi nhận · hết hàng · còn hàng.
        description:
          material.stockRollsCount == null
            ? 'Chưa ghi nhận số cuộn tồn kho.'
            : material.stockRollsCount <= 0
              ? 'Đã hết cuộn trong kho.'
              : `Còn ${material.stockRollsCount} cuộn trong kho.`,
        target: 'inventory',
        action: 'Xem kho'
      });
    });

    metrics.lowStockAccessories.forEach((accessory) => {
      list.push({
        id: `accessory-${accessory.id}`,
        severity: accessory.stockCount === 0 ? 'critical' : 'warning',
        title: `${accessory.name} dưới ngưỡng tồn kho`,
        description: `Còn ${accessory.stockCount} ${accessory.unit} (ngưỡng ${accessory.lowStockThreshold}).`,
        target: 'inventory',
        action: 'Xem kho'
      });
    });

    printers
      .filter((printer) => printer.status === 'Maintenance')
      .forEach((printer) => {
        list.push({
          id: `printer-${printer.id}`,
          severity: 'warning',
          title: `${printer.name} đang ở trạng thái bảo trì`,
          description: 'Máy đang được đánh dấu bảo trì trong hồ sơ thiết bị.',
          target: 'machines',
          action: 'Xem đội máy'
        });
      });

    orders
      .filter((order) => order.status === 'pending_payment')
      .forEach((order) => {
        list.push({
          id: `order-${order.id}`,
          severity: 'info',
          title: `Đơn ${order.orderNumber} chờ thanh toán`,
          description: 'Chưa ghi nhận thanh toán cho đơn này.',
          target: 'orders',
          action: 'Xem đơn'
        });
      });

    return list;
  }, [metrics, printers, orders]);

  const timeframeLabel = (tf: Timeframe) =>
    tf === 'today'
      ? 'Hôm Nay'
      : tf === 'week'
        ? 'Tuần Này'
        : tf === 'month'
          ? 'Tháng Này'
          : 'Quý Này';

  const fleetSegments = CHART_SERIES.map((series) => {
    const count =
      series.key === 'printing'
        ? metrics.printingPrinters
        : series.key === 'idle'
          ? metrics.idlePrinters
          : metrics.maintenancePrinters;
    return {
      ...series,
      count,
      percent: metrics.totalPrinters > 0 ? (count / metrics.totalPrinters) * 100 : 0
    };
  }).filter((segment) => segment.count > 0);

  return (
    <div className="space-y-6">
      {/* 1. Tiêu đề & lối tắt */}
      <Card padding="lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center rounded-sm border border-line bg-surface-muted px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-fg-muted">
              Tổng quan
            </span>
            <h2 className="text-lg font-bold tracking-tight text-fg mt-2 flex items-center gap-2.5">
              <Icon name="dashboard" size={24} className="text-primary" />
              Tổng Quan Điều Hành Hệ Sinh Thái Laytr1x
            </h2>
            <div className="mt-1">
              <InfoTip label="Các chỉ số này được tính thế nào?">
                Mọi chỉ số dưới đây được tính từ dữ liệu đã nạp (đội máy in, đơn hàng, kho vật tư). Chỉ số không có nguồn dữ liệu hiển thị “—”.
              </InfoTip>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-md border border-line bg-surface-muted p-1" role="group" aria-label="Chọn kỳ báo cáo">
              {(['today', 'week', 'month', 'quarter'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  aria-pressed={timeframe === tf}
                  onClick={() => setTimeframe(tf)}
                  className={`rounded-sm px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
                    timeframe === tf
                      ? 'bg-surface text-fg shadow-e1 font-semibold'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  {timeframeLabel(tf)}
                </button>
              ))}
            </div>

            <Button
              variant="primary"
              leadingIcon={<Icon name="receipt_long" size={18} />}
              onClick={() => onNavigateSection?.('orders')}
            >
              Xử lý đơn hôm nay
            </Button>
          </div>
        </div>
      </Card>

      {/* 2. FOUR QUEUES — "Việc cần xử lý hôm nay" thay KPI "doanh thu" chưa định nghĩa. */}
      <Card padding="lg">
        <CardHeader className="border-b border-line-subtle pb-3">
          <div>
            <CardTitle className="text-lg flex items-center gap-2">
              <Icon name="fact_check" size={24} className="text-primary" />
              Việc cần xử lý hôm nay
            </CardTitle>
            <span className="flex items-center gap-1.5">
              <InfoTip label="Bốn hàng đợi này đếm từ đâu?">
                Đếm trực tiếp trên đơn đã nạp (không cộng tiền, không cộng đơn huỷ). Chưa có dữ liệu
                đơn ⇒ hiển thị “—”; có dữ liệu mà không đơn nào khớp ⇒ hiển thị 0.
                {isMockMarketplace()
                  ? ' Chế độ DEMO: đơn đọc từ mock state trong tab — không gọi DB.'
                  : null}
              </InfoTip>
            </span>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-4">
            {queueCards.map((card) => (
              <Card
                key={card.id}
                as="button"
                interactive
                padding="md"
                onClick={() =>
                  // Card nào cũng mở màn đơn canonical, nhưng kèm `?queue=` của CHÍNH card đó ⇒
                  // admin không phải tự tìm lại tập đơn vừa đếm. Không có handler ⇒ về màn đơn trơn.
                  onNavigateQueue
                    ? onNavigateQueue(card.id)
                    : onNavigateSection?.(card.targetSection)
                }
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
        </CardContent>
      </Card>

      {/* 3. Thẻ KPI — dùng primitive StatCard; thiếu dữ liệu ⇒ “—”.
          KHÔNG còn KPI "doanh thu" (bản cũ cộng cả đơn huỷ/chưa thu, không có định nghĩa). */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Đơn chờ xử lý"
          value={metrics.ordersKnown ? metrics.openOrdersCount : EMPTY_VALUE}
          icon={<Icon name="receipt_long" size={20} />}
          hint={
            metrics.ordersKnown
              ? `${metrics.openOrdersCount}/${orders.length} đơn chưa hoàn tất`
              : 'Chưa có dữ liệu đơn hàng'
          }
          actionLabel="Mở danh sách đơn hàng"
          onClick={() => onNavigateSection?.('orders')}
        />

        <StatCard
          label={`Đơn mới · ${timeframeLabel(timeframe)}`}
          value={metrics.newOrdersInPeriod === null ? EMPTY_VALUE : metrics.newOrdersInPeriod}
          icon={<Icon name="trending_up" size={20} />}
          hint={
            metrics.newOrdersInPeriod === null
              ? 'Chưa có đơn trong kỳ này'
              : `${metrics.knownOrdersCount} đơn có mốc thời gian`
          }
          actionLabel="Mở danh sách đơn hàng"
          onClick={() => onNavigateSection?.('orders')}
        />

        <StatCard
          label="Đơn đang chế tác"
          value={metrics.ordersKnown ? metrics.inProduction : EMPTY_VALUE}
          icon={<Icon name="precision_manufacturing" size={20} />}
          hint={
            metrics.ordersKnown
              ? `${orders.length} đơn trong hệ thống`
              : 'Chưa tải được danh sách đơn'
          }
          actionLabel="Mở danh sách đơn hàng"
          onClick={() => onNavigateSection?.('orders')}
        />

        <StatCard
          label="Cảnh báo tồn kho"
          value={metrics.lowStockTotal === null ? EMPTY_VALUE : metrics.lowStockTotal}
          icon={<Icon name="inventory_2" size={20} />}
          hint={
            metrics.inventoryKnown
              ? `${metrics.lowStockMaterials.length} vật liệu · ${metrics.lowStockAccessories.length} phụ kiện dưới ngưỡng`
              : 'Chưa có dữ liệu kho vật tư'
          }
          onClick={() => onNavigateSection?.('inventory')}
        />
      </div>

      {/* 4. Cơ cấu chi phí Inkiri — CHƯA có nguồn đối soát (không có ledger) ⇒ 1 dòng trung thực, không chart giả. */}
      <Card padding="lg">
        <CardHeader className="border-b border-line-subtle pb-3">
          <div>
            <span className="inline-flex items-center rounded-sm border border-line bg-surface-muted px-2 py-0.5 text-xs font-semibold uppercase tracking-wider text-fg-muted">
              INKIRI
            </span>
            <CardTitle className="text-lg mt-2 flex items-center gap-2">
              <Icon name="pie_chart" size={24} className="text-primary" />
              {'Cơ Cấu Chi Phí & Định Giá Inkiri'}
            </CardTitle>
          </div>

        </CardHeader>

        <CardContent className="pt-4">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-muted">
            <span>Chưa có nguồn đối soát — mở sau khi có ledger.</span>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Icon name="tune" size={16} />}
              onClick={() => onNavigateSection?.('pricing')}
            >
              Mở cấu hình giá
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 5. Cảnh báo vận hành + phân bổ đội máy */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card padding="lg" className="lg:col-span-2 space-y-4">
          <CardHeader className="border-b border-line-subtle pb-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Icon name="notifications_active" size={24} className="text-warning" />
                Cảnh Báo Vận Hành
              </CardTitle>
              <span className="flex items-center gap-1.5">
                <InfoTip label="Cảnh báo vận hành sinh từ đâu?">
                  Sinh trực tiếp từ đội máy in, kho vật tư và đơn hàng đã nạp — không có mốc thời gian thì không hiển thị giờ.
                </InfoTip>
              </span>
            </div>
            {alerts.length > 0 && (
              <span className="text-xs font-semibold tabular-nums px-2 py-0.5 bg-warning-tint text-warning border border-warning/20 rounded-full">
                {alerts.length}
              </span>
            )}
          </CardHeader>

          {alerts.length === 0 ? (
            <EmptyState
              size="sm"
              title="Chưa có cảnh báo nào"
              description="Không có vật tư nào dưới ngưỡng, không máy nào ở trạng thái bảo trì và không đơn nào chờ thanh toán trong dữ liệu hiện có."
              icon={<Icon name="check_circle" size={20} />}
              action={
                <Button variant="secondary" size="sm" onClick={() => onNavigateSection?.('inventory')}>
                  Kiểm tra kho
                </Button>
              }
            />
          ) : (
            <div className="space-y-2.5">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`p-3.5 rounded-lg border flex items-start justify-between gap-3 text-xs ${
                    alert.severity === 'critical'
                      ? 'bg-danger-tint/60 border-danger/30'
                      : alert.severity === 'warning'
                        ? 'bg-warning-tint/60 border-warning/30'
                        : 'bg-surface-muted border-line-subtle'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Icon
                      name={alert.severity === 'critical' ? 'error' : alert.severity === 'warning' ? 'warning' : 'info'}
                      size={20}
                      className={`shrink-0 mt-0.5 ${
                        alert.severity === 'critical'
                          ? 'text-danger'
                          : alert.severity === 'warning'
                            ? 'text-warning'
                            : 'text-info'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-fg">{alert.title}</div>
                      <p className="text-fg-muted mt-0.5">{alert.description}</p>
                    </div>
                  </div>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onNavigateSection?.(alert.target)}
                  >
                    {alert.action}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card padding="lg" className="space-y-4">
          <CardHeader className="border-b border-line-subtle pb-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Icon name="hub" size={24} className="text-primary" />
                Phân Bổ Đội Máy In
              </CardTitle>
              <span className="flex items-center gap-1.5">
                <InfoTip label="Phân bổ đội máy in đếm theo tiêu chí nào?">
                  Đếm theo trạng thái thiết bị đã khai báo.
                </InfoTip>
              </span>
            </div>
          </CardHeader>

          {metrics.totalPrinters === 0 ? (
            <EmptyState
              size="sm"
              title="Chưa có máy in nào"
              description={
                <span className="flex flex-wrap items-center justify-center gap-1.5">
                  <span>
                    Chưa nhận được thiết bị nào từ bảng printer_fleet.
                  </span>
                  <InfoTip label="Vì sao chưa có gì để phân bổ?">
                    Bảng điều khiển chưa nhận được thiết bị nào từ bảng printer_fleet, nên không có gì để phân bổ.
                  </InfoTip>
                </span>
              }
              icon={<Icon name="print" size={20} />}
              action={
                <Button variant="primary" size="sm" onClick={() => onNavigateSection?.('machines')}>
                  Khai báo máy in
                </Button>
              }
            />
          ) : (
            <>
              {/* KPI "tỷ lệ sử dụng" chuyển từ thẻ số liệu xuống đây (giữ nguyên định nghĩa đang in / tổng máy). */}
              <p className="text-xs text-fg-muted">
                Tỷ lệ sử dụng:{' '}
                <span className="font-mono font-bold tabular-nums text-fg">
                  {metrics.fleetUtilisation === null
                    ? EMPTY_VALUE
                    : formatPercent(metrics.fleetUtilisation, { isRatio: true, fractionDigits: 1 })}
                </span>{' '}
                · {metrics.printingPrinters}/{metrics.totalPrinters} máy đang in
              </p>

              {/* Bảng màu biểu đồ theo token (spec §2.6) + nhãn chữ, không truyền đạt chỉ bằng màu */}
              <div
                className="w-full h-8 bg-surface-muted rounded-sm overflow-hidden flex"
                role="img"
                aria-label={fleetSegments
                  .map((segment) => `${segment.label}: ${segment.count}/${metrics.totalPrinters}`)
                  .join(', ')}
              >
                {fleetSegments.map((segment) => (
                  <div
                    key={segment.key}
                    style={{ width: `${segment.percent}%`, backgroundColor: segment.color }}
                    className="h-full"
                    title={`${segment.label}: ${segment.count} (${Math.round(segment.percent)}%)`}
                  />
                ))}
              </div>

              <ul className="space-y-2">
                {fleetSegments.map((segment) => (
                  <li key={segment.key} className="flex items-center justify-between gap-3 text-xs">
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: segment.color }}
                      />
                      <span className="font-bold text-fg truncate">{segment.label}</span>
                    </span>
                    <span className="font-mono font-bold text-fg tabular-nums shrink-0">
                      {segment.count} · {Math.round(segment.percent)}%
                    </span>
                  </li>
                ))}
              </ul>

              <Button
                variant="secondary"
                size="sm"
                fullWidth
                onClick={() => onNavigateSection?.('partners')}
              >
                Quản lý mạng lưới xưởng in
              </Button>
            </>
          )}
        </Card>
      </div>

      {/* 6. Danh mục sản phẩm đã nạp (đếm thật, không suy diễn doanh số) */}
      <Card padding="lg">
        <CardHeader>
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Icon name="inventory_2" size={24} className="text-primary" />
              Danh Mục Sản Phẩm Đã Nạp
            </CardTitle>
            <span className="flex items-center gap-1.5">
              <InfoTip label="Danh mục đã nạp đếm những gì?">
                Chỉ đếm số bản ghi đọc được; không kèm lượt bán hay đánh giá vì chưa có nguồn dữ liệu.
              </InfoTip>
            </span>
          </div>
        </CardHeader>
        <CardContent className="pt-3">
          {products.length === 0 ? (
            <EmptyState
              size="sm"
              title="Chưa có sản phẩm nào"
              description="Bảng products chưa có bản ghi nào, nên danh mục đang rỗng."
              icon={<Icon name="inventory_2" size={20} />}
              action={
                <Button variant="primary" size="sm" onClick={() => onNavigateSection?.('products')}>
                  Thêm sản phẩm
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-surface-muted">
                <div className="text-fg-subtle">Sản phẩm</div>
                <div className="font-mono font-bold text-lg text-fg tabular-nums">{products.length}</div>
              </div>
              <div className="p-3 rounded-lg bg-surface-muted">
                <div className="text-fg-subtle">Vật liệu</div>
                <div className="font-mono font-bold text-lg text-fg tabular-nums">{materials.length}</div>
              </div>
              <div className="p-3 rounded-lg bg-surface-muted">
                <div className="text-fg-subtle">Phụ kiện</div>
                <div className="font-mono font-bold text-lg text-fg tabular-nums">{accessories.length}</div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default Group0OverviewPanel;
