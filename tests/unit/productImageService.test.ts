/**
 * Unit test — `src/backend/services/productImageService.ts` (B-5: designer upload ảnh listing).
 *
 * Bất biến quan trọng (sai là mất ảnh hoặc ghi sai thư mục bị policy chặn):
 *   1. path `<uid>/<uuid>.<ext>` — cấp 1 PHẢI là uid (policy `vcube_product_images_designer_rw`);
 *   2. chỉ PNG/JPEG/WEBP, ≤10 MB (khớp `file_size_limit` bucket);
 *   3. upload lỗi / không có public URL ⇒ NÉM lỗi tiếng Việt, không trả URL giả;
 *   4. xoá ảnh là best-effort, không ném tiếp để che lỗi gốc.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

// client.ts đọc env lúc import — đặt trước để không in cảnh báo "chưa cấu hình".
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://b5-test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'sb_publishable_b5_test';

const {
  ALLOWED_PRODUCT_IMAGE_TYPES,
  MAX_PRODUCT_IMAGE_BYTES,
  PRODUCT_IMAGE_BUCKET,
  buildProductImagePath,
  removeProductImage,
  uploadProductImage,
  validateProductImageFile,
} = await import('../../src/backend/services/productImageService');
type ProductImageStorageClient = import('../../src/backend/services/productImageService').ProductImageStorageClient;

const UID = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed';
const OBJ_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

describe('productImageService — validate ảnh', () => {
  test('nhận PNG/JPEG/WEBP theo MIME', () => {
    for (const type of ALLOWED_PRODUCT_IMAGE_TYPES) {
      const result = validateProductImageFile({ name: 'a.bin', size: 2048, type });
      assert.equal(result.ok, true, type);
      if (result.ok) assert.equal(result.contentType, type);
    }
  });

  test('MIME rỗng → fallback theo đuôi (kéo-thả trình duyệt)', () => {
    const png = validateProductImageFile({ name: 'anh.PNG', size: 10, type: '' });
    assert.equal(png.ok, true);
    assert.equal(png.ok && png.contentType, 'image/png');
    const jpeg = validateProductImageFile({ name: 'anh.jpeg', size: 10 });
    assert.equal(jpeg.ok, true);
    assert.equal(jpeg.ok && jpeg.contentType, 'image/jpeg');
  });

  test('từ chối định dạng khác, tệp rỗng, >10 MB, thiếu file', () => {
    const gif = validateProductImageFile({ name: 'a.gif', size: 10, type: 'image/gif' });
    assert.equal(gif.ok, false);
    if (!gif.ok) assert.equal(gif.code, 'unsupported_type');

    const empty = validateProductImageFile({ name: 'a.png', size: 0, type: 'image/png' });
    assert.equal(empty.ok, false);
    if (!empty.ok) assert.equal(empty.code, 'empty_file');

    const huge = validateProductImageFile({
      name: 'a.png',
      size: MAX_PRODUCT_IMAGE_BYTES + 1,
      type: 'image/png',
    });
    assert.equal(huge.ok, false);
    if (!huge.ok) assert.equal(huge.code, 'too_large');

    const missing = validateProductImageFile(null);
    assert.equal(missing.ok, false);
    if (!missing.ok) assert.equal(missing.code, 'no_file');

    // Biên: đúng 10 MB vẫn hợp lệ.
    const exact = validateProductImageFile({
      name: 'a.webp',
      size: MAX_PRODUCT_IMAGE_BYTES,
      type: 'image/webp',
    });
    assert.equal(exact.ok, true);
  });
});

describe('productImageService — path <uid>/<uuid>.<ext>', () => {
  test('đúng 2 cấp, cấp 1 = uid, đuôi theo content type', () => {
    const path = buildProductImagePath(UID, 'image/jpeg', OBJ_ID);
    assert.equal(path, `${UID}/${OBJ_ID}.jpg`);
    assert.equal(path.split('/').length, 2);
    assert.equal(path.split('/')[0], UID);
  });

  test('tự sinh UUID v4 hợp lệ khi không truyền id', () => {
    const parts = buildProductImagePath(UID, 'image/webp').split('/');
    assert.equal(parts[0], UID);
    assert.match(parts[1], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/);
  });

  test('từ chối uid không hợp lệ và object id sai', () => {
    for (const uid of ['', '   ', '../other', 'a/b', 'a\\b', '..', '.', null]) {
      assert.throws(() => buildProductImagePath(uid as string, 'image/png'), /chủ sở hữu/i, String(uid));
    }
    assert.throws(() => buildProductImagePath(UID, 'image/png', 'abc'), /Mã định danh/i);
    assert.throws(() => buildProductImagePath(UID, 'image/gif' as never), /Định dạng ảnh/i);
  });
});

describe('productImageService — upload (mock client, không gọi mạng)', () => {
  const createMock = () => {
    const calls: Array<{ op: string; args: unknown[] }> = [];
    let uploadError: { message: string } | null = null;
    let publicUrl = '';
    let removeError: { message: string } | null = null;
    const client: ProductImageStorageClient = {
      storage: {
        from(bucket: string) {
          calls.push({ op: 'from', args: [bucket] });
          return {
            async upload(path, file, options) {
              calls.push({ op: 'upload', args: [path, file, options] });
              return { error: uploadError };
            },
            getPublicUrl(path: string) {
              calls.push({ op: 'getPublicUrl', args: [path] });
              return { data: { publicUrl } };
            },
            async remove(paths: string[]) {
              calls.push({ op: 'remove', args: [paths] });
              return { error: removeError };
            },
          };
        },
      },
    };
    return {
      client,
      calls,
      setUploadError: (e: { message: string } | null) => { uploadError = e; },
      setPublicUrl: (url: string) => { publicUrl = url; },
      setRemoveError: (e: { message: string } | null) => { removeError = e; },
    };
  };

  const makeFile = (name = 'anh.png', size = 1024, type = 'image/png') =>
    new File([new Uint8Array(size)], name, { type });

  test('upload đúng bucket + path uid + upsert:false/contentType, trả URL thật', async () => {
    const mock = createMock();
    const file = makeFile('anh.png', 4321, 'image/png');
    mock.setPublicUrl(`https://cdn.test/${UID}/${OBJ_ID}.png`);

    // objectId không injectable qua API công khai ⇒ chỉ kiểm tra shape path + lời gọi.
    const result = await uploadProductImage(file, UID, mock.client);
    assert.equal(result.url, `https://cdn.test/${UID}/${OBJ_ID}.png`);
    assert.equal(result.path.split('/')[0], UID);
    assert.match(
      result.path.slice(UID.length + 1),
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.png$/
    );
    assert.equal(result.contentType, 'image/png');
    assert.equal(result.sizeBytes, 4321);

    const fromCall = mock.calls.find((c) => c.op === 'from');
    assert.equal(fromCall?.args[0], PRODUCT_IMAGE_BUCKET);
    const uploadCall = mock.calls.find((c) => c.op === 'upload');
    assert.ok(uploadCall);
    assert.equal(uploadCall?.args[0], result.path);
    assert.deepEqual(uploadCall?.args[2], { upsert: false, contentType: 'image/png' });
  });

  test('file sai định dạng/quá lớn → ném lỗi VI, KHÔNG gọi storage', async () => {
    const mock = createMock();
    mock.setPublicUrl('https://cdn.test/x.png');
    await assert.rejects(
      uploadProductImage(makeFile('a.gif', 10, 'image/gif'), UID, mock.client),
      /định dạng/i
    );
    await assert.rejects(
      uploadProductImage(makeFile('a.png', MAX_PRODUCT_IMAGE_BYTES + 1), UID, mock.client),
      /10 MB/
    );
    assert.equal(mock.calls.length, 0);
  });

  test('upload lỗi → ném Error tiếng Việt, không báo thành công giả', async () => {
    const mock = createMock();
    mock.setPublicUrl('https://cdn.test/x.png');
    mock.setUploadError({ message: 'new row violates row-level security policy' });
    await assert.rejects(
      uploadProductImage(makeFile(), UID, mock.client),
      /Không tải được ảnh.*row-level security/i
    );
  });

  test('không có public URL → ném lỗi (không trả URL rỗng)', async () => {
    const mock = createMock();
    mock.setPublicUrl('');
    await assert.rejects(uploadProductImage(makeFile(), UID, mock.client), /đường dẫn công khai/i);
  });

  test('remove best-effort: lỗi chỉ cảnh báo, KHÔNG ném', async () => {
    const mock = createMock();
    mock.setRemoveError({ message: 'network down' });
    const originalWarn = console.warn;
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')); };
    try {
      await assert.doesNotReject(removeProductImage(`${UID}/x.png`, mock.client));
    } finally {
      console.warn = originalWarn;
    }
    assert.ok(warnings.some((w) => w.includes('[productImage]')));
  });
});
