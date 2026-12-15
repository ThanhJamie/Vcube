/**
 * Xác thực người dùng từ header `Authorization: Bearer <JWT Supabase>`.
 * Hỏi chính Supabase (`/auth/v1/user`) nên không cần giữ JWT secret; vai trò đọc từ
 * `user_profiles.role` bằng chính token của người dùng (RLS vẫn là cổng chặn).
 */
import type { IncomingMessage } from 'node:http';
import { HttpError } from '../shared/http';

export interface AuthedUser {
  id: string;
  role: string;
}

const supabaseUrl = () => process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const publishableKey = () =>
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export function bearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  const match = typeof header === 'string' ? /^Bearer\s+(\S+)$/i.exec(header) : null;
  return match ? match[1] : null;
}

export async function requireUser(req: IncomingMessage): Promise<AuthedUser> {
  const token = bearerToken(req);
  if (!token) throw new HttpError(401, 'unauthorized', 'Thiếu token đăng nhập.');
  const base = supabaseUrl();
  const key = publishableKey();
  if (!base || !key) throw new HttpError(503, 'supabase_not_configured', 'BE chưa cấu hình Supabase.');

  const headers = { apikey: key, authorization: `Bearer ${token}` };
  const who = await fetch(`${base}/auth/v1/user`, { headers });
  if (!who.ok) throw new HttpError(401, 'unauthorized', 'Token không hợp lệ hoặc đã hết hạn.');
  const user = (await who.json()) as { id?: string };
  if (!user.id) throw new HttpError(401, 'unauthorized', 'Token không hợp lệ.');

  const prof = await fetch(`${base}/rest/v1/user_profiles?id=eq.${encodeURIComponent(user.id)}&select=role`, { headers });
  const rows = prof.ok ? ((await prof.json()) as Array<{ role?: string }>) : [];
  return { id: user.id, role: rows[0]?.role ?? 'unknown' };
}
