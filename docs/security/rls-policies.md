<!-- doc-meta: status=active; verified=2026-12-14; owner=thanh -->

# VCUBE Row Level Security (RLS) & Authorization Architecture

> **Security Baseline**: Supabase PostgreSQL 15+  
> **Enforcement Tier**: Database Kernel Layer (PostgreSQL Row Level Security)  
> **Policy Count (toàn chuỗi 16 migration; cập nhật 2026-12-14 sau #14–#16)**: **97 policy bảng hiệu lực** trên **33 bảng** + **14 policy storage** trên `storage.objects` (8 trước #16; #16 tách **cả** `digital_owner_rw` **và** `cad_owner_rw`, mỗi policy thay bằng 4 ⇒ 8 + (4−1) + (4−1) = 14) + **1 policy** `realtime.messages` (`orders_admin_realtime`, chỉ admin; có thể SKIP nếu Realtime Authorization chưa bật). `20261010_harden_rls.sql` một mình tạo **88** policy hiệu lực từ allowlist `v_keep` **90 tên** — 2 policy `pricing_config` bị bỏ qua vì `pricing_config` là **VIEW**; 4 policy `designer_payout_info` được thêm ở `20261013090000_sec01_payout_table.sql` ⇒ **92** (đến #10); #13 thêm 4 policy `products` designer ⇒ 96; #14 thêm `order_refunds` ⇒ **97**; #15/#16 không thêm policy bảng (chỉ storage + trigger).  
> **Compliance Target**: Zero Trust, Least Privilege, Vietnam Personal Data Protection Decree 13/2023/NĐ-CP

---

## 1. Core Security Principles & Anti-Pattern Eradication

Earlier prototype migrations suffered from classic Supabase security vulnerabilities that left customer data, commercial orders, and pricing configurations exposed. The VCUBE security baseline was completely overhauled to eradicate four fatal anti-patterns:

```
                          ┌────────────────────────┐
                          │    Client Request      │
                          └───────────┬────────────┘
                                      │
                         [PostgREST / Supabase API]
                                      │
                   ┌──────────────────┴──────────────────┐
                   ▼                                     ▼
        [sb_publishable_...]                  [sb_secret_...]
       (VITE Frontend Key)                 (Server-Only Webhooks)
                   │                                     │
         ┌─────────┴─────────┐                           │
         │ PostgreSQL RLS    │                           │
         │ Evaluates Policy  │                           │
         └─────────┬─────────┘                           │
                   │                                     │
         ┌─────────▼─────────┐                           │
         │ public.is_admin() │                           │
         │ checks true role  │                           │
         │ in user_profiles  │                           │
         └─────────┬─────────┘                           │
                   │                                     │
                   ▼                                     ▼
      ┌─────────────────────────┐           ┌─────────────────────────┐
      │ Allowed Rows & Actions  │           │ Complete Admin Bypass   │
      └─────────────────────────┘           └─────────────────────────┘
```

### 1.1 DB-Enforced Roles vs. `user_metadata` Exploitation
- **The Vulnerability**: In default Supabase setups, developers frequently write RLS policies checking `(auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'`. Because `user_metadata` is writable by the user through the standard client SDK (`supabase.auth.updateUser({ data: { role: 'admin' } })`), any unauthenticated or standard customer could elevate their own privileges to superadmin with a single HTTP PATCH.
- **The Remedy**: Role verification is strictly anchored in the physical relational table `public.user_profiles.role`. The helper function `public.current_app_role()` queries `public.user_profiles` directly using `auth.uid()` under `SECURITY DEFINER` with a fixed `search_path = public`. The UI role switcher (`switchDemoRole`) only modifies local state and metadata for testing without granting any database permissions.

### 1.2 Elimination of Permissive `FOR ALL USING (true)`
- **The Vulnerability**: Policies like `CREATE POLICY "Admins can manage products" ON public.products FOR ALL USING (true);` are open to the entire world. In PostgreSQL, permissive policies are combined with boolean `OR`. If any policy returns `true`, access is granted regardless of how restrictive subsequent policies are.
- **The Remedy**: All administrative policies explicitly specify `TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())`. All legacy permissive policies are dropped upon migration.

### 1.3 Elimination of Hardcoded Administrator Emails
- **The Vulnerability**: Hardcoding administrative emails (e.g. `auth.jwt() ->> 'email' = 'chithanhso10@gmail.com'`) in 40+ policy strings creates static attack vectors, prevents dynamic role delegation, and violates auditability.
- **The Remedy**: Administrative privileges are granted exclusively via `public.user_profiles.role = 'admin'`, provisioned through [supabase/scripts/bootstrap_admin.sql](../../supabase/scripts/bootstrap_admin.sql). Zero hardcoded emails remain in any production migration file.

### 1.4 Fail-Closed Architecture
`public.current_app_role()` is authored in PL/pgSQL and intercepts `undefined_table` exceptions:
```sql
create or replace function public.current_app_role()
returns text language plpgsql stable security definer set search_path = public as $fn$
declare v_role text;
begin
  begin
    select up.role into v_role from public.user_profiles up
     where up.id::text = (select auth.uid())::text limit 1;
  exception
    when undefined_table then return 'anon';
  end;
  return coalesce(v_role, 'anon');
end $fn$;
```
If the user is unauthenticated or the profile table is being migrated, the function safely returns `'anon'`.

---

## 2. Key Hierarchy & Security Boundary

| Key Identifier | Location | Safe for Frontend? | RLS Enforced? | Scope & Responsibilities |
|---|---|:---:|:---:|---|
| **Publishable Key**<br>`VITE_SUPABASE_PUBLISHABLE_KEY`<br>(`sb_publishable_...`) | `.env`<br>Vite Bundle | **YES** | **YES** | Distributed to browsers. Can only perform actions explicitly granted by RLS policies. |
| **Secret / Service-Role Key**<br>`SUPABASE_SECRET_KEY`<br>(`sb_secret_...`) | Server `.env`<br>CI/CD Secrets | **NO** (Server Only) | **NO** (Bypasses RLS) | Must **never** be included in client bundles. Used exclusively by backend servers, webhooks, and migrations. |

---

## 3. High-Level Role Access Matrix

The system governs 5 distinct actors:
1. **Anon (`anon`)**: Unauthenticated public visitors and guest shoppers.
2. **Customer (`authenticated`, `role = 'customer'`)**: Registered retail and B2B buyers.
3. **Designer (`authenticated`, `role = 'designer'`)**: CAD creators and 3D modeling engineers.
4. **Workshop (`authenticated`, `role = 'workshop'`)**: Fabrication partners operating printer fleets.
5. **Admin / QC Lab (`authenticated`, `role = 'admin'` or `'lab'`)**: Platform operators and quality control engineers.

| Table / Entity | Anon (`anon`) | Customer | Designer | Workshop | Admin / QC |
|---|---|---|---|---|---|
| `products` | Read published | Read published | Read published | Read published | Full Access |
| `orders` | Insert (with token) | Read own orders | Read if items ordered | Read/Update assigned | Full Access |
| `order_items` | None | Read own order lines | Read own design royalties | None (prevents margin leak) | Full Access |
| `order_files` | None | Read purchased files | Read own product files | Read assigned order files | Full Access |
| `quotes` | None | Read/Create/Update own | Read/Create/Update own | None | Full Access |
| `payment_transactions` | None | None | None | None | Full Access |
| `user_profiles` | None | Read/Update own | Read/Update own | Read/Update own | Full Access |
| `customer_profiles` | None | Read/Update own | None | None | Full Access |
| `designer_profiles` | Read public | Read public | Read/Update own | Read public | Full Access |
| `workshop_profiles` | Read Verified | Read Verified | Read Verified | Read/Update own | Full Access |
| `workshop_machines` | Read public | Read public | Read public | Full Access to own fleet | Full Access |
| `workshop_materials` | Read public | Read public | Read public | Full Access to own stock | Full Access |
| `workshop_accessories`| Read public | Read public | Read public | Full Access to own stock | Full Access |
| `material_inventory_logs`| None | None | None | Read/Insert own logs | Full Access |
| `workshop_commission_terms`| None | None | None | None (Bilateral secrecy) | Full Access |
| `digital_assets` | None | None | Full Access to own CAD | None | Full Access |
| `cart_items` | None | Full Access to own cart | Full Access to own cart | Full Access to own cart | Read Only |
| `reviews` | Read published | Create/Update own pending | Read own reviews | Read own reviews | Full Access |
| `custom_design_requests`| None | Read/Create/Update own | Read/Update assigned | None | Full Access |
| `warranty_claims` | None | Read/Create own claims | None | None | Full Access |
| `setting_audit` | None | None | None | None | Full Access |
| `pricing_configs` | Read active | Read active | Read active | Read active | Full Access |
| `pricing_global_settings`| Read public | Read public | Read public | Read public | Full Access |
| `cost_rules` | None | None | None | None | Full Access |
| `app_settings` | Read public | Read public | Read public | Read public | Insert/Update |
| Storage: `product-images` | Read public | Read public | Read public | Read public | Full Access |
| Storage: `cad-files` | None | Read purchased CAD | Full Access `cad/<uid>/` + legacy `digital/<uid>/` (tệp đã bán bất biến) | Read assigned CAD | Full Access |

---

## 4. Column-Level Privilege Lockdown Triggers

RLS governs row-level access (which rows a user can see or alter). However, standard SQL `UPDATE` policies allow users to mutate any column in that row unless restricted. VCUBE deploys 3 defensive database triggers to enforce column-level boundaries (`20261010_harden_rls.sql` also creates a fourth trigger, `trg_create_profile_for_new_user`, which auto-provisions profiles and is outside this column-lockdown scope):

### 4.1 Order Privilege Lockdown (`orders`)
- **Trigger**: `trg_protect_order_privileged_columns`
- **Function**: `fn_protect_order_privileged_columns()`
- **Security Invariant**: When a workshop partner updates an assigned order, they must **only** be able to update production progress indicators:
  - Allowed: `status`, `status_stage_index`, `layer_progress`, `carrier`, `updated_at`.
  - Value rules (2026-12-14): order must be `paid` and not `completed`/`cancelled`; stage stays or moves +1; `status` must match the stage (`completed` only from stage 7); entering stage 7 requires `carrier.name` and `carrier.trackingCode`.
  - Blocked: every other column, e.g. `total_amount`, `shipping_fee`, `payment_status`, `payment_method`, `secure_access_token`, `customer_email`, `customer_phone`, `customer_name`, `items`, `assigned_workshop_id`. The trigger enforces this as a **fail-closed allow-list** (`to_jsonb(new) - v_allowed`), so columns added to `orders` later are blocked automatically.
  - Violation Result: `raise exception ... using errcode = 'insufficient_privilege'` (SQLSTATE `42501`), message `'VCUBE: xưởng in chỉ được đổi status/status_stage_index/layer_progress/carrier/updated_at của đơn được giao (bị chặn: <column list>)'`.

### 4.2 Profile Elevation Prevention (`user_profiles`)
- **Trigger**: `trg_protect_profile_privileged_columns`
- **Function**: `fn_protect_profile_privileged_columns()`
- **Security Invariant**: Non-administrators editing their profile (`user_profiles`) are blocked from escalating privileges:
  - Any user attempt to modify `role`, `kyc_status`, `account_status`, `total_orders`, or `total_spent` raises `SQLSTATE '42501'` (`insufficient_privilege`).
  - Nothing is silently overwritten: the trigger is fail-closed and rejects the whole UPDATE.

### 4.3 Workshop Partner Impersonation Prevention (`workshop_profiles`)
- **Trigger**: `trg_protect_workshop_profile_privileged_columns`
- **Function**: `fn_protect_workshop_profile_privileged_columns()`
- **Security Invariant**: Because `current_workshop_partner_id()` grants access to orders based on `workshop_profiles.partner_id`, workshop owners must not be able to change their `partner_id` to intercept another facility's orders.
  - Modifying `partner_id` or `verified_status` raises `SQLSTATE '42501'`.
  - Only administrators or server-side service keys can assign partner codes and verify facilities.

### 4.4 Designer Privilege Lockdown (`designer_profiles`)
- **Trigger**: `trg_protect_designer_profile_privileged_columns` (`20261011110000_designer_profile_column_guard.sql`)
- **Function**: `fn_protect_designer_profile_privileged_columns()`
- **Security Invariant**: designer không phải admin không được sửa cột đặc quyền (`royalty_percent`, `verified_status`, …) — `SQLSTATE 42501`. Chặn việc tự nâng tỉ lệ hoa hồng hoặc tự xác minh hồ sơ.

### 4.5 Orders Realtime Broadcast (`orders`)
- **Trigger**: `trg_orders_broadcast` (`20261012130000_orders_broadcast.sql`) → `orders_broadcast_status()`
- **Security Invariant**: phát **payload tối giản `{id, status}`** lên topic riêng tư `orders:admin` qua `realtime.send`; **không** phát `secure_access_token`/PII. Quyền đọc topic do policy `orders_admin_realtime` trên `realtime.messages` quyết định: chỉ `authenticated` có `current_app_role() = 'admin'`.

---

### 4.6 Designer payout PII (`designer_payout_info`)
- **Nguồn**: `20261013090000_sec01_payout_table.sql` (SEC-01 / T20 phase 1)
- **Bảng 1-1** tách PII nhận tiền khỏi `designer_profiles`; RLS bật, `revoke all` khỏi `public, anon, authenticated` rồi chỉ `grant select, insert, update` (không có DELETE, kể cả admin).
- **4 policy**: `vcube_designer_payout_info_owner_select` / `_owner_insert` / `_owner_update` (chủ hồ sơ: `designer_id in (select id from designer_profiles where user_id = auth.uid())`) + `vcube_designer_payout_info_admin_all` (`public.is_admin()`).
- Đọc/ghi chỉ qua RPC security definer: `get_my_payout_info()`, `admin_get_designer_payout(uuid)`, `upsert_my_payout_info(text,text,text)` (không nhận `designer_id` từ client).

---

## 5. Storage Security & File Protection

VCUBE enforces multi-tenant security across its two storage buckets:

### 5.1 Public Asset Bucket (`product-images`)
- **Public Flag**: `true`
- **Size Limit**: 10 MB
- **Allowed MIME**: `image/png`, `image/jpeg`, `image/webp`, `image/gif`
- **Policies**:
  1. `vcube_product_images_public_read`: `SELECT` allowed for `anon` and `authenticated`.
  2. `vcube_product_images_admin_write`: `ALL` allowed only for `authenticated` where `public.is_admin()`.
  3. `vcube_product_images_designer_rw`: `ALL` for `authenticated` within `product-images/<auth.uid()>/…` (`(storage.foldername(name))[1] = auth.uid()`) — designer tự quản ảnh của mình ở **mọi** trạng thái sản phẩm; thêm ở #14 (`20261112_runtime_reconciliation.sql`).

### 5.2 Private CAD Bucket (`cad-files`)
- **Public Flag**: `false` (Direct HTTP CDN access returns 403)
- **Size Limit**: 150 MB
- **Allowed MIME**: `application/octet-stream`, `model/stl`, `model/step`, `model/3mf`, `model/obj`, `application/zip`
- **Path Schemes**:
  - Current CAD owner scheme (T25 / D3, `20261013110000_storage_scheme.sql`): `cad/<auth.uid()>/<uuid>/<file>` — bắt buộc đủ ≥3 cấp + chặn mọi đoạn `..`; guest chưa có luồng upload riêng (cần service-role/signed upload).
  - Legacy digital assets: `digital/<auth.uid()>/<asset_name>.<ext>` — chỉ còn để chủ tệp cũ đọc/ghi; **không** dùng cho upload mới.
  - Order attachments **không** nằm dưới `orders/<order_id>/…` (file upload TRƯỚC khi đơn tồn tại); liên kết qua bảng `order_files` (T40).
- **Policies**:
  1. `vcube_cad_files_admin_all`: Admin full control across all buckets.
  2. `vcube_cad_files_digital_owner_select/insert/update/delete` (tách từ `digital_owner_rw` ở #16, đã bỏ policy `ALL`): designer đọc/ghi/xoá trong thư mục riêng `digital/<auth.uid()>/…` (legacy scheme); điều kiện:
     ```sql
     bucket_id = 'cad-files'
     AND (storage.foldername(name))[1] = 'digital'
     AND (storage.foldername(name))[2] = (select auth.uid())::text
     ```
     `_update`/`_delete` còn guard `not public.fn_asset_sold(name)` (#16): object đã có dòng trong `order_files` là tệp đã bán ⇒ chủ file không sửa/xoá được nữa; `select`/`insert` không có guard này.
  3. `vcube_cad_files_cad_owner_select/insert/update/delete` (tách từ `cad_owner_rw` ở #16, đã bỏ policy `ALL`): designer quản file theo scheme hiện hành `cad/<auth.uid()>/<uuid>/<file>`; điều kiện chung:
     ```sql
     bucket_id = 'cad-files'
     AND (storage.foldername(name))[1] = 'cad'
     AND (storage.foldername(name))[2] = (select auth.uid())::text
     AND position('..' in name) = 0
     AND coalesce(array_length(storage.foldername(name), 1), 0) >= 3
     ```
     `_update`/`_delete` thêm guard `not public.fn_asset_sold(name)`: tệp đã bán là **bất biến**; `select`/`insert` không có guard này.
  4. `vcube_cad_files_order_files_read`: Authenticated buyers can download files associated with their orders (P0-3 in #14 removed lab: chỉ owner hoặc `is_admin()`):
     ```sql
     EXISTS (
       SELECT 1 FROM public.order_files of
       JOIN public.orders o ON o.id = of.order_id
       WHERE of.storage_path = storage.objects.name
         AND (o.user_id::text = (select auth.uid())::text OR public.is_admin())
     )
     ```
  5. `vcube_cad_files_buyer_read`: Backwards-compatible heuristic verifying if the file name is referenced in `orders.items` JSON (chưa bỏ; xem `B5-B10-POLICY-DRAFTS.md` §B-10).

> Tổng **14 policy hiệu lực** sau #16. Allowlist `v_ok` hiện có **16 tên** (7 tên gốc + `vcube_product_images_designer_rw` #14 + 4 `digital_owner_*` + 4 `cad_owner_*`; vẫn giữ 2 tên `_rw` cũ để DB chưa chạy #16 không bị dọn nhầm). Công thức: 7 gốc + 1 `designer_rw` = **8 trước #16**; #16 (`20261114_w21_containment.sql`) tách **cả** `digital_owner_rw` **và** `cad_owner_rw` thành 4 policy `select`/`insert`/`update`/`delete` mỗi loại ⇒ 8 + (4−1) + (4−1) = **14**. Lịch sử: đến #15 là **11** (chỉ mới tách `digital_owner_rw`); #16 tách thêm `cad_owner_rw` ⇒ **14**.

---

## 6. Complete Inventory of Table RLS Policies

Dưới đây là catalog **90 tên** trong allowlist `v_keep` của `supabase/migrations/20261010_harden_rls.sql`, đối chiếu parity với policy migration thực tạo bằng `scripts/lint-rls-migration.mjs`. Trên DB dựng mới từ `20260901_baseline_schema.sql`, `pricing_config` là **VIEW** nên 2 policy (6.9) bị bỏ qua ⇒ **88 policy hiệu lực** ở file hardening.

**Bổ sung sau hardening (đến #10 = 92 policy hiệu lực; #13 +4 ⇒ 96; #14 +1 ⇒ 97):**
- `20261012090000_sec02_open_requests.sql` **định nghĩa lại** 2 policy `vcube_custom_design_requests_designer_select` / `_designer_update` — bỏ nhánh `designer_id is null` (nhận việc qua RPC `claim_design_request` nguyên tử). Tên policy không đổi ⇒ không tăng số đếm.
- `20261013090000_sec01_payout_table.sql` thêm **4 policy** cho bảng mới `designer_payout_info` → xem §6.11.
- `20261012130000_orders_broadcast.sql` thêm **1 policy** trên `realtime.messages` (`orders_admin_realtime`) — không thuộc bảng `public` nên không tính vào 97.
- `20261112_runtime_reconciliation.sql` tạo bảng `public.order_refunds` (bảng thứ 33) và policy `vcube_order_refunds_admin_read` — **policy thứ 97** của bảng public. Migration `20261113`/`20261114` không thêm policy bảng; #16 chỉ đổi storage (tách **cả** `digital_owner_rw` **và** `cad_owner_rw` ⇒ 14 storage policy).

### 6.1 Products (2 Policies)
| Policy Name | Cmd | Target Roles | Security Rule (`USING` / `WITH CHECK`) |
|---|:---:|---|---|
| `vcube_products_public_read` | `SELECT` | `anon`, `authenticated` | `USING (status in ('published','Published'))` |
| `vcube_products_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |

### 6.2 Orders (5 Policies)
| Policy Name | Cmd | Target Roles | Security Rule (`USING` / `WITH CHECK`) |
|---|:---:|---|---|
| `vcube_orders_owner_read` | `SELECT` | `authenticated` | `USING (user_id::text = (select auth.uid())::text OR customer_email = (select auth.jwt() ->> 'email'))` |
| `vcube_orders_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |
| `vcube_orders_guest_insert` | `INSERT` | `anon`, `authenticated` | `WITH CHECK (secure_access_token is not null AND length(btrim(secure_access_token)) >= 12 AND coalesce(btrim(customer_email), '') <> '' AND items is not null AND (user_id is null OR user_id::text = (select auth.uid())::text))` |
| `vcube_orders_workshop_read` | `SELECT` | `authenticated` | `USING (assigned_workshop_id is not null AND assigned_workshop_id = public.current_workshop_partner_id() AND` xưởng của `auth.uid()` có `verified_status = 'Verified')` |
| `vcube_orders_workshop_update_progress` | `UPDATE` | `authenticated` | `USING (assigned_workshop_id is not null AND assigned_workshop_id = public.current_workshop_partner_id()) WITH CHECK (assigned_workshop_id = public.current_workshop_partner_id())` |

### 6.3 User Profiles (3 Policies)
| Policy Name | Cmd | Target Roles | Security Rule (`USING` / `WITH CHECK`) |
|---|:---:|---|---|
| `vcube_profiles_self_read` | `SELECT` | `authenticated` | `USING (id::text = (select auth.uid())::text)` |
| `vcube_profiles_self_update` | `UPDATE` | `authenticated` | `USING (id::text = (select auth.uid())::text) WITH CHECK (id::text = (select auth.uid())::text)` |
| `vcube_profiles_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |

### 6.4 Catalog Public Data (22 Policies: 11 Tables $\times$ 2)
Applies across: `materials`, `printer_fleet`, `accessories`, `workshop_partners`, `site_content`, `pricing_configs`, `workshop_machines`, `workshop_materials`, `designer_profiles`, `pricing_global_settings`, `workshop_accessories`.
| Policy Name Pattern | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_{table}_public_read` | `SELECT` | `anon`, `authenticated` | `USING (true)` |
| `vcube_{table}_admin_write` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |

### 6.5 Workshop Profiles (5 Policies)
| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_workshop_profiles_public_read` | `SELECT` | `anon`, `authenticated` | `USING (verified_status = 'Verified')` |
| `vcube_workshop_profiles_owner_read` | `SELECT` | `authenticated` | `USING (user_id::text = (select auth.uid())::text OR public.is_admin())` |
| `vcube_workshop_profiles_owner_update` | `UPDATE` | `authenticated` | `USING (user_id::text = (select auth.uid())::text OR public.is_admin()) WITH CHECK (user_id::text = (select auth.uid())::text OR public.is_admin())` |
| `vcube_workshop_profiles_owner_insert` | `INSERT` | `authenticated` | `WITH CHECK (user_id::text = (select auth.uid())::text AND partner_id is null AND verified_status = 'Pending')` |
| `vcube_workshop_profiles_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |

### 6.6 Workshop Fleets, Materials & Accessories Ownership (3 Policies)
| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_workshop_machines_owner_all` | `ALL` | `authenticated` | `USING (public.is_admin() OR EXISTS (select 1 from public.workshop_profiles wp where wp.id = workshop_machines.workshop_id and wp.user_id::text = (select auth.uid())::text))` |
| `vcube_workshop_materials_owner_all` | `ALL` | `authenticated` | `USING (public.is_admin() OR EXISTS (select 1 from public.workshop_profiles wp where wp.id = workshop_materials.workshop_id and wp.user_id::text = (select auth.uid())::text))` |
| `vcube_workshop_accessories_owner_all` | `ALL` | `authenticated` | `USING (public.is_admin() OR (workshop_id is not null AND EXISTS (select 1 from public.workshop_profiles wp where wp.id = workshop_accessories.workshop_id and wp.user_id::text = (select auth.uid())::text)))` |

### 6.7 Role-Specific Profiles (4 Policies)
| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_designer_profiles_owner_all` | `ALL` | `authenticated` | `USING (user_id::text = (select auth.uid())::text OR public.is_admin())` |
| `vcube_designer_profiles_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin())` |
| `vcube_customer_profiles_owner_all` | `ALL` | `authenticated` | `USING (user_id::text = (select auth.uid())::text OR public.is_admin())` |
| `vcube_customer_profiles_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin())` |

### 6.8 Inventory Logs & Financial Rules (5 Policies)
| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_inventory_logs_owner_read` | `SELECT` | `authenticated` | `USING (public.is_admin() OR EXISTS (select 1 from public.workshop_materials wm join public.workshop_profiles wp on wp.id = wm.workshop_id where wm.id = material_inventory_logs.material_id and wp.user_id::text = (select auth.uid())::text))` |
| `vcube_inventory_logs_owner_insert` | `INSERT` | `authenticated` | `WITH CHECK (public.is_admin() OR EXISTS (select 1 from public.workshop_materials wm join public.workshop_profiles wp on wp.id = wm.workshop_id where wm.id = material_inventory_logs.material_id and wp.user_id::text = (select auth.uid())::text))` |
| `vcube_inventory_logs_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin())` |
| `vcube_payment_transactions_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin())` |
| `vcube_cost_rules_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin())` |

### 6.9 Compatibility Pricing View / Fallback Table (2 Policies)
These 2 policies are created **only if** `public.pricing_config` exists as a table (`relkind = 'r'`). When it is a VIEW — as in `20260901_baseline_schema.sql` — they are skipped and the view is protected by `security_invoker = true` instead.

| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_pricing_config_public_read` | `SELECT` | `anon`, `authenticated` | `USING (true)` |
| `vcube_pricing_config_admin_write` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |

### 6.10 Application Settings & Audit (5 Policies)
| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_app_settings_public_read` | `SELECT` | `anon`, `authenticated` | `USING (true)` |
| `vcube_app_settings_admin_insert` | `INSERT` | `authenticated` | `WITH CHECK (public.is_admin())` |
| `vcube_app_settings_admin_update` | `UPDATE` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |
| `vcube_setting_audit_admin_read` | `SELECT` | `authenticated` | `USING (public.is_admin())` |
| `vcube_setting_audit_admin_insert` | `INSERT` | `authenticated` | `WITH CHECK (public.is_admin())` |

### 6.11 Warranty Claims & Order Files (8 Policies)
| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_warranty_claims_customer_read` | `SELECT` | `authenticated` | `USING (user_id::text = (select auth.uid())::text)` |
| `vcube_warranty_claims_customer_insert` | `INSERT` | `authenticated` | `WITH CHECK (user_id::text = (select auth.uid())::text)` |
| `vcube_warranty_claims_staff_read` | `SELECT` | `authenticated` | `USING (public.is_admin() OR EXISTS (select 1 from public.orders o where o.id = warranty_claims.order_id and o.assigned_workshop_id is not null and o.assigned_workshop_id = public.current_workshop_partner_id()))` |
| `vcube_warranty_claims_staff_update` | `UPDATE` | `authenticated` | `USING (public.is_admin() OR EXISTS (select 1 from public.orders o where o.id = warranty_claims.order_id and o.assigned_workshop_id is not null and o.assigned_workshop_id = public.current_workshop_partner_id())) WITH CHECK (public.is_admin() OR EXISTS (select 1 from public.orders o where o.id = warranty_claims.order_id and o.assigned_workshop_id is not null and o.assigned_workshop_id = public.current_workshop_partner_id()))` |
| `vcube_order_files_buyer_read` | `SELECT` | `authenticated` | `USING (public.is_admin() OR EXISTS (select 1 from public.orders o where o.id = order_files.order_id and o.user_id::text = (select auth.uid())::text))` |
| `vcube_order_files_staff_insert` | `INSERT` | `authenticated` | `WITH CHECK (public.is_admin())` |
| `vcube_order_files_staff_update` | `UPDATE` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |
| `vcube_order_files_admin_delete` | `DELETE` | `authenticated` | `USING (public.is_admin())` |

> #14 (P0-3 + warranty scope) bỏ lab khỏi `order_files`; warranty staff chỉ admin hoặc xưởng được gán đơn.

### 6.12 Customer Reviews (6 Policies)
| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_reviews_public_read` | `SELECT` | `anon`, `authenticated` | `USING (status = 'published')` |
| `vcube_reviews_author_read` | `SELECT` | `authenticated` | `USING (author_id::text = (select auth.uid())::text)` |
| `vcube_reviews_author_insert` | `INSERT` | `authenticated` | `WITH CHECK (author_id::text = (select auth.uid())::text AND status = 'pending')` |
| `vcube_reviews_author_update` | `UPDATE` | `authenticated` | `USING (author_id::text = (select auth.uid())::text AND status = 'pending') WITH CHECK (author_id::text = (select auth.uid())::text AND status = 'pending')` |
| `vcube_reviews_author_delete` | `DELETE` | `authenticated` | `USING (author_id::text = (select auth.uid())::text AND status = 'pending')` |
| `vcube_reviews_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |

### 6.13 Digital Assets & Shopping Cart (4 Policies)
| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_digital_assets_designer_all` | `ALL` | `authenticated` | `USING (designer_id = auth.uid())`; `WITH CHECK` thêm: sản phẩm có `designer_id = auth.uid()`, `storage_path` nằm trong `cad/<uid>/` hoặc `digital/<uid>/`, không chứa `..` (2026-12-14) |
| `vcube_digital_assets_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |
| `vcube_cart_items_owner_all` | `ALL` | `authenticated` | `USING (user_id::text = (select auth.uid())::text) WITH CHECK (user_id::text = (select auth.uid())::text)` |
| `vcube_cart_items_admin_read` | `SELECT` | `authenticated` | `USING (public.is_admin())` |

### 6.14 Instant Quotes & Order Items Accounting (6 Policies)
| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_quotes_owner_read` | `SELECT` | `authenticated` | `USING (user_id::text = (select auth.uid())::text)` |
| `vcube_quotes_owner_insert` | `INSERT` | `authenticated` | `WITH CHECK (user_id::text = (select auth.uid())::text)` |
| `vcube_quotes_owner_update` | `UPDATE` | `authenticated` | `USING (user_id::text = (select auth.uid())::text) WITH CHECK (user_id::text = (select auth.uid())::text)` |
| `vcube_quotes_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |
| `vcube_order_items_owner_read` | `SELECT` | `authenticated` | `USING (EXISTS (select 1 from public.orders o where o.id = order_items.order_id AND (o.user_id::text = (select auth.uid())::text OR o.customer_email = (select auth.jwt() ->> 'email'))))` |
| `vcube_order_items_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |

### 6.15 Workshop Commissions & KYC Verification (4 Policies)
| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_workshop_commission_terms_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |
| `vcube_kyc_owner_read` | `SELECT` | `authenticated` | `USING (user_id::text = (select auth.uid())::text)` |
| `vcube_kyc_owner_insert` | `INSERT` | `authenticated` | `WITH CHECK (user_id::text = (select auth.uid())::text AND coalesce(status, 'pending') = 'pending' AND reviewed_by is null AND reviewed_at is null)` |
| `vcube_kyc_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |

### 6.16 Custom Design Requests Studio (6 Policies)
| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_custom_design_requests_customer_select` | `SELECT` | `authenticated` | `USING (customer_id::text = (select auth.uid())::text)` |
| `vcube_custom_design_requests_customer_insert` | `INSERT` | `authenticated` | `WITH CHECK (customer_id::text = (select auth.uid())::text)` |
| `vcube_custom_design_requests_customer_update` | `UPDATE` | `authenticated` | `USING (customer_id::text = (select auth.uid())::text) WITH CHECK (customer_id::text = (select auth.uid())::text)` |
| `vcube_custom_design_requests_designer_select` | `SELECT` | `authenticated` | `USING (public.is_admin() OR designer_id::text = (select auth.uid())::text OR designer_id is null)` |
| `vcube_custom_design_requests_designer_update` | `UPDATE` | `authenticated` | `USING (public.is_admin() OR designer_id::text = (select auth.uid())::text) WITH CHECK (public.is_admin() OR designer_id::text = (select auth.uid())::text)` — **định nghĩa lại** bởi `20261012090000_sec02_open_requests.sql` (bỏ nhánh `designer_id is null`; nhận việc qua RPC `claim_design_request`) |
| `vcube_custom_design_requests_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` |

### 6.11 Designer Payout PII (`designer_payout_info`, 4 Policies)
Thêm bởi `20261013090000_sec01_payout_table.sql`; bảng RLS bật, `revoke all` khỏi `public/anon/authenticated` rồi chỉ grant `select, insert, update` (không DELETE).

| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `vcube_designer_payout_info_owner_select` | `SELECT` | `authenticated` | `USING (designer_id in (select id from public.designer_profiles where user_id = (select auth.uid())))` |
| `vcube_designer_payout_info_owner_insert` | `INSERT` | `authenticated` | `WITH CHECK (designer_id in (select id from public.designer_profiles where user_id = (select auth.uid())))` |
| `vcube_designer_payout_info_owner_update` | `UPDATE` | `authenticated` | same `USING` + `WITH CHECK` |
| `vcube_designer_payout_info_admin_all` | `ALL` | `authenticated` | `USING (public.is_admin()) WITH CHECK (public.is_admin())` — không có DELETE do grant bảng |

### 6.12 Realtime topic (`realtime.messages`, 1 Policy)
| Policy Name | Cmd | Target Roles | Security Rule |
|---|:---:|---|---|
| `orders_admin_realtime` | `SELECT` | `authenticated` | `USING (realtime.topic() = 'orders:admin' AND public.current_app_role() = 'admin')` — tạo có điều kiện nếu `realtime.messages` tồn tại; payload broadcast chỉ `{id,status}` |

---

## 7. RLS Automated Testing & Quality Gates

VCUBE incorporates a 4-tier automated test harness to verify security assertions prior to any production deployment:

### 1. Static Source Code Linter (`scripts/lint-rls-sources.mjs`)
Scans every `supabase/migrations/*.sql` (the chain that runs) and every `supabase/legacy/*.sql` (reference only) for these rules:
- **R1**: a policy expression references `user_metadata` (client-writable).
- **R2**: an admin email (`chithanhso10@gmail.com`) is hardcoded in a migration.
- **R3**: a policy is `FOR ALL ... USING (true)` (everyone can write).
- **R4**: any policy with `USING (true)` on a PII table (`orders`, `user_profiles`), or a `SELECT ... USING (true)` on `products` that does not constrain `status`.
- **R5**: `WITH CHECK (true)` on a write table (`orders`, `payment_transactions`, `material_inventory_logs`, `kyc_records`).
- **R6**: unbalanced dollar-quote tags (silently truncates the script).
- **R7**: `public.is_admin()` is used but the `*_rls_helpers.sql` file is missing or runs after the file that uses it.

R1–R3/R5 are also applied to `supabase/legacy/` (which never runs, but must stay clean).

### 2. Migration Integrity Linter (`scripts/lint-rls-migration.mjs`)
Performs static analysis on `supabase/migrations/20261010_harden_rls.sql`:
- Verifies dollar-quote balancing (`$do$`, `$fn$`, `$pol$`, `$p$`).
- Resolves all loops (`foreach t in array v_catalog_read`, `v_tables`, …) to guarantee 100% parity between the generated policies and the `v_keep` table-policy allowlist, and between the storage policies and the `v_ok` storage allowlist.
- Rejects policy expressions that reference `public` tables outside the declared target list, and requires a `begin;`/`commit;` pair wrapping the migration.
- Verifies rule **R8**: Ensures dynamic `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` checks `relkind` to avoid fatal PostgreSQL error `42809` on views.
- Verifies rule **R9**: Ensures no policy expression contains references to temporary helper functions (`_vcube_*`) that are dropped at migration completion.

### 3. Dual-Key Production Verifier (`scripts/verify-rls.mjs`)
Connects to Supabase with the anon publishable key, and — when `SUPABASE_SECRET_KEY` is present — a second secret-key client:
- Anon-only denials: `orders`, `user_profiles`, `payment_transactions`, `material_inventory_logs`, `cost_rules`, and unpublished `products`.
- Dual-key denials (secret proves the table exists/returns rows, anon must be blocked): `order_items`, `workshop_commission_terms`, `quotes`, `kyc_records`, `cart_items`, `digital_assets`, non-published `reviews`, and `Pending` `workshop_profiles`.
- Positive reads the app depends on: published `products`, `materials`, `printer_fleet`, `pricing_configs`.
- Also probes the `get_order_by_guest_token` RPC with a wrong token and best-effort lists the two storage buckets.
- With `--writes`, runs a no-op `UPDATE` on one `products` row and requires the anon attempt to be blocked (error **or** 0 rows affected — not necessarily `42501`).
- Exit code is 1 on any `FAIL` **or** `UNKNOWN`; a null `count` is treated as unverified, never as a pass.

### 4. Database Inspector (`scripts/inspect-db.mjs`)
Compares row counts between the publishable and secret keys across a fixed reference list of relations (including the `pricing_config` view), flags sensitive tables that leak rows (`exit 1` on any leak), and detects unmigrated tables or broken PostgREST schema caches. It also derives the declared schema table count dynamically from `20260901_baseline_schema.sql` and prints which declared tables are not yet in the reference list.

```bash
# Execute static security gates:
node scripts/lint-rls-sources.mjs
node scripts/lint-rls-migration.mjs

# Execute live database verification:
node scripts/inspect-db.mjs
node scripts/verify-rls.mjs --writes
```

---

## Cập nhật 2026-10-23 — migration #13 (products designer publish)

- **+4 policy bảng** trên `products`: `vcube_products_designer_read_own` (select), `..._insert_pending`, `..._update_pending`, `..._delete_pending` — **mọi thao tác chỉ với sản phẩm CỦA MÌNH và `lower(status) in ('under review','pending','draft')`**. Designer KHÔNG tự publish; admin-all + public-read giữ nguyên.
- Tổng tại thời điểm này: **96 policy bảng hiệu lực** + **8 policy storage** (+1 `realtime.messages`). **Số hiện hành (2026-12-14, sau #14–#16): 97 policy bảng + 14 storage** (+1 realtime; xem header). Cột mới `products.designer_id` (nullable, FK auth.users, on delete set null).
- Đã áp production 2026-10-23 (chủ dự án chạy `docs/tasks/world-class/sql/APPLY-TODAY.sql`; verify bằng probe: designer insert pending ✅, designer tự publish bị chặn ✅, pending không lộ public ✅, admin publish ✅, anon thấy bản published ✅).

## Tệp in cho xưởng (2026-12-14)

- `fn_order_print_files(order_ids)`: máy chủ xác minh tệp in của đơn **đã trả tiền, chưa kết thúc**; chỉ admin và xưởng `Verified` được giao đơn. Tệp phải thuộc đúng chủ sản phẩm (sản phẩm nền tảng: tệp do admin đứng tên).
- Storage policy `vcube_cad_files_workshop_print_read`: xưởng được giao đọc đúng các tệp đó.
- Đã vá và áp DB thật 2026-12-14: designer chỉ gắn tệp vào sản phẩm của mình; `finalize_digital_delivery` chỉ cấp cho dòng không designer những tệp của admin, dòng có designer những tệp của đúng chủ sản phẩm. Kiểm chủ tệp đang sai: `supabase/diagnostics/audit_digital_asset_owner.sql`.
- Còn hở: bước admin xác nhận tiền (`orderService`) ghi `order_files` theo `product_id`, không kiểm chủ tệp.
- Xưởng được giao nhưng không `Verified` (Pending/Suspended) bị `fn_protect_order_privileged_columns` từ chối mọi UPDATE đơn (`42501`). Đọc đơn cũng đã siết về `Verified` (`vcube_orders_workshop_read`, CHƯA ÁP DB thật), nên UPDATE có `WHERE` của họ chạm 0 dòng.

## Tệp in khách tải lên — bucket `print-files` (UP-1, 2026-12-14, CHƯA ÁP DB thật)

Private, tối đa 50 MB/object, không giới hạn MIME (trình duyệt gửi MIME không ổn định cho STL/STEP); đuôi bị chặn ở policy: `stl|step|stp|3mf|obj|zip`. Path: `print/<auth.uid()>/<draft_id>/<uuid>.<ext>`. Đơn lưu `orders.items[].printFile = {source:'custom_upload', path, name, sizeBytes, contentType, checksum}`, không lưu signed URL.

| Policy | Ai | Điều kiện |
|---|---|---|
| `vcube_print_files_owner_insert` / `_select` | chủ | thư mục của chính mình |
| `vcube_print_files_owner_delete` | chủ | thư mục của mình và không đơn chưa kết thúc nào của mình tham chiếu |
| `vcube_print_files_workshop_read` | xưởng `Verified` | đơn được giao, đã trả tiền, chưa huỷ, path dưới thư mục của chủ đơn |
| `vcube_print_files_admin_read` | admin | đọc toàn bucket |

Không có policy `UPDATE` (không ghi đè được, client phải upload `upsert: false`), không có policy cho `anon`. `fn_order_print_files` trả thêm dòng `(order_id, NULL, path)` cho tệp tải lên có object thật dưới tiền tố của chủ đơn. Tổng policy storage sau UP-1: **19**.

## Giá sàn khi tạo đơn — `trg_orders_price_floor` (DB-3 / C-01, CHƯA ÁP DB thật)

`BEFORE INSERT` trên `orders`, áp cho khách và người dùng thường (miễn: admin, `service_role`, SQL trực tiếp). Lỗi `22023`.

- Dòng in có sản phẩm: giá ≥ `price_physical` × (1 − chiết khấu số lượng lớn nhất) × (1 − giảm economy). Sản phẩm `price_physical` = 0 không đặt in được. Dòng số: ≥ `price_digital`.
- Dòng không khớp sản phẩm (báo giá tệp khách tải lên): **không có nguồn giá phía server, không có sàn theo dòng**.
- `total_amount`, `payment.total`, số tiền chuyển khoản ≥ tổng dòng đã khai + ship sàn (ship: phương án có lợi cho khách giữa cấu hình và mặc định 30000/300000). Giảm giá hợp lệ = 0 (chưa có khuyến mãi). VAT không nằm trong sàn.
- Còn lọt: khai thấp nhưng vẫn trên sàn; dòng báo giá tải lên khai giá tuỳ ý (kể cả đổi `productId` của hàng catalog thành mã lạ — khi đó đơn không có tệp catalog để in); bỏ VAT. Admin vẫn phải soát số tiền trước khi xác nhận.
- Giá niêm yết tăng sau khi khách bỏ vào giỏ ⇒ đơn bị từ chối, khách phải thêm lại.

## Xác nhận tiền thủ công — RPC `confirm_manual_payment` (DB-4, CHƯA ÁP DB thật)

Chỉ `is_admin()`. Một transaction: khoá dòng `orders` → thay `order_items` → đúng một `payment_transactions` (`manual_<order_id>`) → cập nhật `orders` → `finalize_digital_delivery` (cùng luật chủ tệp; đơn `pricing_source='legacy'` không được cấp tệp số). Gọi lại hoặc đồng thời ⇒ `already_confirmed`. Số tiền chia 3 bên do client admin tính (`orderMoney`), máy chủ không tính lại. **Client mới cần SQL này có trước.**

## Yêu cầu thiết kế: mỗi bên chỉ ghi phần của mình (2026-12-15)

`trg_design_request_guard`: khách chỉ sửa `messages`/`unread`, designer thêm `status`; tin nhắn chỉ được nối thêm với `sender` đúng phía; khách không kèm `quote`; yêu cầu mới phải `pending`, chưa có designer. Admin và phiên không có `auth.uid()` được bỏ qua.
