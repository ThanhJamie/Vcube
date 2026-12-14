import { printFileDownloadPaths, type PrintFileItemLike } from '@/lib/printFileReadiness';
import { PrintFileDownload } from './PrintFileDownload';

/** Tệp khách tự tải lên của cả đơn; không có dòng nào ⇒ không vẽ gì. */
export function CustomPrintDownloads({ items }: { items: PrintFileItemLike[] }) {
  return items.flatMap((item) =>
    printFileDownloadPaths(item).map((path) => <PrintFileDownload key={`${item.id}-${path}`} path={path} name={item.printFile?.name} />),
  );
}
