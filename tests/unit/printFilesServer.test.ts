/**
 * `fn_order_print_files` trả 2 loại dòng: tệp catalog (`product_id`) và tệp khách tải lên
 * (`product_id = null`, path trong bucket `print-files`). Mỗi loại mở đúng nhánh của cổng in.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { supabase } from '../../src/backend/supabase/client';
import { getOrderPrintFiles } from '../../src/backend/supabase/printFiles';
import { evaluatePrintFileGate } from '../../src/lib/printFileReadiness';

const UPLOAD = 'print/00000000-0000-0000-0000-00000000000b/draft-1/11111111-1111-1111-1111-111111111111.stl';

test('dong tai len vao verifiedPaths, dong catalog vao verifiedCatalogProductIds', async (t) => {
  t.mock.method(supabase as any, 'rpc', async () => ({
    data: [
      { order_id: 'o1', product_id: null, storage_path: UPLOAD },
      { order_id: 'o1', product_id: 'p1', storage_path: 'cad/u/x/a.stl' },
    ],
    error: null,
  }));
  const found = (await getOrderPrintFiles(['o1'])).get('o1');
  assert.deepEqual(found?.verification.verifiedCatalogProductIds, ['p1']);
  assert.deepEqual(found?.verification.verifiedPaths, [UPLOAD]);
  assert.deepEqual(found?.files.map((f) => f.bucket), ['print-files', 'cad-files']);

  const gate = evaluatePrintFileGate(
    [
      { id: 'l1', type: 'physical', productId: 'ana-1', printFile: { source: 'custom_upload', path: UPLOAD } },
      { id: 'l2', type: 'physical', productId: 'p1' },
    ],
    found?.verification,
  );
  assert.equal(gate.ready, true);
});

test('RPC loi thi khong co gi duoc xac minh', async (t) => {
  t.mock.method(supabase as any, 'rpc', async () => ({ data: null, error: { message: 'boom' } }));
  t.mock.method(console, 'warn', () => undefined);
  assert.equal((await getOrderPrintFiles(['o1'])).size, 0);
});
