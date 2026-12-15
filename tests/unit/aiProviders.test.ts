import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../../shared/http';
import { buildUpstreamRequest, extractProviderReply, resolveProviders } from '../../ai/providers';

const turns = [{ role: 'user' as const, text: 'PLA hay PETG?' }];

describe('resolveProviders', () => {
  test('không có khoá ⇒ rỗng', () => {
    assert.deepEqual(resolveProviders({}), []);
  });
  test('OpenCode Go cần OPENCODE_MODEL (không đoán model); đủ thì dùng giao thức openai + base mặc định', () => {
    assert.deepEqual(resolveProviders({ OPENCODE_API_KEY: 'k' }), []);
    const [p] = resolveProviders({ OPENCODE_API_KEY: 'k', OPENCODE_MODEL: 'glm-x' });
    assert.deepEqual([p.id, p.protocol, p.baseUrl, p.model], ['opencode-go', 'openai', 'https://opencode.ai/zen/go/v1', 'glm-x']);
  });
  test('thứ tự theo AI_PROVIDER, bỏ provider chưa đủ cấu hình và id lạ; cắt dấu / cuối base URL', () => {
    const env = { AI_PROVIDER: 'anthropic, nope ,opencode-go', ANTHROPIC_API_KEY: 'a', OPENCODE_API_KEY: 'o', OPENCODE_MODEL: 'm', OPENCODE_BASE_URL: 'https://x.test/v1//' };
    const list = resolveProviders(env);
    assert.deepEqual(list.map((p) => p.id), ['anthropic', 'opencode-go']);
    assert.equal(list[0].model, 'claude-haiku-5-5');
    assert.equal(list[1].baseUrl, 'https://x.test/v1');
  });
  test('custom OpenAI-compatible cần đủ AI_BASE_URL + AI_API_KEY + AI_MODEL', () => {
    assert.equal(resolveProviders({ AI_API_KEY: 'k', AI_MODEL: 'm' }).length, 0);
    assert.equal(resolveProviders({ AI_API_KEY: 'k', AI_MODEL: 'm', AI_BASE_URL: 'http://localhost:11434/v1' })[0].id, 'custom');
  });
});

describe('buildUpstreamRequest', () => {
  test('anthropic: /v1/messages, x-api-key, system tách riêng', () => {
    const r = buildUpstreamRequest({ id: 'anthropic', protocol: 'anthropic', baseUrl: 'https://a.test', apiKey: 'K', model: 'm' }, turns, '');
    assert.equal(r.url, 'https://a.test/v1/messages');
    assert.equal(r.headers['x-api-key'], 'K');
    assert.equal(typeof r.body.system, 'string');
    assert.deepEqual(r.body.messages, [{ role: 'user', content: 'PLA hay PETG?' }]);
  });
  test('openai: /chat/completions, Bearer, system là message đầu', () => {
    const r = buildUpstreamRequest({ id: 'opencode-go', protocol: 'openai', baseUrl: 'https://o.test/v1', apiKey: 'K', model: 'm' }, turns, 'Hotline 1');
    assert.equal(r.url, 'https://o.test/v1/chat/completions');
    assert.equal(r.headers.authorization, 'Bearer K');
    const msgs = r.body.messages as Array<{ role: string; content: string }>;
    assert.equal(msgs[0].role, 'system');
    assert.ok(msgs[0].content.includes('Hotline 1'));
    assert.equal(msgs[1].role, 'user');
  });
});

describe('extractProviderReply', () => {
  const code = (fn: () => unknown) => { try { fn(); } catch (e) { return e instanceof HttpError ? e.code : 'other'; } return 'none'; };
  test('mỗi giao thức đọc đúng chỗ; hỗ trợ content dạng mảng', () => {
    assert.equal(extractProviderReply('anthropic', { content: [{ type: 'text', text: 'A' }] }), 'A');
    assert.equal(extractProviderReply('openai', { choices: [{ message: { content: ' B ' } }] }), 'B');
    assert.equal(extractProviderReply('openai', { choices: [{ message: { content: [{ text: 'C' }, { text: 'D' }] } }] }), 'CD');
  });
  test('rỗng ⇒ lỗi empty_reply', () => {
    assert.equal(code(() => extractProviderReply('openai', { choices: [] })), 'empty_reply');
    assert.equal(code(() => extractProviderReply('anthropic', {})), 'empty_reply');
  });
});
