import React from 'react';
import { Button, Field, Input, Modal, Select } from '@frontend/ui';
import type { AddWorkshopModalProps } from './types';

export const AddWorkshopModal: React.FC<AddWorkshopModalProps> = (props) => {
  const { setIsAddWorkshopModalOpen, handleCreateWorkshop, newWorkshopForm, setNewWorkshopForm } = props;

  return (
        <Modal
          open
          onClose={() => setIsAddWorkshopModalOpen(false)}
          size="lg"
          title="Thêm Xưởng In Mới Vào Mạng Lưới"
        >
            <form onSubmit={handleCreateWorkshop} className="mt-4 space-y-4">
              <Field label="Tên xưởng in:" optionalLabel={null}>
                {(control) => (
                  <Input
                    {...control}
                    type="text"
                    required
                    placeholder="Ví dụ: Smart 3D FabLab Đà Nẵng"
                    value={newWorkshopForm.workshopName}
                    onChange={(e) => setNewWorkshopForm({ ...newWorkshopForm, workshopName: e.target.value })}
                  />
                )}
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Khu vực (Miền):" optionalLabel={null}>
                  {(control) => (
                    <Select
                      {...control}
                      value={newWorkshopForm.region}
                      onChange={(e) => setNewWorkshopForm({ ...newWorkshopForm, region: e.target.value as any })}
                    >
                      <option value="Bắc">Miền Bắc (Hà Nội, Hải Phòng...)</option>
                      <option value="Trung">Miền Trung (Đà Nẵng, Huế...)</option>
                      <option value="Nam">Miền Nam (TP.HCM, Bình Dương...)</option>
                    </Select>
                  )}
                </Field>
                <Field label="Trạng thái ban đầu:" optionalLabel={null}>
                  {(control) => (
                    <Select
                      {...control}
                      value={newWorkshopForm.verifiedStatus}
                      onChange={(e) => setNewWorkshopForm({ ...newWorkshopForm, verifiedStatus: e.target.value as any })}
                    >
                      <option value="Pending">Chờ duyệt</option>
                      <option value="Verified">Đã duyệt</option>
                    </Select>
                  )}
                </Field>
              </div>

              <Field label="Địa chỉ xưởng:" optionalLabel={null}>
                {(control) => (
                  <Input
                    {...control}
                    type="text"
                    required
                    placeholder="Số nhà, đường, quận/huyện, tỉnh/thành"
                    value={newWorkshopForm.address}
                    onChange={(e) => setNewWorkshopForm({ ...newWorkshopForm, address: e.target.value })}
                  />
                )}
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Số điện thoại:" optionalLabel={null}>
                  {(control) => (
                    <Input
                      {...control}
                      type="text"
                      placeholder="0988 xxx xxx"
                      value={newWorkshopForm.contactPhone}
                      onChange={(e) => setNewWorkshopForm({ ...newWorkshopForm, contactPhone: e.target.value })}
                    />
                  )}
                </Field>
                <Field label="Email liên hệ:" optionalLabel={null}>
                  {(control) => (
                    <Input
                      {...control}
                      type="email"
                      placeholder="workshop@vcube.vn"
                      value={newWorkshopForm.contactEmail}
                      onChange={(e) => setNewWorkshopForm({ ...newWorkshopForm, contactEmail: e.target.value })}
                    />
                  )}
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Giá điện riêng (VNĐ/kWh):" optionalLabel={null}>
                  {(control) => (
                    <Input
                      {...control}
                      type="number"
                      numeric
                      placeholder="Chưa khai ⇒ để trống"
                      value={newWorkshopForm.electricityRateOverride ?? ''}
                      onChange={(e) =>
                        setNewWorkshopForm({
                          ...newWorkshopForm,
                          electricityRateOverride: e.target.value === '' ? null : Number(e.target.value)
                        })
                      }
                    />
                  )}
                </Field>
                <Field label="Công nhân công (VNĐ/giờ):" optionalLabel={null}>
                  {(control) => (
                    <Input
                      {...control}
                      type="number"
                      numeric
                      placeholder="Chưa khai ⇒ để trống"
                      value={newWorkshopForm.laborRateOverride ?? ''}
                      onChange={(e) =>
                        setNewWorkshopForm({
                          ...newWorkshopForm,
                          laborRateOverride: e.target.value === '' ? null : Number(e.target.value)
                        })
                      }
                    />
                  )}
                </Field>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-line-subtle">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setIsAddWorkshopModalOpen(false)}
                >
                  Hủy Bỏ
                </Button>
                <Button type="submit" variant="primary">
                  {'Lưu & Khởi Tạo Xưởng'}
                </Button>
              </div>
            </form>
        </Modal>
  );
};
