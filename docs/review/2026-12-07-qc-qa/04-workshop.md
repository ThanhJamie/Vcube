<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# QA — Workshop / Lab flow (`/lab`, onboarding → settings → queue → production/QC)

**Reviewer:** qa-workshop · **Task:** task-8 · **Date:** 2026-12-07
**Scope:** `LabRoute` / `LabDashboardShell` / `WorkshopOnboardingWizard` / `WorkshopSettingsView` (+7 tab) / `workshopService` façade + `src/backend/services/workshop/**` / queue + production store / `PrintJobDetail` / mock marketplace workshop paths.
**Mode:** `VITE_MOCK_MARKETPLACE=false` (live Supabase).

**Method / evidence**
1. `graphify query "workshop onboarding wizard lab dashboard queue production print job stages"` → located the 60-odd nodes, then read only cited files.
2. Source read: `LabRoute.tsx`, `WorkshopOnboardingWizard.tsx`, `WorkshopSettingsView.tsx`, `queueRowModel.ts`, `QueueTab.tsx`, 14 module `src/backend/services/workshop/*`, `productionRules.ts`, `useProductionStore.ts`, `Group5ProductionPanel.tsx`, `PrintJobDetail.tsx`, mock `qc.ts`/`print.ts`.
3. Migrations read: `20260901_baseline_schema.sql` (DDL + `fn_sync_material_on_inventory_log`), `20261010_harden_rls.sql` (orders/workshop RLS), `20261113_admin_containment.sql` (`fn_orders_stage_gate`), `20261114_w21_containment.sql` (`fn_orders_insert_guard`).
4. **Live DB (read-only SELECTs through MCP Supabase):** same project confirmed (`materials`=8, `printer_fleet`=7, `workshop_profiles`=2, `workshop_machines`=4, `workshop_materials`=4, `material_inventory_logs`=0, `orders`=6). Queried `pg_policies`, `pg_proc`, `pg_trigger`, `pg_constraint`, `information_schema.columns`.
5. `npm run test:unit` → **670 pass / 0 fail** (2.7 s).

Baseline data point: `material_inventory_logs` is **empty**, so the P0 below is latent-on-data but code-path-live — the first inventory slip a real workshop records will corrupt stock.

---

## 1. Flow inventory

| # | Surface | Entry | Component(s) | Data source |
|---:|---|---|---|---|
| 1 | `/lab`, `/lab/:tab` | `AppRoutes.tsx:492-493` → `labRouteElement` (`RoleGuard` roles `lab`/`workshop`/`admin`) | `LabRoute.tsx` → `LabDashboardShell` (`navConfig.ts:12-30`) | `workshopService.getWorkshopProfileByUserId` |
| 2 | Onboarding wizard | `LabRoute.tsx:90-105` gate `onboarding` | `WorkshopOnboardingWizard.tsx` (1.425 dòng, 4 step) | `saveWorkshopProfile`, `saveMyMachine`, `saveMyMaterial` |
| 3 | Dashboard shell | gate `ready` | `WorkshopSettingsView.tsx` (882) + `SettingsHeader`/`SettingsBanners`/`WorkshopStatsCards`/`DashboardPanelHost` | `getMyWorkshopProfile` |
| 4 | Tab `queue` | `/lab/queue` | `QueueTab.tsx` (715) + `QueueMobileCards` + `PrintJobDetail` + `queueRowModel` | `getMyQueueOrders(partnerId)` |
| 5 | Tab `machines` | `/lab/machines` | `MachinesTab` + `MachineModal` | `getMyMachines` / `saveMyMachine` / `setMyMachineStatus` |
| 6 | Tab `materials` + `audit_trail` | `/lab/materials`, `/lab/audit_trail` | `MaterialsTab`, `AuditTrailTab`, `MaterialModal`, `InventoryLogModal` | `getMyMaterials` / `saveMyMaterial` / `addMyInventoryLog` / `getMyInventoryLogs` |
| 7 | Tab `accessories` | `/lab/accessories` | `AccessoriesTab` + `AccessoryModal` | `getMyAccessories` / `saveMyAccessory` |
| 8 | Tab `warranty` | `/lab/warranty` | `WarrantyTab` | `warrantyService` (scope: `assigned_workshop_id`) |
| 9 | Tab `preferences` | `/lab/preferences` | `PreferencesTab` | `saveMyWorkshopProfile` |
| 10 | Admin side | `/admin` production | `Group5ProductionPanel` + `useProductionStore` | `dbService.getOrders` / `updateOrderStatus` / `assignOrderWorkshop` |
| 11 | Mock side | `/lab/*` khi `VITE_MOCK_MARKETPLACE=true` | `MockRfqQueue` (`QueueTab.tsx:525`), `MockJobLifecyclePanel` (`PrintJobDetail.tsx:333`), `useMockRfqQueue` | `sessionStorage` via `mock/{print,qc,store}.ts` |

Facade: `workshopService.ts` (128 dòng) delegate 1-1 to 14 module — **0 module workshop nào có nhánh `isMockMarketplace()`** (xác nhận bằng `grep -rn isMockMarketplace src` → không có match trong `src/backend/services/workshop/**`). Toàn bộ write path của xưởng **luôn** gọi Supabase.

---

## 2. State machines thực tế

### 2.1 Onboarding (`workshop_profiles.verified_status`)

```
(no row) ──submit──► Pending ──admin──► Verified
                        │                  │
                        └──admin──────────► Suspended
```
- Gate: `LabRoute.tsx:69` — `!found || verifiedStatus === 'Pending'` ⇒ wizard; mọi giá trị khác ⇒ dashboard.
- Insert: `saveWorkshopProfile` (`profiles.ts:81-135`) + upsert. RLS `vcube_workshop_profiles_owner_insert` yêu cầu `user_id = auth.uid() AND partner_id IS NULL AND verified_status='Pending'` (live policy, verified). Trigger `fn_protect_workshop_profile_privileged_columns` chặn owner đổi `partner_id`/`verified_status` khi UPDATE.
- **Resume: KHÔNG có.** State wizard là React state thuần (`WorkshopOnboardingWizard.tsx:149-186`), `initialData` chỉ prefill tên/địa chỉ/phone/email/region/điện (`:149-155`). `machines`/`materials` luôn bắt đầu `[]` (`:161`, `:185`). Không có draft storage.
- **Re-submit: có, nhưng không idempotent** — `:333` đọc hồ sơ cũ, `:347` dùng lại `id` (UPDATE hàng) ⇒ hồ sơ không nhân bản; NHƯNG `:378-420` insert lại **toàn bộ** máy/vật liệu (không truyền `id`) ⇒ nhân bản fleet/kho mỗi lần nộp lại.
- Trạng thái thiếu xử lý: **Suspended không bị chặn ở bất kỳ tầng nào** (xem W-04).

### 2.2 Job stages — HAI máy trạng thái khác nhau

**Live (8 nấc MES, `orders.status_stage_index` 0–7 + `orders.status`)**

| idx | `MES_PIPELINE_STAGES` (`OrderProgress.tsx:13-22`) | `status` ghi xuống (`constants.ts:27-36`) |
|---:|---|---|
| 0 | Đã nhận đơn | `pending_payment` |
| 1 | Duyệt tệp CAD | `processing` |
| 2 | Xếp bàn in | `processing` |
| 3 | Gia nhiệt máy | `processing` ← **biên vào in** (`PRINTING_STAGE_INDEX=3`) |
| 4 | Đang in 3D | `printing` |
| 5 | Xử lý bề mặt | `post_processing` |
| 6 | Đo kiểm QC | `packaging` |
| 7 | Xuất xưởng giao | `shipping`, rồi `completed` khi "Đã giao" |

Guards live: UI `productionRules.ts` (`canAcceptJob`/`canAdvanceTo`/`canMarkDelivered`) + service `queue.ts:38-77` (range 0–7, print-file gate) + DB `trg_orders_stage_gate` (BEFORE UPDATE: `new > old+1` → 42501; `new>old AND new>=3` → bắt buộc `payment_status='paid'`, chặn `cod`; service_role bypass) + `trg_orders_insert_guard` (INSERT: không `paid`, stage 0) + `fn_protect_order_privileged_columns` (owner chỉ được đổi `status`,`status_stage_index`,`layer_progress`,`updated_at`) + `orders_status_stage_index_range_chk` (0–7). **Đây là tầng chặn tốt nhất của toàn flow.**
- Không có "decline/reassign" phía live (chỉ mock có `reassignMockJob`, `declineQuote`).
- QC (nấc 6) **chỉ là nhãn** — không có cột dữ liệu QC; `qcInspectionPassed`/`qcNotes` là session-only ở `Group5ProductionPanel.tsx:225-235,1270`.

**Mock (4 nấc, `src/backend/marketplace/mock/qc.ts:73-79`)**

```
queued ─accept─► accepted(1) ─► printing(2) ─► qc(3) ─(QC pass)─► shipped(4)
                                     cancelled
```
`JOB_STATUS_LABELS` (`queueRowModel.ts:236-243`): `queued/accepted/printing/qc/shipped/cancelled`. Mock có `QC_REQUIRED`/`QC_REJECTED` gate, lưu `QcRecord`, `idempotencyKey` 6–128 ký tự. **Mock hứa nhiều hơn live**: QC bắt buộc trước ship + idempotency + tracking-less shipment; live không có cả ba.

### 2.3 Machine status

`MY_MACHINE_STATUSES = Free | Busy | Maintenance | Offline` (`constants.ts:39`), lưu `workshop_machines.status`. DB default lại là **`'active'`** và **không có CHECK** (live verified) ⇒ giá trị thứ 5 không thuộc enum UI.

---

## 3. Step-by-step trace (component → store → service → module → bảng)

| Bước | Component:line | Service call | Module:line | Bảng (cột ghi) | Guard |
|---|---|---|---|---|---|
| Mở `/lab` | `LabRoute.tsx:65` | `getWorkshopProfileByUserId` | `profiles.ts:76` → `:37` | `workshop_profiles` (`*`, RLS owner_read/public_read) | chỉ check `Pending` |
| Nộp wizard | `Wizard:298-436` | `saveWorkshopProfile` | `profiles.ts:129` upsert | `workshop_profiles` (`workshop_name`,`address`,`region`,`total_machines`,`active_machines_now`,contact…) | client validation + RLS owner_insert/update + trigger cột đặc quyền |
| Lưu máy | `Wizard:390`, `SettingsView:handleSaveMachine:378` | `saveMyMachine` | `machines.ts:135-175` | `workshop_machines` (`name`,`brand`,`model`,`technology`,`bed_dimensions`,`status`,`hourly_rate`) | `workshopId` bắt buộc; `.select('id')` phát hiện RLS 0-hàng |
| Lưu vật liệu | `SettingsView:handleSaveMaterial:476` | `saveMyMaterial` | `materials.ts:152-195` | `workshop_materials` (`name`,`type`,`color`,`current_stock_grams`,`low_stock_threshold_grams`,`price_per_kg`,`stock_status`) | `parseRateInput` chặn âm (`helpers.ts:31-36`) |
| Ghi phiếu kho | `SettingsView:handleSaveLog:562` | `addMyInventoryLog` | `inventory.ts:140-214` | INSERT `material_inventory_logs` → **trigger** → UPDATE `workshop_materials.current_stock_grams` (2 lần, xem W-01) | UI `grams > 0`; DB CHECK `action` only |
| Đổi trạng thái máy | `SettingsView:handleMachineStatus:428` | `setMyMachineStatus` | `machines.ts:177-197` | `workshop_machines.status` | không ai |
| Nhận việc / tiến nấc | `SettingsView:applyStage:208-243` + `QueueTab:438` | `updateMyOrderProgress` | `queue.ts:37-113` | `orders` (`status`,`status_stage_index`,`layer_progress`) | UI 4 lớp + service print-gate + DB stage gate |
| Đã giao | `SettingsView:handleMarkDelivered:275-312` | `updateMyOrderProgress(status='completed')` | `queue.ts:107` → `inventory.ts:246` | `orders.status` + INSERT log Export + UPDATE stock | UI `canMarkDelivered`; DB: same-stage ⇒ không kiểm |
| Layer % | `SettingsView:handleSaveLayerProgress:311` | `updateMyOrderProgress` | `queue.ts` | `orders.layer_progress` (clamp 0–100) | `canSaveLayerProgress` |
| Admin chuyển nấc | `Group5ProductionPanel.tsx:303-305` | `dbService.updateOrderStatus` | `database.ts` | `orders.status_stage_index` | DB stage gate (admin KHÔNG bypass) |
| Admin phân bổ xưởng | `Group5ProductionPanel.tsx:359` | `assignOrderWorkshop` | `database.ts:405` | `orders.assigned_workshop_id` | không kiểm `verified_status` |

---

## 4. Data integrity risks (stock / assignment / booking)

### 4.1 Tồn kho bị trừ/cộng **HAI LẦN** — P0
Trigger DB đã tự cập nhật tồn khi insert log:

`20260901_baseline_schema.sql:1482-1515` → `fn_sync_material_on_inventory_log()`: `Import` ⇒ `+grams`, `Export` ⇒ `greatest(0, stock-grams)`; gắn `AFTER INSERT ... FOR EACH ROW` (`:1515`). **Có thật trên live DB** (`pg_trigger` + `pg_proc` verified).

Service lại tự tính và UPDATE thêm một lần (`inventory.ts:157-164` insert log → `:167-171` đọc tồn *sau* trigger → `:187-201` update tồn):

```
Export 100 g, tồn 1000 g
  1. INSERT log(Export,100)        → trigger: stock = 900
  2. app đọc stock = 900           → newStock = max(0, 900-100) = 800
  3. UPDATE stock = 800            ✗ đúng phải là 900
Import 100 g, tồn 1000 g ⇒ 1200 g ✗ (đúng 1100)
```
Hệ quả kép: `deductMaterialsForCompletedOrder` (`inventory.ts:345-352`) dùng lại `addMyInventoryLog` cho **mỗi item** ⇒ đơn hoàn thành trừ kho **gấp đôi** gram thực. Import ⇒ tồn phồng gấp đôi ⇒ xưởng tưởng đủ nguyên liệu để nhận đơn không in được.

Ghi chú phụ trong cùng bug: trigger `Export` chỉ set `LowStock` khi về 0 (không `OutOfStock`) — hiện bị UPDATE của app che mất; nếu bỏ UPDATE của app (hướng sửa) thì phải sửa luôn nhánh này.

### 4.2 Trừ kho lần hai khi "Đã giao" bị lặp — P1
`queue.ts:107-113` trừ kho khi `input.status === 'completed'`, không kiểm trạng thái **cũ**. DB cho phép ghi `7 → 7` (gate chỉ chặn `new > old+1`). Không có idempotency key/unique ledger. Retry timeout, 2 tab, hay gọi API lại ⇒ trừ kho lần nữa. Mock có `idempotencyKey`; live không có.

### 4.3 Trừ kho phụ thuộc **ai bấm nút** — P1
Chỉ đường `workshop` (`queue.ts` → `deductMaterials…`) mới trừ kho. Admin hoàn tất đơn qua `dbService.updateOrderStatus` ⇒ **không trừ kho**. Cùng một trạng thái cuối, hai hệ quả kho khác nhau.

### 4.4 Double-booking máy: **không tồn tại mô hình** — P2 (không phải chặn thiếu, mà là thiếu hẳn)
`orders.assigned_printer_id` có trong DDL (`baseline:685`) và **chỉ được đọc**: `shared.ts:150`, `queue.ts:23`, `MachinesTab.tsx:26`, `QueueTab.tsx:696`. Không có writer nào trong `src` (grep 0 kết quả trừ mock default `null` ở `Group5ProductionPanel.tsx:115`). ⇒ "máy đang in đơn nào" không biểu diễn được; card "Chưa gắn máy" luôn hiện (`QueueTab.tsx:696`). Rủi ro thực tế hiện tại: cùng một xưởng nhận N đơn mà không ai biết công suất — ai cũng bấm tiến nấc được.

### 4.5 Tồn âm
- DB: `workshop_materials.current_stock_grams` **không có CHECK >= 0** và trên live là **nullable** (migration nói `not null default 0`, live `YES/null` — drift khác).
- App: `Math.max(0, …)` (`inventory.ts:184`, trigger `greatest(0,…)`) ⇒ không âm, nhưng **kẹp im lặng về 0** = che thiếu hụt (không báo "thiếu 250 g").
- Đường vòng: `saveMyMaterial` (`materials.ts:152`) không validate số; UI chặn âm, DB không ⇒ gọi API trực tiếp ghi được số âm.

### 4.6 Hồ sơ trùng & "latest" mâu thuẫn — P1
`profiles.ts:37` `order('created_at', ascending)` + `:76-79` `find` ⇒ **hàng CŨ NHẤT** cho gate/wizard; `profiles.ts:166` `descending` + `rows[0]` ⇒ **hàng MỚI NHẤT** cho dashboard. Không có unique `user_id`. Với `duplicateCount > 1` (banner `SettingsBanners.tsx:35-45` đã cảnh báo), wizard sửa hàng cũ trong khi dashboard hiển thị hàng mới.

### 4.7 Phân bổ đơn không kiểm trạng thái xưởng — P1
`orders.assigned_workshop_id` là `text` (không FK). `assignOrderWorkshop` không kiểm `verified_status`/tồn tại. Admin gán được cho xưởng `Suspended` hoặc `partner_id` trùng nhiều hồ sơ ⇒ 2 xưởng cùng đọc/sửa 1 đơn (`current_workshop_partner_id()` không unique ⇒ 2 profile trùng `partner_id` đều qua policy).

### 4.8 Ghi kho phụ (out-of-scope nhưng cùng bảng)
`useWorkshopAdminStore.updateMaterialStock`/`addMaterial` (`:246-305`) chỉ sửa mảng RAM, không ghi DB; `store.materials` khởi tạo `[]` và không có fetch `workshop_materials`. Nút ±g trên `/admin` "Vật liệu" là cosmetic.

---

## 5. Defects

| ID | Sev | Symptom | Repro | file:line | Root cause | Mock impact | Fix size |
|---|---|---|---|---|---|---|---|
| **W-01** | **P0** | Mỗi phiếu kho/auto-deduct đổi tồn **2 lần**; ledger ≠ tồn; Export trừ gấp đôi | `/lab/materials` → Ghi phiếu **Export 100 g** cho vật liệu 1000 g → tồn còn **800** (đúng 900). Hoặc hoàn thành đơn có `weightGrams` → trừ 2× | `inventory.ts:157-164` rồi `:187-201`; `20260901_baseline_schema.sql:1482-1515` (trigger live) | Hai writer cho cùng bất biến: trigger AFTER INSERT + service tự RMW tồn | Mock không đi đường này; mock sessionStorage tự chứa stock ⇒ sai lệch mock↔live | **S** (~15 dòng: bỏ UPDATE, re-read trả `newStockGrams`) |
| **W-02** | **P1** | Lặp "Đã giao" ⇒ trừ kho lần 2; không idempotent | Gọi `updateMyOrderProgress({status:'completed'})` 2 lần (retry/2 tab) → 2 phiếu Export | `queue.ts:107-113`; gate chỉ chặn `new>old+1` (`20261113:…`) | Side-effect khoá theo *giá trị* status, không theo *transition*; 0 idempotency key | Mock CÓ chặn (`idempotencyKey`, `ALREADY_SHIPPED`) — live thiếu | **M** (đọc old status + unique ledger) |
| **W-03** | **P1** | Nộp lại onboarding nhân bản toàn bộ máy/vật liệu; `total_machines` trôi | Wizard → thêm 2 máy → Nộp → bấm stepper về step 2 → Nộp lần 2 → **4 hàng** `workshop_machines` | `WorkshopOnboardingWizard.tsx:378-420`; `:161,185` (state luôn rỗng); `:149-155` (initialData chỉ profile) | Insert không `id`; wizard không load fleet/kho đã lưu; không có bước replace | `/lab` mock không bao giờ vào wizard (gate `ready`) ⇒ không thấy | **M** (load existing + upsert) |
| **W-04** | **P1** | Xưởng `Suspended` **vẫn dùng full MES**: nhận việc, tiến nấc, hoàn tất, trừ kho | Admin đặt `Suspended` → xưởng F5 `/lab` → dashboard mở; bấm tiến nấc **thành công** | `LabRoute.tsx:69` (chỉ xét `Pending`); `harden_rls.sql:820-825` (policy không xét `verified_status`); `SettingsHeader.tsx:25,33` (chỉ hiện nhãn) | "Suspended" là trạng thái hiển thị, không có tầng cưỡng chế (UI/RLS/trigger) | Mock profile `Verified` ⇒ không phủ | **S–M** (gate UI + service + RLS `='Verified'`) |
| **W-05** | **P1** | Trùng hồ sơ: gate/wizard đọc hàng CŨ, dashboard đọc hàng MỚI ⇒ sửa hàng vô hình | Tạo 2 `workshop_profiles` cùng `user_id` → `/lab` vào dashboard theo hàng mới; wizard resubmit UPDATE hàng cũ | `profiles.ts:37-39` + `:76-79` vs `:154-176` | Không có `unique(user_id)`; hai định nghĩa "mới nhất" ngược nhau | Không phủ | **S** (thống nhất order + index) |
| **W-06** | **P1** | Trừ kho chỉ xảy ra khi **xưởng** bấm "Đã giao"; admin hoàn tất ⇒ kho không trừ | Admin kanban đẩy đơn tới `completed` → `material_inventory_logs` không có phiếu, tồn không đổi | `Group5ProductionPanel.tsx:303-305`; chỉ `queue.ts:107` gọi deduct | Side-effect nghiệp vụ nằm trong 1 client path thay vì DB/RPC | Mock không mô phỏng kho | **M** (trigger/RPC khi transition) |
| **W-07** | **P2** | Máy `Busy` bị "thả" bằng 1 click; không máy nào gắn đơn | `/lab/machines` → máy đang `Busy` → click badge → thành `Free`; mọi card hiện "Chưa gắn máy" | `MachinesTab.tsx:86` (`next = Free?'Maintenance':'Free'`); 0 writer `assigned_printer_id` | Không có mô hình machine↔order; status là cờ tay | Mock không có fleet | **L** (assignment + guard) |
| **W-08** | **P2** | Drift enum trạng thái máy: DB default `'active'` không thuộc `Free/Busy/Maintenance/Offline`; hiện badge thô | Insert `workshop_machines` không set status (DB default) → UI render `active` không style/nhãn | `baseline_schema.sql:950`; `constants.ts:39-46`; `MachinesTab.tsx:84-91`; live `column_default='active'` | Không có CHECK + 2 nguồn enum | Mock không có fleet | **S** (migration default+CHECK) |
| **W-09** | **P2** | Sửa tồn trực tiếp trong MaterialModal ⇒ **không có phiếu Sổ kho**; ledger không giải thích được tồn; onboarding ghi tồn ban đầu cũng 0 phiếu | `/lab/materials` sửa "Tồn kho" 1000→500 → Lưu → tab `audit_trail` trống | `WorkshopSettingsView.tsx:476-505` → `materials.ts:152-170`; wizard `:406-420` | Tồn sửa bằng đường ghi đè tuyệt đối, không bắt buộc qua log | Mock không đi đường này | **M** (buộc Adjustment log) |
| **W-10** | **P2** | API "cũ" của service nhắm cột **không tồn tại**; lỗi bị `catch` rồi rơi về `SEED_*` + `localStorage` (vi phạm "0 cache DB trong localStorage") | `workshopService.getWorkshopMachines()` → PostgREST lỗi cột → trả seed/localStorage; `saveWorkshopMachine` fail | `machines.ts:24-46,53-119`; `materials.ts:24-46,54-133`; `inventory.ts:17-119`; live `information_schema` xác nhận 12 cột không tồn tại (`machine_name`,`machine_type`,`avg_power_kw`,`purchase_price`,`lifetime_hours`,`current_job_id`,`build_volume_mm`,`material_name`,`material_type`,`color_hex`,`color_name`,`density`) | Tách façade giữ lại surface pre-schema; hiện **0 caller** (chỉ wizard/LabRoute dùng hàm `profile`) | n/a | **S** (xoá dead API) |
| **W-11** | **P3** | Refresh giữa wizard mất step + toàn bộ máy/vật liệu đã nhập | Đang ở step 3, F5 → về step 1, danh sách rỗng | `WorkshopOnboardingWizard.tsx:149-186`; không có sessionStorage draft | Chỉ giữ React state | Mock không vào wizard | **M** |
| **W-12** | **P3** | Copy nói COD được phép, trong khi luật chặn COD | Toast/nút: "chỉ đơn COD mới được nhận trước khi thu tiền", "(COD được phép)", "COD được phép bắt đầu sản xuất trước khi thu" | `queueRowModel.ts:94,159`; `useProductionStore.ts:200-206`; luật thật `productionRules.ts:36` + DB `paid` bắt buộc | Copy cũ chưa cập nhật theo D4 | Mock gate dùng `paid` riêng | **S** |
| **W-13** | **P3** | `saveWorkshopProfile` sinh id không phải UUID nếu caller không truyền `id` | Gọi service không `id` → `ws_<ts>_<rand>` → Postgres `invalid input syntax for type uuid` | `profiles.ts:83`; `workshop_profiles.id uuid` (live) | Fallback id kiểu cũ còn sót | n/a | **S** |
| **W-14** | **P3** | Migration drift: policy owner cho `workshop_machines`/`workshop_materials` **chỉ có trên live**, không có trong chuỗi 16 migration (chỉ nằm trong `v_keep` allowlist) ⇒ DB dựng mới bằng migrations sẽ 42501 khi xưởng lưu máy/vật liệu | So `pg_policies` live (có 2 policy) với `grep` migrations (0 creator) | `harden_rls.sql:1287` (chỉ v_keep); live verified | Allowlist có tên policy chưa từng được tạo | n/a | **S** |

**Tổng: P0 = 1 · P1 = 5 · P2 = 4 · P3 = 4 (14 defect).**

Phân loại "ai chặn":
- **UI chặn, DB không**: W-02 (double deduct), W-07 (Busy→Free), W-09 (sửa tồn không log), số âm qua API.
- **DB chặn, UI không cần**: nhảy nấc >+1, nấc ≥3 khi chưa `paid`, COD ở nấc ≥3, owner đổi cột đặc quyền đơn/hồ sơ (đều 42501) — **đây là phần chắc nhất**.
- **Không ai chặn**: W-01 (double-apply), W-04 (Suspended), W-06 (deduct theo actor), W-05 (latest mâu thuẫn), W-14 (policy drift).

---

## 6. Missing states

| Tình huống | Hiện tại | Đánh giá |
|---|---|---|
| Queue rỗng, chưa có `partner_id` | `QueueTab.tsx:505-512` EmptyState riêng + `applyStage` chặn `!partnerId` (`SettingsView:212`) | ✅ |
| Queue rỗng, có `partner_id` | `QueueTab.tsx:487` EmptyState | ✅ |
| Fleet rỗng / chưa có vật liệu / chưa có phụ kiện | `MachinesTab:150`, `MaterialsTab:160`, `AccessoriesTab` EmptyState | ✅ |
| Lỗi RLS khi đọc | `machinesError`/`materialsError`/`logsError`/`ordersError` truyền vào `DataTable error=` | ✅ |
| Chưa có hồ sơ xưởng | `SettingsMissingProfile` | ✅ |
| Ghi phiếu kho khi tồn chưa cập nhật | `res.stockUpdated === false` → toast warning riêng (`SettingsView:598`) | ✅ (trung thực) |
| Chưa ghi được máy trong wizard | Đếm `machineFails`/`materialFails` → toast nói đúng số chưa lưu (`Wizard:434-443`) | ✅ |
| **Suspended** | Không có màn hình/khoá nào | ❌ W-04 |
| **Resume wizard** | Không có draft; refresh mất dữ liệu | ❌ W-11 |
| **Mock mode ở tab machines/materials/accessories/preferences** | Tab render rỗng nhưng **mọi handler vẫn gọi service live** với `workshopKey='demo-workshop-profile-a'` (không phải UUID) ⇒ `invalid input syntax for type uuid` | ❌ (P2 mock) |
| Lỗi tải catalog gợi ý (`printer_fleet`,`materials`) | `fleet`/`mats` bỏ qua `error`, im lặng rỗng (`SettingsView:184-199,188-191`) | ⚠️ P3 |
| Thông báo/telemetry khi đổi nấc | Không gửi (copy nói rõ "Không có thông báo nào được gửi thêm") | ⚠️ product gap, trung thực |

---

## 7. Mock readiness verdict: ⚠️ (dùng được cho queue/QC demo, hỏng phần còn lại của `/lab`)

**Đúng / dùng được**
- Mock giữ **máy trạng thái job riêng** (queued→accepted→printing→qc→shipped/cancelled) có QC bắt buộc + `idempotencyKey` + chặn xưởng B sửa job xưởng A (`mock/qc.ts`), test đầy đủ (`mockQc`, `mockPrintRfq`, `mockPrintQuote`, `mockPipeline`, `mockStatusMapping`).
- `/lab` mock gate sẵn `ready` với `MOCK_LAB_PROFILE` (`LabRoute.tsx:46-52`), không gọi Supabase.
- `QueueTab.tsx:525` chuyển hẳn sang `MockRfqQueue` (RFQ → báo giá → nhận việc → QC → giao).

**Sai / hỏng**
1. **Không demo được onboarding**: mock bỏ qua wizard hoàn toàn ⇒ 3/4 câu chuyện của flow này (đăng ký → chờ duyệt → mở dashboard) không diễn được.
2. **Tab machines/materials/accessories/preferences là ngõ cụt**: hiển thị rỗng (load bị `if (mockMode) return`) nhưng **handler vẫn gọi Supabase live** với id demo không phải UUID (`SettingsView:378-740`; `machines.ts:135`, `materials.ts:152`, `inventory.ts:140`). Bấm "Lưu" ⇒ lỗi uuid. Không có nhánh mock cho các tab này.
3. **Mock hứa QC/tracking mà live không có**: `QcRecord` + gate `QC_REQUIRED` không tồn tại ở live (không có cột QC); "Đã gửi đi" mock không có tracking, live cũng không — nhưng mock gọi đây là trạng thái riêng của job, live không có.
4. **Hai bộ nhãn lệch**: mock 6 status job (`JOB_STATUS_LABELS`) vs live 8 nấc MES — cùng một màn `/lab/queue`, hai taxonomy khác nhau.

⇒ Mock **không phải** proxy đáng tin cho luồng workshop; chỉ dùng được để trình diễn hàng đợi RFQ + QC.

---

## 8. Test gaps

`npm run test:unit` → **670 pass / 0 fail**. Nhưng với flow này, coverage gần như chỉ ở tầng *helper thuần*:

**Có test**
- `productionRules.test.ts` — `canStartProduction`/`canSaveLayerProgress`/`canStartPrinting`
- `queueRowModel.test.ts` — ma trận nút nấc, cổng tệp in, `queueStageButton`/`queueStageLockNote`
- `printFileReadiness.test.ts`, `printFileCallSites.test.ts`
- `mockQc.test.ts`, `mockPrintRfq.test.ts`, `mockPrintQuote.test.ts`, `mockPipeline.test.ts`, `mockStatusMapping.test.ts` (mock only)

**KHÔNG có test (grep `addMyInventoryLog|deductMaterials|computeStockStatus|saveMyMachine|getMyQueueOrders|updateMyOrderProgress` trong `tests/` → 0 kết quả)**
- ❌ Toàn bộ `src/backend/services/workshop/**` (14 module, ~112 KB): stock math, `deductMaterials`, RMW non-atomic, `partner_id`→uuid resolve, `duplicateCount`
- ❌ Tương tác **trigger DB ↔ service** (chính là W-01) — không có test nào, và unit test thuần cũng không bắt được; cần integration test chạy Supabase
- ❌ `WorkshopOnboardingWizard`: validation, resubmit, đếm fail khi lưu máy/vật liệu
- ❌ `WorkshopSettingsView`: handler 8 nhóm (stage/machine/material/log/accessory/preferences)
- ❌ `LabRoute` gate matrix (no row / Pending / Verified / **Suspended** / lỗi đọc)
- ❌ Idempotency của "Đã giao" + trừ kho
- ❌ Migration chain reproducibility (W-14) — cần test "DB trắng từ 16 migration rồi so `pg_policies`"

---

## 9. Top 5 priorities

1. **W-01 (P0)** — Bỏ UPDATE tồn trong `addMyInventoryLog`, để trigger là writer duy nhất; sửa luôn `Export → OutOfStock` ở trigger; thêm integration test Export 100 g / 1000 g ⇒ 900 g. *Không sửa thì mọi số tồn kho của xưởng vô nghĩa.*
2. **W-02 + W-06 (P1)** — Đưa việc trừ kho về **DB** (trigger/RPC khi `status` chuyển sang `completed`, kèm idempotency key/unique ledger), để retry không trừ lại và admin hoàn tất cũng trừ kho.
3. **W-04 + W-14 (P1/P3)** — Cưỡng chế `Suspended`: chặn ở gate `/lab`, ở service, và ở RLS (thêm `verified_status='Verified'` vào policy `vcube_orders_workshop_update_progress`); đồng thời đưa 2 policy owner `workshop_machines/materials` vào chuỗi migration để DB dựng mới không hỏng.
4. **W-03 + W-05 (P1)** — Wizard phải nạp fleet/kho đã lưu rồi upsert theo `id` (hết nhân bản khi nộp lại), và thống nhất "hồ sơ mới nhất" + `unique(user_id)` để gate/wizard/dashboard cùng một hàng.
5. **W-07 + W-09 (P2)** — Trước khi mở "phân bổ máy", viết `assigned_printer_id` + guard chống gán trùng/đang bận (nếu không thì đừng hiển thị "máy đang in"); và bắt mọi thay đổi tồn đi qua phiếu kho (Adjustment) để tab "Sổ kho" giải thích được tồn.

**Ghi chú vận hành:** `material_inventory_logs` đang 0 hàng ⇒ W-01 chưa làm hỏng số nào; ưu tiên sửa **trước** khi xưởng thật bắt đầu ghi phiếu kho hoặc hoàn tất đơn có `weightGrams`.
