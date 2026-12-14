<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# VCUBE — Báo cáo QC/QA tổng hợp (Wave 1)

- **Ngày:** 2026-12-07 · **Baseline commit:** `4d86a17` · **Môi trường:** Linux, Node 24.23, Vite 6.4.3
- **Đội QA:** 6 vùng độc lập — storefront, commerce, designer, workshop, admin, platform
- **Mục tiêu:** kiểm chứng "mockup chạy trơn trước, nối DB sau" có khả thi không, và liệt kê chính xác cái gì chặn.

> **Cập nhật 2026-12-14:** báo cáo giữ nguyên **số đo ngày 2026-12-07** làm bằng chứng. Số hiện hành (HEAD `4d86a17`): **16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test**. Các link tài liệu đã trỏ đúng file (audit docs-code cùng thư mục). Index: [`docs/review/README.md`](../README.md).

## 0. Giới hạn phương pháp (đọc trước khi trích dẫn)

| Có | Không có |
|---|---|
| Đọc code + `file:line`, trace đủ 6 luồng | **Không có headless browser** → không click-through thật, không đo console/pageerror |
| `npm run test:unit` thật (670 test) | Không có E2E UI; các phát biểu về render là suy luận từ code |
| Query Supabase live (MCP) cho số liệu DB thật | Không chạy `npm run check` (cần live gate + ghi artifact) |
| Chạy 2 dev server: `:3000` live, `:3001` mock (`VITE_MOCK_MARKETPLACE=true`) | Không test WebGL/3D bằng mắt |

⇒ Mọi defect dưới đây có `file:line`; defect nào phụ thuộc render được đánh dấu "static".

## 1. Baseline kỹ thuật (đo thật, không suy đoán)

| Gate | Kết quả |
|---|---|
| `npm run test:unit` | **PASS** — 670 test / 207 suite / 670 pass / 0 fail (2,66 s) |
| `npm run lint` (tsc) | **PASS** — 0 lỗi |
| `npm run build` | **PASS** — 6,95 s, `index` 780 kB → gzip 216 kB |
| Dev server | `:3000` live **200**, `:3001` mock **200** (cờ mock đã xác nhận inject đúng) |

**Tài liệu sai số đo:** AGENTS.md ghi "71 test", thực tế **670 test**. Báo cáo audit docs tách riêng ([07-docs-code-audit.md](07-docs-code-audit.md)) ghi 7 drift khác.

## 2. Kết luận điều hành

> **Mockup KHÔNG cần xây lại — nó đã có và chạy được. Nhưng nó chưa phải "seam" thật, và có 5 lỗi P0 làm tiền/dữ liệu sai.**
>
> - Lớp mock: **38/38 port method đã implement**, 14 module / 5.193 dòng, **0 stub / 0 TODO**. Mock-first *có thể bắt đầu ngay*.
> - Nhưng **31 deep-import `marketplace/mock/*` trong 17 file** đi vòng qua `getMarketplace()`, và **không có live adapter** (`index.ts:380-385` ném lỗi khi tắt mock) ⇒ đổi sang DB sẽ phải sửa UI, không phải "swap một adapter" như thiết kế M0-02 hứa.
> - Độ phủ mock không đều: storefront ⚠️, designer ❌ (tự ghi sessionStorage), workshop ❌ (0 nhánh `isMockMarketplace`), **admin chỉ 6/16 section**.
> - **5 lỗi P0**: (1) **giá kênh in + `total_amount` do client khai, server không kiểm** → đơn in 1 đồng vẫn hợp lệ và hoàn tiền theo số đó; (2) **retry tạo đơn thứ hai** (đường mặc định mất idempotency); (3) **confirm 2 pha không atomic** → đơn kẹt "đã xác nhận" nhưng chưa trả vĩnh viễn; (4) **tồn kho trừ 2 lần**; (5) **storefront live rỗng** (10 product đều `draft`/`under review`).
>
> **Sự thật quan trọng nhất:** live DB có **0 `payment_transactions`, 0 `order_refunds`, 0 `order_files`, `idempotency_key` NULL 6/6** ⇒ luồng thu tiền/hoàn tiền **chưa từng chạy thật lần nào**. Mọi lỗi tiền ở trên đang là *tiềm ẩn*, và đây là thời điểm rẻ nhất để sửa.

## 3. Bảng điểm theo luồng

| Luồng | P0 | P1 | P2 | P3 | Mock readiness | Chặn nối DB? |
|---|---:|---:|---:|---:|---|---|
| Storefront + Personalize | 1 | 2 | 5 | 2 | ⚠️ một phần (PDP reviews gọi live) | Có (P0 dữ liệu) |
| Commerce (cart→checkout→order) | 3 | 6 | 4 | 3 | ⚠️ trung thực nhưng không money-faithful | **Có, nặng nhất** |
| Designer (upload→publish→royalty) | 0 | 3 | 6 | 3 | ❌ mock là "sản phẩm khác" | **Có, nặng nhất** |
| Workshop / Lab | 1 | 5 | 4 | 4 | ⚠️ chỉ queue/QC | Có (P0 tồn kho) |
| Admin back-office | 0 | 3 | 5 | 2 | ❌ 6/16 section | Có |
| Platform (auth/3D/mock) | 0 | 1 | 6 | 3 | ✅ nền đủ | Không (nền) |

## 4. Registry defect ưu tiên (đã khử trùng lặp)

### P0 — phải sửa trước khi bất kỳ ai dùng

| ID | Vùng | Triệu chứng | file:line | Ghi chú |
|---|---|---|---|---|
| **W-01** | Workshop | Mỗi phiếu kho đổi tồn **2 lần**: Export 100 g từ 1000 g ⇒ còn **800** (đúng 900). Auto-deduct khi hoàn tất đơn cũng ×2 | `inventory.ts:157-164,187-201` + trigger `baseline:1482-1515` | Hai writer cho một bất biến. `material_inventory_logs` hiện **0 hàng** nên chưa hỏng số — nhưng phiếu đầu tiên là hỏng |
| **S-01** | Storefront | Storefront live **rỗng**: `/` báo "0 bản vẽ", `/explore` trống, mọi PDP 404 dù DB có 10 product | `database.ts:251-272` + RLS `20261010_harden_rls.sql:319-321` | 9 `draft` + 1 `under review`; app không có đường publish nào cho admin ngoài UI |
| **C-01** | Commerce | **Giá kệnh in + `total_amount` do client khai, server không kiểm.** Đơn in 1 đồng vẫn tạo được; confirm ghi `payment_transactions.amount` = 1 đồng; refund trả 1 đồng | `CheckoutView.tsx:130-142,269-284`; `database.ts:349-350,389-403`; `orderGateway.ts:182-189`; RLS/trigger `#14:193`, `#16:22-26` bỏ qua dòng không `digital`; **không hàm nào đọc `products.price_physical`** | Anon key có trong bundle ⇒ gọi thẳng PostgREST được. Cần trigger `fn_orders_print_price` + recompute `total_amount` |
| **C-02** | Commerce | Retry sau timeout tạo **đơn thứ hai** (trùng hàng, trùng tiền) | `orderGateway.ts:93-102` (legacy bỏ `idempotencyKey`), `orderService.ts:61-76`, `CheckoutView.tsx:158-163` | `VITE_ATOMIC_ORDER` mặc định **tắt**; live: `idempotency_key` NULL 6/6 |
| **C-03** | Commerce | Chết giữa 2 bước confirm ⇒ đơn **kẹt vĩnh viễn**: `awaiting_payment` nhưng đã có `order_items`, mọi lần confirm sau trả `already_confirmed`, không cấp tệp | `orderService.ts:464-508`; `orderMoney.ts:282-292` | Idempotency suy từ dấu vết trung gian (`order_items`) thay vì `paid`/`payment_transactions` ⇒ confirm không atomic |

### P1 — sai nghiệp vụ / mất dữ liệu / rò rỉ

| ID | Vùng | Triệu chứng | file:line |
|---|---|---|---|
| **W-02** | Workshop | Bấm "Đã giao" lặp ⇒ trừ kho lần 2 (không idempotent) | `queue.ts:107-113` |
| **W-03** | Workshop | Nộp lại onboarding **nhân bản** máy/vật liệu (thêm 2 máy → nộp 2 lần = 4 hàng) | `WorkshopOnboardingWizard.tsx:378-420,161,185` |
| **W-04** | Workshop | Xưởng `Suspended` **vẫn full MES**: nhận việc, tiến nấc, hoàn tất, trừ kho | `LabRoute.tsx:69` + RLS `harden_rls.sql:820-825` |
| **W-05** | Workshop | Trùng `workshop_profiles` cùng `user_id`: gate/wizard đọc hàng cũ, dashboard đọc hàng mới | `profiles.ts:37-39,76-79` vs `:154-176` |
| **W-06** | Workshop | Trừ kho chỉ khi **xưởng** bấm; admin hoàn tất ⇒ kho không trừ | `Group5ProductionPanel.tsx:303-305` |
| **S-02** | Storefront | Home **không lọc** `status`, Explore có lọc ⇒ designer thấy bản nháp của mình như hàng bán được trên `/` | `HomeView.tsx:204-251` vs `ExploreView.tsx:335,379-384` |
| **S-03** | Storefront | Mock mode vẫn gọi Supabase live ở tab "Đánh giá" ⇒ demo không offline | `ProductDetailView.tsx:206-226` → `reviewService.ts:50-67` |
| **D-01** | Designer | Xoá báo "Đã xóa thành công" trong khi RLS xoá 0 hàng; F5 hàng quay lại | `DesignerModelsTable.tsx:172-180`, `database.ts:313-325` |
| **D-02** | Designer | KYC duyệt xong designer vẫn "Pending" (hai cột sự thật: `user_profiles.kyc_status` vs `designer_profiles.verified_status`) | `database.ts:584-596`, `useDesignerAdminStore.ts:217` |
| **D-03** | Designer | `/designer` tự ghi sessionStorage, bỏ qua port ⇒ không thể swap adapter ở phase D | `DesignerDashboardView.tsx:15-23,94-97` |
| **A-01** | Admin | Mock chết ở **12/16 section** (partners, workshops, machines, inventory, pricing, audit-log…) — vẫn gọi service live | `Group1WorkshopsPanel.tsx`, `WarehouseInventoryPanel.tsx`, `PricingConfigPanel.tsx:15` |
| **A-02** | Admin | Form pricing hiện "đã lưu" khi save **thất bại** (optimistic, không rollback) | `useSiteSettings.ts:126-129` |
| **P-01** | Platform | WebGL không khả dụng ⇒ viewer crash, không có fallback | `useModelViewerScene.ts:92`, `ThreeModelViewer.tsx:205` |
| **C-04** | Commerce | **3 con số tiền cho 1 đơn**: hoá đơn (jsonb `payment.*`) ≠ cột snapshot (`subtotal_amount`,`vat_amount`) ≠ `payment_transactions.amount`; VAT có 2 công thức (checkout: 8%×(subtotal+ship−discount); DB khi thiếu `payment.tax`: 8%×subtotal) | `InvoiceModal`; `CheckoutView.tsx:140-141`; `orderMoney.ts` |
| **C-05** | Commerce | Snapshot payout chỉ ghi 1 lần lúc confirm: confirm trước khi gán xưởng ⇒ `workshop_payout_amount = NULL` **vĩnh viễn** | `orderService.ts:565-582` |
| **C-06** | Commerce | Submit được khi VAT đang tải/lỗi ⇒ đơn thiếu VAT, snapshot bất biến không sửa được | `CheckoutView.tsx:79,141-142,1029-1040` |
| **C-07** | Commerce | Hoàn tiền neo vào `total_amount` (client khai), không neo vào tiền thực nhận | `#16:296-300`; `orderService.ts:432-433` |
| **C-08** | Commerce | Xưởng tự đổi `orders.status` sang `cancelled`/`completed` (DB cho phép); stage gate không ràng buộc `status ↔ stage` | `20261010:811-822`; `#15:64-90` |
| **C-09** | Commerce | Đơn **đã trả** + có tệp số nhưng không bao giờ cấp được tệp: `pricing_source='legacy'`, không có backfill | `#16:93-95`; live `DEMO-O03/O04` |

### P2/P3 (tóm tắt, chi tiết trong báo cáo vùng)

- **Storefront:** `/personalize` mở `products[0]` tuỳ tiện; filter giá bỏ qua `priceDigital`; search Home ≠ Explore; PDP chưa publish báo "không tìm thấy" thay vì "chưa xuất bản"; admin thấy draft không có nhãn trạng thái.
- **Designer:** `/designer` không có loading/error (lỗi = "bạn chưa có sản phẩm"); Overview đếm cả sản phẩm của tác giả khác; fallback chủ quyền theo `display_name`; upload ghi dở (product còn, file mất); payout tab là dead-end; royalty không hiển thị; `prod-<Date.now()>` trùng id.
- **Workshop:** máy `Busy` thả bằng 1 click, `assigned_printer_id` **0 writer**; enum máy DB `active` không thuộc UI enum; sửa tồn trực tiếp không sinh phiếu kho; API cũ trỏ 12 cột không tồn tại rồi fallback `localStorage`; F5 giữa wizard mất dữ liệu; copy nói COD được phép (trái luật DB); **W-14: 2 policy owner `workshop_machines/materials` chỉ có trên live, không có trong chuỗi 16 migration** ⇒ DB dựng mới sẽ 42501.
- **Admin:** luật chuyển nấc bị chép 2 nơi (client + DB); sửa pricing mất khi đổi tab; mock refund báo `revokedFiles: 0`; file vượt 800 dòng (`Group5ProductionPanel` 1375); thêm nav phải sửa 3 danh sách.
- **Platform:** 150 MB guard chỉ là label; settings realtime không báo mất kết nối; `'workshop'` role không có trong type `UserRole`; 5 chuỗi `en:` chết ở `ExploreView.tsx:53-57`.

## 5. Chủ đề xuyên suốt (root causes, không phải triệu chứng)

1. **Không có seam thật.** Port đủ 38 method nhưng UI vẫn deep-import mock (31 chỗ/17 file) và **không có live adapter**. Hệ quả: mỗi lần "nối DB" là sửa UI, không phải cấu hình.
2. **Hai nguồn sự thật.** Tồn kho (trigger vs service), KYC (2 cột), trạng thái "mới nhất" của workshop profile (2 định nghĩa), stage rule (client vs DB), nav (3 danh sách), status storefront (Home vs Explore).
3. **Im lặng thay vì báo lỗi.** RLS trả 0 hàng ⇒ UI hiển thị "thành công"/"trống" thay vì "bị chặn". Gặp ở delete designer, `/designer` list, storefront rỗng, admin 42501.
4. **Gate chỉ ở client.** Publish-readiness và print-file gate nằm ở `publishGuard.ts:14-20`, `orderStatus.ts:7-8` — bypass được bằng PostgREST (đã ghi nhận BLOCKED_RUNTIME).
5. **Mock là "sản phẩm khác".** Mock cho designer tự publish, mock có QC/tracking mà live không có, mock dùng 6 status còn live 8 nấc. Demo đẹp nhưng không dự báo được hành vi live.

## 6. Trả lời câu hỏi chiến lược: mock trước rồi nối DB?

**Có, nhưng phải làm đúng thứ tự.** Mock hiện tại đủ để demo, không đủ để làm "hợp đồng" cho DB:

- ✅ Được: dùng mock để hoàn thiện UI/UX 4 vai trò, miễn là **mọi UI đi qua `MarketplacePort`** và mock **được đánh dấu DEMO**.
- ❌ Không được: dùng mock làm chuẩn nghiệp vụ cho tiền/tồn kho/trạng thái — vì mock đang lệch live ở đúng những chỗ nguy hiểm (designer publish, QC, stock).
- ⚠️ Bắt buộc sửa trước khi nối DB: **W-01, W-02/W-06, W-04, W-14** (dữ liệu), **D-01, D-02, A-02, P-01** (trung thực UI), **D-03, A-01, S-03** (seam).

## 7. Đề xuất chia đợt

| Đợt | Nội dung | Vì sao trước |
|---|---|---|
| **W0** | Ratchet chặn deep-import + sửa P0 dữ liệu (W-01, S-01) | Không có ratchet thì mọi task sau lại sinh thêm nợ seam |
| **W1** | Mock parity: reviews qua port (S-03), admin gating (A-01), workshop tab (W-10 mock), designer port mutations (D-03) | Để demo 4 vai trò **offline thật** |
| **W2** | Data integrity: W-02/W-06, W-03/W-05, W-04, W-14 | Chặn sai dữ liệu trước khi có người dùng thật |
| **W3** | UI honesty: D-01, D-02, A-02, P-01, S-02 + states | Rẻ, giảm mất niềm tin |
| **D** | Live adapter + nối DB thật | Chỉ mở khi W0–W3 xanh |

## 8. Test coverage — lỗ hổng lớn nhất

670 test nhưng **gần như toàn bộ là pure function**. Không có:
- Test nào cho `src/backend/services/workshop/**` (14 module) — nơi có P0.
- Test render/DOM nào (không có `@testing-library`, không có `react-dom/server`).
- Test tương tác trigger DB ↔ service (đúng chỗ sinh W-01).
- Test contract "UI chỉ dùng port".
- Test ma trận gate `/lab` và `Suspended`.

⇒ Đề xuất trong plan: mọi task phải kèm test, và thêm 1 gate grep-based cho seam.
