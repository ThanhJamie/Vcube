/** Helper HTTP tối giản dùng chung cho `server/` (BE) và `ai/` (AI). Không phụ thuộc thư viện ngoài. */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

export interface RouteContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  /** Body JSON đã parse (chỉ với POST/PUT/PATCH); `undefined` nếu rỗng. */
  body: unknown;
  /** IP client (ưu tiên `x-forwarded-for` khi đứng sau proxy dev của Vite). */
  ip: string;
}

export type Handler = (ctx: RouteContext) => Promise<unknown> | unknown;

export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}

const MAX_BODY_BYTES = 64 * 1024;

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'body_too_large', 'Nội dung gửi lên quá lớn.');
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'invalid_json', 'Body không phải JSON hợp lệ.');
  }
}

function send(res: ServerResponse, status: number, payload: unknown): void {
  const text = JSON.stringify(payload);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(text);
}

export function clientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return first || req.socket.remoteAddress || 'unknown';
}

/**
 * Dựng server với bảng route `"METHOD /path"`. CORS chỉ mở cho origin trong `allowedOrigins`
 * (mặc định dev: FE ở cổng 3000). Lỗi không lường trước ⇒ 500 + `internal_error`, KHÔNG lộ stack.
 */
export function createJsonServer(
  name: string,
  routes: Record<string, Handler>,
  allowedOrigins: string[],
): Server {
  return createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'origin');
      res.setHeader('access-control-allow-headers', 'content-type, authorization');
      res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const handler = routes[`${req.method} ${url.pathname}`];
      if (!handler) throw new HttpError(404, 'not_found', 'Không có đường dẫn này.');
      const body = req.method === 'GET' ? undefined : await readJson(req);
      const result = await handler({ req, res, url, body, ip: clientIp(req) });
      if (!res.writableEnded) send(res, 200, result ?? { ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        send(res, err.status, { error: err.code, message: err.message });
      } else {
        console.error(`[${name}] lỗi không lường trước:`, err);
        send(res, 500, { error: 'internal_error', message: 'Lỗi máy chủ.' });
      }
    }
  });
}

export function listen(server: Server, name: string, port: number): void {
  server.listen(port, '127.0.0.1', () => {
    console.log(`[${name}] đang chạy tại http://127.0.0.1:${port}`);
  });
}

export function envList(value: string | undefined, fallback: string[]): string[] {
  const list = (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return list.length ? list : fallback;
}
