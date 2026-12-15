import { printFileDownloadPaths, type PrintFileItemLike } from '@/lib/printFileReadiness';
import { PrintFileDownload } from './PrintFileDownload';

/** Tệp khách tự tải lên của cả đơn; không có dòng nào ⇒ không vẽ gì. */
export function CustomPrintDownloads({ items }: { items: PrintFileItemLike[] }) {
  const downloads = items.flatMap((item) =>
    printFileDownloadPaths(item).map((path) => <PrintFileDownload key={`${item.id}-${path}`} path={path} name={item.printFile?.name} />),
  );
  if (downloads.length === 0) return null;
  return (
    <>
      <p className="text-xs text-warning" role="note">
        Đơn giá in từ tệp của khách do trình duyệt tính, máy chủ không kiểm được. Hãy đối chiếu với tệp trước khi xác nhận tiền.
      </p>
      {downloads}
    </>
  );
}
