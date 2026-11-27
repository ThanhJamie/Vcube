/**
 * Unit test — Print job/QC/giao hàng mock (Task M3-03).
 *
 * Vì sao quan trọng: nếu cổng nấc mở khi thiếu thanh toán/báo giá/tệp in, hoặc ghi nhận
 * giao hàng trước QC đạt, demo sẽ hứa những quyền mà DB thật (phase D) không có. Test
 * cũng chốt dữ liệu QC/giao hàng nằm trong state JSON (sessionStorage) nên F5 còn, và
 * xưởng B không đọc/ghi được việc của xưởng A.
 *
 * Thuần: không React/DOM/Supabase; storage giả bằng Map, `now`/idempotencyKey bơm từ ngoài.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  createSeedState,
  loadMockState,
  saveMockState,
  type MockStorage,
} from '../../src/backend/marketplace/mock/store';
import { acceptMockQuote } from '../../src/backend/marketplace/mock/print';
import {
  advanceMockJobStage,
  isMockQcError,
  latestQcForJob,
  listWorkshopJobs,
  markMockFileVerified,
  mockJobGate,
  saveMockQc,
  shipMockJob,
  shipmentForJob,
  type MockQcErrorCode,
} from '../../src/backend/marketplace/mock/qc';
import type { MarketplaceMockState } from '../../src/types/marketplaceMock';

const NOW = '2026-11-16T03:00:00.000Z';
const WORKSHOP_A = 'demo-workshop-a';
const WORKSHOP_B = 'demo-workshop-b';
const JOB_QUEUED = 'demo-job-01';
const JOB_QC = 'demo-job-02';

function expectCode(fn: () => unknown, code: MockQcErrorCode): void {
  assert.throws(fn, (error: unknown) => isMockQcError(error) && error.code === code);
}

function clone(state: MarketplaceMockState): MarketplaceMockState {
  return JSON.parse(JSON.stringify(state)) as MarketplaceMockState;
}

function qcInput(overrides: Record<string, unknown> = {}) {
  return {
    workshopId: WORKSHOP_A,
    result: 'pass' as const,
    notes: '[DEMO] đủ lớp, không cong vênh',
    proofLabel: '[DEMO] ảnh chụp bài kiểm tra',
    actor: WORKSHOP_A,
    idempotencyKey: 'demo-qc-test-01',
    ...overrides,
  };
}

function shipInput(overrides: Record<string, unknown> = {}) {
  return {
    workshopId: WORKSHOP_A,
    carrier: 'GHN',
    trackingCode: 'DEMO-TRACK-01',
    idempotencyKey: 'demo-ship-test-01',
    ...overrides,
  };
}

/** Seed + chấp nhận báo giá demo-quote-01, gắn đơn đã trả, xác minh tệp ⇒ cổng mở. */
function stateWithOpenGate(): MarketplaceMockState {
  const accepted = acceptMockQuote(
    createSeedState(),
    'demo-rfq-01',
    'demo-quote-01',
    { idempotencyKey: 'test-accept-job-01' },
    NOW
  );
  const state = clone(accepted.state);
  const job = state.jobs.find((item) => item.id === JOB_QUEUED);
  assert.ok(job);
  job.orderId = 'demo-order-03';
  job.fileVerified = true;
  return state;
}

function memoryStorage(): MockStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe('mockJobGate — paid + báo giá chấp nhận + tệp xác minh', () => {
  test('job chờ nhận thiếu cả ba ⇒ nêu đủ 3 lý do chặn', () => {
    const state = createSeedState();
    const job = state.jobs.find((item) => item.id === JOB_QUEUED);
    assert.ok(job);
    const gate = mockJobGate(state, job);

    assert.equal(gate.ready, false);
    assert.equal(gate.paid, false);
    assert.equal(gate.quoteAccepted, false);
    assert.equal(gate.fileVerified, false);
    assert.deepEqual(gate.blockers, ['payment', 'quote', 'file']);
    assert.equal(gate.reasons.length, 3);
  });

  test('job seed ở nấc QC có đủ 3 điều kiện', () => {
    const state = createSeedState();
    const job = state.jobs.find((item) => item.id === JOB_QC);
    assert.ok(job);
    assert.deepEqual(mockJobGate(state, job), {
      ready: true,
      paid: true,
      quoteAccepted: true,
      fileVerified: true,
      blockers: [],
      reasons: [],
    });
  });

  test('có báo giá + tệp nhưng chưa gắn đơn đã trả ⇒ chỉ còn blocker payment', () => {
    const accepted = acceptMockQuote(
      createSeedState(),
      'demo-rfq-01',
      'demo-quote-01',
      { idempotencyKey: 'test-gate-accept' },
      NOW
    );
    const verified = markMockFileVerified(
      accepted.state,
      JOB_QUEUED,
      { workshopId: WORKSHOP_A, idempotencyKey: 'test-gate-verify' },
      NOW
    );

    const gate = mockJobGate(verified.state, verified.value);
    assert.equal(gate.ready, false);
    assert.deepEqual(gate.blockers, ['payment']);
  });
});

describe('advanceMockJobStage — chỉ tiến một nấc khi cổng mở', () => {
  test('thiếu điều kiện ⇒ STAGE_GATE, state không đổi', () => {
    const accepted = acceptMockQuote(
      createSeedState(),
      'demo-rfq-01',
      'demo-quote-01',
      { idempotencyKey: 'test-advance-accept' },
      NOW
    );
    const before = clone(accepted.state);

    expectCode(
      () =>
        advanceMockJobStage(
          accepted.state,
          JOB_QUEUED,
          { workshopId: WORKSHOP_A, idempotencyKey: 'test-advance-blocked' },
          NOW
        ),
      'STAGE_GATE'
    );
    assert.deepEqual(accepted.state, before);
  });

  test('đủ điều kiện ⇒ 0→1→2→3 (QC) rồi dừng; không nhảy/lùi nấc', () => {
    const state = stateWithOpenGate();
    const first = advanceMockJobStage(
      state,
      JOB_QUEUED,
      { workshopId: WORKSHOP_A, idempotencyKey: 'test-advance-1' },
      NOW
    );
    assert.equal(first.value.stageIndex, 1);
    assert.equal(first.value.status, 'accepted');

    const second = advanceMockJobStage(
      first.state,
      JOB_QUEUED,
      { workshopId: WORKSHOP_A, idempotencyKey: 'test-advance-2' },
      NOW
    );
    assert.equal(second.value.stageIndex, 2);
    assert.equal(second.value.status, 'printing');

    const third = advanceMockJobStage(
      second.state,
      JOB_QUEUED,
      { workshopId: WORKSHOP_A, idempotencyKey: 'test-advance-3' },
      NOW
    );
    assert.equal(third.value.stageIndex, 3);
    assert.equal(third.value.status, 'qc');

    expectCode(
      () =>
        advanceMockJobStage(
          third.state,
          JOB_QUEUED,
          { workshopId: WORKSHOP_A, idempotencyKey: 'test-advance-4' },
          NOW
        ),
      'JOB_STATE'
    );
  });

  test('cùng idempotencyKey không tiến thêm nấc', () => {
    const state = stateWithOpenGate();
    const first = advanceMockJobStage(
      state,
      JOB_QUEUED,
      { workshopId: WORKSHOP_A, idempotencyKey: 'test-advance-once' },
      NOW
    );
    const again = advanceMockJobStage(
      first.state,
      JOB_QUEUED,
      { workshopId: WORKSHOP_A, idempotencyKey: 'test-advance-once' },
      NOW
    );
    assert.equal(again.value.stageIndex, first.value.stageIndex);
    assert.equal(again.state.jobs.filter((job) => job.id === JOB_QUEUED).length, 1);
  });

  test('xưởng B không chuyển nấc/xác minh việc của xưởng A', () => {
    const state = stateWithOpenGate();
    expectCode(
      () =>
        advanceMockJobStage(
          state,
          JOB_QUEUED,
          { workshopId: WORKSHOP_B, idempotencyKey: 'test-advance-b' },
          NOW
        ),
      'WORKSHOP_MISMATCH'
    );
    expectCode(
      () =>
        markMockFileVerified(
          state,
          JOB_QUEUED,
          { workshopId: WORKSHOP_B, idempotencyKey: 'test-verify-b' },
          NOW
        ),
      'WORKSHOP_MISMATCH'
    );
  });
});

describe('saveMockQc — chỉ ghi ở nấc QC, lưu notes + nhãn bằng chứng', () => {
  test('job chưa tới nấc QC ⇒ JOB_STATE', () => {
    expectCode(
      () => saveMockQc(createSeedState(), JOB_QUEUED, qcInput(), NOW),
      'JOB_STATE'
    );
  });

  test('thiếu notes/nhãn bằng chứng hoặc xưởng sai ⇒ typed error', () => {
    const state = createSeedState();
    expectCode(
      () => saveMockQc(state, JOB_QC, qcInput({ notes: '   ' }), NOW),
      'INVALID_INPUT'
    );
    expectCode(
      () => saveMockQc(state, JOB_QC, qcInput({ proofLabel: '' }), NOW),
      'INVALID_INPUT'
    );
    expectCode(
      () => saveMockQc(state, JOB_QC, qcInput({ workshopId: WORKSHOP_B }), NOW),
      'WORKSHOP_MISMATCH'
    );
  });

  test('bản ghi QC giữ đúng result/notes/proofLabel/actor', () => {
    const result = saveMockQc(
      createSeedState(),
      JOB_QC,
      qcInput({ result: 'fail', notes: '[DEMO] lỗi lớp đầu', proofLabel: '[DEMO] ảnh lỗi' }),
      NOW
    );
    assert.equal(result.value.jobId, JOB_QC);
    assert.equal(result.value.result, 'fail');
    assert.equal(result.value.notes, '[DEMO] lỗi lớp đầu');
    assert.equal(result.value.proofLabel, '[DEMO] ảnh lỗi');
    assert.equal(result.value.actor, WORKSHOP_A);
    assert.equal(result.value.createdAt, NOW);
    assert.equal(latestQcForJob(result.state, JOB_QC)?.id, result.value.id);
    // Pure: state đầu không bị sửa.
    assert.equal(createSeedState().qcRecords.length, 1);
  });

  test('cùng key + payload trả đúng bản ghi; payload khác ⇒ IDEMPOTENCY_CONFLICT', () => {
    const state = createSeedState();
    const first = saveMockQc(state, JOB_QC, qcInput({ idempotencyKey: 'test-qc-idem' }), NOW);
    const again = saveMockQc(first.state, JOB_QC, qcInput({ idempotencyKey: 'test-qc-idem' }), NOW);

    assert.equal(again.value.id, first.value.id);
    assert.equal(again.state.qcRecords.length, first.state.qcRecords.length);
    expectCode(
      () =>
        saveMockQc(
          first.state,
          JOB_QC,
          qcInput({ idempotencyKey: 'test-qc-idem', notes: '[DEMO] nội dung khác' }),
          NOW
        ),
      'IDEMPOTENCY_CONFLICT'
    );
  });

  test('job đã giao ⇒ không ghi thêm QC', () => {
    const shipped = shipMockJob(createSeedState(), JOB_QC, shipInput(), NOW);
    expectCode(
      () => saveMockQc(shipped.state, JOB_QC, qcInput({ idempotencyKey: 'test-qc-after-ship' }), NOW),
      'JOB_STATE'
    );
  });
});

describe('shipMockJob — chỉ sau QC gần nhất đạt, không bịa carrier/tracking', () => {
  test('chưa có bản ghi QC ⇒ QC_REQUIRED, không tạo shipment', () => {
    const state = clone(createSeedState());
    state.qcRecords = [];
    expectCode(() => shipMockJob(state, JOB_QC, shipInput(), NOW), 'QC_REQUIRED');
    assert.equal(state.shipments.length, 0);
  });

  test('QC gần nhất fail ⇒ QC_REJECTED; QC pass mới ghi được shipment', () => {
    const failed = saveMockQc(
      createSeedState(),
      JOB_QC,
      qcInput({ result: 'fail', notes: '[DEMO] lỗi kích thước', idempotencyKey: 'test-qc-fail' }),
      NOW
    );
    expectCode(() => shipMockJob(failed.state, JOB_QC, shipInput(), NOW), 'QC_REJECTED');

    const passed = saveMockQc(
      failed.state,
      JOB_QC,
      qcInput({ result: 'pass', idempotencyKey: 'test-qc-pass' }),
      NOW
    );
    assert.equal(latestQcForJob(passed.state, JOB_QC)?.result, 'pass');

    const shipped = shipMockJob(passed.state, JOB_QC, shipInput(), NOW);
    assert.equal(shipped.value.jobId, JOB_QC);
    assert.equal(shipped.value.carrier, 'GHN');
    assert.equal(shipped.value.trackingCode, 'DEMO-TRACK-01');
    assert.equal(shipped.value.shippedAt, NOW);
    assert.equal(
      shipped.state.jobs.find((job) => job.id === JOB_QC)?.status,
      'shipped'
    );
    assert.equal(shipped.state.shipments.length, 1);
    // Không đụng đơn/tiền/ledger.
    assert.deepEqual(shipped.state.orders, passed.state.orders);
    assert.deepEqual(shipped.state.ledger, passed.state.ledger);
  });

  test('carrier/tracking trống hoặc không hợp lệ ⇒ INVALID_INPUT, không ghi shipment', () => {
    const state = createSeedState();
    expectCode(
      () => shipMockJob(state, JOB_QC, shipInput({ carrier: '   ' }), NOW),
      'INVALID_INPUT'
    );
    expectCode(
      () => shipMockJob(state, JOB_QC, shipInput({ trackingCode: '123456' }), NOW),
      'INVALID_INPUT'
    );
    expectCode(
      () => shipMockJob(state, JOB_QC, shipInput({ trackingCode: '' }), NOW),
      'INVALID_INPUT'
    );
    assert.equal(state.shipments.length, 0);
  });

  test('idempotent: cùng key+payload không tạo shipment thứ hai; key khác sau khi giao ⇒ ALREADY_SHIPPED', () => {
    const first = shipMockJob(createSeedState(), JOB_QC, shipInput(), NOW);
    const again = shipMockJob(first.state, JOB_QC, shipInput(), NOW);

    assert.equal(again.value.id, first.value.id);
    assert.equal(again.state.shipments.length, 1);
    expectCode(
      () => shipMockJob(first.state, JOB_QC, shipInput({ idempotencyKey: 'test-ship-new' }), NOW),
      'ALREADY_SHIPPED'
    );
  });

  test('xưởng B không ghi nhận giao hàng cho việc của xưởng A', () => {
    expectCode(
      () => shipMockJob(createSeedState(), JOB_QC, shipInput({ workshopId: WORKSHOP_B }), NOW),
      'WORKSHOP_MISMATCH'
    );
  });
});

describe('A/B isolation + reload sessionStorage', () => {
  test('xưởng A chỉ thấy job A, xưởng B thấy rỗng', () => {
    const state = createSeedState();
    assert.deepEqual(
      listWorkshopJobs(state, WORKSHOP_A).map((job) => job.id),
      [JOB_QUEUED, JOB_QC]
    );
    assert.deepEqual(listWorkshopJobs(state, WORKSHOP_B), []);
    assert.deepEqual(listWorkshopJobs(state, '   '), []);
  });

  test('QC + shipment còn nguyên sau khi ghi/đọc lại state (F5)', () => {
    const storage = memoryStorage();
    saveMockState(createSeedState(), storage);

    let state = loadMockState(storage);
    const qc = saveMockQc(
      state,
      JOB_QC,
      qcInput({ idempotencyKey: 'test-persist-qc' }),
      NOW
    );
    saveMockState(qc.state, storage);

    state = loadMockState(storage);
    assert.equal(latestQcForJob(state, JOB_QC)?.id, qc.value.id);

    const shipped = shipMockJob(
      state,
      JOB_QC,
      shipInput({ idempotencyKey: 'test-persist-ship' }),
      NOW
    );
    saveMockState(shipped.state, storage);

    const reloaded = loadMockState(storage);
    assert.equal(shipmentForJob(reloaded, JOB_QC)?.trackingCode, 'DEMO-TRACK-01');
    assert.equal(
      reloaded.jobs.find((job) => job.id === JOB_QC)?.status,
      'shipped'
    );
  });
});

describe('ràng buộc môi trường mock', () => {
  test('qc.ts không import React/Supabase/Storage/WorkshopService và không gọi mạng', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/backend/marketplace/mock/qc.ts'),
      'utf8'
    );
    assert.doesNotMatch(source, /from ['"][^'"]*react/i);
    assert.doesNotMatch(source, /from ['"][^'"]*supabase/i);
    assert.doesNotMatch(source, /from ['"][^'"]*workshopService/i);
    assert.doesNotMatch(source, /from ['"][^'"]*mock\/store/i);
    assert.doesNotMatch(source, /sessionStorage|localStorage/);
    assert.doesNotMatch(source, /\bfetch\s*\(/);
  });
});
