/**
 * Ghi lạc quan một giá trị cấu hình: màn hình đổi ngay, nhưng chỉ GIỮ giá trị mới khi DB nhận.
 *
 * Sau mỗi lần ghi kết thúc, màn hình hiện:
 *   1. giá trị của lần ghi mới nhất còn đang treo (không để lần cũ lỗi đè lên lần mới);
 *   2. nếu không còn lần nào treo: giá trị DB đang biết (`stored`, gồm cả cập nhật realtime);
 *   3. DB chưa đọc được (`undefined`): giá trị đã xác nhận gần nhất trên màn hình.
 */
export function createOptimisticSaver<T, R extends { success: boolean }>(deps: {
  read: () => T;
  apply: (value: T) => void;
  stored: () => T | undefined;
  save: (value: T) => Promise<R>;
}): (value: T) => Promise<R> {
  const pending: { value: T }[] = [];
  let confirmed: T;

  return async (value) => {
    if (pending.length === 0) confirmed = deps.read();
    const entry = { value };
    pending.push(entry);
    deps.apply(value);

    let accepted = false;
    try {
      const result = await deps.save(value);
      accepted = result.success;
      return result;
    } finally {
      pending.splice(pending.indexOf(entry), 1);
      if (accepted) confirmed = value;
      const latest = pending[pending.length - 1];
      const stored = deps.stored();
      deps.apply(latest ? latest.value : stored !== undefined ? stored : confirmed);
    }
  };
}
