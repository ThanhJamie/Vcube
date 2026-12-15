export type ReviewModerationStatus = 'pending' | 'published' | 'hidden';

export interface AdminReviewRow {
  id: string;
  targetType: string;
  targetId: string;
  rating: number;
  comment: string;
  status: ReviewModerationStatus;
  createdAt: string;
}
