export type WarrantyClaimStatus = 'submitted' | 'reviewing' | 'approved' | 'rejected' | 'resolved';

export interface WarrantyClaim {
  id: string;
  orderId: string;
  orderNumber: string | null;
  userId: string | null;
  reason: string;
  description: string;
  photoPaths: string[];
  status: WarrantyClaimStatus;
  resolution: string;
  handledBy: string | null;
  createdAt: string;
  updatedAt: string;
}

