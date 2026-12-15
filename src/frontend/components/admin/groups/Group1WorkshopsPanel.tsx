import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useWorkshopAdminStore } from '@frontend/stores/useWorkshopAdminStore';
import { WorkshopProfile } from '../../../../types';
import { WorkshopsTab } from './group1/WorkshopsTab';
import { AddWorkshopModal } from './group1/Group1Modals';
import type { AddWorkshopModalProps, WorkshopsTabProps } from './group1/types';

export interface Group1WorkshopsPanelProps {
  onShowToast?: (message: string) => void;
}

/** Xưởng in: danh sách, duyệt, đình chỉ, thêm thủ công (bảng `workshop_profiles`). */
export const Group1WorkshopsPanel: React.FC<Group1WorkshopsPanelProps> = ({ onShowToast }) => {
  // Giữ callback trong ref để effect tải chỉ chạy khi mount.
  const onShowToastRef = useRef(onShowToast);
  useEffect(() => { onShowToastRef.current = onShowToast; }, [onShowToast]);

  const {
    workshops,
    workshopsLoading,
    workshopsError,
    filters,
    setFilterRegion,
    setFilterStatus,
    setSearchQuery,
    loadWorkshops,
    setWorkshopVerifiedStatus,
    addWorkshop,
  } = useWorkshopAdminStore();

  useEffect(() => {
    void loadWorkshops();
  }, [loadWorkshops]);

  const [isAddWorkshopModalOpen, setIsAddWorkshopModalOpen] = useState(false);

  // New Workshop form — ghi vào bảng `workshop_profiles`.
  // ⚠️ `totalMachines` / `activeMachinesNow` ĐÃ BỎ: modal không có ô nhập nào cho chúng
  // nên "2 máy" chỉ là số bịa được ghi vào DB; để cột tự nhận default.
  // ⚠️ Hai đơn giá mặc định RỖNG = CHƯA KHAI (trước đây điền sẵn 2.850đ/kWh và 65.000đ/h
  // như số thật — cả hai cột đều nullable trong DB).
  const [newWorkshopForm, setNewWorkshopForm] = useState({
    workshopName: '',
    address: '',
    region: 'Bắc' as 'Bắc' | 'Trung' | 'Nam',
    electricityRateOverride: null as number | null,
    laborRateOverride: null as number | null,
    contactPhone: '',
    contactEmail: '',
    verifiedStatus: 'Pending' as 'Pending' | 'Verified' | 'Suspended'
  });

  // Filtered workshops
  const filteredWorkshops = useMemo(() => {
    return workshops.filter((w) => {
      const matchRegion = filters.region === 'all' || w.region === filters.region;
      const matchStatus = filters.status === 'all' || w.verifiedStatus === filters.status;
      const matchSearch =
        !filters.searchQuery ||
        w.workshopName.toLowerCase().includes(filters.searchQuery.toLowerCase()) ||
        w.address.toLowerCase().includes(filters.searchQuery.toLowerCase()) ||
        (w.contactPhone && w.contactPhone.includes(filters.searchQuery));
      return matchRegion && matchStatus && matchSearch;
    });
  }, [workshops, filters]);

  // Format currency
  const formatVnd = (val: number) => {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(val);
  };

  /** Số đo thiếu ⇒ '—' (không rơi về hằng số, không hiện 0 giả). */
  const numOrEmpty = (val: number | null | undefined, unit = '') =>
    val === null || val === undefined ? '—' : `${val}${unit}`;
  const vndOrEmpty = (val: number | null | undefined) => (val === null || val === undefined ? '—' : formatVnd(val));

  /**
   * Duyệt / đình chỉ / khôi phục xưởng = GHI cột `workshop_profiles.verified_status`.
   * Trước đây 3 hàm này chỉ sửa mảng RAM của store rồi báo "thành công" — mất khi reload.
   */
  const handleSetWorkshopStatus = async (
    id: string,
    status: WorkshopProfile['verifiedStatus'],
    name: string
  ) => {
    const res = await setWorkshopVerifiedStatus(id, status);
    if (!res.success) {
      onShowToastRef.current?.(
        `Cập nhật trạng thái xưởng thất bại: ${res.error || 'lỗi không xác định'}`
      );
      return;
    }
    onShowToastRef.current?.(
      status === 'Verified'
        ? `Đã ghi trạng thái Đã duyệt cho xưởng: ${name}`
        : `Đã ghi trạng thái Tạm đình chỉ cho xưởng: ${name}`
    );
  };

  const handleApprove = (id: string, name: string) => {
    void handleSetWorkshopStatus(id, 'Verified', name);
  };

  const handleSuspend = (id: string, name: string) => {
    void handleSetWorkshopStatus(id, 'Suspended', name);
  };

  const handleCreateWorkshop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWorkshopForm.workshopName || !newWorkshopForm.address) {
      onShowToastRef.current?.('Vui lòng điền tên xưởng và địa chỉ');
      return;
    }
    const res = await addWorkshop({
      workshopName: newWorkshopForm.workshopName.trim(),
      address: newWorkshopForm.address.trim(),
      region: newWorkshopForm.region,
      verifiedStatus: newWorkshopForm.verifiedStatus,
      contactPhone: newWorkshopForm.contactPhone.trim() || undefined,
      contactEmail: newWorkshopForm.contactEmail.trim() || undefined,
      electricityRateOverride: newWorkshopForm.electricityRateOverride,
      laborRateOverride: newWorkshopForm.laborRateOverride
    });
    if (!res.success) {
      onShowToastRef.current?.(
        `Tạo xưởng thất bại: ${res.error || 'lỗi không xác định'}`
      );
      return; // giữ modal để không mất dữ liệu đã nhập
    }
    setIsAddWorkshopModalOpen(false);
    onShowToastRef.current?.('Đã ghi xưởng in mới vào workshop_profiles!');
    setNewWorkshopForm({
      workshopName: '',
      address: '',
      region: 'Bắc',
      electricityRateOverride: null,
      laborRateOverride: null,
      contactPhone: '',
      contactEmail: '',
      verifiedStatus: 'Pending'
    });
  };

  const workshopsTabProps: WorkshopsTabProps = {
    setFilterRegion,
    filters,
    setFilterStatus,
    setSearchQuery,
    setIsAddWorkshopModalOpen,
    workshopsLoading,
    workshops,
    workshopsError,
    loadWorkshops,
    filteredWorkshops,
    numOrEmpty,
    vndOrEmpty,
    handleApprove,
    handleSuspend,
    handleSetWorkshopStatus,
  };

  const addWorkshopModalProps: AddWorkshopModalProps = {
    setIsAddWorkshopModalOpen,
    handleCreateWorkshop,
    newWorkshopForm,
    setNewWorkshopForm,
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold tracking-tight text-fg">Xưởng in</h2>
      <WorkshopsTab {...workshopsTabProps} />
      {isAddWorkshopModalOpen && <AddWorkshopModal {...addWorkshopModalProps} />}
    </div>
  );
};

export default Group1WorkshopsPanel;
