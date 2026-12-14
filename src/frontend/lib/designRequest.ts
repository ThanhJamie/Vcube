/** Luật hiển thị yêu cầu thiết kế CAD cho khách (thuần, không import backend). */
import type { CustomDesignMessage, CustomDesignRequest } from '../../types';
import type { BadgeVariant } from '../ui/Badge';

export function designRequestStatus(request: {
  status: CustomDesignRequest['status'];
  declined: boolean;
}): { label: string; variant: BadgeVariant } {
  if (request.declined) return { label: 'Đã từ chối', variant: 'neutral' };
  switch (request.status) {
    case 'Quoted':
      return { label: 'Đã báo giá', variant: 'technical' };
    case 'In Progress':
      return { label: 'Đang thực hiện', variant: 'info' };
    case 'Completed':
      return { label: 'Hoàn thành', variant: 'success' };
    default:
      return { label: 'Chờ báo giá', variant: 'warning' };
  }
}

/**
 * Báo giá mới nhất do nhà thiết kế gửi. Tin phía khách bị bỏ qua (RLS cho khách ghi cả luồng
 * tin nhắn); số tiền ≤ 0 nghĩa là không có số thật.
 */
export function latestDesignerQuote(messages: CustomDesignMessage[]): CustomDesignMessage['quote'] | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const { sender, quote } = messages[i];
    if (sender === 'designer' && quote && quote.amount > 0) return quote;
  }
  return null;
}
