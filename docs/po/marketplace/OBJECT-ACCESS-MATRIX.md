<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=po-discovery -->
# OBJECT-ACCESS-MATRIX — 4 vai trò × tài nguyên

> Nguồn quyền hiện tại: **policy deployed đọc bằng SELECT-only** (`docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md`)
> + source service/UI. Không có RUNTIME negative test trong tài liệu này.
> Ký hiệu: **R** đọc · **W** ghi · **D** xoá/tải · **—** không · **△** có nhưng quá rộng/chưa đủ.

## 1. Ma trận đích (từ brief PO)

| Tài nguyên | Buyer | Designer | Lab được gán | Lab khác | Admin | Anon |
|---|---|---|---|---|---|---|
| Ảnh/preview listing public | R | R/W bản mình | R khi cần | R | R/W duyệt/ẩn | R (published) |
| Source file gốc chưa bán | — | R/W bản mình | — | — | △ role kiểm duyệt hữu hạn | — |
| File số đã mua | D theo license/order item | R bản mình | — | — | △ support có kiểm quyền | — |
| File sản xuất trong job | — (chỉ mua bản in) | R theo contract | R đúng job/version | — | △ ops theo policy + log | — |
| Đơn của mình | R | R phần liên quan | R đơn được gán | — | R theo phạm vi | — |
| Địa chỉ/SĐT khách | R bản mình | △ phần cần xử lý | △ trường cần sản xuất/giao | — | △ ops/support đúng phạm vi | — |
| Tiền/đối soát | R phần mình trả/hoàn | R phần mình | R phần xưởng | — | R/W finance + audit | — |
| Job/sản xuất | R trạng thái | R trạng thái | R/W job được gán | — | R/W điều phối | — |
| Audit/case | R case mình | R case mình | R case job mình | — | R/W theo quyền | — |

## 2. Hiện trạng policy deployed (đối chiếu)

| Tài nguyên / hành động | Policy deployed | Đánh giá |
|---|---|---|
| `orders` SELECT | owner (`user_id`/email) **hoặc** workshop `assigned_workshop_id = current_workshop_partner_id()` **hoặc** admin | Đúng hướng; workshop thấy đơn được gán |
| `orders` INSERT | `vcube_orders_guest_insert`: chỉ token ≥12, email, items not null, user_id null/self | **P0**: không chặn `status/stage/assigned_workshop_id/items/payment` |
| `orders` UPDATE | workshop assigned (mọi cột trong allowlist `status/stage/layer/updated_at`); admin all | **P0**: lab PATCH thẳng nấc 3 |
| `order_files` SELECT | `is_admin_or_lab() OR owner` | **P0-3**: **mọi** lab đọc toàn bộ file số |
| `order_files` INSERT/UPDATE | `is_admin_or_lab()` | Lab ghi metadata file số — quá rộng |
| `order_files` DELETE | admin | Ổn |
| `digital_assets` | admin all; designer chỉ `designer_id = auth.uid()` | Đúng; buyer **không** đọc trực tiếp |
| `products` | public read published; designer own (draft/under review/pending); admin all | Đúng hướng; publish do admin |
| `storage cad-files` SELECT | `order_files` owner **hoặc** `is_admin_or_lab()`; buyer theo `orders.items LIKE name`; owner prefix `cad/<uid>`/`digital/<uid>` | **P0-3**: lab đọc mọi object gắn order_files; buyer dùng LIKE thô |
| `storage cad-files` INSERT | owner prefix `cad/<uid>`; admin all | Chưa tách “file in” khỏi “file bán” |
| `storage print-files` | **chưa tồn tại** | Draft riêng chưa áp |
| `get_my_order_files` RPC | `is_admin_or_lab() OR owner` | Cùng lỗi P0-3 |
| `finalize_digital_delivery` | security definer, **cấp file khi `payment_status='paid'` HOẶC có item digital** | **P0-6**: user tự tạo đơn digital 0đ rồi tự cấp quyền tải; xem SEC-DB §3b |
| `get_my_order_files` | `is_admin_or_lab() OR owner` | P0-3: lab đọc mọi file |
| `confirm_payment_atomic` | chỉ admin/service_role | Đúng |
| `create_order_atomic` | anon EXECUTE, ép stage 0/status/token/assignment | Đúng, nhưng INSERT trực tiếp vẫn mở |
| `designer_payout_info` | owner + admin (4 policy) | Chưa có payout thật |
| `workshop_*` (máy/vật liệu/log) | xưởng sở hữu theo `user_id`/`partner_id` | Đúng hướng; admin đọc rộng |

## 3. Khoảng trống cần đóng (theo thứ tự)

1. **P0-3**: bỏ `lab` khỏi `order_files` + `cad-files` read; scope lab theo `order_print_files` + `assigned_workshop_id`; siết `get_my_order_files`/`finalize_digital_delivery`.
2. **P0-1/P0-2**: DB-level gate cho nấc in + chặn INSERT tự đặt trạng thái (draft đã có).
3. **File in tách khỏi file bán**: bucket `print-files` + bảng `order_print_files` (draft đã có).
4. **Buyer entitlement** đúng license/version: chỉ buyer + order item digital + paid; link ngắn hạn lấy qua RPC/Edge, không lưu URL.
5. **PII**: lab chỉ thấy trường cần sản xuất; admin theo role Ops/Support; không select toàn bộ địa chỉ cho mọi lab.
6. **Payout/settlement**: quyền finance tách khỏi admin chung; audit actor/time/before/after.
7. **Đa vai trò**: nếu một user vừa designer vừa buyer, policy phải theo resource + ownership, không chỉ `user_profiles.role`.

## 4. Ghi chú

- `is_admin_or_lab()` là nguồn của P0-3; sửa policy phải sửa **cả** bảng, storage và RPC definer.
- Không có policy anon cho `order_files`/`products` (products chỉ published read).
- `orders` grant thô của anon gồm INSERT/UPDATE/DELETE/SELECT; RLS mới là cổng — cần revoke INSERT sau khi chuyển checkout sang RPC.
- Ma trận này là **đích thiết kế**; chưa áp DB, chưa chạy negative test. Xem `V1-NEGATIVE-TEST-PLAN.md`.
