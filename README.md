<!-- doc-meta: status=active; verified=2026-12-14; owner=thanh -->
# 🧊 Laytr1x — Nền Tảng Chế Tác In 3D & Bản Quyền CAD Kỹ Thuật

Laytr1x là hệ sinh thái số hóa công nghệ in 3D và giao dịch tệp CAD cơ khí chính xác cao (Watertight Solid Mesh), tích hợp trình xem 3D WebGL 360°, hệ thống cấu hình vật liệu thông minh và đồng bộ cơ sở dữ liệu Supabase thời gian thực.

---

## 🛠️ Yêu Cầu Môi Trường (Prerequisites)
* **Node.js**: Phiên bản `>= 22.x` (khuyến dùng Node 22 LTS; CI đang pin Node 22).
* **Trình quản lý gói**: **npm** — lockfile duy nhất là `package-lock.json` (`bun.lock` đã xoá ở Phase 1 tối ưu hoá; `scripts/dev/new-worktree.sh` dùng `npm ci`).
* **Git**: Phiên bản mới nhất.

---

## 🚀 Hướng Dẫn Clone & Chạy Dự Án (Quick Start)

### 1. Clone repository về máy:
```bash
git clone https://github.com/ThanhJamie/Vcube.git
cd Laytr1x
```

### 2. Cài đặt các gói phụ thuộc (Dependencies):
```bash
npm install
```

### 3. Cấu hình biến môi trường:
Sao chép tệp mẫu `.env.example` thành `.env`:
```bash
cp .env.example .env
```
Mở tệp `.env` và điền thông tin Supabase của bạn:
```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
VITE_SITE_URL=http://localhost:3000
# SERVER ONLY — bỏ qua RLS, không bao giờ đưa vào client/`define` của Vite:
SUPABASE_SECRET_KEY=sb_secret_...
```

### 4. Thiết lập Cơ sở dữ liệu Supabase (Migration):
Chạy **16 file migration theo đúng thứ tự tên** trong `supabase/migrations/` bằng SQL Editor. Chuỗi hiện tại: **16 migration → 33 bảng + 2 view**, **97 policy bảng**, **14 policy storage** (+1 `realtime.messages`), **32 function thường trực**, **14 định nghĩa trigger**.

> [supabase/scripts/apply_all_manual.sql](supabase/scripts/apply_all_manual.sql) chỉ là **bundle tham chiếu/local-staging** (11 migration + bootstrap, đang FREEZE — không dán lên production) và **không chứa #13–#16**; nguồn sự thật luôn là 16 file trong `supabase/migrations/`.

- Core chain: `20260900_rls_helpers.sql` → `20260901_baseline_schema.sql` (31 bảng + view `pricing_config`, 49 index, 2 bucket, seed tối thiểu) → `20261010_harden_rls.sql` (88 policy bảng hiệu lực + 7 policy storage).
- Forward migrations: `20261011*`–`20261013*` (SEC-01/02, payout table, storage scheme) → `20261024090000_designer_publish.sql` (#13) → `20261112_runtime_reconciliation.sql` (#14) → `20261113_admin_containment.sql` (#15) → `20261114_w21_containment.sql` (#16).
- `20261013100000_drop_designer_bank_columns.sql` là **cổng H, chưa áp**; danh sách đầy đủ + vai trò từng file ở `docs/database/seeds-and-migrations.md` và `AGENTS.md` §Migrations.

> `supabase/legacy/` chứa 6 migration cũ — **không chạy**. Cấp quyền admin bằng [supabase/scripts/bootstrap_admin.sql](supabase/scripts/bootstrap_admin.sql).

### 5. Khởi động môi trường phát triển (Local Development):
```bash
npm run dev
```
Truy cập ứng dụng tại: **`http://localhost:3000`**

---

## 🧪 Kiểm Thử & Đóng Gói Sản Phẩm (Scripts)
* **Toàn bộ gate (RLS lint, contrast, fabricated, icon, UI rules, error handling, SQL syntax, test tích hợp…)**: `npm run check`
* **Kiểm tra TypeScript**: `npm run lint` (`tsc --noEmit`)
* **Đóng gói Production**: `npm run build` (`vite build`)
* **Unit test**: `npm run test:unit` — **690 test / 207 suite / 57 file** tại baseline 2026-12-14
* **Chạy kịch bản kiểm thử tích hợp**: `npx tsx scripts/test-catalog-sync.ts`
* **Mock marketplace (demo offline)**: `VITE_MOCK_MARKETPLACE=true npm run dev` — 4 vai trò demo, không gọi Supabase; xem `docs/demo/MOCK-DEMO-SCRIPT.md`

---

## 📂 Cấu Trúc Thư Mục Cốt Lõi
```
Vcube/
├── src/
│   ├── backend/supabase/        # Supabase client, database service, mappers
│   ├── backend/services/        # orderService, orderGateway, orderMoney, workshopService (façade 14 module)…
│   ├── backend/marketplace/     # MarketplacePort + mock adapter (VITE_MOCK_MARKETPLACE=true)
│   ├── frontend/
│   │   ├── routes/              # AppRoutes.tsx — 32 route (24 màn + 8 redirect)
│   │   ├── components/          # ThreeModelViewer, CadQuickViewModal, Header, Admin...
│   │   ├── context/             # AuthContext, LanguageContext
│   │   ├── hooks/               # useCatalogData, useSiteSettings, useOrdersData…
│   │   └── views/               # HomeView, ExploreView, ProductDetailView, CartView, CheckoutView...
│   ├── utils/                   # pricingEngine.ts, meshParser.ts
│   ├── workers/                 # cadParser.worker.ts (OpenCASCADE WASM)
│   └── App.tsx                  # Provider stack + shell chrome (354 dòng; route table ở frontend/routes)
├── supabase/
│   ├── migrations/              # 16 migration (16 = 3 core + 13 forward)
│   └── legacy/                  # 6 migration cũ — không chạy
├── scripts/                     # Quality gates & test scripts
└── package.json
```

> Tài liệu đầy đủ: `docs/README.md` (cổng vào) · `docs/architecture/` · `docs/database/` · `docs/security/` · `docs/tasks/` · `docs/SETUP_RUNBOOK.md`. Kế hoạch thi công hiện hành: `docs/superpowers/plans/2026-12-07-w0-money-stock-integrity.md`; báo cáo QC 2026-12-07: `docs/review/2026-12-07-qc-qa/00-QC-REPORT.md`. `docs/plans/`, `docs/archive/` và các báo cáo snapshot là tài liệu lịch sử.

