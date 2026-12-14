<!-- doc-meta: status=active; verified=2026-11-12; owner=lead; surface=ui-brief -->
# HALLMARK UI BRIEF — toàn bộ UI hiện có (đầu vào cho refactor)

> **Mục đích:** một bản mô tả đủ chi tiết để skill `hallmark` (hoặc bất kỳ designer/agent nào)
> đại tu UI/UX mà **không phá** route, wiring, token, dữ liệu và luật trung thực của VCUBE.
> **Đo từ source** ngày 2026-11-12, HEAD `bce9154`, working tree dirty (không commit).
> **Bằng chứng:** `FACT` = đọc file · `MOCK` = browser mock đã chạy trước đó · `NOT RUN` = chưa đo runtime.
>
> Đọc kèm: `docs/tasks/ui-redesign-v3/DESIGN-LANGUAGE.md` (hợp đồng thị giác v3, LOCKED),
> `docs/design/taste-contract.md` (override skill ⇄ repo), `docs/design/data-honesty.md`.
> Inventory thô theo bề mặt: 4 báo cáo đọc source (storefront / designer / lab / admin) đã hợp nhất ở đây.

---

## 0. Cách dùng với hallmark

| Bước | Lệnh / việc |
|---|---|
| Đã cài | `npx skills add nutlope/hallmark -g --agent opencode` → `~/.agents/skills/hallmark` (skill `hallmark`) |
| Gọi | `/hallmark redesign <file>` hoặc `/hallmark audit <file>`; build mới: `/hallmark <prompt>` |
| Chạy 1 bề mặt/lượt | Mỗi lượt = 1 route hoặc 1 khối; không giao cả console trong 1 prompt |
| Giữ wiring | `sloplint --before` ghi link/field/handler/heading; `--kept` phải PASS (không mất CTA/handler) |
| Kiểm tĩnh | node ~/.agents/skills/hallmark/scripts/sloplint.mjs &lt;file&gt; --render (cần puppeteer-core + Chrome cho --render) |

### Hai chế độ — phải chọn trước khi sửa

| Mode | Nghĩa | Hệ quả |
|---|---|---|
| **A. Redesign trong material v3** *(khuyến nghị)* | Giữ palette/typography/radius/shadow hiện tại; hallmark chỉ làm lại bố cục, hierarchy, mật độ, trạng thái | Không phải sửa `src/index.css`/`DESIGN-LANGUAGE.md`; gate contrast không đổi |
| **B. Material mới (hallmark theme)** | Đổi hẳn "chất liệu": palette, font pairing, surface, texture | **Phá v3 LOCKED** ⇒ phải cập nhật `src/index.css` `@theme`, `DESIGN-LANGUAGE.md` §1–§2, `scripts/check-contrast.mjs` + `scripts/check-contrast-combos.mjs`, `tokens.ts`; cần owner duyệt. **Không** tự đổi font (D4) trừ khi owner cho phép |

> Hallmark mặc định "deal 3 theme" và xuất HTML/CSS tự chứa. Với repo này:
> **cấm** trả về file HTML độc lập; **cấm** thay React bằng markup tĩnh; **cấm** gắn theme ngoài
> khi chưa chọn Mode B.

---

## 1. Design system đang chạy (FACT — `src/index.css` `@theme static`)

### 1.1 Palette v3 "Soft Studio" (light-only)

| Vai trò | Token | Hex |
|---|---|---|
| Nền trang | `--color-canvas` | `#F6F7EF` (kem/sage) |
| Card/panel | `--color-surface` | `#FFFDF9` (trắng ngà) |
| Input/segmented track | `--color-surface-muted` | `#F5F4EC` |
| Panel tối (footer, 3D HUD) | `--color-surface-inverse` | `#1C1917` |
| Viền mạnh / hairline | `--color-line` / `--color-line-subtle` | `#E7E3D6` / `#F0EDE3` |
| Viền control (≥3:1) | `--color-line-control` | `#8A8078` |
| Chữ | `fg` / `fg-muted` / `fg-subtle` | `#1C1917` / `#57534E` / `#746E68` |
| **CTA, link, focus** | `--color-primary` | **`#1C1917`** (đen đá) |
| **Brand mark (chỉ logo)** | `--color-brand` | **`#E8624A`** (coral) |
| Info / teal | `--color-info` | `#00687A` |
| Trạng thái | positive / warning / danger | `#047857` / `#B45309` / `#BE123C` |
| Tile pastel | mint/lilac/rose/amber | `#E7F1E4` `#EFEBF8` `#FCEBE5` `#FAF0DA` |

**Luật cứng:** CTA + form control = đen, **không** coral; coral chỉ nền mark (chữ trên coral phải `text-fg`);
`fg-subtle` **không** đặt trên tile pastel/tint; tint luôn "nền nhạt + chữ màu đặc".

### 1.2 Typography

- `Be Vietnam Pro` (sans) + `JetBrains Mono` (số liệu/ID/tiền, `tabular-nums`). **Không thêm font** (D4).
- Thang: 12 / 13 / 14 / 16 / 20 / 24 / 30 / 38; body 14px. Không `text-[15px]`.
- Eyebrow: `text-xs font-semibold uppercase tracking-wider text-fg-muted` (dùng rất nhiều — hallmark coi đây là "tell" nếu lặp mỗi section).

### 1.3 Hình khối & elevation

- Radius: sm 8 · **md 12 (control/CTA)** · lg 20 (card) · xl 28 (band/panel) · modal 24 · full (avatar/pill).
- Pill **chỉ** nav item / ô search / chip. CTA và input luôn 12px.
- Shadow: `e0` (console flat) · `soft` (storefront card/nav pill/toast/FAB) · `e1` hover · `e2` popover · `e3` modal.
- Spacing: section 32 · block 16 · label 4. Console density 7; storefront airy hơn nhưng không hero rỗng.

### 1.4 Motion

`transition-colors duration-200`; card hover đổi shadow, không `transition-all`; `active:scale-[0.97]`;
mọi animation có `motion-reduce:*`. Không GSAP/framer-motion (không dependency).

### 1.5 Primitive (23 `.tsx` + `cn` — `src/frontend/ui/`)

`AppShell` `Badge` `Button` `Card` `ConfirmDialog` `DataTable` `EmptyState` `Field` `Icon`(+`iconMap`)
`InfoTip` `Input` `KeyValue` `Modal` `Money` `PageHeader` `PanelErrorBoundary` `ProgressBar` `Select`
`Sheet` `SideNav` `Skeleton` `StatCard` `Topbar` `cn` — cùng `Field`/`Modal`/`Sheet` dùng `<dialog>` top-layer.

**Luật repo:** input/select **phải** qua `Field` (label + `aria-describedby`); button chỉ icon **phải** có
`aria-label`; **mọi icon qua `<Icon name>`** (cấm `lucide-react` ngoài `ui/**`, cấm emoji icon);
tiền qua `<Money>` (nhưng xem §7 lỗi: 4 nơi không dùng).

### 1.6 Debt hệ thống phát hiện khi đo

| # | Vấn đề | Bằng chứng |
|---|---|---|
| S-1 | `src/frontend/theme/tokens.ts` fallback palette **lệch v3**: canvas `#F8FAFC`, primary `#00687A` (teal), line `#CBD5E1` | `theme/tokens.ts:28-56` vs `src/index.css` `@theme` |
| S-2 | Header storefront **80px** vs Topbar console **56px** — hai hệ chiều cao | `components/Header.tsx:194`, `ui/Topbar.tsx:55` |
| S-3 | Gutter lệch 4 kiểu giữa route: `md:px-12`, `lg:px-8`, `md:px-10`, `px-4 py-8` | Explore `:620`, PDP `:413`, Home `:369`, Account `:324` |
| S-4 | 8 bản segmented control tự viết, không dùng `DashboardTabNav` | admin/lab panels; `SettingsHeader.tsx:83` dùng `aria-current` sai hệ tab |
| S-5 | `DataTable` không có chế độ card ⇒ 6–7 cột cuộn ngang ở 390 | `ui/DataTable.tsx:596-601` |
| S-6 | 4 implementation stepper số lượng / 3 kiểu stepper phễu mua | Cart `:347`, PDP `:701`, Checkout `:435`, OrderSuccess `:113` |
| S-7 | 3 map trạng thái đơn riêng cho cùng `Order['status']` | MyOrders `:186`, Tracking `:534`, OrderSuccess `:115` |
| S-8 | 4 cách format tiền: `vnd()`, `formatVnd()`, `formatCurrency`, `<Money>` | Home `:44`, Explore `:73`, MyOrders `:441`, Cart |

---

## 2. Chrome & shell

| Vùng | File | Đặc điểm |
|---|---|---|
| Storefront header | `components/Header.tsx` (538) | announcement bar (điều kiện) + 80px sticky blur; brand tile `bg-brand`; nav pill; search 40px chỉ `2xl`; chuông; giỏ + badge; auth; hamburger `<lg` → drawer phải + profile card |
| Storefront footer + FAB + toast | `components/shell/AppOverlays.tsx` (325), `App.tsx:236-335` | footer tối `bg-surface-inverse` 3–4 cột; FAB `bottom-6 right-6` ẩn theo va chạm/route (`screens.ts`); toast stack `bottom-6 left-4` |
| Console shell | `ui/AppShell.tsx` + `ui/SideNav.tsx` + `ui/Topbar.tsx` | SideNav pill 240/64px, nhóm + badge; Topbar 56px, breadcrumb từ `lg`, avatar chữ cái |
| Console hosts | `shell/DashboardShell.tsx`, `DesignerDashboardShell.tsx`, `LabDashboardShell.tsx` | `DashboardPanelHost` keep-alive LRU + `PanelErrorBoundary` mỗi panel |
| Route fallback | `components/PageSkeleton.tsx`, `RouteErrorBoundary.tsx` | "Đang nạp mô-đun kỹ thuật…" / "Trang này không hiển thị được" |

---

## 3. Storefront / Buyer (14 màn)

### 3.1 `/` — HomeView (1398 dòng)
- **Bố cục:** band hero 7/5 (badge + h1 2 dòng + subheadline có gạch nhấn + 2 CTA + 3 metric card `variant="soft"` | card "Khung xem 3D" tối 300–360px + segmented Bánh răng/Drone/Vỏ hộp/Vòm + HUD + card "Dung sai cam kết") → dropzone dashed → `ServiceShowcaseSection` (4 dịch vụ + modal) → `#browse-cad-catalog` (eyebrow + h2 + 4 badge kỹ thuật + filter card search `h-11` + segmented grid/table + category chips + tag chips `#2/9 HOT` + grid 3 cột/bảng 7 cột + "Xem thêm") → "QUY TRÌNH ĐẶT HÀNG" 01–04 → panel tối "SẴN SÀNG SẢN XUẤT" + 3 guarantee + partners → hotline fixed `bottom-6 left-6`.
- **Copy:** "TUYỂN TẬP CHẾ TÁC CHÍNH XÁC VCUBE 2026" · "CHẾ TÁC CƠ KHÍ / IN 3D CÔNG NGHIỆP CHÍNH XÁC" · "Báo giá tệp 3D tức thì" · "Khám Phá Kho Mẫu CAD" · "Kéo thả tệp CAD vào đây hoặc bấm để chọn" · "Tìm thấy N bản vẽ CAD" · "Từ Bản Vẽ Đến Chi Tiết Hoàn Thiện".
- **States:** 6 skeleton 4:3 · error `EmptyState` "Không tải được kho bản vẽ" · empty `HomeCatalogEmpty` "Kho bản vẽ đang trống" · filter-miss "Không tìm thấy linh kiện CAD phù hợp" · stale "Không làm mới được kho — đang hiển thị dữ liệu lần trước." · admin thấy "Chưa cấu hình / Nhập ở /admin".
- **Mobile 390:** hero stack (3D xuống), metric 1 cột, chip cuộn ngang, grid 1 cột, bảng cuộn ngang.
- **Refactor:** 4 CTA cùng `/quote` + nav = 5 affordance trùng; hex 3D hardcode `#00687a/#38bdf8/#10b981/#f59e0b` (`:122-155`); card sản phẩm gần trùng Explore nhưng nhãn CTA khác; 1415 dòng.

### 3.2 `/explore` — ExploreView (1465)
- **Bố cục:** header band (pill + h1 + meta + InfoTip + search + CTA) → category tiles pastel 2/3/6 cột (`min-h-[104px]`) → chip "Lọc nhanh theo thẻ kỹ thuật" → tray "Đang lọc" + "Xóa toàn bộ bộ lọc" → grid 3/9: sidebar `FilterGroup` accordion (Danh mục / Khoảng giá in / Vật liệu / Tính năng) + cột phải (segmented grid/table, `Select` sắp xếp, **sticky CTA** "Đã có tệp CAD riêng?" `top-20`, grid card, "Xem thêm").
- **Copy:** "Bộ Sưu Tập & Bản Vẽ Kỹ Thuật CAD" · "N bản vẽ đang có — …" · "Xem & tải tệp" · "Không giới hạn" · "Nổi bật nhất" · sheet footer "Xóa lọc" · "Xem N kết quả".
- **States:** 3 skeleton giữ CLS · error · empty `ExploreEmptyCatalog` ("Kho bản vẽ đang cập nhật" + 3 việc) · filter-miss · stale warning.
- **Mobile:** sidebar → `Sheet side="bottom"`; tiles 2 cột; grid 1 cột; sticky CTA chiếm ~1/6 viewport.
- **Refactor:** tag logic chép nguyên từ Home; `bookmarkedIds` chỉ state nhưng toast hứa "Đã lưu…"; 3 CTA `/quote`.

### 3.3 `/products/:productId` — ProductDetailView (1457)
- **Bố cục:** breadcrumb + Lưu/Chia sẻ → header (designer, format badge, rating/"Chưa có đánh giá", h1, SKU) → 12 cột: trái 7 = card viewer (segmented "Khung 3D"/"Thư viện ảnh (N)", toggle lưới, canvas 380–480 tối, HUD "WebGL 360°", disclaimer) + card đợt gom + ProgressBar; phải 5 = **card giá sticky** (tổng · N cái, 3xl, đơn giá, stepper, "Đặt in 3D — …", "Mua tệp CAD", 3 lý do khoá `text-danger`, note giá, ghost "Tuỳ biến 3D & khắc laser", 2 guarantee) + card cấu hình 4 bước (vật liệu/màu/độ phân giải/khắc laser) → tab card (Tổng quan · Thông số & dung sai · Đánh giá · Hồ sơ in) → "Linh Kiện Thường Được In Cùng".
- **Copy:** "Người bán chưa khai vật liệu hỗ trợ nên chưa thể đặt in" · "Người bán không mở bán kênh tệp số…" · "Đơn giá in theo giá niêm yết — chưa gồm chênh lệch vật liệu" · "Ô nào người bán chưa khai thì hiện dấu gạch, hệ thống không tự đoán." · "Chưa có đánh giá nào từ đơn hàng thật."
- **States:** reviews loading/lỗi + Thử lại · eligibility "Đang kiểm tra đơn hàng đã mua…" · submit "Đang gửi…" · mobile bar chỉ render khi có kênh.
- **Mobile:** 1 cột (viewer → giá → cấu hình → tab) + sticky bar đáy "Tổng đặt in / Tệp CAD / Đặt in 3D" `pb-28`.
- **Refactor:** "Tệp CAD & giấy phép" lặp 2 lần (`:807` + section dưới); 3 kiểu control chọn (tab pill / segmented viewer / segmented channel); giá tệp khai 2 nơi; dòng hardcode "Chưa có hồ sơ đo kiểm" (`:368`).

### 3.4 `/personalize[/:productId]` — PersonalizeView (1174)
- **Bố cục:** breadcrumb + SKU + Lưu/Chia sẻ → header (pill "Xưởng thiết kế VCUBE", rating, h1, "Thiết kế kỹ thuật bởi … • Giấy phép") → grid 7/5: trái viewer 400–480 + warning proxy + "Thông số kỹ thuật (từ dữ liệu sản phẩm)" + bước 1 vật liệu + bước 2 màu; phải sticky tổng + badge giảm + alert thiếu giá + `dl` tóm tắt + CTA + xuất xưởng/bảo hành + bước 3 khắc tên (`N / 24`) → khối full-width 2 cột: bước 4 tách nắp (range) · bước 5 số lượng + chiết khấu sỉ · bước 6 gói tiến độ (Tiết kiệm 5–7 ngày / Tiêu chuẩn 2–3 / Hỏa tốc 24h) + banner "Kiểm tra lưới CAD 360°" + BOM "Dự toán chi phí chi tiết" + note "Tổng trên CHƯA gồm: …".
- **States:** không product → "Chưa có sản phẩm để cá nhân hoá" · thiếu giá → CTA disabled + liệt kê `missingPricingParams` · thiếu vật liệu/màu → giải thích, "Không dựng danh mục mẫu."
- **Mobile:** 1 cột + sticky bar "Tổng gia công / Đặt in ngay" `pb-28`.
- **Refactor:** thứ tự thị giác 1-2-3 rồi 4-5-6 nhảy cột; so sánh hex literal `'#f8f9ff'|'#F9FAFB'` (`:612`); 6 section cùng pattern nên gom 1 primitive.

### 3.5 `/quote` (alias `/tool-3d`) — Tool3DView (1139)
- **Bố cục rỗng:** eyebrow "KIỂM TRA HÌNH HỌC & CẮT LỚP TỰ ĐỘNG // BỘ MÁY LƯỚI 3D VCUBE v2.6" + h1 "Xưởng phân tích & báo giá 3D tức thì" + dropzone dashed + cảnh báo thiếu máy/vật liệu.
- **Bố cục có tệp:** banner out-of-bounds + "Đổi sang {máy}" → upload strip → parse-failure panel → workspace 3 cột `xl` (ObjectTree 3 · viewport 6 + tab 1 Cấu hình/2 Phân tích/3 Màu sắc · QuoteSummary 3 sticky) → dải 3 số đo (X/Y/Z · thể tích · số chi tiết) → accordion lịch sử 6 cột + badge "N/100 điểm".
- **Copy:** "So sánh STL và 3MF" · "Cảnh báo: kích thước mô hình vượt khổ máy in!" · "Đang giải mã lưới 3D, bóc tách cấu trúc tam giác và tính toán thể tích..." · "Đang phân tích".
- **Mobile:** 1 viewport ngay dưới viewport chính (order-1/2/3), CTA đáy `pb-28`.
- **Refactor:** header dựng 2 nơi (view + empty state) ⇒ nhảy layout khi có tệp; panel dùng `border-line` thay `Card soft`; "v2.6" hiện 2 lần.

### 3.6 `/cart` — CartView (550)
- **Bố cục:** "BƯỚC 01/03 • KIỂM TRA DANH MỤC ĐẶT HÀNG" + h1 "Giỏ Hàng & Cấu Hình Đơn (N mục)" → card freeship + progress → grid 8/4: "Bản Quyền Tệp CAD (N)" + "Sản Phẩm In 3D Gia Công Vật Lý (N)" (row: thumb 56/64, designer, spec, stepper, giá, xoá) + sticky "Tóm Tắt Đơn Hàng" (tạm tính tệp/in, ship + badge "Miễn phí vận chuyển", VAT, tổng, note) + "TIẾN HÀNH THANH TOÁN" + 2 guarantee.
- **Copy:** "Giỏ hàng của bạn đang trống" · "Mua thêm … để được MIỄN PHÍ VẬN CHUYỂN toàn quốc!" · "Không áp dụng" · "Đang đọc cấu hình VAT…".
- **States:** empty `max-w-md` · VAT loading/error · promo **tắt** (`PROMOTIONS_AVAILABLE=false`) nhưng store vẫn giữ `appliedDiscount`.
- **Refactor:** 2 section hàng gần trùng (thumb 14 vs 16, stepper khác); stepper tự viết `<button>`; badge freeship 2 nơi.

### 3.7 `/checkout` — CheckoutView (966)
- **Bố cục:** stepper 3 nấc → banner tài khoản (logged / guest "Chế độ đặt hàng khách vãng lai" + "Không Cần Mật Khẩu") → form 8/4: "1. Thông Tin Nhận Hàng & Lệnh Chế Tác" (7 field) · "2. Phương Thức Thanh Toán" (3 radio tự dựng: VietQR / VNPAY disabled / COD + box chuyển khoản + badge "Thanh toán mô phỏng — xác nhận thủ công") · "3." toggle VAT + 3 field; phải sticky "Đơn Hàng (N mục)" + mini list `max-h-60` + lỗi "ĐƠN HÀNG CHƯA ĐƯỢC TẠO" + "XÁC NHẬN & TẠO ĐƠN HÀNG".
- **Copy:** "Chưa kết nối cổng — không thể chọn" · "Chỉ áp dụng hàng in 3D" · "Nội dung chuyển khoản: mã đơn hàng — … (không dùng số điện thoại)." · "Đang khởi tạo đơn hàng..." · "Đơn đã được lưu trên hệ thống. Bạn không cần đặt lại."
- **States:** empty · `orderError` block · `createdOrder` thay cả trang (mã đơn + TransferInstructionsCard + breakdown + token + 2 CTA).
- **Mobile:** 1 cột, summary cuối, `pb-24`.
- **Refactor:** radio payment tự dựng thay `Field`; VAT checkbox ngoài `Field`; 3 khối tiền tính/format độc lập.

### 3.8 `/order-success[/:orderId]` — OrderSuccessView (285)
- Card `max-w-3xl text-center`: icon ✓ + eyebrow + h1 "Xác Nhận Đơn Hàng Thành Công" + "Mã đơn … • Ngày tạo …" + box token dashed + Badge + "Sao chép" + TransferInstructionsCard + stepper 4 ô tint + box tệp số + 2 CTA; card "Danh Sách Linh Kiện & Dịch Vụ (N)".
- Copy: "Mã tra cứu khách vãng lai" · "THEO DÕI TIẾN ĐỘ ĐƠN HÀNG" · "Xem / In hoá đơn" · "Chưa gán máy in" · "Chưa có mã vận đơn".
- Refactor: format tiền trực tiếp thay `Money`; stage 2–4 gần như disable toàn bộ (hierarchy yếu); badge "Không Cần Mật Khẩu" lặp với Checkout.

### 3.9 `/tracking[/:orderId]` — OrderTrackingView (632)
- **Không đơn:** header + h1 "Tra Cứu Đơn Hàng" + card "Không tìm thấy đơn hàng" + card "Cổng Tra Cứu Đơn Hàng Khách Vãng Lai" (mã đơn + mã truy cập + "Tra Cứu") + skeleton.
- **Có đơn:** pill "Không có tín hiệu MES" + Badge số đơn + "Đơn khách vãng lai" + h1 "Tiến Độ Gia Công Đơn Hàng" + meta + 3 nút (Tra cứu mã khác / Hỗ trợ / Hoá đơn) → card "Quy Trình Gia Công 8 Bước" + `OrderProgress full` + box "Chưa có dữ liệu từ máy in" (4 chỉ số `—`) → grid 6/6: đo kiểm · bảng items · "Thanh Toán & Vận Chuyển".
- Copy: "Cần thêm mã truy cập để bảo vệ thông tin đơn hàng. Tra cứu chỉ bằng mã đơn không được phép." · "Chưa có biên bản đo kiểm nào được ghi cho đơn này."
- Refactor: 2 khối form tra cứu gần trùng; glyph `←`/`→` thay `<Icon>` (`:456`, `:622`).

### 3.10 `/orders` — MyOrdersView (709)
- "Hồ sơ gia công của khách hàng" + h1 "Lịch Sử Đơn Hàng & Gia Công Kỹ Thuật" + search → **7 tab** có count (Tất cả / Chờ thanh toán / Đang in 3D / Hậu kỳ & QC / Đang vận chuyển / Đã hoàn thành / Đã hủy) → card đơn: header (số đơn + Badge dot + ngày + nhãn thanh toán + tổng) + strip chuyển khoản + "Tiến độ dây chuyền chế tác MES" + items 1/2/3 cột + footer "Giao tới" + CTA + menu `details` (Xem tiến độ / Hoá đơn / In lại / Kiểm tra / Bảo hành) → Modal bảo hành.
- Copy: "Không tải được đơn mới; danh sách bên dưới có thể cũ." · "Bạn chưa có đơn hàng nào" · "Đang mở báo giá…" · "Đã gửi — chờ xưởng tiếp nhận".
- Refactor: `details` không tự đóng/không đóng khi click ngoài (`:545-570`); badge map trùng 2 nơi; CTA "Xem chi tiết đơn" 3 nhánh.

### 3.11 `/assets` (alias `/library`) — AssetLibraryView (487)
- eyebrow "Thư viện bản quyền kỹ thuật số" + h1 "Thư Viện Tệp CAD Đã Sở Hữu" + search + Select định dạng → **4 banner trạng thái** (loading/error/success/warning) → grid 1/2/4 card (khung 4:3 + chip format + chip "Cập nhật {version}" + "Xem 3D" overlay, designer/version, 3 dòng license/mua ngày/dung lượng, "Tải Về Ngay" hoặc dashed "Chưa hỗ trợ tải trực tiếp" + "Báo Giá Gia Công") → Modal 3D.
- Copy: "Hệ thống đang đối chiếu đơn hàng của bạn với kho tệp đã cấp." · "Bạn chưa sở hữu tệp CAD nào" · "Đơn của bạn có tệp số đang chờ VCUBE xác nhận thanh toán — tệp sẽ xuất hiện tại đây sau khi được cấp." · "Liên kết chỉ có hiệu lực N giây sau khi bấm."
- Refactor: 4 banner chiếm gần 1 viewport; `color="#00687a"` hardcode; chip "Cập nhật —" khi `version='—'`.

### 3.12 `/account` — AccountView (796)
- h1 "Tài khoản của tôi" → card hồ sơ (avatar 40, tên + Badge role, email mono, 2 field, "Email đăng nhập không đổi được tại đây.", Lưu) → card "Địa chỉ & hoá đơn" (công ty/MST/SĐT/địa chỉ) → "Liên kết đơn khách" (mã đơn + mã truy cập password) → "Đổi mật khẩu" → 3 quick link → "Báo giá đã lưu" + "Tạo báo giá mới" → "Đăng xuất".
- Refactor: chỉ trang này `max-w-3xl px-4 py-8` (lệch gutter); 4 kiểu message tint tự viết (không primitive Alert).

### 3.13 `/auth/login` — LoginView (261) · 3.14 `/auth/register` — RegisterView (490)
- Login: trang canh giữa `min-h-[calc(100dvh-80px)]` + `Card max-w-md` (icon `view_in_ar`, eyebrow "Trung tâm VCUBE", h1 "Đăng Nhập") + form email/password (icon overlay, eye) + "Quên mật khẩu?" + "Đăng Nhập" + Google nếu bật + link Đăng Ký.
- Register: cùng khung + segmented role (Khách hàng / Tác giả 3D) + strength 3 thanh (YẾU/TRUNG BÌNH/MẠNH) + terms checkbox + "Đang khởi tạo tài khoản..." + awaiting email confirm.
- Refactor: 2 trang lệch cấu trúc (Register nặng gấp đôi) ⇒ tách `AuthLayout`; role selector tự dựng segmented; Login có 2 nhánh `ENABLE_PASSWORD_RESET` render cùng 1 nút.

### 3.15 `*` — NotFoundView (50)
- Card `max-w-md` + icon `travel_explore` + eyebrow "LỖI 404 • KHÔNG TÌM THẤY ĐƯỜNG DẪN" + h1 + 2 CTA. Dùng `font-tech` (khác mọi eyebrow khác `font-mono`).

---

## 4. Console Designer — `/designer` (5 tab)

**Khung:** `RoleGuard ['designer','admin']` + `DesignerDashboardShell` (brand "Xưởng thiết kế" / "Tác giả & bản quyền", breadcrumb từ `lg`, "Về cửa hàng") + `SideNav` 2 nhóm (Ấn phẩm: overview/models/wizard · Kinh doanh: requests/payouts) + `PageHeader` "Quản Lý Ấn Phẩm & Giá In 3D" + `DashboardTabNav` 5 nhãn **không icon** (Tổng quan / Ấn phẩm / Đăng tải / Quyết toán / Yêu cầu CAD) + panel keep-alive.

| Tab | File | Nội dung chính | Vấn đề |
|---|---|---|---|
| `overview` | `DesignerOverviewTab.tsx:115-205` | 4 `StatCard` (doanh thu/lượt tải/đơn in/QC) + DataTable yêu cầu CAD + card "CHÍNH SÁCH ĐỒNG BỘ ẤN PHẨM" + CTA | `availableBalance` không truyền ⇒ KPI luôn "—"; error = empty (chỉ `console.error`) |
| `models` | `DesignerModelsManagerTab.tsx` (800) | 3 filter + `DataTable` 7 cột + Modal sửa (giá, license, thẻ, **ảnh listing** upload/ảnh chính/xoá) + Modal 3D | bảng không có card ở 390; toggle trạng thái bằng badge bấm + Select (2 đường, 1 không xác nhận); tên/giá rỗng fallback âm thầm |
| `wizard` | `DesignerUploadWizardTab.tsx` (798) | Stepper 3 bước (chỉ 2 màn thật) + dropzone (không drag&drop) + preview 3D + 4 tile (thể tích/khích thước/kín nước/định dạng) + ảnh bắt buộc ≥1 + thông tin + license 2 radio + 2 giá | bước 3 không có UI; CTA "XUẤT BẢN VÀO DANH MỤC" nhưng lưu `Under Review`; giá rỗng ⇒ 0 |
| `requests` | `DesignerRequestsTab.tsx` + `DesignerProjectBrief.tsx` | 3 pane 700px (list 320 / chat / aside 288 + Sheet `<xl`), "Nhận Việc", báo giá CAD >0, bubble + attachment, brief ngân sách/thời hạn/vật liệu/độ đặc/đầu phun | chọn từ Overview chỉ ăn lần đầu (state khởi tạo + keep-alive); error = empty |
| `payouts` | `DesignerPayoutsTab.tsx` | card số dư "—" + CTA disabled "Yêu cầu rút tiền" + "Tài khoản nhận thanh toán" (4 nhánh) + banner "Chưa nối bảng quyết toán" + empty lịch sử | dữ liệu chết `PAYOUT_TRANSACTIONS=[]`; "chưa nối quyết toán" nói 3 lần; prop không dùng |

---

## 5. Console Lab / Workshop — `/lab` (7 tab)

**Khung:** `LabRoute` 3 cổng (`PageSkeleton` → `WorkshopOnboardingWizard` nếu chưa hồ sơ/`Pending` → view) + `DashboardShell` + nav 2 nhóm (Vận hành/Quản trị) + `PageHeader` (tên xưởng + Badge duyệt + "Tải lại"/"Ghi phiếu kho") + **segmented 7 tab tự viết** + `SettingsBanners` + `WorkshopStatsCards` + panel keep-alive 7 + 4 modal luôn mount.

| Tab | File | Bố cục + copy | Vấn đề |
|---|---|---|---|
| `queue` | `QueueTab` (462) + `QueueMobileCards` (436) + `queueRowModel` (195) + `PrintJobDetail` (280) | tiêu đề "Hàng đợi việc của xưởng bạn" + toggle 3 (Danh sách / Thiếu hồ sơ (n) / Kanban) + `DataTable` 6 cột, cột hành động chứa **4 nút + 8 nút nấc + ô %** + `PrintJobDetail` inline trên bảng; mobile card ~480–560px/đơn; kanban 6 cột | hành động dồn 1 ô; desktop lý do khoá chỉ `title` hover; kanban bỏ qua filter "Thiếu hồ sơ" + không bấm được; `busyLabel` set không render; `PrintJobDetail` không phải drawer (đẩy layout, không focus trap) |
| `machines` | `MachinesTab` (167) + `MachineModal` | DataTable 5 cột (tên/công nghệ, khổ in, đơn giá giờ, trạng thái + ghost đổi, Sửa/Xoá) | xoá không confirm; nút trạng thái chỉ Free↔Maintenance |
| `materials` | `MaterialsTab` (195) | 6 cột + nền hàng danger/warning + card "Danh mục vật liệu tham chiếu" | CTA "Ghi phiếu kho" trùng header; "Nhập kho" mở 3 loại phiếu; xoá không confirm |
| `accessories` | `AccessoriesTab` (116) | 4 cột (tên+SKU, SL, giá vốn/giá bán, thao tác) | modal không nhập được giá ⇒ 2 cột luôn `—` |
| `warranty` | `WarrantyTab` (286) | DataTable 5 cột + Modal "Xử lý yêu cầu bảo hành" (nội dung khách `font-mono`, select 4 trạng thái, textarea kết quả) | textarea thô lặp style Input; nút footer `font-mono` lạc hệ |
| `audit_trail` | `AuditTrailTab` (153) | 7 cột (thời gian/hành động/vật liệu/khối lượng/đơn giá/lô/ghi chú) | **không truyền `loading`** ⇒ hiện empty khi đang tải; 7 cột cuộn ngang 390 |
| `preferences` | `PreferencesTab` (163) | Card form 2 cột (tên xưởng, khu vực, SĐT, email, địa chỉ) + 2 card đơn giá điện/nhân công + "Hiện tại:" + footer card cập nhật lần cuối | lặp cấu trúc "Hiện tại" 2 lần |

**PrintJobDetail** (không phải drawer): header "Phiếu việc in" + badge thanh toán + badge nấc + Đóng → `dl` khách/SĐT/địa chỉ/ghi chú → "Chi tiết in (n dòng)" mỗi item 8 field + "Tham chiếu tệp (đã/chưa xác minh)" → 4 biến thể kết luận cổng (`fileGate`). Chỉ có nút "Đóng".

---

## 6. Console Admin — `/admin` (16 route + 1 disabled)

**IA:** 6 nhóm — Tổng quan · Đơn & khách (orders/users) · Designer & sản phẩm (designers/products) · Xưởng & sản xuất (partners/machines/inventory/materials/hardware) · Tiền & đối soát (pricing/quote-calc/**Đối soát (sắp có) disabled**) · Nội dung & quản trị (storefront/seo/settings/audit-log). Sidebar search + badge số + footer "Bảng quản trị VCUBE"; Topbar CTA "Báo giá BOM" + "Về cửa hàng"; avatar "QT" hardcode.

| Route | File (dòng) | Nội dung | Vấn đề |
|---|---|---|---|
| `overview` | `Group0OverviewPanel` (665) | segmented kỳ (Hôm nay/Tuần/Tháng/Quý) + **4 queue card** + 4 `StatCard` + card biểu đồ chi phí **luôn empty** + "Cảnh Báo Vận Hành" + "Phân Bổ Đội Máy" + "Danh Mục Sản Phẩm" | card Inkiri placeholder vĩnh viễn; CTA "Mở danh sách đơn hàng" lặp 3 lần; 6 `InfoTip`/màn |
| `orders` | `Group5ProductionPanel` (1371) + `AdminOrderDetailPanel` (769) + `RefundOrderDialog` (112) | banner 3 metric + 3 tab (Kanban 8 nấc / Danh sách & điều phối / Trạm & đội máy) + filter search/miền/trạm + kanban 8 cột + dispatcher card đơn + modal chi tiết (chuyển nấc, specs, ghi chú phiên, QC pass/fail phiên) + "Điều kiện sản xuất" 3 card + refund | 1371 dòng; QC "chỉ trong phiên" style như thật; progress bar 0% cho dữ liệu chưa biết; 2 nhãn CTA cho cùng modal; bảng tiền `min-w-[640px]` trong modal |
| `users` | `Group3CustomersPanel` (1214) | 4 tab (B2B/B2C, NDA, RFQ, KYC) + 6 KPI + card khách + DataTable + modal KYC | 2 KPI `—` cố định; 3 tab chết chiếm IA |
| `designers` | `Group2DesignersPanel` (776) | 3 tab + 6 KPI + card designer (3 ô trần/doanh số/đã trả + bank/MST) + modal "Cấu Hình Nhà Thiết Kế & Bản Quyền" (slider 5–25%) | tên cột DB hiện làm caption (`royalty_percent`, `total_sales`); tab "Lệnh rút tiền" chết |
| `products` | `AdminProductsPanel` (512) + editor (398) | toolbar (search + 2 select + "Thêm") + DataTable 8 cột + modal editor 2 cột (ảnh URL, tên, SKU, danh mục, mô tả, specs, độ sẵn sàng in, trạng thái, license, designer ID, tính năng) | editor 1 form dài; không bulk action |
| `partners` | `Group1WorkshopsPanel` (770) + `group1/*` | 4 tab + 6 KPI + card xưởng (khu vực, badge duyệt, địa chỉ, 3 ô máy, đơn giá điện, nhân công, hotline) + footer duyệt/đình chỉ/khôi phục | filter trạng thái render enum EN `Verified/Pending/Suspended`; "Rảnh" luôn `—` |
| `machines` | `group1/FleetTab` (248) | filter + grid card máy (công nghệ, badge, khổ in, định mức `{x}₫/h` + khấu hao + điện, ID, đổi Idle/Printing, bảo trì) | loading là text thay Skeleton; 4 chỗ `—`/card |
| `inventory` | `WarehouseInventoryPanel` (636) | 4 KPI + sơ đồ kệ + segmented 4 + 2 DataTable (vật liệu/phụ kiện) với `-10/+10/+50` + nhập/xuất | 6 cách lọc chồng; 5 nhãn badge cho 3 trạng thái |
| `materials` / `hardware` / `pricing` / `quote-calc` | `Group4PricingEnginePanel` (62) + `PricingConfigPanel` (991) + `WorkshopEstimatorBOM` (770) | banner + `PricingHeader` ("INKIRI v3.4") + 2 banner vàng + 6 tab (công thức 7 nhóm, nhựa, đội máy, phụ kiện, kho kệ, BOM) + bảng preview "Đang lưu/Đang gõ/Chênh lệch" | 2 banner xếp chồng >1/3 viewport; jargon "Inkiri v3.4" lộ UI; 2 CTA lưu đầu+cuối |
| `storefront` | `AdminStorefrontPanel` (1112) + `StorefrontPreview` (242) | 5 tab (hero/chỉ số, announcement, quy trình 3 bước, tính giá nhanh, dịch vụ CAD) + form trái / preview sticky phải + "Chưa lưu" + "Lưu Thay Đổi Ngay" | 1112 dòng; đồng bộ 2 chiều form↔preview |
| `seo` | `AdminSeoPanel` (667) | badge + preview kết quả tìm kiếm + thẻ social + checklist 5 điểm + toggle index + sitemap + JSON-LD | pattern "Chưa lưu" lặp với storefront |
| `settings` | `AdminSettingsPanel` (363) | "CẤU HÌNH HỆ THỐNG // PHÁP LÝ" + 2 cột (pháp nhân/MST/địa chỉ/STK/ngân hàng · hotline/email/bảo hành/đặt cọc) + validate MST | **màn sạch nhất** — dùng làm chuẩn pattern |
| `audit-log` | `AdminAuditLogPanel` (319) | filter nguồn + search + "Đang hiển thị {n} bản ghi mới nhất" + DataTable 6 cột + modal 2 `pre` JSON | chuẩn tốt (nói rõ trần dữ liệu) |

### 6.1 Bốn hàng đợi dashboard (`lib/adminQueues.ts:42-75`)

| # | Nhãn | Điều kiện | CTA |
|---|---|---|---|
| 1 | Chờ thanh toán | `isPaid !== true`, status ∈ {awaiting_payment, unpaid, pending_payment}, loại COD/paid/cancelled | `/admin/orders?queue=awaiting-payment` |
| 2 | Chưa xác minh tệp in | có dòng cần in + `evaluatePrintFileGate` fail + stage còn áp cổng | `/admin/orders?queue=...` |
| 3 | Chưa gán xưởng | có dòng cần in + `assignedWorkshopId` trống + stage ≤ 2 | như trên |
| 4 | Quá hạn giao | `estimatedDelivery` < now + chưa terminal | như trên |

`count = null` ⇒ `—` + "Chưa có dữ liệu đơn hàng."; `0` là 0 thật. Đơn completed/cancelled không vào queue.

### 6.2 Chi tiết đơn admin (`AdminOrderDetailPanel`)

- Badge thanh toán (`ĐÃ THANH TOÁN / CHỜ THANH TOÁN / ĐÃ HOÀN TIỀN`) + badge `order.status` **thô** + tổng + "Hoàn tiền" (chỉ khi paid) + "Xác nhận đã nhận tiền".
- Form xác nhận: số tiền thực nhận, phương thức (VietQR thủ công / chuyển khoản / COD), ghi chú đối soát + cảnh báo "Không atomic ở client…".
- **"Điều kiện sản xuất"** (aria-label) 3 `ConditionCard`: Thanh toán (5 nhãn) · Tệp in (5 nhãn + `x/y dòng chưa sẵn sàng`) · Phân xưởng (`Đã gán / Chưa điều phối`) + dòng "Việc tiếp theo:" 8 nhánh copy.
- Refund: modal "Hoàn tiền đơn {n}", cảnh báo thu hồi quyền tải, số tiền (mặc định = tổng), lý do bắt buộc, lỗi vượt tổng/lý do trống.
- Còn lại: snapshot tiền 6 ô, `Dòng tiền (order_items)` 8 cột, giao dịch, file số đã giao, timeline, "Ghi chú dữ liệu (RLS/nguồn)".

---

## 7. Vấn đề xuyên bề mặt (hallmark nên sửa theo thứ tự này)

| # | Vấn đề | Bằng chứng | Hướng |
|---|---|---|---|
| X-1 | **Tiền 4 hệ format** | Home `vnd()` `:44`, Explore `formatVnd()` `:73`, `formatCurrency` (MyOrders/Tracking/Success), `<Money>` (Cart/Checkout) | 1 nguồn `Money`/`formatCurrency`, đơn vị hiển thị nhất quán |
| X-2 | **CTA trùng intent** | Home 4× `/quote`; Explore 3×; lab "Ghi phiếu kho" 3 nơi; admin 3 CTA cùng đích | mỗi viewport 1 CTA chính; phụ → ghost/link |
| X-3 | **Empty/loading/error không đồng nhất** | 3 hình dạng empty; 2 panel lab/admin biến error thành empty; Sổ kho thiếu `loading` | 1 grammar: skeleton → error(retry) → empty(1 câu + 1 CTA) → data |
| X-4 | **Bảng không có mobile** | `DataTable` cuộn ngang 6–7 cột ở 390 (models, machines, materials, audit, inventory) | card fallback theo `useIsDesktop` như Queue đã làm |
| X-5 | **Điều khiển trùng chức năng** | 8 segmented tự viết; pill vs rounded; stepper 4 kiểu; icon glyph thay `<Icon>` | dùng `DashboardTabNav`, `Button`, `Field` hiện có |
| X-6 | **Lộ thuật ngữ nội bộ** | `royalty_percent`, `assigned_workshop_id`, `orders.status_stage_index`, "Inkiri v3.4", "MES", `table` names in UI | label VI; chi tiết kỹ thuật → `InfoTip` |
| X-7 | **Số liệu không có nguồn vẫn chiếm chỗ** | KPI `—` card lớn (designers/partners/customers), card Inkiri empty, payout disabled | ẩn/`—` + 1 dòng lý do; không dựng chart rỗng |
| X-8 | **Header/eyebrow lặp máy móc** | eyebrow trên gần mọi section; 9 banner console cùng format | bỏ eyebrow ở section phụ; giữ 1/màn |
| X-9 | **Gutter/rhythm lệch** | `md:px-12` / `lg:px-8` / `md:px-10` / `px-4 py-8` | 1 container scale cho storefront, 1 cho console |
| X-10 | **Màu hardcode** | `#00687a` viewer, palette 3D hex, hex compare `'#f8f9ff'` | chỉ token; 3D đọc `readColorToken` |

---

## 8. Bất biến — hallmark KHÔNG được phá

1. **VI-only** (D0): không chuỗi EN hiển thị; thuật ngữ kỹ thuật giữ nguyên (CAD, STL, STEP, 3MF, WebGL, GPU, SKU, KYC, VAT, MES, BOM, API, RLS).
2. **Light-only**, không dark theme, không theme provider.
3. **Font**: Be Vietnam Pro + JetBrains Mono. Không thêm font/dependency (D4).
4. **Icon**: mọi icon qua `<Icon name>` (`iconMap`); cấm `lucide-react` ngoài `ui/**`; cấm emoji icon.
5. **Data honesty**: không bịa số/ảnh/testimonial/giá; thiếu dữ liệu = `—` + lý do; không "số liệu chính xác giả".
6. **Route/IA không đổi** (D6) trừ khi có quyết định riêng; giữ alias cũ.
7. **Wiring không đổi**: handler, service, RPC, `localStorage` keys, feature flag (`VITE_ATOMIC_ORDER`) — refactor UI không đổi hợp đồng dữ liệu.
8. **DB/RLS/Storage**: không sửa trong wave UI.
9. **Primitive**: dùng `Button/Card/Badge/Field/DataTable/Modal/Sheet/EmptyState` — không tự dựng dialog/overlay.
10. **A11y floor**: focus ring 2px, contrast ≥4.5 (qua `check-contrast*`), touch ≥44px dưới `md`, `motion-reduce`, `aria-*` cho tab/dialog.
11. **File ≤800 dòng**; nếu vượt thì tách theo chiều dữ liệu (không tách JSX).

---

## 9. Lát refactor đề xuất (thứ tự, mỗi lát 1 writer)

| Lát | Bề mặt | File | Acceptance |
|---|---|---|---|
| **H0** | Nền: container/gutter, grammar 4 trạng thái, `Money`, token drift `tokens.ts` | `src/index.css` (không đổi palette), `ui/*`, `lib/format` | 0 hex ngoài token; `check-contrast*` PASS; không đổi route |
| **H1** | Storefront home + explore | `HomeView` (1415 → tách), `ExploreView` (1465 → tách), `components/home|explore/*` | 1 CTA chính/viewport; card sản phẩm 1 component; 390/1440 không tràn |
| **H2** | PDP + Personalize + `/quote` | 3 view + `components/tool3d/*` | 3 mức giá/quote phân biệt rõ; sticky summary 1 pattern; viewer chrome thống nhất |
| **H3** | Cart → Checkout → Success → Tracking → Orders → Assets | 6 view + `components/orders/*` | 1 stepper; `Money` mọi nơi; địa chỉ chỉ khi có dòng in; payment radio qua `Field` |
| **H4** | Designer console | `DesignerDashboardView` + 5 tab | wizard = 2 bước thật; bảng có card 390; error ≠ empty; CTA "Gửi duyệt" đúng nghĩa |
| **H5** | Lab console | `WorkshopSettingsView` + 7 tab + `PrintJobDetail` | tab ARIA đúng; hàng đợi tách "hành động" khỏi "dữ liệu"; xoá có confirm; card fallback 390 |
| **H6** | Admin overview + orders | `Group0`, `Group5`, `AdminOrderDetailPanel` | 4 queue bấm được + `—` có lý do; bỏ chart rỗng; "Điều kiện sản xuất" 1 khối rõ |
| **H7** | Admin còn lại | users/designers/products/partners/machines/inventory/pricing/storefront/seo/settings/audit | pattern header/table/modal thống nhất; enum EN → VI; tab chết ẩn/disabled có lý do |

Gate mỗi lát: `npm run lint` · `npm run build` · `npm run test:unit` · `npm run check` · browser 390/768/1440 (0 tràn, 0 `pageerror`, đủ 4 trạng thái) · node ~/.agents/skills/hallmark/scripts/sloplint.mjs &lt;file&gt;.

---

## 10. Pre-flight hallmark cần (không được bịa)

| Hạng mục | Nguồn thật |
|---|---|
| Ảnh sản phẩm | `products.images` / bucket `product-images` (public) — **không** dùng picsum/stock |
| Ảnh minh hoạ 3D | `ThreeModelViewer` (lazy) — nhãn "mô hình minh hoạ/proxy" phải giữ |
| Số liệu | DB thật (đơn, KPI, tồn kho); thiếu → `—` + lý do |
| Testimonial/đối tác | **không có** → không dựng |
| Copy | tiếng Việt hiện có trong file; sửa được nhưng phải giữ nghĩa nghiệp vụ |
| Screenshot hiện trạng | chụp 390/1440 từ dev server `http://localhost:3000` trước khi sửa (baseline cho `sloplint --before`) |

---

## 11. Rủi ro khi đại tu

1. **Hallmark xuất HTML tĩnh** thay vì sửa React ⇒ mất router/service. Bắt buộc "edit in place, keep imports".
2. **Đổi material (Mode B)** ⇒ phá v3 LOCKED + gate contrast + `tokens.ts`; cần owner + cập nhật ledger.
3. **Keep-alive panel** (`DashboardPanelHost`) + `useId` của `Field`: đổi cấu trúc tab dễ trùng id DOM / mất state form.
4. **`DataTable` card fallback** đụng 6 màn cùng lúc ⇒ làm ở `ui/DataTable` một lần, không patch từng bảng.
5. **Copy "trung thực dữ liệu"** dễ bị viết lại thành câu marketing ⇒ giữ nguyên nghĩa, không hứa tính năng chưa có.
6. **File >800 dòng** đã có 20 file: refactor UI không được làm tăng; ưu tiên tách trước khi thêm khối.
