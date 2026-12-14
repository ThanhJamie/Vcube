/**
 * Unit test — CỔNG TỆP IN (V1, `src/lib/printFileReadiness.ts`).
 *
 * Vì sao quan trọng: gate cũ chỉ kiểm `printFile.path` khác rỗng ⇒ (a) đơn catalog không có
 * upload của khách bị khóa toàn bộ, (b) một chuỗi path do client tự khai (kể cả `verifiedAt`)
 * có thể mở cổng in. Test khóa lại luật fail-closed: chỉ kết quả xác minh của MÁY CHỦ mới mở.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  blocksEnteringPrinting,
  evaluatePrintFile,
  evaluatePrintFileGate,
  formatPrintFileGateReason,
  normalizePrintFilePath,
} from '../../src/lib/printFileReadiness';

const CUSTOM_PATH = 'print/9f1c0f3e-uid/draft-01/6f0c2a7e-print.stl';

describe('normalizePrintFilePath — chỉ nhận scheme print/<uid>/<draft>/<file>', () => {
  test('path đúng scheme', () => {
    assert.equal(normalizePrintFilePath(CUSTOM_PATH), CUSTOM_PATH);
    assert.equal(normalizePrintFilePath(`  ${CUSTOM_PATH}  `), CUSTOM_PATH);
  });

  test('path sai scheme / traversal bị từ chối', () => {
    for (const bad of [
      '',
      '   ',
      'stl/9f1c/file.stl',
      'print/a/b',
      'print/a/b/c/d.stl',
      'print/../draft/file.stl',
      'print/uid/draft/../file.stl',
      'print\\uid\\draft\\file.stl',
      '/print/uid/draft/file.stl',
      'print/uid/draft/file stl',
      null,
      undefined,
    ]) {
      assert.equal(normalizePrintFilePath(bad), null, `phải từ chối: ${String(bad)}`);
    }
  });
});

describe('evaluatePrintFile — nguồn custom_upload', () => {
  test('không có ref ⇒ missing, cổng đóng', () => {
    const result = evaluatePrintFile({ id: 'i1', name: 'Bánh răng' });
    assert.equal(result.state, 'missing');
    assert.equal(result.ready, false);
  });

  test('path đúng scheme nhưng CHƯA xác minh máy chủ ⇒ chưa mở cổng', () => {
    const result = evaluatePrintFile({
      id: 'i1',
      name: 'Bánh răng',
      printFile: { source: 'custom_upload', path: CUSTOM_PATH },
    });
    assert.equal(result.state, 'unverified');
    assert.equal(result.ready, false);
    assert.match(result.reason ?? '', /chưa được máy chủ xác minh/);
  });

  test('client tự khai verifiedAt KHÔNG mở cổng', () => {
    const result = evaluatePrintFile({
      id: 'i1',
      name: 'Bánh răng',
      printFile: { source: 'custom_upload', path: CUSTOM_PATH, verifiedAt: '2026-11-11T09:00:00.000Z' },
    });
    assert.equal(result.ready, false);
    assert.equal(result.state, 'unverified');
  });

  test('có xác minh máy chủ đúng path ⇒ ready', () => {
    const result = evaluatePrintFile(
      { id: 'i1', name: 'Bánh răng', printFile: { source: 'custom_upload', path: CUSTOM_PATH } },
      { verifiedPaths: [CUSTOM_PATH] },
    );
    assert.equal(result.ready, true);
    assert.equal(result.state, 'ready');
  });

  test('xác minh path KHÁC không mở cổng', () => {
    const result = evaluatePrintFile(
      { id: 'i1', name: 'Bánh răng', printFile: { source: 'custom_upload', path: CUSTOM_PATH } },
      { verifiedPaths: ['print/uid/khac/file.stl'] },
    );
    assert.equal(result.ready, false);
  });

  test('path sai chuẩn ⇒ invalid', () => {
    const result = evaluatePrintFile({
      id: 'i1',
      name: 'Bánh răng',
      printFile: { source: 'custom_upload', path: '../../etc/passwd' },
    });
    assert.equal(result.state, 'invalid');
  });

  test('ref cũ chỉ có path (không source) ⇒ không phải bằng chứng', () => {
    const result = evaluatePrintFile(
      { id: 'i1', name: 'Bánh răng', printFile: { path: CUSTOM_PATH } },
      { verifiedPaths: [CUSTOM_PATH] },
    );
    assert.equal(result.ready, false);
    assert.equal(result.state, 'unverified');
  });
});

describe('evaluatePrintFile — nguồn catalog_product', () => {
  test('chỉ có productId ⇒ catalog_unresolved (không được qua vì có productId)', () => {
    const result = evaluatePrintFile({
      id: 'i1',
      name: 'Mẫu catalog',
      printFile: { source: 'catalog_product', productId: 'prod-01' },
    });
    assert.equal(result.state, 'catalog_unresolved');
    assert.equal(result.ready, false);
  });

  test('productId + path tự khai vẫn chưa đủ', () => {
    const result = evaluatePrintFile({
      id: 'i1',
      name: 'Mẫu catalog',
      printFile: { source: 'catalog_product', productId: 'prod-01', path: CUSTOM_PATH, verifiedAt: '2026-11-11' },
    });
    assert.equal(result.ready, false);
  });

  test('máy chủ resolve được tệp nguồn ⇒ ready', () => {
    const result = evaluatePrintFile(
      { id: 'i1', name: 'Mẫu catalog', printFile: { source: 'catalog_product', productId: 'prod-01' } },
      { verifiedCatalogProductIds: ['prod-01'] },
    );
    assert.equal(result.ready, true);
  });

  test('thiếu productId ⇒ invalid', () => {
    const result = evaluatePrintFile({
      id: 'i1',
      name: 'Mẫu catalog',
      printFile: { source: 'catalog_product', productId: '   ' },
    });
    assert.equal(result.state, 'invalid');
  });
});

describe('evaluatePrintFileGate — cổng cả đơn', () => {
  test('đơn chưa có dòng hàng ⇒ không áp dụng và đóng', () => {
    const gate = evaluatePrintFileGate([]);
    assert.equal(gate.applicable, false);
    assert.equal(gate.ready, false);
    assert.equal(formatPrintFileGateReason(gate), gate.reason);
  });

  test('đơn chỉ có tệp số ⇒ không phải việc in, không chặn', () => {
    const gate = evaluatePrintFileGate([
      { id: 'd1', name: 'Tệp CAD', type: 'digital', printFile: null },
    ]);
    assert.equal(gate.applicable, false);
    assert.equal(gate.ready, true);
    assert.equal(gate.items.length, 0);
  });

  test('một dòng thiếu tệp ⇒ cả đơn đóng, lý do nêu đúng số dòng', () => {
    const gate = evaluatePrintFileGate([
      {
        id: 'i1',
        name: 'Bánh răng',
        type: 'physical',
        printFile: { source: 'custom_upload', path: CUSTOM_PATH },
      },
      { id: 'i2', name: 'Trục', type: 'physical' },
    ]);
    assert.equal(gate.ready, false);
    assert.equal(gate.applicable, true);
    assert.equal(gate.blocked.length, 2);
    assert.match(formatPrintFileGateReason(gate) ?? '', /2\/2 dòng/);
  });

  test('mọi dòng cần in đều được máy chủ xác minh ⇒ mở', () => {
    const gate = evaluatePrintFileGate(
      [
        { id: 'i1', name: 'Bánh răng', type: 'physical', printFile: { source: 'custom_upload', path: CUSTOM_PATH } },
        { id: 'i2', name: 'Mẫu catalog', type: 'physical', printFile: { source: 'catalog_product', productId: 'prod-01' } },
        { id: 'i3', name: 'Tệp CAD', type: 'digital' },
      ],
      { verifiedPaths: [CUSTOM_PATH], verifiedCatalogProductIds: ['prod-01'] },
    );
    assert.equal(gate.ready, true);
    assert.equal(gate.items.length, 2);
    assert.equal(formatPrintFileGateReason(gate), null);
  });
});

describe('blocksEnteringPrinting — chỉ chặn BƯỚC VÀO nấc in', () => {
  const closed = evaluatePrintFileGate([{ id: 'i1', name: 'Trục', type: 'physical' }]);

  test('nấc 2 → 3 khi cổng đóng ⇒ chặn', () => {
    assert.equal(blocksEnteringPrinting(2, 3, closed), true);
  });

  test('nấc 0 → 1 (nhận việc) không bị chặn bởi tệp in', () => {
    assert.equal(blocksEnteringPrinting(0, 1, closed), false);
  });

  test('đã ở trong sản xuất (4 → 5) không áp cổng vào', () => {
    assert.equal(blocksEnteringPrinting(4, 5, closed), false);
  });

  test('cổng mở ⇒ không chặn', () => {
    const open = evaluatePrintFileGate([
      { id: 'i1', name: 'Trục', type: 'physical', printFile: { source: 'catalog_product', productId: 'p1' } },
    ], { verifiedCatalogProductIds: ['p1'] });
    assert.equal(blocksEnteringPrinting(2, 3, open), false);
  });
});

describe('dòng catalog không lưu tham chiếu tệp', () => {
  const item = { id: 'l1', name: 'Bánh răng', type: 'physical', productId: 'p-1' };

  test('mở cổng chỉ khi máy chủ xác minh đúng productId', () => {
    assert.equal(evaluatePrintFileGate([item]).ready, false);
    assert.equal(evaluatePrintFileGate([item], { verifiedCatalogProductIds: ['p-2'] }).ready, false);
    assert.equal(evaluatePrintFileGate([item], { verifiedCatalogProductIds: ['p-1'] }).ready, true);
  });

  test('tệp khách tự tải lên vẫn cần xác minh theo đường dẫn, không theo productId', () => {
    const upload = { ...item, printFile: { source: 'custom_upload' as const, path: 'print/u/d/a.stl' } };
    assert.equal(evaluatePrintFileGate([upload], { verifiedCatalogProductIds: ['p-1'] }).ready, false);
  });
});
