/**
 * Tệp in của khách ở bucket private `print-files` (hợp đồng V1a):
 * `print/<auth uid>/<draft_id>/<uuid>.<ext>`. Đơn chỉ lưu tham chiếu, KHÔNG lưu signed URL,
 * và client KHÔNG tự khai xác minh — việc đó thuộc RPC `fn_order_print_files`.
 */
import { supabase } from '../supabase/client';
import { createStorageObjectId } from '../integrations/fileStorage';
import {
  checkPrintUploadFile,
  PRINT_FILE_BUCKET,
  printFileExtension,
  type PrintFileRef,
} from '../../lib/printFileReadiness';

/** Phải khớp allowlist MIME của bucket; trình duyệt thường để trống MIME của tệp CAD. */
const CONTENT_TYPES: Record<string, string> = {
  stl: 'model/stl',
  step: 'model/step',
  stp: 'model/step',
  '3mf': 'model/3mf',
  obj: 'model/obj',
  zip: 'application/zip',
};

const DOWNLOAD_TTL_SECONDS = 300;

export interface PrintStorage {
  currentUserId(): Promise<string | null>;
  /** Trả thông báo lỗi, hoặc `null` khi object đã nằm trên kho. */
  upload(path: string, body: Blob): Promise<string | null>;
  signedUrl(path: string, ttl: number, name?: string): Promise<{ url: string | null; error: string | null }>;
}

async function sha256(file: File): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function createPrintUploader(storage: PrintStorage) {
  // Một tệp + một tài khoản chỉ tải một lần; lỗi thì quên để lần sau thử lại.
  const uploaded = new WeakMap<File, Map<string, Promise<PrintFileRef>>>();

  const send = async (file: File, uid: string): Promise<PrintFileRef> => {
    const ext = printFileExtension(file.name);
    const contentType = CONTENT_TYPES[ext];
    const path = `print/${uid}/${createStorageObjectId()}/${createStorageObjectId()}.${ext}`;
    const checksum = await sha256(file);
    // storage-js lấy MIME từ chính Blob (bỏ qua option `contentType`) ⇒ bọc lại với đúng MIME.
    const error = await storage.upload(path, file.slice(0, file.size, contentType));
    if (error) throw new Error(`Không tải được tệp in lên máy chủ, hãy thử lại. Chi tiết: ${error}`);
    return { source: 'custom_upload', path, name: file.name, sizeBytes: file.size, contentType, checksum };
  };

  return {
    async upload(file: File): Promise<PrintFileRef> {
      const problem = checkPrintUploadFile(file);
      if (problem) throw new Error(problem);
      const uid = await storage.currentUserId();
      if (!uid) throw new Error('Phiên đăng nhập đã hết. Hãy đăng nhập lại để gửi tệp in.');
      const byUser = uploaded.get(file) ?? new Map<string, Promise<PrintFileRef>>();
      uploaded.set(file, byUser);
      let pending = byUser.get(uid);
      if (!pending) {
        pending = send(file, uid);
        byUser.set(uid, pending);
        pending.catch(() => byUser.delete(uid));
      }
      return pending;
    },

    async createDownloadUrl(path: string, name?: string): Promise<string> {
      const { url, error } = await storage.signedUrl(path, DOWNLOAD_TTL_SECONDS, name);
      if (!url) {
        console.warn('[print-files]', error);
        throw new Error('Không tải được tệp in: tệp không tồn tại hoặc bạn không có quyền. Chưa nên bắt đầu in đơn này.');
      }
      return url;
    },
  };
}

export const printUploads = createPrintUploader({
  currentUserId: async () => (await supabase.auth.getSession()).data.session?.user.id ?? null,
  upload: async (path, body) => {
    const { error } = await supabase.storage.from(PRINT_FILE_BUCKET).upload(path, body, { upsert: false });
    return error?.message ?? null;
  },
  signedUrl: async (path, ttl, name) => {
    const { data, error } = await supabase.storage
      .from(PRINT_FILE_BUCKET)
      .createSignedUrl(path, ttl, { download: name || true });
    return { url: data?.signedUrl ?? null, error: error?.message ?? null };
  },
});
