/**
 * UP-2/UP-3: tệp in của khách phải được tải lên bucket private TRƯỚC khi vào giỏ,
 * tham chiếu đi theo giỏ → đơn, và xưởng/admin tải bằng liên kết ký ngắn hạn.
 */
import { describe, it, test } from 'node:test';
import assert from 'node:assert/strict';

import { createPrintUploader, type PrintStorage } from '../../src/backend/services/printUploadService';
import {
  checkPrintUploadFile,
  MAX_PRINT_UPLOAD_BYTES,
  normalizePrintFilePath,
  printFileDownloadPaths,
  type PrintFileRef,
} from '../../src/lib/printFileReadiness';
import { attachPrintFile, checkoutPrintFileProblem, printSizeText } from '../../src/frontend/lib/printFileCart';
import { useCartStore } from '../../src/frontend/stores/useCartStore';
import type { CartItem } from '../../src/types';

function fakeStorage(over: Partial<PrintStorage> = {}) {
  const uploads: { path: string; type: string }[] = [];
  const signed: { path: string; ttl: number; name?: string }[] = [];
  const state = { uid: 'user-a' as string | null };
  const storage: PrintStorage = {
    currentUserId: async () => state.uid,
    upload: async (path, body) => {
      uploads.push({ path, type: body.type });
      return null;
    },
    signedUrl: async (path, ttl, name) => {
      signed.push({ path, ttl, name });
      return { url: 'https://example.test/signed', error: null };
    },
    ...over,
  };
  return { storage, uploads, signed, state };
}

const stl = (name = 'banh-rang.STL') => new File(['solid x'], name);

const line = (over: Partial<CartItem> = {}): CartItem => ({
  id: 'custom-quote-1', productId: 'ana-1', type: 'physical', name: 'Gia công 3D', designer: 'X',
  image: '', price: 1, quantity: 1, ...over,
});

const ref: PrintFileRef = { source: 'custom_upload', path: 'print/user-a/d1/f1.stl', name: 'a.stl' };

describe('giới hạn tệp in 50 MB', () => {
  test('đúng 50 MB được nhận, hơn 1 byte bị từ chối', () => {
    assert.equal(MAX_PRINT_UPLOAD_BYTES, 50 * 1024 * 1024);
    assert.equal(checkPrintUploadFile({ name: 'a.stl', size: MAX_PRINT_UPLOAD_BYTES }), null);
    assert.match(checkPrintUploadFile({ name: 'a.stl', size: MAX_PRINT_UPLOAD_BYTES + 1 }) ?? '', /50 MB/);
  });

  test('đuôi ngoài hợp đồng và tệp rỗng bị từ chối', () => {
    assert.ok(checkPrintUploadFile({ name: 'a.iges', size: 10 }));
    assert.ok(checkPrintUploadFile({ name: 'a.stl', size: 0 }));
    for (const ext of ['stl', 'step', 'stp', '3mf', 'obj', 'zip']) {
      assert.equal(checkPrintUploadFile({ name: `a.${ext}`, size: 10 }), null);
    }
  });
});

describe('tải tệp in lên bucket private', () => {
  test('path print/<uid>/<draft>/<uuid>.<ext>, ref đúng hợp đồng, không tự khai xác minh', async () => {
    const { storage, uploads } = fakeStorage();
    const file = stl();
    const uploaded = await createPrintUploader(storage).upload(file);

    assert.equal(uploads.length, 1);
    assert.equal(uploads[0].path, uploaded.path);
    assert.equal(uploads[0].type, 'model/stl');
    assert.equal(normalizePrintFilePath(uploaded.path), uploaded.path);
    assert.match(uploaded.path!, /^print\/user-a\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.stl$/);
    assert.deepEqual(Object.keys(uploaded).sort(), ['checksum', 'contentType', 'name', 'path', 'sizeBytes', 'source']);
    assert.equal(uploaded.source, 'custom_upload');
    assert.equal(uploaded.name, 'banh-rang.STL');
    assert.equal(uploaded.sizeBytes, file.size);
    assert.match(uploaded.checksum!, /^[0-9a-f]{64}$/);
  });

  test('khách chưa đăng nhập hoặc tệp quá cỡ ⇒ không gọi upload', async () => {
    const { storage, uploads, state } = fakeStorage();
    const uploader = createPrintUploader(storage);
    const big = { name: 'a.stl', size: MAX_PRINT_UPLOAD_BYTES + 1 } as File;
    await assert.rejects(uploader.upload(big), /50 MB/);
    state.uid = null;
    await assert.rejects(uploader.upload(stl()), /[Đđ]ăng nhập/);
    assert.equal(uploads.length, 0);
  });

  test('upload lỗi ⇒ ném lỗi tiếng Việt, lần sau thử lại được', async () => {
    let fail = true;
    const { storage } = fakeStorage({ upload: async () => (fail ? 'network down' : null) });
    const uploader = createPrintUploader(storage);
    const file = stl();
    await assert.rejects(uploader.upload(file), /Không tải được tệp in.*network down/);
    fail = false;
    assert.ok((await uploader.upload(file)).path);
  });

  test('cùng tài khoản dùng lại tệp đã tải; đổi tài khoản thì tải lại vào thư mục mới', async () => {
    const { storage, uploads, state } = fakeStorage();
    const uploader = createPrintUploader(storage);
    const file = stl();
    const first = await uploader.upload(file);
    assert.equal((await uploader.upload(file)).path, first.path);
    assert.equal(uploads.length, 1);
    state.uid = 'user-b';
    assert.match((await uploader.upload(file)).path!, /^print\/user-b\//);
    assert.equal(uploads.length, 2);
  });

  test('liên kết tải ký 300 giây; tệp thiếu/không quyền ⇒ thông báo rõ', async () => {
    const { storage, signed } = fakeStorage();
    await createPrintUploader(storage).createDownloadUrl('print/u/d/a.stl', 'a.stl');
    assert.deepEqual(signed, [{ path: 'print/u/d/a.stl', ttl: 300, name: 'a.stl' }]);
    const missing = fakeStorage({ signedUrl: async () => ({ url: null, error: 'Object not found' }) });
    await assert.rejects(
      createPrintUploader(missing.storage).createDownloadUrl('print/u/d/a.stl'),
      /không tồn tại hoặc bạn không có quyền/,
    );
  });
});

describe('gắn tệp vào dòng giỏ trước khi thêm', () => {
  const never = async (): Promise<PrintFileRef> => assert.fail('không được gọi upload');

  test('khách vãng lai ⇒ yêu cầu đăng nhập, không upload', async () => {
    assert.deepEqual(await attachPrintFile(line(), stl(), false, never), { kind: 'login' });
  });

  test('tệp quá cỡ báo ngay, kể cả khi chưa đăng nhập', async () => {
    const big = { name: 'a.stl', size: MAX_PRINT_UPLOAD_BYTES + 1 } as File;
    const result = await attachPrintFile(line(), big, false, never);
    assert.equal(result.kind, 'error');
  });

  test('upload lỗi hoặc mất tệp gốc ⇒ không có dòng giỏ', async () => {
    const failed = await attachPrintFile(line(), stl(), true, async () => { throw new Error('hỏng mạng'); });
    assert.deepEqual(failed, { kind: 'error', message: 'hỏng mạng' });
    assert.equal((await attachPrintFile(line(), undefined, true, never)).kind, 'error');
  });

  test('upload xong ⇒ dòng giỏ mang đúng tham chiếu', async () => {
    const result = await attachPrintFile(line(), stl(), true, async () => ref);
    assert.deepEqual(result, { kind: 'ready', item: { ...line(), printFile: ref } });
  });
});

describe('giỏ và đơn giữ tham chiếu tệp', () => {
  test('gộp giỏ khách vào tài khoản và lưu/đọc lại không mất printFile', () => {
    useCartStore.setState({ cart: [] });
    useCartStore.getState().addToCart(line({ printFile: ref }));
    useCartStore.getState().mergeGuestCart([]);
    assert.deepEqual(JSON.parse(JSON.stringify(useCartStore.getState().cart))[0].printFile, ref);
    useCartStore.setState({ cart: [] });
  });

  test('chặn đặt đơn: dòng cũ không có tệp, khách vãng lai, tải bằng tài khoản khác', () => {
    assert.match(checkoutPrintFileProblem([line()], 'user-a') ?? '', /thêm lại/);
    assert.match(checkoutPrintFileProblem([line({ printFile: ref })], null) ?? '', /[Đđ]ăng nhập/);
    assert.match(checkoutPrintFileProblem([line({ printFile: ref })], 'user-b') ?? '', /tài khoản khác/);
    assert.equal(checkoutPrintFileProblem([line({ printFile: ref })], 'user-a'), null);
  });

  test('hàng catalog vẫn mua được khi chưa đăng nhập', () => {
    assert.equal(checkoutPrintFileProblem([line({ id: 'prod-1' })], null), null);
  });
});

describe('tệp nào hiện nút tải', () => {
  const server = [{ productId: 'p1', path: 'cad/d/x/a.stl' }, { productId: 'p2', path: 'cad/d/y/b.stl' }];

  test('tệp khách tải lên: path của chính dòng đó; path lạ bị bỏ', () => {
    assert.deepEqual(printFileDownloadPaths({ productId: 'ana-1', printFile: ref }, server), [ref.path]);
    assert.deepEqual(printFileDownloadPaths({ printFile: { source: 'custom_upload', path: '../x' } }), []);
  });

  test('hàng catalog: chỉ tệp máy chủ đã xác minh', () => {
    assert.deepEqual(printFileDownloadPaths({ productId: 'p1' }, server), ['cad/d/x/a.stl']);
    assert.deepEqual(printFileDownloadPaths({ productId: 'p3' }, server), []);
  });
});

describe('kích thước ghi trên đơn', () => {
  it('giữ nguyên khi không đổi tỉ lệ, ghi rõ tỉ lệ khi có phóng/đổi inch', () => {
    assert.equal(printSizeText({ x: 10, y: 20, z: 30 }, 1), '10.0 x 20.0 x 30.0 mm');
    assert.equal(printSizeText({ x: 10, y: 20, z: 30 }, 2), '20.0 x 40.0 x 60.0 mm (in ở 200% so với tệp gốc)');
  });
});
