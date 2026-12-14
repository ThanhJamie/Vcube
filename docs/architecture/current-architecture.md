<!-- doc-meta: status=active; verified=2026-12-14; owner=lead; kind=architecture -->
# VCUBE — kiến trúc hiện tại (sơ đồ)

> **Đo tại HEAD `4d86a17` + working tree 14/12/2026.** Số liệu DB đếm từ migration/source (2026-12-14);
> live DB chưa query lại trong đợt này — nhãn `FACT` là source, runtime vẫn `NOT RUN`.
> **33 bảng** (+1 bảng backup tay `_bak_designer_profiles_20260924`), **2 view**,
> **32 function**, **16 migration**, **97 policy bảng**, **14 policy storage**, **2 bucket**.
> UI: **32 route (24 màn + 8 redirect)**, `App.tsx` **354 dòng**, 6 Zustand store, 23 primitive.
> Test: **690 test / 57 file**. Không có Next.js runtime — Vite SPA tĩnh.
>
> Nhãn: `FACT` = đọc source/migration hôm nay (không query live DB trong đợt này) · `NOT RUN` = chưa có bằng chứng runtime (JWT/Storage/thanh toán thật).

---

## 1. Bối cảnh hệ thống (C4 — level 1)

```mermaid
flowchart TB
  subgraph Actors["4 vai trò"]
    B["Buyer<br/>khách + guest"]
    D["Designer"]
    W["Workshop / Lab"]
    A["Admin / VCUBE"]
  end

  SPA["VCUBE SPA<br/>React 19 + Vite 6<br/>32 route · 3 console"]
  SB["Supabase<br/>Postgres + Auth + Realtime + Storage"]
  PAY["Thanh toán thủ công<br/>VietQR / chuyển khoản<br/>(admin xác nhận)"]
  HOST["Static host<br/>Vercel (framework=vite)"]
  SHIP["VCUBE QC + vận chuyển<br/>(ngoài hệ thống)"]

  B --> SPA
  D --> SPA
  W --> SPA
  A --> SPA
  SPA -->|"PostgREST + RPC + Realtime"| SB
  SPA -->|"signed URL (60s)"| SB
  B -.->|"chuyển khoản"| PAY
  A -->|"confirm_payment_atomic"| SB
  SPA --> HOST
  W -.->|"bàn giao"| SHIP
  SHIP -.-> B
```

- **Không có backend riêng**: mọi ghi dữ liệu đi qua PostgREST/RPC của Supabase; secret key chỉ dùng server-side (script/seed).
- **Auth**: Supabase Auth → `auth.uid()`; vai trò đọc từ `public.user_profiles.role` (không dùng `user_metadata`).

---

## 2. Frontend — phân lớp

```mermaid
flowchart LR
  subgraph Shell["Shell & chrome"]
    H["Header 80px<br/>storefront"]
    TOP["Topbar 56px + SideNav<br/>console"]
    FAB["FAB + toast + footer"]
  end

  subgraph Routes["Routes — AppRoutes.tsx"]
    R1["Storefront<br/>/, /explore, /products/:id, /personalize, /quote"]
    R2["Transaction<br/>/cart, /checkout, /order-success, /tracking, /orders, /assets"]
    R3["Consoles<br/>/designer, /lab, /admin (6 route)"]
    R4["Auth + 404 + alias redirect"]
  end

  subgraph State["State"]
    Z["6 Zustand store<br/>cart · ui · customer-admin<br/>designer-admin · production · workshop-admin"]
    AUTH["AuthContext<br/>role từ user_profiles"]
    HOOKS["6 hooks<br/>useCatalogData · useSiteSettings · useOrdersData<br/>useAppNavigation · useSettings · useInViewport"]
  end

  subgraph UI["UI layer"]
    P["23 primitive<br/>Button/Card/Field/DataTable/Modal..."]
    V["Views + components"]
  end

  subgraph Data["Data access"]
    SVC["17 service<br/>orderService · orderGateway · orderMoney<br/>delivery · asset · workshop façade (14 module)"]
    CL["supabase/client.ts<br/>sb_publishable_…"]
  end

  R1 --> V
  R2 --> V
  R3 --> V
  R4 --> V
  V --> P
  V --> HOOKS
  HOOKS --> Z
  V --> AUTH
  HOOKS --> SVC
  V --> SVC
  SVC --> CL
  CL -->|"PostgREST / RPC"| DB[(Supabase)]
  H --> R1
  TOP --> R3
  FAB --> R1
```

**Quy tắc đang áp:** component không gọi Supabase trực tiếp; mọi truy cập DB qua `src/backend/services/*` hoặc `src/backend/supabase/*`.

**Không có `catalogService`/`pricingService`:** catalog qua `useCatalogData` + `database.ts`; giá ở `src/utils/pricingEngine.ts`.

**Mock-first (`VITE_MOCK_MARKETPLACE=true`, mặc định tắt):** catalog/đơn/settings đọc qua `getMarketplace()` — `MarketplacePort` ở `src/backend/marketplace/ports.ts`, adapter state trong sessionStorage. Live mode giữ nguyên `dbService`/RPC. 31 deep-import `marketplace/mock/*` ở 17 file là nợ seam W0.

---

## 3. Luồng đặt đơn + cấp quyền file (hiện tại)

```mermaid
sequenceDiagram
  autonumber
  actor U as Buyer / Guest
  participant C as CheckoutView
  participant G as orderGateway
  participant DB as Postgres (RPC/trigger)
  participant F as finalize_digital_delivery
  participant S as Storage cad-files

  U->>C: chọn giỏ + địa chỉ + phương thức
  C->>G: createOrder(orderDraft, idempotencyKey)
  alt VITE_ATOMIC_ORDER=true
    G->>DB: create_order_atomic(p_order,p_items,key)
  else mặc định (legacy)
    G->>DB: saveOrder (PostgREST insert fields)
  end
  DB-->>DB: trigger giá digital (#16)<br/>pricing_source=server|mixed|legacy
  DB-->>DB: trigger insert guard<br/>cấm paid / stage>0
  DB-->>G: order_id + secure_access_token
  G-->>C: Order đã lưu

  U->>C: chuyển khoản VietQR
  Note over U,DB: Admin xác nhận thủ công
  Admin->>DB: confirm_payment_atomic(order, ref)
  DB->>F: cấp file trong cùng transaction
  F-->>DB: chỉ cấp khi pricing_source in (server,mixed)<br/>+ order paid + chưa revoked
  U->>S: get_my_order_files + signed URL 60s
```

**Giới hạn đã biết (FACT):**
- Kênh **in** vẫn lấy giá client (trigger chỉ ép dòng digital; quote xưởng chưa có).
- `VITE_ATOMIC_ORDER` **chưa bật** ⇒ mặc định legacy; RPC atomic có sẵn.
- Guest checkout: anon chỉ còn quyền INSERT `orders` (revoke SELECT/UPDATE/DELETE từ #16).
- Refund: **full-only**, idempotent theo amount, conflict `23505` nếu amount khác; revoke toàn bộ `order_files`.

---

## 4. Vòng đời đơn in (8 nấc) + cổng chặn

```mermaid
stateDiagram-v2
  [*] --> N0: tạo đơn (stage 0)
  N0: 0 Chờ thanh toán
  N1: 1 Chuẩn bị CAD
  N2: 2 Cắt lớp
  N3: 3 Đang in
  N4: 4 Hậu kỳ
  N5: 5 QC
  N6: 6 Đóng gói
  N7: 7 Đang giao
  N0 --> N1
  N1 --> N2
  N2 --> N3: cần paid + không COD
  N3 --> N4
  N4 --> N5
  N5 --> N6
  N6 --> N7
  N7 --> [*]

  note right of N3
    Trigger #15/#16:
    - chỉ +1 nấc (không nhảy cóc)
    - admin KHÔNG còn bypass
    - COD bị chặn ở nấc ≥3
    - INSERT paid/stage>0 bị chặn
    - service_role vẫn bypass UPDATE
  end note
```

**Cổng tệp in** (fail-closed): `src/lib/printFileReadiness.ts` — 10 call-site; **chưa có producer** (`print-files` bucket + `order_print_files` absent) ⇒ mọi đơn in dừng ở cổng.

---

## 5. Mô hình dữ liệu (nhóm domain)

```mermaid
flowchart TB
  subgraph Identity["Danh tính & quyền"]
    UP[user_profiles]
    CP[customer_profiles]
    DP[designer_profiles]
    DPI[designer_payout_info]
    WP[workshop_profiles]
    KYC[kyc_records]
  end

  subgraph Catalog["Catalog"]
    PR[products]
    DA[digital_assets]
    MAT[materials]
    ACC[accessories]
    REV[reviews]
    QU[quotes]
    CDR[custom_design_requests]
  end

  subgraph Orders["Đơn & tiền"]
    OR[orders]
    OI[order_items]
    PT[payment_transactions]
    OF[order_files]
    ORF[order_refunds]
  end

  subgraph Workshop["Xưởng & sản xuất"]
    WPA[workshop_partners]
    WCT[workshop_commission_terms]
    WM[workshop_machines]
    WMAT[workshop_materials]
    WACC[workshop_accessories]
    MIL[material_inventory_logs]
    WC[warranty_claims]
    PF[printer_fleet]
  end

  subgraph Content["Nội dung & cấu hình"]
    SC[site_content]
    AS[app_settings]
    SA[setting_audit]
    PC[pricing_configs]
    PGS[pricing_global_settings]
    CR[cost_rules]
    CART[cart_items]
  end

  CP --> UP
  DP --> UP
  DPI --> DP
  WP --> UP
  PR --> DP
  DA --> PR
  OR --> UP
  OI --> OR
  OI --> PR
  ORF --> OR
  OF --> OR
  OF --> DA
  PT --> OR
  WPA --> WP
  WM --> WP
  WMAT --> WP
  WACC --> WP
  MIL --> WMAT
  WC --> OR
  QU --> UP
```

**View:** `pricing_config` (compat, `security_invoker=true`) · `open_design_requests` (designer/admin).
**Bảng backup tay:** `_bak_designer_profiles_20260924` — không thuộc domain, nên xoá khi owner duyệt.

---

## 6. Các lớp bảo vệ (defense-in-depth)

```mermaid
flowchart TD
  JWT["JWT / anon key"] --> POST["PostgREST"]
  POST --> RLS["RLS policy (97)<br/>row-scope theo auth.uid / role / assigned_workshop"]
  RLS --> GRANT["Table & column grants<br/>anon: chỉ INSERT orders"]
  GRANT --> TRG["Trigger (14 định nghĩa)<br/>stage gate · price · insert guard · privileged columns"]
  TRG --> RPC["RPC security definer (32 function)<br/>create/confirm/refund/finalize/transitions"]
  RPC --> STO["Storage policy (14)<br/>cad-files private · product-images public"]
  STO --> BUCKET[("2 bucket<br/>không có print-files")]
```

| Lớp | Hiện trạng |
|---|---|
| Vai trò | `user_profiles.role` (1 role chính; chưa tách Ops/Catalog/Finance/Support) |
| RLS | 97 policy; `orders` owner/workshop/admin; `order_files` buyer/staff/admin |
| Grants | #16 revoke `anon` SELECT/UPDATE/DELETE `orders`; **`authenticated` vẫn có column privilege** `secure_access_token`/`shipping_address` (RLS row-scope, chưa test JWT) |
| Trigger tiền | #15 refund full-only + stage gate; #16 insert guard + digital price (kể cả mixed) |
| Storage | `cad-files` private (signed URL), `product-images` public; asset đã bán không update/delete |
| Realtime | 1 policy `orders:admin` (chỉ admin) |

---

## 7. Build & triển khai

```mermaid
flowchart LR
  ENV[".env<br/>VITE_SUPABASE_URL<br/>VITE_SUPABASE_PUBLISHABLE_KEY<br/>VITE_SITE_URL"] --> VITE["vite build"]
  VITE --> IDX["index chunk<br/>~755 kB / 206 kB gzip"]
  VITE --> V3["three-vendor<br/>lazy (chỉ khi mở 3D)"]
  VITE --> DIST["dist/"]
  DIST --> VERCEL["Vercel static<br/>framework=vite"]
  VERCEL --> BROWSER["Trình duyệt"]
  BROWSER --> SB[(Supabase)]
```

- **Không SSR/không API route**: SPA tĩnh + Supabase.
- **Secret** `SUPABASE_SECRET_KEY` chỉ dùng script server-side (seed/verify); không nằm trong bundle.
- Gate: `npm run lint` · `build` · `test:unit` (690 test / 57 file) · `check` (25 gate) · browser 390/768/1440.

---

## 8. Điểm chưa có trong kiến trúc (không được vẽ như đã có)

| Thiếu | Hệ quả |
|---|---|
| `print-files` + `order_print_files` + producer verification | kênh in fail-closed vĩnh viễn |
| Quote xưởng theo job (version/expiry/accept) | giá in vẫn client-declared; không thể thu tiền an toàn |
| QC attempt / handover / tracking bền | QC chỉ trong RAM |
| Ledger/settlement/payout | không có đối soát, payout disabled |
| Role nội bộ | 1 role admin |
| Staging + JWT 4 vai trò + object Storage thật | mọi kiểm thử runtime đang `NOT RUN` |

> Nguồn chi tiết: `docs/VCUBE-MASTER-CONTEXT.md` (bản đồ sản phẩm), `docs/pages/admin-portal.md`,
> `docs/security/rls-policies.md`, `docs/database/schema.md`, `docs/design/HALLMARK-UI-BRIEF.md`.
