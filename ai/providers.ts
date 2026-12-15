/**
 * Provider AI theo GIAO THỨC. Hai giao thức phủ gần như mọi nhà cung cấp:
 *  - `anthropic`: Messages API (`/v1/messages`).
 *  - `openai`   : Chat Completions (`/chat/completions`) — OpenCode Go, OpenAI, OpenRouter, Ollama, vLLM…
 * Thêm nhà cung cấp mới = thêm một preset trong `PRESETS` (hoặc dùng `custom` qua biến môi trường).
 * Phần này thuần (không I/O) để test được; việc gọi mạng nằm ở `ai/index.ts`.
 */
import { HttpError } from '../shared/http';
import { buildTurnsPayload, type ChatTurn } from './chatCore';

export type Protocol = 'anthropic' | 'openai';

export interface Provider {
  /** Tên hiển thị / giá trị trong `AI_PROVIDER`. */
  id: string;
  protocol: Protocol;
  baseUrl: string;
  apiKey: string;
  model: string;
}

interface Preset {
  id: string;
  protocol: Protocol;
  /** Tiền tố biến môi trường: `<PREFIX>_API_KEY`, `<PREFIX>_BASE_URL`, `<PREFIX>_MODEL`. */
  prefix: string;
  defaultBaseUrl: string;
  /** Rỗng ⇒ bắt buộc khai `<PREFIX>_MODEL` (danh sách model của nhà cung cấp thay đổi theo gói). */
  defaultModel: string;
}

export const PRESETS: Preset[] = [
  // OpenCode Go (gói thuê bao opencode.ai). Đường dẫn gốc có thể đổi theo phiên bản docs ⇒ cho ghi đè bằng OPENCODE_BASE_URL.
  { id: 'opencode-go', protocol: 'openai', prefix: 'OPENCODE', defaultBaseUrl: 'https://opencode.ai/zen/go/v1', defaultModel: '' },
  { id: 'anthropic', protocol: 'anthropic', prefix: 'ANTHROPIC', defaultBaseUrl: 'https://api.anthropic.com', defaultModel: 'claude-haiku-5-5' },
  // Mọi dịch vụ tương thích OpenAI khác: AI_BASE_URL + AI_API_KEY + AI_MODEL.
  { id: 'custom', protocol: 'openai', prefix: 'AI', defaultBaseUrl: '', defaultModel: '' },
];

type Env = Record<string, string | undefined>;

/**
 * Thứ tự ưu tiên = thứ tự trong `AI_PROVIDER` (phân tách bằng dấu phẩy, ví dụ `opencode-go,anthropic`);
 * để trống ⇒ mọi provider đã cấu hình đủ, theo thứ tự `PRESETS`. Provider thiếu khoá/model/URL bị bỏ qua.
 */
export function resolveProviders(env: Env): Provider[] {
  const wanted = (env.AI_PROVIDER ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const order = wanted.length ? wanted : PRESETS.map((p) => p.id);
  const out: Provider[] = [];
  for (const id of order) {
    const preset = PRESETS.find((p) => p.id === id);
    if (!preset) continue;
    const apiKey = (env[`${preset.prefix}_API_KEY`] ?? '').trim();
    const baseUrl = (env[`${preset.prefix}_BASE_URL`] || preset.defaultBaseUrl).trim().replace(/\/+$/, '');
    const model = (env[`${preset.prefix}_MODEL`] || preset.defaultModel).trim();
    if (apiKey && baseUrl && model) out.push({ id: preset.id, protocol: preset.protocol, baseUrl, apiKey, model });
  }
  return out;
}

export interface UpstreamRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

export function buildUpstreamRequest(provider: Provider, turns: ChatTurn[], contactHint: string): UpstreamRequest {
  const { system, messages } = buildTurnsPayload(turns, contactHint);
  if (provider.protocol === 'anthropic') {
    return {
      url: `${provider.baseUrl}/v1/messages`,
      headers: { 'content-type': 'application/json', 'x-api-key': provider.apiKey, 'anthropic-version': '2023-06-01' },
      body: { model: provider.model, max_tokens: 400, system, messages },
    };
  }
  return {
    url: `${provider.baseUrl}/chat/completions`,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${provider.apiKey}` },
    body: { model: provider.model, max_tokens: 400, messages: [{ role: 'system', content: system }, ...messages] },
  };
}

export function extractProviderReply(protocol: Protocol, payload: unknown): string {
  let text = '';
  if (protocol === 'anthropic') {
    const blocks = (payload as { content?: Array<{ type?: string; text?: string }> })?.content;
    if (Array.isArray(blocks)) {
      text = blocks.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n');
    }
  } else {
    const content = (payload as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]?.message?.content;
    if (typeof content === 'string') text = content;
    else if (Array.isArray(content)) {
      text = content.map((p) => (typeof (p as { text?: unknown })?.text === 'string' ? (p as { text: string }).text : '')).join('');
    }
  }
  text = text.trim();
  if (!text) throw new HttpError(502, 'empty_reply', 'Trợ lý chưa trả lời được.');
  return text;
}
