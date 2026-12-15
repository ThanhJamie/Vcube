import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../../shared/http';
import { buildTurnsPayload, createRateLimiter, parseChatBody, SYSTEM_PROMPT } from '../../ai/chatCore';

const code = (fn: () => unknown) => {
  try { fn(); } catch (e) { return e instanceof HttpError ? e.code : 'other'; }
  return 'none';
};

describe('parseChatBody', () => {
  test('bỏ lượt assistant đứng đầu (lời chào UI), giữ lượt khách cuối', () => {
    const { turns } = parseChatBody({ messages: [{ role: 'assistant', text: 'Chào' }, { role: 'user', text: ' PLA hay PETG? ' }] });
    assert.deepEqual(turns, [{ role: 'user', text: 'PLA hay PETG?' }]);
  });
  test('từ chối body sai / rỗng / lượt cuối là assistant / quá dài', () => {
    assert.equal(code(() => parseChatBody(null)), 'invalid_body');
    assert.equal(code(() => parseChatBody({ messages: [] })), 'invalid_body');
    assert.equal(code(() => parseChatBody({ messages: [{ role: 'user', text: 'a' }, { role: 'assistant', text: 'b' }] })), 'invalid_body');
    assert.equal(code(() => parseChatBody({ messages: [{ role: 'user', text: 'a'.repeat(1001) }] })), 'message_too_long');
    assert.equal(code(() => parseChatBody({ messages: [{ role: 'system', text: 'x' }] })), 'invalid_body');
  });
  test('chỉ giữ 10 lượt gần nhất; contactHint bị cắt 300 ký tự', () => {
    const messages = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `m${i}` }));
    messages.push({ role: 'user', text: 'cuối' });
    const { turns, contactHint } = parseChatBody({ messages, contactHint: 'h'.repeat(500) });
    assert.ok(turns.length <= 10);
    assert.equal(turns[turns.length - 1].text, 'cuối');
    assert.equal(contactHint.length, 300);
  });
});

describe('buildTurnsPayload', () => {
  test('system chứa luật cấm bịa + kênh liên hệ khi có', () => {
    const p = buildTurnsPayload([{ role: 'user', text: 'hi' }], 'Hotline 0900');
    assert.ok(p.system.startsWith(SYSTEM_PROMPT) && p.system.includes('Hotline 0900'));
    assert.deepEqual(p.messages, [{ role: 'user', content: 'hi' }]);
    assert.equal(buildTurnsPayload([{ role: 'user', text: 'hi' }], '').system, SYSTEM_PROMPT);
  });
});

describe('createRateLimiter', () => {
  test('chặn khi vượt hạn mức trong cửa sổ, mở lại sau cửa sổ, tách theo khoá', () => {
    let t = 0;
    const allow = createRateLimiter(2, 1000, () => t);
    assert.deepEqual([allow('a'), allow('a'), allow('a')], [true, true, false]);
    assert.equal(allow('b'), true);
    t = 1500;
    assert.equal(allow('a'), true);
  });
});
