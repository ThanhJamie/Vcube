/** Trang của khách: yêu cầu thiết kế CAD đã gửi, trạng thái, tin nhắn và báo giá. */
import React, { useState } from 'react';
import { Badge, Button, Card, EmptyState, Icon, Input, Skeleton } from '@frontend/ui';
import { CustomIdeaRequestModal } from '@frontend/components/custom/CustomIdeaRequestModal';
import { useMyDesignRequests, type CustomerDesignRequest } from '@frontend/hooks/useOrdersData';
import { designRequestStatus, latestDesignerQuote } from '@frontend/lib/designRequest';
import { formatCurrency, formatDateTime } from '@frontend/lib/format';

interface DesignRequestsViewProps {
  onNavigate: (screen: string) => void;
  onShowToast: (msg: string) => void;
}

const RequestCard: React.FC<{
  request: CustomerDesignRequest;
  open: boolean;
  onToggle: () => void;
  onReply: (text: string) => Promise<boolean>;
}> = ({ request, open, onToggle, onReply }) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const status = designRequestStatus(request);
  const quote = latestDesignerQuote(request.messages);
  const panelId = `design-request-${request.id}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    // Chỉ xoá ô nhập khi máy chủ đã lưu — gửi lỗi thì giữ nguyên chữ khách đã gõ.
    if (await onReply(text)) setDraft('');
    setSending(false);
  };

  return (
    <Card variant="soft" padding="md" className="space-y-4">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-start justify-between gap-3 rounded-md text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0 space-y-1">
          <span className="block text-base font-semibold text-fg break-words">{request.title}</span>
          <span className="block text-xs text-fg-muted">Cập nhật {formatDateTime(request.updatedAt)}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <Badge variant={status.variant} size="sm">{status.label}</Badge>
          {quote && <span className="text-sm font-semibold tabular-nums text-fg">{formatCurrency(quote.amount)}</span>}
        </span>
      </button>

      {open && (
        <div id={panelId} className="space-y-4 border-t border-line-subtle pt-4">
          <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
            {[
              ['Ngân sách bạn đề xuất', request.budget],
              ['Tiến độ mong muốn', request.deadline],
              ['Vật liệu dự kiến', request.targetSpecs.material],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-fg-muted">{label}</dt>
                <dd className="text-fg break-words">{value || '—'}</dd>
              </div>
            ))}
          </dl>

          {quote ? (
            <div className="rounded-md border border-line bg-surface-muted p-3">
              <p className="text-xs text-fg-muted">Báo giá mới nhất của nhà thiết kế</p>
              <p className="text-xl font-bold tabular-nums text-fg">{formatCurrency(quote.amount)}</p>
              {quote.description && <p className="mt-1 text-sm text-fg-muted break-words">{quote.description}</p>}
              <p className="mt-1 text-xs text-fg-muted">Trang này chưa hỗ trợ chấp nhận hay thanh toán báo giá. Hãy trả lời bên dưới.</p>
            </div>
          ) : (
            <p className="text-sm text-fg-muted">
              {request.hasDesigner
                ? 'Chưa có báo giá.'
                : 'Chưa có nhà thiết kế nhận yêu cầu. Tin bạn gửi được lưu trong yêu cầu này.'}
            </p>
          )}

          <ul className="space-y-3" aria-label="Tin nhắn">
            {request.messages.map((message) => {
              const mine = message.sender === 'client';
              return (
                <li key={message.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  <span className="text-xs text-fg-muted">
                    {mine ? 'Bạn' : `Nhà thiết kế ${message.senderName}`} · {message.time}
                  </span>
                  <p
                    className={`mt-1 max-w-[85%] whitespace-pre-wrap break-words rounded-md border px-3 py-2 text-sm text-fg ${
                      mine ? 'border-primary/30 bg-primary-tint' : 'border-line bg-surface'
                    }`}
                  >
                    {message.text}
                    {message.attachment?.name && (
                      <span className="mt-1 block text-xs text-fg-muted">Tệp đính kèm: {message.attachment.name}</span>
                    )}
                  </p>
                </li>
              );
            })}
          </ul>

          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label={`Trả lời yêu cầu ${request.title}`}
              placeholder="Nhập tin nhắn..."
              className="min-w-0 flex-1"
            />
            <Button type="submit" loading={sending} disabled={!draft.trim()} leadingIcon={<Icon name="send" size={16} />}>
              Gửi
            </Button>
          </form>
        </div>
      )}
    </Card>
  );
};

export const DesignRequestsView: React.FC<DesignRequestsViewProps> = ({ onNavigate, onShowToast }) => {
  const { status, requests, stale, reload, sendReply } = useMyDesignRequests();
  /** `undefined` = chưa chọn ⇒ mở yêu cầu đầu tiên; `null` = khách đã gập hết. */
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const activeId = openId === undefined ? requests[0]?.id : openId;

  const reply = async (requestId: string, text: string) => {
    const res = await sendReply(requestId, text);
    if (!res.success) onShowToast(`Không gửi được tin nhắn: ${res.error}`);
    return res.success;
  };

  const retryButton = (
    <Button variant="secondary" size="sm" onClick={() => void reload()} leadingIcon={<Icon name="refresh" size={14} />}>
      Thử lại
    </Button>
  );
  const createButton = (
    <Button onClick={() => setIsFormOpen(true)} leadingIcon={<Icon name="design_services" size={18} />}>
      Gửi yêu cầu mới
    </Button>
  );

  return (
    <div className="min-h-dvh bg-canvas px-4 py-6 text-fg sm:px-6 sm:py-10">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="space-y-3 border-b border-line pb-5">
          <Button variant="ghost" size="sm" onClick={() => onNavigate('my_orders')} leadingIcon={<Icon name="arrow_back" size={16} />}>
            Đơn hàng
          </Button>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Yêu cầu thiết kế</h1>
              <p className="text-sm text-fg-muted">Theo dõi trạng thái, tin nhắn và báo giá từ nhà thiết kế.</p>
            </div>
            {status === 'ready' && requests.length > 0 && createButton}
          </div>
        </div>

        {stale && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/30 bg-warning-tint px-3 py-2 text-xs text-warning">
            <span>Không làm mới được; nội dung bên dưới có thể cũ.</span>
            {retryButton}
          </div>
        )}

        {status === 'loading' ? (
          <div className="space-y-4" aria-busy="true">
            <p role="status" className="sr-only">Đang tải yêu cầu thiết kế…</p>
            <Skeleton variant="rect" height="6rem" rounded="lg" />
            <Skeleton variant="rect" height="6rem" rounded="lg" />
          </div>
        ) : status === 'error' ? (
          <div role="alert">
            <EmptyState
              bordered
              icon={<Icon name="error" size={20} />}
              title="Không tải được yêu cầu thiết kế"
              description="Không đọc được dữ liệu từ máy chủ. Điều này không có nghĩa là bạn chưa gửi yêu cầu nào."
              action={retryButton}
            />
          </div>
        ) : status === 'unavailable' ? (
          <EmptyState
            bordered
            icon={<Icon name="info" size={20} />}
            title="Chưa xem được ở bản demo"
            description="Yêu cầu thiết kế cần máy chủ dữ liệu thật; chế độ demo không lưu chúng."
          />
        ) : requests.length === 0 ? (
          <EmptyState
            bordered
            live
            icon={<Icon name="design_services" size={20} />}
            title="Bạn chưa gửi yêu cầu nào"
            description="Yêu cầu gửi khi đã đăng nhập bằng tài khoản này sẽ xuất hiện tại đây."
            action={createButton}
          />
        ) : (
          requests.map((request) => (
            <RequestCard
              key={request.id}
              request={request}
              open={activeId === request.id}
              onToggle={() => setOpenId(activeId === request.id ? null : request.id)}
              onReply={(text) => reply(request.id, text)}
            />
          ))
        )}
      </div>

      <CustomIdeaRequestModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          void reload();
        }}
        onShowToast={onShowToast}
      />
    </div>
  );
};
