<!-- doc-meta: status=draft; verified=2026-12-14; owner=lead -->
# Kế hoạch chia việc cho agent: đóng nợ trước release

**Mục tiêu:** đưa Laytr1x từ "demo được" lên "bán được", chạy nhiều agent song song mà không giẫm file nhau.

**Cơ sở:** QC 2026-12-07, PO review và role review 2026-12-14, đã đối chiếu lại với code ngày 2026-12-14. Mỗi task ghi mức kiểm:

- **[code]** đã xác nhận trong code hiện tại.
- **[QC]** lấy từ báo cáo, chưa kiểm lại. Agent phải tái hiện trước khi sửa; không tái hiện được thì đóng task và ghi lý do.

**Cỡ:** S ≤ nửa ngày, M ≈ 1 ngày, L ≥ 2 ngày (ước lượng, chưa đo).

## Tiến độ (2026-12-14)

**Đợt 1 đã code xong** trên nhánh `release/wave-1` (chưa push): DB-1, DB-2, WS-1, WS-2, AD-1, COM-1, COM-2, DS-1, DS-2, PF-1, PF-2. 764 unit test đạt.

- SQL của DB-1 và DB-2 **đã áp lên DB thật** và đã thử bằng tài khoản mẫu (designer bị từ chối `42501`, xưởng tạm ngưng bị từ chối `42501`, người mua vẫn nhận tệp).
- Phát hiện thêm, chưa làm:
  - Admin xác nhận tiền (`orderService`, bước ghi `order_files`) lấy tệp đầu tiên theo `product_id`, không kiểm chủ. An toàn khi `digital_assets` không có dòng sai chủ (kiểm bằng `supabase/diagnostics/audit_digital_asset_owner.sql`).
  - `create_order_atomic` đổi mã trùng thành `VCUBE-…` (tên cũ), lệch với hướng dẫn chuyển khoản đã lưu.
  - Xưởng bị tạm ngưng vẫn đọc được đơn đã giao, gồm thông tin liên hệ của khách.
  - `vcube_products_designer_insert_pending` không kiểm vai.
  - `PricingConfigPanel` tắt cảnh báo "số mẫu" cả khi lưu thất bại.
  - Màn tải tệp của designer ghi "Tối đa 150 MB" nhưng chưa thấy chỗ chặn.

**Đợt 2 (một phần) đã code xong** và gộp vào `main` ngày 2026-12-15: UP-1, UP-2, UP-3, DB-3, DB-4, WEB-1 (bản dự thảo), COM-3, AD-3.

- SQL đợt 2 **đã áp lên DB thật** ngày 2026-12-15 và đã đi trọn bằng tài khoản mẫu: tải tệp in → đặt đơn → admin xác nhận tiền → xưởng tải đúng tệp; đơn khai giá 1đ bị từ chối; xác nhận lần hai không ghi trùng.
- Còn lại của đợt 2: COM-4, AD-2, DS-3.
- Lỗ hổng mới phát hiện, chưa làm:
  - Khách sửa được cả hàng yêu cầu thiết kế qua API: **đã vá và áp lên DB thật 2026-12-15** (`.loop/apply-wave3.sql`, thử bằng tài khoản mẫu 8/8 đạt).
  - Luật "không tự đổi vai, không gỡ admin cuối" mới chỉ chặn ở giao diện.
  - Giá sàn không áp cho dòng báo giá tệp tải lên (không có giá phía server); màn admin đã cảnh báo đối chiếu trước khi xác nhận tiền.
  - Tệp đã tải lên nhưng không thành đơn chưa được dọn.
  - `docs/database/*` và số đếm trong `AGENTS.md` chưa cập nhật.
- **Quét UI 2026-12-15** (khách, người mua, thiết kế, xưởng, admin). Đã sửa: khung giá ghim đè khung cấu hình (trang sản phẩm, trang tuỳ biến); bảng hàng đợi xưởng cắt cột thao tác (dưới 1280px dùng thẻ); câu CTA ở Kho mẫu bị cắt trên di động; nút chat đè lên ngăn menu.
  - Khung 3D của sản phẩm (2026-12-15): dựng từ tệp thật, chỉ cho chủ tệp, người đã mua và admin; người khác chỉ thấy ảnh. Không còn mô hình minh hoạ ở khung xem sản phẩm; nội dung khắc không được vẽ lên khung.
  - Còn hở: trang admin lộ tên bảng/cột DB (Nhà thiết kế, Khách hàng).

## 1. Việc của chủ sở hữu (agent không làm thay được)

| ID | Quyết định / việc | Chặn task | Đề xuất |
|---|---|---|---|
| O1 | Commit các thay đổi đang treo, và cho phép agent commit cục bộ trên nhánh riêng (không push) | Chạy song song bằng worktree | Cho phép. AGENTS.md hiện cấm agent commit |
| O2 | Luật giá in: (a) giá sàn, (b) server tính lại đầy đủ | DB-3 | (a) trước, (b) sau |
| O3 | Công thức VAT: 8% × (hàng + ship − giảm) hay 8% × hàng | DB-3 nếu chọn (b), DB-4 | Giữ công thức app đang dùng |
| O4 | Nhập tài khoản nhận tiền ở trang quản trị | Thu tiền thật | Làm ngay, không cần code |
| O5 | Nội dung Điều khoản và Chính sách bảo mật | WEB-1 | Agent dựng trang, chủ sở hữu duyệt chữ |
| O6 | Tài khoản SMTP | PF-4 | |
| O7 | Duyệt upload tệp in: bucket `print-files`, khách phải đăng nhập khi tải tệp | UP-1 đến UP-3 | Duyệt V1a theo `docs/po/V1-PRIVATE-PRINT-FILES.md` |
| O8 | Xác nhận nội dung viết cứng: hai địa chỉ xưởng, "giao toàn quốc", "bảo mật chuẩn NDA" | WEB-1 | Bỏ câu nào không chứng minh được |
| O9 | Đổi các khoá đã lộ (`sb_secret_…`, access token); đổi mật khẩu nào còn trùng mật khẩu mặc định ghi trong `docs/plans/10-modernization-plan.md` | Release | Làm trước release |

## 2. Luật chung cho mọi agent

1. Đọc `AGENTS.md`; có UI thì đọc thêm `docs/design/taste-contract.md`. Tìm code bằng `graphify query` trước khi grep.
2. **Chỉ sửa file trong làn của mình** (bảng mục 3). Cần file của làn khác thì dừng và báo Lead.
3. **Chỉ làn DB sửa `supabase/**`.** Không agent nào áp SQL lên DB đang chạy hay ghi dữ liệu vào đó; Lead áp sau khi chủ sở hữu duyệt từng lần.
4. Sửa lỗi thì viết test thất bại trước. File đang quá 800 dòng không được dài thêm.
5. Không thêm dependency, không tạo file migration mới, không push.
6. Xong task: `npm run lint`, `npm run test:unit`, `npm run build`, `npm run check`; kiểm màn đã đổi ở 390 và 1440 px.
7. Báo cáo: file đã sửa, kết quả từng gate, điều **chưa** kiểm, việc phát hiện thêm.

## 3. Làn và quyền sở hữu file

| Làn | Agent gợi ý (`.opencode/agent/`) | Được sửa |
|---|---|---|
| DB | `vcube-money` + `vcube-security` | `supabase/**`, `scripts/gen-apply-all.mjs`, test SQL |
| Commerce | `vcube-commerce` | `CheckoutView`, `views/Cart*`, `useCartStore`, `orderService`, `orderGateway`, `orderMoney`, `MyOrdersView` |
| Designer | `vcube-designer` | `components/designer/**`, `views/Designer*`, `designerService`, `useDesignerAdminStore` |
| Xưởng | `vcube-workshop` | `components/workshop/**`, `components/onboarding/**`, `services/workshop/**`, `LabRoute` |
| Admin | `vcube-admin-ux` | `components/admin/**`, `useSiteSettings` |
| Web công khai | `vcube-po` | `HomeView`, `ExploreView`, `ProductDetailView`, `PersonalizeView`, `RegisterView`, trang mới, `AppRoutes` |
| Nền tảng | `task-implementer` | viewer 3D, `settingsService`, `AuthContext`, `LoginView` |
| QA | `vcube-qa` | `tests/**`, các checker trong `scripts/`, `.github/**` |

File dùng chung `src/backend/supabase/database.ts`, `src/types/index.ts`, `AppRoutes`: mỗi đợt chỉ một task được sửa, ghi ở cột "File chính".

## 4. Task

### Đợt 1: chặn phát hành (chạy song song được 5 agent)

| ID | Task | Mức | File chính | Xong khi | Cỡ |
|---|---|---|---|---|---|
| DB-1 | Designer gắn được tệp vào sản phẩm không phải của mình, người mua sản phẩm sàn có thể nhận tệp đó | [code] | `20261010_harden_rls.sql` (policy `digital_assets`), `20261114_w21_containment.sql` (`finalize_digital_delivery`) | Designer chỉ ghi được asset cho sản phẩm có `designer_id` là mình; dòng đơn không có designer chỉ nhận asset của admin; có test âm; đã rà asset đang sai chủ | M |
| DB-2 | Xưởng `Suspended` vẫn nhận việc và đẩy nấc (phần chặn ở DB) | [code] phía client, [QC] phía DB | trigger `orders`, RLS xưởng | Xưởng không `Verified` cập nhật đơn bị từ chối `42501` | S |
| WS-1 | `/lab` chặn xưởng `Suspended` | [code] | `LabRoute.tsx` | Thấy màn "tài khoản tạm ngưng", không vào được hàng đợi | S |
| WS-2 | Nộp lại onboarding nhân bản máy và vật liệu | [code] gọi lưu không kèm id | `WorkshopOnboardingWizard.tsx`, `services/workshop/{machines,materials}.ts` | Nộp hai lần vẫn đúng số hàng | M |
| AD-1 | Lưu công thức giá thất bại nhưng màn vẫn hiện số mới | [code] | `useSiteSettings.ts` | DB từ chối thì trả về số cũ, có test | S |
| COM-1 | Đặt được đơn khi VAT đang tải hoặc lỗi | [code] không thấy chặn nút | `CheckoutView.tsx` | Nút khoá tới khi có tỉ lệ hoặc biết chắc không tính VAT | S |
| COM-2 | Mã đơn chỉ 4 chữ số ngẫu nhiên, dễ trùng | [code] | `CheckoutView.tsx` (làm sau COM-1, cùng agent) | Mã dài hơn hoặc thử lại khi trùng; đơn cũ vẫn tra được | S |
| DS-1 | Xoá sản phẩm báo thành công dù RLS xoá 0 dòng | [code] | `database.ts` (`deleteProduct`) | 0 dòng thì báo lỗi rõ | S |
| DS-2 | Duyệt KYC xong designer vẫn "Pending" | [code] chỉ ghi `kyc_status` | `useDesignerAdminStore.ts`, `components/admin/groups/Group2DesignersPanel.tsx` | Admin duyệt thì `verified_status` đổi theo (làm sau DS-1) | M |
| PF-1 | Máy không có WebGL thì viewer làm sập trang | [code] | `ThreeModelViewer.tsx`, `useModelViewerScene.ts`, `PersonalizeModelViewer3D.tsx` | Hiện khung "không xem được 3D", trang vẫn dùng được | S |
| PF-2 | Nhãn ghi tối đa 150 MB nhưng không chặn | [QC] | `components/tool3d/**` | Tệp quá cỡ bị từ chối trước khi đọc | S |

### Đợt 2: hoàn thiện đường bán hàng

| ID | Task | Mức | Phụ thuộc | Xong khi | Cỡ |
|---|---|---|---|---|---|
| UP-1 | Bucket `print-files` và policy | [code] chưa áp | O7, sau DB-1 | Test âm cho người lạ và xưởng không được giao | M |
| UP-2 | Khách tải tệp khi báo giá, đơn lưu tham chiếu | [code] không có lệnh upload | UP-1 | Đơn có `printFile` trỏ tới tệp thật; lỗi upload thì không cho vào giỏ | L |
| UP-3 | Xưởng tải tệp khách; cổng in mở khi đã xác minh | [code] đang chặn | UP-2 | Đi trọn: khách tải tệp → xưởng được giao tải về → vào nấc in | M |
| DB-3 | Server kiểm giá in và tổng đơn (C-01) | [code] chưa làm | O2, O3, sau UP-1 | Đơn 1 đồng bị từ chối, đơn có khắc/giảm số lượng vẫn qua | L |
| DB-4 | Confirm thanh toán trong một transaction (còn kẹt nếu chết giữa chừng, hai admin confirm cùng lúc) | [code] ghi ở plan W0 | sau DB-3 | Một RPC duy nhất, gọi hai lần ra một kết quả | L |
| WEB-1 | Trang Điều khoản, Bảo mật; bỏ câu quảng cáo không chứng minh được | [code] không có route | O5, O8 | Đăng ký và checkout trỏ tới trang thật; chạy `gen-routes-doc.mjs` | M |
| COM-3 | Khách xem phản hồi và báo giá của yêu cầu thiết kế | [QC] | | Khách thấy tin nhắn và giá designer gửi | M |
| COM-4 | Khách tự huỷ đơn chưa trả tiền | [QC] | task DB đi kèm, xếp sau DB-4 | Huỷ được khi `unpaid` và chưa sản xuất | M |
| AD-2 | Ghi nhận đã trả tiền designer và xưởng (màn "Đối soát") | [code] "sắp có" | bảng và policy do làn DB làm trước | Admin đánh dấu đã trả, người nhận xem được lịch sử | L |
| AD-3 | Đổi vai tài khoản (đã có nâng lên designer, chưa có lên xưởng) | [code] | | Admin đổi vai từ giao diện, có nhật ký | M |
| DS-3 | Designer thấy tỉ lệ hoa hồng, doanh số; bỏ danh sách chi trả cứng | [QC] | AD-2 cho phần lịch sử | Số lấy từ DB, không có dữ liệu giả | M |

### Đợt 3: độ tin cậy và trải nghiệm

| ID | Task | Mức | Xong khi | Cỡ |
|---|---|---|---|---|
| QA-1 | Test tích hợp trên DB trắng dựng từ migration (tiền, tồn kho, quyền tệp) | [QC] chưa có | Chạy một lệnh, không chạm DB thật | L |
| QA-2 | Smoke test trình duyệt cho 4 vai, 390 và 1440 px | [code] mới có script tạm | Kịch bản nằm trong `tests/`, dùng playwright cài ngoài repo | M |
| WS-3 | Admin hoàn tất đơn thì kho không trừ (W-06) | [QC] | Trừ kho một lần, bất kể ai hoàn tất (cần làn DB) | M |
| WS-4 | Trạng thái máy lệch enum, máy bận thả bằng một cú bấm, sửa tồn không sinh phiếu kho | [QC] | Mỗi lỗi có test | M |
| AD-4 | Màn "Trạm Xưởng" hiện 0 trạm dù có xưởng đã duyệt | [code] quan sát trên trình duyệt | Một nguồn dữ liệu xưởng | M |
| AD-5 | Bỏ thuật ngữ kỹ thuật còn lại ở màn admin | [code] | Không còn tên bảng, tên cột trên giao diện | S |
| WEB-2 | Lọc giá bỏ qua giá bản số; tìm kiếm trang chủ khác `/explore` | [QC] | Một hàm lọc dùng chung | M |
| WEB-3 | `/personalize` tự chọn mẫu đầu tiên; sản phẩm chưa đăng báo "không tìm thấy" | [QC] | Người dùng chọn được mẫu; thông báo đúng lý do | M |
| PF-3 | Cấu hình cũ sau khi mất mạng mà không báo | [QC] | Có cảnh báo và tự nối lại | S |
| PF-4 | Quên mật khẩu, email trạng thái đơn | O6 | Nhận được thư trên tài khoản thử | L |

### Đợt 4: nợ kỹ thuật (không chặn release)

| ID | Task | Xong khi | Cỡ |
|---|---|---|---|
| T-1 | Gỡ 31 deep-import `marketplace/mock/*` | Allowlist về 0; chia nhiều task theo làn | L |
| T-2 | Tách các file trên 800 dòng (`ExploreView`, `ProductDetailView`, `WorkshopOnboardingWizard`, `HomeView`, `Group5ProductionPanel`, `Group3CustomersPanel`) | Mỗi file một task, không đổi hành vi, chạy sau các task sửa cùng file | L |
| T-3 | Phân trang danh sách đơn và nhật ký | Không tải toàn bộ bảng | M |
| T-4 | Cập nhật `AGENTS.md`, `docs/database/*`, `docs/security/*` | Số đo khớp code | S |

## 5. Thứ tự chạy

```
O1 ─► Đợt 1:  DB-1 → DB-2 │ WS-1, WS-2 │ COM-1 → COM-2 │ DS-1 → DS-2 │ AD-1, PF-1, PF-2
              └─ Lead gộp, chạy gate, áp SQL (chủ sở hữu duyệt)
      Đợt 2:  UP-1 → UP-2 → UP-3 │ DB-3 → DB-4 │ WEB-1 │ COM-3 │ AD-3
              sau đó: COM-4, AD-2 → DS-3
      Đợt 3 và 4: xen kẽ khi làn rảnh
```

- Đợt 1 dùng tối đa 5 agent: DB, Xưởng, Commerce, Designer, và một agent cho AD-1, PF-1, PF-2. DS-1 là task duy nhất của đợt sửa `database.ts`.
- `UP-2` và `COM-*` cùng sửa `CheckoutView`: chung một agent, làm lần lượt.
- Sau mỗi task: một agent review độc lập (`task-reviewer`) trước khi Lead gộp. Task DB thêm `vcube-security`.
- Nếu O1 không được duyệt: chạy tuần tự trong một working tree, mỗi lần một làn.

## 6. Mẫu lệnh giao việc

```
Đọc AGENTS.md và docs/superpowers/plans/2026-12-14-parallel-agent-tasks.md (mục 2, 3).
Làm task <ID>. Chỉ sửa file thuộc làn <tên làn>.
Task ghi [QC]: tái hiện trước, không tái hiện được thì dừng và báo.
Viết test thất bại trước khi sửa. Không push, không ghi DB đang chạy.
Báo cáo: file đã sửa, kết quả lint/test/build/check, điều chưa kiểm.
```

## 7. Định nghĩa "sẵn sàng phát hành"

1. Đợt 1 và UP-1 đến UP-3, DB-3, WEB-1 đã xong.
2. O4 và O9 đã làm.
3. Một đơn thật đi trọn: đặt → chuyển khoản → xác nhận → sản xuất → giao → khách nhận; một đơn tệp số tải được.
4. Gỡ dữ liệu mẫu: `node scripts/demo-data.mjs --remove`.
