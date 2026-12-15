/**
 * AI — dịch vụ trợ lý chat riêng (cổng 5000, `npm run dev:ai`).
 * Khoá `ANTHROPIC_API_KEY` chỉ nằm ở tiến trình này (đọc từ .env phía server), KHÔNG vào bundle FE.
 * Chưa có khoá ⇒ `/chat` trả 503 `ai_not_configured` và FE tự dùng câu trả lời mặc định.
 */
import { createJsonServer, envList, HttpError, listen, type Handler } from '../shared/http';
import { buildAnthropicRequest, createRateLimiter, DEFAULT_MODEL, extractReply, parseChatBody } from './chatCore';

const PORT = Number(process.env.AI_PORT) || 5000;
const ORIGINS = envList(process.env.AI_ALLOWED_ORIGINS, ['http://localhost:3000', 'http://127.0.0.1:3000']);
const allow = createRateLimiter(10, 60_000);

const routes: Record<string, Handler> = {
  'GET /health': () => ({
    ok: true,
    service: 'ai',
    configured: Boolean(process.env.ANTHROPIC_API_KEY),
    model: process.env.AI_MODEL || DEFAULT_MODEL,
  }),
  'POST /chat': async ({ body, ip }) => {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new HttpError(503, 'ai_not_configured', 'Trợ lý AI chưa được cấu hình.');
    if (!allow(ip)) throw new HttpError(429, 'rate_limited', 'Bạn gửi quá nhanh, vui lòng thử lại sau ít phút.');
    const { turns, contactHint } = parseChatBody(body);
    const upstream = await fetch(`${process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com'}/v1/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(buildAnthropicRequest(turns, contactHint, process.env.AI_MODEL || DEFAULT_MODEL)),
      signal: AbortSignal.timeout(20_000),
    }).catch(() => {
      throw new HttpError(502, 'upstream_unreachable', 'Không kết nối được dịch vụ AI.');
    });
    if (!upstream.ok) {
      console.error('[ai] upstream', upstream.status);
      throw new HttpError(502, 'upstream_error', 'Dịch vụ AI đang gặp lỗi.');
    }
    return { reply: extractReply(await upstream.json()) };
  },
};

listen(createJsonServer('ai', routes, ORIGINS), 'ai', PORT);
