import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { createOptimisticSaver } from '../../src/frontend/lib/optimisticSave';

type Res = { success: boolean };

/** Màn hình + DB giả: mỗi lần ghi treo cho tới khi test tự trả kết quả. */
function harness(initial: string | null, stored: () => string | null | undefined = () => undefined) {
  const screen = { value: initial };
  const calls: { value: string; settle: (r: Res) => void; crash: (e: Error) => void }[] = [];
  const save = createOptimisticSaver<string | null, Res>({
    read: () => screen.value,
    apply: (v) => { screen.value = v; },
    stored,
    save: (value) =>
      new Promise<Res>((settle, crash) => { calls.push({ value: value as string, settle, crash }); }),
  });
  return { screen, calls, save };
}

const ok = { success: true };
const denied = { success: false };

describe('createOptimisticSaver — công thức giá không được hiện số chưa lưu', () => {
  test('DB từ chối ⇒ trả về số cũ', async () => {
    const h = harness('cu');
    const done = h.save('moi');
    assert.equal(h.screen.value, 'moi');
    h.calls[0].settle(denied);
    assert.deepEqual(await done, denied);
    assert.equal(h.screen.value, 'cu');
  });

  test('lệnh ghi ném lỗi ⇒ vẫn trả về số cũ và lỗi được đẩy lên', async () => {
    const h = harness(null);
    const done = h.save('moi');
    h.calls[0].crash(new Error('mat mang'));
    await assert.rejects(done, /mat mang/);
    assert.equal(h.screen.value, null);
  });

  test('DB nhận ⇒ giữ số mới', async () => {
    const h = harness('cu');
    const done = h.save('moi');
    h.calls[0].settle(ok);
    await done;
    assert.equal(h.screen.value, 'moi');
  });

  test('lần ghi cũ lỗi khi lần mới còn treo ⇒ không đè số của lần mới', async () => {
    const h = harness('cu');
    const a = h.save('a');
    const b = h.save('b');
    h.calls[0].settle(denied);
    await a;
    assert.equal(h.screen.value, 'b');
    h.calls[1].settle(denied);
    await b;
    assert.equal(h.screen.value, 'cu');
  });

  test('lần mới lỗi, lần cũ sau đó thành công ⇒ hiện số của lần cũ', async () => {
    const h = harness('cu');
    const a = h.save('a');
    const b = h.save('b');
    h.calls[1].settle(denied);
    await b;
    assert.equal(h.screen.value, 'a');
    h.calls[0].settle(ok);
    await a;
    assert.equal(h.screen.value, 'a');
  });

  test('lần cũ đã lưu, lần mới lỗi ⇒ về số của lần đã lưu, không về số trước đó', async () => {
    const h = harness('cu');
    const a = h.save('a');
    const b = h.save('b');
    h.calls[0].settle(ok);
    await a;
    h.calls[1].settle(denied);
    await b;
    assert.equal(h.screen.value, 'a');
  });

  test('realtime đã đưa số của admin khác vào cache ⇒ trả về số đó', async () => {
    let cache: string | undefined = 'cu';
    const h = harness('cu', () => cache);
    const done = h.save('moi');
    cache = 'cua-admin-khac';
    h.calls[0].settle(denied);
    await done;
    assert.equal(h.screen.value, 'cua-admin-khac');
  });

  test('cache nói chưa có cấu hình (null) ⇒ trả null, không giữ số lạ', async () => {
    const h = harness('cu', () => null);
    const done = h.save('moi');
    h.calls[0].settle(denied);
    await done;
    assert.equal(h.screen.value, null);
  });
});
