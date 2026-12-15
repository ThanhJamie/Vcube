/**
 * AI — dịch vụ trợ lý chat riêng (cổng 5000, `npm run dev:ai`).
 * Nhiều provider theo giao thức (xem `providers.ts`): thử lần lượt, provider đầu lỗi/chậm ⇒ chuyển provider kế.
 * Khoá API chỉ nằm ở tiến trình này (đọc từ .env phía server), KHÔNG vào bundle FE.
 * Chưa cấu hình provider nào ⇒ `/chat` trả 503 `ai_not_configured` và FE tự dùng câu trả lời mặc định.
 */
import { createJsonServer, envList, HttpError, listen, type Handler } from '../shared/http';
import { createRateLimiter, parseChatBody } from './chatCore';
import { buildUpstreamRequest, extractProviderReply, resolveProviders } from './providers';

const PORT = Number(process.env.AI_PORT) || 5000;
const ORIGINS = envList(process.env.AI_ALLOWED_ORIGINS, ['http://localhost:3000', 'http://127.0.0.1:3000']);
const allow = createRateLimiter(10, 60_000);
const TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 20_000;

// Đọc lại mỗi yêu cầu để đổi .env (tsx watch khởi động lại) không cần sửa mã; chi phí không đáng kể.
const providers = () => resolveProviders(process.env);

const routes: Record<string, Handler> = {
  'GET /health': () => {
    const list = providers();
    return { ok: true, service: 'ai', configured: list.length > 0, providers: list.map((p) => ({ id: p.id, protocol: p.protocol, model: p.model })) };
  },
  'POST /chat': async ({ body, ip }) => {
    const list = providers();
    if (list.length === 0) throw new HttpError(503, 'ai_not_configured', 'Trợ lý AI chưa được cấu hình.');
    if (!allow(ip)) throw new HttpError(429, 'rate_limited', 'Bạn gửi quá nhanh, vui lòng thử lại sau ít phút.');
    const { turns, contactHint } = parseChatBody(body);

    let lastError: HttpError | null = null;
    for (const provider of list) {
      const req = buildUpstreamRequest(provider, turns, contactHint);
      try {
        const res = await fetch(req.url, {
          method: 'POST',
          headers: req.headers,
          body: JSON.stringify(req.body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) {
          console.error(`[ai] ${provider.id} trả ${res.status}`);
          lastError = new HttpError(502, 'upstream_error', 'Dịch vụ AI đang gặp lỗi.');
          continue;
        }
        return { reply: extractProviderReply(provider.protocol, await res.json()), provider: provider.id };
      } catch (err) {
        console.error(`[ai] ${provider.id} thất bại:`, err instanceof Error ? err.message : err);
        lastError = err instanceof HttpError ? err : new HttpError(502, 'upstream_unreachable', 'Không kết nối được dịch vụ AI.');
      }
    }
    throw lastError ?? new HttpError(502, 'upstream_error', 'Dịch vụ AI đang gặp lỗi.');
  },
};

listen(createJsonServer('ai', routes, ORIGINS), 'ai', PORT);
