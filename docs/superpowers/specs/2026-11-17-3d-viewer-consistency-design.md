<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# Thiết kế — Đồng bộ UI/UX & tính năng các bề mặt 3D review

- **Ngày:** 2026-11-17
- **Trạng thái:** DRAFT — chờ owner duyệt
- **Phạm vi:** UI/UX + hành vi viewer 3D; không đổi DB/RLS/pricing.

## 1. Vì sao

Các màn 3D đang có 2 engine và 2 kiểu chrome:

| Bề mặt | Engine | Chrome hiện tại |
|---|---|---|
| `/quote` | `ModelViewer3D` | toolbar riêng trong `ModelViewerChrome` |
| PDP, Quick view, Designer preview | `ThreeModelViewer` | `UnifiedCadToolbar` |
| `/personalize` | `PersonalizeModelViewer3D` | `UnifiedCadToolbar` |

Hệ quả người dùng thấy:

- Cùng một hành động nhưng nút khác vị trí/icon/ARIA giữa `/quote` và các màn còn lại.
- PDP có nút “Lưới khung” ngoài toolbar; Service showcase có nút wireframe/xoay ngoài toolbar ⇒ 2 bộ điều khiển trùng chức năng.
- Fullscreen chỉ có ở `/quote`, `/personalize` và ở cấp modal Quick view — không phải ở khung 3D.
- Phối cảnh/trực giao, chụp PNG, cắt lớp chỉ có ở một số màn.

Mục tiêu: **một ngôn ngữ điều khiển duy nhất** cho mọi bề mặt review, tính năng đặt cùng chỗ và hoạt động cùng cách; phần cần dữ liệu CAD thật thì hiện nhưng khoá kèm lý do thay vì biến mất.

## 2. Mục tiêu / không mục tiêu

**Mục tiêu**

- Một component toolbar/HUD dùng chung; cùng thứ tự, icon, nhãn ARIA, kích thước chạm.
- Đủ bộ điều khiển chung ở mọi bề mặt review: 4 góc nhìn, xoay, wireframe, reset, fullscreen, phối cảnh/trực giao, chụp PNG, cắt lớp.
- Bỏ toàn bộ nút trùng chức năng bên ngoài viewer (PDP, Service showcase, Quick view).
- Nút cần CAD thật (thước cặp, khung bao, plate, defect/compare, auto-fit/scale) nằm trong menu “Công cụ CAD”, khoá + nêu lý do ở mô hình proxy; `/quote` bật đầy đủ.
- Giữ 2 engine (proxy nhẹ / CAD thật); không thêm dependency.

**Không mục tiêu**

- Không hợp nhất engine, không đổi scene/ánh sáng/geometry.
- Không thêm đo kích thước giả trên mô hình proxy.
- Không đổi luồng mua/báo giá/pricing.
- Không làm mới Home hero thành màn review.

**Chống mục tiêu**

- Không để hai nút cùng chức năng trên một màn.
- Không hiện số đo/kích thước/thời gian in như thật khi chưa có dữ liệu.
- Không làm toolbar tràn ngang hoặc che mô hình ở 390px.

## 3. Bề mặt & ma trận tính năng

**Review surfaces (đồng bộ đầy đủ):** PDP, Quick view, `/quote`, `/personalize`, Designer upload preview, Designer models preview, Asset Library preview (`AssetLibraryView`).

**Ambient (không phải review):** Home hero, Service showcase — chỉ giữ xoay tự động + chọn màu; **bỏ** toolbar CAD và các nút wireframe/xoay rời.

| Tính năng | `/quote` (CAD thật) | Proxy review | Ambient |
|---|---|---|---|
| 4 góc nhìn, xoay, wireframe, reset | ✅ | ✅ | auto-rotate |
| Fullscreen khung 3D | ✅ | ✅ | — |
| Phối cảnh / trực giao | ✅ | ✅ | — |
| Chụp PNG | ✅ | ✅ | — |
| Cắt lớp | ✅ (số lớp thật) | ✅ (nhãn “mô phỏng”) | — |
| Thước cặp | ✅ | khoá + lý do | — |
| Khung bao | ✅ | khoá + lý do | — |
| Plate / bàn in | ✅ | khoá + lý do | — |
| Auto-fit / scale-to-fit | ✅ | khoá + lý do | — |
| Defect / compare | ✅ panel phân tích `/quote` | không có (proxy) | — |

> Defect/compare là **chức năng phân tích**, không phải nút toolbar: giữ nguyên trong
> `Tool3DAnalysisPanel`, không đưa vào menu CAD để tránh 2 điều khiển trùng.

Lý do khoá dùng chung: “Cần tệp CAD thật để đo/kiểm tra — mô hình này chỉ là minh hoạ.”

## 4. Thiết kế component

### 4.1 `UnifiedCadToolbar` → toolbar duy nhất

Giữ tên file/component hiện có, mở rộng props:

- `capabilities`: `{ fullscreen, orthographic, capture, slicer, measure, boundingBox, plates, defects, fit }`.
- `disabledReasons`: map lý do cho từng capability.
- `active`/`onAction` cho từng hành động.
- `variant`: `review` (mặc định) | `ambient` (chỉ auto-rotate).

Bố cục:

- Nhóm chính (phải trên): 4 góc (ẩn `<sm`), ortho, xoay, wireframe, reset, fullscreen.
- Nút “Công cụ CAD” mở popover: thước cặp, khung bao, plate/bàn in, auto-fit/scale, chụp PNG, bật/tắt cắt lớp.
- Defect/compare **không** nằm trong menu (giữ ở panel phân tích `/quote`).
- Popover: `role="dialog"` nhỏ, Esc đóng, focus trả về nút mở; ở 390 là sheet rộng gần full.
- Nút khoá dùng `aria-disabled="true"` + dòng lý do hiển thị trong menu (không chỉ tooltip), không thực thi.
- Cùng bộ ARIA cho mọi màn: “Bật/dừng xoay 360°”, “Chuyển khung dây/đặc”, “Đặt lại góc nhìn”, “Mở/thoát toàn màn hình khung 3D”, “Chuyển phối cảnh/trực giao”.

### 4.2 Fullscreen dùng chung

- Tổng quát hoá `useModelViewerFullscreen` thành hook dùng cho cả 3 viewer: native Fullscreen API, fallback CSS fixed, Esc, body scroll lock, đồng bộ `fullscreenchange`.
- Quick view: **bỏ nút fullscreen cấp modal**; fullscreen thuộc khung 3D. Modal vẫn đóng bằng nút đóng.
- Esc ưu tiên fullscreen: listener capture-phase thoát fullscreen và chặn sự kiện; khi không còn fullscreen, Esc mới đóng modal/popover.
- PDP/Designer/Quick view lần đầu có fullscreen thật.

### 4.3 Hai engine, một chrome

- `ModelViewerChrome`: thay block toolbar tự viết bằng `UnifiedCadToolbar`; giữ HUD tên/FPS, drag-drop, WebGL recovery, caliper overlay, thanh scale/bed (engine-specific).
- `ThreeModelViewer`: thêm ortho camera, fullscreen, capture PNG; dùng chung hook fullscreen; giữ slicer clipping nhưng đổi nhãn proxy.
- `PersonalizeModelViewer3D`: dùng chung hook fullscreen; bỏ state `xray` không có UI; **thêm capture PNG + clipping plane cho cắt lớp**; khi cắt lớp bật thì ẩn dock “Tách nắp” (2 dock không chồng nhau ở 390), tắt thì hiện lại.
- HUD chip thống nhất: **viewer tự render**, trái trên, `bg-surface/90`, chữ mono. Pages truyền `displayName`; proxy ghi “MÔ HÌNH MINH HOẠ” + tên sản phẩm/nhãn, CAD thật ghi tên tệp. Bỏ chip ngoài ở PDP (“WebGL 360°”) và nhãn nổi ở Home/showcase.
- Slicer là **toggle trong menu CAD**, không phải thanh luôn hiện. Bật ⇒ thanh cắt lớp dưới; `/quote` giữ số lớp thật, proxy ghi “Cắt lớp mô phỏng” (không mm).

### 4.4 Bỏ điều khiển trùng

- PDP: bỏ nút “Lưới khung” ngoài; wireframe do toolbar quản lý. Giữ segmented “Khung 3D / Thư viện ảnh”. Bỏ chip “WebGL 360°” ngoài (viewer tự render HUD).
- Service showcase: bỏ cụm wireframe/xoay ngoài và nhãn nổi; ambient không toolbar.
- Quick view: bỏ fullscreen modal-level.
- `/quote`: không đổi panel phân tích; plate/auto-fit/capture chuyển vào menu CAD dùng chung, bỏ nút trùng trong chrome.
- Asset Library: dùng review variant (đủ bộ điều khiển cơ bản), không thêm toolbar riêng.

## 5. Trung thực dữ liệu

- Proxy: không báo số đo, không “Lớp in 0,16 mm”; nhãn “Cắt lớp mô phỏng”.
- Nút CAD bị khoá kèm lý do; không tạo số 0 giả.
- Capture PNG chỉ chụp đúng những gì đang render; tên file không hàm ý CAD gốc.
- Giữ disclosure hiện có trên PDP/Personalize/Quick view.

## 6. Responsive & a11y

- 390: nút chính 44×44; 4 góc ẩn; menu CAD thành sheet; không tràn ngang.
- 768/1024/1440: toolbar một hàng, góc nhìn hiện từ `sm`.
- Keyboard: tab tới mọi nút; Esc đóng popover/fullscreen; focus trả đúng chỗ.
- `aria-pressed` cho toggle; `aria-label` VI thống nhất; `motion-reduce` cho auto-rotate.

## 7. File dự kiến

- `src/frontend/components/tool3d/UnifiedCadToolbar.tsx` (mở rộng)
- `src/frontend/components/tool3d/useModelViewerFullscreen.ts` (tổng quát hoá)
- `src/frontend/components/tool3d/ModelViewerChrome.tsx`
- `src/frontend/components/tool3d/ModelViewer3D.tsx`
- `src/frontend/components/ThreeModelViewer.tsx`
- `src/frontend/components/personalize/PersonalizeModelViewer3D.tsx`
- `src/frontend/views/ProductDetailView.tsx`
- `src/frontend/views/AssetLibraryView.tsx` (preview review variant)
- `src/frontend/components/CadQuickViewModal.tsx`
- `src/frontend/components/services/ServiceShowcaseSection.tsx`
- `src/frontend/views/HomeView.tsx` (ambient)
- `src/frontend/components/designer/DesignerUploadForm.tsx`, `DesignerModelsManagerTab.tsx` (chỉ truyền capability/không đổi logic)
- `tests/unit/viewerToolbar.test.ts` (mới)
- QA browser 390/768/1440

## 8. Kiểm thử & acceptance

- Unit: ma trận capability → nút enabled/disabled + lý do; ARIA/label; ambient chỉ auto-rotate.
- Browser từng bề mặt: cùng bộ nút chính; toggle hoạt động; fullscreen vào/ra; menu CAD proxy khoá + lý do, `/quote` bật; không còn nút trùng; 0 `pageerror`, 0 tràn ngang.
- Regression: PDP view tabs, Quick view đóng/Esc, Personalize tách nắp, `/quote` đo/cắt lớp/plate vẫn chạy.
- Gate: `npm run lint`, `npm run build`, `npm run test:unit`, `npm run check`; `guard-max-lines`; không thêm dependency.

## 9. Rủi ro

- Fullscreen API khác nhau trong iframe/headless → giữ fallback CSS như hiện tại.
- Ortho camera phải xử lý resize/zoom đúng; test kỹ ở 390/1440.
- `ModelViewer3D` sát trần dòng (869/800+20) → thay toolbar phải làm giảm hoặc không tăng dòng.
- Bỏ toolbar ở Home/showcase giảm tương tác; chấp nhận vì đây là bề mặt trang trí.
- Hai engine vẫn có thể trôi về sau; chặn bằng shared toolbar + test capability.
- Chưa có pinch-zoom trên mobile; ngoài phạm vi.

## 10. Quyết định chốt theo hướng A

1. Home hero + Service showcase **không** thuộc parity review; chỉ bỏ nút trùng, giữ auto-rotate/chọn màu.
2. Nút CAD trên proxy **hiện nhưng khoá** (không ẩn) để người dùng thấy cùng bộ tính năng.
3. Quick view bỏ fullscreen cấp modal, dùng fullscreen khung 3D.
4. `/personalize` có đủ capture + cắt lớp (engine riêng được bổ sung clipping/capture), không còn ngoại lệ trong ma trận.
5. Defect/compare ở lại panel phân tích `/quote`; không vào menu CAD.
6. Plate, auto-fit, scale, capture chuyển vào menu CAD dùng chung; bỏ nút trùng trong `ModelViewerChrome`.
7. Slicer là toggle trong menu CAD, thanh dưới chỉ hiện khi bật; Personalize ẩn dock “Tách nắp” khi đang cắt lớp.
8. Asset Library preview thuộc review variant.
9. Viewer tự render HUD chip; pages truyền `displayName` và bỏ chip ngoài.
10. Esc: fullscreen thoát trước (capture-phase), modal/popover chỉ nhận khi không còn fullscreen.

## 11. Chờ owner duyệt

Owner duyệt design này để chuyển sang bước lập plan thi công (writing-plans). Nếu muốn đổi điểm nào trong §10, nói trước khi plan.

