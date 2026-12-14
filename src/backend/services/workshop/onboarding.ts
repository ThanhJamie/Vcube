/**
 * Ghi hồ sơ onboarding xưởng theo kiểu NỘP LẠI AN TOÀN.
 *
 * Wizard luôn mở với danh sách trống, nên nộp lại (hoặc thử lại sau khi hỏng một phần) phải
 * khớp với hàng đã có rồi UPDATE, chỉ INSERT phần còn thiếu. Khoá khớp: tên máy; tên + loại +
 * màu của vật liệu. Hàng có sẵn mà lần nộp này không khai thì GIỮ NGUYÊN (không xoá).
 */
import { supabase } from '../../supabase/client';
import { getMyMachines, saveMyMachine } from './machines';
import { getMyMaterials, saveMyMaterial } from './materials';
import type { MyMachineInput, MyMaterialInput } from './types';

/**
 * Hồ sơ để wizard ghi đè: `id = null` là chưa có. Có `error` thì KHÔNG được nộp —
 * đọc hỏng mà vẫn đi tiếp sẽ tạo hồ sơ (và máy, vật liệu) lần thứ hai.
 */
export async function findOnboardingProfile(
  userId: string
): Promise<{ id: string | null; error?: string }> {
  const { data, error } = await supabase
    .from('workshop_profiles')
    .select('id,verified_status')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    return { id: null, error: `Không đọc được hồ sơ xưởng hiện có (${error.message}). Hồ sơ CHƯA được gửi.` };
  }
  const rows = data ?? [];
  if (rows.some((r) => r.verified_status === 'Suspended')) {
    return { id: null, error: 'Tài khoản xưởng đang tạm ngưng — không thể gửi lại hồ sơ.' };
  }
  if (rows.some((r) => r.verified_status === 'Verified')) {
    return { id: null, error: 'Xưởng đã được duyệt — hãy cập nhật trong bảng điều khiển.' };
  }
  return { id: rows[0]?.id ?? null };
}

type DeclaredMachine = Omit<MyMachineInput, 'id' | 'workshopProfileId'>;
type DeclaredMaterial = Omit<MyMaterialInput, 'id' | 'workshopProfileId'>;

const keyOf = (...parts: (string | undefined)[]) =>
  parts.map((p) => (p ?? '').trim().toLowerCase()).join('|');

/** Lấy ra (mỗi hàng chỉ khớp một lần) để hai mục trùng khoá vẫn là hai hàng. */
function take<T>(pool: T[], match: (row: T) => boolean): T | undefined {
  const at = pool.findIndex(match);
  return at === -1 ? undefined : pool.splice(at, 1)[0];
}

/** Trả số mục CHƯA ghi được. Không đọc được hàng hiện có ⇒ không ghi mục nào (tránh chèn mù). */
export async function saveDeclaredFleet(
  workshopProfileId: string,
  machines: DeclaredMachine[],
  materials: DeclaredMaterial[]
): Promise<{ machineFails: number; materialFails: number }> {
  const [oldMachines, oldMaterials] = await Promise.all([
    getMyMachines(workshopProfileId),
    getMyMaterials(workshopProfileId),
  ]);

  let machineFails = oldMachines.error ? machines.length : 0;
  for (const machine of oldMachines.error ? [] : machines) {
    const old = take(oldMachines.data, (r) => keyOf(r.name) === keyOf(machine.name));
    const res = await saveMyMachine({
      ...machine,
      workshopProfileId,
      // Wizard không khai 4 trường dưới ⇒ giữ giá trị xưởng đã đặt trong bảng điều khiển.
      ...(old && {
        id: old.id,
        brand: old.brand,
        model: old.model,
        status: old.status,
        hourlyRate: machine.hourlyRate ?? old.hourlyRate,
      }),
    });
    if (!res.success) {
      machineFails += 1;
      console.warn('Could not save workshop machine:', res.error);
    }
  }

  let materialFails = oldMaterials.error ? materials.length : 0;
  for (const material of oldMaterials.error ? [] : materials) {
    const key = keyOf(material.name, material.type, material.color);
    const old = take(oldMaterials.data, (r) => keyOf(r.name, r.type, r.color) === key);
    const res = await saveMyMaterial({ ...material, workshopProfileId, id: old?.id });
    if (!res.success) {
      materialFails += 1;
      console.warn('Could not save workshop material:', res.error);
    }
  }

  return { machineFails, materialFails };
}
