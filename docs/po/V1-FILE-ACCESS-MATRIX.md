<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=agent-archfile -->
# V1 — Ma trận quyền truy cập tệp (order_files · cad-files · print-files)

> **Snapshot lịch sử (2026-11-11, base `bce9154`).** Số hiện hành (2026-12-14): 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage. Cột “Hiện tại” trong ma trận giữ nguyên trạng thái lúc V1.

> **Phạm vi:** chỉ đọc source + viết tài liệu/sửa draft SQL. **KHÔNG** sửa code app, **KHÔNG**
> áp DB/Storage, **KHÔNG** thêm file vào `supabase/migrations/`, **KHÔNG** gọi API/DB.
> Base: `main` @ `bce9154` + patch V1-GATE chưa commit.
> **Không phải bằng chứng runtime.** Mọi kết luận là kiểm từ source/DDL. Nhãn đúng:
> `INTEGRATED_CODE / CHƯA RUNTIME` cho tới khi có bucket + JWT + object thật.
> Draft SQL đi kèm: [`print-files-storage-policy.draft.sql`](../security/print-files-storage-policy.draft.sql).

---

## 0. TL;DR

1. Có **3 tập tệp** khác nghĩa: `order_files` (file số đã bán), bucket `cad-files` (CAD chủ file +
   file số designer), bucket `print-files` (file in cho đơn — **chưa tồn tại**).
2. **P0-3 thật:** `vcube_order_files_buyer_read` và `vcube_cad_files_order_files_read` dùng
   `is_admin_or_lab()` ⇒ **mọi xưởng** đọc được **mọi** file của **mọi** đơn, không chỉ đơn được gán.
   Cùng lỗi còn ở **2 RPC `security definer`** (`get_my_order_files`, `finalize_digital_delivery`)
   ⇒ siết policy bảng **không đủ**, phải siết cả RPC.
3. Buyer chỉ nên đọc file **của đơn mình** (`orders.user_id = auth.uid()`); hiện đúng cho buyer,
   nhưng bị lab mở rộng quá mức.
4. Designer chỉ nên chạm `digital/<uid>/…` và `cad/<uid>/…`; hiện đúng phạm vi nhưng là `for all`
   ⇒ designer **ghi đè** được file đã bán (rủi ro P1 riêng, chưa xử lý ở tài liệu này).
5. Lab được gán chỉ nên đọc **file in của đơn được gán**, qua **bảng liên kết do server ghi**,
   không qua `orders.items` do client gửi.
6. `orders.items[].printFile.path` **không phải bằng chứng**; policy cũ dựa JSONB này bị forge
   (SEC-GATE P1-5). Draft mới dùng `order_print_files`.
7. `print-files`: owner insert/select/delete path của mình; **không UPDATE** ⇒ không ghi đè;
   owner không xoá object gắn đơn active; admin tách select/write; lab chỉ select.
8. Catalog: chỉ cấp cho lab **được gán**, qua bản copy/niêm yết server-side vào `print-files`.
   **Không** mở cả bucket CAD, **không** dùng ảnh preview làm file in.
9. `verified` phải do **server** sinh, scope `orderId + itemId + object path + object version/checksum`.
   `path`, `productId`, `verifiedAt`, `verifiedPaths` do client khai **không** mở cổng.
10. Chưa có verifier/upload service ⇒ cổng in **fail-closed** là đúng; tài liệu này không
    tuyên bố đã chạy được đơn in thật.
11. Kèm **backfill/rollback draft** (không chạy) + **14 test âm local** với UUID giả, không PII.
12. Còn 13 quyết định PO/DB owner: bucket, path, delete/retention, TUS, size, MIME, lab scope, TTL, catalog A/B, guest, backfill, break-glass, đường ghi server.

---

## 1. Ba tập tệp & nguồn sự thật

| Tập | Nơi lưu | Ý nghĩa | Bằng chứng |
|---|---|---|---|
| **`order_files`** | Bảng `public.order_files` + object trong bucket `cad-files` mà `storage_path` trỏ tới | Giao **file số** cho người mua sau khi xác nhận tiền | `20260901_baseline_schema.sql:457-464`; ghi bởi `orderService.ts:455-480` (chỉ dòng `type='digital'`, chỉ phiên admin `:276-286`) |
| **`cad-files`** | Bucket private `cad-files` | (a) CAD chủ file tự upload `cad/<uid>/<uuid>/<file>`; (b) file số designer `digital/<uid>/…`; (c) path phẳng legacy `cad/<file>` | `20260901_baseline_schema.sql:1624-1636`; `20261013110000_storage_scheme.sql:56-67`; `20261010_harden_rls.sql:1224-1256` |
| **`print-files`** | Bucket private **mới** + bảng liên kết draft `order_print_files` | File in cho đơn (custom upload / bản copy catalog) | **Chưa tồn tại**; draft `docs/security/print-files-storage-policy.draft.sql` |

Nguyên tắc: **mỗi mục đích một nguồn**. File bán số ≠ file in ≠ ảnh marketing. Không suy quyền
giữa các tập (ví dụ: có `order_files` **không** tự động được đọc `print-files`, và ngược lại).

---

## 2. Ma trận role × thao tác

Ký hiệu: ✅ được (kèm điều kiện) · ❌ bị chặn (0 dòng/42501) · — không áp dụng.
Cột **Hiện tại** = policy đang có trong migration. Cột **Đích** = sau khi áp draft.

### 2.1 `order_files` (bảng) + object `cad-files` tương ứng

| Vai trò | Insert | Select 1 dòng | List nhiều dòng | Signed URL | Update | Delete |
|---|---|---|---|---|---|---|
| **Buyer (license)** — chủ đơn | ❌ trực tiếp (chỉ admin khi xác nhận tiền, hoặc RPC definer `finalize_digital_delivery`) | ✅ `orders.user_id = auth.uid()` (`harden:581-589`) | ✅ cùng điều kiện (RLS lọc) | ✅ nếu object thuộc `order_files` đơn mình (`harden:1180-1191`) | ❌ | ❌ |
| **Designer owner** | ❌ | ❌ (không policy) | ❌ | ❌ trên `order_files`; ✅ file **của mình** ở `digital/<uid>/` (tập 2.2) | ❌ | ❌ |
| **Lab được gán** | Hiện ✅ mọi đơn (`harden:591-592`) → **Đích ❌** | Hiện ✅ mọi đơn (`harden:582`) → **Đích ❌** (khuyến nghị) hoặc chỉ đơn assigned | Hiện ✅ mọi đơn → **Đích ❌** | Hiện ✅ mọi file → **Đích ❌** | Hiện ✅ mọi đơn (`harden:594-595`) → **Đích ❌** | ❌ |
| **Lab khác** | Hiện ✅ → **Đích ❌** | Hiện ✅ (P0-3) → **Đích ❌** | Hiện ✅ → **Đích ❌** | Hiện ✅ → **Đích ❌** | Hiện ✅ → **Đích ❌** | ❌ |
| **Admin** | ✅ (`harden:591-592`, thực tế `orderService` chỉ chạy phiên admin) | ✅ (`is_admin_or_lab`) | ✅ | ✅ (admin all bucket) | ✅ | ✅ (`harden:597-599`) |
| **Anon/guest** | ❌ (không grant/policy; `baseline:1358-1362`) | ❌ | ❌ | ❌ | ❌ | ❌ |

> ⚠️ **Cửa thứ hai (RPC definer):** kể cả khi policy bảng đã siết, `get_my_order_files`
> (`scripts/sql/2026-11-09-digital-delivery.sql:140-176`, `security definer`) vẫn lọc bằng
> `is_admin_or_lab() or o.user_id = auth.uid()` ⇒ **mọi lab đọc metadata + `storage_path` của mọi
> đơn**. Phải sửa cùng lúc với policy (§3.2). Đây là ví dụ điển hình: kiểm RLS bảng mà bỏ RPC
> definer là kiểm thiếu.

> **`license` không phải cờ ACL.** `order_files.license` (`baseline:462`) là thuộc tính nghiệp vụ
> của file bán, **không** xuất hiện trong bất kỳ policy nào. Quyền tải của buyer xác định theo
> **đơn** (`orders.user_id`), không theo license. "Buyer khác license" vì vậy bị chặn bởi điều kiện
> **khác đơn**, không phải bởi license. Nếu PO muốn license điều khiển quyền tải (ví dụ bản
> `personal` không được tải file `commercial`), cần cột/predicate riêng + định nghĩa rõ.

**Vì sao khuyến nghị bỏ lab khỏi `order_files`:** `order_files` là **file bán số** (license),
không phải file in. Không có call site lab nào đọc bảng này (`grep`: chỉ
`database.ts:983-990 getOrderFiles` trong `OrderService.getOrderDetail`, dùng cho admin + buyer;
`insertOrderFiles` chỉ chạy trong `confirmManualPayment` của admin). Bỏ lab ⇒ **không hồi quy UI**.
Nếu ops cần hỗ trợ, admin cấp signed URL có audit.

### 2.2 Bucket `cad-files`

| Vai trò | Insert | Select 1 object | List prefix | Signed URL | Update (ghi đè) | Delete |
|---|---|---|---|---|---|---|
| **Buyer (license)** | ❌ | ✅ path có trong `order_files` đơn mình, hoặc heuristic legacy `orders.items::text LIKE` (`harden:1180-1212`) | ✅ chỉ các path đó | ✅ | ❌ | ❌ |
| **Designer owner** | ✅ `digital/<uid>/…` và `cad/<uid>/…` (`harden:1224-1256`; `storage_scheme:56-67`) | ✅ cùng prefix | ✅ cùng prefix | ✅ | ⚠️ ✅ **cùng prefix** (`for all` ⇒ ghi đè được file đã bán — rủi ro P1) | ✅ cùng prefix |
| **Lab được gán** | ❌ | Hiện ✅ **mọi object trong `order_files`** (`harden:1189`) → **Đích ❌** | Hiện ✅ → **Đích ❌** | Hiện ✅ → **Đích ❌** | ❌ | ❌ |
| **Lab khác** | ❌ | Hiện ✅ (P0-3) → **Đích ❌** | Hiện ✅ → **Đích ❌** | Hiện ✅ → **Đích ❌** | ❌ | ❌ |
| **Admin** | ✅ | ✅ (`harden:1169-1173`) | ✅ | ✅ | ✅ | ✅ |
| **Anon/guest** | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |

> Legacy path phẳng `cad/<file>` không khớp policy `cad/<uid>/…` (foldername[2] NULL) nhưng vẫn
> đọc được qua admin/buyer nếu `order_files` trỏ tới (`storage_scheme:21-24`). Không thêm policy
> đọc tạm cho prefix phẳng.

### 2.3 Bucket `print-files` (draft — chưa áp)

| Vai trò | Insert | Select 1 object | List prefix | Signed URL | Update (ghi đè) | Delete |
|---|---|---|---|---|---|---|
| **Owner uploader** (khách custom) | ✅ `print/<uid>/<draft>/<uuid>.<ext>`, ext/MIME/size hợp lệ (§4a draft) | ✅ `print/<uid>/…` | ✅ chỉ prefix của mình | ✅ (SELECT là cổng) | ❌ **không có policy UPDATE** | ✅ **chỉ khi chưa gắn đơn active** (`NOT vcube_print_file_linked_to_active_order`) |
| **Buyer catalog** (không upload) | ❌ | ❌ (file do server copy; không lộ path cho buyer) | ❌ | ❌ | ❌ | ❌ |
| **Designer owner** | ❌ trên `print-files` | ❌ | ❌ | ❌ | ❌ | ❌ |
| **Lab được gán** | ❌ | ✅ chỉ path trong `order_print_files` của đơn `assigned_workshop_id = current_workshop_partner_id()` | ✅ RLS lọc — **không list cả bucket** | ✅ cùng điều kiện | ❌ | ❌ |
| **Lab khác** | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| **Admin** | ✅ backfill, bắt prefix `print/` | ✅ toàn bucket | ✅ | ✅ | ❌ (không ghi đè nội dung) | ✅ break-glass + audit |
| **Anon/guest** | ❌ (V1a; V1b cần signed upload URL) | ❌ | ❌ | ❌ | ❌ | ❌ |

Ghi chú kỹ thuật quan trọng:

- **`list()` không phải cửa riêng.** Supabase Storage list = SELECT trên `storage.objects`; RLS lọc
  từng dòng. Vì vậy "lab không list cả bucket" đạt được bằng policy SELECT row-scoped, **không**
  thêm policy theo prefix. **Cần đo runtime:** một số phiên bản Storage dùng hàm definer cho
  `list/search`; T11 phải chứng minh lab chỉ thấy path của mình, nếu không thì service phải luôn
  truyền prefix cụ thể (`print/<owner>/<draft>/`) và không bao giờ gọi `list('print/')`.
- **`createSignedUrl` cũng đi qua SELECT.** Không cần policy riêng; cấm SELECT là cấm ký URL.
- **RLS lọc DELETE im lặng**: owner xoá object đơn active ⇒ 0 dòng bị xoá, **không** ném lỗi.
  Service phải kiểm lại và báo "đơn đang xử lý, không xoá được".
- **Không có UPDATE policy** ⇒ `upsert: true` thất bại; mỗi lần upload phải `<uuid>` mới.

---

## 3. P0-3 — lab đọc mọi `order_files` / `cad-files`

### 3.1 Bằng chứng

| Vị trí | Nội dung | Hệ quả |
|---|---|---|
| `20261010_harden_rls.sql:581-589` | `vcube_order_files_buyer_read ... USING (public.is_admin_or_lab() OR o.user_id = auth.uid())` | **Mọi** lab đọc **mọi** dòng `order_files` của **mọi** đơn, kèm `storage_path` |
| `:591-596` | staff insert/update `is_admin_or_lab()` | Lab tự ghi/sửa `order_files` của đơn bất kỳ |
| `:1180-1191` | `vcube_cad_files_order_files_read ... OR public.is_admin_or_lab()` | Mọi lab **ký URL/tải** mọi object `cad-files` có trong `order_files` — tức toàn bộ file bán số |
| `:74-80` | `is_admin_or_lab()` = `role in ('admin','lab')`, không nhận tham số đơn | Không có cách scope theo đơn |
| `scripts/sql/2026-11-09-digital-delivery.sql:78` | `finalize_digital_delivery` (definer) cho `is_admin_or_lab()` đi qua | Lab bất kỳ tự cấp file số cho đơn bất kỳ (ghi `order_files`) |
| `scripts/sql/2026-11-09-digital-delivery.sql:168` | `get_my_order_files` (definer) `where (is_admin_or_lab() or o.user_id = auth.uid())` | Lab bất kỳ đọc **metadata + `storage_path`** mọi đơn, **bỏ qua RLS** |

Đây là rò rỉ **tài sản số có license** (file bán), không chỉ metadata. Lab không cần file bán để in.

### 3.2 Sửa không hồi quy — khuyến nghị A (bỏ lab khỏi 2 policy file số)

```sql
-- (DRAFT — không áp ở tài liệu này)
drop policy if exists vcube_order_files_buyer_read on public.order_files;
create policy vcube_order_files_buyer_read on public.order_files
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
       where o.id = order_files.order_id
         and o.user_id::text = (select auth.uid())::text
    )
  );

drop policy if exists vcube_order_files_staff_insert on public.order_files;
create policy vcube_order_files_staff_insert on public.order_files
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists vcube_order_files_staff_update on public.order_files;
create policy vcube_order_files_staff_update on public.order_files
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists vcube_cad_files_order_files_read on storage.objects;
create policy vcube_cad_files_order_files_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'cad-files'
    and exists (
      select 1 from public.order_files of
        join public.orders o on o.id = of.order_id
       where of.storage_path = storage.objects.name
         and (o.user_id::text = (select auth.uid())::text or public.is_admin())
    )
  );
```

**Siết 2 RPC definer (bắt buộc cùng lúc — nếu không, policy bảng vô nghĩa):**

```sql
-- (DRAFT) get_my_order_files: chỉ admin hoặc chủ đơn.
create or replace function public.get_my_order_files(p_order_id text default null)
returns table (
  id uuid, order_id text, product_id text, product_name text, storage_path text,
  license text, file_format text, file_size_bytes bigint,
  watermark_required boolean, download_limit int, created_at timestamptz
)
language sql stable security definer set search_path = public
as $fn$
  select f.id, f.order_id, f.product_id, p.name, f.storage_path, f.license,
         coalesce(da.file_format, ''), da.file_size_bytes,
         coalesce(da.watermark_required, true), da.download_limit, f.created_at
    from public.order_files f
    join public.orders o on o.id = f.order_id
    left join public.products p on p.id = f.product_id
    left join public.digital_assets da
           on da.product_id = f.product_id
          and da.storage_path = f.storage_path
   where (public.is_admin() or o.user_id = (select auth.uid()))
     and (p_order_id is null or f.order_id = p_order_id)
   order by f.created_at desc;
$fn$;
-- giữ nguyên revoke/grant như bản hiện tại.

-- (DRAFT) finalize_digital_delivery: bỏ lab khỏi nhánh quyền.
--   Đổi `public.is_admin_or_lab()` (dòng 78) thành `public.is_admin()`.
--   Nhánh chủ đơn + guest token giữ nguyên ⇒ buyer/guest không hồi quy.
```

**Vì sao không hồi quy**

| Luồng hợp lệ | Trước | Sau | Kết luận |
|---|---|---|---|
| Buyer tải file số đơn mình | `o.user_id = uid` | giữ nguyên | Không đổi |
| Admin xác nhận tiền → ghi `order_files` | admin | admin | Không đổi |
| Admin xem chi tiết đơn (`getOrderDetail`) | admin | admin | Không đổi |
| Designer upload/tải file mình | policy `digital/<uid>` + `cad/<uid>` | không đụng | Không đổi |
| Lab được gán đọc **file in** | chưa có đường | `print-files` + `order_print_files` | **Đường mới**, không phụ thuộc `cad-files` |
| Lab không được gán đọc file bán | ✅ (lỗi) | ❌ | **Mất quyền có chủ đích** |
| Lab đọc `order_files` | ✅ (lỗi) | ❌ | Không call site lab nào dùng (đã grep) |
| Lab gọi `get_my_order_files` đơn khác | ✅ (lỗi) | ❌ | RPC phải sửa cùng lúc (§3.2) |
| Lab gọi `finalize_digital_delivery` đơn khác | ✅ (lỗi) | ❌ | Lab không có nghiệp vụ xác nhận tiền |
| Buyer/guest gọi `finalize_digital_delivery` | chủ đơn + token | giữ nguyên | Không đổi |
| Buyer gọi `get_my_order_files` | `o.user_id = uid` | giữ nguyên | Không đổi |

**Nếu PO muốn giữ lab đọc file số khi hỗ trợ:** dùng **khuyến nghị B**: scope theo
`order_files.order_id → orders.assigned_workshop_id = current_workshop_partner_id() AND status <> 'cancelled'`.
Khi đó **vẫn không** mở lab khác, và nên giới hạn thêm: chỉ đơn có dòng in cần file đó. B tốn
join hơn và vẫn lộ file bán cho lab được gán ⇒ chỉ chọn nếu có use case rõ.

> `is_admin_or_lab()` vẫn dùng cho `warranty_claims` — **không xoá hàm**, chỉ ngừng dùng cho 2
> policy file.

---

## 4. Nguồn tệp catalog cho lab được gán

**Nguyên tắc:** lab chỉ nhận **bản file in đã niêm yết**, không nhận quyền vào kho CAD bán hàng.

| Cách | Đánh giá |
|---|---|
| **A. Snapshot/copy sang `print-files` lúc đặt đơn** (khuyến nghị) | Server resolve `productId → asset in` rồi copy sang `print/<owner>/<draft>/<uuid>.<ext>`, ghi `order_print_files` với `orderId+itemId+path+checksum`. Lab đọc đúng bản đã bán; product đổi/xoá không ảnh hưởng. Tốn storage + cần job dọn. |
| **B. Resolve-at-start + signed URL service-role** | Không copy; service-role ký URL ngắn hạn **sau khi** kiểm đơn assigned. Không cần policy lab trên `cad-files`, nhưng mỗi lần in phải verify version; nếu asset đổi ⇒ sai bản. |
| **C. Mở policy lab trên `cad-files`** | ❌ **Không làm.** Sẽ mở cả kho file số + CAD của mọi designer; khó thu hẹp theo đơn; vi phạm nguyên tắc "một mục đích một nguồn". |

Bắt buộc:

- **Không** dùng `products.images` / `thumbnail_url` / 3D preview sinh theo `id` làm file production
  (`V1-CATALOG-FILE-SOURCE-CONTRACT.md §1.2`). Preview thiếu tỉ lệ/đơn vị/watertight/plate.
- **Không** dùng `products.cad_file_url` (legacy/preview, luôn ghi `''`).
- **Không** dùng `productId` làm bằng chứng: thiếu asset ⇒ `catalog_unresolved`, cổng đóng.
- Nếu chưa có bản copy, đơn ở trạng thái "chờ hồ sơ": lab **nhận việc** được, **không bắt đầu in**.

---

## 5. `verified` / proof — do server sinh

### 5.1 Hợp đồng

```ts
// Đề xuất — KHÔNG phải dữ liệu client gửi lên.
interface ServerPrintFileVerification {
  orderId: string;
  items: Array<{
    itemId: string;                 // orders.items[].id — P1-4: phải scope theo item
    source: 'custom_upload' | 'catalog_product';
    bucket: 'print-files';
    path: string;                   // object đã list/get metadata
    objectVersion: string;          // eTag/version tại thời điểm xác minh
    checksum: string | null;        // sha-256 nếu server tính được
    sizeBytes: number | null;
    verifiedAt: string;             // ISO — server clock
    verifiedBy: 'server';
  }>;
}
```

- Nguồn: `order_print_files` (server ghi) + `storage.objects.metadata` đọc bằng service-role/RPC.
- **Chặn kiến trúc:** repo hiện là **Vite SPA, không có server/Edge Function**. Vì vậy bảng
  `order_print_files` và `verified` **không thể** do client ghi (publishable key + RLS). Cần chọn:
  (a) Edge Function/Serverless dùng secret key, hoặc (b) RPC `security definer` có kiểm đơn/quyền.
  Chưa có một trong hai ⇒ mọi đơn in vẫn fail-closed, không có đường "tạm mở".
- **Scope bắt buộc:** `orderId + itemId + object path + object version/checksum`. Không chấp nhận
  set path trần (hiện `PrintFileVerification.verifiedPaths` là `Iterable<string>` — cần đổi sang
  map theo `itemId` để tránh P1-4).
- Thời điểm verify: (1) khi tạo đơn/ghi link; (2) **trước khi mở nấc in**; (3) khi reassign lab;
  (4) mỗi lần cấp signed URL (hoặc TTL rất ngắn).
- Version lệch (`objectVersion` khác) ⇒ fail-closed, báo "tệp đã thay đổi, cần kiểm lại".

### 5.2 Không tin client

| Dữ liệu client có thể gửi | Có dùng để mở cổng? | Ghi chú |
|---|---|---|
| `printFile.path` | ❌ | Chỉ là **claim**; server phải đối chiếu `order_print_files` + object |
| `printFile.productId` | ❌ | Chỉ để tra cứu; thiếu asset ⇒ `catalog_unresolved` |
| `printFile.verifiedAt` | ❌ | Client set được; chỉ `verified_at` trong bảng (server) có nghĩa |
| `verifiedPaths` / `verifiedCatalogProductIds` trong request/JSON/component | ❌ | Phải sinh **trong cùng request** từ DB/service-role; không đọc từ body/state |
| `orders.items` | ❌ | Client ghi được (kể cả anon INSERT — P0-2); không dùng làm nguồn quyền |
| `sizeBytes` / `contentType` | ❌ | Lấy từ `storage.objects.metadata`, không lấy từ ref client |

Liên quan: `src/lib/printFileReadiness.ts:52-60` định nghĩa nguồn verification; `:129-182` chỉ mở
khi có verification. Hiện **chưa có producer** ⇒ mọi đơn in bị chặn (đúng, fail-closed).

> **Giới hạn của policy ext/MIME:** policy chỉ kiểm **đuôi tên + MIME khai báo**, không đọc magic
> bytes. Client vẫn có thể đặt tên `.stl` cho nội dung bất kỳ. Vì vậy upload service (Edge
> Function/RPC) phải sniff magic bytes/giải nén kiểm tra (đặc biệt ZIP), và không được coi
> "upload thành công" là "tệp in hợp lệ".

---

## 6. Migration / backfill / rollback (draft — KHÔNG chạy)

### 6.1 Thứ tự tách migration (DB owner duyệt)

| Bước | Nội dung | Ghi chú |
|---|---|---|
| M1 | `insert into storage.buckets ('print-files', private, size, mime[])` | Idempotent `on conflict do update` |
| M2 | Bảng `public.order_print_files` + index + trigger bất biến + RLS select-only | Bảng thứ 33; **chưa** là migration |
| M3 | Helper functions `vcube_print_file_linked_to_active_order`, `vcube_print_file_assigned_to_me` + revoke/grant EXECUTE | `security definer`, `search_path=public` |
| M4 | 7 policy storage (`owner_insert/select/delete`, `admin_read/insert/delete`, `assigned_workshop_read`) | Drop tên policy draft cũ trước |
| M5 | (tuỳ chọn) siết `order_files`/`cad-files` theo §3.2 | Có thể làm **trước** M1–M4 vì độc lập |
| M6 | Siết 2 RPC definer `get_my_order_files` + `finalize_digital_delivery` (§3.2) | **Bắt buộc cùng M5**, nếu không policy bảng vẫn bị RPC bỏ qua |

Yêu cầu: mỗi bước idempotent; **không** dùng `grep -c 'create policy'` để kết luận (policy sinh động).

### 6.2 Backfill

- Chỉ liên kết khi **server** xác minh: path đúng prefix, uid trong path = `orders.user_id`,
  object tồn tại trong `storage.objects`, ext hợp lệ.
- Dòng backfill để `verified_at = NULL`, `verified_by='backfill'` ⇒ **không mở cổng in**.
- Job riêng tính sha-256 + set `verified_at`/`object_version` sau khi đối chiếu.
- Đơn chỉ có `productId` (catalog) **không backfill** — cần resolver/copy trước.
- Đơn cũ không có `printFile` ⇒ giữ `missing`; không bịa path.

### 6.3 Rollback

Theo đúng thứ tự ngược: drop 7 policy → drop policy bảng → drop trigger/function bảng → drop 2
helper → drop bảng. Bucket: **không xoá** khi còn object; chỉ `update storage.buckets set public=false`.
Chi tiết SQL ở §6 của file draft.

### 6.4 Cổng kiểm trước khi áp

1. `select ... from pg_policies where schemaname='storage'` — đúng 7 policy; không còn
   `vcube_print_files_owner_rw` / `vcube_print_files_admin_all`; `assigned_workshop_read` được
   tái tạo với ngữ nghĩa `order_print_files` (không còn `orders.items`).
2. `storage.objects` RLS bật; `anon` select = 0.
3. Owner A không thấy path B; lab B không thấy path lab A.
4. Delete object đơn active = 0 dòng.
5. `order_print_files` không có policy INSERT/UPDATE/DELETE cho `authenticated`.
6. Không có policy nào trên `print-files` dùng `orders.items` hoặc `is_admin_or_lab()`.

---

## 7. Negative test local (không PII, không object thật)

> Chạy trên **Supabase local** (`supabase start`) hoặc project test. Dùng UUID giả
> `00000000-0000-4000-8000-00000000000{1..6}`, email `test-*@example.invalid`, object rỗng 1 byte.
> **Không** chạy trên production, **không** upload dữ liệu khách.

### 7.1 Cách dựng phiên

```sql
-- psql tới DB local (KHÔNG phải prod). Tạo user giả qua Auth admin API hoặc SQL local.
-- Mỗi test: đặt claims rồi SET ROLE authenticated/anon.
select set_config('request.jwt.claims',
  json_build_object('sub','00000000-0000-4000-8000-000000000001','role','authenticated')::text, true);
set local role authenticated;
```

Với signed URL/list: dùng `@supabase/supabase-js` + `signInWithPassword` của user giả (local), gọi
`storage.from('print-files').list(...)` / `.createSignedUrl(path, 60)`. Không log URL ra file.

### 7.2 Bộ test âm

| # | Test | Thiết lập | Kỳ vọng |
|---|---|---|---|
| T1 | **Anon list/get** | Không JWT; `select * from storage.objects where bucket_id='print-files'`; API `list('print/')`; `createSignedUrl` | 0 dòng; list `[]`; signed URL 400/403 |
| T2 | **Lab B lấy file lab A** | 2 partner A/B; đơn A assigned A; link path P; JWT B `select ... name=P`, `list`, `createSignedUrl` | 0 dòng / `[]` / lỗi; `vcube_print_file_assigned_to_me(P)=false` |
| T3 | **Owner delete đơn active** | Owner A, path P, link đơn status `printing`; JWT A `delete from storage.objects where name=P` | 0 dòng bị xoá; object còn; service trả lỗi nghiệp vụ |
| T4 | **Owner delete draft chưa gắn** | Path P2 không có link; JWT A delete | 1 dòng bị xoá |
| T5 | **Buyer khác license/đơn** | Buyer B (đơn khác) select `order_files` của A; select object `cad-files` path A; signed URL | 0 dòng / 0 dòng / lỗi |
| T6 | **Designer file người khác** | Designer B select object `digital/A/...` và `cad/A/...`; list prefix đó | 0 dòng / `[]` |
| T7 | **Admin write ngoài phạm vi** | Admin insert path `print/<uid>/...` (✅); insert `other/x.stl` (❌); update object bất kỳ (❌); delete object active (✅ break-glass) | Đúng như cột; ghi audit cho delete |
| T8 | **Forged order** | Anon/khách tự INSERT `orders.items=[{printFile:{path:P_victim}}]` rồi select/sign P_victim | **0** — policy chỉ đọc `order_print_files`, không đọc `items` |
| T9 | **Path traversal** | Upload `print/<uidA>/../<uidB>/x.stl`; `print/<uidA>/<draft>/x.stl/../y.stl` | 42501 (policy `position('..')=0` + regex) |
| T10 | **MIME spoof** | `.stl` với `application/zip`; `.stl` với `application/octet-stream`; `.zip` với `application/octet-stream` | 2 đầu ❌; `.zip` ✅ |
| T11 | **Lab list cả bucket** | JWT lab A `list('print/')` khi có 5 object của A + 5 của B | Chỉ 5 object của A |
| T12 | **Catalog-only item** | Đơn item chỉ `productId`, không link | Lab select = 0; cổng in `catalog_unresolved`; không có đường đọc `cad-files` |
| T13 | **Lab gọi RPC definer** | Lab A `rpc('get_my_order_files', {p_order_id: <đơn của B>})`; `rpc('finalize_digital_delivery', {...})` | 0 dòng hoặc `42501`; không trả `storage_path` của B |
| T14 | **Buyer gọi RPC đơn mình** | Buyer A `get_my_order_files` đơn A | Trả đúng file của A (kiểm không hồi quy) |

**Cách đọc kết quả:** RLS chặn SELECT/UPDATE/DELETE ⇒ **0 dòng** (không lỗi); RLS chặn
INSERT/UPDATE `WITH CHECK` ⇒ `42501 new row violates row-level security policy`. Ghi rõ loại nào
trong báo cáo, tránh nhầm "0 dòng" với "bảng rỗng".

**Không đưa vào test:** ảnh chụp object thật, tên khách, SĐT, địa chỉ, token, signed URL.

---

## 8. Điểm cần PO / DB owner chốt

| # | Chủ đề | Câu hỏi | Đề xuất |
|---|---|---|---|
| 1 | **Bucket** | Bucket mới `print-files` hay tái dùng `cad-files`? | Bucket mới; tái dùng sẽ trộn license bán file với file in và phình policy |
| 2 | **Path** | `draft_id` bắt buộc UUID? Có cần `owner_uid` khi đã có order? | Giữ `print/<owner_uid>/<draft_id>/<uuid>.<ext>`; uid cần cho policy owner trước khi có đơn |
| 3 | **Delete/retention** | "Đơn active" gồm trạng thái nào? Có cấm xoá sau `completed` để reprint? | Active = NOT IN (`completed`,`cancelled`); retention job quyết định sau completed |
| 4 | **TUS/resumable** | Có duyệt dependency TUS cho >6 MB không? | Cần nếu bán file in lớn; nếu chưa, UI phải nói rõ giới hạn và không hứa resume |
| 5 | **Size** | Hạn mức theo gói | Basic 100 / Pro 250 / Studio 500 MiB — **chưa chốt**; bucket tạm 250 MiB |
| 6 | **MIME** | Chấp nhận `application/octet-stream` cho STL/STEP không? | Không; client truyền contentType tường minh. Nếu chấp nhận, phải sửa bucket + policy và ghi rủi ro |
| 7 | **Lab scope** | Bỏ lab khỏi `order_files`/`cad-files` (A) hay chỉ scope theo đơn (B)? | A; B chỉ nếu có use case hỗ trợ rõ và PO chấp nhận lộ file bán |
| 8 | **TTL signed URL** | 60s (code `assetService.ts:15`) hay 300s (docs `V1-PRIVATE-PRINT-FILES.md:23`)? | Thống nhất một số; đề xuất 120s cho lab, log lượt tải |
| 9 | **Catalog A/B** | Snapshot lúc đặt hay resolve theo version? | A (snapshot) cho bất biến; nếu B phải cấm ghi đè asset |
| 10 | **Guest upload** | V1b có làm không? | Cần Edge Function signed upload; không mở policy anon |
| 11 | **Backfill đơn cũ** | Liên kết fail-closed hay review thủ công? | Fail-closed + job verify; không mở cổng từ dữ liệu client |
| 12 | **Admin break-glass** | Ai được xoá object đơn active, audit ở đâu? | Chỉ admin qua UI có lý do + bảng audit; không dùng service key ở client |
| 13 | **Đường ghi server** | Repo SPA chưa có server/Edge Function: chọn Edge Function (secret key) hay RPC `security definer` để ghi `order_print_files` + verify? | Cần chốt **trước** khi mở upload; không cho client ghi link row |

---

## 9. Giới hạn bằng chứng

- Không có lần chạy DB/Storage/API nào trong phiên này; không có JWT/bucket/object thật.
- `print-files`, `order_print_files`, 2 helper function và 7 policy **chưa tồn tại** — chỉ là draft.
- Các kết luận "hiện tại" đọc từ migration baseline/hardening + source app; có thể lệch nếu
  production đã bị sửa tay ngoài migration (xem `docs/security/rls-runbook.md` post-check).
  `scripts/sql/2026-11-09-digital-delivery.sql` **không** nằm trong `supabase/migrations/`; cần
  kiểm `pg_proc` trên môi trường đích xem `get_my_order_files`/`finalize_digital_delivery` đã được
  áp hay chưa trước khi kết luận P0-3 đã đóng.
- `createSignedUrl` TTL và hành vi `list()` cần kiểm runtime bằng user thật trên môi trường test;
  tài liệu này chỉ suy từ semantics Storage + policy SELECT.
- Không có kết luận nào về hiệu năng policy (EXISTS + join) trên dữ liệu lớn; cần `explain` khi
  có tập object thật.
