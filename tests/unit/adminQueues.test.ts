/**
 * Unit test — 4 hàng đợi dashboard admin (`src/frontend/lib/adminQueues.ts`).
 *
 * Vì sao quan trọng: dashboard cũ tính "doanh thu" bằng tổng `payment.total` của MỌI đơn trong
 * kỳ (cộng cả đơn huỷ/chưa thu). Bốn hàng đợi thay thế con số đó, nên định nghĩa đếm phải bị
 * khóa bằng test: COD không được tính là "chờ thanh toán", đơn terminal không vào hàng đợi,
 * và mảng rỗng phải là “—” (chưa có dữ liệu) chứ không phải 0 giả.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  ADMIN_QUEUE_DEFINITIONS,
  adminQueueOrderIds,
  buildAdminQueueCards,
  filterOrdersByQueue,
  getAdminQueueDefinition,
  isAwaitingPayment,
  isOverdueDelivery,
  needsPrintFileVerification,
  needsWorkshopAssignment,
  parseAdminQueueId,
} from '../../src/frontend/lib/adminQueues';

const NOW = Date.parse('2026-11-12T10:00:00.000Z');

/** Đơn tối thiểu đủ hình dạng `Order` cho các luật đang test (không đọc DB). */
const order = (over = {}) => ({
  id: 'ord-1',
  orderNumber: '#LAYTR1X-1',
  date: '2026-11-10T09:00:00.000Z',
  estimatedDelivery: '2026-12-01T09:00:00.000Z',
  status: 'processing',
  statusStageIndex: 1,
  assignedWorkshopId: null,
  items: [{ id: 'i1', name: 'Chi tiết in', type: 'physical' }],
  payment: { method: 'vietqr', paidDate: '', subtotalPhysical: 0, subtotalDigital: 0, shippingFee: 0, discount: 0, tax: 0, total: 100000, status: 'paid' },
  ...over,
});

describe('isAwaitingPayment — chỉ đơn chưa thu, KHÔNG tính COD', () => {
  test('awaiting_payment / unpaid được tính', () => {
    assert.equal(isAwaitingPayment(order({ payment: { status: 'awaiting_payment' } })), true);
    assert.equal(isAwaitingPayment(order({ payment: { status: 'unpaid' } })), true);
  });

  test('COD và đơn đã trả KHÔNG tính', () => {
    assert.equal(isAwaitingPayment(order({ payment: { status: 'cod' } })), false);
    assert.equal(isAwaitingPayment(order({ payment: { status: 'paid' } })), false);
    assert.equal(
      isAwaitingPayment(order({ payment: { status: 'awaiting_payment', isPaid: true } })),
      false,
    );
  });

  test('đơn cũ thiếu payment.status nhưng còn pending_payment vẫn tính', () => {
    assert.equal(isAwaitingPayment(order({ status: 'pending_payment', payment: {} })), true);
    assert.equal(isAwaitingPayment(order({ status: 'processing', payment: {} })), false);
  });
});

describe('needsPrintFileVerification — dùng cổng tệp in dùng chung', () => {
  test('dòng physical chưa xác minh ⇒ thiếu hồ sơ', () => {
    assert.equal(needsPrintFileVerification(order({})), true);
  });

  test('đơn chỉ có dòng digital ⇒ không phải việc in', () => {
    assert.equal(
      needsPrintFileVerification(order({ items: [{ id: 'i1', name: 'Tệp số', type: 'digital' }] })),
      false,
    );
  });

  test('đơn đã vào nấc in trở lên ⇒ không chặn lại', () => {
    assert.equal(needsPrintFileVerification(order({ statusStageIndex: 3 })), false);
  });
});

describe('needsWorkshopAssignment — chỉ đơn chưa vào sản xuất', () => {
  test('đơn cần in, nấc ≤ 2, chưa có xưởng ⇒ chưa gán', () => {
    assert.equal(needsWorkshopAssignment(order({ statusStageIndex: 0 })), true);
    assert.equal(needsWorkshopAssignment(order({ statusStageIndex: null })), true);
  });

  test('đã gán / đã vào in / chỉ digital ⇒ không tính', () => {
    assert.equal(needsWorkshopAssignment(order({ assignedWorkshopId: 'ws-1' })), false);
    assert.equal(needsWorkshopAssignment(order({ statusStageIndex: 4 })), false);
    assert.equal(
      needsWorkshopAssignment(order({ items: [{ id: 'i1', name: 'Tệp số', type: 'digital' }] })),
      false,
    );
  });
});

describe('isOverdueDelivery — ngày giao dự kiến đã qua', () => {
  test('quá hạn, đơn còn mở ⇒ tính', () => {
    assert.equal(isOverdueDelivery(order({ estimatedDelivery: '2026-11-11T09:00:00.000Z' }), NOW), true);
  });

  test('ngày-only: đến hạn HÔM NAY chưa quá hạn, hôm qua mới quá hạn', () => {
    assert.equal(isOverdueDelivery(order({ estimatedDelivery: '2026-11-12' }), NOW), false);
    assert.equal(isOverdueDelivery(order({ estimatedDelivery: '2026-11-11' }), NOW), true);
  });

  test('chưa tới hạn / terminal / thiếu ngày ⇒ bỏ', () => {
    assert.equal(isOverdueDelivery(order({ estimatedDelivery: '2026-11-20T09:00:00.000Z' }), NOW), false);
    assert.equal(
      isOverdueDelivery(order({ estimatedDelivery: '2026-11-01T09:00:00.000Z', status: 'completed' }), NOW),
      false,
    );
    assert.equal(isOverdueDelivery(order({ estimatedDelivery: '' }), NOW), false);
  });
});

describe('buildAdminQueueCards — 4 card, “—” vs 0', () => {
  test('không có dữ liệu đơn ⇒ count null (UI “—”)', () => {
    for (const empty of [undefined, null, []]) {
      const cards = buildAdminQueueCards(empty, NOW);
      assert.equal(cards.length, 4);
      assert.deepEqual(cards.map((card) => card.count), [null, null, null, null]);
    }
  });

  test('đã tải xong + bảng đơn rỗng ⇒ count 0 (bảng trống thật, không phải “—”)', () => {
    for (const empty of [undefined, null, []]) {
      const cards = buildAdminQueueCards(empty, NOW, { loaded: true });
      assert.deepEqual(cards.map((card) => card.count), [0, 0, 0, 0]);
      assert.deepEqual(cards.map((card) => card.orderIds), [[], [], [], []]);
    }
  });

  test('chưa tải xong (loaded:false) ⇒ count null dù có đơn', () => {
    const unpaid = order({ id: 'a', payment: { status: 'unpaid' } });
    const cards = buildAdminQueueCards([unpaid], NOW, { loaded: false });
    assert.deepEqual(cards.map((card) => card.count), [null, null, null, null]);
  });

  test('đã tải xong + có đơn ⇒ đếm theo đúng predicate', () => {
    const unpaid = order({ id: 'a', payment: { status: 'unpaid' } });
    const cards = buildAdminQueueCards([unpaid], NOW, { loaded: true });
    const byId = Object.fromEntries(cards.map((card) => [card.id, card]));
    assert.equal(byId['awaiting-payment'].count, 1);
    assert.deepEqual(byId['awaiting-payment'].orderIds, ['a']);
    assert.equal(byId['overdue-delivery'].count, 0);
  });

  test('có dữ liệu nhưng không đơn nào khớp ⇒ count 0 (số 0 thật)', () => {
    const clean = order({
      status: 'completed',
      payment: { status: 'paid' },
      estimatedDelivery: '2026-11-01T09:00:00.000Z',
      assignedWorkshopId: 'ws-1',
    });
    const cards = buildAdminQueueCards([clean], NOW);
    assert.deepEqual(cards.map((card) => card.count), [0, 0, 0, 0]);
  });

  test('đếm đúng từng hàng đợi + trả orderIds khớp', () => {
    const unpaid = order({ id: 'a', payment: { status: 'unpaid' } });
    const cod = order({ id: 'b', payment: { status: 'cod' }, assignedWorkshopId: 'ws-1', statusStageIndex: 4, estimatedDelivery: '2026-11-11T09:00:00.000Z' });
    const late = order({ id: 'c', payment: { status: 'paid' }, assignedWorkshopId: 'ws-1', estimatedDelivery: '2026-11-10T09:00:00.000Z' });
    const digitalOnly = order({
      id: 'd',
      items: [{ id: 'i1', name: 'Tệp số', type: 'digital' }],
      payment: { status: 'paid' },
      assignedWorkshopId: 'ws-1',
      estimatedDelivery: '2026-11-20T09:00:00.000Z',
    });

    const cards = buildAdminQueueCards([unpaid, cod, late, digitalOnly], NOW);
    const byId = Object.fromEntries(cards.map((card) => [card.id, card]));
    assert.deepEqual(byId['awaiting-payment'].orderIds, ['a']);
    // Thiếu tệp in chỉ xét đơn ĐÃ trả tiền (`a` chưa trả ⇒ không tính); `cod` đã nấc 4 nên không xét.
    assert.deepEqual(byId['missing-print-file'].orderIds, ['c']);
    assert.deepEqual(byId['unassigned-workshop'].orderIds, ['a']);
    // `cod` quá hạn nhưng đã completed? Không: cod đang stage 4 processing ⇒ vẫn tính quá hạn.
    assert.deepEqual(byId['overdue-delivery'].orderIds, ['b', 'c']);
    assert.equal(byId['awaiting-payment'].count, 1);
    assert.equal(byId['missing-print-file'].count, 1);
  });

  test('4 hàng đợi có nhãn ngắn + CTA về màn đơn canonical', () => {
    const cards = buildAdminQueueCards([], NOW);
    assert.deepEqual(cards.map((card) => card.id), ADMIN_QUEUE_DEFINITIONS.map((def) => def.id));
    for (const card of cards) {
      assert.equal(card.targetSection, 'orders');
      assert.ok(card.label.length > 0 && card.ctaLabel.length > 0);
    }
  });
});

/* ============================================================================
 * RV-04 — CTA dashboard mang `?queue=` ⇒ danh sách phải lọc bằng ĐÚNG predicate của phần
 * đếm. Nhóm test dưới đây khóa hợp đồng đó: id URL hợp lệ, tập đơn khớp từng hàng đợi, và
 * "không lọc" (null) phải KHÁC "lọc nhưng 0 đơn khớp" (Set rỗng).
 * ========================================================================== */
describe('parseAdminQueueId — chỉ nhận 4 id có thật trong URL', () => {
  test('4 id canonical được nhận', () => {
    for (const definition of ADMIN_QUEUE_DEFINITIONS) {
      assert.equal(parseAdminQueueId(definition.id), definition.id);
    }
  });

  test('thiếu/rỗng/lạ ⇒ null (không lọc, không làm trống danh sách)', () => {
    for (const raw of [null, undefined, '', '   ', 'awaiting', 'queue=awaiting-payment', 'ALL']) {
      assert.equal(parseAdminQueueId(raw), null);
    }
  });
});

describe('getAdminQueueDefinition — nhãn/mô tả để render chip lọc', () => {
  test('trả đúng định nghĩa + null khi không lọc', () => {
    assert.equal(getAdminQueueDefinition('overdue-delivery')?.label, 'Quá hạn giao');
    assert.equal(getAdminQueueDefinition(null), null);
    assert.equal(getAdminQueueDefinition(undefined), null);
  });
});

describe('filterOrdersByQueue — cùng luật với số đếm trên dashboard', () => {
  const unpaid = order({ id: 'a', payment: { status: 'unpaid' } });
  const cod = order({
    id: 'b',
    payment: { status: 'cod' },
    assignedWorkshopId: 'ws-1',
    statusStageIndex: 4,
    estimatedDelivery: '2026-11-11T09:00:00.000Z',
  });
  const late = order({
    id: 'c',
    payment: { status: 'paid' },
    assignedWorkshopId: 'ws-1',
    estimatedDelivery: '2026-11-10T09:00:00.000Z',
  });
  const digitalOnly = order({
    id: 'd',
    items: [{ id: 'i1', name: 'Tệp số', type: 'digital' }],
    payment: { status: 'paid' },
    assignedWorkshopId: 'ws-1',
    estimatedDelivery: '2026-11-20T09:00:00.000Z',
  });
  const done = order({
    id: 'e',
    status: 'completed',
    payment: { status: 'unpaid' },
    estimatedDelivery: '2026-11-01T09:00:00.000Z',
  });
  const all = [unpaid, cod, late, digitalOnly, done];

  test('mỗi hàng đợi trả ĐÚNG tập id mà card đếm (kể cả COD/terminal/digital)', () => {
    const cards = buildAdminQueueCards(all, NOW);
    for (const card of cards) {
      const ids = filterOrdersByQueue(all, card.id, NOW).map((o) => o.id);
      assert.deepEqual(ids, card.orderIds, `hàng đợi ${card.id}`);
    }
  });

  test('awaiting-payment bỏ COD + đơn đã trả; terminal không bao giờ khớp', () => {
    assert.deepEqual(
      filterOrdersByQueue(all, 'awaiting-payment', NOW).map((o) => o.id),
      ['a'],
    );
    assert.equal(filterOrdersByQueue([done], 'overdue-delivery', NOW).length, 0);
  });

  test('overdue-delivery dùng hạn CUỐI NGÀY cho ngày-only', () => {
    const dueToday = order({ id: 'today', estimatedDelivery: '2026-11-12' });
    const dueYesterday = order({ id: 'yesterday', estimatedDelivery: '2026-11-11' });
    assert.equal(filterOrdersByQueue([dueToday], 'overdue-delivery', NOW).length, 0);
    assert.deepEqual(
      filterOrdersByQueue([dueYesterday], 'overdue-delivery', NOW).map((o) => o.id),
      ['yesterday'],
    );
  });

  test('không chọn hàng đợi ⇒ [] (caller dùng null để phân biệt "không lọc")', () => {
    assert.deepEqual(filterOrdersByQueue(all, null, NOW), []);
    assert.deepEqual(filterOrdersByQueue(all, undefined, NOW), []);
  });
});

describe('adminQueueOrderIds — null = không lọc, Set rỗng = 0 đơn khớp', () => {
  test('không lọc ⇒ null; có lọc ⇒ tập id', () => {
    const unpaid = order({ id: 'a', payment: { status: 'unpaid' } });
    assert.equal(adminQueueOrderIds([unpaid], null, NOW), null);
    const ids = adminQueueOrderIds([unpaid], 'awaiting-payment', NOW);
    assert.ok(ids instanceof Set);
    assert.deepEqual([...(ids as ReadonlySet<string>)], ['a']);
  });

  test('có đơn nhưng không khớp ⇒ Set rỗng (KHÔNG phải null)', () => {
    const paid = order({ id: 'p', payment: { status: 'paid' }, assignedWorkshopId: 'ws-1', statusStageIndex: 5 });
    const ids = adminQueueOrderIds([paid], 'awaiting-payment', NOW);
    assert.notEqual(ids, null);
    assert.equal((ids as ReadonlySet<string>).size, 0);
  });
});
