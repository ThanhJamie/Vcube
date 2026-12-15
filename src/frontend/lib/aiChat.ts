/** Gọi dịch vụ AI riêng (`ai/`, qua proxy `/ai`). Không giữ khoá nào ở client. */
export interface AiChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiChatResult {
  ok: boolean;
  /** Có khi `ok`. */
  reply?: string;
  /** Có khi không `ok`. */
  reason?: 'not_configured' | 'rate_limited' | 'unavailable';
}

export async function askAiAssistant(messages: AiChatTurn[], contactHint: string): Promise<AiChatResult> {
  try {
    const res = await fetch('/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages, contactHint }),
      signal: AbortSignal.timeout(25_000),
    });
    if (res.status === 503) return { ok: false, reason: 'not_configured' };
    if (res.status === 429) return { ok: false, reason: 'rate_limited' };
    if (!res.ok) return { ok: false, reason: 'unavailable' };
    const data = (await res.json()) as { reply?: unknown };
    return typeof data.reply === 'string' && data.reply.trim()
      ? { ok: true, reply: data.reply.trim() }
      : { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
