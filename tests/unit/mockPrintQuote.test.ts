/**
 * Unit test — Workshop quote/accept/decline/SLA mock (Task M3-02).
 *
 * Vì sao quan trọng: vòng đời báo giá in là nơi dễ dạy sai luật nhất. Nếu bản N+1 không
 * vô hiệu bản N, báo giá hết hạn vẫn chấp nhận được, hay xưởng B thao tác được trên việc
 * của xưởng A thì demo sẽ hứa những quyền mà DB thật (phase D) không có. Test cũng chốt:
 * luồng quote KHÔNG tạo đơn/thanh toán/ledger.
 *
 * Test thuần: không React/DOM/Supabase; `now`/idempotency key bơm từ ngoài.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createRfq, createSeedState } from '../../src/backend/marketplace/mock/store';
import {
  acceptMockJob,
  acceptMockQuote,
  declineQuote,
  isMockPrintError,
  isQuoteExpired,
  listWorkshopRfqRows,
  quoteRfq,
  reassignMockJob,
  type MockPrintErrorCode,
} from '../../src/backend/marketplace/mock/print';
import type { MarketplaceMockState } from '../../src/types/marketplaceMock';

const NOW = '2026-11-16T03:00:00.000Z';
const FUTURE = '2026-12-31T00:00:00.000Z';
const PAST = '2026-11-15T00:00:00.000Z';
const AFTER_EXPIRY = '2027-01-01T00:00:00.000Z';
const WORKSHOP_A = 'demo-workshop-a';
const WORKSHOP_B = 'demo-workshop-b';

function expectCode(fn: () => unknown, code: MockPrintErrorCode): void {
  assert.throws(fn, (error: unknown) => isMockPrintError(error) && error.code === code);
}

function clone(state: MarketplaceMockState): MarketplaceMockState {
  return JSON.parse(JSON.stringify(state)) as MarketplaceMockState;
}

/** Seed + một RFQ mới `submitted` để test trọn vòng đời không đụng fixture quoted. */
function stateWithSubmittedRfq(): { state: MarketplaceMockState; rfqId: string } {
  const result = createRfq(
    createSeedState(),
    {
      buyerId: 'demo-buyer',
      fileName: '[DEMO] bracket.stl',
      fileSize: 2048,
      checksum: 'demo-checksum-9f8e7d',
      idempotencyKey: 'demo-rfq-m3-02-01',
    },
    NOW
  );
  return { state: result.state, rfqId: result.value.id };
}

function quoteInput(overrides: Record<string, unknown> = {}) {
  return {
    workshopId: WORKSHOP_A,
    unitPrice: 350000,
    etaDays: 2,
    expiresAt: FUTURE,
    idempotencyKey: 'demo-quote-m3-02-01',
    ...overrides,
  };
}

describe('listWorkshopRfqRows — hàng đợi RFQ theo xưởng', () => {
  test('xưởng A thấy RFQ demo-rfq-01 (quoted) + quote và job QC của mình', () => {
    const seed = createSeedState();
    const rows = listWorkshopRfqRows(seed, WORKSHOP_A, NOW);

    assert.deepEqual(rows.map((row) => row.rfq.id), ['demo-rfq-01', 'demo-rfq-02']);
    const quoted = rows.find((row) => row.rfq.id === 'demo-rfq-01');
    assert.equal(quoted?.rfq.status, 'quoted');
    assert.equal(quoted?.quote?.id, 'demo-quote-01');
    assert.equal(quoted?.quote?.version, 1);
    assert.equal(quoted?.quoteExpired, false);
    assert.equal(quoted?.openForQuote, true);
    assert.equal(quoted?.job?.id, 'demo-job-01');
    assert.equal(quoted?.job?.status, 'queued');

    const accepted = rows.find((row) => row.rfq.id === 'demo-rfq-02');
    assert.equal(accepted?.quote?.status, 'accepted');
    assert.equal(accepted?.job?.status, 'qc');
    assert.equal(accepted?.openForQuote, false);
  });

  test('xưởng B không thấy báo giá/việc của xưởng A', () => {
    const seed = createSeedState();
    assert.deepEqual(listWorkshopRfqRows(seed, WORKSHOP_B, NOW), []);
  });
});

describe('quoteRfq — version N/N+1 và idempotency', () => {
  test('báo giá trên RFQ quoted tạo version 2 và bản 1 thành superseded', () => {
    const seed = createSeedState();
    const result = quoteRfq(seed, 'demo-rfq-01', quoteInput(), NOW);

    assert.equal(result.value.version, 2);
    assert.equal(result.value.status, 'active');
    assert.equal(
      result.state.quotes.find((quote) => quote.id === 'demo-quote-01')?.status,
      'superseded'
    );
    // Pure: state gốc không bị sửa.
    assert.equal(
      seed.quotes.find((quote) => quote.id === 'demo-quote-01')?.status,
      'active'
    );
    assert.equal(result.state.rfqs.find((rfq) => rfq.id === 'demo-rfq-01')?.status, 'quoted');
  });

  test('cùng key + payload trả đúng bản ghi, không tạo bản đôi', () => {
    const seed = createSeedState();
    const first = quoteRfq(seed, 'demo-rfq-01', quoteInput(), NOW);
    const again = quoteRfq(first.state, 'demo-rfq-01', quoteInput(), NOW);

    assert.equal(again.value.id, first.value.id);
    assert.equal(again.state.quotes.length, first.state.quotes.length);
  });

  test('cùng key nhưng payload khác ⇒ lỗi typed, không âm thầm ghi đè', () => {
    const seed = createSeedState();
    const first = quoteRfq(seed, 'demo-rfq-01', quoteInput(), NOW);

    expectCode(
      () => quoteRfq(first.state, 'demo-rfq-01', quoteInput({ unitPrice: 1 }), NOW),
      'IDEMPOTENCY_CONFLICT'
    );
  });

  test('RFQ đã chấp nhận/từ chối ⇒ không báo giá mới', () => {
    expectCode(
      () => quoteRfq(createSeedState(), 'demo-rfq-02', quoteInput({ idempotencyKey: 'demo-quote-closed' }), NOW),
      'RFQ_CLOSED'
    );
  });
});

describe('expiry — báo giá quá hạn không dùng được', () => {
  test('tạo báo giá với expiresAt trong quá khứ ⇒ QUOTE_EXPIRED', () => {
    const { state, rfqId } = stateWithSubmittedRfq();
    expectCode(() => quoteRfq(state, rfqId, quoteInput({ expiresAt: PAST }), NOW), 'QUOTE_EXPIRED');
  });

  test('chấp nhận báo giá đã hết hạn ⇒ QUOTE_EXPIRED; hàng đợi báo quoteExpired', () => {
    const seed = createSeedState();
    const expired = clone(seed);
    const target = expired.quotes.find((quote) => quote.id === 'demo-quote-01');
    assert.ok(target);
    target.expiresAt = PAST;

    assert.equal(isQuoteExpired(target, AFTER_EXPIRY), true);
    expectCode(
      () =>
        acceptMockQuote(
          expired,
          'demo-rfq-01',
          'demo-quote-01',
          { idempotencyKey: 'demo-accept-expired' },
          AFTER_EXPIRY
        ),
      'QUOTE_EXPIRED'
    );
    const row = listWorkshopRfqRows(expired, WORKSHOP_A, AFTER_EXPIRY).find(
      (item) => item.rfq.id === 'demo-rfq-01'
    );
    assert.equal(row?.quoteExpired, true);
  });
});

describe('acceptMockQuote — đúng version, tạo job queued, không tạo đơn', () => {
  test('bản đã superseded không chấp nhận được; bản active tạo job nấc 0', () => {
    const { state, rfqId } = stateWithSubmittedRfq();
    const v1 = quoteRfq(state, rfqId, quoteInput(), NOW);
    const v2 = quoteRfq(
      v1.state,
      rfqId,
      quoteInput({ unitPrice: 360000, idempotencyKey: 'demo-quote-m3-02-02' }),
      NOW
    );

    expectCode(
      () =>
        acceptMockQuote(
          v2.state,
          rfqId,
          v1.value.id,
          { idempotencyKey: 'demo-accept-v1' },
          NOW
        ),
      'QUOTE_NOT_ACTIVE'
    );

    const accepted = acceptMockQuote(
      v2.state,
      rfqId,
      v2.value.id,
      { idempotencyKey: 'demo-accept-v2' },
      NOW
    );
    assert.equal(accepted.value.status, 'accepted');
    assert.equal(accepted.state.rfqs.find((rfq) => rfq.id === rfqId)?.status, 'accepted');

    const job = accepted.state.jobs.find((item) => item.rfqId === rfqId);
    assert.ok(job);
    assert.equal(job?.workshopId, WORKSHOP_A);
    assert.equal(job?.status, 'queued');
    assert.equal(job?.stageIndex, 0);
    assert.equal(job?.acceptedQuoteId, v2.value.id);
    assert.equal(job?.fileVerified, false);

    // Không có đơn/thanh toán/ledger nào được tạo bởi luồng báo giá.
    assert.deepEqual(accepted.state.orders, state.orders);
    assert.deepEqual(accepted.state.ledger, state.ledger);
  });

  test('RFQ seed đã có job chờ: chấp nhận báo giá gắn job đó, không tạo job đôi', () => {
    const seed = createSeedState();
    const accepted = acceptMockQuote(
      seed,
      'demo-rfq-01',
      'demo-quote-01',
      { idempotencyKey: 'demo-accept-seed' },
      NOW
    );
    const linked = accepted.state.jobs.find((item) => item.id === 'demo-job-01');
    assert.equal(linked?.acceptedQuoteId, 'demo-quote-01');
    assert.equal(accepted.state.jobs.length, seed.jobs.length);
  });

  test('bấm chấp nhận lặp cùng key không tạo job thứ hai', () => {
    const seed = createSeedState();
    const input = { idempotencyKey: 'demo-accept-once' };
    const first = acceptMockQuote(seed, 'demo-rfq-01', 'demo-quote-01', input, NOW);
    const again = acceptMockQuote(first.state, 'demo-rfq-01', 'demo-quote-01', input, NOW);

    assert.equal(again.value.id, first.value.id);
    assert.equal(again.state.jobs.length, first.state.jobs.length);
  });
});

describe('declineQuote — lý do bắt buộc, đúng xưởng, RFQ → declined', () => {
  test('thiếu lý do ⇒ INVALID_INPUT; xưởng B không từ chối được báo giá của A', () => {
    const seed = createSeedState();
    expectCode(
      () =>
        declineQuote(
          seed,
          'demo-rfq-01',
          'demo-quote-01',
          { workshopId: WORKSHOP_A, reason: '   ', idempotencyKey: 'demo-decline-empty' },
          NOW
        ),
      'INVALID_INPUT'
    );
    expectCode(
      () =>
        declineQuote(
          seed,
          'demo-rfq-01',
          'demo-quote-01',
          {
            workshopId: WORKSHOP_B,
            reason: 'Hết vật liệu',
            idempotencyKey: 'demo-decline-b',
          },
          NOW
        ),
      'WORKSHOP_MISMATCH'
    );
  });

  test('từ chối hợp lệ trả kèm lý do, RFQ chỉ còn xưởng A thấy', () => {
    const seed = createSeedState();
    const result = declineQuote(
      seed,
      'demo-rfq-01',
      'demo-quote-01',
      {
        workshopId: WORKSHOP_A,
        reason: 'Hết vật liệu PETG cho tuần này',
        idempotencyKey: 'demo-decline-01',
      },
      NOW
    );

    assert.equal(result.value.reason, 'Hết vật liệu PETG cho tuần này');
    assert.equal(result.value.quote.status, 'declined');
    assert.equal(
      result.state.rfqs.find((rfq) => rfq.id === 'demo-rfq-01')?.status,
      'declined'
    );
    assert.equal(listWorkshopRfqRows(result.state, WORKSHOP_A, NOW).length, 2);
    assert.deepEqual(listWorkshopRfqRows(result.state, WORKSHOP_B, NOW), []);
    assert.deepEqual(result.state.orders, seed.orders);
  });

  test('bản đã bị thay thế không từ chối được', () => {
    const seed = createSeedState();
    const v2 = quoteRfq(seed, 'demo-rfq-01', quoteInput(), NOW);
    expectCode(
      () =>
        declineQuote(
          v2.state,
          'demo-rfq-01',
          'demo-quote-01',
          { workshopId: WORKSHOP_A, reason: 'Không làm nữa', idempotencyKey: 'demo-decline-v1' },
          NOW
        ),
      'QUOTE_NOT_ACTIVE'
    );
  });
});

describe('A/B isolation, suspended, reassign', () => {
  test('xưởng B không nhận việc/không chuyển việc của xưởng A', () => {
    const seed = createSeedState();
    expectCode(
      () =>
        acceptMockJob(
          seed,
          'demo-job-01',
          { workshopId: WORKSHOP_B, idempotencyKey: 'demo-job-b' },
          NOW
        ),
      'WORKSHOP_MISMATCH'
    );
    expectCode(
      () =>
        reassignMockJob(
          seed,
          'demo-job-01',
          {
            fromWorkshopId: WORKSHOP_B,
            toWorkshopId: WORKSHOP_A,
            idempotencyKey: 'demo-move-b',
          },
          NOW
        ),
      'WORKSHOP_MISMATCH'
    );
  });

  test('xưởng tạm ngưng không báo giá/không nhận việc, nhưng vẫn trả việc được', () => {
    const seed = createSeedState();
    expectCode(
      () =>
        quoteRfq(
          seed,
          'demo-rfq-01',
          quoteInput({ idempotencyKey: 'demo-quote-suspended', suspended: true }),
          NOW
        ),
      'WORKSHOP_SUSPENDED'
    );
    expectCode(
      () =>
        acceptMockJob(
          seed,
          'demo-job-01',
          { workshopId: WORKSHOP_A, idempotencyKey: 'demo-job-suspended', suspended: true },
          NOW
        ),
      'WORKSHOP_SUSPENDED'
    );

    const declined = declineQuote(
      seed,
      'demo-rfq-01',
      'demo-quote-01',
      {
        workshopId: WORKSHOP_A,
        reason: 'Xưởng tạm ngưng, trả yêu cầu',
        idempotencyKey: 'demo-decline-suspended',
        suspended: true,
      },
      NOW
    );
    assert.equal(declined.value.quote.status, 'declined');
  });

  test('nhận việc → chuyển xưởng B → B nhận việc; A mất job', () => {
    const seed = createSeedState();
    const acceptedQuote = acceptMockQuote(
      seed,
      'demo-rfq-01',
      'demo-quote-01',
      { idempotencyKey: 'demo-accept-for-move' },
      NOW
    );
    const job = acceptedQuote.state.jobs.find((item) => item.rfqId === 'demo-rfq-01');
    assert.ok(job);

    const acceptedJob = acceptMockJob(
      acceptedQuote.state,
      job!.id,
      { workshopId: WORKSHOP_A, idempotencyKey: 'demo-accept-job-a' },
      NOW
    );
    assert.equal(acceptedJob.value.status, 'accepted');
    assert.equal(acceptedJob.value.stageIndex, 1);

    const moved = reassignMockJob(
      acceptedJob.state,
      job!.id,
      {
        fromWorkshopId: WORKSHOP_A,
        toWorkshopId: WORKSHOP_B,
        reason: 'Quá tải',
        idempotencyKey: 'demo-move-ab',
      },
      NOW
    );
    assert.equal(moved.value.workshopId, WORKSHOP_B);
    assert.equal(moved.value.status, 'queued');
    assert.equal(moved.value.stageIndex, 0);
    assert.equal(moved.value.fileVerified, false);

    const rowA = listWorkshopRfqRows(moved.state, WORKSHOP_A, NOW).find(
      (row) => row.rfq.id === 'demo-rfq-01'
    );
    assert.equal(rowA?.job, null);
    const rowB = listWorkshopRfqRows(moved.state, WORKSHOP_B, NOW).find(
      (row) => row.rfq.id === 'demo-rfq-01'
    );
    assert.equal(rowB?.job?.workshopId, WORKSHOP_B);

    const acceptedByB = acceptMockJob(
      moved.state,
      job!.id,
      { workshopId: WORKSHOP_B, idempotencyKey: 'demo-accept-job-b' },
      NOW
    );
    assert.equal(acceptedByB.value.status, 'accepted');
    assert.deepEqual(acceptedByB.state.orders, seed.orders);
    assert.deepEqual(acceptedByB.state.ledger, seed.ledger);
  });

  test('job đã vào in/QC không chuyển xưởng được', () => {
    const seed = createSeedState();
    expectCode(
      () =>
        reassignMockJob(
          seed,
          'demo-job-02',
          {
            fromWorkshopId: WORKSHOP_A,
            toWorkshopId: WORKSHOP_B,
            idempotencyKey: 'demo-move-qc',
          },
          NOW
        ),
      'JOB_STATE'
    );
  });
});

describe('ràng buộc môi trường mock', () => {
  test('print.ts không import React/Supabase/WorkshopService', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/backend/marketplace/mock/print.ts'),
      'utf8'
    );
    assert.doesNotMatch(source, /from ['"][^'"]*react/i);
    assert.doesNotMatch(source, /from ['"][^'"]*supabase/i);
    assert.doesNotMatch(source, /from ['"][^'"]*workshopService/i);
    assert.doesNotMatch(source, /\bfetch\s*\(/);
  });
});
