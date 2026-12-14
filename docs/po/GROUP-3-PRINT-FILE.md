<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# Group 3 — Tệp in & điều kiện bắt đầu sản xuất (mock/source)

> **Snapshot lịch sử (2026-11-10/11).** Số hiện hành (2026-12-14): 16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test. Số đo trong tài liệu giữ nguyên giá trị lịch sử.

> Base: `main` @ `43f8a91`. **Không push/deploy, không migration/DB, không submit.**
> Mục tiêu: xưởng nhận việc để kiểm tra hồ sơ, nhưng **không bắt đầu in** nếu thiếu tệp.

## 1. Đã làm

| Thay đổi | Ghi chú |
|---|---|
| `MyQueueItem.printFile` (contract `PrintFileRef`, giữ `source/path/productId/checksum…`) + mapping từ `orders.items` jsonb | Không migration; đơn cũ thiếu ⇒ null |
| `PrintJobDetail` hiện trạng thái tệp **theo từng dòng** (đã xác minh / thiếu / chưa xác minh / catalog chưa resolve) | Không dựng link tải khi chưa có signed URL/quyền |
| `src/lib/printFileReadiness.ts` — luật dùng chung: chỉ mở khi có **xác minh máy chủ** cho đúng nguồn; `path`/`productId`/`verifiedAt` client khai không mở cổng | 21 unit test; cổng fail-closed vì chưa có dịch vụ Storage |
| Lab queue: tách **Nhận việc** (kiểm tra hồ sơ) khỏi **bắt đầu sản xuất** | Nút nấc 3+ bị khoá khi cổng đóng; `applyStage` guard tầng 2 |
| Admin Kanban dùng **cùng** `stageMoveOf` + `printFileGateFields` | Vào nấc in (>=3) bị chặn với lý do lấy từ cùng luật |
| Đường ghi: `workshop/queue.updateMyOrderProgress` + `supabase/orderStatus.updateOrderStatus` | Đọc nấc/items từ DB, chỉ chặn **bước vào** nấc in; DB-level RPC vẫn chờ migration |

## 2. Đã kiểm (source/unit — KHÔNG phải runtime)

- Gate: `npm run lint` PASS; `npm run test:unit` **224/224** (thêm 21 test `printFileReadiness`); `npm run build` PASS; `npm run check` **24/24**.
- Unit khẳng định: path tự khai + `verifiedAt` giả **không** mở cổng; catalog chỉ có `productId` bị `catalog_unresolved`; digital-only không chặn; mixed item đóng cả đơn với lý do đúng số dòng.
- **Browser mock đã chạy** (Supabase REST/Auth mock, dev server thật): `/lab/queue` + phiếu việc ở **390/768/1440 — 0 pageerror, 0 console error, 0 tràn ngang**; custom có `verifiedAt` tự khai vẫn bị khóa nấc in, catalog báo chưa resolve, digital-only không bị chặn vì tệp, “Nhận việc” vẫn bấm được, không có PATCH nhảy nấc. Admin `/admin/queue`: nút “Tiếp” 2→3 bị khóa, title nêu đúng lý do catalog, không PATCH.
- Đây là **browser mock**, không phải VERIFIED_RUNTIME (không có object/bucket/RLS/đơn thật).
- Hệ quả cố ý: chưa có dịch vụ xác minh tệp ⇒ **mọi đơn hiện bị chặn ở nấc in** (trước đây cũng bị chặn vì checkout không ghi `printFile`, nhưng admin Kanban thì chưa có gate).

## 3. Còn mở (cần quyết định trước khi dùng đơn thật)

1. **Upload/quyền tệp:** chưa có nơi lưu file thật cho đơn custom quote; chưa có policy cho xưởng được gán đọc/tải. Cần chọn:
   - upload file lúc tạo đơn vào bucket private + policy theo `assigned_workshop_id` (cần migration Storage/RLS); hoặc
   - chỉ cho sản phẩm catalog có URL công khai; custom quote báo “chưa hỗ trợ”.
2. **Signed URL:** chưa có endpoint/Edge Function cấp URL theo quyền xưởng; UI chỉ hiện tham chiếu.
3. **Nhãn trạng thái:** chưa chốt canonical; hiện guard dùng index, nhãn khách/lab/admin vẫn khác.
4. **VietQR/COD:** giả định VietQR trả trước, COD in trước — cần PO xác nhận trước đơn thật.
5. **Trừ kho idempotent:** chưa có cột/ledger unique; gọi lại `completed` có thể trừ lần 2. Cần `orders.inventory_deducted_at`/bảng deduction hoặc RPC atomic (migration chưa áp).
6. **RLS PII:** chưa kiểm runtime xưởng chỉ đọc SĐT/địa chỉ đơn được gán; UI filter chưa đủ.
7. **Admin file gate:** đã nối cùng luật ở UI + `orderStatus.updateOrderStatus`; **DB-level** (direct API/RPC) vẫn chưa chặn — cần migration/trigger được duyệt.
8. **Dịch vụ xác minh tệp:** chưa có `verify` object/role ⇒ cổng in luôn đóng; cần V1a upload + resolver catalog thì mới mở được.

## 4. Ghi chú

- Không có mật khẩu trong tài liệu này.
- Mọi kết quả là mock/source; chưa có giao dịch DB thật.
