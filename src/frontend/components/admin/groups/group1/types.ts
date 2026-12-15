import type { Dispatch, FormEvent, SetStateAction } from 'react';
import type { WorkshopProfile } from '@/types';
import type { WorkshopFilterState } from '@frontend/stores/useWorkshopAdminStore';

export interface WorkshopsTabProps {
  setFilterRegion: (region: WorkshopFilterState["region"]) => void;
  filters: WorkshopFilterState;
  setFilterStatus: (status: WorkshopFilterState["status"]) => void;
  setSearchQuery: (query: string) => void;
  setIsAddWorkshopModalOpen: Dispatch<SetStateAction<boolean>>;
  workshopsLoading: boolean;
  workshops: WorkshopProfile[];
  workshopsError: string | null;
  loadWorkshops: () => Promise<void>;
  filteredWorkshops: WorkshopProfile[];
  numOrEmpty: (val: number | null | undefined, unit?: string) => string;
  vndOrEmpty: (val: number | null | undefined) => string;
  handleApprove: (id: string, name: string) => void;
  handleSuspend: (id: string, name: string) => void;
  handleSetWorkshopStatus: (id: string, status: WorkshopProfile["verifiedStatus"], name: string) => Promise<void>;
}

export interface AddWorkshopModalProps {
  setIsAddWorkshopModalOpen: Dispatch<SetStateAction<boolean>>;
  handleCreateWorkshop: (e: FormEvent) => Promise<void>;
  newWorkshopForm: { workshopName: string; address: string; region: "B\u1EAFc" | "Trung" | "Nam"; electricityRateOverride: number | null; laborRateOverride: number | null; contactPhone: string; contactEmail: string; verifiedStatus: "Pending" | "Verified" | "Suspended"; };
  setNewWorkshopForm: Dispatch<SetStateAction<{ workshopName: string; address: string; region: "B\u1EAFc" | "Trung" | "Nam"; electricityRateOverride: number | null; laborRateOverride: number | null; contactPhone: string; contactEmail: string; verifiedStatus: "Pending" | "Verified" | "Suspended"; }>>;
}
