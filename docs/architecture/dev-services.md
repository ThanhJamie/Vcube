# Dịch vụ chạy riêng: FE · BE · AI (2026-12-15)

Ba tiến trình độc lập, mỗi cái một lệnh; FE gọi hai dịch vụ kia **cùng origin qua proxy của Vite**.

| Dịch vụ | Thư mục | Cổng | Lệnh | Vai trò |
|---|---|---:|---|---|
| FE | `src/` | 3000 | `npm run dev:fe` (= `npm run dev`) | Vite SPA |
| BE | `server/` | 4000 | `npm run dev:be` | Việc cần khoá bí mật / không tin client. Hiện: `/health`, `/api/whoami` (xác thực JWT Supabase qua `server/auth.ts`) |
| AI | `ai/` | 5000 | `npm run dev:ai` | Trợ lý chat: `POST /chat`, nhiều provider theo giao thức (`ai/providers.ts`) |
| Cả ba | `scripts/dev/dev-all.mjs` | — | `npm run dev:all` (hoặc `node scripts/dev/dev-all.mjs be ai`) | Chạy song song, log có tiền tố, Ctrl+C dừng cả nhóm |

Dùng chung: `shared/http.ts` (server JSON tối giản trên `node:http`, không thêm dependency). Nạp `.env` bằng `tsx watch --env-file-if-exists=.env`.

## Proxy (vite.config.ts)

- `/api/*` → BE (`BE_URL`, mặc định `http://127.0.0.1:4000`), giữ nguyên đường dẫn.
- `/ai/*` → AI (`AI_URL`, mặc định `http://127.0.0.1:5000`), bỏ tiền tố `/ai` (`/ai/chat` → `/chat`).

## Provider AI (ai/providers.ts)

Hai giao thức phủ gần mọi nhà cung cấp; thêm nhà mới = thêm một preset (hoặc dùng `custom`).

| Provider | Giao thức | Biến môi trường | Ghi chú |
|---|---|---|---|
| `opencode-go` | OpenAI `chat/completions` | `OPENCODE_API_KEY`, `OPENCODE_MODEL` (bắt buộc), `OPENCODE_BASE_URL` | Gốc mặc định `https://opencode.ai/zen/go/v1`. Docs OpenCode có chỗ ghi thêm `inference/go/...` — nếu 404, đặt `OPENCODE_BASE_URL`. Một số model của gói dùng `/responses` hoặc `/messages`: chỉ chọn model hỗ trợ chat/completions. |
| `anthropic` | Anthropic Messages | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` (mặc định `claude-haiku-5-5`), `ANTHROPIC_BASE_URL` | |
| `custom` | OpenAI `chat/completions` | `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL` | OpenRouter, Ollama, vLLM… |

- `AI_PROVIDER=opencode-go,anthropic`: thứ tự ưu tiên. Provider đầu lỗi/quá `AI_TIMEOUT_MS` (20 giây) ⇒ tự chuyển provider kế (rẻ trước, dự phòng sau). Bỏ trống = mọi provider đã đủ cấu hình, theo thứ tự bảng trên.
- Provider thiếu khoá/model/URL bị bỏ qua; `GET /health` liệt kê provider đang hoạt động (không lộ khoá).
- Khoá chỉ nằm ở tiến trình AI, **không** vào bundle FE. Khoá `GEMINI_API_KEY` cũ đã gỡ khỏi `define` của Vite (không mã nào dùng).

Biến khác: `BE_PORT`, `AI_PORT`, `BE_ALLOWED_ORIGINS`, `AI_ALLOWED_ORIGINS`.

## Hành vi trợ lý chat

- Chưa có provider nào đủ cấu hình ⇒ `/chat` trả `503 ai_not_configured`; FE (`ChatSupportModal` → `src/frontend/lib/aiChat.ts`) rơi về câu mặc định "không tạo ticket", không bịa nội dung.
- Giới hạn 10 yêu cầu/phút/IP, tối đa 10 lượt lịch sử, 1.000 ký tự/tin. System prompt cấm bịa giá, thời gian giao, tiến độ, dung sai.
- Logic thuần ở `ai/chatCore.ts` + `ai/providers.ts`, có test `aiChatCore.test.ts` và `aiProviders.test.ts`.

## Chưa làm / lưu ý

- **Production:** Vercel hiện chỉ phục vụ FE tĩnh (`vercel.json`). Triển khai BE/AI cần host riêng (hoặc Vercel Functions) rồi thêm `rewrites` cho `/api` và `/ai`.
- BE mới là khung: các việc nhạy cảm (khoá giá in C-01, webhook thanh toán, đặt lại mật khẩu) vẫn chạy như cũ và sẽ chuyển sang đây theo từng task riêng.
- Dev bằng `dev:all` khi cổng 3000 đang bận: Vite tự nhảy sang 3001 (proxy vẫn đúng).
