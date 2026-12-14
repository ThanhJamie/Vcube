<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# Đồng bộ UI/UX & tính năng 3D review — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mọi bề mặt review 3D dùng chung một toolbar/HUD, cùng bộ điều khiển cơ bản và cùng cách hoạt động; tính năng CAD thật hiện nhưng khoá kèm lý do ở mô hình proxy.

**Architecture:** Giữ 2 engine (`ModelViewer3D` cho CAD thật, `ThreeModelViewer`/`PersonalizeModelViewer3D` cho proxy), nhưng đưa toàn bộ chrome điều khiển về `UnifiedCadToolbar` + hook fullscreen dùng chung. Proxy bật đủ điều khiển cơ bản (góc, xoay, wireframe, reset, fullscreen, ortho, capture, slicer) và khoá các công cụ cần CAD thật (measure, bbox, plate, fit). Home hero/Service showcase là ambient: bỏ toolbar và nút trùng, giữ auto-rotate/chọn màu.

**Tech Stack:** React 19, TypeScript 5.8, Three.js 0.185, Tailwind 4, `tsx --test`; không thêm dependency.

**Spec:** `docs/superpowers/specs/2026-11-17-3d-viewer-consistency-design.md`

## Global Constraints

- Không sửa DB/Supabase/migration/Storage, pricing, order flow.
- Không sửa 7 file WIP của owner (`orderService.ts`, `orderMoney.ts`, `lint-rls-migration.mjs`, 3 migration, `orderMoney.test.ts`).
- Không thêm dependency; không commit/push (owner commit theo phase).
- UI tiếng Việt duy nhất, light-only, icon qua `<Icon>`, không emoji.
- Mọi thay đổi UI kiểm 390/768/1440; 0 tràn ngang, 0 `pageerror`.
- File ≤800 dòng hoặc ≤ baseline+20 (`guard-max-lines`); `ModelViewer3D` hiện 869 dòng nên task chạm file này không được tăng dòng.
- Proxy không báo số đo/kích thước/lớp in như thật.
- Giữ nguyên scene/ánh sáng/geometry; chỉ đổi chrome/hành vi điều khiển.

## Review Focus

- **Fullscreen ⇄ modal Esc:** một lần Esc chỉ thoát fullscreen; Esc thứ hai mới đóng modal/popover.
- **Proxy thiếu dữ liệu CAD:** nút measure/bbox/plate/fit phải khoá + nêu lý do, không báo số 0/giả.
- **390px:** toolbar 6 nút chính + menu CAD + dock cắt lớp không che mô hình/không tràn.
- **`/quote` sau khi chuyển toolbar:** measure, bbox, plate, capture, slicer vẫn chạy đúng; panel phân tích defect/compare không bị nhân đôi.
- **Ambient (Home/showcase):** bỏ toolbar/nút trùng không làm mất auto-rotate/chọn màu, không còn prop chết.

---

### Task 1: Shared toolbar model + capabilities

**Files:**
- Create: `src/frontend/components/tool3d/viewerToolbarModel.ts`
- Modify: `src/frontend/components/tool3d/UnifiedCadToolbar.tsx`
- Test: `tests/unit/viewerToolbar.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
```ts
export type ViewerCapability =
  | 'fullscreen' | 'orthographic' | 'capture' | 'slicer'
  | 'measure' | 'boundingBox' | 'plates' | 'fit';
export interface ViewerCapabilities {
  fullscreen: boolean; orthographic: boolean; capture: boolean; slicer: boolean;
  measure: boolean; boundingBox: boolean; plates: boolean; fit: boolean;
}
export const PROXY_CAPABILITIES: ViewerCapabilities;
export const CAD_CAPABILITIES: ViewerCapabilities;
export interface ViewerDisabledReasons {
  measure?: string; boundingBox?: string; plates?: string; fit?: string;
}
export const PROXY_DISABLED_REASONS: ViewerDisabledReasons;
export type ViewerCadToolId = 'measure' | 'boundingBox' | 'plates' | 'fit' | 'capture' | 'slicer';
export interface ViewerCadToolItem {
  id: ViewerCadToolId; label: string; enabled: boolean; reason: string | null;
}
export function cadToolItems(
  capabilities: ViewerCapabilities,
  reasons: ViewerDisabledReasons
): ViewerCadToolItem[];
export interface ViewerCadToolHandlers {
  measure?: { active: boolean; onToggle: () => void };
  boundingBox?: { active: boolean; onToggle: () => void };
  plates?: { count: number; activeIndex: number; onSelect: (index: number) => void };
  fit?: { onRun: () => void };
  capture?: { onRun: () => void };
  slicer?: { active: boolean; onToggle: () => void };
}
```
- Toolbar props thêm `capabilities?: ViewerCapabilities`, `disabledReasons?: ViewerDisabledReasons`,
  `cadTools?: ViewerCadToolHandlers`.

- [ ] **Step 1: Write the failing test**

`tests/unit/viewerToolbar.test.ts`:
```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cadToolItems, PROXY_CAPABILITIES, CAD_CAPABILITIES, PROXY_DISABLED_REASONS } from '../../src/frontend/components/tool3d/viewerToolbarModel';

test('proxy: common tools enabled, CAD tools disabled with reasons', () => {
  const items = cadToolItems(PROXY_CAPABILITIES, PROXY_DISABLED_REASONS);
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(byId.capture.enabled, true);
  assert.equal(byId.slicer.enabled, true);
  assert.equal(byId.measure.enabled, false);
  assert.match(byId.measure.reason ?? '', /CAD thật/);
  assert.equal(byId.boundingBox.enabled, false);
  assert.equal(byId.plates.enabled, false);
  assert.equal(byId.fit.enabled, false);
});

test('CAD: every tool enabled and has no reason', () => {
  const items = cadToolItems(CAD_CAPABILITIES, {});
  assert.equal(items.length, 6);
  for (const item of items) {
    assert.equal(item.enabled, true, item.id);
    assert.equal(item.reason, null, item.id);
  }
});

test('labels are Vietnamese and stable', () => {
  const labels = cadToolItems(PROXY_CAPABILITIES, PROXY_DISABLED_REASONS).map((i) => i.label);
  assert.deepEqual(labels, ['Thước cặp', 'Khung bao', 'Bàn in', 'Căn vừa khung', 'Chụp ảnh PNG', 'Cắt lớp']);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test tests/unit/viewerToolbar.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `viewerToolbarModel.ts`**

`PROXY_CAPABILITIES = { fullscreen:true, orthographic:true, capture:true, slicer:true, measure:false, boundingBox:false, plates:false, fit:false }`.
`CAD_CAPABILITIES` all true. `PROXY_DISABLED_REASONS`:
- measure: `'Cần tệp CAD thật để đo kích thước — mô hình này chỉ là minh hoạ.'`
- boundingBox: `'Cần tệp CAD thật để hiện khung bao — mô hình này chỉ là minh hoạ.'`
- plates: `'Mô hình minh hoạ không có nhiều bàn in.'`
- fit: `'Cần kích thước bàn in và tệp CAD thật để căn vừa khung.'`

`cadToolItems` trả đúng thứ tự đo → khung bao → bàn in → căn vừa → chụp → cắt lớp; `enabled = capabilities[id]`; `reason = enabled ? null : reasons[id] ?? 'Chưa hỗ trợ trên mô hình này.'`.

- [ ] **Step 4: Extend `UnifiedCadToolbar.tsx`**

- Giữ nguyên nhóm chính hiện có; đổi nhãn fullscreen thành `'Mở toàn màn hình khung 3D'` / `'Thoát toàn màn hình khung 3D'`.
- Thêm nút `handyman` `aria-label="Mở công cụ CAD"` mở popover `role="dialog" aria-label="Công cụ CAD"`.
- Popover render `cadToolItems(...)`; item disabled dùng `aria-disabled="true"`, `disabled`, và hiện `reason` bằng text nhỏ bên dưới nhãn (không chỉ `title`).
- Item enabled gọi handler tương ứng trong `cadTools`; nếu handler thiếu thì item disabled với lý do chung.
- Đóng popover bằng nút `close`, click ngoài, hoặc Esc; focus trả về nút mở.
- Không đổi style nhóm chính; dùng `h-10 w-10 max-md:size-11`.

- [ ] **Step 5: Run test + typecheck**

Run: `npx tsx --test tests/unit/viewerToolbar.test.ts && npm run lint`
Expected: PASS, 0 lỗi.

---

### Task 2: Shared fullscreen hook + Esc priority

**Files:**
- Create: `src/frontend/components/tool3d/viewerEscape.ts`
- Modify: `src/frontend/components/tool3d/useModelViewerFullscreen.ts`
- Test: `tests/unit/viewerEscape.test.ts`

**Interfaces:**
- Produces:
```ts
export type EscapeTarget = 'fullscreen' | 'modal' | 'none';
export function resolveEscapeTarget(input: { isFullscreen: boolean; hasModal: boolean }): EscapeTarget;
```
- Hook giữ export `useModelViewerFullscreen({ isFullscreen, setIsFullscreen, rootWrapperRef })` để `ModelViewer3D` không phải đổi call site; thêm xử lý Esc capture-phase.

- [ ] **Step 1: Write the failing test**

`tests/unit/viewerEscape.test.ts`:
```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveEscapeTarget } from '../../src/frontend/components/tool3d/viewerEscape';

test('fullscreen wins over modal', () => {
  assert.equal(resolveEscapeTarget({ isFullscreen: true, hasModal: true }), 'fullscreen');
});
test('modal closes when not fullscreen', () => {
  assert.equal(resolveEscapeTarget({ isFullscreen: false, hasModal: true }), 'modal');
});
test('nothing to close', () => {
  assert.equal(resolveEscapeTarget({ isFullscreen: false, hasModal: false }), 'none');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test tests/unit/viewerEscape.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `viewerEscape.ts`**

Trả `'fullscreen'` nếu `isFullscreen`; ngược lại `'modal'` nếu `hasModal`; còn lại `'none'`.

- [ ] **Step 4: Update `useModelViewerFullscreen.ts`**

- Đổi listener `keydown` sang `document.addEventListener('keydown', handler, true)`.
- Khi `resolveEscapeTarget` trả `'fullscreen'`: `preventDefault()` + `stopPropagation()` + `stopImmediatePropagation()` nếu có; thoát native fullscreen hoặc set CSS fullscreen false.
- Khi trả `'modal'`/`'none'`: không làm gì để `<dialog>`/popover tự xử lý.
- Giữ cleanup đầy đủ; body lock như cũ.

- [ ] **Step 5: Run test + typecheck**

Run: `npx tsx --test tests/unit/viewerEscape.test.ts && npm run lint`
Expected: PASS.

---

### Task 3: `ThreeModelViewer` parity (proxy review)

**Files:**
- Modify: `src/frontend/components/ThreeModelViewer.tsx`
- Modify: `src/frontend/components/tool3d/modelViewerHelpers.ts`
- Test: `tests/unit/viewerModel.test.ts`

**Interfaces:**
- Thêm props:
```ts
variant?: 'review' | 'ambient';            // default 'review'
displayName?: string;
capabilities?: ViewerCapabilities;         // default PROXY_CAPABILITIES
disabledReasons?: ViewerDisabledReasons;   // default PROXY_DISABLED_REASONS
```
- Helper mới trong `modelViewerHelpers.ts`:
```ts
export function viewerHudText(input: { variant: 'review'|'ambient'; displayName?: string; isCad?: boolean }): { badge: string; name: string } | null;
export function slicerLabel(input: { isCad: boolean; percent: number }): string;
```

- [ ] **Step 1: Write the failing test**

`tests/unit/viewerModel.test.ts`:
```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewerHudText, slicerLabel } from '../../src/frontend/components/tool3d/modelViewerHelpers';

test('proxy HUD says minh hoạ + display name', () => {
  const hud = viewerHudText({ variant: 'review', displayName: 'Hộp IoT' });
  assert.equal(hud?.badge, 'MÔ HÌNH MINH HOẠ');
  assert.equal(hud?.name, 'Hộp IoT');
});
test('CAD HUD says tệp CAD', () => {
  const hud = viewerHudText({ variant: 'review', displayName: 'part.stl', isCad: true });
  assert.equal(hud?.badge, 'TỆP CAD');
});
test('ambient has no HUD', () => {
  assert.equal(viewerHudText({ variant: 'ambient', displayName: 'x' }), null);
});
test('proxy slicer never claims mm', () => {
  assert.equal(slicerLabel({ isCad: false, percent: 40 }), 'Cắt lớp mô phỏng 40%');
  assert.equal(slicerLabel({ isCad: true, percent: 40 }), 'Lớp in 40%');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test tests/unit/viewerModel.test.ts`
Expected: FAIL — exports missing.

- [ ] **Step 3: Implement helpers in `modelViewerHelpers.ts`**

`viewerHudText` trả `null` cho ambient; review: `{ badge: isCad ? 'TỆP CAD' : 'MÔ HÌNH MINH HOẠ', name: displayName?.trim() || (isCad ? 'Tệp CAD' : 'Mô hình 3D') }`.
`slicerLabel` trả đúng 2 chuỗi trên.

- [ ] **Step 4: Update `ThreeModelViewer.tsx`**

- Import `UnifiedCadToolbar`, `useModelViewerFullscreen`, capability constants, helpers.
- Thêm state `isFullscreen`, `cameraMode`, `orthoCameraRef`, `slicerActive` (default `false`), `activeCameraRef`.
- Render loop dùng camera đang active; resize cập nhật cả perspective và ortho; ortho dựng từ `container.clientWidth/Height` + khoảng cách camera.
- Fullscreen: `useModelViewerFullscreen`; wrapper thêm class fixed `inset-0 z-modal bg-surface` khi fallback CSS.
- Capture: render frame hiện tại rồi `toDataURL('image/png')`, download `VCUBE_3D_<displayName>.png`.
- Slicer: clipping plane theo bbox chiều cao model (không hardcode 30); chỉ hiện thanh dưới khi `slicerActive`; khi tắt, đặt plane constant = chiều cao model (không cắt); nhãn `slicerLabel({ isCad: false, percent })`.
- HUD: bỏ `showTitleBadge`; render `viewerHudText` ở trái trên khi review; ambient không HUD, không toolbar.
- Toolbar: `variant === 'review'` render `UnifiedCadToolbar` với `capabilities`, `disabledReasons`, handlers; `cadTools.capture`, `.slicer`; measure/bbox/plates/fit không có handler (toolbar tự khoá theo capability).
- Giữ `showLayerSlicer`? Bỏ prop này; thay bằng toggle trong toolbar. Cập nhật call site ở Task 6.
- `showGrid`, `autoRotate`, `color`, `wireframe` giữ nguyên.

- [ ] **Step 5: Run tests + typecheck + max-lines**

Run: `npx tsx --test tests/unit/viewerModel.test.ts && npm run lint && node scripts/check-max-lines.mjs --json`
Expected: PASS; file ≤800.

---

### Task 4: `/personalize` parity

**Files:**
- Modify: `src/frontend/components/personalize/PersonalizeModelViewer3D.tsx`
- Test: `tests/unit/viewerPersonalize.test.ts`

**Interfaces:**
- Thêm helper trong `viewerToolbarModel.ts`:
```ts
export type PersonalizeDock = 'slicer' | 'lid';
export function personalizeDock(input: { slicerActive: boolean }): PersonalizeDock;
```
- Props thêm `displayName?: string`.

- [ ] **Step 1: Write the failing test**

`tests/unit/viewerPersonalize.test.ts`:
```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personalizeDock } from '../../src/frontend/components/tool3d/viewerToolbarModel';

test('slicer replaces lid dock', () => {
  assert.equal(personalizeDock({ slicerActive: true }), 'slicer');
});
test('lid dock returns when slicer off', () => {
  assert.equal(personalizeDock({ slicerActive: false }), 'lid');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test tests/unit/viewerPersonalize.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `personalizeDock`**

Trả `'slicer'` khi `slicerActive`, ngược lại `'lid'`.

- [ ] **Step 4: Update `PersonalizeModelViewer3D.tsx`**

- Thay fullscreen tự viết bằng `useModelViewerFullscreen` (giữ class fixed fallback).
- Bỏ state `renderMode` nhánh `xray` không có UI; chỉ còn solid/wireframe.
- Thêm state `slicerActive`; bật `renderer.localClippingEnabled = true`; gắn clipping plane cho base/lid/accent materials; cập nhật constant theo slider 0–100 và bbox chiều cao; khi tắt đặt constant = chiều cao model (không cắt).
- Thêm capture PNG như Task 3.
- Dock dưới: dùng `personalizeDock`; slicer bar (nhãn “Cắt lớp mô phỏng”) khi bật, lid slider khi tắt.
- Toolbar: `capabilities={PROXY_CAPABILITIES}`, `disabledReasons={PROXY_DISABLED_REASONS}`, `cadTools={{capture, slicer}}`.
- HUD dùng `viewerHudText` với `displayName` (fallback “HỘP ARDUINO”/“MÔ HÌNH 3D”).

- [ ] **Step 5: Run tests + typecheck + max-lines**

Run: `npx tsx --test tests/unit/viewerPersonalize.test.ts && npm run lint && node scripts/check-max-lines.mjs --json`
Expected: PASS.

---

### Task 5: `/quote` chrome unification

**Files:**
- Modify: `src/frontend/components/tool3d/ModelViewerChrome.tsx`
- Modify: `src/frontend/components/tool3d/ModelViewer3D.tsx`
- Test: browser `/quote` (Task 7); no new unit test.

**Interfaces:**
- `ModelViewerChrome` nhận thêm `capabilities`, `disabledReasons`, `onCapture`, `onAutoFit`, `onSelectPlate` (đã có), `slicerActive`, handlers; hoặc giữ props hiện có và render `UnifiedCadToolbar` từ chúng.
- `ModelViewer3D` truyền `capabilities={CAD_CAPABILITIES}`.

- [ ] **Step 1: Replace custom toolbar block**

Trong `ModelViewerChrome.tsx`, xoá block toolbar tự viết (fullscreen/rotate/wireframe/ortho/bbox/measure/angles/plates/auto-fit/reset/capture/slicer) và render `UnifiedCadToolbar` với:
- `capabilities={CAD_CAPABILITIES}`, `disabledReasons={{}}`.
- `cadTools`: measure, boundingBox, plates (nếu `plates.length > 0`), fit, capture, slicer.
- Giữ HUD tên/FPS, drag-drop, WebGL recovery, caliper overlay, thanh scale/bed, nút clear measurement (nếu là overlay riêng).

- [ ] **Step 2: Preserve behaviour**

- Measure/bbox toggle vẫn gọi handler cũ.
- Plate select truyền `onSelectPlate`.
- Auto-fit gọi `handleAutoFit`; capture gọi `handleCaptureThumbnail`.
- Slicer: state `slicerActive` mặc định `true` để giữ UI hiện tại; toggle ẩn/hiện thanh dưới. Khi tắt, đặt clip plane constant = chiều cao model (không cắt); khi bật, tính lại theo `currentSlice`. Nhãn dùng `slicerLabel({ isCad: true, percent })`.
- Không đổi panel phân tích `Tool3DAnalysisPanel` (defect/compare ở nguyên).

- [ ] **Step 3: Typecheck + max-lines**

Run: `npm run lint && node scripts/check-max-lines.mjs --json`
Expected: PASS; `ModelViewer3D` không tăng dòng.

- [ ] **Step 4: Browser smoke `/quote`**

Mở `/quote`, tải STL mẫu; kiểm toolbar có đủ 4 góc + ortho + rotate + wireframe + reset + fullscreen; menu CAD có measure/bbox/plates/fit/capture/slicer; bật measure/bbox; chọn plate; capture tải PNG; slicer ẩn/hiện. Expected: không `pageerror`, không tràn ngang.

---

### Task 6: Call-site cleanup + ambient

**Files:**
- Modify: `src/frontend/views/ProductDetailView.tsx`
- Modify: `src/frontend/components/CadQuickViewModal.tsx`
- Modify: `src/frontend/components/services/ServiceShowcaseSection.tsx`
- Modify: `src/frontend/views/HomeView.tsx`
- Modify: `src/frontend/views/AssetLibraryView.tsx`
- Modify: `src/frontend/components/designer/DesignerUploadForm.tsx`
- Modify: `src/frontend/components/designer/DesignerModelsManagerTab.tsx`
- Modify: `src/frontend/views/PersonalizeView.tsx`
- Test: browser all surfaces (Task 7)

**Interfaces:**
- Consumes `ThreeModelViewer` props from Task 3.

- [ ] **Step 1: PDP**

- Bỏ state `isWireframe` + nút “Lưới khung” ngoài; bỏ prop `wireframe`.
- Bỏ chip ngoài “WebGL 360°”.
- Truyền `displayName={product.name}`, `variant="review"`.
- Giữ segmented “Khung 3D / Thư viện ảnh”.

- [ ] **Step 2: Quick view**

- Bỏ state/nút fullscreen cấp modal (`isFullscreen`, `fullscreen`/`fullscreen_exit`).
- Truyền `displayName={product?.name}`, `variant="review"`.
- Modal vẫn đóng bằng nút `close`; Esc do viewer xử lý trước.

- [ ] **Step 3: Home + Service showcase (ambient)**

- Home: `variant="ambient"`; bỏ nhãn nổi dưới-left (viewer không HUD ở ambient). Giữ color/model switcher ngoài.
- ServiceShowcase: bỏ state `wireframe`/`autoRotate` và cụm nút ngoài; main viewer + modal viewer `variant="ambient"`; bỏ nhãn “Mô hình minh họa (xoay 360°)”.
- Giữ color palette/dock hiện có.

- [ ] **Step 4: Asset Library + Designer previews**

- AssetLibraryView preview: `variant="review"`, `displayName={previewAsset.name}`.
- DesignerUploadForm: `variant="review"`, `displayName={selectedFile?.name}` (fallback “Tệp đang tải”).
- DesignerModelsManagerTab preview: `variant="review"`, `displayName={previewProduct.name}`.

- [ ] **Step 5: PersonalizeView**

- Truyền `displayName` (model label) xuống viewer; không đổi pricing.

- [ ] **Step 6: Typecheck + grep no duplicates**

Run: `npm run lint`
Run: `grep -rn "Lưới khung\|Wireframe" src/frontend/views/ProductDetailView.tsx src/frontend/components/services/ServiceShowcaseSection.tsx`
Expected: không còn nút wireframe ngoài; chỉ còn text mô tả nếu có.

---

### Task 7: QA toàn bộ 10 instance + gate

**Files:**
- Create: `docs/tasks/ui-3d-viewer-consistency/QA-REPORT.md` (evidence)
- No source changes.

- [ ] **Step 1: Offline gates**

Run: `npm run lint && npm run build && npm run test:unit && npm run check`
Expected: PASS, không hồi quy baseline.

- [ ] **Step 2: Browser matrix 390/768/1440**

Surfaces + expected:
| Surface | Route | Expected |
|---|---|---|
| PDP | `/products/:id` | review toolbar; không nút wireframe ngoài; fullscreen/ortho/capture/slicer; menu CAD khoá measure/bbox/plates/fit + lý do |
| Quick view | `/explore` → “Xem trước 3D” | review toolbar; 1 nút fullscreen (viewer); Esc: fullscreen → modal |
| `/quote` | `/quote` + STL | CAD toolbar; measure/bbox/plate/fit/capture/slicer bật; defect/compare chỉ trong panel |
| `/personalize` | `/personalize` | review toolbar; capture/slicer; slicer ẩn dock tách nắp; measure/bbox khoá |
| Asset Library | `/assets` → preview | review toolbar; HUD tên asset |
| Designer upload | `/designer/upload` | review toolbar; HUD tên tệp |
| Designer models | `/designer/models` → preview | review toolbar; HUD tên sản phẩm |
| Home hero | `/` | ambient: không toolbar, auto-rotate + chọn màu vẫn chạy |
| Service showcase | `/` section + modal | ambient: không toolbar/nút trùng; color palette chạy |

Mỗi surface: 0 `pageerror`, 0 tràn ngang, ARIA label VI, focus ring.

- [ ] **Step 3: Interaction checks**

- Fullscreen vào/ra ở 3 engine; Esc 1 lần chỉ thoát fullscreen; Esc lần 2 đóng modal (Quick view/Asset preview).
- Proxy: measure/bbox/plate/fit disabled, lý do hiển thị trong menu; không có số đo giả.
- `/quote`: measure cho số đo; bbox hiện; plate đổi; capture tải PNG; slicer ẩn/hiện.
- Personalize: slicer thay dock tách nắp; tắt slicer dock tách nắp trở lại.
- Ambient: không còn toolbar; auto-rotate vẫn chạy; chọn màu đổi màu.

- [ ] **Step 4: Write `QA-REPORT.md`**

Ghi từng surface × viewport, kết quả, ảnh/đo `scrollWidth`, `pageerror`, ghi chú khác biệt engine. Kết luận PASS/FAIL, không tô hồng.

- [ ] **Step 5: Report**

Liệt kê file đã sửa, gate, evidence, rủi ro còn lại; không commit.
