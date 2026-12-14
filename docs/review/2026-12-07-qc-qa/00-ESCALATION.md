<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# VCUBE — Báo cáo trình cấp trên: kết quả QC/QA & đề nghị ban hành kế hoạch triển khai

- **Từ:** QC/QA team (6 vùng) + Lead
- **Ngày:** 2026-12-07 · **Baseline:** commit `4d86a17` · **Phạm vi:** toàn bộ luồng người dùng 4 vai trò
- **Tài liệu kèm:** [báo cáo QC tổng hợp](00-QC-REPORT.md) · 6 báo cáo vùng (`01`–`06`) · [audit docs-code](07-docs-code-audit.md)

> **Cập nhật 2026-12-14:** văn bản giữ nguyên trạng thái tại 2026-12-07. Các việc sửa tài liệu ở §7 đã xử lý trong đợt docs sync 2026-12-14 (AGENTS.md: 670 test, 32 route, 14 storage policy, line-count hiện hành). Số hiện hành: **16 migration · 33 bảng · 2 view · 97 policy bảng · 14 policy storage · 32 route · 670 test**. Index: [`docs/review/README.md`](../README.md).

---

## 1. Tóm tắt trong 5 dòng

1. Hệ thống **chạy được**: dev server 200, lint PASS, build PASS, **670/670 unit test pass**.
2. Nhưng **chưa dùng được để demo thật**: storefront live **rỗng hoàn toàn** (10 sản phẩm đều chưa publish).
3. Có **5 lỗi P0** và **20 lỗi P1**. Nghiêm trọng nhất là **tiền**: giá kênh in và `total_amount` do client khai, server không kiểm soát; retry tạo đơn thứ hai; confirm 2 pha có thể làm đơn kẹt vĩnh viễn. Cộng thêm tồn kho trừ 2 lần.
4. **May mắn có thời điểm:** live DB có **0 giao dịch thanh toán, 0 hoàn tiền, 0 tệp đã cấp** ⇒ luồng tiền *chưa từng chạy thật*. Không có dữ liệu nào đã bị hỏng; đây là lúc sửa rẻ nhất.
5. **Đề nghị:** ban hành kế hoạch 4 đợt (W0→W3) để khoá tiền/tồn kho + hoàn thiện mock **trước khi** nối DB thật. Không nối DB ngay.

## 2. Số liệu quyết định

| Chỉ số | Giá trị | Ý nghĩa |
|---|---|---|
| Defect phát hiện | **72** (6/6 vùng đã review) | Trong đó **5 P0, 20 P1**, 30 P2, 17 P3 |
| Tiền đã thu/hoàn trên live | **0 giao dịch, 0 hoàn tiền, 0 tệp cấp** | Luồng tiền chưa từng chạy ⇒ chưa có thiệt hại, nhưng cũng **chưa được chứng minh** |
| Unit test | 670 pass / 0 fail / **207 suite** | Nhưng **0 test** cho tầng workshop (nơi có P0) và **0 render test** |
| Lớp mock | **38/38 API** implement, 14 module, 5.193 dòng, 0 stub | Nền mock đã xong |
| UI đi vòng qua mock | **31 deep-import / 17 file** | Đây là nợ chính chặn "nối DB" |
| Section admin dùng được mock | **6/16** | Demo admin sẽ gọi vào DB thật |
| Sản phẩm hiển thị cho khách | **0/10** | Storefront live chết |

## 3. Rủi ro xếp theo mức thiệt hại (nếu không sửa)

| # | Rủi ro | Thiệt hại nếu xảy ra | Trạng thái |
|---|---|---|---|
| R1 | **Giá kênh in do client khai** (C-01): đơn in 1 đồng vẫn hợp lệ, ghi sổ và hoàn tiền theo số đó | Thất thoát tiền trực tiếp, sổ sách sai; anon key nằm trong bundle nên ai cũng gọi được PostgREST | **Tiềm ẩn** (chưa có đơn in nào) |
| R2 | **Confirm 2 pha không atomic** (C-03): chết giữa đường ⇒ đơn kẹt "đã xác nhận" nhưng chưa trả, không cấp tệp, không ai sửa được | Khách trả tiền nhưng không nhận hàng; hỗ trợ thủ công từng đơn | Tiềm ẩn |
| R3 | **Retry tạo đơn thứ hai** (C-02) | Thu tiền 2 lần / giao 2 lần; đối soát thủ công | Tiềm ẩn (idempotency NULL 6/6) |
| R4 | Tồn kho bị trừ 2 lần (W-01) | Sổ kho lệch ngay từ phiếu đầu tiên; đặt vật liệu sai | **Tiềm ẩn** (sổ kho còn 0 bản ghi) |
| R5 | Storefront rỗng (S-01) | Không ai mua được; demo với khách/đầu tư thất bại | **Đang xảy ra** |
| R6 | Designer xoá "thành công" nhưng không xoá (D-01) | Mất niềm tin, dữ liệu rác, designer tưởng đã xoá tài sản | Xảy ra sau khi publish |
| R7 | KYC duyệt xong vẫn "Pending" (D-02) | Designer không được coi là đã xác thực ⇒ chặn payout | Đang xảy ra |
| R8 | Xưởng bị `Suspended` vẫn nhận việc (W-04) | Đơn hàng vào tay đối tác bị đình chỉ; không ai chặn | Đang xảy ra |
| R9 | Nối DB khi UI còn đi vòng port (D-03, A-01) | Phải sửa lại UI lần nữa; tiến độ phase D không kiểm soát được | Chưa xảy ra |
| R10 | DB dựng mới từ 16 migration thiếu 2 policy (W-14) | Staging/prod mới sẽ 42501 khi xưởng lưu máy/vật liệu | Chưa xảy ra |

## 4. Trả lời câu hỏi chiến lược: "mock trước rồi nối DB?"

**Đồng ý về nguyên tắc, nhưng phải đổi định nghĩa "mock xong".**

- "Mock xong" **không phải** là "UI bấm được". Định nghĩa đúng: **mọi UI đi qua `MarketplacePort`, mock không gọi mạng, và mọi trạng thái/tiền/trạng thái nghiệp vụ của mock trùng khớp với luật DB.**
- Hiện mock đang **khác sản phẩm thật** ở 3 chỗ nguy hiểm: designer tự publish được, mock có QC/tracking mà live không có, mock 6 trạng thái job vs live 8 nấc MES. Nếu dùng mock làm chuẩn, phase D sẽ phải làm lại.
- Vì vậy thứ tự đúng: **chốt hợp đồng mock ↔ live → sửa lỗi dữ liệu DB → rồi mới thay adapter live.**

## 5. Đề nghị ban hành: 4 đợt, ưu tiên tuyệt đối theo thứ tự

| Đợt | Mục tiêu | Defect chính | Điều kiện ra |
|---|---|---|---|
| **W0 — Khoá tiền & tồn kho** | Server phải là nguồn sự thật cho giá và tiền; bật idempotency; confirm nguyên tử; sửa tồn kho; ratchet cấm deep-import mock | C-01, C-02, C-03, W-01, S-01 | Có test chứng minh đơn 1 đồng bị từ chối, retry chỉ tạo 1 đơn, Export 100 g/1000 g ⇒ 900 g |
| **W1 — Mock parity** | Mock offline thật cho 4 vai trò, mock money-faithful (VAT/ship/discount) | S-03, A-01, W-10, D-03, C-04 mock | Demo 4 vai trò **0 request Supabase**; tổng tiền mock = tổng tiền live |
| **W2 — Data integrity xưởng/designer** | Một nguồn sự thật cho trạng thái/xưởng/KYC | W-02, W-03, W-04, W-05, W-06, W-14, D-01, D-02 | Integration test trên DB trắng dựng từ migrations |
| **W3 — UI honesty & states** | Không báo sai, không crash, đủ trạng thái | A-02, P-01, S-02, C-06, C-07, + states | Test cho từng lỗi "báo thành công khi thất bại" |
| **D — Nối DB** | Live adapter + chuyển dữ liệu thật | — | Chỉ mở khi W0–W3 xanh |

## 6. Ba quyết định cần cấp trên phê duyệt

| # | Quyết định | Vì sao cần |
|---|---|---|
| **Q1** | **Chấp thuận lộ trình W0→W1→W2→W3, chưa nối DB trong giai đoạn này** | Nếu nối DB ngay, 6 defect P1 sẽ thành lỗi dữ liệu production |
| **Q2** | **Chọn cách có dữ liệu storefront**: (a) publish 1–3 sản phẩm thật qua admin, (b) seed dữ liệu demo có nhãn `[DEMO]`, (c) chỉ demo bằng mock | S-01 chặn toàn bộ luồng mua; đây là quyết định sản phẩm, không phải kỹ thuật |
| **Q3** | **Chuẩn hoá "đúng" lấy DB hay lấy mock làm chuẩn** ở 3 điểm lệch: designer được tự publish hay admin-only; job có bước QC hay không; 6 hay 8 trạng thái job | Không chốt thì phase D phải làm lại; hiện mock ≠ live |
| **Q4** | **Chốt công thức VAT**: 8% × (subtotal + ship) như app, hay 8% × subtotal như seed/DB? | Đang có **2 công thức** trong cùng hệ thống; mọi hoá đơn và hoàn tiền phụ thuộc câu trả lời này |

## 7. Việc kỹ thuật cần làm ngay, không cần chờ duyệt

- Rotate `SUPABASE_ACCESS_TOKEN` (PAT đã lộ trong phiên làm việc).
- Sửa `AGENTS.md`: "71 test" → **670 test**; routes 30→32; storage policy 11→**14**; 5 line-count lệch.
- Xoá 5 chuỗi `en:` chết ở `ExploreView.tsx:53-57` (vi phạm D0).

## 8. Cam kết chất lượng của kế hoạch kèm theo

Kế hoạch chi tiết được viết theo chuẩn `writing-plans`: mỗi task có **file cụ thể, interface, test viết trước (TDD), lệnh kiểm chứng và commit riêng**; mỗi task tự đứng được và review được độc lập. Không task nào chạm DB ngoài W2, và W2 có gate riêng.

> **Kết luận:** sản phẩm có nền tốt hơn vẻ ngoài của nó (mock đã xong, test 670 xanh, lint/build sạch), nhưng đang ở trạng thái **"demo được, bán chưa được"**. Đề nghị phê duyệt Q1–Q3 để ban hành kế hoạch.
