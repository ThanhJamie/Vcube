# Dịch vụ chạy riêng: FE · BE · AI (2026-12-15)

Ba tiến trình độc lập, mỗi cái một lệnh; FE gọi hai dịch vụ kia **cùng origin qua proxy của Vite**.

| Dịch vụ | Thư mục | Cổng | Lệnh | Vai trò |
|---|---|---:|---|---|
| FE | `src/` | 3000 | `npm run dev:fe` (= `npm run dev`) | Vite SPA |
| BE | `server/` | 4000 | `npm run dev:be` | Việc cần khoá bí mật / không tin client. Hiện: `/health`, `/api/whoami` (xác thực JWT Supabase qua `server/auth.ts`) |
| AI | `ai/` | 5000 | `npm run dev:ai` | Trợ lý chat: `POST /chat` gọi Anthropic Messages API |
| Cả ba | `scripts/dev/dev-all.mjs` | — | `npm run dev:all` (hoặc `node scripts/dev/dev-all.mjs be ai`) | Chạy song song, log có tiền tố, Ctrl+C dừng cả nhóm |

Dùng chung: `shared/http.ts` (server JSON tối giản trên `node:http`, không thêm dependency). Nạp `.env` bằng `tsx watch --env-file-if-exists=.env`.

## Proxy (vite.config.ts)

- `/api/*` → BE (`BE_URL`, mặc định `http://127.0.0.1:4000`), giữ nguyên đường dẫn.
- `/ai/*` → AI (`AI_URL`, mặc định `http://127.0.0.1:5000`), bỏ tiền tố `/ai` (`/ai/chat` → `/chat`).

## Biến môi trường (server only)

`ANTHROPIC_API_KEY` (chỉ tiến trình AI đọc; **không** vào bundle FE), `AI_MODEL` (mặc định `claude-haiku-5-5`), `BE_PORT`, `AI_PORT`, `BE_ALLOWED_ORIGINS`, `AI_ALLOWED_ORIGINS`. Khoá `GEMINI_API_KEY` cũ đã gỡ khỏi `define` của Vite (không mã nào dùng).

## Hành vi trợ lý chat

- Chưa có `ANTHROPIC_API_KEY` ⇒ `/chat` trả `503 ai_not_configured`; FE (`ChatSupportModal` → `src/frontend/lib/aiChat.ts`) rơi về câu mặc định "không tạo ticket", không bịa nội dung.
- Giới hạn 10 yêu cầu/phút/IP, tối đa 10 lượt lịch sử, 1.000 ký tự/tin. System prompt cấm bịa giá, thời gian giao, tiến độ, dung sai.
- Logic thuần ở `ai/chatCore.ts`, có test `tests/unit/aiChatCore.test.ts`.

## Chưa làm / lưu ý

- **Production:** Vercel hiện chỉ phục vụ FE tĩnh (`vercel.json`). Triển khai BE/AI cần host riêng (hoặc Vercel Functions) rồi thêm `rewrites` cho `/api` và `/ai`.
- BE mới là khung: các việc nhạy cảm (khoá giá in C-01, webhook thanh toán, đặt lại mật khẩu) vẫn chạy như cũ và sẽ chuyển sang đây theo từng task riêng.
- Dev bằng `dev:all` khi cổng 3000 đang bận: Vite tự nhảy sang 3001 (proxy vẫn đúng).
