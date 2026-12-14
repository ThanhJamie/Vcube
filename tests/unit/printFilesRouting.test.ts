import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { supabase } from '../../src/backend/supabase/client';
import { getOrderPrintFiles } from '../../src/backend/supabase/printFiles';

describe('getOrderPrintFiles', () => {
  it('tệp khách tải lên đi vào verifiedPaths, tệp danh mục đi vào verifiedCatalogProductIds', async () => {
    const original = supabase.rpc;
    (supabase as unknown as { rpc: unknown }).rpc = async () => ({
      data: [
        { order_id: 'o1', product_id: 'ana-1', storage_path: 'print/u1/d1/f.stl' },
        { order_id: 'o1', product_id: 'p1', storage_path: 'cad/u2/x/f.stl' },
      ],
      error: null,
    });
    try {
      const found = (await getOrderPrintFiles(['o1'])).get('o1')!;
      assert.deepEqual(found.verification.verifiedPaths, ['print/u1/d1/f.stl']);
      assert.deepEqual(found.verification.verifiedCatalogProductIds, ['p1']);
      assert.equal(found.files.length, 2);
    } finally {
      (supabase as unknown as { rpc: unknown }).rpc = original;
    }
  });
});
