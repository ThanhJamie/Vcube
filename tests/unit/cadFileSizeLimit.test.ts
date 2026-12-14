import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  findFileStructureProblem,
  MAX_CAD_FILE_BYTES,
} from '../../src/frontend/components/tool3d/tool3dAnalysis';

/** Tệp giả đếm số lần bị đọc — tệp quá cỡ phải bị từ chối mà KHÔNG đọc byte nào. */
function fakeFile(size: number) {
  const file = {
    size,
    reads: 0,
    slice() { file.reads++; return new Blob(['PK']); },
    arrayBuffer() { file.reads++; return Promise.resolve(new ArrayBuffer(0)); },
  };
  return file;
}

describe('giới hạn 150 MB của tệp CAD', () => {
  test('giới hạn đúng bằng 150 MB như nhãn', () => {
    assert.equal(MAX_CAD_FILE_BYTES, 150 * 1024 * 1024);
  });

  for (const ext of ['stl', '3mf', 'obj', 'step', 'iges']) {
    test(`tệp .${ext} quá cỡ bị từ chối trước khi đọc`, async () => {
      const file = fakeFile(MAX_CAD_FILE_BYTES + 1);
      const problem = await findFileStructureProblem(file as unknown as File, `mau.${ext}`);
      assert.match(problem ?? '', /150 MB/);
      assert.equal(file.reads, 0);
    });
  }

  test('tệp đúng 150 MB vẫn được nhận', async () => {
    const problem = await findFileStructureProblem(
      fakeFile(MAX_CAD_FILE_BYTES) as unknown as File,
      'mau.3mf'
    );
    assert.equal(problem, null);
  });
});
