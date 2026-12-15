import { useSearchParams } from 'react-router-dom';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  PRODUCTION_STAGES,
  STATUS_BY_STAGE_INDEX,
  PAYMENT_FILTER_OPTIONS,
  paymentBadgeOf,
  paymentFilterKeyOf,
  stageMoveOf,
  type StageState,
} from '@frontend/lib/productionStages';
import { stageIndexFromStatus } from '../../OrderProgress';
import { Order, WorkshopProfile } from '@/types';
import { dbService } from '../../../../backend/supabase/database';
import { WorkshopService } from '../../../../backend/services/workshopService';
import { listAllWarrantyClaims, updateWarrantyClaim } from '../../../../backend/services/warrantyService';
import type { WarrantyClaim, WarrantyClaimStatus } from '@/types/warranty';
import { AdminOrderDetailPanel } from '../orders/AdminOrderDetailPanel';
import { AdminWarrantyPanel } from '../orders/AdminWarrantyPanel';
import { DashboardTabNav } from '../../dashboard/DashboardTabs';
import { EMPTY_VALUE, formatCurrency } from '../../../lib/format';
import {
  adminQueueOrderIds,
  getAdminQueueDefinition,
  hasPrintWorkItem,
  needsWorkshopAssignment,
  type AdminQueueId,
} from '@frontend/lib/adminQueues';
import { printFileGateFields } from '@/lib/printFileReadiness';
import { Button, DataTable, Icon, Input, Modal, Select, type DataTableColumn } from '@frontend/ui';

interface Group5ProductionPanelProps {
  /**
   * Hàng đợi việc đang lọc (`/admin/orders?queue=<id>`, RV-04). `null`/thiếu ⇒ danh sách đầy đủ.
   * Luật lọc nằm ở `@frontend/lib/adminQueues` — panel KHÔNG tự định nghĩa lại 4 tiêu chí.
   */
  queueFilter?: AdminQueueId | null;
  onClearQueueFilter?: () => void;
  onUpdateOrderStatus?: (orderId: string, newStageIndex: number, newStatus: Order['status'], progress?: number) => void;
  onNavigateTracking?: (order: Order) => void;
  onShowToast?: (message: string) => void;
  onNavigateSection?: (section: any) => void;
}

/** `orders.status` → nấc MỘT nguồn: `stageIndexFromStatus` của OrderProgress (khách/xưởng dùng chung). */
const stageIndexOf = (order: Order): number =>
  typeof order.statusStageIndex === 'number' && PRODUCTION_STAGES[order.statusStageIndex]
    ? order.statusStageIndex
    : (stageIndexFromStatus(order.status) ?? 0);

/** Phần của đơn mà luật chuyển nấc cần; thiếu dữ liệu thanh toán ⇒ không đoán đã trả. */
const stageStateOf = (order: Order): StageState => ({
  stageIndex: stageIndexOf(order),
  orderStatus: order.status,
  paymentStatus: order.payment?.status ?? null,
  isPaid: order.payment?.isPaid === true || order.payment?.status === 'paid',
  ...printFileGateFields(order.items ?? [], order.printVerification),
});

/** `orders.items` là jsonb: thiếu trường nào thì hiện `—`, không để "undefined" lọt lên màn. */
const itemsSummaryOf = (order: Order): string => {
  const items = Array.isArray(order.items) ? order.items : [];
  if (items.length === 0) return EMPTY_VALUE;
  const head = items
    .slice(0, 3)
    .map((i) => `${i.name || EMPTY_VALUE} ×${typeof i.quantity === 'number' ? i.quantity : EMPTY_VALUE}`)
    .join(', ');
  return `${head}${items.length > 3 ? ` +${items.length - 3}` : ''}`;
};

/** Danh sách đơn THẬT (`orders`): tìm, lọc, giao xưởng và mở chi tiết. */
export const Group5ProductionPanel: React.FC<Group5ProductionPanelProps> = ({
  queueFilter,
  onClearQueueFilter,
  onUpdateOrderStatus,
  onNavigateTracking,
  onShowToast,
  onNavigateSection,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [workshopFilter, setWorkshopFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [section, setSection] = useState<'orders' | 'warranty'>('orders');
  const [viewParam, setViewParam] = useSearchParams();
  // `?view=` chỉ để mở thẳng tab từ thẻ Tổng quan: dùng một lần rồi xoá khỏi URL để không kéo tab về lại.
  useEffect(() => {
    if (viewParam.get('view') !== 'warranty') return;
    setSection('warranty');
    const next = new URLSearchParams(viewParam);
    next.delete('view');
    setViewParam(next, { replace: true });
  }, [viewParam, setViewParam]);

  // Yêu cầu bảo hành của khách: đọc một lần khi mở mục; lưu xong cập nhật tại chỗ.
  const [claims, setClaims] = useState<WarrantyClaim[]>([]);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [claimsError, setClaimsError] = useState<string | null>(null);
  const loadClaims = useCallback(async () => {
    setClaimsLoading(true);
    setClaimsError(null);
    try {
      setClaims(await listAllWarrantyClaims());
    } catch (err) {
      setClaimsError(err instanceof Error ? err.message : 'lỗi không xác định');
    } finally {
      setClaimsLoading(false);
    }
  }, []);
  useEffect(() => {
    void loadClaims();
  }, [loadClaims]);
  const openClaimCount = claims.filter((c) => c.status === 'submitted' || c.status === 'reviewing').length;

  const handleSaveClaim = async (claim: WarrantyClaim, status: WarrantyClaimStatus, resolution: string) => {
    const res = await updateWarrantyClaim({ id: claim.id, status, resolution, expectedStatus: claim.status });
    if (!res.success) {
      onShowToast?.(`Không lưu được: ${res.error}`);
      void loadClaims();
      return false;
    }
    const now = new Date().toISOString();
    setClaims((prev) =>
      prev.map((c) => (c.id === claim.id ? { ...c, status, resolution: resolution.trim(), updatedAt: now } : c)),
    );
    onShowToast?.('Đã cập nhật yêu cầu bảo hành.');
    return true;
  };

  // `dbService.getOrders()` NÉM lỗi thật nên mới dựng được 3 trạng thái loading / rỗng / lỗi.
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const rows = await dbService.getOrders();
      setOrders(Array.isArray(rows) ? rows : []);
    } catch (err: unknown) {
      // Lỗi thật ⇒ KHÔNG hiện 0 như thể bảng rỗng.
      setOrders(null);
      setLoadError(err instanceof Error ? err.message : 'lỗi không xác định');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  /**
   * Trạm in THẬT (workshop_profiles). Chỉ lấy profile có `partnerId` — đó là giá trị
   * `orders.assigned_workshop_id` và là thứ RLS dùng để cho xưởng đọc đơn.
   */
  const [workshops, setWorkshops] = useState<WorkshopProfile[]>([]);
  useEffect(() => {
    let alive = true;
    WorkshopService.getWorkshopProfiles()
      .then((list) => {
        if (alive) setWorkshops((Array.isArray(list) ? list : []).filter((p) => Boolean(p.partnerId)));
      })
      .catch((err) => {
        console.warn('[Orders] Không tải được danh sách trạm in:', err);
      });
    return () => {
      alive = false;
    };
  }, []);

  const workshopOptions = useMemo(
    () => workshops.map((p) => ({ value: p.partnerId as string, label: p.workshopName })),
    [workshops],
  );
  const workshopName = (id: string) => workshopOptions.find((o) => o.value === id)?.label ?? id;

  // Đơn đã huỷ không còn nằm trong quy trình.
  const liveOrders = useMemo(() => (orders ?? []).filter((o) => o.status !== 'cancelled'), [orders]);
  const unassignedCount = liveOrders.filter(needsWorkshopAssignment).length;
  const selected = liveOrders.find((o) => o.id === selectedId) ?? null;

  const queueDefinition = getAdminQueueDefinition(queueFilter);
  const queueOrderIds = useMemo(() => adminQueueOrderIds(orders, queueFilter), [orders, queueFilter]);

  const query = searchQuery.toLowerCase().trim();
  const filtered = liveOrders.filter((order) => {
    if (queueOrderIds && !queueOrderIds.has(order.id)) return false;
    if (workshopFilter !== 'all' && order.assignedWorkshopId !== workshopFilter) return false;
    if (stageFilter !== 'all' && stageIndexOf(order) !== Number(stageFilter)) return false;
    if (paymentFilter !== 'all' && paymentFilterKeyOf(stageStateOf(order)) !== paymentFilter) return false;
    if (!query) return true;
    const haystack = [
      order.orderNumber || order.id,
      order.shippingAddress?.fullName,
      ...(order.items ?? []).flatMap((i) => [i.name, i.material]),
    ];
    return haystack.some((value) => (value || '').toLowerCase().includes(query));
  });

  /**
   * Ghi nấc xuống Supabase (`orders.status` + `status_stage_index`). Thành công mới đọc lại DB rồi
   * mới báo; thất bại thì hiện ĐÚNG lỗi nhận được.
   */
  const handleSetStage = async (order: Order, stageIndex: number) => {
    const stage = PRODUCTION_STAGES[stageIndex];
    if (!stage) return;
    const move = stageMoveOf(stageStateOf(order), stage.index);
    if (!move.ok) {
      onShowToast?.(`Không chuyển được nấc: ${move.reason}.`);
      return;
    }
    const status = STATUS_BY_STAGE_INDEX[stage.index];
    const result = await dbService.updateOrderStatus(order.id, stage.index, status);
    if (!result.success) {
      onShowToast?.(`Cập nhật nấc sản xuất thất bại: ${result.error || 'lỗi không xác định'}`);
      return;
    }
    await loadOrders();
    onUpdateOrderStatus?.(order.id, stage.index, status);
    onShowToast?.(`Đã chuyển sang: ${stage.label}`);
  };

  // Giao đơn cho xưởng: RLS + trigger chỉ cho admin đổi `orders.assigned_workshop_id`.
  const [assignSelection, setAssignSelection] = useState<Record<string, string>>({});
  const [assigningId, setAssigningId] = useState<string | null>(null);

  const handleAssignWorkshop = async (order: Order) => {
    const workshopId = (assignSelection[order.id] ?? order.assignedWorkshopId ?? '').trim();
    if (!workshopId) {
      onShowToast?.('Chọn xưởng in trước khi phân bổ.');
      return;
    }
    setAssigningId(order.id);
    try {
      await dbService.assignOrderWorkshop(order.id, workshopId);
      setOrders((prev) =>
        prev ? prev.map((o) => (o.id === order.id ? { ...o, assignedWorkshopId: workshopId } : o)) : prev,
      );
      setAssignSelection((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
      onShowToast?.('Đã phân bổ đơn cho xưởng in.');
    } catch (err) {
      onShowToast?.(err instanceof Error ? err.message : 'Không phân bổ được đơn cho xưởng in.');
    } finally {
      setAssigningId(null);
    }
  };

  const clearFilters = () => {
    setSearchQuery('');
    setWorkshopFilter('all');
    setStageFilter('all');
    setPaymentFilter('all');
  };

  const hasFilter = Boolean(query) || workshopFilter !== 'all' || stageFilter !== 'all' || paymentFilter !== 'all';

  const columns: DataTableColumn<Order>[] = [
    {
      key: 'number',
      header: 'Mã đơn',
      value: (o) => o.orderNumber || o.id,
      render: (o) => <span className="font-mono font-semibold text-fg">{o.orderNumber || o.id}</span>,
    },
    {
      key: 'customer',
      header: 'Khách hàng',
      value: (o) => o.shippingAddress?.fullName,
      cellClassName: 'max-w-[7rem] truncate',
    },
    {
      key: 'items',
      header: 'Sản phẩm',
      value: (o) => itemsSummaryOf(o),
      cellClassName: 'max-w-[11rem] truncate',
    },
    {
      key: 'total',
      header: 'Tổng tiền',
      numeric: true,
      sortable: true,
      value: (o) => o.payment?.total ?? null,
      render: (o) => (typeof o.payment?.total === 'number' ? formatCurrency(o.payment.total) : EMPTY_VALUE),
    },
    {
      key: 'payment',
      header: 'Thanh toán',
      render: (o) => {
        const pay = paymentBadgeOf(stageStateOf(o));
        return (
          <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${pay.className}`} title={pay.detail}>
            {pay.label}
          </span>
        );
      },
    },
    {
      key: 'stage',
      header: 'Tiến độ',
      sortable: true,
      value: (o) => stageIndexOf(o),
      render: (o) => (
        <span className="rounded-full border border-line bg-surface-muted px-2 py-0.5 text-xs font-medium text-fg-muted">
          {PRODUCTION_STAGES[stageIndexOf(o)].shortLabel}
        </span>
      ),
    },
    {
      key: 'workshop',
      header: 'Xưởng in',
      cellClassName: 'max-w-[8rem] truncate',
      value: (o) => (hasPrintWorkItem(o) ? (o.assignedWorkshopId ? workshopName(o.assignedWorkshopId) : null) : 'Chỉ tệp số'),
      render: (o) =>
        !hasPrintWorkItem(o) ? (
          <span className="text-fg-muted">Chỉ tệp số</span>
        ) : o.assignedWorkshopId ? (
          workshopName(o.assignedWorkshopId)
        ) : (
          <span className="font-medium text-warning">Chưa gán</span>
        ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      render: (o) => (
        <Button
          variant="secondary"
          size="sm"
          aria-label={`Chi tiết đơn ${o.orderNumber || o.id}`}
          onClick={() => setSelectedId(o.id)}
        >
          Chi tiết
        </Button>
      ),
    },
  ];

  const renderBody = () => (
    <DataTable
      columns={columns}
      rows={filtered}
      getRowId={(o) => o.id}
      caption="Danh sách đơn hàng"
      tableLabel="Danh sách đơn hàng"
      pagination
      defaultPageSize={20}
      loading={orders === null && !loadError}
      loadingLabel="Đang tải đơn hàng"
      error={loadError ? `Không tải được đơn hàng: ${loadError}` : undefined}
      errorTitle="Không tải được đơn hàng"
      onRetry={() => void loadOrders()}
      emptyTitle={
        liveOrders.length === 0
          ? 'Chưa có đơn hàng nào'
          : queueDefinition && queueOrderIds?.size === 0
            ? `Không còn đơn nào trong hàng đợi “${queueDefinition.label}”`
            : 'Không có đơn nào khớp bộ lọc'
      }
      emptyDescription={
        liveOrders.length === 0
          ? 'Đơn sẽ xuất hiện ở đây ngay khi khách đặt hàng.'
          : 'Đổi từ khoá hoặc bỏ bộ lọc để xem lại.'
      }
      emptyAction={
        queueDefinition ? (
          <Button variant="secondary" size="sm" onClick={() => onClearQueueFilter?.()}>
            Bỏ lọc hàng đợi
          </Button>
        ) : hasFilter ? (
          <Button variant="secondary" size="sm" onClick={clearFilters}>
            Bỏ bộ lọc
          </Button>
        ) : undefined
      }
      onRowClick={(o) => setSelectedId(o.id)}
    />
  );

  const selectedState = selected ? stageStateOf(selected) : null;

  return (
    <div className="space-y-4">
      <DashboardTabNav
        ariaLabel="Đơn hàng và bảo hành"
        activeId={section}
        onSelect={(id) => setSection(id as 'orders' | 'warranty')}
        tabs={[
          { id: 'orders', label: 'Đơn hàng' },
          { id: 'warranty', label: openClaimCount > 0 ? `Bảo hành (${openClaimCount} chờ)` : 'Bảo hành' },
        ]}
      />
      {section === 'warranty' ? (
        <AdminWarrantyPanel
          claims={claims}
          loading={claimsLoading}
          error={claimsError}
          onRetry={() => void loadClaims()}
          onSave={handleSaveClaim}
        />
      ) : (
      <>
      <div className="bg-surface p-4 rounded-lg border border-line space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-fg">Đơn hàng</h2>
            <p className="text-xs text-fg-muted tabular-nums">
              {orders === null
                ? EMPTY_VALUE
                : `${liveOrders.length} đơn · ${unassignedCount} đơn chờ phân bổ xưởng`}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<Icon name="refresh" size={16} />}
            onClick={() => void loadOrders()}
            disabled={isLoading}
          >
            Tải lại
          </Button>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Tìm mã đơn, khách hàng, vật liệu"
            placeholder="Tìm mã đơn, khách hàng, vật liệu..."
            className="w-full sm:w-72"
          />
          <div className="w-full sm:w-44">
            <Select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            aria-label="Lọc đơn theo tiến độ"
            className="w-full"
            options={[
              { value: 'all', label: 'Mọi tiến độ' },
              ...PRODUCTION_STAGES.map((stage) => ({ value: String(stage.index), label: stage.shortLabel })),
            ]}
          />
          </div>
          <div className="w-full sm:w-44">
            <Select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            aria-label="Lọc đơn theo thanh toán"
            className="w-full"
            options={PAYMENT_FILTER_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
          </div>
          <div className="w-full sm:w-52">
            <Select
            value={workshopFilter}
            onChange={(e) => setWorkshopFilter(e.target.value)}
            aria-label="Lọc đơn theo xưởng in"
            className="w-full"
            options={[{ value: 'all', label: 'Tất cả xưởng in' }, ...workshopOptions]}
          />
          </div>
        </div>
      </div>

      {queueDefinition && (
        <div
          data-testid="admin-queue-filter"
          className="flex flex-col gap-2 rounded-lg border border-primary/20 bg-primary-tint px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-start gap-2">
            <Icon name="filter_alt" size={16} className="mt-0.5 shrink-0 text-primary" />
            <div className="min-w-0 text-xs text-fg">
              <p>
                Đang lọc: <strong className="font-semibold">{queueDefinition.label}</strong>{' '}
                <span className="font-mono tabular-nums">({queueOrderIds?.size ?? 0})</span>
              </p>
              <p className="mt-0.5 text-fg-muted">{queueDefinition.description}</p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<Icon name="close" size={14} />}
            onClick={() => onClearQueueFilter?.()}
            className="shrink-0 self-start sm:self-auto"
          >
            Bỏ lọc
          </Button>
        </div>
      )}

      {renderBody()}

      {selected && selectedState && (
        <Modal
          open
          onClose={() => setSelectedId(null)}
          size="lg"
          title={
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-base text-fg">{selected.orderNumber || selected.id}</span>
              <span className="text-sm font-semibold text-fg">{selected.shippingAddress?.fullName || EMPTY_VALUE}</span>
            </span>
          }
        >
          <div className="space-y-5 text-xs">
            {hasPrintWorkItem(selected) ? (
              <div className="space-y-2 rounded-md border border-line-subtle p-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-fg-muted">Xưởng in</p>
                <p className="text-xs text-fg-muted">
                  Đang giao cho:{' '}
                  <strong className="text-fg">
                    {selected.assignedWorkshopId ? workshopName(selected.assignedWorkshopId) : 'Chưa phân bổ'}
                  </strong>
                </p>
                {workshopOptions.length === 0 ? (
                  <Button variant="secondary" size="sm" onClick={() => onNavigateSection?.('partners')}>
                    Thêm xưởng in
                  </Button>
                ) : (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Select
                      aria-label={`Chọn xưởng in cho đơn ${selected.orderNumber || selected.id}`}
                      className="flex-1"
                      placeholder="— Chọn xưởng in —"
                      value={assignSelection[selected.id] ?? selected.assignedWorkshopId ?? ''}
                      onChange={(e) => setAssignSelection((prev) => ({ ...prev, [selected.id]: e.target.value }))}
                      options={workshopOptions}
                    />
                    <Button
                      size="sm"
                      loading={assigningId === selected.id}
                      loadingLabel="Đang lưu…"
                      disabled={!assignSelection[selected.id] && !selected.assignedWorkshopId}
                      onClick={() => void handleAssignWorkshop(selected)}
                    >
                      {selected.assignedWorkshopId ? 'Cập nhật' : 'Phân bổ'}
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <p className="rounded-md border border-line-subtle bg-surface-muted p-3 text-xs text-fg-muted">
                Đơn chỉ mua tệp số — không cần xưởng in.
              </p>
            )}
            {hasPrintWorkItem(selected) && (
              <div>
                <p className="text-xs font-semibold text-fg-muted uppercase tracking-wider mb-2">Nấc sản xuất</p>
                <p className="text-xs text-fg-muted mb-2">
                  Mỗi lần chuyển một nấc; đơn phải đã thanh toán trước khi bắt đầu sản xuất.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PRODUCTION_STAGES.map((stage) => {
                    const current = stage.index === selectedState.stageIndex;
                    const move = stageMoveOf(selectedState, stage.index);
                    return (
                      <Button
                        key={stage.id}
                        variant={current ? 'primary' : 'secondary'}
                        size="sm"
                        className="justify-start"
                        disabled={!move.ok}
                        title={move.reason || undefined}
                        onClick={() => void handleSetStage(selected, stage.index)}
                      >
                        <span className="truncate text-xs font-semibold">{stage.shortLabel}</span>
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="rounded-lg border border-line bg-surface p-4">
              <AdminOrderDetailPanel
                orderId={selected.id}
                onShowToast={onShowToast}
                onConfirmed={() => void loadOrders()}
              />
            </div>

            {onNavigateTracking && (
              <div className="flex justify-end">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSelectedId(null);
                    onNavigateTracking(selected);
                  }}
                >
                  Xem hành trình đơn
                </Button>
              </div>
            )}
          </div>
        </Modal>
      )}
      </>
      )}
    </div>
  );
};

export default Group5ProductionPanel;
