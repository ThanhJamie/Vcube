import React, { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { Button, Icon, Input, Modal } from '@frontend/ui';
import { isDisplayableEmail, isDisplayableHotline } from '../lib/contact';
import { askAiAssistant } from '../lib/aiChat';

interface ChatSupportModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** P1: kênh liên hệ THẬT từ `site_content`; rỗng ⇒ không bịa số/email. */
  contactHotline?: string;
  contactEmail?: string;
}

export const ChatSupportModal: React.FC<ChatSupportModalProps> = ({ isOpen, onClose, contactHotline, contactEmail }) => {
  const { t } = useLanguage();
  // P1: kênh liên hệ chỉ dùng khi có cấu hình hợp lệ. Không có (hoặc chỉ là giá trị mẫu
  // `mau@example.com`/`000…`) ⇒ nói rõ chưa cấu hình. Luật lọc ở `lib/contact`.
  const hotline = (contactHotline ?? '').trim();
  const email = (contactEmail ?? '').trim();
  const hasHotline = isDisplayableHotline(hotline);
  const hasEmail = isDisplayableEmail(email);
  const contactHint = hasHotline
    ? `Nếu cần người thật xử lý, vui lòng gọi hotline ${hotline}.`
    : hasEmail
      ? `Nếu cần người thật xử lý, vui lòng gửi email tới ${email}.`
      : 'Kênh liên hệ trực tiếp chưa được cấu hình trên trang này.';
  // AT-09: TRỢ LÝ TỰ ĐỘNG — không tạo ticket, không gửi yêu cầu, không cam kết SLA.
  // Không nêu tên người và không nêu thông số kỹ thuật nào khi chưa đọc từ dữ liệu thật.
  const [messages, setMessages] = useState<Array<{ sender: 'agent' | 'user'; text: string; time: string }>>([
    {
      sender: 'agent',
      text: `Chào bạn! Đây là trợ lý tự động của Laytr1x — trợ lý không tạo ticket và không gửi yêu cầu thay bạn. ${contactHint}`,
      time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [inputMessage, setInputMessage] = useState('');
  const [thinking, setThinking] = useState(false);

  // KHÔNG `return null` khi đóng: mount có điều kiện làm effect của `Modal` chạy
  // mount→cleanup→mount dưới StrictMode, và `dialog.close()` trong cleanup đóng modal vừa
  // mở ⇒ bấm nút trợ lý trông như nút chết. Luôn render, chỉ đổi prop `open`.
  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim() || thinking) return;

    const userText = inputMessage.trim();
    const clock = () => new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const history = [...messages, { sender: 'user' as const, text: userText, time: clock() }];

    setMessages(history);
    setInputMessage('');
    setThinking(true);

    // Trợ lý trả lời thật qua dịch vụ AI riêng. Chưa cấu hình / lỗi ⇒ câu mặc định, KHÔNG bịa nội dung
    // và KHÔNG hứa đã lưu/gửi (hệ thống không có ticket nào lưu câu hỏi).
    const result = await askAiAssistant(
      history.map((m) => ({ role: m.sender === 'user' ? ('user' as const) : ('assistant' as const), text: m.text })),
      contactHint,
    );
    const reply = result.ok
      ? result.reply
      : result.reason === 'rate_limited'
        ? 'Bạn gửi quá nhanh, vui lòng thử lại sau ít phút.'
        : `Đây là trợ lý tự động: câu hỏi của bạn không được lưu thành ticket và không được gửi tới bộ phận phụ trách. ${contactHint}`;
    setMessages((prev) => [...prev, { sender: 'agent', text: reply, time: clock() }]);
    setThinking(false);
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      placement="right"
      showCloseButton={false}
      bodyClassName="flex min-h-0 flex-1 flex-col"
      aria-label={t('supportAssistant', 'Trợ lý tự động')}
    >
        {/* Header */}
        <div className="p-4 sm:p-5 bg-surface text-fg flex items-center justify-between border-b border-line">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-md bg-brand text-fg shadow-soft">
              <Icon name="smart_toy" size={20} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-fg">
                {t('supportAssistant', 'Trợ lý tự động')}
              </p>
              <p className="truncate font-sans text-xs text-fg-muted">Phản hồi tự động • Không tạo ticket</p>
            </div>
          </div>
          <Button
            iconOnly
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label="Đóng trò chuyện"
          >
            <Icon name="close" size={20} />
          </Button>
        </div>

        {/* Message history */}
        <div className="flex-1 p-4 sm:p-5 overflow-y-auto space-y-4 bg-surface">
          {messages.map((m, i) => (
            <div key={i} className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[85%] rounded-lg p-3 text-sm leading-relaxed font-sans ${
                  m.sender === 'user'
                    ? 'bg-primary text-primary-fg'
                    : 'border-0 bg-surface-muted text-fg'
                }`}
              >
                {m.text}
              </div>
              <span className="text-xs font-tech text-fg-muted mt-1 px-1 tabular-nums">{m.time}</span>
            </div>
          ))}
        </div>

        {/* Quick questions chips */}
        <div className="px-4 sm:px-5 py-2.5 sm:py-3 bg-surface border-t border-line-subtle flex gap-2 overflow-x-auto font-sans">
          {['Hỏi về dung sai', 'Thời gian giao hàng?', 'Đổi màu nhựa'].map((q) => (
            <button
              key={q}
              onClick={() => setInputMessage(q)}
              className="min-h-11 shrink-0 whitespace-nowrap rounded-full border border-line bg-surface-muted px-3.5 py-1.5 text-xs font-medium text-fg-muted transition-colors duration-200 hover:bg-canvas hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Input */}
        <form onSubmit={(e) => void handleSend(e)} className="flex gap-2 border-t border-line-subtle bg-surface p-3.5 font-sans sm:p-4">
          <Input
            type="text"
            placeholder="Nhập câu hỏi kỹ thuật..."
            aria-label="Nhập câu hỏi kỹ thuật"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            className="flex-1"
          />
          <Button type="submit" variant="primary" disabled={thinking}>
            {thinking ? 'Đang trả lời…' : 'Gửi'}
          </Button>
        </form>
    </Modal>
  );
};
