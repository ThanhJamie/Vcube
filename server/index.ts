/**
 * BE — dịch vụ máy chủ riêng của Laytr1x (cổng 4000, `npm run dev:be`).
 *
 * Vai trò: nơi đặt các việc CẦN khoá bí mật hoặc không được tin client (giá in phía máy chủ,
 * webhook thanh toán, đặt lại mật khẩu…). Hiện mới có khung: `/health` và `/api/whoami`
 * (xác thực JWT Supabase) để các endpoint sau dùng lại `requireUser`.
 * Dữ liệu vẫn nằm ở Supabase (RLS); BE không thay RLS.
 */
import { createJsonServer, envList, listen, type Handler } from '../shared/http';
import { requireUser } from './auth';

const PORT = Number(process.env.BE_PORT) || 4000;
const ORIGINS = envList(process.env.BE_ALLOWED_ORIGINS, ['http://localhost:3000', 'http://127.0.0.1:3000']);

const health: Handler = () => ({ ok: true, service: 'be', time: new Date().toISOString() });

const routes: Record<string, Handler> = {
  'GET /health': health,
  'GET /api/health': health, // cùng đường dẫn khi đi qua proxy `/api` của Vite
  'GET /api/whoami': async ({ req }) => {
    const user = await requireUser(req);
    return { id: user.id, role: user.role };
  },
};

listen(createJsonServer('be', routes, ORIGINS), 'be', PORT);
