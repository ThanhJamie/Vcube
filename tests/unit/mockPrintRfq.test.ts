/**
 * Unit test — Print RFQ mock (Task M3-01).
 *
 * Vì sao quan trọng: `/quote` chỉ được gửi METADATA tệp đã parse cho xưởng demo. Nếu helper
 * nhận tên/dung lượng rỗng, hay mỗi lần bấm tạo thêm một RFQ, demo sẽ dạy sai luật marketplace:
 * yêu cầu báo giá không phải đơn payable, và retry không được nhân bản dữ liệu.
 *
 * Test thuần: không React, không DOM, không Supabase/Storage thật; storage bơm từ ngoài.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  createRfq,
  createSeedState,
  loadMockState,
  saveMockState,
  type MockStorage,
} from '../../src/backend/marketplace/mock/store';
import {
  buildMockRfqInput,
  mockRfqIdempotencyKey,
  parseMockFileSize,
} from '../../src/backend/marketplace/mock/print';

const NOW = '2026-11-16T09:00:00.000Z';
const KEY = mockRfqIdempotencyKey('ana-123');
const FILE = {
  fileName: 'gear.stl',
  fileSize: '2.5 MB',
  sha256Hash: 'a'.repeat(64),
};

function memoryStorage(): MockStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe('parseMockFileSize — metadata từ AnalysisFile', () => {
  test('đọc chuỗi đã format của formatFileSize và số byte trần', () => {
    assert.equal(parseMockFileSize('512 B'), 512);
    assert.equal(parseMockFileSize('2.5 KB'), 2560);
    assert.equal(parseMockFileSize('2.5 MB'), Math.round(2.5 * 1024 * 1024));
    assert.equal(parseMockFileSize(2048), 2048);
  });

  test('không đọc được ⇒ 0 (caller từ chối, không đoán dung lượng)', () => {
    assert.equal(parseMockFileSize(''), 0);
    assert.equal(parseMockFileSize('—'), 0);
    assert.equal(parseMockFileSize('0 B'), 0);
    assert.equal(parseMockFileSize(Number.NaN), 0);
  });
});

describe('mockRfqIdempotencyKey — ổn định theo tệp', () => {
  test('cùng fileId ⇒ cùng khoá; khác tệp ⇒ khác khoá; dài 6–128 ký tự', () => {
    assert.equal(mockRfqIdempotencyKey('ana-1'), mockRfqIdempotencyKey('ana-1'));
    assert.notEqual(mockRfqIdempotencyKey('ana-1'), mockRfqIdempotencyKey('ana-2'));
    const key = mockRfqIdempotencyKey('ana-1');
    assert.ok(key.length >= 6 && key.length <= 128);
  });

  test('fileId rỗng ⇒ lỗi', () => {
    assert.throws(() => mockRfqIdempotencyKey('   '), /thiếu id/);
  });
});

describe('buildMockRfqInput — trust boundary', () => {
  test('chỉ dựng metadata, checksum demo, deterministic', () => {
    const input = buildMockRfqInput({ buyerId: 'demo-buyer', file: FILE, idempotencyKey: KEY });

    assert.deepEqual(Object.keys(input).sort(), [
      'buyerId',
      'checksum',
      'fileName',
      'fileSize',
      'idempotencyKey',
    ]);
    assert.equal(input.buyerId, 'demo-buyer');
    assert.equal(input.fileName, 'gear.stl');
    assert.equal(input.fileSize, Math.round(2.5 * 1024 * 1024));
    assert.match(input.checksum, /^demo-[a-f0-9]{32}$/);
    assert.equal(input.idempotencyKey, KEY);
    assert.deepEqual(
      buildMockRfqInput({ buyerId: 'demo-buyer', file: FILE, idempotencyKey: KEY }),
      input
    );
  });

  test('không có sha256 ⇒ checksum vẫn demo- và deterministic', () => {
    const file = { fileName: 'part.3mf', fileSize: '1.0 MB' };
    const a = buildMockRfqInput({ buyerId: 'demo-buyer', file, idempotencyKey: KEY });
    const b = buildMockRfqInput({ buyerId: 'demo-buyer', file, idempotencyKey: KEY });
    assert.match(a.checksum, /^demo-[a-f0-9]{16}$/);
    assert.equal(a.checksum, b.checksum);
  });

  test('tệp không hợp lệ ⇒ ném lỗi rõ ràng', () => {
    assert.throws(
      () => buildMockRfqInput({ buyerId: 'demo-buyer', file: { ...FILE, fileName: '  ' }, idempotencyKey: KEY }),
      /tên tệp/
    );
    assert.throws(
      () => buildMockRfqInput({ buyerId: 'demo-buyer', file: { ...FILE, fileSize: '0 B' }, idempotencyKey: KEY }),
      /dung lượng/
    );
    assert.throws(
      () => buildMockRfqInput({ buyerId: 'demo-buyer', file: { ...FILE, fileSize: '—' }, idempotencyKey: KEY }),
      /dung lượng/
    );
    assert.throws(
      () => buildMockRfqInput({ buyerId: '  ', file: FILE, idempotencyKey: KEY }),
      /buyerId/
    );
    assert.throws(
      () => buildMockRfqInput({ buyerId: 'demo-buyer', file: FILE, idempotencyKey: 'short' }),
      /6–128/
    );
  });
});

describe('store createRfq — RFQ metadata, không đơn/ledger', () => {
  test('tạo RFQ submitted; bấm lặp cùng khoá ⇒ vẫn một RFQ', () => {
    const seed = createSeedState();
    const before = {
      orders: seed.orders.length,
      ledger: seed.ledger.length,
      entitlements: seed.entitlements.length,
      rfqs: seed.rfqs.length,
    };
    const input = buildMockRfqInput({ buyerId: 'demo-buyer', file: FILE, idempotencyKey: KEY });

    const first = createRfq(seed, input, NOW);
    const second = createRfq(first.state, input, NOW);

    assert.equal(second.value.id, first.value.id);
    assert.equal(first.state.rfqs.length, before.rfqs + 1);
    assert.equal(second.state.rfqs.length, before.rfqs + 1);
    assert.equal(first.value.status, 'submitted');
    assert.equal(first.value.fileName, FILE.fileName);
    assert.equal(first.value.fileSize, input.fileSize);
    assert.equal(first.value.checksum, input.checksum);

    assert.equal(first.state.orders.length, before.orders, 'RFQ không được tạo order payable');
    assert.equal(first.state.ledger.length, before.ledger, 'RFQ không được ghi ledger');
    assert.equal(
      first.state.entitlements.length,
      before.entitlements,
      'RFQ không được cấp quyền tải tệp'
    );
  });

  test('cùng khoá + payload khác ⇒ xung đột, không ghi bản ghi thứ hai', () => {
    const input = buildMockRfqInput({ buyerId: 'demo-buyer', file: FILE, idempotencyKey: KEY });
    const first = createRfq(createSeedState(), input, NOW);

    assert.throws(
      () => createRfq(first.state, { ...input, fileSize: input.fileSize + 1 }, NOW),
      /xung đột idempotencyKey/
    );
  });

  test('F5 (reload) còn metadata RFQ trong storage', () => {
    const storage = memoryStorage();
    const input = buildMockRfqInput({ buyerId: 'demo-buyer', file: FILE, idempotencyKey: KEY });
    const created = createRfq(createSeedState(), input, NOW);
    saveMockState(created.state, storage);

    const reloaded = loadMockState(storage);
    const rfq = reloaded.rfqs.find((item) => item.id === created.value.id);
    assert.ok(rfq);
    assert.equal(rfq.fileName, FILE.fileName);
    assert.equal(rfq.fileSize, input.fileSize);
    assert.equal(rfq.checksum, input.checksum);
    assert.equal(rfq.status, 'submitted');
    assert.equal(reloaded.orders.length, created.state.orders.length);
  });
});

describe('mock/print.ts — biên mock-only', () => {
  test('không import React/Supabase/service DB/storage', () => {
    const source = readFileSync(
      join(process.cwd(), 'src', 'backend', 'marketplace', 'mock', 'print.ts'),
      'utf8'
    );
    for (const forbidden of [
      'react',
      'supabase',
      'orderService',
      'orderGateway',
      'dbService',
      'localStorage',
      'sessionStorage',
      'createDigital',
    ]) {
      assert.ok(!source.includes(forbidden), `print.ts không được chứa "${forbidden}"`);
    }
  });
});
