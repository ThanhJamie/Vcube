/**
 * Unit test — mock marketplace store (Task M0-02).
 *
 * Vì sao quan trọng: store là nguồn dữ liệu DUY NHẤT của mock mode. Nếu seed không
 * deterministic, reset không sạch, hay reducer không idempotent thì demo sẽ tạo bản ghi
 * đôi hoặc hiển thị trạng thái chưa từng xảy ra (đã trả/đã giao) — trái luật data-honesty.
 *
 * Test thuần: không React, không DOM, không Supabase; storage/clock/idempotency key
 * được bơm từ ngoài.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import {
  createSeedState,
  createDigitalOrder,
  confirmPayment,
  refund,
  createRfq,
  quote,
  acceptQuote,
  advanceStage,
  saveQc,
  ship,
  postLedger,
  filterLedger,
  sumLedger,
  listBuyerOrders,
  listDesignerSales,
  listEntitlementsForBuyer,
  loadMockState,
  saveMockState,
  resetMockState,
  isMockState,
  MOCK_STATE_STORAGE_KEY,
  MOCK_STATE_SCHEMA_VERSION,
  type MockStorage,
  type MarketplaceMockState,
} from '../../src/backend/marketplace/mock/store';

const NOW = '2026-11-16T03:00:00.000Z';
const FUTURE = '2026-12-31T00:00:00.000Z';
const PAST = '2026-11-15T00:00:00.000Z';
const AFTER_EXPIRY = '2027-01-01T00:00:00.000Z';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: MockStorage & { data: Map<string, string> } = {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
  return storage;
}

function clone(state: MarketplaceMockState): MarketplaceMockState {
  return JSON.parse(JSON.stringify(state)) as MarketplaceMockState;
}

describe('mock marketplace — seed deterministic', () => {
  test('hai lần tạo seed deepEqual', () => {
    assert.deepEqual(createSeedState(), createSeedState());
  });

  test('đủ fixture theo plan: 6 sản phẩm (3 số/3 in), 4 đơn, 2 RFQ, 2 quote, 1 QC, ledger', () => {
    const s = createSeedState();
    assert.equal(s.products.length, 6);
    assert.equal(s.products.filter((p) => p.priceDigital > 0).length, 3);
    assert.equal(s.products.filter((p) => p.pricePhysical > 0).length, 3);
    assert.equal(s.orders.length, 4);
    assert.equal(s.rfqs.length, 2);
    assert.equal(s.quotes.length, 2);
    assert.equal(s.qcRecords.length, 1);
    assert.ok(s.ledger.length >= 4);
    assert.ok(s.actors.some((a) => a.role === 'designer'));
    assert.equal(s.actors.filter((a) => a.role === 'designer').length, 2);
    assert.equal(s.actors.filter((a) => a.role === 'workshop').length, 2);
    assert.ok(s.actors.some((a) => a.role === 'buyer'));
    assert.ok(s.actors.some((a) => a.role === 'admin'));
  });

  test('mọi tên hiển thị có nhãn [DEMO] và id là duy nhất', () => {
    const s = createSeedState();
    for (const p of s.products) assert.match(p.name, /^\[DEMO\]/);
    for (const a of s.actors) assert.match(a.displayName, /^\[DEMO\]/);

    const ids = [
      ...s.products.map((p) => p.id),
      ...s.actors.map((a) => a.id),
      ...s.orders.map((o) => o.id),
      ...s.entitlements.map((e) => e.id),
      ...s.rfqs.map((r) => r.id),
      ...s.quotes.map((q) => q.id),
      ...s.jobs.map((j) => j.id),
      ...s.qcRecords.map((q) => q.id),
      ...s.ledger.map((l) => l.id),
    ];
    assert.equal(new Set(ids).size, ids.length);
  });

  test('seed JSON-safe: round-trip không đổi', () => {
    const s = createSeedState();
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
    assert.equal(isMockState(JSON.parse(JSON.stringify(s))), true);
  });

  test('đơn digital dùng địa chỉ/vận chuyển rỗng; đơn chờ trả không tự nhận đã thanh toán', () => {
    const s = createSeedState();
    const digital = s.orders.find((o) => o.id === 'demo-order-01');
    assert.ok(digital);
    assert.deepEqual(digital.shippingAddress, {
      fullName: '',
      phone: '',
      address: '',
      city: '',
      district: '',
    });
    assert.deepEqual(digital.carrier, { name: '', trackingCode: '' });

    const pending = s.orders.find((o) => o.status === 'pending_payment');
    assert.ok(pending);
    assert.equal(pending.payment.isPaid, undefined);
    assert.equal(pending.payment.paidDate, '');
    assert.equal(pending.payment.status, 'unpaid');
    assert.equal(pending.customerType, 'guest');
    assert.equal(s.orderBuyer[pending.id], 'demo-guest');
    assert.equal(listBuyerOrders(s, 'demo-buyer').some((o) => o.id === pending.id), false);
  });
});

describe('mock marketplace — persist/load/reset', () => {
  test('load khi chưa có key ⇒ seed và ghi key', () => {
    const storage = memoryStorage();
    const state = loadMockState(storage);
    assert.deepEqual(state, createSeedState());
    assert.ok(storage.data.has(MOCK_STATE_STORAGE_KEY));
  });

  test('save rồi load trả đúng state đã sửa', () => {
    const storage = memoryStorage();
    const base = createSeedState();
    const { state } = createDigitalOrder(
      base,
      { productId: 'demo-product-01', quantity: 2, buyerId: 'demo-buyer', idempotencyKey: 'idem-persist-01' },
      NOW
    );
    saveMockState(state, storage);
    const loaded = loadMockState(storage);
    assert.equal(loaded.orders.length, base.orders.length + 1);
    assert.deepEqual(loaded, state);
  });

  test('JSON hỏng hoặc schema lạ ⇒ reseed, không ném lỗi', () => {
    const broken = memoryStorage({ [MOCK_STATE_STORAGE_KEY]: '{khong-phai-json' });
    assert.deepEqual(loadMockState(broken), createSeedState());

    const wrongSchema = memoryStorage({
      [MOCK_STATE_STORAGE_KEY]: JSON.stringify({ ...createSeedState(), schemaVersion: 99 }),
    });
    assert.deepEqual(loadMockState(wrongSchema), createSeedState());

    const wrongType = memoryStorage({ [MOCK_STATE_STORAGE_KEY]: JSON.stringify({ hello: 'world' }) });
    assert.deepEqual(loadMockState(wrongType), createSeedState());
  });

  test('reset chỉ xoá key mock và trả seed', () => {
    const storage = memoryStorage({ 'vcube_other': 'giu-nguyen' });
    const { state } = createDigitalOrder(
      createSeedState(),
      { productId: 'demo-product-01', quantity: 1, buyerId: 'demo-buyer', idempotencyKey: 'idem-reset-01' },
      NOW
    );
    saveMockState(state, storage);
    const reset = resetMockState(storage);
    assert.deepEqual(reset, createSeedState());
    assert.equal(storage.data.has(MOCK_STATE_STORAGE_KEY), false);
    assert.equal(storage.data.get('vcube_other'), 'giu-nguyen');
  });

  test('storage null (SSR) vẫn chạy in-memory, không ném', () => {
    const state = loadMockState(null);
    assert.deepEqual(state, createSeedState());
    assert.doesNotThrow(() => saveMockState(state, null));
    assert.doesNotThrow(() => resetMockState(null));
  });

  test('schemaVersion là 1 (đổi shape phải bump)', () => {
    assert.equal(createSeedState().schemaVersion, MOCK_STATE_SCHEMA_VERSION);
    assert.equal(MOCK_STATE_STORAGE_KEY, 'vcube_mock_marketplace_v1');
  });
});

describe('mock marketplace — createDigitalOrder', () => {
  test('tạo đơn digital chưa thanh toán, tổng = đơn giá × số lượng', () => {
    const seed = createSeedState();
    const product = seed.products.find((p) => p.id === 'demo-product-01');
    assert.ok(product);
    const { state, value } = createDigitalOrder(
      seed,
      { productId: product.id, quantity: 3, buyerId: 'demo-buyer', idempotencyKey: 'idem-digital-01' },
      NOW
    );
    assert.equal(value.items.length, 1);
    assert.equal(value.items[0].price, product.priceDigital);
    assert.equal(value.payment.total, product.priceDigital * 3);
    assert.equal(value.payment.subtotalDigital, product.priceDigital * 3);
    assert.equal(value.payment.subtotalPhysical, 0);
    assert.equal(value.payment.isPaid, undefined);
    assert.equal(value.payment.status, 'unpaid');
    assert.equal(value.payment.paidDate, '');
    assert.equal(value.status, 'pending_payment');
    assert.equal(value.date, NOW);
    assert.equal(state.orders.length, seed.orders.length + 1);
    assert.equal(listBuyerOrders(state, 'demo-buyer').length, 4);
  });

  test('cùng idempotencyKey + cùng payload ⇒ không tạo bản ghi đôi', () => {
    const input = {
      productId: 'demo-product-01',
      quantity: 1,
      buyerId: 'demo-buyer',
      idempotencyKey: 'idem-digital-dup',
    };
    const first = createDigitalOrder(createSeedState(), input, NOW);
    const second = createDigitalOrder(first.state, input, NOW);
    assert.equal(second.value.id, first.value.id);
    assert.equal(second.state.orders.length, first.state.orders.length);
  });

  test('cùng key nhưng payload khác ⇒ báo xung đột', () => {
    const first = createDigitalOrder(
      createSeedState(),
      { productId: 'demo-product-01', quantity: 1, buyerId: 'demo-buyer', idempotencyKey: 'idem-conflict' },
      NOW
    );
    assert.throws(
      () =>
        createDigitalOrder(
          first.state,
          { productId: 'demo-product-02', quantity: 1, buyerId: 'demo-buyer', idempotencyKey: 'idem-conflict' },
          NOW
        ),
      /xung đột/
    );
  });

  test('sản phẩm không tồn tại / sản phẩm in / số lượng sai đều bị chặn', () => {
    assert.throws(
      () =>
        createDigitalOrder(
          createSeedState(),
          { productId: 'khong-co', quantity: 1, buyerId: 'demo-buyer', idempotencyKey: 'idem-bad-1' },
          NOW
        ),
      /không tồn tại/
    );
    assert.throws(
      () =>
        createDigitalOrder(
          createSeedState(),
          { productId: 'demo-product-04', quantity: 1, buyerId: 'demo-buyer', idempotencyKey: 'idem-bad-2' },
          NOW
        ),
      /sản phẩm số/
    );
    for (const quantity of [0, -1, 1.5]) {
      assert.throws(
        () =>
          createDigitalOrder(
            createSeedState(),
            { productId: 'demo-product-01', quantity, buyerId: 'demo-buyer', idempotencyKey: `idem-bad-q${quantity}` },
            NOW
          ),
        /Số lượng/
      );
    }
  });
});

describe('mock marketplace — thanh toán/hoàn tiền', () => {
  test('confirmPayment hai lần ⇒ một lần paid, một ledger charge, một entitlement', () => {
    const created = createDigitalOrder(
      createSeedState(),
      { productId: 'demo-product-01', quantity: 1, buyerId: 'demo-buyer', idempotencyKey: 'idem-pay-01' },
      NOW
    );
    const first = confirmPayment(created.state, created.value.id, NOW);
    const second = confirmPayment(first.state, created.value.id, NOW);
    assert.equal(first.value.payment.isPaid, true);
    assert.equal(first.value.payment.paidDate, NOW);
    assert.equal(second.value.payment.paidDate, NOW);
    assert.equal(second.state.orders.length, first.state.orders.length);
    assert.equal(
      second.state.ledger.filter((l) => l.orderId === created.value.id && l.kind === 'charge').length,
      1
    );
    assert.equal(
      second.state.entitlements.filter((e) => e.orderId === created.value.id).length,
      1
    );
  });

  test('refund hai lần ⇒ một ledger refund, entitlement bị revoke', () => {
    const created = createDigitalOrder(
      createSeedState(),
      { productId: 'demo-product-02', quantity: 1, buyerId: 'demo-buyer', idempotencyKey: 'idem-refund-01' },
      NOW
    );
    const paid = confirmPayment(created.state, created.value.id, NOW);
    const first = refund(paid.state, created.value.id, 'DEMO hoàn tiền', NOW);
    const second = refund(first.state, created.value.id, 'DEMO hoàn tiền', NOW);
    assert.equal(first.value.payment.isPaid, false);
    assert.equal(first.value.payment.status, 'refunded');
    assert.equal(first.value.status, 'cancelled');
    assert.equal(
      second.state.ledger.filter((l) => l.orderId === created.value.id && l.kind === 'refund').length,
      1
    );
    const entitlements = second.state.entitlements.filter((e) => e.orderId === created.value.id);
    assert.equal(entitlements.length, 1);
    assert.equal(entitlements[0].revokedAt, NOW);
  });

  test('không confirm đơn đã refund; refund đơn chưa trả bị chặn', () => {
    const created = createDigitalOrder(
      createSeedState(),
      { productId: 'demo-product-03', quantity: 1, buyerId: 'demo-buyer', idempotencyKey: 'idem-refund-02' },
      NOW
    );
    assert.throws(() => refund(created.state, created.value.id, 'DEMO huỷ', NOW), /thanh toán/);
    const paid = confirmPayment(created.state, created.value.id, NOW);
    const refunded = refund(paid.state, created.value.id, 'DEMO huỷ', NOW);
    assert.throws(() => confirmPayment(refunded.state, created.value.id, NOW), /hoàn tiền/);
    const again = refund(refunded.state, created.value.id, 'DEMO huỷ', NOW);
    assert.equal(again.state.ledger.filter((l) => l.kind === 'refund' && l.orderId === created.value.id).length, 1);
  });
});

describe('mock marketplace — RFQ/quote', () => {
  test('quote N+1 supersede N; accept quote cũ bị chặn', () => {
    const v2 = quote(
      createSeedState(),
      'demo-rfq-01',
      { workshopId: 'demo-workshop-a', unitPrice: 350000, etaDays: 3, expiresAt: FUTURE, idempotencyKey: 'idem-quote-v2' },
      NOW
    );
    assert.equal(v2.value.version, 2);
    assert.equal(v2.value.status, 'active');
    const v1 = v2.state.quotes.find((q) => q.id === 'demo-quote-01');
    assert.equal(v1?.status, 'superseded');
    assert.throws(() => acceptQuote(v2.state, 'demo-rfq-01', 'demo-quote-01', NOW), /không còn hiệu lực/);
  });

  test('accept quote active, idempotent; RFQ chuyển accepted', () => {
    const first = acceptQuote(createSeedState(), 'demo-rfq-01', 'demo-quote-01', NOW);
    assert.equal(first.value.status, 'accepted');
    assert.equal(first.state.rfqs.find((r) => r.id === 'demo-rfq-01')?.status, 'accepted');
    const second = acceptQuote(first.state, 'demo-rfq-01', 'demo-quote-01', NOW);
    assert.deepEqual(second.state, first.state);
  });

  test('quote hết hạn không accept được; tạo quote với expiresAt quá khứ bị chặn', () => {
    assert.throws(() => acceptQuote(createSeedState(), 'demo-rfq-01', 'demo-quote-01', AFTER_EXPIRY), /hết hạn/);
    assert.throws(
      () =>
        quote(
          createSeedState(),
          'demo-rfq-01',
          { workshopId: 'demo-workshop-a', unitPrice: 100000, etaDays: 2, expiresAt: PAST, idempotencyKey: 'idem-expired' },
          NOW
        ),
      /hết hạn/
    );
  });

  test('createRfq idempotent + chặn checksum toàn số', () => {
    const input = {
      buyerId: 'demo-buyer',
      fileName: '[DEMO] chi-tiet.stl',
      fileSize: 204800,
      checksum: 'demo-checksum-a1b2c3d4',
      note: '[DEMO] ghi chú',
      idempotencyKey: 'idem-rfq-01',
    };
    const first = createRfq(createSeedState(), input, NOW);
    const second = createRfq(first.state, input, NOW);
    assert.equal(second.value.id, first.value.id);
    assert.equal(second.state.rfqs.length, first.state.rfqs.length);
    assert.throws(
      () =>
        createRfq(
          createSeedState(),
          { ...input, checksum: '123456789012', idempotencyKey: 'idem-rfq-bad' },
          NOW
        ),
      /checksum/
    );
  });
});

describe('mock marketplace — stage gate/QC/ship', () => {
  test('advanceStage chỉ +1, cần acceptedQuote + fileVerified', () => {
    const seed = createSeedState();
    const job = seed.jobs.find((j) => j.id === 'demo-job-01');
    assert.ok(job);
    assert.throws(() => advanceStage(seed, job.id, NOW), /báo giá/);

    job.acceptedQuoteId = 'demo-quote-02';
    assert.throws(() => advanceStage(seed, job.id, NOW), /xác minh/);

    job.fileVerified = true;
    const first = advanceStage(seed, job.id, NOW);
    assert.equal(first.value.stageIndex, 1);
    assert.equal(first.value.status, 'accepted');
    const second = advanceStage(first.state, job.id, NOW);
    assert.equal(second.value.stageIndex, 2);
    assert.equal(second.value.status, 'printing');
  });

  test('lên nấc >=3 cần đơn đã thanh toán; đơn huỷ/hoàn tiền bị chặn', () => {
    const seed = createSeedState();
    const job = seed.jobs.find((j) => j.id === 'demo-job-01');
    assert.ok(job);
    job.acceptedQuoteId = 'demo-quote-02';
    job.fileVerified = true;
    job.stageIndex = 2;
    job.status = 'printing';

    const unpaid = clone(seed);
    unpaid.jobs[0].orderId = 'demo-order-04';
    assert.throws(() => advanceStage(unpaid, job.id, NOW), /thanh toán/);

    const refunded = clone(seed);
    refunded.jobs[0].orderId = 'demo-order-02';
    assert.throws(() => advanceStage(refunded, job.id, NOW), /huỷ|hoàn tiền/);

    const paid = clone(seed);
    paid.jobs[0].orderId = 'demo-order-03';
    const advanced = advanceStage(paid, job.id, NOW);
    assert.equal(advanced.value.stageIndex, 3);
    assert.equal(advanced.value.status, 'qc');
  });

  test('QC idempotent; ship cần QC pass; ship lặp cùng key idempotent', () => {
    const seed = createSeedState();
    const job = seed.jobs.find((j) => j.status === 'qc');
    assert.ok(job);

    const qcInput = {
      result: 'pass' as const,
      notes: '[DEMO] đạt kiểm tra mẫu',
      proofLabel: '[DEMO] ảnh mẫu',
      actor: 'demo-workshop-a',
      idempotencyKey: 'idem-qc-02',
    };
    const qcFirst = saveQc(seed, job.id, qcInput, NOW);
    const qcSecond = saveQc(qcFirst.state, job.id, qcInput, NOW);
    assert.equal(qcFirst.value.id, qcSecond.value.id);
    assert.equal(qcSecond.state.qcRecords.length, qcFirst.state.qcRecords.length);

    const noQc = createSeedState();
    const queued = noQc.jobs.find((j) => j.id === 'demo-job-01');
    assert.ok(queued);
    assert.throws(
      () =>
        ship(
          noQc,
          queued.id,
          { carrier: '[DEMO] Vận chuyển A', trackingCode: 'DEMO-VN-7K2P9A', idempotencyKey: 'idem-ship-noqc' },
          NOW
        ),
      /QC/
    );

    const shipInput = {
      carrier: '[DEMO] Vận chuyển A',
      trackingCode: 'DEMO-VN-7K2P9A',
      idempotencyKey: 'idem-ship-02',
    };
    const shipped = ship(qcFirst.state, job.id, shipInput, NOW);
    const shippedAgain = ship(shipped.state, job.id, shipInput, NOW);
    assert.equal(shippedAgain.value.id, shipped.value.id);
    assert.equal(shipped.state.shipments.length, shippedAgain.state.shipments.length);
    assert.equal(shippedAgain.state.jobs.find((j) => j.id === job.id)?.status, 'shipped');
  });

  test('trackingCode toàn số bị chặn', () => {
    const seed = createSeedState();
    const job = seed.jobs.find((j) => j.status === 'qc');
    assert.ok(job);
    assert.throws(
      () =>
        ship(
          seed,
          job.id,
          { carrier: '[DEMO] Vận chuyển A', trackingCode: '123456789012', idempotencyKey: 'idem-ship-digits' },
          NOW
        ),
      /theo dõi/
    );
  });
});

describe('mock marketplace — ledger', () => {
  test('postLedger idempotent theo key, xung đột payload khác', () => {
    const input = {
      orderId: 'demo-order-01',
      party: 'buyer' as const,
      kind: 'charge' as const,
      amount: 1000,
      idempotencyKey: 'idem-ledger-01',
    };
    const first = postLedger(createSeedState(), input, NOW);
    const second = postLedger(first.state, input, NOW);
    assert.equal(second.value.id, first.value.id);
    assert.equal(second.state.ledger.length, first.state.ledger.length);
    assert.throws(
      () => postLedger(first.state, { ...input, amount: 2000 }, NOW),
      /xung đột/
    );
  });

  test('filter và sum theo order/party/kind', () => {
    const s = createSeedState();
    const charges = filterLedger(s.ledger, { kind: 'charge' });
    assert.ok(charges.length >= 3);
    assert.ok(charges.every((l) => l.kind === 'charge'));
    const byOrder = filterLedger(s.ledger, { orderId: 'demo-order-02' });
    assert.ok(byOrder.length >= 2);
    assert.ok(byOrder.every((l) => l.orderId === 'demo-order-02'));
    const buyer = filterLedger(s.ledger, { party: 'buyer' });
    assert.ok(buyer.every((l) => l.party === 'buyer'));
    assert.equal(sumLedger(byOrder), byOrder.reduce((n, l) => n + l.amount, 0));
    assert.equal(sumLedger([]), 0);
  });
});

describe('mock marketplace — entitlement/designer', () => {
  test('listEntitlementsForBuyer chỉ trả của buyer đó (gồm cả đã revoke)', () => {
    const s = createSeedState();
    const mine = listEntitlementsForBuyer(s, 'demo-buyer');
    assert.ok(mine.length >= 2);
    assert.ok(mine.every((e) => e.buyerId === 'demo-buyer'));
    assert.deepEqual(listEntitlementsForBuyer(s, 'demo-designer-a'), []);
  });

  test('designer sales chỉ tính đơn digital đã trả của designer đó', () => {
    const s = createSeedState();
    const sales = listDesignerSales(s, 'demo-designer-a');
    assert.ok(sales.length >= 1);
    assert.ok(sales.every((sale) => sale.lineTotal > 0 && sale.royaltyAmount >= 0));
    assert.deepEqual(listDesignerSales(s, 'demo-designer-b'), []);
  });
});

describe('mock marketplace — source guard', () => {
  const ROOT = join(process.cwd(), 'src', 'backend', 'marketplace');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (full.endsWith('.ts')) files.push(full);
    }
  };
  walk(ROOT);

  test('không import Supabase/orderService/orderMoney/React trong marketplace/**', () => {
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      assert.doesNotMatch(
        source,
        /from\s+['"][^'"]*(?:supabase|orderMoney|orderService)[^'"]*['"]/i,
        `${file} imports Supabase/WIP service`
      );
      assert.doesNotMatch(source, /from\s+['"]react['"]/, `${file} imports React`);
    }
  });

  test('fixtures/store thuần: không đọc sessionStorage, không import.meta', () => {
    for (const file of files.filter((f) => /\/(fixtures|store)\.ts$/.test(f))) {
      const source = readFileSync(file, 'utf8');
      assert.doesNotMatch(source, /window\.sessionStorage|sessionStorage\./, `${file} đọc storage`);
      assert.doesNotMatch(source, /import\.meta/, `${file} đọc env`);
    }
  });
});
