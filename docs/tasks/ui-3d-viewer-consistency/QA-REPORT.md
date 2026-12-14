<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# QA — Đồng bộ UI/UX & tính năng các bề mặt 3D review (Task 7)

- **Ngày:** 2026-11-17 (re-run #3 sau F7 + **final fix-wave spot-check**: keyboard focus, fullscreen scope, banner, disclosures, plate ids)
- **Người thực hiện:** QA độc lập (`vcube-qa`), **read-only trên source**, không commit/push.
- **Phạm vi:** 10 instance viewer 3D × 3 viewport (390 / 768 / 1440) + modal guard (F7) + angle parity +
  fullscreen menu + Esc + gate offline.
- **Mode:** mock (`VITE_MOCK_MARKETPLACE=true`) — không ghi DB/Storage; live gate trong `npm run check` chỉ đọc.

## 0. Kết luận

**VERDICT: PASS** — F7 đã được sửa và kiểm chứng: ở 9/9 combo modal (Quick view / Asset preview / Designer models
× 390/768/1440), bấm “Chụp ảnh PNG”/“Cắt lớp” — kể cả dòng nằm **dưới đáy panel** modal — vẫn chạy hành động và
**modal không đóng**; click backdrop thật vẫn đóng modal. Không thấy regression từ guard (click ngoài popover vẫn
đóng popover; Esc vẫn đóng + trả focus; fullscreen menu vẫn chạy; resize đóng menu).

**Final fix-wave spot-check (390/1440) cũng PASS**: focus bàn phím vào popover đúng phần tử đầu tiên; toggle
Thước cặp/Khung bao/Cắt lớp có `aria-pressed` + nền active; fullscreen chỉ áp cho wrapper Quick view (Home hero
không thành fixed); banner vượt khổ bàn nằm dưới toolbar 2 hàng và không chặn CAD trigger; disclosure under-canvas
hiện ở Designer upload/models (prod build); plate labels nay đúng id thật **Bàn 1/Bàn 3**. Vì vậy **F5 đã sửa**;
còn 4 Minor (F2, F3, F4, F6) không chặn sign-off.

| Hạng mục | Kết quả |
|---|---|
| 4 gate offline (`lint`, `build`, `test:unit`, `check`) | **PASS 4/4** (rc=0) |
| Matrix 10 instance × 3 viewport | **30/30** mở, 0 `pageerror`, 0 tràn ngang; 5 combo 2 hàng toolbar ở 390 (Minor F2) |
| F7 modal guard (3 surface × 3 viewport) | **45/45 check PASS** (9 combo; 6/9 có dòng dưới panel) |
| Guard regression (outside click / Esc / backdrop) | **6/6 PASS** |
| Fullscreen + CAD menu (PDP, `/quote`) | **24/24 PASS** |
| Angle parity (5 bề mặt × 3 viewport) | **125/125 PASS** |
| Esc sequence Quick view / Asset | **10/10 PASS** |
| Core interactions (PDP/`/quote`/personalize/keyboard/resize) | **28/29 PASS** (1 = console error có sẵn F4) |
| Ambient + reduced motion | **24/24 PASS** |

## 1. Môi trường & cách chạy

- Repo: `/home/agent/workspace/Vcube`, nhánh `main`, working tree dirty sẵn (không commit).
- Dev server: `VITE_MOCK_MARKETPLACE=true npx vite --port 3060 --host 127.0.0.1 --strictPort` → `http://127.0.0.1:3060`.
- Production mock build (Modal không bị StrictMode double-effect):
  `VITE_MOCK_MARKETPLACE=true npx vite build --outDir /tmp/opencode/qa3d/dist-mock` → `npx vite preview --port 3070`.
- Browser: Chromium 1254 headless, Playwright-core 1.56.1; viewport 390×844, 768×1024, 1440×1000.
- Script QA (read-only): `/tmp/opencode/pwtest/qa3d/{matrix,angles2,fullscreen-menu,esc-seq,interactions-core,modal-tools2,guard,ambient}.mjs`;
  output `/tmp/opencode/qa3d/*.json`.

## 2. Gate offline (chạy mới, không sửa source)

| Lệnh | rc | Kết quả chính |
|---|---:|---|
| `npm run lint` | **0** | `tsc --noEmit` sạch |
| `npm run build` | **0** | `vite build` 9,36s; `index-DpTGZQM6.js` 854,93 kB (gzip 235,40); `three-vendor` 531,66 kB |
| `npm run test:unit` | **0** | **670 pass / 0 fail** (incl. `viewerToolbar`, `viewerEscape`, `viewerModel`, `viewerPersonalize`) |
| `npm run check` | **0** | 24 gate, “KHÔNG TỆ HƠN BASELINE” (18 gate so được; `verify-rls`/`inspect-db` rc=0 chỉ đọc; `doc-refs` 1 advisory) |

Log: `/tmp/qa4-{lint,build,test,check}.log` (chạy lại toàn bộ 4 gate trên source cuối cùng của fix-wave).

## 3. Browser matrix — 10 instance × 3 viewport

| # | Instance | Route | 390 | 768 | 1440 |
|---|---|---|---|---|---|
| 1 | PDP | `/products/demo-product-01` | PASS | PASS | PASS |
| 2 | Quick view | `/explore` → “Xem trước 3D” | Minor (2 hàng) | PASS | PASS |
| 3 | `/quote` | `/quote` + `plates.3mf` | Minor (2 hàng — brief cho phép) | PASS | PASS |
| 4 | `/personalize` | `/personalize` | PASS | PASS | PASS |
| 5 | Asset preview | `/assets` → “Xem 3D” (prod) | Minor (2 hàng) | PASS | PASS |
| 6 | Designer upload | `/designer/wizard` + tệp (prod) | Minor (2 hàng) | PASS | PASS |
| 7 | Designer models | `/designer/models` → “Xem 3D” (prod) | Minor (2 hàng) | PASS | PASS |
| 8 | Home hero | `/` | PASS | PASS | PASS |
| 9 | Service showcase main | `/` section “MÔ PHỎNG 3D ·” | PASS | PASS | PASS |
| 10 | Service showcase modal | `/` → “Chi tiết” | PASS | PASS | PASS |

- **0 `pageerror`, 0 console error, `scrollWidth == innerWidth`** ở cả 30 combo (`evidence/matrix.json`).
- Review surfaces: đúng 1 nút wireframe + 1 nút fullscreen, không “WebGL 360”, không “Lưới khung” ngoài;
  CAD popover có section “Góc nhìn” (4 nút) + 6 dòng công cụ.
- Ambient: 0 CAD trigger, 0 nút xoay/wireframe/fullscreen, không HUD “MÔ HÌNH MINH HOẠ”;
  auto-rotate chạy ở 390/768/1440; reduced-motion đứng yên.

## 4. F7 — CAD popover trong modal (fix chính của lần này)

9 combo = **Quick view / Asset preview / Designer models × 390 / 768 / 1440**, **45/45 check PASS**
(`evidence/modal-tools2.json`):

| Surface | Viewport | Panel bottom | Tâm “Chụp PNG” | Dòng dưới panel? | Capture | Slicer | Modal sau click | Backdrop thật |
|---|---:|---:|---:|---|---|---|---|---|
| Quick view | 390 | 828,0 | 696,3 | không | 36,6 KB | bar | **mở** | đóng |
| Asset | 390 | 680,5 | 763,0 | **có** | 33,7 KB | bar | **mở** | đóng |
| Designer models | 390 | 781,8 | 692,1 | không | 38,8 KB | bar | **mở** | đóng |
| Quick view | 768 | 989,7 | 593,8 | không | 42,3 KB | bar | **mở** | đóng |
| Asset | 768 | 773,1 | 823,6 | **có** | 53,1 KB | bar | **mở** | đóng |
| Designer models | 768 | 797,2 | 799,5 | **có** | 48,0 KB | bar | **mở** | đóng |
| Quick view | 1440 | 777,5 | 782,0 | **có** | 40,7 KB | bar | **mở** | đóng |
| Asset | 1440 | 771,1 | 801,6 | **có** | 57,6 KB | bar | **mở** | đóng |
| Designer models | 1440 | 785,2 | 787,5 | **có** | 48,0 KB | bar | **mở** | đóng |

- “Capture” = file PNG tải về >5KB; “Slicer” = thanh “Cắt lớp mô phỏng” hiện; “Backdrop thật” = click (6,6) ngoài panel
  → modal đóng. **0 pageerror/console error** ở cả 9 combo.
- So với trước fix: 6/9 combo đóng modal (`evidence/modal-tools.json` lần trước) → nay 0/9.

## 5. Guard regression (yêu cầu #4)

**6/6 PASS** (`evidence/guard.json`):

| Kiểm tra | Kết quả |
|---|---|
| PDP: click ngoài popover đóng popover | PASS |
| PDP: Esc đóng popover + focus trả về “Mở công cụ CAD” | PASS |
| Quick view: click trong panel (ngoài popover) chỉ đóng popover, modal vẫn mở | PASS |
| Quick view: click backdrop thật khi popover đang mở → modal đóng | PASS |
| 0 pageerror/console error (PDP, Quick view) | PASS |

- Fullscreen menu vẫn chạy: **24/24** (`evidence/fullscreen-menu.json`) — popover portal nằm trong
  `document.fullscreenElement`, góc nhìn + 6 tool click được, Esc thoát, menu đóng khi bấm fullscreen và khi
  `fullscreenchange`.
- Esc sequence Quick view/Asset: **10/10** (`evidence/esc-seq.json`) — Esc #1 thoát fullscreen, Esc #2 đóng modal.
- Resize khi menu mở vẫn đóng menu, 0 pageerror (trong `interactions.json`).

## 6. Angle parity — “Góc nhìn” trong popover CAD (fix trước, regression-check)

5 bề mặt: PDP, Quick view, Asset preview, Designer models, Designer upload × 3 viewport = **125 check, 0 fail**
(`evidence/angles2.json`): section “Góc nhìn” có 4 nút ISO/TRÊN/TRƯỚC/CẠNH; mặc định ISO `aria-pressed`;
bấm TRƯỚC đóng menu, mở lại pressed đúng; đủ 6 dòng tool; dòng cuối cuộn tới được; 44px tại 390; 0 lỗi.

## 7. Core interactions (re-check sau guard)

**28/29 PASS** (`evidence/interactions.json`); 1 fail = console error có sẵn F4.

| Kiểm tra | Kết quả |
|---|---|
| PDP: 6 tool + proxy lock/lý do; Esc đóng popover + trả focus; slicer “mô phỏng” không mm; capture 72,9KB; fullscreen/Esc; ortho pressed | PASS |
| `/quote` (cube.stl): measure **13,61 mm**; bbox đổi render; slicer on/off/on; capture 91,9KB; fullscreen/Esc; Bàn in tắt (tệp không có dữ liệu bàn) | PASS |
| `/quote` (plates.3mf): 6 công cụ bật; plate select đổi render + aria-pressed | PASS |
| `/personalize`: slicer ẩn dock tách nắp + nhãn proxy; tắt → dock trở lại; capture 58,5KB; fullscreen/Esc | PASS |
| PDP 390: Tab tới toolbar + focus ring; 6 nút 44×44; Esc đóng popover + trả focus | PASS |
| Resize 1440→1200 khi menu mở: menu đóng, 0 pageerror | PASS |
| `/quote` sau khi đo 2 điểm | **FAIL** — console error có sẵn (F4) |

## 8. Findings

### F7 — **ĐÃ SỬA** — Popover CAD trong modal (Chụp PNG/Cắt lớp không còn đóng modal)
- Guard: `UnifiedCadToolbar.tsx:325-326` — root popover portal vào `<dialog>` chặn `pointerdown`/`click`
  (`e.stopPropagation()`), nên click các dòng ngoài rect panel không bị `Modal.handlePanelClick` coi là backdrop.
- Kiểm chứng: 9/9 combo modal giữ nguyên modal, action chạy; click backdrop thật vẫn đóng modal; click ngoài
  popover (trong panel) chỉ đóng popover; Esc/fullscreen/resize không đổi. Không phát hiện regression.

### F1 — **ĐÃ SỬA** — 4 góc nhìn trên 5 bề mặt review
- Section “Góc nhìn” trong popover, 15/15 combo; primary row vẫn width-gated như thiết kế.

### F2 — **Minor (còn)** — Toolbar 2 hàng ở 390 trên 4/7 bề mặt review (ngoài `/quote` được cho phép)
- Quick view/Asset/Designer upload/Designer models: bar **108px**; cần `6×44 + 5×6 + 12 = 306px`, vùng khả dụng
  **288–304px** (`ThreeModelViewer.tsx:572` inset 8px; `ModelViewerChrome.tsx:197` inset 12px). Không tràn ngang,
  đủ 44px; chỉ chiếm thêm ~54px chiều cao canvas.

### F3 — **Minor (còn)** — HUD chip proxy ẩn khi khung <540px
- Quick view canvas 484px, Designer upload canvas 405px @1440 → không chip “MÔ HÌNH MINH HOẠ + tên”
  (`ThreeModelViewer.tsx:529`). Tên/tệp vẫn hiện ở copy kế cận.

### F4 — **Minor (pre-existing, còn)** — `console.error` khi hoàn tất đo 2 điểm trên `/quote`
- `Cannot update a component ('AppOverlays') while rendering a different component ('ModelViewer3D')`.
  `ModelViewer3D.tsx:216-232` gọi `onMeasurementChange` trong updater `setCaliperPoints` → `Tool3DView.tsx:859-862`
  gọi `onShowToast`. Giống hệt HEAD (không phải regression), UI/toast vẫn chạy.

### F5 — **ĐÃ SỬA (final fix-wave)** — Nhãn plate dùng id thật của tệp
- `plates.3mf` (`plate id 1 & 3`): menu nay hiện **“Tất cả, Bàn 1, Bàn 3”** ở 390 và 1440; chọn “Bàn 3” →
  `aria-pressed=true` + render đổi (hash `b78fe91d… → 210b86f2…` @390; `072388fc… → 38e84845…` @1440).
  Nguồn: `UnifiedCadToolbar.tsx:412` dùng `plates.ids[idx-1]`; `ModelViewerChrome.tsx:223` truyền `ids`.

### F6 — **Minor (còn)** — `/quote` STL không có dữ liệu bàn: “Bàn in” khoá với lý do chung
- “Chưa hỗ trợ trên mô hình này.” thay vì “Tệp không kèm dữ liệu bàn in.” (trung thực nhưng dễ hiểu sai).
  Với `plates.3mf` cả 6 công cụ bật.

### Observation (không chặn) — trùng `aria-label` khi hàng góc chính + popover cùng hiện
- `/quote` và `/personalize` từ 768: hàng chính có 4 góc; mở popover → tồn tại 2 nút cùng `aria-label`
  (“Góc nhìn TRÊN”…), một ở toolbar, một trong `role="dialog"` “Công cụ CAD”. Ngữ cảnh khác nhau; nếu muốn
  tránh trùng cho screen reader có thể thêm hậu tố “(menu)”.

## 9. NOT RUN / giới hạn

- **Live auth/DB/Storage**: chỉ mock; không đăng nhập live, không ghi DB (`verify-rls`/`inspect-db` trong
  `npm run check` chỉ đọc, rc=0).
- **Native fullscreen ngoài headless Chromium**: native API chạy trong headless; **CSS fallback**
  (requestFullscreen bị chặn/iframe) không kích hoạt nên không kiểm.
- **Thiết bị thật / touch / screen reader** (VoiceOver/NVDA): không chạy; chỉ DOM/ARIA + bàn phím Chromium.
- **Fullscreen trong modal (Quick view/Asset) + click tool trong popover**: chưa đo (fullscreen chỉ test PDP/`/quote`).
- **Quét mọi kích thước 320–1600 cho modal guard**: mới đo 390/768/1440 × 3 surface.
- **Plate id thật từ slicer thật**: dùng fixture `plates.3mf` (id 1 & 3); chưa thử 3MF slicer thật nhiều bàn.
- **Capture PNG non-blank**: chỉ kiểm >5KB + download thành công; không decode pixel/histogram.
- **Slicer geometry**: chỉ bật/tắt + nhãn; không kiểm mặt phẳng cắt đúng % theo hình học.
- **Designer upload/models trên dev server**: chạy production mock build (StrictMode modal).
- **Primary angle row trên PDP/Quick view/Asset/Designer models**: vẫn 0 nút ở mọi bề rộng (đúng thiết kế
  width-gated; đường truy cập là popover).
- **Toggle Thước cặp/Khung bao trên Quick view**: không áp dụng — proxy lock (disabled + lý do); đã kiểm trên `/quote`.
- **Fullscreen scope khi mở Quick view từ Home ở 768**: chỉ đo 390 + 1440 (390 dùng probe ambient wrapper).
- **Banner vượt khổ với nhiều máy in/khổ bàn khác**: chỉ đo DEMO printer 256³ + STL 300³.
- **Keyboard screen-reader thực**: chỉ DOM/ARIA + Tab/Enter Chromium, không NVDA/VoiceOver.

## 10. Evidence

- `docs/tasks/ui-3d-viewer-consistency/QA-REPORT.md` (báo cáo này)
- `docs/tasks/ui-3d-viewer-consistency/evidence/`
  - `modal-tools2.json` — **45 check F7 (9 combo, mới nhất)**
  - `guard.json` — 6 check guard (mới)
  - `matrix.json` — 30 combo (mới)
  - `angles2.json` — 125 check angle parity (mới)
  - `fullscreen-menu.json` — 24 check fullscreen + popover (mới)
  - `esc-seq.json` — 10 check Esc Quick view/Asset (mới)
  - `interactions.json` — 29 check core (mới)
  - `ambient.json` — 24 check ambient/reduced-motion (mới)
  - `final-spot.json` — 46 check final fix-wave (mới)
  - `toggles-extra.json` — proxy lock + computed active background (mới)
  - `fullscreen-scope-390.json` — Home ambient wrapper 390 trong fullscreen (mới)
  - `modal-tools.json` — baseline trước fix F7 (6/9 combo đóng modal)
  - `interactions-before-fix.json` — baseline trước 2 fix trước
  - Ảnh: `PDP-1440.png`, `Quick_view-390.png`, `_quote-1440.png`, `Service_showcase_main-1440.png`,
    `Quick_view-1440-popover.png`, `Asset_preview-1440-popover.png`
- Script: `/tmp/opencode/pwtest/qa3d/*.mjs`
- Gate logs: `/tmp/qa4-{lint,build,test,check}.log`

### Lệnh repro nhanh

```bash
VITE_MOCK_MARKETPLACE=true npx vite --port 3060 --host 127.0.0.1 --strictPort
cd /tmp/opencode/pwtest
node qa3d/modal-tools2.mjs   # F7: 9 combo, modal phải mở + action chạy
node qa3d/guard.mjs
node qa3d/angles2.mjs
node qa3d/fullscreen-menu.mjs
node qa3d/esc-seq.mjs
node qa3d/matrix.mjs
node qa3d/interactions-core.mjs
node qa3d/ambient.mjs
```

## 11. Final fix-wave spot-check (2026-11-17)

Read-only, dev server 3060 + **production mock build 3070** (build từ source hiện tại) để tránh StrictMode modal.
46 check (`evidence/final-spot.json`) + 2 evidence phụ (`toggles-extra.json`, `fullscreen-scope-390.json`) — **0 fail**.

### 11.1 Quick view — bàn phím + toggle (390 & 1440)
| Kiểm tra | 390 | 1440 |
|---|---|---|
| Mở CAD popover bằng bàn phím (focus trigger + Enter) → focus vào **phần tử đầu tiên trong dialog** | PASS — “Đóng công cụ CAD”, `inside=true`, `isFirst=true` | PASS — như trên |
| Toggle **Cắt lớp** (proxy bật) → `aria-pressed=true` + style active | PASS — `bg-primary-tint`, computed bg `rgb(240,239,235)` (inactive `rgba(0,0,0,0)`), border primary/40 | PASS |
| Esc đóng popover + trả focus về trigger | PASS (`Đóng công cụ CAD` → `Mở công cụ CAD`) | PASS |
| Nút close trong popover trả focus về trigger | PASS | PASS |
| **Thước cặp / Khung bao** trên `/quote` (CAD thật) → `aria-pressed=true` + active style | PASS (cả 2) | PASS (cả 2) |
| 0 pageerror/console error | PASS | PASS |

- Trên **Quick view** (proxy) Thước cặp/Khung bao vẫn **disabled kèm lý do** đúng spec
  (“Cần tệp CAD thật để đo kích thước — mô hình này chỉ là minh hoạ.” / “… hiện khung bao …”) — không thể toggle;
  toggle 2 công cụ này được kiểm trên `/quote` nơi chúng bật (`toggles-extra.json`).

### 11.2 Fullscreen scope với Home mounted (390 & 1440)
- 390 (`fullscreen-scope-390.json`): Home hero wrapper `… relative bg-surface-inverse`, **324×300** và **`fixed=false`**
  trước/trong/sau fullscreen; `document.fullscreenElement` nằm trong `<dialog>` Quick view; **đúng 1** viewer wrapper
  fixed; thoát fullscreen → modal vẫn mở; 0 pageerror.
- 1440 (`final-spot.json`): 2 canvas (1 Quick view trong dialog + 1 Home hero 481×360); khi fullscreen
  `fixedCount=1, fixedInDialog=1, fixedOutside=0`; hero rect giữ 481×360; exit OK; 0 pageerror.

### 11.3 `/quote` 390 — banner vượt khổ bàn với STL 300×300×300 (bed 256³)
- Banner: **“CẢNH BÁO: KÍCH THƯỚC VƯỢT KHỔ BÀN IN (256 × 256 × 256 mm) … 300.0 × 300.0 …”** hiển thị.
- 390: `bannerTop=462,56` ≥ `barBottom=450,56` (toolbar 2 hàng) — **cách 12px, không chồng**;
  `elementFromPoint` tại tâm CAD trigger = `svg` thuộc chính trigger ⇒ banner **không chặn** trigger.
- 1440: `bannerTop=745,47` ≥ `barBottom=727,47` (cách 18px), hit trigger đúng; 0 pageerror.

### 11.4 Disclosure dưới canvas — Designer upload / Designer models (prod build 3070)
- Designer upload: text **“Mô hình minh hoạ theo danh mục — không phải tệp CAD gốc.”** hiển thị dưới canvas —
  390: canvas bottom 561,1 → text top 583,1; 1440: 831,1 → 853,1; `found/visible/underCanvas = true`.
- Designer models: modal mở trên **prod build** (dev không dùng vì StrictMode modal); text hiển thị dưới canvas —
  390: 464,7 → 482,7; 1440: 624,3 → 642,3; 0 pageerror cả hai.

### 11.5 Multi-plate ids 1/3 (`plates.3mf`)
- 390 & 1440: menu labels **“Tất cả, Bàn 1, Bàn 3”** (không còn “Bàn 2”); chọn “Bàn 3” → `aria-pressed=true`,
  render đổi (hash khác); 0 pageerror. (F5 đã sửa)

### 11.6 Quick regression
- Matrix 30 combo (390/768/1440): **0 pageerror, 0 tràn ngang**; chỉ 5 combo còn 2 hàng toolbar ở 390 (F2 cũ;
  `/quote` được brief cho phép) — `evidence/matrix.json`.
- Quick view/Asset Esc: **10/10** — Esc #1 thoát fullscreen, Esc #2 đóng modal (`evidence/esc-seq.json`).
- Ambient: **24/24** — auto-rotate chạy ở 390/768/1440, palette đổi màu, reduced-motion đứng yên (`evidence/ambient.json`).
- F7 modal guard vẫn xanh: **9 combo / 45 check, 0 fail** (`evidence/modal-tools2.json`); guard outside-click/Esc/backdrop **6/6** (`evidence/guard.json`).
- Gate trên source cuối: `lint` rc=0 · `build` rc=0 · `test:unit` **670/670** rc=0 · `check` rc=0 (24 gate).

## 12. Kết luận cho owner

- **PASS (giữ nguyên sau final fix-wave)**: keyboard focus, toggle aria-pressed/active style, fullscreen scope,
  banner vị trí, disclosure under-canvas, plate ids 1/3 và toàn bộ regression spot-check đều đạt.
- **F5 đã sửa** (plate labels dùng id thật). Còn **4 Minor**: F2 toolbar 2 hàng @390, F3 HUD <540,
  F4 console error đo 2 điểm có sẵn, F6 lý do “Bàn in” chung — không chặn sign-off, xử lý ở đợt polish nếu muốn.
- Không sửa source, không commit/push.
