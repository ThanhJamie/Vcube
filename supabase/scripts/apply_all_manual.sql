-- ##############################################################################
-- VCUBE — FILE GỘP ĐỂ DÁN 1 LẦN VÀO SUPABASE SQL EDITOR
-- ##############################################################################
-- ĐÂY KHÔNG PHẢI MIGRATION. Đây chỉ là bản gộp tiện dụng của 15 file migration +
-- script cấp quyền admin, sinh tự động từ đúng nội dung gốc (không sửa 1 ký tự SQL).
-- Nguồn sự thật vẫn là:
--   supabase/migrations/20260900_rls_helpers.sql
--   supabase/migrations/20260901_baseline_schema.sql
--   supabase/migrations/20261010_harden_rls.sql
--   supabase/migrations/20261011090000_sec01_designer_payout_hotfix.sql
--   supabase/migrations/20261011100000_signup_role_designer.sql
--   supabase/migrations/20261011110000_designer_profile_column_guard.sql
--   supabase/migrations/20261012090000_sec02_open_requests.sql
--   supabase/migrations/20261012100000_check_constraints.sql
--   supabase/migrations/20261012130000_orders_broadcast.sql
--   supabase/migrations/20261013090000_sec01_payout_table.sql
--   supabase/migrations/20261013110000_storage_scheme.sql
--   supabase/migrations/20261024090000_designer_publish.sql
--   supabase/migrations/20261112_runtime_reconciliation.sql
--   supabase/migrations/20261113_admin_containment.sql
--   supabase/migrations/20261114_w21_containment.sql
--   supabase/scripts/bootstrap_admin.sql
--
-- ⚠️⚠️ FREEZE ĐANG BẬT (T0A-4 → T23): TUYỆT ĐỐI KHÔNG dán file này lên prod.
--   Bản gộp CÓ nhúng 20261010_harden_rls.sql, vốn cấp lại quyền SELECT toàn bảng và có
--   thể hoàn tác hotfix SEC-01 đã áp. File này chỉ là BUILD ARTIFACT để tham chiếu/khôi
--   phục môi trường local-staging. Sau khi T23 gỡ FREEZE mới cân nhắc dùng lại.
--
-- SINH LẠI BẰNG:  node scripts/gen-apply-all.mjs
-- ⚠️ Sửa tay file này là sai — sửa file gốc rồi sinh lại.
--
-- TRƯỚC KHI CHẠY
--   1. SAO LƯU project (Dashboard -> Database -> Backups). Script chỉ CREATE/ALTER/ADD,
--      KHÔNG có DROP TABLE / DELETE dữ liệu, nhưng vẫn nên sao lưu.
--   2. Mỗi phần đã có `begin; ... commit;` riêng nên chạy được theo từng phần.
--      Nếu phần nào lỗi, các phần trước đã commit xong — không mất kết quả.
--
-- CHẠY LẠI ĐƯỢC NHIỀU LẦN (IDEMPOTENT) — kể cả trên project ĐÃ CÓ SCHEMA.
--   * `create table if not exists` là NO-OP với bảng đã tồn tại, nên mọi thay đổi cột
--     cho bảng CŨ đều có `alter table ... if not exists` / `drop constraint if exists`
--     đi kèm trong PHẦN 2. (Đây là lỗi thật đã gặp: site_content.settings và DEFAULT
--     2850/65000/8 của pricing_global_settings không được áp ở lần chạy trước.)
--   * PHẦN 2 có khối chuẩn hoá đưa 3 giá trị seed 2850/65000/8 về NULL, CÓ ĐIỀU KIỆN
--     BẢO VỆ: chỉ chạy khi hàng còn là hàng seed (settings = '{}'), nên không xoá giá
--     trị admin đã nhập thật.
--
-- SAU KHI CHẠY, kiểm chứng bằng 3 cách:
--   a) Xem kết quả PHẦN 17 ngay dưới đáy file này (chỉ đọc, in ra PASS/FAIL từng mục).
--   b) Trong SQL Editor: chạy supabase/diagnostics/verify_admin_settings.sql
--   c) Trong repo:  node scripts/inspect-db.mjs   (phải đủ 32/32 mục trong
--                   DANH SÁCH ĐỐI CHIẾU của chính script đó; hiện phủ 31 bảng khai báo
--                   trong 20260901_baseline_schema.sql, cộng view pricing_config)
--                   node scripts/verify-rls.mjs   (0 FAIL)
--
-- THỨ TỰ BẮT BUỘC: phần 1 -> 15. Phần 16 chạy sau cùng và tùy chọn (phải sửa email).
-- ##############################################################################

-- ##############################################################################
-- PHẦN 1/16 — supabase/migrations/20260900_rls_helpers.sql
-- RLS HELPERS — bắt buộc chạy TRƯỚC. Định nghĩa public.current_app_role() + public.is_admin() + public.is_admin_or_lab().
-- ##############################################################################

-- ==============================================================================
-- VCUBE — RLS HELPERS (20260901)
-- ------------------------------------------------------------------------------
-- File này chạy SỚM NHẤT trong chuỗi migration để mọi file sau dùng được
-- public.is_admin() thay cho:
--   * (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'   ← CLIENT TỰ SỬA ĐƯỢC
--   * (auth.jwt() -> 'app_metadata'  ->> 'role') = 'admin'
--   * email hardcode '<email admin cũ đã gỡ>'
--
-- Viết bằng plpgsql để KHÔNG bị validate tham chiếu bảng lúc tạo — nhờ vậy file này
-- chạy được cả khi public.user_profiles chưa tồn tại. Khi bảng chưa có, hàm trả
-- 'anon' (fail-closed: không ai là admin cho tới khi bảng được tạo).
-- ==============================================================================

create or replace function public.current_app_role()
returns text
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_role text;
begin
  begin
    select up.role into v_role
      from public.user_profiles up
     where up.id::text = (select auth.uid())::text
     limit 1;
  exception
    when undefined_table then
      return 'anon';
  end;
  return coalesce(v_role, 'anon');
end
$fn$;

create or replace function public.is_admin()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $fn$
begin
  return public.current_app_role() = 'admin';
end
$fn$;

grant execute on function public.current_app_role() to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

comment on function public.current_app_role() is
  'VCUBE: vai tro that cua nguoi goi (public.user_profiles.role). Khong dung user_metadata.';

-- ##############################################################################
-- PHẦN 2/16 — supabase/migrations/20260901_baseline_schema.sql
-- BASELINE SCHEMA — bảng, cột, index, ràng buộc, hàm, trigger, bucket, seed. Có cả `alter table` idempotent cho bảng ĐÃ TỒN TẠI.
-- ##############################################################################

-- ==============================================================================
-- VCUBE — BASELINE SCHEMA (20260901)  —  NGUỒN SỰ THẬT DUY NHẤT
-- ==============================================================================
-- Thay thế 6 file migration chồng lấn trước đây (đã chuyển sang supabase/legacy/).
-- Lý do thay: chuỗi cũ KHÔNG chạy được (orders thiếu user_id, user_profiles.id TEXT
-- vs UUID, pricing_config vừa TABLE vừa VIEW…) và tạo ra policy `USING (true)`.
--
-- PHÂN CHIA TRÁCH NHIỆM
--   * File này : bảng, cột, ràng buộc, index, hàm, trigger, bucket, seed.
--                Có BẬT RLS trên mọi bảng (deny-all cho tới khi có policy).
--   * 20261010_harden_rls.sql : TOÀN BỘ policy. Nhờ vậy policy chỉ định nghĩa 1 chỗ.
--
-- Cột được suy trực tiếp từ những gì client thực sự đọc/ghi
-- (src/backend/supabase/database.ts, src/backend/supabase/seedService.ts).
-- Idempotent, chạy được nhiều lần, bao trong 1 transaction.
-- ==============================================================================

begin;

create extension if not exists pgcrypto;

-- ==============================================================================
-- 1. DANH MỤC BÁN HÀNG
-- ==============================================================================

create table if not exists public.products (
    id                    text primary key,
    sku                   text,
    name                  text not null,
    category              text not null default 'mechanical',
    designer              text,
    price_physical        numeric not null default 0,
    price_digital         numeric not null default 0,
    images                jsonb   not null default '[]'::jsonb,
    thumbnail_url         text    default '',
    cad_file_url          text    default '',
    cad_format            text,
    file_size_bytes       bigint  default 0,
    description           text    default '',
    features              jsonb   not null default '[]'::jsonb,
    specs                 jsonb   not null default '{}'::jsonb,
    supported_materials   jsonb   not null default '[]'::jsonb,
    colors                jsonb   not null default '[]'::jsonb,
    tags                  jsonb   not null default '[]'::jsonb,
    badge                 text    default '',
    rating                numeric,
    reviews_count         int     not null default 0,
    prints_count          int     not null default 0,
    print_time            text,
    is_customizable       boolean not null default false,
    status                text    not null default 'published',
    production_readiness  text    not null default 'ready_to_print',
    created_at            timestamptz not null default now(),
    updated_at            timestamptz not null default now()
);

-- Chủ sản phẩm của designer. Cần có TRƯỚC 20261010: policy `digital_assets` đọc cột này
-- (20261024090000 thêm lại bằng `if not exists` cùng index).
alter table public.products
  add column if not exists designer_id uuid references auth.users(id) on delete set null;

create table if not exists public.materials (
    id                    text primary key,
    name                  text not null,
    brand                 text,
    type                  text not null default 'FDM',
    density               numeric,
    strength              text,
    heat_resistance       text,
    flexibility           text,
    cost_per_kg           numeric,
    price_per_gram        numeric,
    unit_price_multiplier numeric,
    spool_weight_grams    numeric,
    extruder_temp_min     int,
    extruder_temp_max     int,
    bed_temp              int,
    colors                jsonb not null default '[]'::jsonb,
    "desc"                text default '',   -- tên cột client dùng; là từ khoá SQL nên phải quote
    recommended_for       text default '',
    in_stock              boolean not null default true,
    stock_rolls_count     int,
    created_at            timestamptz not null default now(),
    updated_at            timestamptz not null default now()
);

create table if not exists public.printer_fleet (
    id                        text primary key,
    name                      text not null,
    brand                     text,
    model                     text default '',
    technology                text not null default 'FDM',
    bed_dimensions            jsonb,
    build_volume              jsonb,                    -- legacy, giữ để tương thích
    nozzle_diameter           numeric,
    power_kw                  numeric,
    acquisition_cost          numeric,
    expected_lifetime_hours   numeric,
    consumables_hourly_rate   numeric,
    hourly_rate               numeric,
    hourly_cost               numeric,
    max_print_speed_mms       numeric,
    heated_bed_max_temp       numeric,
    has_enclosure             boolean default false,
    has_ams                   boolean default false,
    status                    text not null default 'Idle',
    created_at                timestamptz not null default now(),
    updated_at                timestamptz not null default now()
);

create table if not exists public.accessories (
    id                    text primary key,
    sku                   text,
    name                  text not null,
    name_en               text default '',
    type                  text not null default 'hardware',
    category              text default 'hardware',
    unit                  text default 'cái',
    cost_price            numeric not null default 0,
    price                 numeric not null default 0,
    stock_quantity        int not null default 0,
    low_stock_threshold   int,
    warehouse_location    text default '',
    supplier              text,
    description           text default '',
    image_url             text default '',
    compatible_with       jsonb not null default '[]'::jsonb,
    in_stock              boolean not null default true,
    created_at            timestamptz not null default now(),
    updated_at            timestamptz not null default now()
);

create table if not exists public.workshop_partners (
    id                       text primary key,
    name                     text not null,
    code                     text,
    region                   text not null default 'hanoi',
    address                  text default '',
    contact_person           text default '',
    phone                    text default '',
    email                    text default '',
    capacity_status          text not null default 'available',
    status                   text not null default 'active',
    rating                   numeric,
    sla_on_time_rate         numeric,
    active_jobs_count        int not null default 0,
    available_printers_count int not null default 0,
    completed_jobs_count     int not null default 0,
    current_queue_length     numeric default 0,
    supported_technologies   jsonb not null default '[]'::jsonb,
    max_build_volume         jsonb,
    in_stock_materials       jsonb not null default '[]'::jsonb,
    created_at               timestamptz not null default now(),
    updated_at               timestamptz not null default now()
);

-- ==============================================================================
-- 2. NỘI DUNG WEBSITE & CẤU HÌNH GIÁ
-- ==============================================================================

create table if not exists public.site_content (
    id                       text primary key default 'default',
    hero_badge               text default '',
    hero_title               text default '',
    hero_subtitle            text default '',
    phone                    text default '',
    email                    text default '',
    hanoi_workshop_address   text default '',
    danang_workshop_address  text default '',
    hcm_workshop_address     text default '',
    announcement_text        text default '',
    announcement_enabled     boolean not null default false,
    -- Cac truong storefront ma UI da doc/ghi tu lau nhung CHUA co cot nao giu
    -- (`SiteContentConfig.standardShippingFee/freeShippingThreshold/toleranceSpec`
    -- va nhom SEO). Khong co cot ⇒ `saveSiteContent` am tham bo mat gia tri admin
    -- vua nhap. Giu trong jsonb de khong phai ALTER TABLE moi lan them truong.
    settings                 jsonb not null default '{}'::jsonb,
    created_at               timestamptz not null default now(),
    updated_at               timestamptz not null default now()
);

-- ⚠️`create table if not exists` là NO-OP HOÀN TOÀN với bảng ĐÃ TỒN TẠI (project đã
-- chạy baseline trước đó), nên khai báo `settings` ở trên KHÔNG được áp. Phải ALTER.
-- Lỗi thật đã gặp trên production: `select settings from site_content` → 42703
-- "column site_content.settings does not exist", và `saveSiteContent` ghi thất bại ⇒
-- admin sửa phí ship / ngưỡng free-ship / dung sai vẫn bị mất.
alter table public.site_content
  add column if not exists settings jsonb not null default '{}'::jsonb;

comment on column public.site_content.settings is
  'Truong storefront chua co cot rieng (standardShippingFee, freeShippingThreshold, toleranceSpec, nhom SEO). Key giu nguyen camelCase.';

-- ---------------------------------------------------------------------------
-- site_content: cot THAT cho nhom storefront/SEO truoc day bi NUOT khi luu.
-- Truoc day admin sua duoc nhung `saveSiteContent` khong ghi o dau (khong cot,
-- khong jsonb) ⇒ mat du lieu am tham. Nay moi truong co mot cot rieng de query/index
-- (khong don cuc vao jsonb). Cot text mac dinh '' = chua cau hinh; boolean/jsonb
-- nullable de phan biet "chua khai" voi false/[].
-- ---------------------------------------------------------------------------
alter table public.site_content
  add column if not exists announcement_badge         text default '',
  add column if not exists announcement_action_text   text default '',
  add column if not exists announcement_action_tag    text default '',
  add column if not exists hero_headline_line1        text default '',
  add column if not exists hero_headline_highlight    text default '',
  add column if not exists hero_cta_quote_text        text default '',
  add column if not exists hero_cta_catalog_text      text default '',
  add column if not exists hero_metric1_label         text default '',
  add column if not exists hero_metric1_value         text default '',
  add column if not exists hero_metric2_label         text default '',
  add column if not exists hero_metric2_value         text default '',
  add column if not exists hero_metric3_label         text default '',
  add column if not exists hero_metric3_value         text default '',
  add column if not exists workflow_badge             text default '',
  add column if not exists workflow_title             text default '',
  add column if not exists workflow_step1_title       text default '',
  add column if not exists workflow_step1_desc        text default '',
  add column if not exists workflow_step2_title       text default '',
  add column if not exists workflow_step2_desc        text default '',
  add column if not exists workflow_step3_title       text default '',
  add column if not exists workflow_step3_desc        text default '',
  add column if not exists estimator_badge            text default '',
  add column if not exists estimator_title            text default '',
  add column if not exists estimator_subtitle         text default '',
  add column if not exists estimator_benefit1         text default '',
  add column if not exists estimator_benefit2         text default '',
  add column if not exists estimator_cta_text         text default '',
  add column if not exists trust_partners_title       text default '',
  add column if not exists trust_partners_list        jsonb default '[]'::jsonb,
  add column if not exists seo_title                  text default '',
  add column if not exists seo_description            text default '',
  add column if not exists seo_keywords               text default '',
  add column if not exists seo_og_image               text default '',
  add column if not exists seo_canonical_url          text default '',
  add column if not exists seo_robots_index           boolean,
  add column if not exists seo_structured_data        text default '';


create table if not exists public.pricing_configs (
    id               text primary key,
    config_name      text not null default 'Default Inkiri Formula',
    formula_version  text not null default 'v3.4',
    is_active        boolean not null default true,
    config           jsonb not null default '{}'::jsonb,
    created_at       timestamptz not null default now(),
    updated_at       timestamptz not null default now()
);

create table if not exists public.pricing_global_settings (
    id                     text primary key default 'global',
    -- ⚠️ KHONG con default cho 3 cot nghiep vu: 09-admin-settings.md §3.2 #1 chot
    -- "khong bia gia tri mac dinh khi chua cau hinh". NULL = chua cau hinh ⇒
    -- `settingsService` tra null va UI hien "Chua cau hinh", khong roi ve 2850/65000/8.
    -- (Truoc day cot co default 2850/65000/8 nen khong the phan biet "admin chua nhap"
    -- voi "admin nhap dung gia tri mac dinh".)
    electricity_rate_vnd   numeric,
    labor_hourly_rate_vnd  numeric,
    currency               text not null default 'VND',
    vat_percent            numeric,
    settings               jsonb not null default '{}'::jsonb,
    updated_at             timestamptz not null default now(),
    constraint pricing_global_settings_vat_range_chk
      check (vat_percent is null or (vat_percent >= 0 and vat_percent <= 20)),
    constraint pricing_global_settings_rates_nonneg_chk
      check ((electricity_rate_vnd is null or electricity_rate_vnd >= 0)
         and (labor_hourly_rate_vnd is null or labor_hourly_rate_vnd >= 0))
);

-- ⚠️ Cùng lý do như `site_content` ở trên: bảng đã tồn tại ⇒ phần khai báo ở trên
-- KHÔNG được áp ⇒ DEFAULT 2850/65000/8 VẪN CÒN và 2 CHECK constraint KHÔNG được tạo.
-- Đã gặp thật trên production: hàng seed giữ nguyên 2850/65000/8, tức nguyên tắc
-- "NULL = chưa cấu hình" (09-admin-settings.md §3.2 #1) không đúng trên DB.
alter table public.pricing_global_settings
  alter column electricity_rate_vnd   drop default,
  alter column labor_hourly_rate_vnd  drop default,
  alter column vat_percent            drop default;

-- ⚠️ DROP DEFAULT LA KHONG DU — phai DROP NOT NULL.
-- `create table if not exists public.pricing_global_settings` o tren la NO-OP voi bang
-- DA TON TAI, nen rang buoc NOT NULL cua ban baseline CU (thoi con `not null default
-- 2850/65000/8`) VAN CON. Khoi chuan hoa ben duoi ghi NULL vao 3 cot do => no
--   ERROR 23502: null value in column "electricity_rate_vnd" ...
--            violates not-null constraint
-- Da gap that tren production ngay 2026-09-12. `drop not null` la IDEMPOTENT: chay lai
-- khong loi khi cot da nullable. Phai dat TRUOC khoi chuan hoa.
alter table public.pricing_global_settings
  alter column electricity_rate_vnd   drop not null,
  alter column labor_hourly_rate_vnd  drop not null,
  alter column vat_percent            drop not null;

alter table public.pricing_global_settings drop constraint if exists pricing_global_settings_vat_range_chk;
alter table public.pricing_global_settings add  constraint pricing_global_settings_vat_range_chk
  check (vat_percent is null or (vat_percent >= 0 and vat_percent <= 20));

alter table public.pricing_global_settings drop constraint if exists pricing_global_settings_rates_nonneg_chk;
alter table public.pricing_global_settings add  constraint pricing_global_settings_rates_nonneg_chk
  check ((electricity_rate_vnd is null or electricity_rate_vnd >= 0)
     and (labor_hourly_rate_vnd is null or labor_hourly_rate_vnd >= 0));

-- Chuẩn hoá hàng seed CŨ về NULL. 2850/65000/8 đến từ DEFAULT của schema, KHÔNG do
-- admin nhập ⇒ phải về NULL để phân biệt "chưa cấu hình" với "đã nhập" (09 §3.2 #1).
--
-- ⚠️ ĐIỀU KIỆN BẢO VỆ (khác bản `update ... where col = <default>` đơn thuần): chỉ
-- chuẩn hoá khi ĐỒNG THỜI (a) hàng do seed tạo — `id = 'global'` và `settings = '{}'`
-- (admin chưa từng lưu gì qua admin UI: `settingsService.savePricingGlobalSettings`
-- luôn ghi kèm `settings`), và (b) giá trị hiện tại ĐÚNG BẰNG default cũ. Nhờ vậy
-- chạy lại baseline sau khi admin đã nhập 8 / 65000 / 2850 THẬT sẽ KHÔNG bị xoá.
do $do$
declare
  v_seed boolean;
  v_elec numeric; v_labor numeric; v_vat numeric;
  v_settings jsonb;
begin
  select true, electricity_rate_vnd, labor_hourly_rate_vnd, vat_percent, coalesce(settings, '{}'::jsonb)
    into v_seed, v_elec, v_labor, v_vat, v_settings
    from public.pricing_global_settings
   where id = 'global'
   limit 1;

  if v_seed is not true then
    raise notice 'Chuẩn hoá pricing_global_settings: không có hàng id=global — bỏ qua.';
    return;
  end if;

  if v_settings <> '{}'::jsonb then
    raise notice 'Chuẩn hoá pricing_global_settings: hàng đã có settings riêng (admin đã cấu hình) — bỏ qua.';
    return;
  end if;

  update public.pricing_global_settings
     set electricity_rate_vnd  = case when v_elec  = 2850  then null else electricity_rate_vnd  end,
         labor_hourly_rate_vnd = case when v_labor = 65000 then null else labor_hourly_rate_vnd end,
         vat_percent           = case when v_vat   = 8     then null else vat_percent           end
   where id = 'global';

  raise notice 'Chuẩn hoá pricing_global_settings: elec % -> %, labor % -> %, vat % -> % (đã về NULL nếu là default cũ).',
    v_elec,  (case when v_elec  = 2850  then 'NULL' else 'giữ nguyên' end),
    v_labor, (case when v_labor = 65000 then 'NULL' else 'giữ nguyên' end),
    v_vat,   (case when v_vat   = 8     then 'NULL' else 'giữ nguyên' end);
end
$do$;

create table if not exists public.cost_rules (
    id          text primary key,
    rule_name   text not null,
    config      jsonb not null default '{}'::jsonb,
    updated_by  text,
    updated_at  timestamptz not null default now()
);

-- ------------------------------------------------------------------------------
-- 2b. CAU HINH DIEU CHINH DUOC TU /admin  (docs/plans/09-admin-settings.md §3)
-- ------------------------------------------------------------------------------
-- app_settings: thong tin phap ly & dinh danh. CHI 1 HANG (id = 'settings').
-- Nguyen tac da chot (09 §3.2 + §6): KHONG bia gia tri mac dinh. Seed la hang
-- RONG; dac biet tax_code de NULL vi app tung co 2 ma thue khac nhau tai
-- InvoiceModal.tsx:86 va AdminSettingsPanel.tsx:15 — chu du an chot "de trong,
-- admin tu nhap; chua cau hinh thi KHONG hien ma nao".
create table if not exists public.app_settings (
    id              text primary key default 'settings',
    legal_name      text,
    tax_code        text,
    invoice_address text,
    hotline         text,
    contact_email   text,
    bank_account    text,
    bank_name       text,
    warranty_terms  text,
    deposit_policy  text,
    settings        jsonb not null default '{}'::jsonb,
    updated_by      uuid,
    updated_at      timestamptz not null default now()
);

-- Validate o phia DB (09-admin-settings.md §3.2 #4: "Validate ở server, không chỉ ở
-- client"). Dat NGAY SAU khi bang duoc tao de moi duong ghi — kể cả service_role hay
-- SQL tay — đều bị chặn. Day la tang server-side that su duy nhat hien co (chua co
-- Edge Function); `settingsService.validateSetting()` là bản sao dùng chung, không
-- thay the duoc constraint nay.
alter table public.app_settings drop constraint if exists app_settings_tax_code_format_chk;
alter table public.app_settings add  constraint app_settings_tax_code_format_chk
  check (tax_code is null or tax_code ~ '^[0-9]{10}(-[0-9]{3})?$');

alter table public.app_settings drop constraint if exists app_settings_bank_account_digits_chk;
alter table public.app_settings add  constraint app_settings_bank_account_digits_chk
  check (bank_account is null or bank_account ~ '^[0-9]+$');

alter table public.app_settings drop constraint if exists app_settings_contact_email_chk;
alter table public.app_settings add  constraint app_settings_contact_email_chk
  check (contact_email is null or contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');

-- setting_audit: nhat ky thay doi cau hinh (gia & phap ly la bat buoc — 09 §6 #4).
-- Append-only: chi admin doc/ghi, KHONG ai duoc UPDATE/DELETE (xem 20261010).
create table if not exists public.setting_audit (
    id           uuid primary key default gen_random_uuid(),
    setting_key  text not null,
    store        text not null
                 check (store in ('site_content','app_settings','pricing_global_settings',
                                      'pricing_configs','order_payouts')),   -- 'order_payouts': audit doi payout (muc 2b-bis)
    old_value    jsonb,
    new_value    jsonb,
    changed_by   uuid,
    changed_at   timestamptz not null default now()
);


-- setting_audit.store: mở rộng allowlist thêm 'order_payouts' (Đợt 25 / B).
-- VÌ SAO: mỗi lần admin đổi `orders.workshop_payout_status` / `designer_payout_status` PHẢI
-- ghi một hàng audit (bất biến dự án "audit log bắt buộc"; đây là tiền thật) — xem
-- docs/plans/25b-revenue-3-sided-answers.md §C.3. CHECK cũ chỉ cho 4 giá trị nên ghi audit
-- payout sẽ lỗi 23514.
--
-- ⚠️ Ràng buộc cũ là CHECK KHAI INLINE trong `create table` ⇒ tên do Postgres tự sinh
-- (`setting_audit_store_check`) — KHÔNG đoán bừa. Khối dưới đây XOÁ MỌI CHECK đang nói về
-- cột `store` (tìm theo định nghĩa ràng buộc, không theo tên), rồi thêm lại ĐÚNG MỘT ràng
-- buộc có tên ổn định ⇒ chạy lại nhiều lần vẫn chỉ có MỘT ràng buộc `store` (nếu drop trượt
-- mà vẫn add thì bảng sẽ có 2 ràng buộc và mọi ghi audit lỗi với thông báo khó đọc).
do $do$
declare
  rec record;
begin
  for rec in
    select con.conname
      from pg_constraint con
     where con.conrelid = 'public.setting_audit'::regclass
       and con.contype = 'c'
       and pg_get_constraintdef(con.oid) ilike '%store%'
  loop
    execute format('alter table public.setting_audit drop constraint %I', rec.conname);
    raise notice 'DROPPED CHECK store cũ: %', rec.conname;
  end loop;

  if not exists (select 1 from pg_constraint
                  where conname = 'setting_audit_store_check'
                    and conrelid = 'public.setting_audit'::regclass) then
    alter table public.setting_audit add constraint setting_audit_store_check
      check (store in ('site_content','app_settings','pricing_global_settings',
                       'pricing_configs','order_payouts'));
    raise notice 'OK    setting_audit.store: đã có order_payouts';
  end if;
end
$do$;
-- pricing_config (số ít) = VIEW tương thích cho code cũ.
-- security_invoker = true để view KHÔNG bỏ qua RLS của bảng gốc.
do $do$
begin
  -- Chỉ drop nếu đang là VIEW. Nếu môi trường cũ có TABLE cùng tên thì bỏ qua
  -- (không tự ý xoá dữ liệu); trường hợp đó cần xử lý thủ công theo runbook.
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and c.relname = 'pricing_config' and c.relkind = 'v') then
    execute 'drop view public.pricing_config';
  end if;
end
$do$;

create or replace view public.pricing_config with (security_invoker = true) as
    select id, id as "key", config, updated_at from public.pricing_configs;

-- ==============================================================================
-- 2c. DOANH THU 3 BÊN — cột phí, cột giấy phép, cột loại người bán (Đợt 25)
-- ==============================================================================
-- ⚠️ `pricing_global_settings.marketplace_fee_percent` **CHƯA TỪNG TỒN TẠI** trong chuỗi
-- migration hiện hành (chỉ có ở `supabase/legacy/20260905_...` — file KHÔNG chạy). Nó được
-- client đọc/ghi thật: `src/types/index.ts:965`, `workshopService.ts:1139` (đọc, fallback 8)
-- và `:1181` (ghi). Vì vậy mục D4 của spec phải THÊM CỘT, không chỉ thêm CHECK.
-- Cột để **NULLABLE và KHÔNG default**: NULL = chưa cấu hình, KHÔNG bịa 8% (đúng nguyên tắc
-- đã áp cho `electricity_rate_vnd`/`labor_hourly_rate_vnd`/`vat_percent` ở mục 2).
alter table public.pricing_global_settings
  add column if not exists marketplace_fee_percent numeric;

alter table public.pricing_global_settings
  add column if not exists default_workshop_commission_percent numeric;
-- Phí nền tảng CỐ ĐỊNH (VND) mỗi đơn — Đợt 25 / C.
-- VÌ SAO CẦN: `orders.platform_fixed_fee_snapshot` đã có nhưng KHÔNG có nguồn trong DB
-- ⇒ cột snapshot vô nghĩa. Có cột này thì admin cấu hình được, khớp với
-- `marketplace_fee_percent` (phí theo %). NULLABLE, KHÔNG default: NULL = chưa cấu hình
-- (không bịa 5000 như bản legacy `supabase/legacy/...` đã từng).
alter table public.pricing_global_settings
  add column if not exists marketplace_fixed_fee_vnd numeric;

comment on column public.pricing_global_settings.marketplace_fixed_fee_vnd is
  'Phí nền tảng cố định (VND) cho mỗi đơn, cộng thêm phí theo %. NULL = chưa cấu hình. Nguồn cho orders.platform_fixed_fee_snapshot.';

do $do$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'pricing_global_settings_marketplace_fixed_fee_vnd_chk'
                    and conrelid = 'public.pricing_global_settings'::regclass) then
    alter table public.pricing_global_settings add constraint pricing_global_settings_marketplace_fixed_fee_vnd_chk
      check (marketplace_fixed_fee_vnd is null
             or (marketplace_fixed_fee_vnd >= 0 and marketplace_fixed_fee_vnd <= 10000000));
  end if;
end $do$;

comment on column public.pricing_global_settings.marketplace_fee_percent is
  'Phí sàn % (đã chốt: tính trên tiền hàng TRƯỚC thuế). NULL = chưa cấu hình — KHÔNG mặc định 8.';

comment on column public.pricing_global_settings.default_workshop_commission_percent is
  'Phí sàn % mặc định cho xưởng khi CHƯA có thoả thuận riêng. Nguồn riêng từng đối tác: public.workshop_commission_terms.commission_percent (bảng riêng, chỉ admin). NULL = chưa cấu hình.';

-- Phí riêng của từng xưởng: ĐÃ CHUYỂN sang bảng riêng `workshop_commission_terms` (mục 2e).
-- KHÔNG để ở `workshop_partners` vì bảng đó là catalog CÔNG KHAI (anon đọc mọi cột) ⇒ phơi
-- chiết khấu đàm phán của từng đối tác. `drop column if exists` để dọn sạch nếu ai đó đã
-- dán bản WIP có cột này (idempotent, không lỗi khi cột chưa từng tồn tại).
alter table public.workshop_partners drop column if exists platform_commission_percent;

-- `products.seller_type`: ai bán sản phẩm này (nền tảng hay designer) — cần cho chia tiền.
alter table public.products add column if not exists seller_type text not null default 'designer';

do $do$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'products_seller_type_chk'
                    and conrelid = 'public.products'::regclass) then
    alter table public.products add constraint products_seller_type_chk
      check (seller_type in ('platform','designer'));
  end if;
end $do$;

-- D1(a): `products.license_type` — nullable, KHÔNG default (đúng tiền lệ
-- `digital_assets.license_type`: rỗng = CHƯA khai giấy phép, không đoán hộ).
alter table public.products add column if not exists license_type text;

comment on column public.products.license_type is
  'Loại giấy phép của sản phẩm. NULL = designer CHƯA khai. Không suy diễn, không mặc định.';

-- ------------------------------------------------------------------------------
-- 2d. D4(b) — CHECK biên độ cho các cột % (trước đây KHÔNG có CHECK)
-- ------------------------------------------------------------------------------
-- Tiền lệ trong file: `pricing_global_settings_vat_range_chk` (0..20).
-- PHẢI guard bằng pg_constraint: PostgreSQL không có `add constraint if not exists`.

do $do$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'pricing_global_settings_default_workshop_commission_percent_chk'
                    and conrelid = 'public.pricing_global_settings'::regclass) then
    alter table public.pricing_global_settings add constraint pricing_global_settings_default_workshop_commission_percent_chk
      check (default_workshop_commission_percent is null
             or (default_workshop_commission_percent >= 0 and default_workshop_commission_percent <= 30));
  end if;
end $do$;

do $do$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'pricing_global_settings_marketplace_fee_percent_chk'
                    and conrelid = 'public.pricing_global_settings'::regclass) then
    alter table public.pricing_global_settings add constraint pricing_global_settings_marketplace_fee_percent_chk
      check (marketplace_fee_percent is null
             or (marketplace_fee_percent >= 0 and marketplace_fee_percent <= 30));
  end if;
end $do$;

create table if not exists public.designer_profiles (
    id               uuid primary key default gen_random_uuid(),
    user_id          uuid references auth.users(id) on delete cascade,
    display_name     text default '',
    bio              text default '',
    portfolio_url    text default '',
    avatar_url       text default '',
    bank_name        text default '',
    bank_account     text default '',
    tax_id           text default '',
    royalty_percent  numeric not null default 10,
    verified_status  text not null default 'Pending',
    rating           numeric,
    total_sales      numeric not null default 0,
    created_at       timestamptz not null default now(),
    updated_at       timestamptz not null default now()
);

-- Royalty có thể cao hơn phí sàn ⇒ biên 0..100.
do $do$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'designer_profiles_royalty_percent_chk'
                    and conrelid = 'public.designer_profiles'::regclass) then
    alter table public.designer_profiles add constraint designer_profiles_royalty_percent_chk
      check (royalty_percent is null or (royalty_percent >= 0 and royalty_percent <= 100));
  end if;
end $do$;
-- ==============================================================================
-- 2e. CHIẾT KHẤU ĐÀM PHÁN RIÊNG CỦA ĐỐI TÁC — bảng RIÊNG, CHỈ ADMIN (Đợt 25)
-- ==============================================================================
-- 🔴 VÌ SAO KHÔNG để cột này trên `workshop_partners`: bảng đó nằm trong danh sách catalog
-- công khai của `20261010` (mục 5.4 tạo `vcube_workshop_partners_public_read` với `using true`)
-- ⇒ **mọi cột ở đó bị ANON đọc**. Để % chiết khấu đàm phán ở đó là PHƠI BÍ MẬT KINH DOANH:
-- đối thủ đọc được giá riêng của từng đối tác. Cũng KHÔNG dùng `revoke select (cột)` vì
-- PostgREST `select *` của storefront sẽ lỗi `42501`.
-- ⇒ Tách sang bảng riêng, chỉ admin đọc/ghi (policy ở `20261010` mục 5.4k).
--
-- Khoá chính: `partner_id text` — ĐÚNG kiểu `workshop_partners.id` (**text**, đã đọc file,
-- không đoán). `on delete cascade` để xoá đối tác thì điều khoản đi theo.
-- `commission_percent` NULLABLE: NULL = CHƯA thoả thuận riêng ⇒ dùng
-- `pricing_global_settings.default_workshop_commission_percent` (không bịa số).
create table if not exists public.workshop_commission_terms (
    partner_id         text primary key references public.workshop_partners(id) on delete cascade,
    commission_percent numeric,
    note               text,
    updated_by         text,
    updated_at         timestamptz not null default now()
);

comment on table public.workshop_commission_terms is
  'Chiết khấu đàm phán riêng theo từng đối tác. CỐ Ý KHÔNG công khai (khác workshop_partners): chỉ admin đọc/ghi.';
comment on column public.workshop_commission_terms.commission_percent is
  'Phí sàn % riêng cho đối tác. NULL = chưa thoả thuận riêng ⇒ dùng pricing_global_settings.default_workshop_commission_percent.';

do $do$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'workshop_commission_terms_commission_percent_chk'
                    and conrelid = 'public.workshop_commission_terms'::regclass) then
    alter table public.workshop_commission_terms add constraint workshop_commission_terms_commission_percent_chk
      check (commission_percent is null
             or (commission_percent >= 0 and commission_percent <= 30));
  end if;
end $do$;
-- ==============================================================================
-- 2f. THÔNG SỐ GIÁ THEO VẬT LIỆU — failure_extra_percent (Đợt 25, thay luật cứng theo id)
-- ==============================================================================
-- Ý NGHĨA: phần trăm CỘNG THÊM vào tỉ lệ dự phòng in hỏng cho vật liệu khó in
-- (nylon / resin / PA-CF…). NULL = KHÔNG cộng thêm (không bịa 4%).
--
-- VÌ SAO THAY LUẬT CŨ: `src/utils/pricingEngine.ts:305` đang cộng dự phòng theo CHUỖI ID:
--     if (id.includes('nylon') || id.includes('resin') || id.includes('pa-cf')) …
-- Trên nền tảng nhiều xưởng, id vật liệu do admin/xưởng đặt sẽ KHÁC ⇒ luật đó **im lặng
-- không bao giờ chạy** và không báo lỗi (giá thiếu dự phòng). Cột này cho admin bật/tắt
-- theo ĐÚNG vật liệu của mình thay vì đoán qua tên id.
--
-- CÔNG KHAI: `materials` vốn đã public-read (catalog), nên cột này cũng công khai — nó là
-- THÔNG SỐ GIÁ, không phải bí mật (khác `workshop_commission_terms`).
alter table public.materials add column if not exists failure_extra_percent numeric;

comment on column public.materials.failure_extra_percent is
  'Phần trăm cộng thêm vào dự phòng in hỏng cho vật liệu khó in (nylon/resin/PA-CF...). NULL = không cộng thêm. Thay luật cứng theo chuỗi id trong pricingEngine.ts:305 (luật đó im lặng không chạy khi id khác). Công khai cùng materials — là thông số giá, không phải bí mật.';

do $do$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'materials_failure_extra_percent_chk'
                    and conrelid = 'public.materials'::regclass) then
    alter table public.materials add constraint materials_failure_extra_percent_chk
      check (failure_extra_percent is null
             or (failure_extra_percent >= 0 and failure_extra_percent <= 30));
  end if;
end $do$;

-- ==============================================================================
-- 2g. NĂNG SUẤT IN THEO MÁY — throughput_grams_per_hour (Đợt F)
-- ==============================================================================
-- Ý NGHĨA: năng suất in (g/giờ) do admin khai cho từng máy. Dùng để suy THỜI GIAN IN
-- từ tổng gram khi tệp KHÔNG kèm dữ liệu slicer (`printHours = grams / throughput`).
-- NULL = CHƯA KHAI (KHÁC 0): engine KHÔNG thay bằng một năng suất mặc định — nó rơi về
-- ước lượng thể tích và gắn nhãn nguồn (data-honesty PC-05/MP-13).
--
-- VÌ SAO `add column if not exists`: `create table if not exists printer_fleet` ở trên là
-- no-op trên DB đã tồn tại, nên cột phải được thêm tường minh (idempotent) — cùng tiền lệ
-- `materials.failure_extra_percent` ở mục 2f.
--
-- CÔNG KHAI: `printer_fleet` vốn đã public-read (catalog) — cột này là THÔNG SỐ GIÁ,
-- không phải bí mật.
alter table public.printer_fleet
  add column if not exists throughput_grams_per_hour numeric;  -- NULL = chưa khai

comment on column public.printer_fleet.throughput_grams_per_hour is
  'Năng suất in (g/giờ) do admin khai cho máy. Dùng để suy thời gian in từ tổng gram khi tệp không kèm dữ liệu slicer. NULL = chưa khai (KHÁC 0); engine không thay bằng số mặc định mà rơi về ước lượng thể tích có gắn nhãn nguồn.';
-- ==============================================================================
-- 3. ĐƠN HÀNG, BÁO GIÁ, THANH TOÁN
-- ==============================================================================

create table if not exists public.orders (
    id                   text primary key,
    order_number         text unique,
    user_id              uuid references auth.users(id) on delete set null,
    date                 timestamptz not null default now(),
    estimated_delivery   text default '',
    status               text not null default 'pending_payment',   -- xem muc 3c: khop union Order['status'], 'pending' khong ton tai trong code
    status_stage_index   int  not null default 0,
    layer_progress       int  not null default 0,
    customer_email       text not null default '',
    customer_name        text default '',
    customer_phone       text default '',
    customer_type        text not null default 'guest',
    total_amount         numeric not null default 0,
    shipping_fee         numeric not null default 0,
    payment_method       text not null default 'cod',
    payment_status       text not null default 'unpaid',
    secure_access_token  text not null,
    quote_token          jsonb,
    items                jsonb not null default '[]'::jsonb,
    shipping_address     jsonb not null default '{}'::jsonb,
    carrier              jsonb not null default '{}'::jsonb,
    payment              jsonb not null default '{}'::jsonb,
    assigned_workshop_id text,
    assigned_printer_id  text,
    notes                text default '',
    created_at           timestamptz not null default now(),
    updated_at           timestamptz not null default now()
);

-- warranty_claims: yeu cau bao hanh do khach tao cho don cua chinh minh (09 §4).
create table if not exists public.warranty_claims (
    id           uuid primary key default gen_random_uuid(),
    order_id     text not null references public.orders(id) on delete cascade,
    user_id      uuid references auth.users(id) on delete set null,
    reason       text not null,
    description  text not null default '',
    photo_paths  text[] not null default '{}',
    status       text not null default 'submitted'
                 check (status in ('submitted','reviewing','approved','rejected','resolved')),
    resolution   text not null default '',
    handled_by   uuid,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now()
);

-- order_files: file CAD thuoc mot don hang. Day la thu mo khoa DoD #19
-- (tai file CAD sau khi mua bang createSignedUrl) — thay cho heuristic
-- `orders.items::text like '%name%'` trong policy storage.
create table if not exists public.order_files (
    id            uuid primary key default gen_random_uuid(),
    order_id      text not null references public.orders(id) on delete cascade,
    product_id    text,
    storage_path  text not null,
    license       text not null default 'personal',
    created_at    timestamptz not null default now()
);


-- ------------------------------------------------------------------------------
-- 3b. DOANH THU 3 BÊN — snapshot & payout trên `orders` (Đợt 25)
-- ------------------------------------------------------------------------------
-- ⚠️ `create table if not exists public.orders` ở trên là NO-OP với bảng ĐÃ tồn tại ⇒ mọi
-- cột dưới đây phải thêm bằng `alter table ... add column if not exists` (đúng bài học đã
-- gặp với `site_content.settings`).
--
-- 🔴 CÔNG THỨC ĐÃ CHỐT (chủ dự án chốt — KHÔNG được đoán lại):
--   * Phí nền tảng tính trên `subtotal_amount` = tiền hàng TRƯỚC thuế.
--     KHÔNG gồm `shipping_fee`. KHÔNG gồm VAT.
--   * platform_fee_amount      = subtotal_amount × platform_fee_percent_snapshot/100
--                                + coalesce(platform_fixed_fee_snapshot, 0)
--   * workshop_payout_amount   = subtotal_amount − platform_fee_amount + shipping_fee
--     NGUỒN % phí xưởng: `workshop_commission_terms.commission_percent` — bảng RIÊNG,
--     chỉ admin đọc (không nằm trên `workshop_partners` để không phơi chiết khấu đàm phán).
--     NULL ⇒ dùng `pricing_global_settings.default_workshop_commission_percent`.
--     (ship CHUYỂN CHO XƯỞNG vì xưởng là bên trả cước vận chuyển)
--   * designer_payout_amount   = tiền hàng SỐ × royalty_percent_snapshot/100
--   * Cấp ĐƠN là TỔNG của cấp dòng: orders.platform_fee_amount = sum(order_items.platform_fee_amount)
--     (một đơn trộn hàng in + file số ⇒ tính ở cấp dòng mới đúng — xem `order_items`).
--
-- Tất cả cột tiền/**snapshot là NULLABLE**: NULL = CHƯA chốt/chưa tính, KHÔNG mặc định 0
-- (0 là một con số khác hẳn "chưa biết" — `docs/design/data-honesty.md`).
--
-- 🛡️ KHÔNG cần trigger mới để bảo vệ tiền: `fn_protect_order_privileged_columns` (20261010
-- mục 6c) so bằng `to_jsonb(new) - v_allowed` với `v_allowed = status/status_stage_index/
-- layer_progress/updated_at` ⇒ **fail-closed**: mọi cột tiền/payout thêm sau này TỰ ĐỘNG bị
-- chặn với xưởng in. Khách không có policy UPDATE nào trên `orders`. Chỉ admin đổi được tiền.
alter table public.orders add column if not exists subtotal_amount                  numeric;
alter table public.orders add column if not exists vat_percent_snapshot            numeric;
alter table public.orders add column if not exists vat_amount                      numeric;
alter table public.orders add column if not exists platform_fee_percent_snapshot   numeric;
alter table public.orders add column if not exists platform_fixed_fee_snapshot     numeric;
alter table public.orders add column if not exists platform_fee_amount             numeric;
alter table public.orders add column if not exists workshop_payout_amount          numeric;
alter table public.orders add column if not exists designer_payout_amount          numeric;
alter table public.orders add column if not exists workshop_payout_status          text not null default 'unpaid';
alter table public.orders add column if not exists designer_payout_status          text not null default 'unpaid';
alter table public.orders add column if not exists workshop_payout_paid_at         timestamptz;
alter table public.orders add column if not exists workshop_payout_paid_by         uuid;
alter table public.orders add column if not exists designer_payout_paid_at         timestamptz;
alter table public.orders add column if not exists designer_payout_paid_by         uuid;

comment on column public.orders.subtotal_amount is
  'Tiền hàng TRƯỚC thuế, KHÔNG gồm shipping_fee. Cơ sở tính phí nền tảng (đã chốt).';
comment on column public.orders.workshop_payout_amount is
  '= subtotal_amount − platform_fee_amount + shipping_fee (ship chuyển cho xưởng vì xưởng trả cước).';
comment on column public.orders.workshop_payout_status is
  'unpaid | paid | partial. Tách riêng khỏi designer_payout_status vì một đơn có thể đã trả xưởng nhưng chưa trả royalty cho designer.';

-- PostgreSQL KHÔNG có `add constraint if not exists` ⇒ phải guard bằng pg_constraint.
do $do$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'orders_workshop_payout_status_chk'
                    and conrelid = 'public.orders'::regclass) then
    alter table public.orders add constraint orders_workshop_payout_status_chk
      check (workshop_payout_status in ('unpaid','paid','partial'));
  end if;
end $do$;

do $do$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'orders_designer_payout_status_chk'
                    and conrelid = 'public.orders'::regclass) then
    alter table public.orders add constraint orders_designer_payout_status_chk
      check (designer_payout_status in ('unpaid','paid','partial'));
  end if;
end $do$;

-- ------------------------------------------------------------------------------
-- 3c. D4(a) — CHECK giá trị cho `orders`
-- ------------------------------------------------------------------------------
-- `status_stage_index`: pipeline có ĐÚNG 8 nấc 0..7.
--   Nguồn: `OrderProgress.tsx:13-21` (MES_PIPELINE_STAGES, step 1..8) ·
--   `workshopService.ts:2168` ("0..7, khớp MES_PIPELINE_STAGES") ·
--   `types/index.ts:86` (`statusStageIndex: number | null; // 0 to 7`).
do $do$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'orders_status_stage_index_range_chk'
                    and conrelid = 'public.orders'::regclass) then
    alter table public.orders add constraint orders_status_stage_index_range_chk
      check (status_stage_index >= 0 and status_stage_index <= 7);
  end if;
end $do$;

-- `status`: allowlist lấy từ CODE, không đoán. Nguồn sự thật là union `Order['status']`:
--   `src/types/index.ts:84` = pending_payment | processing | printing | post_processing |
--                             packaging | shipping | completed | cancelled
-- Đối chiếu thêm (đều là TẬP CON của union trên):
--   * `workshopService.ts:2209-2218` MY_ORDER_STATUS_LABELS — đúng 8 giá trị đó.
--   * `workshopService.ts:2224-2233` MY_ORDER_STATUS_BY_STAGE — processing/printing/
--     post_processing/shipping.
--   * `CheckoutView.tsx:136` — đơn mới bắt đầu bằng 'pending_payment'.
--   * `Group5ProductionPanel.tsx:96-109` — map nấc MES ⇒ chỉ 7 giá trị trong union.
--   * `MyOrdersView.tsx:41-52,212` — so sánh pending_payment/post_processing/packaging/
--     printing/shipping/completed.
-- ⚠️ DEFAULT CŨ LÀ `'pending'` — giá trị này KHÔNG có trong union và không xuất hiện ở bất
-- kỳ đường ghi nào của app ⇒ giữ nó lại thì CHECK mới sẽ là mìn cho mọi insert không gửi
-- `status`. Vì vậy đổi default sang trạng thái khởi tạo THẬT của app: 'pending_payment'.
alter table public.orders alter column status set default 'pending_payment';

do $do$ begin
  if not exists (select 1 from pg_constraint
                  where conname = 'orders_status_chk'
                    and conrelid = 'public.orders'::regclass) then
    alter table public.orders add constraint orders_status_chk
      check (status in ('pending_payment','processing','printing','post_processing',
                        'packaging','shipping','completed','cancelled'));
  end if;
end $do$;

create table if not exists public.quotes (
    id               text primary key,
    user_id          uuid references auth.users(id) on delete set null,
    order_id         text references public.orders(id) on delete set null,
    file_name        text default '',
    material_id      text,
    printer_id       text,
    volume_cm3       numeric,
    infill_percent   numeric,
    layer_height_mm  numeric,
    quantity         int not null default 1,
    unit_price       numeric default 0,
    total_price      numeric default 0,
    currency         text not null default 'VND',
    payload          jsonb not null default '{}'::jsonb,
    expires_at       timestamptz,
    created_at       timestamptz not null default now()
);

create table if not exists public.payment_transactions (
    id               text primary key,
    order_id         text references public.orders(id) on delete cascade,
    transaction_id   text not null unique,
    amount           numeric not null default 0,
    payment_gateway  text not null default 'vietqr',
    payload          jsonb not null default '{}'::jsonb,
    status           text not null default 'pending',
    created_at       timestamptz not null default now()
);

-- ==============================================================================
-- 4. NGƯỜI DÙNG & HỒ SƠ THEO VAI TRÒ
-- ==============================================================================

create table if not exists public.user_profiles (
    id              uuid primary key references auth.users(id) on delete cascade,
    email           text not null default '',
    display_name    text default '',
    phone           text default '',
    role            text not null default 'customer'
                    check (role in ('customer','designer','workshop','lab','admin')),
    tier            text not null default 'Standard',
    company         text default '',
    avatar_url      text default '',
    kyc_status      text not null default 'unverified'
                    check (kyc_status in ('verified','pending','pending_review','rejected','unverified')),
    kyc_details     jsonb not null default '{}'::jsonb,
    account_status  text not null default 'active'
                    check (account_status in ('active','suspended')),
    total_orders    int not null default 0,
    total_spent     numeric not null default 0,
    notes           text default '',
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);

create table if not exists public.kyc_records (
    id            text primary key,
    user_id       uuid references auth.users(id) on delete cascade,
    doc_type      text not null default 'cccd',
    doc_number    text default '',
    company       text default '',
    tax_id        text default '',
    bank_name     text default '',
    bank_account  text default '',
    status        text not null default 'pending',
    payload       jsonb not null default '{}'::jsonb,
    reviewed_by   text,
    reviewed_at   timestamptz,
    notes         text default '',
    created_at    timestamptz not null default now()
);


create table if not exists public.customer_profiles (
    id                uuid primary key default gen_random_uuid(),
    user_id           uuid references auth.users(id) on delete cascade,
    display_name      text default '',
    company           text default '',
    tax_id            text default '',
    business_address  text default '',
    phone             text default '',
    nda_signed        boolean not null default false,
    nda_signed_at     timestamptz,
    created_at        timestamptz not null default now(),
    updated_at        timestamptz not null default now()
);

-- ==============================================================================
-- 5. XƯỞNG IN (vai trò lab/workshop)
-- ==============================================================================

create table if not exists public.workshop_profiles (
    id                        uuid primary key default gen_random_uuid(),
    user_id                   uuid references auth.users(id) on delete set null,
    partner_id                text,
    workshop_name             text not null,
    address                   text not null default '',
    region                    text not null default 'Bắc',
    total_machines            int not null default 0,
    active_machines_now       int not null default 0,
    electricity_rate_override numeric,
    labor_rate_override       numeric,
    verified_status           text not null default 'Pending'
                              check (verified_status in ('Pending','Verified','Suspended')),
    contact_phone             text default '',
    contact_email             text default '',
    created_at                timestamptz not null default now(),
    updated_at                timestamptz not null default now()
);

create table if not exists public.workshop_machines (
    id              uuid primary key default gen_random_uuid(),
    workshop_id     uuid not null references public.workshop_profiles(id) on delete cascade,
    name            text not null,
    brand           text default '',
    model           text default '',
    technology      text not null default 'FDM',
    bed_dimensions  jsonb,
    status          text not null default 'active',
    hourly_rate     numeric,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);

create table if not exists public.workshop_materials (
    id                        uuid primary key default gen_random_uuid(),
    workshop_id               uuid not null references public.workshop_profiles(id) on delete cascade,
    name                      text not null,
    type                      text not null default 'PLA',
    color                     text default '',
    current_stock_grams       numeric not null default 0,
    low_stock_threshold_grams numeric,
    price_per_kg              numeric,
    stock_status              text not null default 'Tracking',
    created_at                timestamptz not null default now(),
    updated_at                timestamptz not null default now()
);

create table if not exists public.material_inventory_logs (
    id                   uuid primary key default gen_random_uuid(),
    material_id          uuid not null references public.workshop_materials(id) on delete cascade,
    action               text not null check (action in ('Import','Export','Adjustment')),
    grams                numeric not null,
    price_per_kg_at_time numeric,
    supplier             text default '',
    batch_code           text default '',
    note                 text default '',
    created_by           text default 'system',
    created_at           timestamptz not null default now()
);

create table if not exists public.workshop_accessories (
    id            uuid primary key default gen_random_uuid(),
    workshop_id   uuid references public.workshop_profiles(id) on delete cascade,
    name          text not null,
    unit          text default 'cái',
    quantity      int not null default 0,
    cost_price    numeric not null default 0,
    selling_price numeric not null default 0,
    sku           text default '',
    is_active     boolean not null default true,
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now()
);

-- ==============================================================================
-- 5b. ĐÁNH GIÁ · FILE SỐ · GIỎ HÀNG (Đợt 10)
-- ==============================================================================
-- Đặt SAU mục 5 vì `reviews.order_id` tham chiếu public.orders (mục 3) — Postgres kiểm
-- tra bảng được tham chiếu NGAY lúc tạo khóa ngoại.
--
-- LỰA CHỌN: cập nhật products.reviews_count / products.rating bằng TRIGGER (mục 9.6),
-- KHÔNG giao cho tầng service. Lý do:
--   * `rating`/`reviews_count` là số liệu HIỂN THỊ CÔNG KHAI. Nếu để service tự cộng/trừ
--     thì mọi đường ghi khác (admin ẩn đánh giá, tác giả bị xoá theo cascade, SQL tay
--     trong Dashboard) đều làm con số trôi khỏi thực tế mà không ai biết — đúng lớp lỗi
--     "số bịa" mà docs/design/data-honesty.md cấm.
--   * Trigger TÍNH LẠI từ đầu (count + avg) nên không bao giờ lệch, kể cả khi sửa rating
--     của một đánh giá cũ; cùng khuôn với fn_sync_material_on_inventory_log (mục 9.4).
--   * 0 đánh giá published ⇒ reviews_count = 0 và GIỮ NGUYÊN rating cũ (KHÔNG ghi 5.0
--     bịa); UI phải dựa vào reviews_count = 0 để hiện "Chưa có đánh giá".

-- reviews — đánh giá 2 chiều (khách → designer / xưởng / sản phẩm) gắn với một đơn.
--   * order_id NOT NULL: trong unique index mỗi NULL được coi là KHÁC nhau, nên nếu
--     order_id nullable thì ràng buộc "1 đánh giá / (đơn, tác giả, đích)" sẽ vô hiệu
--     đúng với những hàng không gắn đơn. NOT NULL giữ cho ràng buộc có hiệu lực thật.
--   * photos: đường dẫn object trong bucket product-images (dùng lại bucket ở mục 10).
create table if not exists public.reviews (
    id           uuid primary key default gen_random_uuid(),
    order_id     text not null references public.orders(id) on delete cascade,
    author_id    uuid not null references auth.users(id) on delete cascade,
    target_type  text not null
                 constraint reviews_target_type_chk check (target_type in ('designer','workshop','product')),
    target_id    text not null,
    rating       int  not null
                 constraint reviews_rating_range_chk check (rating between 1 and 5),
    comment      text not null default '',
    photos       text[] not null default '{}',
    status       text not null default 'pending'
                 constraint reviews_status_chk check (status in ('published','hidden','pending')),
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now(),
    constraint reviews_order_author_target_key
      unique (order_id, author_id, target_type, target_id)
);

-- ⚠️ `create table if not exists` là NO-OP HOÀN TOÀN với bảng ĐÃ tồn tại ⇒ các ràng buộc
-- khai báo ở trên KHÔNG được áp. Thêm lại có guarded (cùng tên) như cách làm của
-- pricing_global_settings ở mục 2, nhờ vậy chạy lại trên project cũ vẫn đủ ràng buộc.
alter table public.reviews drop constraint if exists reviews_target_type_chk;
alter table public.reviews add  constraint reviews_target_type_chk
  check (target_type in ('designer','workshop','product'));

alter table public.reviews drop constraint if exists reviews_rating_range_chk;
alter table public.reviews add  constraint reviews_rating_range_chk
  check (rating between 1 and 5);

alter table public.reviews drop constraint if exists reviews_status_chk;
alter table public.reviews add  constraint reviews_status_chk
  check (status in ('published','hidden','pending'));

alter table public.reviews drop constraint if exists reviews_order_author_target_key;
alter table public.reviews add  constraint reviews_order_author_target_key
  unique (order_id, author_id, target_type, target_id);

comment on table public.reviews is
  'Đánh giá 2 chiều gắn đơn. Ai cũng đọc bản status=published; tác giả đọc bản của mình và chỉ sửa/xoá khi còn pending (policy ở 20261010). products.reviews_count/rating do trigger fn_sync_product_review_stats cập nhật.';

-- digital_assets — file số (STL/3MF/…) của designer.
--   * storage_path trỏ vào bucket 'cad-files' (PRIVATE) — đúng bucket đã khai ở mục 10.
--   * license_type NULL = designer CHƯA khai giấy phép (không đoán hộ, không đặt mặc định).
--   * download_limit NULL = không giới hạn số lần tải.
--   * product_id KHÔNG có khóa ngoại (theo brief): file số có thể thuộc sản phẩm chưa seed.
create table if not exists public.digital_assets (
    id                 uuid primary key default gen_random_uuid(),
    product_id         text not null,
    designer_id        uuid not null references auth.users(id) on delete cascade,
    storage_path       text not null,
    file_format        text not null default '',
    file_size_bytes    bigint,
    checksum           text,
    license_type       text,
    download_limit     int,
    watermark_required boolean not null default true,
    created_at         timestamptz not null default now(),
    updated_at         timestamptz not null default now(),
    constraint digital_assets_download_limit_chk
      check (download_limit is null or download_limit >= 0)
);

alter table public.digital_assets drop constraint if exists digital_assets_download_limit_chk;
alter table public.digital_assets add  constraint digital_assets_download_limit_chk
  check (download_limit is null or download_limit >= 0);

comment on table public.digital_assets is
  'File số của designer trong bucket cad-files (private). Chỉ designer sở hữu và admin đọc được (RLS 20261010): khách KHÔNG có policy nào nên không đọc được dòng nào.';

comment on column public.digital_assets.storage_path is
  'Đường dẫn object trong bucket PRIVATE cad-files. KHÔNG bao giờ trả về cho khách: khách tải file qua createSignedUrl ở tầng service (service_role), sau khi service tự kiểm tra quyền mua.';

-- cart_items — giỏ hàng bền theo tài khoản (trước đây chỉ có localStorage).
--   * product_id KHÔNG có khóa ngoại: giỏ phải chịu được sản phẩm chưa seed hoặc đã gỡ
--     khỏi catalog mà không làm hỏng cả giỏ (đúng brief: product_id text).
--   * unit_price_snapshot NULL = CHƯA chốt giá lúc thêm vào giỏ (không bịa giá).
create table if not exists public.cart_items (
    id                  uuid primary key default gen_random_uuid(),
    user_id             uuid not null references auth.users(id) on delete cascade,
    product_id          text not null,
    quantity            int  not null default 1
                        constraint cart_items_quantity_chk check (quantity >= 1),
    unit_price_snapshot numeric,
    added_at            timestamptz not null default now(),
    updated_at          timestamptz not null default now(),
    constraint cart_items_user_product_key unique (user_id, product_id)
);

alter table public.cart_items drop constraint if exists cart_items_quantity_chk;
alter table public.cart_items add  constraint cart_items_quantity_chk check (quantity >= 1);

alter table public.cart_items drop constraint if exists cart_items_user_product_key;
alter table public.cart_items add  constraint cart_items_user_product_key unique (user_id, product_id);

comment on table public.cart_items is
  'Giỏ hàng bền theo tài khoản. Chỉ chủ sở hữu đọc/ghi (user_id = auth.uid()); admin CHỈ ĐỌC (RLS 20261010).';

-- ==============================================================================
-- 5c. DÒNG TIỀN CỦA ĐƠN — order_items (Đợt 25: doanh thu 3 bên)
-- ==============================================================================
-- MỘT HÀNG = MỘT DÒNG TIỀN. Vì sao KHÔNG đủ nếu chỉ có cột chia tiền ở cấp `orders`:
-- một đơn được phép TRỘN hàng in + file số (`src/types/index.ts:125-126` có
-- `subtotalPhysical` + `subtotalDigital`; `database.ts:32-39` tính ship theo phần in).
-- Nếu tính phí ở cấp đơn thì xưởng A bị ăn phí trên cả tiền file số mà A không làm, và
-- designer B nhận royalty trên cả tiền in mà B không bán (xem `docs/plans/25b` mục A).
-- Các cột ở `orders` vì vậy là TỔNG: `orders.platform_fee_amount = sum(order_items...)`.
--
-- Ghi chú kiểu dữ liệu (cố ý, không đoán):
--   * `workshop_id` text KHÔNG có FK: nó giữ `workshop_partners.id`/`partner_id` (text),
--     cùng không gian giá trị với `orders.assigned_workshop_id`.
--   * `designer_id` uuid KHÔNG có FK: giữ id user designer (giống `digital_assets.designer_id`).
--   * Các cột snapshot (%) và tiền payout **nullable**: NULL = CHƯA chốt/chưa tính,
--     KHÔNG mặc định 0 (0 là một con số khác hẳn "chưa biết" — `docs/design/data-honesty.md`).
create table if not exists public.order_items (
    id                                    uuid primary key default gen_random_uuid(),
    order_id                              text not null references public.orders(id) on delete cascade,
    product_id                            text not null,
    seller_type                           text not null
                                          constraint order_items_seller_type_chk check (seller_type in ('platform','designer')),
    fulfillment                           text not null
                                          constraint order_items_fulfillment_chk check (fulfillment in ('print','digital')),
    quantity                              int  not null default 1
                                          constraint order_items_quantity_chk check (quantity >= 1),
    unit_price                            numeric not null default 0,
    line_total                            numeric not null default 0,
    workshop_id                           text,
    designer_id                           uuid,
    workshop_commission_percent_snapshot  numeric,
    royalty_percent_snapshot              numeric,
    workshop_payout_amount                numeric,
    designer_payout_amount                numeric,
    platform_fee_amount                   numeric,
    created_at                            timestamptz not null default now()
);

-- ⚠️ `create table if not exists` là NO-OP với bảng ĐÃ tồn tại ⇒ ràng buộc ở trên không
-- được áp. Thêm lại có guarded, cùng kênh như `reviews`/`cart_items` ở mục 5b.
alter table public.order_items drop constraint if exists order_items_seller_type_chk;
alter table public.order_items add  constraint order_items_seller_type_chk
  check (seller_type in ('platform','designer'));

alter table public.order_items drop constraint if exists order_items_fulfillment_chk;
alter table public.order_items add  constraint order_items_fulfillment_chk
  check (fulfillment in ('print','digital'));

alter table public.order_items drop constraint if exists order_items_quantity_chk;
alter table public.order_items add  constraint order_items_quantity_chk check (quantity >= 1);

comment on table public.order_items is
  'Một hàng = một dòng tiền của đơn (trộn hàng in + file số). Các cột ở orders là TỔNG. Chủ đơn đọc dòng của mình; admin toàn quyền; xưởng in KHÔNG có policy (tránh lộ phí nền tảng).';
comment on column public.order_items.workshop_id is
  'partner_id/workshop_partners.id (text), chỉ có nghĩa khi fulfillment = ''print''. Không FK.';
comment on column public.order_items.designer_id is
  'uuid của user designer (giống digital_assets.designer_id), chỉ có nghĩa khi seller_type = ''designer''. Không FK.';
comment on column public.order_items.platform_fee_amount is
  'Phí nền tảng của DÒNG này. Công thức đã chốt: tính trên tiền hàng TRƯỚC thuế, KHÔNG gồm shipping_fee, KHÔNG gồm VAT.';

-- custom_design_requests — Yêu cầu thiết kế CAD tùy chỉnh từ khách hàng gửi tới tác giả
create table if not exists public.custom_design_requests (
    id                text primary key default ('req_' || replace(gen_random_uuid()::text, '-', '')),
    customer_id       uuid references auth.users(id) on delete set null,
    designer_id       uuid references auth.users(id) on delete set null,
    title             text not null default '',
    client_name       text not null default '',
    client_initials   text not null default '',
    status            text not null default 'pending'
                      check (status in ('pending', 'quoted', 'in_progress', 'completed', 'declined')),
    budget            text not null default '',
    deadline          text not null default '',
    service_type      text not null default 'custom_cad',
    target_specs      jsonb not null default '{"material":"","infill":"","nozzle":""}'::jsonb,
    reference_files   jsonb not null default '[]'::jsonb,
    messages          jsonb not null default '[]'::jsonb,
    unread            boolean not null default false,
    created_at        timestamptz not null default now(),
    updated_at        timestamptz not null default now()
);

comment on table public.custom_design_requests is
  'Yêu cầu thiết kế CAD tùy chỉnh và luồng trao đổi kỹ thuật, báo giá giữa khách hàng và tác giả.';

-- ==============================================================================
-- 6. INDEX
-- ==============================================================================
create index if not exists idx_products_status_created on public.products(status, created_at desc);
create index if not exists idx_products_category       on public.products(category);
create index if not exists idx_products_tags           on public.products using gin (tags);
create index if not exists idx_products_fts            on public.products using gin (
    to_tsvector('simple',
        coalesce(name,'') || ' ' || coalesce(sku,'') || ' ' ||
        coalesce(designer,'') || ' ' || coalesce(description,'')));

create index if not exists idx_orders_user_id        on public.orders(user_id);
create index if not exists idx_orders_customer_email on public.orders(customer_email);
create index if not exists idx_orders_secure_token   on public.orders(secure_access_token);
create index if not exists idx_orders_order_number   on public.orders(order_number);
create index if not exists idx_orders_status         on public.orders(status);

-- Đợt 10 (W2b): xưởng in lọc đơn được giao — cả policy RLS (5b) và truy vấn hàng đợi
-- việc của dashboard xưởng đều dùng cột này.
create index if not exists idx_orders_assigned_workshop on public.orders(assigned_workshop_id);
create index if not exists idx_orders_created        on public.orders(created_at desc);

create index if not exists idx_quotes_user   on public.quotes(user_id, created_at desc);
create index if not exists idx_quotes_expires on public.quotes(expires_at);
create index if not exists idx_payment_tx_id on public.payment_transactions(transaction_id);
create index if not exists idx_payment_order on public.payment_transactions(order_id);

create index if not exists idx_profiles_role on public.user_profiles(role);
create index if not exists idx_kyc_user      on public.kyc_records(user_id);
create index if not exists idx_designer_user on public.designer_profiles(user_id);
create index if not exists idx_customer_user on public.customer_profiles(user_id);

create index if not exists idx_ws_profiles_user      on public.workshop_profiles(user_id);
create index if not exists idx_ws_profiles_verified  on public.workshop_profiles(verified_status);
create index if not exists idx_ws_machines_workshop  on public.workshop_machines(workshop_id);
create index if not exists idx_ws_materials_workshop on public.workshop_materials(workshop_id);
create index if not exists idx_inv_logs_material     on public.material_inventory_logs(material_id, created_at desc);
create index if not exists idx_ws_accessories_ws     on public.workshop_accessories(workshop_id);
create index if not exists idx_materials_in_stock    on public.materials(in_stock);
create index if not exists idx_printers_status       on public.printer_fleet(status);

-- 4 bang cau hinh / bao hanh / file CAD (yeu cau "moi thu chinh duoc trong admin")
create index if not exists idx_setting_audit_lookup  on public.setting_audit(store, setting_key, changed_at desc);
create index if not exists idx_setting_audit_time    on public.setting_audit(changed_at desc);
create index if not exists idx_warranty_order        on public.warranty_claims(order_id);
create index if not exists idx_warranty_status_time  on public.warranty_claims(status, created_at desc);
create index if not exists idx_warranty_user         on public.warranty_claims(user_id);
create index if not exists idx_order_files_order     on public.order_files(order_id);
create index if not exists idx_order_files_path      on public.order_files(storage_path);

-- reviews / digital_assets / cart_items (Đợt 10)
create index if not exists idx_reviews_target   on public.reviews(target_type, target_id, status, created_at desc);
create index if not exists idx_reviews_author   on public.reviews(author_id, created_at desc);
create index if not exists idx_reviews_order    on public.reviews(order_id);
create index if not exists idx_reviews_status   on public.reviews(status, created_at desc);
create index if not exists idx_digital_assets_product  on public.digital_assets(product_id);
create index if not exists idx_digital_assets_designer on public.digital_assets(designer_id);
create index if not exists idx_cart_items_user  on public.cart_items(user_id, updated_at desc);

-- order_items (Đợt 25) — dòng tiền tra theo đơn và theo hai bên nhận tiền
create index if not exists idx_order_items_order    on public.order_items(order_id);
create index if not exists idx_order_items_workshop on public.order_items(workshop_id);
create index if not exists idx_order_items_designer on public.order_items(designer_id);
create index if not exists idx_order_items_product  on public.order_items(product_id);

-- D6(b): mỗi người dùng chỉ có TỐI ĐA MỘT hồ sơ KYC đang chờ duyệt.
-- `kyc_records.status` có DEFAULT 'pending' (đã kiểm ở mục 4 của file này) nên dùng đúng
-- 'pending'. Partial unique index: chỉ áp cho hàng đang 'pending', KHÔNG cản việc nộp lại
-- sau khi hồ sơ cũ đã được duyệt/từ chối. Hàng `user_id` NULL vẫn được nhiều dòng
-- (unique index coi mỗi NULL là khác nhau) — không chặn nhầm dữ liệu cũ.
create unique index if not exists uq_kyc_records_one_pending
  on public.kyc_records(user_id) where status = 'pending';

create index if not exists idx_custom_design_requests_customer on public.custom_design_requests(customer_id);
create index if not exists idx_custom_design_requests_designer on public.custom_design_requests(designer_id);
create index if not exists idx_custom_design_requests_status   on public.custom_design_requests(status);

-- ==============================================================================
-- 7. BẬT RLS (policy do 20261010_harden_rls.sql tạo)
-- ==============================================================================
do $do$
declare
  t text;
  v_tables text[] := array[
    'products','materials','printer_fleet','accessories','workshop_partners','site_content',
    'pricing_configs','pricing_global_settings','cost_rules',
    'orders','quotes','payment_transactions',
    'user_profiles','kyc_records','designer_profiles','customer_profiles',
    'workshop_profiles','workshop_machines','workshop_materials',
    'material_inventory_logs','workshop_accessories',
    'app_settings','setting_audit','warranty_claims','order_files','reviews','digital_assets','cart_items','order_items','workshop_commission_terms',
    'custom_design_requests'
  ];
begin
  foreach t in array v_tables loop
    -- CHỈ bật RLS cho bảng thật. `to_regclass` trả về cả VIEW, mà
    -- ALTER TABLE ... ENABLE ROW LEVEL SECURITY trên view sẽ lỗi 42809.
    -- View được bảo vệ bằng `security_invoker = true` + policy của bảng gốc.
    declare
      v_kind "char";
    begin
      select c.relkind into v_kind
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = t;

      if v_kind is null then
        raise notice 'SKIP  enable RLS: public.% không tồn tại', t;
      elsif v_kind in ('r', 'p') then
        execute format('alter table public.%I enable row level security', t);
      else
        raise notice 'SKIP  enable RLS: public.% là % (không phải bảng)', t, v_kind;
      end if;
    end;
  end loop;
  raise notice 'Baseline: đã bật RLS trên % bảng (policy do 20261010 tạo).', array_length(v_tables, 1);
end
$do$;

-- ==============================================================================
-- 8. GRANT cho API roles (RLS mới là cổng chặn thật)
-- ==============================================================================
do $do$
declare
  t text;
  v_catalog text[] := array['products','materials','printer_fleet','accessories',
                            'workshop_partners','site_content','pricing_configs',
                            'pricing_global_settings','workshop_profiles',
                            'workshop_machines','workshop_materials','workshop_accessories',
                            'designer_profiles'];
begin
  foreach t in array v_catalog loop
    if to_regclass('public.' || quote_ident(t)) is not null then
      execute format('grant select on public.%I to anon, authenticated', t);
      execute format('grant insert, update, delete on public.%I to authenticated', t);
    end if;
  end loop;
end
$do$;

grant select, insert, update, delete on public.orders                 to anon, authenticated;
grant select, insert, update, delete on public.quotes                 to authenticated;
grant select, insert, update, delete on public.payment_transactions   to authenticated;
grant select, insert, update, delete on public.user_profiles          to authenticated;
grant select, insert, update, delete on public.kyc_records            to authenticated;
grant select, insert, update, delete on public.designer_profiles      to authenticated;
grant select, insert, update, delete on public.customer_profiles      to authenticated;
grant select, insert, update, delete on public.material_inventory_logs to authenticated;
grant select, insert, update, delete on public.cost_rules             to authenticated;
grant select on public.pricing_config to anon, authenticated;

-- Cau hinh / bao hanh / file CAD (2026-09). RLS moi la cong chan that; grant chi
-- mo duong cho PostgREST, khong cap quyen doc/ghi.
--   app_settings   : noi dung phap ly hien thi cong khai → anon doc; chi admin ghi.
--   setting_audit  : chi admin doc/ghi; KHONG UPDATE/DELETE cho bat ky ai.
--   warranty_claims: khach doc/tao claim cua minh; admin/lab doc + cap nhat.
--   order_files    : nguoi mua doc file thuoc don cua minh; admin/lab toan quyen.
grant select on public.app_settings to anon, authenticated;
grant select on public.setting_audit to authenticated;
grant select on public.warranty_claims to authenticated;
grant select on public.order_files to authenticated;
grant insert, update on public.app_settings to authenticated;
grant insert on public.setting_audit to authenticated;
grant insert, update on public.warranty_claims to authenticated;
grant insert, update, delete on public.order_files to authenticated;

-- reviews / digital_assets / cart_items (Đợt 10). RLS mới là cổng chặn thật; grant chỉ mở
-- đường cho PostgREST.
--   reviews       : anon CHỈ được đọc (bản published); tác giả ghi bản của mình.
--   digital_assets: CỐ Ý không cho anon quyền nào — storage_path là đường lấy file trong
--                   bucket private. Supabase cấp ALL cho anon bằng default privileges của
--                   schema public, nên phải REVOKE: nhờ vậy khách bị chặn ở CẢ HAI tầng
--                   (GRANT và RLS), không phụ thuộc duy nhất vào policy.
--   cart_items    : chỉ authenticated; anon cũng bị revoke (giỏ khách không lên DB).
grant select on public.reviews to anon, authenticated;
grant insert, update, delete on public.reviews to authenticated;
revoke insert, update, delete on public.reviews from anon;
grant select, insert, update, delete on public.digital_assets to authenticated;
revoke all on public.digital_assets from anon;
grant select, insert, update, delete on public.cart_items to authenticated;
revoke all on public.cart_items from anon;
-- order_items (Đợt 25): dòng tiền. Chủ đơn CHỈ đọc dòng của mình (RLS); admin ghi được
-- (policy `all` cho role `authenticated`). KHÔNG cho anon (dòng tiền).
grant select, insert, update, delete on public.order_items to authenticated;
revoke all on public.order_items from anon;
-- workshop_commission_terms (Đợt 25): giá đàm phán riêng ⇒ CHỈ admin (RLS 20261010 mục 5.4k).
-- KHÔNG public-read, KHÔNG anon — khác hẳn `workshop_partners` (catalog công khai).
grant select, insert, update, delete on public.workshop_commission_terms to authenticated;
revoke all on public.workshop_commission_terms from anon;
-- custom_design_requests (Đợt 30 — Studio Designer): yêu cầu CAD tuỳ chỉnh.
grant select, insert, update on public.custom_design_requests to authenticated;
revoke all on public.custom_design_requests from anon;


-- ==============================================================================
-- 9. HÀM & TRIGGER
-- ==============================================================================

-- 9.1 Tra cứu đơn cho khách bằng token (SECURITY DEFINER, bắt buộc đúng token)
create or replace function public.get_order_by_guest_token(p_order_number text, p_token text)
returns setof public.orders
language sql
stable
security definer
set search_path = public
as $fn$
  select * from public.orders
   where (order_number = p_order_number or id = p_order_number)
     and secure_access_token = p_token
     and p_token is not null
     and length(btrim(p_token)) >= 12
   limit 1;
$fn$;

revoke all on function public.get_order_by_guest_token(text, text) from public;
grant execute on function public.get_order_by_guest_token(text, text) to anon, authenticated;

-- 9.2 Tự tạo profile khi có user mới (client không tự tạo)
create or replace function public.fn_create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  begin
    insert into public.user_profiles (id, email, display_name, role)
    values (
      new.id,
      coalesce(new.email, ''),
      coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email,'user'), '@', 1)),
      'customer'
    )
    on conflict (id) do nothing;
  exception when others then
    null;
  end;
  return new;
end
$fn$;

do $do$
begin
  execute 'drop trigger if exists trg_create_profile_for_new_user on auth.users';
  execute 'create trigger trg_create_profile_for_new_user
             after insert on auth.users
             for each row execute function public.fn_create_profile_for_new_user()';
  raise notice 'Baseline: đã tạo trigger tự sinh profile.';
exception when others then
  raise warning 'Không tạo được trigger trên auth.users (%): dùng supabase/scripts/bootstrap_admin.sql', sqlerrm;
end
$do$;

-- 9.3 Chặn người dùng tự đổi cột đặc quyền của chính mình
create or replace function public.fn_protect_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if public.is_admin() then
    return new;
  end if;
  if new.role is distinct from old.role
     or new.kyc_status is distinct from old.kyc_status
     or new.account_status is distinct from old.account_status
     or new.total_orders is distinct from old.total_orders
     or new.total_spent is distinct from old.total_spent then
    raise exception 'VCUBE: không được tự thay đổi role/kyc_status/account_status/total_*'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$fn$;

drop trigger if exists trg_protect_profile_privileged_columns on public.user_profiles;
create trigger trg_protect_profile_privileged_columns
  before update on public.user_profiles
  for each row execute function public.fn_protect_profile_privileged_columns();

-- 9.4 Cập nhật kho khi ghi log nhập/xuất vật liệu
create or replace function public.fn_sync_material_on_inventory_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if new.action = 'Import' then
    update public.workshop_materials
       set current_stock_grams = coalesce(current_stock_grams, 0) + new.grams,
           price_per_kg = coalesce(nullif(new.price_per_kg_at_time, 0), price_per_kg),
           stock_status = case
             when coalesce(current_stock_grams, 0) + new.grams <= 0 then 'OutOfStock'
             when coalesce(current_stock_grams, 0) + new.grams <= low_stock_threshold_grams then 'LowStock'
             else 'Tracking' end,
           updated_at = now()
     where id = new.material_id;
  elsif new.action = 'Export' then
    update public.workshop_materials
       set current_stock_grams = greatest(0, coalesce(current_stock_grams, 0) - new.grams),
           stock_status = case
             when greatest(0, coalesce(current_stock_grams, 0) - new.grams) <= 0 then 'OutOfStock'
             when greatest(0, coalesce(current_stock_grams, 0) - new.grams) <= low_stock_threshold_grams then 'LowStock'
             else 'Tracking' end,
           updated_at = now()
     where id = new.material_id;
  end if;
  return new;
end
$fn$;

drop trigger if exists trg_sync_material_on_inventory_log on public.material_inventory_logs;
create trigger trg_sync_material_on_inventory_log
  after insert on public.material_inventory_logs
  for each row execute function public.fn_sync_material_on_inventory_log();

-- 9.5 Tự cập nhật updated_at
create or replace function public.fn_touch_updated_at()
returns trigger language plpgsql as $fn$
begin
  new.updated_at := now();
  return new;
end
$fn$;

do $do$
declare
  t text;
begin
  foreach t in array array['products','materials','printer_fleet','accessories',
                           'workshop_partners','site_content','pricing_configs',
                           'orders','user_profiles','designer_profiles',
                           'customer_profiles','workshop_profiles','workshop_machines',
                           'workshop_materials','workshop_accessories',
                           'app_settings','warranty_claims',
                           'reviews','digital_assets','cart_items','workshop_commission_terms'] loop
    if to_regclass('public.' || quote_ident(t)) is not null then
      execute format('drop trigger if exists trg_touch_updated_at on public.%I', t);
      execute format('create trigger trg_touch_updated_at before update on public.%I
                      for each row execute function public.fn_touch_updated_at()', t);
    end if;
  end loop;
end
$do$;

-- 9.6 Giữ products.reviews_count / products.rating khớp với đánh giá ĐÃ published
-- ------------------------------------------------------------------------------
-- Chọn TRIGGER thay vì tầng service: `products.rating`/`reviews_count` là số liệu hiển thị
-- công khai, nên nếu một đường ghi (admin ẩn đánh giá, xoá tác giả theo cascade, SQL tay,
-- hoặc một service viết sau này) quên cập nhật thì con số sẽ trôi khỏi thực tế mà không ai
-- biết. Trigger TÍNH LẠI từ đầu bằng count + avg ⇒ không bao giờ lệch, cùng khuôn với
-- fn_sync_material_on_inventory_log (mục 9.4).
-- 0 đánh giá published ⇒ reviews_count = 0, và GIỮ NGUYÊN rating cũ (không ghi 5.0 bịa —
-- UI phải dựa vào reviews_count = 0 để hiện "Chưa có đánh giá").
-- SECURITY DEFINER là BẮT BUỘC: policy trên products chỉ cho admin ghi, nên nếu chạy bằng
-- quyền người gọi thì lệnh UPDATE bên dưới bị RLS lọc và âm thầm không làm gì.
create or replace function public.fn_recompute_product_review_stats(p_product_id text)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_cnt int;
  v_avg numeric;
begin
  if p_product_id is null then
    return;
  end if;

  select count(*), avg(rating)::numeric(3,2)
    into v_cnt, v_avg
    from public.reviews
   where target_type = 'product'
     and target_id = p_product_id
     and status = 'published';

  update public.products p
     set reviews_count = v_cnt,
         rating = coalesce(v_avg, p.rating),
         updated_at = now()
   where p.id = p_product_id
     and (p.reviews_count is distinct from v_cnt
          or (v_avg is not null and p.rating is distinct from v_avg));
end
$fn$;

create or replace function public.fn_sync_product_review_stats()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  -- Xoá: chỉ cần tính lại sản phẩm cũ.
  if tg_op = 'DELETE' then
    if old.target_type = 'product' then
      perform public.fn_recompute_product_review_stats(old.target_id);
    end if;
    return old;
  end if;

  -- Thêm/sửa: tính lại sản phẩm mới nếu đích là sản phẩm.
  if new.target_type = 'product' then
    perform public.fn_recompute_product_review_stats(new.target_id);
  end if;

  -- Đổi đích đánh giá ⇒ phải tính lại cả sản phẩm CŨ, nếu không số cũ sẽ đứng yên.
  if tg_op = 'UPDATE' and old.target_type = 'product'
     and (old.target_id is distinct from new.target_id or new.target_type <> 'product') then
    perform public.fn_recompute_product_review_stats(old.target_id);
  end if;

  return new;
end
$fn$;

drop trigger if exists trg_sync_product_review_stats on public.reviews;
create trigger trg_sync_product_review_stats
  after insert or update or delete on public.reviews
  for each row execute function public.fn_sync_product_review_stats();

-- ==============================================================================
-- 10. STORAGE BUCKETS
-- ==============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true, 10485760,
   array['image/png','image/jpeg','image/webp','image/gif']),
  ('cad-files', 'cad-files', false, 157286400,
   array['application/octet-stream','model/stl','model/step','model/3mf','model/obj','application/zip'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ==============================================================================
-- 11. REALTIME
-- ==============================================================================
do $do$
declare
  t text;
begin
  foreach t in array array['products','materials','printer_fleet','site_content',
                           'pricing_configs','orders','accessories',
                           'app_settings','pricing_global_settings','order_files',
                           'custom_design_requests'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception
      when duplicate_object then null;
      when undefined_object then
        raise notice 'Realtime: publication supabase_realtime không tồn tại — bỏ qua';
        exit;
      when others then null;
    end;
  end loop;
end
$do$;

-- ==============================================================================
-- 12. SEED TỐI THIỂU
-- ==============================================================================
insert into public.site_content (id) values ('default') on conflict (id) do nothing;
insert into public.pricing_global_settings (id) values ('global') on conflict (id) do nothing;

-- app_settings: hang RONG. tax_code = NULL (chu du an chot: de trong cho admin
-- nhap; chua cau hinh thi khong hien ma nao — 09-admin-settings.md §6 #1).
-- Cac cot con lai NULL = "chua cau hinh", client phai hien "chua cau hinh",
-- KHONG duoc roi ve mot gia tri doan.
insert into public.app_settings (id, tax_code, settings)
values ('settings', null, '{}'::jsonb)
on conflict (id) do nothing;

-- ==============================================================================
-- 12b. GO DEFAULT SO LIEU BIA (Dot 25 / D8a)
-- ==============================================================================
-- `create table if not exists` la NO-OP voi bang DA TON TAI ⇒ sua DDL o tren KHONG du:
-- phai `alter column ... drop default` cho tung cot. Va voi cot NOT NULL thi phai
-- `drop not null` nua, neu khong moi insert khong gui cot do se fail 23502.
-- NULL = CHUA KHAI (UI phai chiu duoc NULL). Day la cac cot da biet gia tri "bia":
alter table public.products                 alter column rating                           drop default;
alter table public.products                 alter column print_time                       drop default;
alter table public.products                 alter column designer                         drop default;
alter table public.products                 alter column cad_format                       drop default;
alter table public.materials                alter column brand                            drop default;
alter table public.materials                alter column density                          drop default;
alter table public.materials                alter column strength                         drop default;
alter table public.materials                alter column heat_resistance                  drop default;
alter table public.materials                alter column flexibility                      drop default;
alter table public.materials                alter column cost_per_kg                      drop default;
alter table public.materials                alter column price_per_gram                   drop default;
alter table public.materials                alter column unit_price_multiplier            drop default;
alter table public.materials                alter column spool_weight_grams               drop default;
alter table public.materials                alter column stock_rolls_count                drop default;
alter table public.materials                alter column extruder_temp_min                drop default;
alter table public.materials                alter column extruder_temp_max                drop default;
alter table public.materials                alter column bed_temp                         drop default;
alter table public.printer_fleet            alter column brand                            drop default;
alter table public.printer_fleet            alter column bed_dimensions                   drop default;
alter table public.printer_fleet            alter column nozzle_diameter                  drop default;
alter table public.printer_fleet            alter column power_kw                         drop default;
alter table public.printer_fleet            alter column acquisition_cost                 drop default;
alter table public.printer_fleet            alter column expected_lifetime_hours          drop default;
alter table public.printer_fleet            alter column consumables_hourly_rate          drop default;
alter table public.printer_fleet            alter column hourly_rate                      drop default;
alter table public.printer_fleet            alter column hourly_cost                      drop default;
alter table public.printer_fleet            alter column max_print_speed_mms              drop default;
alter table public.printer_fleet            alter column heated_bed_max_temp              drop default;
alter table public.accessories              alter column low_stock_threshold              drop default;
alter table public.accessories              alter column supplier                         drop default;
alter table public.workshop_partners        alter column rating                           drop default;
alter table public.workshop_partners        alter column sla_on_time_rate                 drop default;
alter table public.workshop_partners        alter column max_build_volume                 drop default;
alter table public.designer_profiles        alter column rating                           drop default;
alter table public.workshop_machines        alter column hourly_rate                      drop default;
alter table public.workshop_machines        alter column bed_dimensions                   drop default;
alter table public.workshop_materials       alter column price_per_kg                     drop default;
alter table public.workshop_materials       alter column current_stock_grams              drop default;
alter table public.workshop_materials       alter column low_stock_threshold_grams        drop default;
alter table public.quotes                   alter column volume_cm3                       drop default;
alter table public.quotes                   alter column infill_percent                   drop default;
alter table public.quotes                   alter column layer_height_mm                  drop default;
alter table public.digital_assets            alter column file_size_bytes                drop default;
alter table public.digital_assets            alter column checksum                        drop default;
alter table public.products                 alter column rating                           drop not null;
alter table public.products                 alter column designer                         drop not null;
alter table public.materials                alter column density                          drop not null;
alter table public.materials                alter column cost_per_kg                      drop not null;
alter table public.materials                alter column price_per_gram                   drop not null;
alter table public.materials                alter column unit_price_multiplier            drop not null;
alter table public.materials                alter column spool_weight_grams               drop not null;
alter table public.materials                alter column stock_rolls_count                drop not null;
alter table public.printer_fleet            alter column bed_dimensions                   drop not null;
alter table public.accessories              alter column low_stock_threshold              drop not null;
alter table public.workshop_partners        alter column max_build_volume                 drop not null;
alter table public.workshop_machines        alter column bed_dimensions                   drop not null;
alter table public.workshop_materials       alter column price_per_kg                     drop not null;
alter table public.workshop_materials       alter column current_stock_grams              drop not null;
alter table public.workshop_materials       alter column low_stock_threshold_grams        drop not null;
alter table public.digital_assets            alter column file_size_bytes                drop not null;
alter table public.digital_assets            alter column checksum                        drop not null;
-- ------------------------------------------------------------------------------
-- 13. KIEM TRA CUOI (khong lam fail migration)
-- ------------------------------------------------------------------------------
do $do$
declare
  v_missing text[] := array[]::text[];
  v_def text;
  v_cnt int;
begin
  -- (a) site_content.settings phai TON TAI that (day la loi da gap tren production:
  --     `create table if not exists` la no-op ⇒ cot khong duoc them).
  select count(*) into v_cnt
    from information_schema.columns
   where table_schema = 'public' and table_name = 'site_content' and column_name = 'settings';
  if v_cnt = 0 then
    v_missing := v_missing || 'site_content.settings';
  end if;

  -- (b) 3 default nghiep vu phai da bi bo
  for v_def in
    select column_default from information_schema.columns
     where table_schema = 'public' and table_name = 'pricing_global_settings'
       and column_name in ('electricity_rate_vnd','labor_hourly_rate_vnd','vat_percent')
       and column_default is not null
  loop
    v_missing := v_missing || ('default con lai: ' || v_def);
  end loop;

  -- (c) 2 CHECK constraint phai ton tai
  select count(*) into v_cnt
    from pg_constraint
   where conrelid = 'public.pricing_global_settings'::regclass
     and conname in ('pricing_global_settings_vat_range_chk','pricing_global_settings_rates_nonneg_chk');
  if v_cnt <> 2 then
    v_missing := v_missing || format('thieu CHECK constraint (%s/2)', v_cnt);
  end if;

  -- (d) 4 bang moi phai ton tai
  select count(*) into v_cnt
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and c.relname in ('app_settings','setting_audit','warranty_claims','order_files');
  if v_cnt <> 4 then
    v_missing := v_missing || format('thieu bang moi (%s/4)', v_cnt);
  end if;

  -- (e) 3 bang cua Dot 10 (reviews/digital_assets/cart_items) phai ton tai
  select count(*) into v_cnt
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and c.relname in ('reviews','digital_assets','cart_items');
  if v_cnt <> 3 then
    v_missing := v_missing || format('thieu bang Dot 10 (%s/3)', v_cnt);
  end if;

  -- (f) bang order_items (Dot 25) phai ton tai
  select count(*) into v_cnt
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and c.relname = 'order_items';
  if v_cnt <> 1 then
    v_missing := v_missing || 'thieu bang order_items (Dot 25)';
  end if;

  -- (g) 14 cot snapshot/payout cua orders phai ton tai
  select count(*) into v_cnt
    from information_schema.columns
   where table_schema = 'public' and table_name = 'orders'
     and column_name in ('subtotal_amount','vat_percent_snapshot','vat_amount',
                         'platform_fee_percent_snapshot','platform_fixed_fee_snapshot','platform_fee_amount',
                         'workshop_payout_amount','designer_payout_amount',
                         'workshop_payout_status','designer_payout_status',
                         'workshop_payout_paid_at','workshop_payout_paid_by',
                         'designer_payout_paid_at','designer_payout_paid_by');
  if v_cnt <> 14 then
    v_missing := v_missing || format('thieu cot snapshot/payout cua orders (%s/14)', v_cnt);
  end if;

  -- (h) bang workshop_commission_terms (Dot 25) phai ton tai + cot ro ri phai DA BI XOA
  select count(*) into v_cnt
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and c.relname = 'workshop_commission_terms';
  if v_cnt <> 1 then
    v_missing := v_missing || 'thieu bang workshop_commission_terms (Dot 25)';
  end if;

  select count(*) into v_cnt
    from information_schema.columns
   where table_schema = 'public' and table_name = 'workshop_partners'
     and column_name = 'platform_commission_percent';
  if v_cnt <> 0 then
    v_missing := v_missing || 'cot ro ri workshop_partners.platform_commission_percent VAN CON';
  end if;

  if array_length(v_missing, 1) > 0 then
    raise warning 'BASELINE CHUA AP DU: %', array_to_string(v_missing, ' | ');
    raise warning 'Xem phan "GHI CHU VAN HANH" o cuoi file: bang da ton tai thi phai ALTER.';
  else
    raise notice 'Baseline: OK — site_content.settings co that, default da bo, CHECK da tao, 4 bang moi co that.';
  end if;
  raise notice 'Baseline: xong. Buoc tiep theo: 20261010_harden_rls.sql';
end
$do$;

commit;

-- ==============================================================================
-- GHI CHÚ VẬN HÀNH
-- ------------------------------------------------------------------------------
-- * Danh mục sản phẩm KHÔNG seed ở đây. Client tự seed từ mockData khi bảng rỗng
--   (`dbService.seedInitialProductsIfEmpty`), nhưng thao tác đó cần quyền admin.
--   Vì vậy: chạy bootstrap_admin.sql → đăng nhập → tải lại trang chủ một lần.
-- * Giá & vật liệu: nhập qua /admin (PricingConfigPanel) hoặc bằng SQL.
-- * Thứ tự chạy + kiểm chứng: docs/security/rls-runbook.md
-- ==============================================================================

-- ##############################################################################
-- PHẦN 3/16 — supabase/migrations/20261010_harden_rls.sql
-- HARDEN RLS — toàn bộ policy do file này tạo (90 policy bảng + 21 policy storage). Tự dọn policy cũ/lạ.
-- ##############################################################################

-- ==============================================================================
-- VCUBE — HARDEN RLS (20261010)
-- ==============================================================================
-- Mục tiêu: chấm dứt 3 lỗ hổng đang tồn tại trên production
--   (1) anon GHI được products/materials/printer_fleet/pricing_config
--   (2) anon ĐỌC được toàn bộ orders (tên, SĐT, địa chỉ, secure_access_token)
--   (3) anon ĐỌC được toàn bộ user_profiles (email, điện thoại, kyc_details)
--
-- NGUYÊN NHÂN GỐC: các policy trong 20260904_complete_vcube_schema_and_seeds.sql
--   (và các file sau) dùng `FOR ALL USING (true)` KHÔNG kiểm tra quyền, và các
--   migration "hardening" sau đó chỉ DROP policy TRÙNG TÊN của chính nó. Postgres
--   OR các policy permissive với nhau, nên policy `USING (true)` cũ vẫn còn hiệu lực
--   và vô hiệu hoá mọi policy siết chặt hơn.
--
-- ĐẶC ĐIỂM CỦA FILE NÀY
--   * Idempotent: chạy lại nhiều lần không lỗi, không nhân bản policy.
--   * Thích ứng: schema production không chắc chắn (4 file migration định nghĩa
--     trùng bảng orders/user_profiles với cột khác nhau), nên mọi policy được tạo
--     có kiểm tra sự tồn tại của bảng + cột trước khi tạo.
--   * Tự dọn: xoá MỌI policy còn sót trên bảng mục tiêu không nằm trong allowlist
--     (kể cả policy tạo tay trong Dashboard).
--   * Có kiểm tra cuối file: cảnh báo nếu còn policy permissive nào.
--
-- ⚠️ SAU KHI CHẠY: phải chạy `supabase/scripts/bootstrap_admin.sql` để cấp quyền
--    admin cho tài khoản của bạn (quyền admin nay đọc từ public.user_profiles.role,
--    KHÔNG còn đọc từ user_metadata hay email hardcode).
--    Kiểm chứng: `node scripts/verify-rls.mjs`
--
-- Rollback/khắc phục sự cố: xem docs/security/rls-runbook.md
-- ==============================================================================

begin;

-- ==============================================================================
-- 1. HELPER: hàm đọc vai trò của người gọi
-- ==============================================================================
-- Lý do dùng SECURITY DEFINER: policy trên user_profiles cần đọc user_profiles,
-- nếu đọc trực tiếp sẽ đệ quy vô hạn. Hàm này chạy bằng quyền owner (postgres) nên
-- bỏ qua RLS, nhưng CHỈ trả về vai trò của chính người gọi (lọc theo auth.uid()).
-- `set search_path` cố định để chống hijack.
do $do$
begin
  if to_regclass('public.user_profiles') is null then
    -- Không có bảng profile: mọi người là 'anon' trừ khi có nhánh fallback bên dưới.
    execute $fn$
      create or replace function public.current_app_role()
      returns text language sql stable security definer set search_path = public
      as $body$ select 'anon'::text $body$;
    $fn$;
  else
    execute $fn$
      create or replace function public.current_app_role()
      returns text language sql stable security definer set search_path = public
      as $body$
        select coalesce(
          (select up.role
             from public.user_profiles up
            where up.id::text = (select auth.uid())::text
            limit 1),
          'anon'
        );
      $body$;
    $fn$;
  end if;
end
$do$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $body$ select public.current_app_role() = 'admin' $body$;

-- is_admin_or_lab(): admin HOAC lab. Dung cho warranty_claims / order_files
-- (09-admin-settings.md §4: "Admin/lab doc tat ca + doi status").
create or replace function public.is_admin_or_lab()
returns boolean language sql stable security definer set search_path = public
as $body$ select public.current_app_role() in ('admin','lab') $body$;

grant execute on function public.current_app_role() to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_admin_or_lab() to anon, authenticated;

comment on function public.current_app_role() is
  'VCUBE: vai trò thật của người gọi, đọc từ public.user_profiles.role. Không dùng user_metadata.';

-- current_workshop_partner_id(): partner_id của xưởng in đang đăng nhập (NULL nếu người
-- gọi không phải xưởng). Dùng cho 2 policy `orders` của xưởng (mục 5b) và trigger chống
-- sửa cột đặc quyền (mục 6c).
--
-- ⚠️ `workshop_profiles` KHÔNG có unique trên `user_id` (một user có thể có nhiều hàng),
-- nên helper phải `order by updated_at desc nulls last limit 1`: subquery trả >1 hàng
-- trong biểu thức policy sẽ nổ 21000 "more than one row returned by a subquery", và
-- `select ... where user_id = auth.uid()` trần cũng lỗi 42P10 nếu có >1 hàng.
--
-- SECURITY DEFINER: đọc `workshop_profiles` bằng quyền owner nên không phụ thuộc policy
-- của bảng đó; `search_path` cố định để chống hijack. Hàm chỉ trả `partner_id` CỦA CHÍNH
-- người gọi (lọc theo auth.uid()), không lộ dữ liệu của xưởng khác.
-- Cố ý CHỈ grant cho `authenticated`: cả 2 policy dùng hàm này đều `to authenticated`,
-- `anon` không có đường nào gọi tới nó.
create or replace function public.current_workshop_partner_id()
returns text language sql stable security definer set search_path = public
as $body$
  select wp.partner_id
    from public.workshop_profiles wp
   where wp.user_id::text = (select auth.uid())::text
     and wp.partner_id is not null
   order by wp.updated_at desc nulls last
   limit 1
$body$;

grant execute on function public.current_workshop_partner_id() to authenticated;

comment on function public.current_workshop_partner_id() is
  'VCUBE: partner_id của xưởng in đang đăng nhập (NULL nếu không phải xưởng). user_id không unique nên chỉ lấy hàng mới nhất; không lộ dữ liệu xưởng khác.';

-- ==============================================================================
-- 2. HELPER TẠM (bị xoá ở cuối file) — tạo policy có kiểm tra bảng + cột
-- ==============================================================================
create or replace function public._vcube_make_policy(
  p_table text,
  p_name  text,
  p_cmd   text,          -- select | insert | update | delete | all
  p_roles text[],
  p_using text,          -- null nếu không hợp lệ với p_cmd
  p_check text           -- null nếu không hợp lệ với p_cmd
) returns void
language plpgsql
as $fn$
declare
  v_sql text;
  v_kind "char";
begin
  select c.relkind into v_kind
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = p_table;

  if v_kind is null then
    raise notice 'SKIP  policy % : public.% không tồn tại', p_name, p_table;
    return;
  end if;
  if v_kind not in ('r', 'p') then
    raise notice 'SKIP  policy % : public.% là % (view không nhận policy)', p_name, p_table, v_kind;
    return;
  end if;

  -- Chuẩn hoá theo loại lệnh: INSERT không có USING, SELECT/DELETE không có WITH CHECK.
  if p_cmd = 'insert' then p_using := null; end if;
  if p_cmd in ('select', 'delete') then p_check := null; end if;

  execute format('drop policy if exists %I on public.%I', p_name, p_table);

  v_sql := format(
    'create policy %I on public.%I for %s to %s',
    p_name, p_table, p_cmd, array_to_string(p_roles, ', ')
  );
  if p_using is not null then v_sql := v_sql || ' using (' || p_using || ')'; end if;
  if p_check is not null then v_sql := v_sql || ' with check (' || p_check || ')'; end if;

  execute v_sql;
  raise notice 'OK    policy % on public.%', p_name, p_table;
exception
  when others then
    raise warning 'FAIL  policy % on public.% : % (%)', p_name, p_table, sqlerrm, sqlstate;
end
$fn$;

create or replace function public._vcube_has_columns(p_table text, p_cols text[])
returns boolean
language sql stable
as $fn$
  select coalesce(bool_and(exists (
    select 1 from information_schema.columns c
     where c.table_schema = 'public'
       and c.table_name = p_table
       and c.column_name = col
  )), true)
  from unnest(coalesce(p_cols, array[]::text[])) as col;
$fn$;

-- ==============================================================================
-- 3. DROP TOÀN BỘ POLICY CŨ (mọi tên đã từng được tạo trong repo)
-- ==============================================================================
do $do$
declare
  rec record;
  v_tables text[] := array[
    'products','orders','user_profiles','materials','printer_fleet','pricing_config',
    'pricing_configs','cost_rules','site_content','accessories','workshop_partners',
    'payment_transactions','workshop_profiles','workshop_machines','workshop_materials',
    'material_inventory_logs','designer_profiles','customer_profiles',
    'pricing_global_settings','workshop_accessories',
    'app_settings','setting_audit','warranty_claims','order_files','reviews','digital_assets','cart_items','quotes','kyc_records','order_items','workshop_commission_terms',
    'custom_design_requests'
  ];
  v_names text[] := array[
    -- products
    'Public can view published products','Admins can manage products',
    'Public read published products','Admin full access',
    -- orders
    'Public can view orders','Public can insert orders','Admins can update orders',
    'Users can read their own orders','Guests can read order with matching secure token',
    'Public can create orders','Admins have full access to orders',
    'Users can read own orders','Guest token holder can read order',
    'Anyone can insert an order',
    -- user_profiles
    'Users can view profiles','Admins can manage profiles',
    'Users can read own profile','Users can update own profile','Admins can manage all profiles',
    -- catalog
    'Public can read materials','Admins can manage materials',
    'Public can read printer fleet','Admins can manage printer fleet',
    'Public can read pricing config','Admins can manage pricing config',
    'Public can read active pricing config','Admins can manage pricing configs',
    'Public can read site content','Admins can update site content',
    'Public can read accessories','Admins can manage accessories',
    'Public can read workshop partners','Admins can manage workshop partners',
    -- cost rules
    'Only admin can view and modify cost rules',
    -- payment
    'Anyone can record payment transaction','Admins can view payment transactions',
    -- workshop / role profiles
    'Public can view verified workshops','Workshop owners can update own profile',
    'Admins can manage all workshop profiles',
    'Public can view active machines','Workshop owners can manage own machines',
    'Public can view workshop materials','Workshop owners can manage own materials',
    'Workshop owners and admins can view inventory logs',
    'Workshop owners and admins can insert inventory logs',
    'Public can view designer profiles','Designers can update own profile',
    'Admins can manage all designer profiles',
    'Customers can view own profile','Customers can update own profile',
    'Admins can manage all customer profiles',
    'Public can view pricing settings','Admins can update pricing settings',
    'Public can view active accessories','Admins and workshops can manage accessories',
    -- app_settings / setting_audit / warranty_claims / order_files (2026-09)
    'app_settings_public_read','app_settings_admin_write',
    'setting_audit_admin_read','setting_audit_admin_insert',
    'warranty_claims_customer_read','warranty_claims_customer_insert',
    'warranty_claims_admin_update','order_files_buyer_read','order_files_admin_write',
    'Public can read app settings','Admins can manage app settings',
    'Admins can read setting audit','Anyone can insert setting audit',
    'Customers can read own warranty claims','Customers can create warranty claims',
    'Admins and lab can manage warranty claims','Buyers can read own order files',
    'Admins can manage order files'
  ];
begin
  for rec in
    select p.schemaname, p.tablename, p.policyname
      from pg_policies p
     where p.schemaname = 'public'
       and p.tablename = any (v_tables)
       and p.policyname = any (v_names)
  loop
    execute format('drop policy if exists %I on %I.%I', rec.policyname, rec.schemaname, rec.tablename);
  end loop;
  raise notice 'Bước 3: đã xoá policy cũ theo tên (nếu tồn tại).';
end
$do$;

-- ==============================================================================
-- 4. BẬT RLS CHO MỌI BẢNG MỤC TIÊU
-- ==============================================================================
do $do$
declare
  t text;
  v_tables text[] := array[
    'products','orders','user_profiles','materials','printer_fleet','pricing_config',
    'pricing_configs','cost_rules','site_content','accessories','workshop_partners',
    'payment_transactions','workshop_profiles','workshop_machines','workshop_materials',
    'material_inventory_logs','designer_profiles','customer_profiles',
    'pricing_global_settings','workshop_accessories',
    'app_settings','setting_audit','warranty_claims','order_files','reviews','digital_assets','cart_items','quotes','kyc_records','order_items','workshop_commission_terms',
    'custom_design_requests'
  ];
begin
  foreach t in array v_tables loop
    -- CHỈ bật RLS cho bảng thật. `to_regclass` trả về cả VIEW, mà
    -- ALTER TABLE ... ENABLE ROW LEVEL SECURITY trên view sẽ lỗi 42809.
    -- View được bảo vệ bằng `security_invoker = true` + policy của bảng gốc.
    declare
      v_kind "char";
    begin
      select c.relkind into v_kind
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = t;

      if v_kind is null then
        raise notice 'SKIP  enable RLS: public.% không tồn tại', t;
      elsif v_kind in ('r', 'p') then
        execute format('alter table public.%I enable row level security', t);
      else
        raise notice 'SKIP  enable RLS: public.% là % (không phải bảng)', t, v_kind;
      end if;
    end;
  end loop;

  -- Cấp quyền cho custom_design_requests
  if to_regclass('public.custom_design_requests') is not null then
    execute 'grant select, insert, update on public.custom_design_requests to authenticated';
  end if;
end
$do$;

-- ==============================================================================
-- 5. TẠO POLICY ĐÚNG
-- ==============================================================================
do $do$
declare
  -- catalog = dữ liệu bán hàng công khai: ai cũng đọc, chỉ admin ghi
  v_catalog_read text[] := array[
    'materials','printer_fleet','accessories','workshop_partners','site_content',
    'pricing_configs','workshop_machines','workshop_materials','designer_profiles',
    'pricing_global_settings','workshop_accessories'
  ];
  t text;
  v_owner_pred text;
  v_has_user_id boolean;
  v_has_email boolean;
  v_guest_check text;
begin
  -- ---------- 5.1 products ----------
  perform public._vcube_make_policy(
    'products', 'vcube_products_public_read', 'select', array['anon','authenticated'],
    $p$status in ('published','Published')$p$, null);
  perform public._vcube_make_policy(
    'products', 'vcube_products_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- ---------- 5.2 orders ----------
  -- (a) chủ đơn đọc đơn của mình — chỉ tạo nếu suy ra được danh tính chủ đơn
  select exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='orders' and column_name='user_id')
    into v_has_user_id;
  select exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='orders' and column_name='customer_email')
    into v_has_email;

  if v_has_user_id then
    v_owner_pred := 'user_id::text = (select auth.uid())::text';
    if v_has_email then
      v_owner_pred := v_owner_pred || ' or customer_email = (select auth.jwt() ->> ''email'')';
    end if;
  elsif v_has_email then
    v_owner_pred := 'customer_email = (select auth.jwt() ->> ''email'')';
  else
    v_owner_pred := null;
    raise warning 'orders: không có cột user_id/customer_email — bỏ policy đọc theo chủ đơn.';
  end if;

  if v_owner_pred is not null then
    perform public._vcube_make_policy(
      'orders', 'vcube_orders_owner_read', 'select', array['authenticated'], v_owner_pred, null);
  end if;

  -- (b) admin toàn quyền
  perform public._vcube_make_policy(
    'orders', 'vcube_orders_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- (c) guest checkout: CHO PHÉP insert nhưng phải có token tra cứu hợp lệ.
  --     (không có policy SELECT cho anon — tra cứu đi qua RPC get_order_by_guest_token)
  if public._vcube_has_columns('orders', array['secure_access_token']) then
    -- Dựng biểu thức Ở THỜI ĐIỂM TẠO policy. KHÔNG được gọi hàm tạm `_vcube_*`
    -- bên trong biểu thức policy: các hàm đó bị drop ở bước 10, policy sẽ vỡ lúc
    -- runtime với lỗi "function public._vcube_has_columns does not exist".
    v_guest_check := 'secure_access_token is not null and length(btrim(secure_access_token)) >= 12';
    if public._vcube_has_columns('orders', array['customer_email']) then
      v_guest_check := v_guest_check || ' and coalesce(btrim(customer_email), '''') <> ''''';
    end if;
    if public._vcube_has_columns('orders', array['items']) then
      v_guest_check := v_guest_check || ' and items is not null';
    end if;

    -- Chủ đơn — chống MẠO DANH: `user_id` do CLIENT gửi lên
    -- (src/backend/supabase/database.ts:290). ĐÃ KIỂM CHỨNG THẬT trên production: insert bằng anon
    -- với `user_id` của NGƯỜI KHÁC trả HTTP 201 — DB nhận một đơn thuộc về người khác.
    -- Luật: `user_id is null` (guest checkout — và trường hợp client không suy ra được phiên)
    -- VẪN hợp lệ; mọi giá trị khác PHẢI bằng `auth.uid()` của người đang đăng nhập.
    if public._vcube_has_columns('orders', array['user_id']) then
      v_guest_check := v_guest_check
        || ' and (user_id is null or user_id::text = (select auth.uid())::text)';
    else
      raise warning 'orders: thiếu cột user_id — không ràng buộc được chủ đơn khi insert.';
    end if;

    -- Không ràng buộc `status`: client hiện gửi status tuỳ ý khi tạo đơn. Chỉ admin
    -- được UPDATE nên rủi ro còn lại là sai dữ liệu, không phải leo quyền. Cách đúng
    -- là tạo đơn qua Edge Function để ép status ở phía server.
    perform public._vcube_make_policy(
      'orders', 'vcube_orders_guest_insert', 'insert', array['anon','authenticated'],
      null, v_guest_check);
  else
    raise warning 'orders: thiếu cột secure_access_token — guest checkout cần xử lý thủ công.';
  end if;
  -- Lưu ý: KHÔNG tạo policy SELECT cho anon/authenticated trên orders.

  -- ---------- 5.3 user_profiles ----------
  perform public._vcube_make_policy(
    'user_profiles', 'vcube_profiles_self_read', 'select', array['authenticated'],
    'id::text = (select auth.uid())::text', null);
  perform public._vcube_make_policy(
    'user_profiles', 'vcube_profiles_self_update', 'update', array['authenticated'],
    'id::text = (select auth.uid())::text', 'id::text = (select auth.uid())::text');
  perform public._vcube_make_policy(
    'user_profiles', 'vcube_profiles_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');
  -- Không có policy nào cho anon ⇒ anon không đọc được profile của bất kỳ ai.

  -- ---------- 5.4 catalog công khai ----------
  foreach t in array v_catalog_read loop
    perform public._vcube_make_policy(
      t, 'vcube_' || t || '_public_read', 'select', array['anon','authenticated'], 'true', null);
    perform public._vcube_make_policy(
      t, 'vcube_' || t || '_admin_write', 'all', array['authenticated'],
      'public.is_admin()', 'public.is_admin()');
  end loop;

  -- workshop_profiles: chỉ xưởng đã xác minh được xem công khai
  perform public._vcube_make_policy(
    'workshop_profiles', 'vcube_workshop_profiles_public_read', 'select', array['anon','authenticated'],
    $p$verified_status = 'Verified'$p$, null);
  if public._vcube_has_columns('workshop_profiles', array['user_id']) then
    perform public._vcube_make_policy(
      'workshop_profiles', 'vcube_workshop_profiles_owner_read', 'select', array['authenticated'],
      'user_id::text = (select auth.uid())::text or public.is_admin()', null);
    perform public._vcube_make_policy(
      'workshop_profiles', 'vcube_workshop_profiles_owner_update', 'update', array['authenticated'],
      'user_id::text = (select auth.uid())::text or public.is_admin()',
      'user_id::text = (select auth.uid())::text or public.is_admin()');
    -- B1 (P0): chủ sở hữu TỰ TẠO hồ sơ xưởng. Trước mục này, `workshop_profiles` chỉ có
    -- select/update/admin ⇒ tài khoản xưởng THẬT không thể lưu hồ sơ (onboarding chặn ở
    -- tầng DB; `WorkshopOnboardingWizard` gọi `saveWorkshopProfile` và nhận 42501).
    --
    -- 🔴 HAI CỘT BỊ KHOÁ — đây là chống LEO THANG ĐẶC QUYỀN, không phải cho đẹp:
    --   * `partner_id is null`: helper `current_workshop_partner_id()` (mục 1) đọc CHÍNH
    --     cột này để cấp quyền đọc/cập nhật `orders` của xưởng (2 policy mục 5b + trigger
    --     mục 6c). Nếu chủ sở hữu được tự đặt `partner_id` tuỳ ý thì chỉ cần insert một
    --     hàng với `partner_id` của xưởng KHÁC là đọc và sửa được đơn của xưởng đó.
    --     Admin gán mã đối tác SAU, qua `vcube_workshop_profiles_admin_all`.
    --   * `verified_status = 'Pending'`: không ai tự xác minh mình. Hồ sơ `Verified` được
    --     đọc công khai (`vcube_workshop_profiles_public_read`) nên tự đặt 'Verified' là
    --     tự cấp cho mình trạng thái đã được duyệt.
    -- Cột `verified_status` có DEFAULT 'Pending' ⇒ client KHÔNG cần gửi cột này (DEFAULT
    -- được áp trước khi WITH CHECK chạy). `WorkshopOnboardingWizard.tsx:386` có gửi
    -- 'Pending' tường minh ⇒ khớp cả hai đường.
    --
    -- KHÔNG khoá `total_machines` / `active_machines_now` (quyết định CÓ Ý THỨC, đã báo
    -- coordinator):
    --   (1) VÔ HIỆU: `vcube_workshop_profiles_owner_update` ngay trên cho chủ sở hữu UPDATE
    --       mọi cột, nên khoá lúc INSERT thì họ đặt lại số ngay sau đó bằng một lệnh PATCH.
    --   (2) PHÁ LUỒNG THẬT: `saveWorkshopProfile` là UPSERT và LUÔN gửi 2 cột này
    --       (`workshopService.ts:548-549`); wizard gửi `machines.length`
    --       (`WorkshopOnboardingWizard.tsx:382-383`) ⇒ ép `= 0` làm insert fail 42501 với
    --       MỌI xưởng khai ≥1 máy — đúng P0 đang sửa.
    --   (3) Cách đúng (nếu muốn "số năng lực phải được xác minh"): trigger chặn cột cho CẢ
    --       insert lẫn update, cùng khuôn `fn_protect_order_privileged_columns` (mục 6c).
    --       Đã đề xuất coordinator; CHƯA thêm vì ngoài phạm vi được giao.
    perform public._vcube_make_policy(
      'workshop_profiles', 'vcube_workshop_profiles_owner_insert', 'insert', array['authenticated'],
      null,
      $p$user_id::text = (select auth.uid())::text and partner_id is null and verified_status = 'Pending'$p$);
    -- ⚠️ Policy trên chỉ đóng đường INSERT. Đường UPDATE (`vcube_workshop_profiles_owner_update`)
    -- vẫn KHÔNG giới hạn cột ⇒ cùng lớp leo thang vẫn đi qua được bằng PATCH `partner_id`
    -- hoặc `verified_status` trên hàng của chính mình. RLS không giới hạn được cột; cần
    -- trigger chặn cột (đã báo coordinator, xem mục 6c để biết khuôn).
  end if;
  perform public._vcube_make_policy(
    'workshop_profiles', 'vcube_workshop_profiles_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- customer_profiles / designer_profiles: chủ sở hữu + admin
  if public._vcube_has_columns('customer_profiles', array['user_id']) then
    perform public._vcube_make_policy(
      'customer_profiles', 'vcube_customer_profiles_owner_all', 'all', array['authenticated'],
      'user_id::text = (select auth.uid())::text or public.is_admin()',
      'user_id::text = (select auth.uid())::text or public.is_admin()');
  end if;
  perform public._vcube_make_policy(
    'customer_profiles', 'vcube_customer_profiles_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  if public._vcube_has_columns('designer_profiles', array['user_id']) then
    perform public._vcube_make_policy(
      'designer_profiles', 'vcube_designer_profiles_owner_all', 'all', array['authenticated'],
      'user_id::text = (select auth.uid())::text or public.is_admin()',
      'user_id::text = (select auth.uid())::text or public.is_admin()');
  end if;
  perform public._vcube_make_policy(
    'designer_profiles', 'vcube_designer_profiles_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- material_inventory_logs: xưởng sở hữu vật liệu hoặc admin
  perform public._vcube_make_policy(
    'material_inventory_logs', 'vcube_inventory_logs_owner_read', 'select', array['authenticated'],
    $p$public.is_admin() or exists (
         select 1 from public.workshop_materials wm
           join public.workshop_profiles wp on wp.id = wm.workshop_id
          where wm.id = material_inventory_logs.material_id
            and wp.user_id::text = (select auth.uid())::text
       )$p$, null);
  perform public._vcube_make_policy(
    'material_inventory_logs', 'vcube_inventory_logs_owner_insert', 'insert', array['authenticated'],
    null,
    $p$public.is_admin() or exists (
         select 1 from public.workshop_materials wm
           join public.workshop_profiles wp on wp.id = wm.workshop_id
          where wm.id = material_inventory_logs.material_id
            and wp.user_id::text = (select auth.uid())::text
       )$p$);
  perform public._vcube_make_policy(
    'material_inventory_logs', 'vcube_inventory_logs_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- payment_transactions: CHỈ admin (webhook thật phải dùng service_role, bypass RLS)
  perform public._vcube_make_policy(
    'payment_transactions', 'vcube_payment_transactions_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- cost_rules: chỉ admin
  perform public._vcube_make_policy(
    'cost_rules', 'vcube_cost_rules_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- pricing_config legacy: nếu là BẢNG thì siết policy; nếu là VIEW thì xử lý ở bước 7
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and c.relname = 'pricing_config' and c.relkind = 'r') then
    perform public._vcube_make_policy(
      'pricing_config', 'vcube_pricing_config_public_read', 'select', array['anon','authenticated'], 'true', null);
    perform public._vcube_make_policy(
      'pricing_config', 'vcube_pricing_config_admin_write', 'all', array['authenticated'],
      'public.is_admin()', 'public.is_admin()');
  end if;

  -- ---------- 5.4b app_settings / setting_audit ----------
  -- app_settings: noi dung phap ly hien thi cong khai (ten phap nhan, dia chi
  -- xuat hoa don, hotline, email, so tai khoan, dieu khoan). Cho anon doc, nhung
  -- CHI admin ghi. Ma so thue de NULL khi chua cau hinh — UI phai an, khong doan.
  perform public._vcube_make_policy(
    'app_settings', 'vcube_app_settings_public_read', 'select', array['anon','authenticated'],
    $p$true$p$, null);
  perform public._vcube_make_policy(
    'app_settings', 'vcube_app_settings_admin_insert', 'insert', array['authenticated'],
    null, 'public.is_admin()');
  perform public._vcube_make_policy(
    'app_settings', 'vcube_app_settings_admin_update', 'update', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- setting_audit: append-only. Chi admin doc va ghi; KHONG tao policy UPDATE
  -- hay DELETE cho bat ky vai tro nao ⇒ nhat ky khong the bi sua/xoa tu client.
  perform public._vcube_make_policy(
    'setting_audit', 'vcube_setting_audit_admin_read', 'select', array['authenticated'],
    'public.is_admin()', null);
  perform public._vcube_make_policy(
    'setting_audit', 'vcube_setting_audit_admin_insert', 'insert', array['authenticated'],
    null, 'public.is_admin()');

  -- ---------- 5.4c warranty_claims ----------
  -- Khach doc/tao claim cua CHINH minh (user_id = auth.uid()). Khach KHONG co
  -- policy UPDATE ⇒ khong the tu doi status/resolution/handled_by.
  if public._vcube_has_columns('warranty_claims', array['user_id']) then
    perform public._vcube_make_policy(
      'warranty_claims', 'vcube_warranty_claims_customer_read', 'select', array['authenticated'],
      'user_id::text = (select auth.uid())::text', null);
    perform public._vcube_make_policy(
      'warranty_claims', 'vcube_warranty_claims_customer_insert', 'insert', array['authenticated'],
      null, 'user_id::text = (select auth.uid())::text');
  else
    raise warning 'warranty_claims: thieu cot user_id — khach khong tao duoc claim';
  end if;
  -- admin/lab: doc tat ca + cap nhat trang thai / ghi chu xu ly
  perform public._vcube_make_policy(
    'warranty_claims', 'vcube_warranty_claims_staff_read', 'select', array['authenticated'],
    'public.is_admin_or_lab()', null);
  perform public._vcube_make_policy(
    'warranty_claims', 'vcube_warranty_claims_staff_update', 'update', array['authenticated'],
    'public.is_admin_or_lab()', 'public.is_admin_or_lab()');

  -- ---------- 5.4d order_files (mo khoa DoD #19: tai file CAD sau khi mua) ----------
  -- Nguoi mua doc duoc file thuoc DON CUA MINH qua bang lien ket that, thay cho
  -- heuristic `orders.items::text like '%…%'` truoc day.
  if public._vcube_has_columns('order_files', array['order_id','storage_path'])
     and public._vcube_has_columns('orders', array['user_id']) then
    perform public._vcube_make_policy(
      'order_files', 'vcube_order_files_buyer_read', 'select', array['authenticated'],
      $p$public.is_admin_or_lab() or exists (
           select 1 from public.orders o
            where o.id = order_files.order_id
              and o.user_id::text = (select auth.uid())::text
         )$p$, null);
  else
    raise warning 'order_files: thieu cot order_id/storage_path hoac orders.user_id — bo qua policy nguoi mua';
  end if;
  perform public._vcube_make_policy(
    'order_files', 'vcube_order_files_staff_insert', 'insert', array['authenticated'],
    null, 'public.is_admin_or_lab()');
  perform public._vcube_make_policy(
    'order_files', 'vcube_order_files_staff_update', 'update', array['authenticated'],
    'public.is_admin_or_lab()', 'public.is_admin_or_lab()');
  perform public._vcube_make_policy(
    'order_files', 'vcube_order_files_admin_delete', 'delete', array['authenticated'],
    'public.is_admin()', null);

  -- ---------- 5.4e reviews (Đợt 10) ----------
  -- Ai cũng đọc bản ĐÃ published; tác giả đọc bản của mình (kể cả pending/hidden), CHỈ
  -- chèn được khi author_id = auth.uid(), và chỉ sửa/xoá khi còn 'pending'.
  -- `status = 'pending'` trong WITH CHECK là CỐ Ý siết thêm so với brief: nếu tác giả được
  -- tự chèn thẳng status='published' thì bước duyệt pending -> published vô nghĩa, và bất
  -- kỳ ai cũng bơm được điểm vào products.rating qua trigger (20260901 mục 9.6).
  -- Admin vẫn publish/ẩn được nhờ policy full ở dưới.
  perform public._vcube_make_policy(
    'reviews', 'vcube_reviews_public_read', 'select', array['anon','authenticated'],
    $p$status = 'published'$p$, null);
  perform public._vcube_make_policy(
    'reviews', 'vcube_reviews_author_read', 'select', array['authenticated'],
    'author_id::text = (select auth.uid())::text', null);
  perform public._vcube_make_policy(
    'reviews', 'vcube_reviews_author_insert', 'insert', array['authenticated'],
    null,
    $p$author_id::text = (select auth.uid())::text and status = 'pending'$p$);
  perform public._vcube_make_policy(
    'reviews', 'vcube_reviews_author_update', 'update', array['authenticated'],
    $p$author_id::text = (select auth.uid())::text and status = 'pending'$p$,
    $p$author_id::text = (select auth.uid())::text and status = 'pending'$p$);
  perform public._vcube_make_policy(
    'reviews', 'vcube_reviews_author_delete', 'delete', array['authenticated'],
    $p$author_id::text = (select auth.uid())::text and status = 'pending'$p$, null);
  perform public._vcube_make_policy(
    'reviews', 'vcube_reviews_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- ---------- 5.4f digital_assets (Đợt 10) ----------
  -- ĐIỂM SỐNG CÒN: storage_path là đường lấy file trong bucket PRIVATE 'cad-files'.
  --   * designer CHỈ thấy file của mình (designer_id = auth.uid()), admin toàn quyền.
  --     Policy của designer tạo ở mục 5c (DDL thẳng) vì còn ràng buộc chủ sản phẩm.
  --   * KHÔNG có policy nào cho anon/khách ⇒ khách không đọc được DÒNG NÀO, nên không bao
  --     giờ nhận được storage_path. (RLS là mức DÒNG chứ không phải mức CỘT — cách duy nhất
  --     để chắc chắn không lộ cột là không cho đọc dòng. GRANT cũng không mở cho anon.)
  --   * Khách cần tải file ⇒ tầng service dùng service_role + createSignedUrl NGẮN HẠN, sau
  --     khi service tự kiểm tra quyền mua. KHÔNG đưa storage_path ra client khách.
  perform public._vcube_make_policy(
    'digital_assets', 'vcube_digital_assets_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- ---------- 5.4g cart_items (Đợt 10) ----------
  -- Chỉ chủ sở hữu đọc/ghi giỏ của mình. Admin CHỈ ĐỌC (đúng brief: "admin đọc") — KHÔNG
  -- có policy UPDATE/DELETE cho admin, nên không ai sửa được giỏ của khách qua API.
  perform public._vcube_make_policy(
    'cart_items', 'vcube_cart_items_owner_all', 'all', array['authenticated'],
    'user_id::text = (select auth.uid())::text',
    'user_id::text = (select auth.uid())::text');
  perform public._vcube_make_policy(
    'cart_items', 'vcube_cart_items_admin_read', 'select', array['authenticated'],
    'public.is_admin()', null);

  -- ---------- 5.4h quotes (Đợt 10 — W5) ----------
  -- VÌ SAO CẦN: `quotes` đã có RLS bật + GRANT cho `authenticated` nhưng KHÔNG có policy
  -- nào ⇒ deny-all, nên `src/backend/supabase/database.ts` gọi `insert into quotes` LUÔN
  -- thất bại 42501. Bảng rỗng trên production đúng với việc insert chưa từng thành công.
  -- Đây là lớp lỗi mà `audit` kiểu "bảng thiếu RLS" KHÔNG bắt được (deny-all là an toàn).
  -- Chủ sở hữu toàn quyền trên báo giá của mình; admin toàn quyền. Không có anon.
  -- D5(b): BỎ DELETE khỏi quyền chủ sở hữu — GIỮ LỊCH SỬ BÁO GIÁ để đối soát.
  -- Cố ý KHÔNG có policy delete ⇒ client không xoá được báo giá; admin vẫn xoá được qua
  -- `vcube_quotes_admin_all` khi thật cần.
  perform public._vcube_make_policy(
    'quotes', 'vcube_quotes_owner_read', 'select', array['authenticated'],
    'user_id::text = (select auth.uid())::text', null);
  perform public._vcube_make_policy(
    'quotes', 'vcube_quotes_owner_insert', 'insert', array['authenticated'],
    null, 'user_id::text = (select auth.uid())::text');
  perform public._vcube_make_policy(
    'quotes', 'vcube_quotes_owner_update', 'update', array['authenticated'],
    'user_id::text = (select auth.uid())::text',
    'user_id::text = (select auth.uid())::text');
  perform public._vcube_make_policy(
    'quotes', 'vcube_quotes_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- ---------- 5.4i kyc_records (Đợt 10 — W5) ----------
  -- PII NẶNG: `doc_number` / `tax_id` / `bank_account`. Chỉ CHỦ SỞ HỮU và admin đọc được;
  -- KHÔNG grant, KHÔNG policy cho anon.
  -- Chủ sở hữu CHỈ được ĐỌC + NỘP MỚI, CỐ Ý KHÔNG có UPDATE/DELETE: kết quả duyệt
  -- (`status`/`reviewed_by`/`reviewed_at`) phải bất biến từ phía người dùng — muốn sửa thì
  -- nộp bản mới. WITH CHECK của insert chặn luôn việc TỰ DUYỆT: status phải là 'pending'
  -- và reviewed_* phải rỗng, nếu không người dùng tự ghi status='verified'.
  perform public._vcube_make_policy(
    'kyc_records', 'vcube_kyc_owner_read', 'select', array['authenticated'],
    'user_id::text = (select auth.uid())::text', null);
  perform public._vcube_make_policy(
    'kyc_records', 'vcube_kyc_owner_insert', 'insert', array['authenticated'],
    null,
    $p$user_id::text = (select auth.uid())::text and coalesce(status, 'pending') = 'pending' and reviewed_by is null and reviewed_at is null$p$);
  perform public._vcube_make_policy(
    'kyc_records', 'vcube_kyc_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- ---------- 5.4j order_items (Đợt 25) ----------
  -- Dòng tiền của đơn. Chủ đơn đọc dòng của mình; admin toàn quyền.
  -- Biểu thức chủ đơn sao ĐÚNG logic của `vcube_orders_owner_read`: khớp `user_id` HOẶC
  -- `customer_email` (đơn khách để `user_id` NULL). Khách tra cứu đơn vẫn đi qua RPC
  -- `get_order_by_guest_token` (SECURITY DEFINER) nên không cần policy cho anon.
  perform public._vcube_make_policy(
    'order_items', 'vcube_order_items_owner_read', 'select', array['authenticated'],
    $p$exists (
         select 1 from public.orders o
          where o.id = order_items.order_id
            and (o.user_id::text = (select auth.uid())::text
                 or o.customer_email = (select auth.jwt() ->> 'email'))
       )$p$, null);
  perform public._vcube_make_policy(
    'order_items', 'vcube_order_items_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- ---------- 5.4k workshop_commission_terms (Đợt 25) ----------
  -- CHỈ ADMIN. Bảng này chứa GIÁ ĐÀM PHÁN RIÊNG của từng đối tác ⇒ cố ý KHÔNG public-read,
  -- KHÔNG anon, KHÔNG chủ xưởng. Nó tồn tại ở bảng RIÊNG (không nằm trên `workshop_partners`)
  -- đúng vì `workshop_partners` là catalog công khai — xem mục 2e của file baseline.
  perform public._vcube_make_policy(
    'workshop_commission_terms', 'vcube_workshop_commission_terms_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');
  -- KHÔNG có policy INSERT/UPDATE/DELETE cho chủ đơn: đây là DÒNG TIỀN, chỉ service/admin
  -- được ghi. KHÔNG có policy nào cho anon.
  --
  -- LỰA CHỌN CÓ Ý THỨC — KHÔNG mở đường đọc cho xưởng in (dù spec cho phép cân nhắc):
  --   * RLS là mức DÒNG, không phải mức CỘT. Nếu cho xưởng đọc dòng của đơn được giao thì
  --     họ đọc được LUÔN `platform_fee_amount` = biên lợi nhuận của nền tảng trên chính đơn
  --     đó. Không có cách chặn cột bằng policy.
  --   * Xưởng KHÔNG cần bảng này để làm việc: mặt hàng của đơn đã nằm trong `orders.items`
  --     (jsonb) mà xưởng đọc được qua `vcube_orders_workshop_read` (mục 5b).
  --   * Nếu sau này UI xưởng cần "phần tiền của tôi": tạo VIEW `security_invoker` chỉ phơi
  --     các cột KHÔNG nhạy cảm (id, order_id, product_id, quantity, fulfillment) rồi cấp
  --     select theo `assigned_workshop_id` — việc riêng, cần chốt trước khi làm.

  -- ---------- 5.4l custom_design_requests (Đợt 30 — Studio Designer) ----------
  -- Yêu cầu CAD tuỳ chỉnh. Khách hàng đọc/nộp/sửa yêu cầu của mình.
  -- Designer CHỈ đọc/ghi yêu cầu ĐƯỢC GÁN cho mình (designer_id = auth.uid()); admin toàn quyền.
  -- KHÔNG dùng `current_app_role() in ('designer','admin')` vì như vậy MỌI designer đọc được
  -- yêu cầu của designer khác (rò dữ liệu khách hàng). Yêu cầu CHƯA GÁN (chợ mở) KHÔNG được
  -- phơi bằng policy SELECT ở đây — nếu phơi, mọi authenticated đọc được PII. Chợ mở đi qua
  -- view `public.open_design_requests` do SEC-02 (`20261012090000_sec02_open_requests.sql`) tạo.
  perform public._vcube_make_policy(
    'custom_design_requests', 'vcube_custom_design_requests_customer_select', 'select', array['authenticated'],
    'customer_id::text = (select auth.uid())::text', null);
  perform public._vcube_make_policy(
    'custom_design_requests', 'vcube_custom_design_requests_customer_insert', 'insert', array['authenticated'],
    null, 'customer_id::text = (select auth.uid())::text');
  perform public._vcube_make_policy(
    'custom_design_requests', 'vcube_custom_design_requests_customer_update', 'update', array['authenticated'],
    'customer_id::text = (select auth.uid())::text',
    'customer_id::text = (select auth.uid())::text');
  perform public._vcube_make_policy(
    'custom_design_requests', 'vcube_custom_design_requests_designer_select', 'select', array['authenticated'],
    $p$public.is_admin() or designer_id::text = (select auth.uid())::text$p$, null);
  perform public._vcube_make_policy(
    'custom_design_requests', 'vcube_custom_design_requests_designer_update', 'update', array['authenticated'],
    $p$public.is_admin() or designer_id::text = (select auth.uid())::text$p$,
    $p$public.is_admin() or designer_id::text = (select auth.uid())::text$p$);
  perform public._vcube_make_policy(
    'custom_design_requests', 'vcube_custom_design_requests_admin_all', 'all', array['authenticated'],
    'public.is_admin()', 'public.is_admin()');

  -- ---------- 5.5 xưởng in (role lab/workshop) quản lý tài sản của chính mình ----------
  -- workshop_machines / workshop_materials: chủ xưởng hoặc admin
  foreach t in array array['workshop_machines','workshop_materials'] loop
    if public._vcube_has_columns(t, array['workshop_id']) then
      perform public._vcube_make_policy(
        t, 'vcube_' || t || '_owner_all', 'all', array['authenticated'],
        'public.is_admin() or exists (select 1 from public.workshop_profiles wp
           where wp.id = ' || quote_ident(t) || '.workshop_id
             and wp.user_id::text = (select auth.uid())::text)',
        'public.is_admin() or exists (select 1 from public.workshop_profiles wp
           where wp.id = ' || quote_ident(t) || '.workshop_id
             and wp.user_id::text = (select auth.uid())::text)');
    else
      raise warning '% : thiếu cột workshop_id — chỉ admin quản lý được', t;
    end if;
  end loop;

  -- workshop_accessories: bản ghi riêng của xưởng (workshop_id khác null) mới cho xưởng sửa
  if public._vcube_has_columns('workshop_accessories', array['workshop_id']) then
    perform public._vcube_make_policy(
      'workshop_accessories', 'vcube_workshop_accessories_owner_all', 'all', array['authenticated'],
      'public.is_admin() or (workshop_id is not null and exists (
         select 1 from public.workshop_profiles wp
          where wp.id = workshop_accessories.workshop_id
            and wp.user_id::text = (select auth.uid())::text))',
      'public.is_admin() or (workshop_id is not null and exists (
         select 1 from public.workshop_profiles wp
          where wp.id = workshop_accessories.workshop_id
            and wp.user_id::text = (select auth.uid())::text))');
  end if;
end
$do$;

-- ==============================================================================
-- 5b. ORDERS — XƯỞNG IN ĐƯỢC GIAO ĐƠN (đọc + cập nhật tiến độ)
-- ==============================================================================
-- VÌ SAO CẦN: trước mục này, `orders` chỉ có 3 policy — chủ đơn đọc, admin toàn quyền,
-- guest insert. KHÔNG có policy nào cho vai `lab`/`workshop`, nên xưởng bấm "Nhận việc"
-- bị RLS chặn và hàng đợi việc không chạy được (W1b đã đo được trên DB thật).
--
-- VÌ SAO DDL THẲNG Ở ĐÂY, KHÔNG dùng `_vcube_make_policy` (mục 5): helper đó bắt MỌI lỗi
-- rồi chỉ `raise warning` ⇒ nếu biểu thức hỏng thì migration vẫn commit mà policy KHÔNG
-- được tạo, và tính năng chết ÂM THẦM (đúng lớp sự cố W1b vừa gặp). DDL thẳng làm
-- migration ABORT nếu sai — hỏng là biết ngay. (`drop policy if exists` giữ idempotent.)
--
-- ⚠️ `orders` chứa PII của khách (tên, SĐT, địa chỉ, `secure_access_token`). Policy đọc
-- dưới đây chỉ mở cho ĐÚNG xưởng được giao đơn đó (`assigned_workshop_id` = `partner_id`
-- của người gọi); khách và xưởng khác vẫn 0 dòng như trước. Xưởng nhìn thấy thông tin
-- liên hệ của đơn mình in là cần thiết để giao hàng — nhưng chỉ đơn được giao cho mình.
--
-- ⚠️ RLS là mức DÒNG, không phải mức CỘT: 2 policy này vẫn cho xưởng PATCH `total_amount`,
-- `payment_status`, `user_id`… của đơn được giao. Trigger ở mục 6c chặn phần đó.

drop policy if exists vcube_orders_workshop_read on public.orders;
create policy vcube_orders_workshop_read on public.orders
  for select to authenticated
  using (assigned_workshop_id is not null
         and assigned_workshop_id = public.current_workshop_partner_id()
         -- Đơn chứa liên hệ khách: chỉ xưởng đang `Verified` (Pending/Suspended không đọc).
         and exists (select 1 from public.workshop_profiles wp
                      where wp.user_id::text = (select auth.uid())::text
                        and wp.partner_id = orders.assigned_workshop_id
                        and wp.verified_status = 'Verified'));

drop policy if exists vcube_orders_workshop_update_progress on public.orders;
create policy vcube_orders_workshop_update_progress on public.orders
  for update to authenticated
  using (assigned_workshop_id is not null
         and assigned_workshop_id = public.current_workshop_partner_id())
  with check (assigned_workshop_id = public.current_workshop_partner_id());

-- ==============================================================================
-- 5c. DIGITAL_ASSETS — designer chỉ ghi tệp cho sản phẩm CỦA MÌNH
-- ==============================================================================
-- VÌ SAO: chỉ kiểm `designer_id = auth.uid()` thì designer gắn được dòng tệp vào BẤT KỲ
-- `product_id` nào (kể cả sản phẩm nền tảng), và người mua sản phẩm đó có thể nhận tệp lạ.
-- WITH CHECK (insert/update) đòi: sản phẩm có `designer_id` là chính mình, và `storage_path`
-- nằm trong thư mục của mình (không trỏ sang tệp người khác). USING giữ rộng theo chủ dòng
-- để designer vẫn đọc/xoá được dòng cũ của mình. Admin đi qua `_admin_all`.
-- DDL thẳng như 5b: hỏng thì migration ABORT, không âm thầm giữ policy cũ.
drop policy if exists vcube_digital_assets_designer_all on public.digital_assets;
create policy vcube_digital_assets_designer_all on public.digital_assets
  for all to authenticated
  using (designer_id = (select auth.uid()))
  with check (
    designer_id = (select auth.uid())
    and exists (select 1 from public.products p
                 where p.id = digital_assets.product_id
                   and p.designer_id = (select auth.uid()))
    and (storage_path like 'cad/' || (select auth.uid())::text || '/%'
         or storage_path like 'digital/' || (select auth.uid())::text || '/%')
    and position('..' in storage_path) = 0);

-- ==============================================================================
-- 6. CHỐNG TỰ NÂNG QUYỀN: chặn đổi các cột đặc quyền trong user_profiles
-- ==============================================================================
-- Policy UPDATE ở trên cho phép người dùng sửa profile của mình; trigger này chặn
-- việc tự đổi role / kyc_status / account_status / total_* (chỉ admin hoặc
-- service_role được đổi).
create or replace function public.fn_protect_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if public.is_admin() then
    return new;
  end if;
  if new.role is distinct from old.role
     or new.kyc_status is distinct from old.kyc_status
     or (to_jsonb(new) ? 'account_status' and to_jsonb(new)->>'account_status'
          is distinct from to_jsonb(old)->>'account_status')
     or (to_jsonb(new) ? 'total_orders' and to_jsonb(new)->>'total_orders'
          is distinct from to_jsonb(old)->>'total_orders')
     or (to_jsonb(new) ? 'total_spent' and to_jsonb(new)->>'total_spent'
          is distinct from to_jsonb(old)->>'total_spent') then
    raise exception 'VCUBE: không được tự thay đổi role/kyc_status/account_status/total_* (RLS hardening 20261010)'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$fn$;

do $do$
begin
  if to_regclass('public.user_profiles') is not null then
    execute 'drop trigger if exists trg_protect_profile_privileged_columns on public.user_profiles';
    execute 'create trigger trg_protect_profile_privileged_columns
               before update on public.user_profiles
               for each row execute function public.fn_protect_profile_privileged_columns()';
    raise notice 'OK    trigger chống nâng quyền trên public.user_profiles';
  end if;
end
$do$;

-- ==============================================================================
-- 6b. TỰ ĐỘNG TẠO PROFILE KHI CÓ USER MỚI
-- ==============================================================================
-- Vì sao cần: client hiện KHÔNG ghi vào public.user_profiles cho người dùng thật
-- (AuthContext chỉ dựng profile trong bộ nhớ từ auth metadata). Nếu bảng không có
-- dòng tương ứng thì public.is_admin() luôn false ⇒ không ai quản trị được.
-- Trigger này bảo đảm mỗi user mới luôn có một dòng profile role='customer'.
do $do$
declare
  v_cols text := 'id, email, role';
  v_vals text := 'new.id::text, coalesce(new.email, ''''), ''customer''';
begin
  if to_regclass('public.user_profiles') is null then
    raise warning 'Bỏ qua trigger tạo profile: public.user_profiles không tồn tại';
    return;
  end if;

  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='user_profiles' and column_name='display_name') then
    v_cols := v_cols || ', display_name';
    v_vals := v_vals || ', coalesce(new.raw_user_meta_data->>''full_name'', split_part(coalesce(new.email, ''user''), ''@'', 1))';
  end if;

  execute format($fn$
    create or replace function public.fn_create_profile_for_new_user()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $body$
    begin
      begin
        insert into public.user_profiles (%s) values (%s)
        on conflict (id) do nothing;
      exception when others then
        null;  -- không được chặn việc tạo tài khoản vì lỗi profile
      end;
      return new;
    end
    $body$;
  $fn$, v_cols, v_vals);

  begin
    execute 'drop trigger if exists trg_create_profile_for_new_user on auth.users';
    execute 'create trigger trg_create_profile_for_new_user
               after insert on auth.users
               for each row execute function public.fn_create_profile_for_new_user()';
    raise notice 'OK    trigger tạo profile tự động trên auth.users';
  exception when others then
    raise warning 'Không tạo được trigger trên auth.users (%): hãy chạy bootstrap_admin.sql cho từng tài khoản', sqlerrm;
  end;
end
$do$;

-- ==============================================================================
-- 6c. CHỐNG XƯỞNG IN SỬA CỘT ĐẶC QUYỀN CỦA ĐƠN (RLS không giới hạn được cột)
-- ==============================================================================
-- VÌ SAO BẮT BUỘC: policy `vcube_orders_workshop_update_progress` (mục 5b) chỉ kiểm tra
-- DÒNG. Không có trigger này, xưởng được giao đơn có thể PATCH `total_amount`,
-- `shipping_fee`, `payment_status`, `items`, `user_id`, `customer_email`,
-- `assigned_workshop_id`… của đơn mình — đó là lỗ hổng TIỀN và ĐỊNH DANH, không phải
-- chuyện nhỏ. Cùng khuôn với `fn_protect_profile_privileged_columns` (mục 6) — hàm đó
-- chặn người dùng tự đổi `role`/`kyc_status`/`total_*` của chính mình.
--
-- LUẬT:
--   * admin (`public.is_admin()`) ⇒ đi qua.
--   * người gọi LÀ xưởng được giao chính đơn này (`old.assigned_workshop_id` =
--     `current_workshop_partner_id()`) ⇒ CHỈ được đổi 4 cột:
--         status, status_stage_index, layer_progress, updated_at
--     đổi bất kỳ cột nào khác ⇒ `raise exception` 42501 nêu rõ tên cột bị chặn.
--   * xưởng được giao nhưng hồ sơ KHÔNG `Verified` (Pending/Suspended) ⇒ 42501 với mọi UPDATE.
--   * với xưởng được giao, từ 2026-12-14 còn: được ghi thêm `carrier`; đơn phải đã thanh
--     toán và chưa kết thúc; nấc chỉ giữ nguyên hoặc +1; `status` khớp nấc
--     (MY_ORDER_STATUS_BY_STAGE), `completed` chỉ từ nấc 7; vào nấc 7 phải có mã vận đơn.
--   * MỌI trường hợp khác (khách, xưởng khác, service_role, SQL tay không có auth.uid())
--     ⇒ `return new`, để RLS quyết định — trigger KHÔNG tự chặn ai ở đây.
--
-- So sánh bằng `to_jsonb(new) - <cột được phép>` nên KHÔNG phải bảo trì danh sách: nếu
-- `orders` thêm cột mới, cột đó TỰ ĐỘNG thuộc nhóm bị chặn (fail-closed, không fail-open).
create or replace function public.fn_protect_order_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_allowed text[] := array['status','status_stage_index','layer_progress','carrier','updated_at'];
  v_by_stage text[] := array['pending_payment','processing','processing','processing','printing','post_processing','packaging','shipping'];
  v_from    int := coalesce(old.status_stage_index, 0);
  v_to      int := coalesce(new.status_stage_index, 0);
  v_partner text;
  v_new     jsonb;
  v_old     jsonb;
  v_changed text;
begin
  if public.is_admin() then
    return new;
  end if;

  v_partner := public.current_workshop_partner_id();

  -- Chỉ áp cho xưởng đang được giao ĐÚNG đơn này; các trường hợp khác để RLS quyết định.
  if v_partner is null
     or old.assigned_workshop_id is null
     or old.assigned_workshop_id <> v_partner then
    return new;
  end if;

  -- RLS chỉ so `partner_id`; xưởng Suspended/Pending phải bị từ chối ở đây (42501, không im lặng).
  if not exists (
       select 1 from public.workshop_profiles wp
        where wp.user_id::text = (select auth.uid())::text
          and wp.partner_id = v_partner
          and wp.verified_status = 'Verified') then
    raise exception 'Xưởng chưa được xác minh hoặc đang tạm ngưng — không cập nhật được đơn.' using errcode = '42501';
  end if;

  v_new := to_jsonb(new) - v_allowed;
  v_old := to_jsonb(old) - v_allowed;

  if v_new is distinct from v_old then
    select string_agg(k, ', ' order by k)
      into v_changed
      from jsonb_object_keys(v_new) k
     where v_new -> k is distinct from v_old -> k;

    raise exception 'VCUBE: xưởng in chỉ được đổi status/status_stage_index/layer_progress/carrier/updated_at của đơn được giao (bị chặn: %)',
      coalesce(v_changed, '?')
      using errcode = 'insufficient_privilege';
  end if;

  if old.status in ('completed','cancelled') then
    raise exception 'Đơn đã kết thúc — xưởng không sửa được nữa.' using errcode = '42501';
  end if;
  if coalesce(old.payment_status, '') <> 'paid' then
    raise exception 'Chưa xác nhận thanh toán — xưởng chưa cập nhật được đơn.' using errcode = '42501';
  end if;
  if v_to not in (v_from, v_from + 1) or v_to > 7 then
    raise exception 'Xưởng chỉ được tiến từng nấc, không lùi (% → %).', v_from, v_to using errcode = '42501';
  end if;
  if (new.status is distinct from old.status or v_to <> v_from)
     and new.status is distinct from v_by_stage[v_to + 1]
     and not (new.status = 'completed' and v_from = 7) then
    raise exception 'Trạng thái "%" không khớp nấc %.', new.status, v_to using errcode = '42501';
  end if;
  if v_to = 7 and v_from = 6
     and (nullif(btrim(new.carrier ->> 'name'), '') is null
          or nullif(btrim(new.carrier ->> 'trackingCode'), '') is null) then
    raise exception 'Nhập đơn vị vận chuyển và mã vận đơn trước khi giao hàng.' using errcode = '22023';
  end if;

  return new;
end
$fn$;

do $do$
begin
  if to_regclass('public.orders') is not null then
    execute 'drop trigger if exists trg_protect_order_privileged_columns on public.orders';
    execute 'create trigger trg_protect_order_privileged_columns
               before update on public.orders
               for each row execute function public.fn_protect_order_privileged_columns()';
    raise notice 'OK    trigger chống xưởng sửa cột đặc quyền trên public.orders';
  else
    raise warning 'Bỏ qua trigger chống sửa cột đặc quyền: public.orders không tồn tại';
  end if;
end
$do$;

-- ==============================================================================
-- 6d. CHỐNG CHỦ XƯỞNG TỰ ĐỔI partner_id / verified_status (RLS không giới hạn cột)
-- ==============================================================================
-- VÌ SAO BẮT BUỘC: `vcube_workshop_profiles_owner_update` cho chủ sở hữu UPDATE **mọi cột**
-- (RLS là mức DÒNG, không phải mức CỘT). Mà `public.current_workshop_partner_id()` đọc
-- CHÍNH `partner_id` để cấp quyền đọc/cập nhật `orders` (policy mục 5b + trigger mục 6c).
-- ⇒ Không có trigger này, chủ xưởng chỉ cần:
--        update public.workshop_profiles set partner_id = '<mã của xưởng khác>'
--         where user_id = auth.uid();
--   là đọc và sửa được ĐƠN CỦA XƯỞNG ĐÓ ⇒ LEO THANG ĐẶC QUYỀN. Tương tự, tự đặt
--   `verified_status = 'Verified'` là tự xác minh mình (hồ sơ Verified được đọc công khai).
--   Policy INSERT ở mục 5.4 chỉ đóng đường INSERT ⇒ phải chặn thêm đường UPDATE.
--
-- KHÁC `orders` (mục 6c) — ĐỌC KỸ: ở `orders` ý đồ là ALLOW-LIST ("mọi cột khác đều đặc
-- quyền") nên dùng `to_jsonb(new) - v_allowed` để fail-closed với cột thêm sau này. Ở đây
-- ý đồ NGƯỢC LẠI: DENY-LIST đúng 2 cột — `workshop_name`, `address`, `region`, `contact_*`,
-- `electricity_rate_override`, `labor_rate_override` PHẢI tiếp tục sửa được, và cột thêm
-- sau này mặc định sửa được. Nên so sánh TƯỜNG MINH 2 cột, KHÔNG dùng khuôn `to_jsonb`.
--
-- 5 NHÁNH (thứ tự có lý do, không được bỏ nhánh nào):
--   1. `public.is_admin()` ⇒ đi qua (đây là đường admin gán partner_id / duyệt hồ sơ).
--   2. lấy `v_uid := (select auth.uid())`.
--   3. `v_uid is null` ⇒ đi qua. ⚠️ BẮT BUỘC: `auth.uid()` NULL khi gọi bằng secret key /
--      SQL Editor / service_role; thiếu nhánh này là CHẶN CẢ ĐƯỜNG QUẢN TRỊ HỢP LỆ.
--   4. `old.user_id is distinct from v_uid` ⇒ đi qua (chỉ áp cho CHÍNH chủ hàng; người khác
--      để RLS quyết định — không tự chặn ở tầng trigger).
--   5. còn lại = chủ sở hữu, không phải admin ⇒ nếu 1 trong 2 cột ĐỔI GIÁ TRỊ thì raise 42501
--      và nêu rõ tên cột. Giá trị KHÔNG đổi thì `is distinct from` = false ⇒ KHÔNG báo lỗi
--      (đây là điều kiện để upsert/ghi lại hồ sơ hiện tại vẫn chạy được).
--
-- CHỈ `before update`: đường INSERT đã bị policy `vcube_workshop_profiles_owner_insert`
-- (mục 5.4) khoá bằng `partner_id is null and verified_status = 'Pending'`, còn admin/service
--_role thì đi đường riêng. Thêm `before insert` sẽ phải thêm nhánh TG_OP mà không tăng bảo vệ.
create or replace function public.fn_protect_workshop_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid     uuid;
  v_partner boolean;
  v_verify  boolean;
begin
  if public.is_admin() then
    return new;
  end if;

  v_uid := (select auth.uid());

  if v_uid is null then
    return new;
  end if;

  if old.user_id is distinct from v_uid then
    return new;
  end if;

  v_partner := new.partner_id      is distinct from old.partner_id;
  v_verify  := new.verified_status is distinct from old.verified_status;

  if v_partner or v_verify then
    raise exception 'VCUBE: chủ xưởng không được tự đổi % của hồ sơ xưởng (chỉ quản trị viên). Tên/địa chỉ/khu vực/liên hệ/đơn giá thì sửa được.',
      concat_ws(', ',
        case when v_partner then 'partner_id' end,
        case when v_verify  then 'verified_status' end)
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end
$fn$;

do $do$
begin
  if to_regclass('public.workshop_profiles') is not null then
    execute 'drop trigger if exists trg_protect_workshop_profile_privileged_columns on public.workshop_profiles';
    execute 'create trigger trg_protect_workshop_profile_privileged_columns
               before update on public.workshop_profiles
               for each row execute function public.fn_protect_workshop_profile_privileged_columns()';
    raise notice 'OK    trigger chống chủ xưởng tự đổi partner_id/verified_status';
  else
    raise warning 'Bỏ qua trigger workshop_profiles: bảng không tồn tại';
  end if;
end
$do$;
-- ==============================================================================
-- 7. VIEW pricing_config: view bỏ qua RLS ⇒ bắt buộc security_invoker
-- ==============================================================================
do $do$
declare
  v_relkind "char";
begin
  select c.relkind into v_relkind
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'pricing_config';

  if v_relkind = 'v' then
    begin
      execute 'alter view public.pricing_config set (security_invoker = true)';
      raise notice 'OK    pricing_config là VIEW → đã bật security_invoker';
    exception when others then
      raise warning 'Không bật được security_invoker cho view pricing_config: %', sqlerrm;
    end;
  elsif v_relkind = 'r' then
    raise notice 'INFO  pricing_config là TABLE (không phải view) → đã siết policy ở bước 5';
  else
    raise notice 'INFO  pricing_config không tồn tại';
  end if;
end
$do$;

-- ==============================================================================
-- 8. STORAGE POLICIES
-- ==============================================================================
do $do$
declare
  rec record;
  v_ok text[] := array[
    'vcube_product_images_public_read',
    'vcube_product_images_admin_write',
    'vcube_product_images_designer_rw',           -- #14 (20261112_runtime_reconciliation.sql)
    'vcube_cad_files_admin_all',
    'vcube_cad_files_order_files_read',
    'vcube_cad_files_workshop_print_read',         -- #16: xưởng được giao tải tệp in
    'vcube_print_files_owner_insert',              -- #16 UP-1: bucket print-files
    'vcube_print_files_owner_select',
    'vcube_print_files_owner_delete',
    'vcube_print_files_workshop_read',
    'vcube_print_files_admin_read',
    -- #16 (20261114_w21_containment.sql) tách `digital_owner_rw`/`cad_owner_rw` (ALL) thành 4 policy
    -- mỗi scheme để UPDATE/DELETE mang guard "tệp đã bán" (`fn_asset_sold`). Tên cũ giữ lại cho
    -- DB chưa chạy #16 ⇒ bước 8.2 không dọn nhầm.
    'vcube_cad_files_digital_owner_rw',
    'vcube_cad_files_digital_owner_select',
    'vcube_cad_files_digital_owner_insert',
    'vcube_cad_files_digital_owner_update',
    'vcube_cad_files_digital_owner_delete',
    'vcube_cad_files_cad_owner_rw',
    'vcube_cad_files_cad_owner_select',
    'vcube_cad_files_cad_owner_insert',
    'vcube_cad_files_cad_owner_update',
    'vcube_cad_files_cad_owner_delete'
  ];
begin
  if to_regclass('storage.objects') is null then
    raise notice 'SKIP  storage.objects không tồn tại (bỏ qua bước 8)';
    return;
  end if;

  -- 8.1 xoá policy cũ của repo
  for rec in
    select policyname from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and policyname in ('Public product-images read','Admin product-images write','Admin cad-files write')
  loop
    execute format('drop policy if exists %I on storage.objects', rec.policyname);
  end loop;

  -- 8.2 dọn policy lạ còn sót trên 2 bucket này
  for rec in
    select policyname from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and (coalesce(qual, '') like '%product-images%' or coalesce(with_check, '') like '%product-images%'
            or coalesce(qual, '') like '%cad-files%' or coalesce(with_check, '') like '%cad-files%')
       and policyname <> all (v_ok)
  loop
    execute format('drop policy if exists %I on storage.objects', rec.policyname);
    raise notice 'DROPPED policy storage lạ: %', rec.policyname;
  end loop;

  -- 8.3 tạo policy đúng
  execute 'drop policy if exists vcube_product_images_public_read on storage.objects';
  execute $pol$create policy vcube_product_images_public_read on storage.objects
             for select to anon, authenticated
             using (bucket_id = 'product-images')$pol$;

  execute 'drop policy if exists vcube_product_images_admin_write on storage.objects';
  execute $pol$create policy vcube_product_images_admin_write on storage.objects
             for all to authenticated
             using (bucket_id = 'product-images' and public.is_admin())
             with check (bucket_id = 'product-images' and public.is_admin())$pol$;

  execute 'drop policy if exists vcube_cad_files_admin_all on storage.objects';
  execute $pol$create policy vcube_cad_files_admin_all on storage.objects
             for all to authenticated
             using (bucket_id = 'cad-files' and public.is_admin())
             with check (bucket_id = 'cad-files' and public.is_admin())$pol$;

  -- cad-files (1/2): đường CHÍNH XÁC — file có trong bảng order_files thuộc đơn của
  -- người mua (hoặc admin/lab). Đây là thứ mở khoá DoD #19 cùng createSignedUrl.
  if to_regclass('public.order_files') is not null
     and public._vcube_has_columns('order_files', array['order_id','storage_path']) then
    execute 'drop policy if exists vcube_cad_files_order_files_read on storage.objects';
    execute $pol$create policy vcube_cad_files_order_files_read on storage.objects
               for select to authenticated
               using (
                 bucket_id = 'cad-files'
                 and exists (
                   select 1 from public.order_files of
                     join public.orders o on o.id = of.order_id
                    where of.storage_path = storage.objects.name
                      and (o.user_id::text = (select auth.uid())::text
                           or public.is_admin_or_lab())
                 )
               )$pol$;
    raise notice 'OK    cad-files: policy nguoi mua theo public.order_files (chinh xac)';
  else
    raise warning 'cad-files: chua co public.order_files — chi con policy heuristic orders.items';
  end if;

  -- cad-files (2/2): KHÔNG tạo lại policy đọc theo `orders.items`. `items` do client gửi nên ai biết
  -- đường dẫn đều tự cấp quyền được (không cần trả tiền, không xét thu hồi). Người mua chỉ đọc qua
  -- `vcube_cad_files_order_files_read`.
  execute 'drop policy if exists vcube_cad_files_buyer_read on storage.objects';
  -- cad-files (3/4): LEGACY — designer tự quản tệp số CŨ trong digital/<auth.uid()>/...
  -- (scheme upload hiện tại là cad/<uid>/<uuid>/<file> — xem #16). Bucket cad-files là PRIVATE nên
  -- nếu thiếu policy này, chủ tệp cũ không đọc/ghi được tệp của chính mình.
  -- Phạm vi hẹp có chủ ý: chỉ đúng thư mục cấp 1 = 'digital' và cấp 2 = uid của người gọi,
  -- nên designer A KHÔNG chạm được file của designer B, và không chạm được file CAD của đơn
  -- (những file đó nằm ngoài digital/<uid>/). Khách vẫn không có quyền gì trên bucket này.
  -- ⚠️ Chạy lại harden SAU #16 sẽ tạo lại bản `ALL` này (không có guard "tệp đã bán") ⇒ sau khi
  --    rerun harden PHẢI chạy lại #16 để tệp đã bán không bị sửa/xoá.
  execute 'drop policy if exists vcube_cad_files_digital_owner_rw on storage.objects';
  execute $pol$create policy vcube_cad_files_digital_owner_rw on storage.objects
             for all to authenticated
             using (bucket_id = 'cad-files'
                    and (storage.foldername(name))[1] = 'digital'
                    and (storage.foldername(name))[2] = (select auth.uid())::text)
             with check (bucket_id = 'cad-files'
                    and (storage.foldername(name))[1] = 'digital'
                    and (storage.foldername(name))[2] = (select auth.uid())::text)$pol$;
  raise notice 'OK    cad-files: designer tự quản file số trong digital/<uid>/';

  -- cad-files (4/4): CHỦ FILE tự quản file CAD (upload/báo giá) — quy ước cad/<auth.uid()>/<uuid>/<file>,
  -- scheme chốt tại T25 (20261013110000_storage_scheme.sql tạo `vcube_cad_files_cad_owner_rw` dạng ALL).
  -- KHÔNG tạo lại ở đây: #16 (20261114_w21_containment.sql) thay nó bằng 4 policy
  -- `vcube_cad_files_cad_owner_select/insert/update/delete` có guard "tệp đã bán" qua
  -- `public.fn_asset_sold()` — hàm đó chỉ tồn tại SAU file này, nên harden không thể tự định nghĩa.
  -- Rerun harden vẫn an toàn: các tên đó nằm trong `v_ok` nên bước 8.2 không dọn chúng.
end
$do$;

-- ==============================================================================
-- 9. DỌN POLICY LẠ CÒN SÓT LẠI (allowlist)
-- ==============================================================================
do $do$
declare
  rec record;
  v_keep text[] := array[
    'vcube_products_public_read','vcube_products_admin_all',
    'vcube_orders_owner_read','vcube_orders_admin_all','vcube_orders_guest_insert',
    -- Đợt 10 (W2b): xưởng in được giao đơn — đọc + cập nhật tiến độ (mục 5b)
    'vcube_orders_workshop_read','vcube_orders_workshop_update_progress',
    'vcube_profiles_self_read','vcube_profiles_self_update','vcube_profiles_admin_all',
    'vcube_materials_public_read','vcube_materials_admin_write',
    'vcube_printer_fleet_public_read','vcube_printer_fleet_admin_write',
    'vcube_accessories_public_read','vcube_accessories_admin_write',
    'vcube_workshop_partners_public_read','vcube_workshop_partners_admin_write',
    'vcube_site_content_public_read','vcube_site_content_admin_write',
    'vcube_pricing_configs_public_read','vcube_pricing_configs_admin_write',
    'vcube_workshop_machines_public_read','vcube_workshop_machines_admin_write',
    'vcube_workshop_materials_public_read','vcube_workshop_materials_admin_write',
    'vcube_designer_profiles_public_read','vcube_designer_profiles_admin_write',
    'vcube_designer_profiles_owner_all','vcube_designer_profiles_admin_all',
    'vcube_pricing_global_settings_public_read','vcube_pricing_global_settings_admin_write',
    'vcube_workshop_accessories_public_read','vcube_workshop_accessories_admin_write',
    'vcube_workshop_profiles_public_read','vcube_workshop_profiles_owner_read',
    'vcube_workshop_profiles_owner_update','vcube_workshop_profiles_owner_insert',
    'vcube_workshop_profiles_admin_all',
    'vcube_customer_profiles_owner_all','vcube_customer_profiles_admin_all',
    'vcube_inventory_logs_owner_read','vcube_inventory_logs_owner_insert',
    'vcube_inventory_logs_admin_all',
    'vcube_payment_transactions_admin_all','vcube_cost_rules_admin_all',
    'vcube_pricing_config_public_read','vcube_pricing_config_admin_write',
    'vcube_workshop_machines_owner_all','vcube_workshop_materials_owner_all',
    'vcube_workshop_accessories_owner_all',
    -- app_settings / setting_audit / warranty_claims / order_files (2026-09)
    'vcube_app_settings_public_read','vcube_app_settings_admin_insert',
    'vcube_app_settings_admin_update',
    'vcube_setting_audit_admin_read','vcube_setting_audit_admin_insert',
    'vcube_warranty_claims_customer_read','vcube_warranty_claims_customer_insert',
    'vcube_warranty_claims_staff_read','vcube_warranty_claims_staff_update',
    'vcube_order_files_buyer_read','vcube_order_files_staff_insert',
    'vcube_order_files_staff_update','vcube_order_files_admin_delete',
    -- Đợt 10 (W2): reviews / digital_assets / cart_items
    'vcube_reviews_public_read','vcube_reviews_author_read','vcube_reviews_author_insert',
    'vcube_reviews_author_update','vcube_reviews_author_delete','vcube_reviews_admin_all',
    'vcube_digital_assets_designer_all','vcube_digital_assets_admin_all',
    'vcube_cart_items_owner_all','vcube_cart_items_admin_read',
    -- Đợt 10 (W5): quotes + kyc_records (RLS bật nhưng 0 policy ⇒ deny-all)
    'vcube_quotes_owner_read','vcube_quotes_owner_insert','vcube_quotes_owner_update',
    'vcube_quotes_admin_all',
    -- Đợt 25: dòng tiền của đơn
    'vcube_order_items_owner_read','vcube_order_items_admin_all',
    'vcube_workshop_commission_terms_admin_all',
    'vcube_kyc_owner_read','vcube_kyc_owner_insert','vcube_kyc_admin_all',
    -- Đợt 30: custom_design_requests (Studio Designer)
    'vcube_custom_design_requests_customer_select',
    'vcube_custom_design_requests_customer_insert',
    'vcube_custom_design_requests_customer_update',
    'vcube_custom_design_requests_designer_select',
    'vcube_custom_design_requests_designer_update',
    'vcube_custom_design_requests_admin_all'
  ];
  v_tables text[] := array[
    'products','orders','user_profiles','materials','printer_fleet','pricing_config',
    'pricing_configs','cost_rules','site_content','accessories','workshop_partners',
    'payment_transactions','workshop_profiles','workshop_machines','workshop_materials',
    'material_inventory_logs','designer_profiles','customer_profiles',
    'pricing_global_settings','workshop_accessories',
    'app_settings','setting_audit','warranty_claims','order_files','reviews','digital_assets','cart_items','quotes','kyc_records','order_items','workshop_commission_terms',
    'custom_design_requests'
    -- ⚠️ CỐ Ý KHÔNG có designer_payout_info (SEC-01/T20 — 20261013090000 tạo bảng + 4 policy):
    -- bước 9 chỉ quét policy trên bảng nằm trong v_tables, nên payout policies KHÔNG bị chạm.
    -- Nếu thêm bảng vào đây: không thêm 4 policy vào v_keep ⇒ bước 9 xoá sạch policy của bảng;
    -- còn thêm cả 4 policy vào v_keep ⇒ `scripts/lint-rls-migration.mjs` báo "allowlist chết" vì
    -- harden không tạo chúng (bảng chỉ tồn tại SAU 20261013090000, chạy sau file này).
  ];
begin
  for rec in
    select p.tablename, p.policyname from pg_policies p
     where p.schemaname = 'public'
       and p.tablename = any (v_tables)
       and p.policyname <> all (v_keep)
  loop
    execute format('drop policy if exists %I on public.%I', rec.policyname, rec.tablename);
    raise notice 'DROPPED policy lạ: % trên public.%', rec.policyname, rec.tablename;
  end loop;
end
$do$;

-- ==============================================================================
-- 10. XOÁ HELPER TẠM
-- ==============================================================================
drop function if exists public._vcube_make_policy(text, text, text, text[], text, text);
drop function if exists public._vcube_has_columns(text, text[]);

-- ==============================================================================
-- 11. KIỂM TRA SAU KHI CHẠY
-- ==============================================================================
do $do$
declare
  rec record;
  v_bad int := 0;
begin
  raise notice '──────── KIỂM TRA SAU HARDENING ────────';


  -- Policy còn để lọt: dùng qual/with_check = 'true' trên bảng nhạy cảm
  for rec in
    select tablename, policyname, cmd, coalesce(qual,'') as q, coalesce(with_check,'') as w
      from pg_policies
     where schemaname = 'public'
       and tablename in ('orders','user_profiles','payment_transactions','products','cost_rules')
       and (btrim(coalesce(qual,'')) = 'true' or btrim(coalesce(with_check,'')) = 'true')
       and cmd <> 'INSERT'          -- INSERT WITH CHECK(true) chỉ còn ở nơi được kiểm soát
  loop
    v_bad := v_bad + 1;
    raise warning 'CÒN POLICY HỞ: %.% (cmd=%) — qual=%, check=%',
      rec.tablename, rec.policyname, rec.cmd, rec.q, rec.w;
  end loop;

  if v_bad = 0 then
    raise notice 'OK: không còn policy permissive trên các bảng nhạy cảm.';
  end if;

  raise notice 'Nhắc lại: chạy supabase/scripts/bootstrap_admin.sql để cấp quyền admin,';
  raise notice 'sau đó kiểm chứng bằng: node scripts/verify-rls.mjs';
end
$do$;

commit;






-- ##############################################################################
-- PHẦN 4/16 — supabase/migrations/20261011090000_sec01_designer_payout_hotfix.sql
-- SEC-01 HOTFIX — thu hẹp SELECT designer_profiles xuống danh sách cột an toàn; đọc 3 cột nhận tiền qua 2 RPC security definer.
-- ##############################################################################

-- SEC-01 hotfix (T0A-3): designer_profiles đang lộ bank_name/bank_account/tax_id
-- vì bảng bị `select('*')` ở client. Thu hẹp quyền SELECT cho anon/authenticated
-- xuống danh sách cột an toàn; đọc 3 cột nhạy cảm qua 2 RPC security definer.
-- UPDATE/INSERT giữ nguyên (chưa đụng); designer vẫn ghi được bank_* trực tiếp cho tới T20.
begin;
revoke select on public.designer_profiles from anon, authenticated;
grant  select (id, user_id, display_name, bio, portfolio_url, avatar_url, royalty_percent, verified_status, rating, total_sales, created_at, updated_at) on public.designer_profiles to anon, authenticated;
-- UPDATE/INSERT giữ nguyên (chưa đụng); designer vẫn ghi được bank_* trực tiếp cho tới T20.

create or replace function public.get_my_payout_info()
returns table(bank_name text, bank_account text, tax_id text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.bank_name, p.bank_account, p.tax_id
  from public.designer_profiles p
  where p.user_id = (select auth.uid())
$$;
revoke all on function public.get_my_payout_info() from public, anon;
grant execute on function public.get_my_payout_info() to authenticated;

create or replace function public.admin_get_designer_payout(p_designer_id uuid)
returns table(bank_name text, bank_account text, tax_id text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if public.current_app_role() <> 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query select p.bank_name, p.bank_account, p.tax_id
               from public.designer_profiles p where p.id = p_designer_id;
end $$;
revoke all on function public.admin_get_designer_payout(uuid) from public, anon;
grant execute on function public.admin_get_designer_payout(uuid) to authenticated;
commit;

-- ##############################################################################
-- PHẦN 5/16 — supabase/migrations/20261011100000_signup_role_designer.sql
-- T58 — đăng ký tự phục vụ vai trò designer với guard ĐÓNG (không bao giờ cấp admin); trigger tạo profile tự động.
-- ##############################################################################

-- T58 — Đăng ký tự phục vụ vai trò "Nhà thiết kế" (designer).
--
-- BỐI CẢNH: trigger fn_create_profile_for_new_user() (định nghĩa lại ở
-- 20261010_harden_rls.sql mục 6b) luôn ghi user_profiles.role = 'customer' và
-- KHÔNG tạo designer_profiles. Vì vậy muốn có designer phải nhờ admin can thiệp tay.
--
-- MỤC TIÊU: cho phép người dùng tự chọn 'designer' ngay khi đăng ký, nhưng GIỮ
-- NGUYÊN nguyên tắc "quyền do DB quyết định": metadata do client gửi lên chỉ được
-- ánh xạ qua một guard ĐÓNG, và KHÔNG BAO GIỜ cấp 'admin'.
--
-- ⚠️ GUARD LEO THANG (dòng v_role bên dưới): chỉ 'designer' mới ánh xạ thành
-- 'designer'; MỌI giá trị khác — kể cả 'admin', 'lab', 'workshop' hay rác — đều
-- rơi về 'customer'. Không có nhánh nào chạm tới 'admin'.
--
-- Hồ sơ designer mới luôn verified_status = 'Pending' để admin duyệt sau
-- (VCUBE chưa xác minh danh tính ở bước đăng ký).
--
-- KHÔNG đụng fn_protect_profile_privileged_columns — hàm bảo vệ cột đặc quyền
-- vẫn nguyên vẹn.
begin;

create or replace function public.fn_create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_role text;
  v_name text;
begin
  -- Guard ĐÓNG: chỉ 'designer' và 'lab' (xưởng in) được tự chọn; còn lại (admin, rác…)
  -- → customer. Tài khoản 'lab' mới CHƯA thấy đơn nào: phải nộp hồ sơ xưởng và được admin duyệt.
  v_role := case
              when new.raw_user_meta_data->>'role' in ('designer', 'lab') then new.raw_user_meta_data->>'role'
              else 'customer'
            end;

  v_name := coalesce(
    new.raw_user_meta_data->>'full_name',
    split_part(coalesce(new.email, 'user'), '@', 1)
  );

  begin
    insert into public.user_profiles (id, email, display_name, role)
    values (new.id, coalesce(new.email, ''), v_name, v_role)
    on conflict (id) do nothing;
  exception when others then
    null;  -- không được chặn việc tạo tài khoản vì lỗi profile
  end;

  -- Chỉ tạo hồ sơ designer khi và chỉ khi vai trò đã được guard xác nhận.
  -- Bọc try/catch riêng để thiếu bảng/tài nguyên cũng không chặn đăng ký.
  if v_role = 'designer' then
    begin
      insert into public.designer_profiles (user_id, display_name, verified_status)
      values (new.id, v_name, 'Pending')
      on conflict do nothing;
    exception when others then
      null;
    end;
  end if;

  return new;
end
$fn$;

-- Tái tạo trigger trên auth.users y như harden migration: bọc exception để môi
-- trường thiếu quyền không làm hỏng cả file (khi đó chạy bootstrap_admin.sql).
do $do$
begin
  execute 'drop trigger if exists trg_create_profile_for_new_user on auth.users';
  execute 'create trigger trg_create_profile_for_new_user
             after insert on auth.users
             for each row execute function public.fn_create_profile_for_new_user()';
  raise notice 'OK    trigger tạo profile tự động trên auth.users';
exception when others then
  raise warning 'Không tạo được trigger trên auth.users (%): hãy chạy bootstrap_admin.sql cho từng tài khoản', sqlerrm;
end
$do$;

commit;

-- ##############################################################################
-- PHẦN 6/16 — supabase/migrations/20261011110000_designer_profile_column_guard.sql
-- SEC-02 — trigger chặn chủ hồ sơ thiết kế tự nâng quyền (royalty_percent / verified_status / total_sales).
-- ##############################################################################

-- SEC-02 — Chặn nhà thiết kế tự nâng quyền qua UPDATE trên designer_profiles.
--
-- LỖ HỔNG: policy `vcube_designer_profiles_owner_all` (20261010_harden_rls.sql:479-484)
-- cho chủ sở hữu UPDATE MỌI CỘT của hàng mình. Bảng lại đọc công khai
-- (`vcube_designer_profiles_public_read`) và T58 cho phép tự đăng ký designer
-- (20261011100000_signup_role_designer.sql) ⇒ một designer tự đăng ký có thể:
--     update public.designer_profiles
--        set royalty_percent = 100, verified_status = 'Verified', total_sales = 1e9
--      where user_id = (select auth.uid());
-- ⇒ tự nâng tỷ lệ chia hoa hồng, tự xác minh hồ sơ, tự thổi doanh số.
--
-- VÌ SAO TRIGGER: RLS là mức DÒNG, không phải mức CỘT — policy không giới hạn được
-- cột. Phải chặn ở tầng trigger, cùng khuôn `fn_protect_profile_privileged_columns`
-- (20261010_harden_rls.sql mục 6).
--
-- CƠ CHẾ: ALLOW-LIST, fail-closed y như `fn_protect_order_privileged_columns` (mục 6c).
-- So `to_jsonb(new) - v_allowed` với `to_jsonb(old) - v_allowed`; cột thêm vào bảng
-- sau này TỰ ĐỘNG thuộc nhóm bị chặn cho tới khi được thêm tường minh vào danh sách.
--
-- CHỈ `before update`: vector đã báo là UPDATE hàng của chính mình. Đường INSERT do
-- RLS owner_all + T58 kiểm soát (verified_status luôn 'Pending'); thêm `before insert`
-- sẽ cần nhánh TG_OP mà không tăng bảo vệ cho lỗ hổng này.
begin;

create or replace function public.fn_protect_designer_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  -- Cột chủ hồ sơ được phép sửa. `bank_*` / `tax_id` còn ở bảng này cho tới khi T20
  -- tách chúng ra — chủ hồ sơ được tự cập nhật thông tin nhận tiền của mình.
  v_allowed text[] := array[
    'display_name','bio','portfolio_url','avatar_url',
    'bank_name','bank_account','tax_id','updated_at'
  ];
  v_uid     uuid;
  v_new     jsonb;
  v_old     jsonb;
  v_changed text;
begin
  -- Admin (public.is_admin() = public.current_app_role() = 'admin') bypass — đây là
  -- đường duyệt hồ sơ / gán royalty_percent / xác minh.
  if public.is_admin() then
    return new;
  end if;

  v_uid := (select auth.uid());

  -- auth.uid() NULL khi gọi bằng secret key / SQL Editor / service_role ⇒ đi qua, để
  -- không chặn nhầm đường quản trị hợp lệ (cùng lý do như mục 6d).
  if v_uid is null then
    return new;
  end if;

  -- Chỉ áp cho CHÍNH chủ hàng; người khác để RLS quyết định.
  if old.user_id is distinct from v_uid then
    return new;
  end if;

  v_new := to_jsonb(new) - v_allowed;
  v_old := to_jsonb(old) - v_allowed;

  if v_new is distinct from v_old then
    select string_agg(k, ', ' order by k)
      into v_changed
      from jsonb_object_keys(v_new) k
     where v_new -> k is distinct from v_old -> k;

    raise exception 'VCUBE: chủ hồ sơ thiết kế chỉ được đổi display_name/bio/portfolio_url/avatar_url/bank_name/bank_account/tax_id/updated_at (bị chặn: %)',
      coalesce(v_changed, '?')
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end
$fn$;

do $do$
begin
  if to_regclass('public.designer_profiles') is not null then
    execute 'drop trigger if exists trg_protect_designer_profile_privileged_columns on public.designer_profiles';
    execute 'create trigger trg_protect_designer_profile_privileged_columns
               before update on public.designer_profiles
               for each row execute function public.fn_protect_designer_profile_privileged_columns()';
    raise notice 'OK    trigger chống chủ hồ sơ thiết kế tự đổi cột đặc quyền trên public.designer_profiles';
  else
    raise warning 'Bỏ qua trigger designer_profiles: bảng không tồn tại';
  end if;
end
$do$;

commit;

-- ##############################################################################
-- PHẦN 7/16 — supabase/migrations/20261012090000_sec02_open_requests.sql
-- SEC-02 — chợ yêu cầu CAD mở: view definer chỉ phơi cột brief + RPC claim nguyên tử; GỠ nhánh `designer_id is null` khỏi policy designer.
-- ##############################################################################

-- ==============================================================================
-- SEC-02 — Chợ yêu cầu CAD mở: view chỉ phơi cột không nhạy cảm + RPC nhận việc.
-- ==============================================================================
-- LỖ HỔNG
--   Hai policy designer của `custom_design_requests` (20261010_harden_rls.sql phần 5.4l)
--   chứa nhánh `designer_id is null` áp cho MỌI authenticated:
--       create policy ... for select to authenticated
--         using (public.is_admin() or designer_id = auth.uid() or designer_id is null)
--   ⇒ bất kỳ user đã đăng nhập đọc/nghi được yêu cầu CHƯA GÁN của khách hàng khác,
--     lộ client_name / messages / reference_files (PII + nội dung hội thoại).
--
-- CÁCH SỬA
--   1. View `public.open_design_requests` (security definer — KHÔNG security_invoker)
--      chỉ phơi cột brief không nhạy cảm, và CHỈ cho role designer/admin. Việc "view
--      bỏ qua RLS" ở đây là CHỦ Ý, nhưng bị chặn bởi:
--        · WHERE designer_id is null
--        · danh sách cột an toàn (không client_name/messages/reference_files/customer_id)
--        · target_specs được dựng lại chỉ với material/infill/nozzle — bỏ phone/email/
--          company nhúng bên trong target_specs (createRequest ghi chúng vào đây).
--   2. RPC `public.claim_design_request(p_id text)` security definer: UPDATE nguyên tử
--      (`where id = p_id and designer_id is null returning id`) — hai designer gọi
--      cùng lúc thì Postgres khoá hàng, chỉ một UPDATE trúng, người còn lại nhận NULL.
--   3. Gỡ nhánh `designer_id is null` khỏi 2 policy designer select/update.
--
-- ⚠️ id là `text` (không phải uuid) theo baseline `custom_design_requests.id`.
--
-- ⚠️ REALTIME (đã biết, KHÔNG mở rộng phạm vi): view KHÔNG phải nguồn
--   `postgres_changes`. Kênh `public:custom_design_requests` chạy theo RLS select của
--   người đăng ký, nên sau khi gỡ nhánh `designer_id is null`, designer sẽ KHÔNG còn
--   nhận sự kiện realtime cho hàng chưa nhận. Cần polling ngắn hoặc `realtime.send`
--   trong task riêng — xem báo cáo T21.
-- ==============================================================================

begin;

-- ---------- 1. View chợ mở (cột không nhạy cảm, chỉ designer/admin) ----------
drop view if exists public.open_design_requests;

create view public.open_design_requests
with (security_invoker = false) as
select
  r.id,
  r.title,
  r.budget,
  r.deadline,
  r.service_type,
  r.status,
  r.created_at,
  r.updated_at,
  jsonb_build_object(
    'material', coalesce(r.target_specs->>'material', ''),
    'infill',   coalesce(r.target_specs->>'infill', ''),
    'nozzle',   coalesce(r.target_specs->>'nozzle', '')
  ) as target_specs
from public.custom_design_requests r
where r.designer_id is null
  and public.current_app_role() in ('designer', 'admin');

comment on view public.open_design_requests is
  'Chợ yêu cầu CAD chưa gán: chỉ phơi cột brief không nhạy cảm cho designer/admin.';

revoke all on public.open_design_requests from public, anon;
grant select on public.open_design_requests to authenticated;

-- ---------- 2. RPC nhận việc nguyên tử ----------
create or replace function public.claim_design_request(p_id text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_uid uuid := (select auth.uid());
  v_id  text;
begin
  -- Chỉ designer/admin được nhận việc; khách hàng thường không thể tự gán mình.
  if v_uid is null
     or public.current_app_role() not in ('designer', 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update public.custom_design_requests
     set designer_id = v_uid
   where id = p_id
     and designer_id is null
  returning id into v_id;

  return v_id;  -- NULL nếu đã bị người khác nhận (hoặc id không tồn tại)
end
$fn$;

revoke all on function public.claim_design_request(text) from public, anon;
grant execute on function public.claim_design_request(text) to authenticated;

-- ---------- 3. Gỡ nhánh `designer_id is null` khỏi policy designer ----------
-- Giữ đúng tên policy cũ để không nhân bản; nội dung còn lại y như harden 5.4l.
drop policy if exists vcube_custom_design_requests_designer_select on public.custom_design_requests;
create policy vcube_custom_design_requests_designer_select
  on public.custom_design_requests
  for select
  to authenticated
  using (public.is_admin() or designer_id::text = (select auth.uid())::text);

drop policy if exists vcube_custom_design_requests_designer_update on public.custom_design_requests;
create policy vcube_custom_design_requests_designer_update
  on public.custom_design_requests
  for update
  to authenticated
  using (public.is_admin() or designer_id::text = (select auth.uid())::text)
  with check (public.is_admin() or designer_id::text = (select auth.uid())::text);

commit;

-- ##############################################################################
-- PHẦN 8/16 — supabase/migrations/20261012100000_check_constraints.sql
-- DB-03/DB-04 — CHECK enum-like cho orders.payment_status + kyc_records.status (NOT VALID; VALIDATE do người vận hành).
-- ##############################################################################

-- DB-03 / DB-04 / NEW-02 (T22b, quyết định D11) — CHECK cho các cột enum-like.
--
-- Chiến lược D11: `NOT VALID` → người vận hành audit dữ liệu thật → dọn → `VALIDATE`.
-- `add constraint ... not valid` KHÔNG quét bảng hiện có (không khoá lâu, không đỏ vì dữ
-- liệu cũ) nhưng VẪN thi hành cho mọi INSERT/UPDATE mới ⇒ không có cửa sổ dữ liệu bẩn mới.
--
-- Trạng thái thực tế (đã rà 2026-09-24, KHÁC giả định "4 cột đều trống"): 2/4 cột ĐÃ có
-- CHECK từ baseline §3c (20260901_baseline_schema.sql):
--   * `orders.status`             → `orders_status_chk`                     (dòng 802-810)
--   * `orders.status_stage_index` → `orders_status_stage_index_range_chk`    (dòng 777-784)
-- Để KHÔNG trùng tên và KHÔNG tạo 2 ràng buộc cùng nghĩa, hai cột này được thêm có GUARD
-- `if not exists` (no-op trên DB đã chạy baseline; chỉ thêm thật trên DB khuyết baseline).
-- Hai cột còn lại THIẾU CHECK và được thêm thật ở đây:
--   * `orders.payment_status`     → `orders_payment_status_chk`   (MỚI)
--   * `kyc_records.status`        → `kyc_records_status_chk`       (MỚI)
--
-- Tập giá trị cho phép = HỢP(default DB, union code). Từng khối nêu nguồn file:line.
begin;

-- 1. orders.payment_status — MỚI.
--    Union code: `OrderPaymentStatus` = src/types/index.ts:79
--      'awaiting_payment' | 'paid' | 'cod' | 'cancelled' | 'unpaid'.
--    Đường ghi thực tế:
--      * CheckoutView.tsx:141-142 → 'cod' | 'awaiting_payment' (đơn mới KHÔNG tự nhận 'paid').
--      * database.ts:369          → 'paid' | 'unpaid' (fallback).
--      * default DB 'unpaid'      (baseline 20260901, khối `orders`).
--    ⚠️ docs/database/schema.md:75 ghi 'pending'/'failed'/'refunded' — ĐÓ LÀ DRIFT: không giá
--    trị nào trong 3 nguồn trên. T11 (`schema-notes.md`) ghi lại chênh lệch 3 chiều này.
alter table public.orders add constraint orders_payment_status_chk
  check (payment_status in ('awaiting_payment','paid','cod','cancelled','unpaid')) not valid;

-- 2. kyc_records.status — MỚI.
--    Union code:
--      * database.ts:531 updateUserKyc — 'verified' | 'pending_review' | 'rejected' | 'unverified'
--      * Group3CustomersPanel.tsx:10 KycStatus — 'verified' | 'pending_review' | 'rejected' | 'unverified'
--      * types/index.ts:832 kycStatus — 'unverified' | 'pending' | 'verified' | 'rejected'
--      * docs/database/schema.md:77 liệt kê cùng tập cho `kyc_records.status`.
--    default DB 'pending' (baseline 20260901, khối `kyc_records`) — đã nằm trong tập.
--    'pending_review' BẮT BUỘC có: admin UI gộp 'pending' → 'pending_review'
--    (Group3CustomersPanel.tsx:35). Seed-sample-data.mjs:673 ghi 'pending'.
alter table public.kyc_records add constraint kyc_records_status_chk
  check (status in ('pending','pending_review','verified','rejected','unverified')) not valid;

-- 3. orders.status — ĐÃ CÓ `orders_status_chk` (baseline §3c). Guard chỉ để idempotent.
--    Union code: `Order['status']` = src/types/index.ts:86 (đúng 8 giá trị).
do $do$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'orders_status_chk'
       and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders add constraint orders_status_chk
      check (status in ('pending_payment','processing','printing','post_processing',
                        'packaging','shipping','completed','cancelled')) not valid;
    raise notice 'T22b: đã thêm orders_status_chk (DB chưa chạy baseline §3c)';
  else
    raise notice 'T22b: bỏ qua orders_status_chk — ràng buộc đã tồn tại';
  end if;
end
$do$;

-- 4. orders.status_stage_index — ĐÃ CÓ `orders_status_stage_index_range_chk` (baseline §3c).
--    Guard theo CẢ HAI tên để không tạo ràng buộc trùng nghĩa.
--    Nguồn 0..7: MES_PIPELINE_STAGES = src/frontend/components/OrderProgress.tsx:13-21
--    (ĐÚNG 8 nấc, step 1..8), useProductionStore.ts cùng 8 khoá, types/index.ts:88 "0 to 7".
do $do$
begin
  if not exists (
    select 1 from pg_constraint
     where conname in ('orders_status_stage_index_range_chk','orders_status_stage_index_chk')
       and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders add constraint orders_status_stage_index_chk
      check (status_stage_index >= 0 and status_stage_index <= 7) not valid;
    raise notice 'T22b: đã thêm orders_status_stage_index_chk (DB chưa chạy baseline §3c)';
  else
    raise notice 'T22b: bỏ qua status_stage_index — ràng buộc đã tồn tại';
  end if;
end
$do$;

commit;

-- ============================================================================
-- BƯỚC NGƯỜI VẬN HÀNH — CHẠY SAU (KHÔNG thuộc transaction trên)
-- ============================================================================
-- D11: sau `add ... not valid`, ràng buộc chỉ áp cho dòng MỚI. Trước khi `VALIDATE`
-- (quét toàn bảng và áp cho dòng CŨ) PHẢI audit + dọn dữ liệu. Chạy từng khối trong
-- SQL Editor với vai trò postgres.
--
-- (a) AUDIT — đếm giá trị thật đang có:
--   select payment_status, count(*) from public.orders      group by 1 order by 2 desc;
--   select status,         count(*) from public.kyc_records group by 1 order by 2 desc;
--   select status,         count(*) from public.orders      group by 1 order by 2 desc;
--   select status_stage_index, count(*) from public.orders  group by 1 order by 2 desc;
--
-- (b) TÌM DÒNG VI PHẠM (dòng cũ mà constraint mới sẽ từ chối):
--   select id, payment_status from public.orders
--    where payment_status not in ('awaiting_payment','paid','cod','cancelled','unpaid');
--   select id, status from public.kyc_records
--    where status not in ('pending','pending_review','verified','rejected','unverified');
--   select id, status from public.orders
--    where status not in ('pending_payment','processing','printing','post_processing',
--                         'packaging','shipping','completed','cancelled');
--   select id, status_stage_index from public.orders
--    where status_stage_index < 0 or status_stage_index > 7;
--
-- (c) DỌN — ánh xạ từng giá trị lạ về giá trị hợp lệ gần nghĩa nhất (KHÔNG bịa).
--     Ví dụ (SỬA theo kết quả audit thật, đây chỉ là mẫu):
--   -- update public.orders set payment_status = 'unpaid'
--   --  where payment_status not in ('awaiting_payment','paid','cod','cancelled','unpaid');
--   -- update public.kyc_records set status = 'pending'
--   --  where status not in ('pending','pending_review','verified','rejected','unverified');
--     Nếu audit cho thấy một giá trị HỢP LỆ bị thiếu trong tập (ví dụ dữ liệu cũ dùng
--     'refunded'), thì mở rộng tập: `drop constraint` rồi `add constraint ... not valid`
--     với tập mới, rồi mới validate — KHÔNG xoá dữ liệu thật để chiều constraint.
--     Ghi kết quả audit/chênh lệch vào báo cáo T11 `docs/database/schema-notes.md`.
--
-- (d) VALIDATE — sau khi (b) trả 0 dòng cho mọi cột:
--   alter table public.orders      validate constraint orders_payment_status_chk;
--   alter table public.kyc_records validate constraint kyc_records_status_chk;
--   -- Hai ràng buộc dưới đã validated trên DB chạy baseline §3c; lệnh là no-op an toàn:
--   alter table public.orders      validate constraint orders_status_chk;
--   alter table public.orders      validate constraint orders_status_stage_index_range_chk;
--
-- (e) KIỂM CHỨNG — tất cả phải `convalidated = true`:
--   select conname, convalidated from pg_constraint
--    where conrelid in ('public.orders'::regclass, 'public.kyc_records'::regclass)
--      and contype = 'c'
--    order by conname;

-- ##############################################################################
-- PHẦN 9/16 — supabase/migrations/20261012130000_orders_broadcast.sql
-- T35 — trigger phát realtime tối thiểu {id,status} lên kênh riêng tư orders:admin + policy realtime.messages chỉ admin.
-- ##############################################################################

-- T35-mig — Realtime cập nhật trạng thái đơn hàng cho ADMIN (quyết định D6).
--
-- MỤC TIÊU: khi `public.orders.status` đổi (INSERT hoặc UPDATE OF status), phát một
-- sự kiện realtime TỐI THIỂU `{id, status}` tới kênh RIÊNG TƯ `orders:admin`.
--
-- ⚠️ KHÔNG dùng `realtime.broadcast_changes`: hàm đó gửi cả `new`/`old` = TOÀN BỘ hàng,
-- trong đó có `secure_access_token` (token truy cập đơn của khách) và PII (tên, SĐT,
-- địa chỉ). Chỉ `realtime.send` với payload tự chọn mới tránh được rò rỉ này.
--
-- ⚠️ PREFLIGHT — PHẢI KIỂM TRÊN PROJECT TRƯỚC KHI ÁP (SQL Editor, vai trò postgres):
--     select p.proname, pg_get_function_identity_arguments(p.oid) as args
--       from pg_proc p
--       join pg_namespace n on n.oid = p.pronamespace
--      where n.nspname = 'realtime' and p.proname = 'send';
--   Kỳ vọng: đúng một hàm `send(payload jsonb, event text, topic text, private boolean)`.
--   Nếu KHÔNG có (project chưa bật Supabase Realtime Authorization / phiên bản cũ),
--   DỪNG LẠI — trigger sẽ lỗi lúc runtime mỗi lần ghi `orders`.
--   Kiểm thêm bảng + hàm mà policy dựa vào (policy là cổng chặn thật):
--     select to_regclass('realtime.messages');   -- phải khác NULL
--     select p.proname from pg_proc p
--       join pg_namespace n on n.oid = p.pronamespace
--      where n.nspname = 'realtime' and p.proname = 'topic';
--
-- GHI CHÚ BẢO MẬT: policy trên `realtime.messages` chỉ cho `authenticated` SELECT
-- topic `orders:admin` khi `public.current_app_role() = 'admin'` (vai trò đọc từ DB,
-- không dùng user_metadata). Payload đã được tối giản từ trước nên kể cả lộ topic
-- cũng không lộ `secure_access_token`/PII.
--
-- DRAFT: file này do subagent soạn, CHƯA áp lên production. H áp theo §1.4 của
-- docs/tasks/DRIFT-TASKS.md (backup + SQL Editor + post-check).
begin;

-- ==============================================================================
-- 1. HÀM TRIGGER — phát `{id, status}` lên kênh riêng tư `orders:admin`
-- ==============================================================================
-- `security definer` + `search_path` gồm `realtime` để gọi được `realtime.send`
-- dù hàm bị giới hạn quyền cho role thường.
create or replace function public.orders_broadcast_status()
returns trigger
language plpgsql
security definer
set search_path = public, realtime, pg_temp
as $fn$
declare
  v_should_send boolean;
begin
  -- Dùng CASE (không dùng OR) để ĐẢM BẢO không đọc `old` khi INSERT: ở trigger
  -- INSERT, `old` chưa được gán; thứ tự ước lượng của AND/OR không được Postgres
  -- bảo đảm, còn CASE chỉ ước lượng nhánh được chọn.
  v_should_send := case
                     when tg_op = 'INSERT' then true
                     else new.status is distinct from old.status
                   end;

  if v_should_send then
    perform realtime.send(
      jsonb_build_object('id', new.id, 'status', new.status),
      'order_status',
      'orders:admin',
      true
    );
  end if;

  return new;
end
$fn$;

-- ==============================================================================
-- 2. TRIGGER — AFTER INSERT OR UPDATE OF status
-- ==============================================================================
do $do$
begin
  if to_regclass('public.orders') is not null then
    execute 'drop trigger if exists trg_orders_broadcast on public.orders';
    execute 'create trigger trg_orders_broadcast
               after insert or update of status on public.orders
               for each row execute function public.orders_broadcast_status()';
    raise notice 'OK    trigger phát trạng thái đơn lên orders:admin';
  else
    raise warning 'Bỏ qua trigger realtime: public.orders không tồn tại';
  end if;
end
$do$;

-- ==============================================================================
-- 3. POLICY TRÊN realtime.messages — chỉ admin đọc được topic `orders:admin`
-- ==============================================================================
-- Postgres KHÔNG có `create policy if not exists` ⇒ kiểm `pg_policies` trước.
do $do$
begin
  if to_regclass('realtime.messages') is null then
    raise warning 'Bỏ qua policy realtime.messages: bảng không tồn tại (Realtime Authorization chưa bật?)';
  elsif not exists (
    select 1
      from pg_policies
     where schemaname = 'realtime'
       and tablename  = 'messages'
       and policyname = 'orders_admin_realtime'
  ) then
    create policy orders_admin_realtime
      on realtime.messages
      for select
      to authenticated
      using (
        realtime.topic() = 'orders:admin'
        and public.current_app_role() = 'admin'
      );
    raise notice 'OK    policy realtime.messages: orders:admin chỉ admin';
  else
    raise notice 'SKIP  policy orders_admin_realtime đã tồn tại';
  end if;
end
$do$;

commit;

-- ##############################################################################
-- PHẦN 10/16 — supabase/migrations/20261013090000_sec01_payout_table.sql
-- SEC-01/T20 — bảng designer_payout_info tách PII thanh toán khỏi designer_profiles; 4 policy (chủ sở hữu + admin), RPC upsert_my_payout_info.
-- ##############################################################################

-- ==============================================================================
-- SEC-01 / T20 (phase 1) — Tách thông tin nhận tiền của nhà thiết kế ra bảng riêng.
-- ==============================================================================
-- BỐI CẢNH
--   Hotfix T0A-3 (20261011090000_sec01_designer_payout_hotfix.sql) đã đóng lỗ hổng
--   bằng cách revoke SELECT mức bảng trên `designer_profiles` và chỉ grant theo cột
--   an toàn; 3 cột `bank_name/bank_account/tax_id` chỉ còn đọc được qua 2 RPC
--   security definer. Đó là defense-in-depth MỨC QUYỀN.
--
--   T20 đi thêm một bước MỨC SCHEMA: đưa 3 cột nhận tiền sang bảng riêng
--   `public.designer_payout_info` để bề mặt `designer_profiles` (bảng đọc công khai)
--   KHÔNG CÒN chứa PII thanh toán ngay cả khi ai đó grant nhầm `select *`.
--
-- PHASE 1 (file này, apply-ready):
--   1. Tạo bảng `designer_payout_info` (1-1 với `designer_profiles`, FK cascade).
--   2. RLS: chủ sở hữu đọc/ghi hàng của mình; admin đọc/sửa mọi hàng (không có đường
--      DELETE); anon bị revoke sạch.
--   3. Chép dữ liệu hiện có từ `designer_profiles` (chỉ hàng có ít nhất 1 cột non-empty).
--   4. Trỏ lại `get_my_payout_info()` / `admin_get_designer_payout(uuid)` vào bảng mới.
--   5. Thêm RPC `upsert_my_payout_info(...)` (security definer) cho chủ hồ sơ tự ghi.
--
-- PHASE 2 (file RIÊNG, cổng H — CHƯA áp):
--   `migration gỡ cột riêng (cổng H, không gom)` mới drop 3 cột khỏi
--   `designer_profiles`, sau khi client mới đã deploy và đã kiểm chứng không còn
--   writer/reader nào chạm 3 cột đó (xem seed-sample-data.mjs + useDesignerAdminStore.ts).
-- ==============================================================================

begin;

-- ---------- 1. Bảng thông tin nhận tiền (1-1 designer_profiles) ----------
create table if not exists public.designer_payout_info (
    designer_id   uuid primary key references public.designer_profiles(id) on delete cascade,
    bank_name     text default '',
    bank_account  text default '',
    tax_id        text default '',
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now()
);

comment on table public.designer_payout_info is
  'SEC-01/T20: thông tin nhận tiền (PII thanh toán) tách khỏi designer_profiles; RLS chủ sở hữu + admin, anon bị chặn.';

-- ---------- 2. RLS + quyền ----------
alter table public.designer_payout_info enable row level security;

-- Anon KHÔNG BAO GIỜ được chạm bảng này. Bảng mới của Supabase nhận quyền ALL mặc định
-- (default privileges) cho `authenticated` ⇒ phải revoke CẢ `authenticated` rồi grant lại
-- đúng select/insert/update. KHÔNG có đường DELETE: chủ hồ sơ không được xoá dấu vết nhận
-- tiền và `authenticated` không được grant DELETE, nên policy
-- `vcube_designer_payout_info_admin_all` chỉ còn hiệu lực cho select/insert/update
-- (admin cũng không xoá được qua PostgREST).
revoke all on public.designer_payout_info from public, anon, authenticated;
grant select, insert, update on public.designer_payout_info to authenticated;

-- Chủ sở hữu: `designer_id` phải là hàng `designer_profiles` có `user_id = auth.uid()`.
-- Biểu thức này chạy dưới RLS của `designer_profiles` (chủ đọc được hàng của mình qua
-- `vcube_designer_profiles_owner_all`), không cần security definer.
drop policy if exists vcube_designer_payout_info_owner_select on public.designer_payout_info;
create policy vcube_designer_payout_info_owner_select
  on public.designer_payout_info
  for select
  to authenticated
  using (designer_id in (select id from public.designer_profiles where user_id = (select auth.uid())));

drop policy if exists vcube_designer_payout_info_owner_insert on public.designer_payout_info;
create policy vcube_designer_payout_info_owner_insert
  on public.designer_payout_info
  for insert
  to authenticated
  with check (designer_id in (select id from public.designer_profiles where user_id = (select auth.uid())));

drop policy if exists vcube_designer_payout_info_owner_update on public.designer_payout_info;
create policy vcube_designer_payout_info_owner_update
  on public.designer_payout_info
  for update
  to authenticated
  using (designer_id in (select id from public.designer_profiles where user_id = (select auth.uid())))
  with check (designer_id in (select id from public.designer_profiles where user_id = (select auth.uid())));

drop policy if exists vcube_designer_payout_info_admin_all on public.designer_payout_info;
create policy vcube_designer_payout_info_admin_all
  on public.designer_payout_info
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------- 3. Chép dữ liệu hiện có (idempotent) ----------
-- Chỉ tạo hàng khi có ít nhất 1 cột non-empty; hàng toàn rỗng để trống (đọc qua RPC
-- trả NULL y như trước hotfix). `on conflict do nothing` để chạy lại không ghi đè.
insert into public.designer_payout_info
      (designer_id, bank_name, bank_account, tax_id, created_at, updated_at)
select dp.id,
       coalesce(dp.bank_name, ''),
       coalesce(dp.bank_account, ''),
       coalesce(dp.tax_id, ''),
       dp.created_at,
       dp.updated_at
  from public.designer_profiles dp
 where coalesce(dp.bank_name, '') <> ''
    or coalesce(dp.bank_account, '') <> ''
    or coalesce(dp.tax_id, '') <> ''
on conflict (designer_id) do nothing;

-- ---------- 4. Trỏ lại 2 RPC đọc bảng mới ----------
create or replace function public.get_my_payout_info()
returns table(bank_name text, bank_account text, tax_id text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.bank_name, p.bank_account, p.tax_id
  from public.designer_profiles dp
  left join public.designer_payout_info p on p.designer_id = dp.id
  where dp.user_id = (select auth.uid())
$$;
revoke all on function public.get_my_payout_info() from public, anon;
grant execute on function public.get_my_payout_info() to authenticated;

create or replace function public.admin_get_designer_payout(p_designer_id uuid)
returns table(bank_name text, bank_account text, tax_id text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if public.current_app_role() <> 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query select p.bank_name, p.bank_account, p.tax_id
               from public.designer_payout_info p
              where p.designer_id = p_designer_id;
end $$;
revoke all on function public.admin_get_designer_payout(uuid) from public, anon;
grant execute on function public.admin_get_designer_payout(uuid) to authenticated;

-- ---------- 5. RPC chủ hồ sơ tự ghi thông tin nhận tiền ----------
-- Chỉ ghi được cho CHÍNH hàng `designer_profiles` của người gọi (không nhận designer_id
-- từ client ⇒ không thể ghi hộ người khác). Không có hàng designer ⇒ 42501.
create or replace function public.upsert_my_payout_info(
  p_bank_name text,
  p_bank_account text,
  p_tax_id text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_uid         uuid := (select auth.uid());
  v_designer_id uuid;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- `designer_profiles.user_id` KHÔNG có unique ⇒ chọn hàng cũ nhất cho tất định.
  select dp.id into v_designer_id
    from public.designer_profiles dp
   where dp.user_id = v_uid
   order by dp.created_at
   limit 1;

  if v_designer_id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.designer_payout_info
        (designer_id, bank_name, bank_account, tax_id, updated_at)
  values
        (v_designer_id,
         coalesce(p_bank_name, ''),
         coalesce(p_bank_account, ''),
         coalesce(p_tax_id, ''),
         now())
  on conflict (designer_id) do update
    set bank_name    = excluded.bank_name,
        bank_account = excluded.bank_account,
        tax_id       = excluded.tax_id,
        updated_at   = now();
end
$fn$;
revoke all on function public.upsert_my_payout_info(text, text, text) from public, anon;
grant execute on function public.upsert_my_payout_info(text, text, text) to authenticated;

commit;

-- ##############################################################################
-- PHẦN 11/16 — supabase/migrations/20261013110000_storage_scheme.sql
-- T25 — storage scheme cad/<uid>/<uuid>/<file> + policy vcube_cad_files_cad_owner_rw (chủ file tự đọc/ghi/xoá).
-- ##############################################################################

-- T25 — Storage scheme cho file CAD: `cad/<uid>/<uuid>/<file>` + policy chủ sở hữu (D3).
--
-- NGỮ CẢNH (T25a, chốt D3 ngày 2026-09-24):
--   * Không có đường upload nào đang chạy: `dbService.uploadCadFile` là DEAD CODE (0 call site).
--   * `orders/<order_id>/...` BẤT KHẢ THI: upload xảy ra TRƯỚC khi đơn tồn tại (từ Tool3D/báo
--     giá), nên không thể đặt tên theo order_id. Việc gắn file vào đơn làm SAU, qua bảng
--     `order_files` khi tạo đơn (T40) — policy người mua theo `order_files` đã có từ 20261010.
--   * Scheme chốt: `cad/<uid|guest_session>/<uuid>/<file>`.
--     - User đăng nhập: `cad/<auth.uid()>/<uuid>/<file>` — policy dưới đây phủ ĐÚNG thư mục
--       cấp 2 = uid của người gọi nên chủ A không chạm được file của chủ B.
--     - Guest: KHÔNG dùng được `auth.uid()` (NULL) ⇒ cần luồng service-role/signed upload
--       riêng, CHƯA làm ở task này. KHÔNG thêm policy anon (sẽ mở bucket cho mọi khách).
--
-- MỤC TIÊU: chủ file tự đọc/ghi/xoá file của mình trong `cad/<uid>/...`; người khác KHÔNG.
-- Bucket `cad-files` là PRIVATE; policy admin (`vcube_cad_files_admin_all`) và policy người
-- mua (`vcube_cad_files_order_files_read`) KHÔNG đổi.
--
-- ⚠️ ĐÃ BỊ #16 THAY THẾ: `20261114_w21_containment.sql` drop `vcube_cad_files_cad_owner_rw` và tạo
--    4 policy `vcube_cad_files_cad_owner_select/insert/update/delete` (UPDATE/DELETE chặn tệp đã
--    bán qua `public.fn_asset_sold`). ĐỪNG chạy lại file này SAU #16 — nó sẽ tạo lại bản `ALL`
--    không có guard đó.
--
-- VÌ SAO `(select auth.uid())`: gói trong subquery để Postgres initplan hoá một lần cho cả
-- câu truy vấn thay vì gọi lại mỗi hàng (đúng mẫu của 20261010_harden_rls.sql).
--
-- ⚠️ OBJECT CŨ dưới `cad/` phẳng (`cad/<file>`, scheme trước đây): `(storage.foldername(name))[2]`
--    là NULL nên chúng KHÔNG khớp policy này. Chúng vẫn đọc được qua admin + policy người mua
--    (nếu `order_files.storage_path` / `orders.items` trỏ tới), nhưng cần rà & đổi tên khi
--    backfill `order_files` (T40). Không thêm policy đọc tạm cho prefix phẳng — sẽ mở file.
--
-- POST-CHECK (chạy sau khi áp, chỉ đọc):
--     select policyname, cmd, roles, qual, with_check
--       from pg_policies
--      where schemaname = 'storage' and tablename = 'objects'
--        and policyname = 'vcube_cad_files_cad_owner_rw';
--   Kỳ vọng: đúng 1 dòng, cmd = 'ALL', roles = '{authenticated}', qual + with_check đều chứa
--   `foldername` và `auth.uid()`. `select ... from storage.objects` bằng user A phải chỉ thấy
--   object dưới `cad/<uid-A>/...`.
--
-- TRẠNG THÁI: ĐÃ ÁP production 2026-10-23 (chủ dự án chạy SQL Editor; post-check PASS).
-- File giữ lại làm migration chính thức — không cần chạy lại nếu DB đã có policy.
begin;

do $do$
begin
  if to_regclass('storage.objects') is null then
    raise warning 'SKIP  storage.objects không tồn tại — bỏ qua policy cad/<uid>/...';
    return;
  end if;

  -- Idempotent: Postgres không có `create policy if not exists` ⇒ drop rồi tạo lại. Chỉ đụng
  -- ĐÚNG tên policy của mình, không xoá policy khác trên bucket.
  --
  -- GUARD PATH (review nit T25): `foldername[1..2]` một mình vẫn nhận path lách kiểu
  --   `cad/<uidA>/../<uidB>/f` (storage resolve `..` thành `cad/<uidB>/f` ⇒ chủ A chạm file
  --   của B) hoặc path thiếu cấp (`cad/<uid>/f`). Vì vậy:
  --     * position('..' in name) = 0        — chặn mọi đoạn `..`;
  --     * array_length(foldername, 1) >= 3 — bắt buộc đủ `cad/<uid>/<uuid>/<file>`.
  --   Guard phải có ở CẢ using lẫn with check: using chặn đọc/ghi đè/xoá, with check chặn ghi.
  execute 'drop policy if exists vcube_cad_files_cad_owner_rw on storage.objects';
  execute $pol$create policy vcube_cad_files_cad_owner_rw on storage.objects
             for all to authenticated
             using (bucket_id = 'cad-files'
                    and (storage.foldername(name))[1] = 'cad'
                    and (storage.foldername(name))[2] = (select auth.uid())::text
                    and position('..' in name) = 0
                    and coalesce(array_length(storage.foldername(name), 1), 0) >= 3)
             with check (bucket_id = 'cad-files'
                    and (storage.foldername(name))[1] = 'cad'
                    and (storage.foldername(name))[2] = (select auth.uid())::text
                    and position('..' in name) = 0
                    and coalesce(array_length(storage.foldername(name), 1), 0) >= 3)$pol$;
  -- FOR ALL = select/insert/update/delete; USING áp cho select/update/delete, WITH CHECK áp
  -- cho insert/update (insert bắt buộc có with check, nếu không Postgres lấy using làm check).
  raise notice 'OK    cad-files: chủ file tự quản trong cad/<uid>/ (select/insert/update/delete)';
end
$do$;

commit;

-- ##############################################################################
-- PHẦN 12/16 — supabase/migrations/20261024090000_designer_publish.sql
-- Designer tự đăng sản phẩm của mình (chưa xuất bản).
-- ##############################################################################

-- ============================================================================
-- 20261024090000 — Designer tự đăng bán sản phẩm (products.designer_id + 4 policy)
--
-- TRẠNG THÁI: ĐÃ ÁP lên production 2026-10-23 (chủ dự án chạy APPLY-TODAY.sql qua SQL Editor).
-- File này ghi lại đúng SQL đã áp để repo khớp DB (không chạy lại nếu DB đã có — idempotent nhờ if not exists/drop policy if exists).
--
-- BỐI CẢNH: verify real-account 2026-10-23 cho thấy designer upload file + digital_assets OK nhưng
-- INSERT products bị RLS 42501 vì bảng chỉ có public-read (status published) + admin-all.
-- FL-2a cần designer tạo sản phẩm CHƯA xuất bản; admin vẫn là bên publish.
--
-- LUẬT: designer chỉ đọc/thêm/sửa/xoá sản phẩm CỦA MÌNH và ở trạng thái chưa xuất bản
-- (lower(status) in ('under review','pending','draft')). Không tự publish. Sản phẩm pending không lộ public.
-- ============================================================================

alter table public.products
  add column if not exists designer_id uuid references auth.users(id) on delete set null;

create index if not exists idx_products_designer_id on public.products(designer_id);

-- (1) Designer đọc được sản phẩm của mình ở MỌI trạng thái (để quản lý/duyệt trong /designer).
drop policy if exists vcube_products_designer_read_own on public.products;
create policy vcube_products_designer_read_own on public.products
  for select to authenticated
  using (designer_id = (select auth.uid()));

-- (2) Designer INSERT sản phẩm mới: phải là của mình và status='pending'.
drop policy if exists vcube_products_designer_insert_pending on public.products;
create policy vcube_products_designer_insert_pending on public.products
  for insert to authenticated
  with check (designer_id = (select auth.uid()) and lower(status) in ('under review','pending','draft'));

-- (3) Designer UPDATE: chỉ sản phẩm CỦA MÌNH và còn pending (không tự publish).
drop policy if exists vcube_products_designer_update_pending on public.products;
create policy vcube_products_designer_update_pending on public.products
  for update to authenticated
  using (designer_id = (select auth.uid()) and lower(status) in ('under review','pending','draft'))
  with check (designer_id = (select auth.uid()) and lower(status) in ('under review','pending','draft'));

-- (4) Designer DELETE: chỉ sản phẩm CỦA MÌNH và còn pending.
drop policy if exists vcube_products_designer_delete_pending on public.products;
create policy vcube_products_designer_delete_pending on public.products
  for delete to authenticated
  using (designer_id = (select auth.uid()) and lower(status) in ('under review','pending','draft'));

-- ##############################################################################
-- PHẦN 13/16 — supabase/migrations/20261112_runtime_reconciliation.sql
-- Gộp function drift + containment P0.
-- ##############################################################################

-- =============================================================================
-- VCUBE — #14 RUNTIME RECONCILIATION (2026-11-12)
-- Mục đích: đưa 6 function drift + containment đã áp vào chuỗi migration để
-- `supabase db reset` tái lập DB trắng KHÔNG cần scripts/sql thủ công.
-- Idempotent: create or replace / if not exists / drop policy if exists.
-- KHÔNG thay đổi schema/cột ngoài các object dưới đây.
--
-- Điều kiện: chạy sau 13 migration trước (baseline đã sửa thứ tự warranty/order_files/
-- designer_profiles để apply sạch DB trắng).
-- Rollback: không có script rollback riêng cho #14 — mọi object idempotent
--   (create or replace / if not exists / drop policy if exists), lùi bằng khối ROLLBACK
--   ở cuối #15/#16 hoặc bản backup chụp trước khi áp.
-- =============================================================================

-- ===== from scripts/sql/2026-11-09-order-atomic.sql =====
-- ============================================================================
-- PR-3 — SERVER BOUNDARY ATOMIC cho luồng đặt hàng
--
-- CHƯA ÁP PRODUCTION. Chạy sau:
--   supabase/migrations/20261024090000_designer_publish.sql
--   scripts/sql/2026-11-09-digital-delivery.sql   (RPC finalize_digital_delivery)
--
-- MỤC TIÊU
--   1) `create_order_atomic(p_order jsonb, p_items jsonb, p_idempotency_key text)`
--      ghi `orders` + `order_items` trong MỘT transaction; idempotent theo khoá
--      idempotency (unique index trên `orders.idempotency_key`).
--   2) `confirm_payment_atomic(p_order_id text, p_ref text)`
--      admin xác nhận đã nhận tiền: `orders.payment_status='paid'` +
--      `payment_transactions` + giao file số (`finalize_digital_delivery`) — atomic,
--      idempotent theo `payment_transactions.transaction_id` (UNIQUE sẵn có).
--
-- QUYẾT ĐỊNH VỀ ANON (ghi rõ theo yêu cầu PR)
--   Guest checkout LÀ luồng có thật (`vcube_orders_guest_insert` cho anon +
--   CheckoutView cho phép đặt không cần tài khoản). Vì vậy `create_order_atomic`
--   ĐƯỢC grant cho `anon` nhưng tự kiểm tra lại TOÀN BỘ điều kiện của policy:
--     * `user_id` LUÔN = `auth.uid()` (anon ⇒ null) — không tin `p_order.user_id`;
--     * `secure_access_token` do SERVER sinh (không nhận token yếu từ client);
--     * `customer_email` không rỗng; `items` là jsonb array;
--     * trạng thái khởi tạo bị ÉP: `status='pending_payment'`, `status_stage_index=0`;
--     * `payment_status` chỉ nhận `awaiting_payment|cod|unpaid` — client KHÔNG được
--       tạo đơn `paid` (nếu không sẽ tự cấp file số qua finalize_digital_delivery).
--   `confirm_payment_atomic` thì KHÔNG grant anon: chỉ admin (hoặc service_role).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0) KHOÁ IDEMPOTENCY CHO `orders`
--    Bảng hiện CHƯA có cột này. Unique index có điều kiện để các đơn cũ (NULL)
--    không vướng ràng buộc.
-- ---------------------------------------------------------------------------
alter table public.orders add column if not exists idempotency_key text;

create unique index if not exists ux_orders_idempotency_key
  on public.orders (idempotency_key)
  where idempotency_key is not null;

comment on column public.orders.idempotency_key is
  'Khoá idempotency do client sinh cho MỖI lần đặt hàng (retry dùng lại cùng khoá). UNIQUE có điều kiện.';

-- ---------------------------------------------------------------------------
-- 1) TẠO ĐƠN ATOMIC
--
--    p_order  : snapshot đơn (snake_case) — CHỈ các trường được whitelist dưới đây
--               được đọc; mọi khoá khác bị bỏ qua.
--    p_items  : jsonb array dòng `order_items` (có thể '[]'). Mỗi phần tử cần:
--               product_id, seller_type ('platform'|'designer'),
--               fulfillment ('print'|'digital'), quantity, unit_price, line_total;
--               tuỳ chọn: id, workshop_id, designer_id, *snapshot.
--               Hiện CheckoutView gửi [] vì seller_type/royalty chỉ được chốt khi
--               admin xác nhận tiền (FL-7); khi có dữ liệu thật thì insert cùng
--               transaction với `orders`.
--    p_idempotency_key : BẮT BUỘC, >= 16 ký tự (client: crypto.randomUUID()).
--
--    Trả về: order_id, order_number, secure_access_token của đơn VỪA TẠO hoặc đơn
--    ĐÃ TẠO TRƯỚC ĐÓ với cùng khoá (idempotent). `created` = true/false ở cột
--    thứ tư để caller biết đây là lần tạo mới hay lần retry.
-- ---------------------------------------------------------------------------
create or replace function public.create_order_atomic(
  p_order            jsonb,
  p_items            jsonb,
  p_idempotency_key  text
)
returns table (
  order_id             text,
  order_number         text,
  secure_access_token  text,
  created              boolean
)
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid             uuid := (select auth.uid());
  v_key             text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_existing        public.orders%rowtype;
  v_id              text;
  v_order_number    text;
  v_old_number      text;
  v_payment         jsonb;
  v_token           text;
  v_payment_status  text;
  v_customer_email  text;
  v_assigned        text;
  v_attempt         int := 0;
  v_item            jsonb;
  v_item_id         uuid;
begin
  if p_order is null or jsonb_typeof(p_order) <> 'object' then
    raise exception 'Dữ liệu đơn hàng không hợp lệ.' using errcode = '22023';
  end if;

  if v_key is null or length(v_key) < 16 then
    raise exception 'Thiếu hoặc sai khoá idempotency (cần >= 16 ký tự).' using errcode = '22023';
  end if;

  if p_items is not null and jsonb_typeof(p_items) <> 'array' then
    raise exception 'Danh sách dòng đơn (p_items) phải là JSON array.' using errcode = '22023';
  end if;

  -- (1) Idempotency — đã có đơn với cùng khoá thì trả lại đơn đó.
  select * into v_existing
    from public.orders o
   where o.idempotency_key = v_key;

  if found then
    if v_existing.user_id is not distinct from v_uid then
      return query select v_existing.id, v_existing.order_number,
                          v_existing.secure_access_token, false;
      return;
    end if;
    raise exception 'Khoá idempotency đã dùng cho một đơn khác.' using errcode = '23505';
  end if;

  -- (2) Kiểm tra tối thiểu — phản chiếu policy `vcube_orders_guest_insert`.
  v_customer_email := nullif(btrim(coalesce(p_order ->> 'customer_email', '')), '');
  if v_customer_email is null then
    raise exception 'Đơn hàng thiếu email liên hệ.' using errcode = '22023';
  end if;

  if p_order -> 'items' is null or jsonb_typeof(p_order -> 'items') <> 'array' then
    raise exception 'Đơn hàng thiếu snapshot items (JSON array).' using errcode = '22023';
  end if;

  -- (3) Trạng thái khởi tạo bị ÉP bởi server (không tin client).
  v_payment_status := nullif(btrim(coalesce(p_order ->> 'payment_status', '')), '');
  if v_payment_status is null
     or v_payment_status not in ('awaiting_payment', 'cod', 'unpaid') then
    v_payment_status := 'awaiting_payment';
  end if;

  -- Khách được CHỌN xưởng, nhưng chỉ trong các xưởng đã duyệt; admin gán tuỳ ý.
  v_assigned := nullif(btrim(coalesce(p_order ->> 'assigned_workshop_id', '')), '');
  if v_assigned is not null and not public.is_admin() and not exists (
    select 1 from public.workshop_profiles wp
     where wp.partner_id = v_assigned and wp.verified_status = 'Verified'
  ) then
    raise exception 'Xưởng đã chọn hiện không nhận đơn. Vui lòng chọn xưởng khác.' using errcode = '22023';
  end if;

  v_id := nullif(btrim(coalesce(p_order ->> 'id', '')), '');
  if v_id is null then
    v_id := 'ord-' || replace(gen_random_uuid()::text, '-', '');
  end if;

  v_order_number := nullif(btrim(coalesce(p_order ->> 'order_number', '')), '');
  if v_order_number is null then
    v_order_number := '#LAYTR1X-' || lpad(floor(random() * 1000000000000)::bigint::text, 12, '0');
  end if;
  v_payment := coalesce(p_order -> 'payment', '{}'::jsonb);

  -- Token tra cứu do SERVER sinh — không nhận token do client gửi.
  v_token := 'sec_' || replace(gen_random_uuid()::text, '-', '');

  -- (4) Insert `orders` + `order_items` trong cùng transaction. Vòng lặp chỉ để
  --     xử lý tranh chấp UNIQUE (idempotency/order_number/id), không bắt lỗi khác.
  loop
    v_attempt := v_attempt + 1;
    begin
      insert into public.orders (
        id, order_number, user_id, date, estimated_delivery,
        status, status_stage_index, layer_progress,
        customer_email, customer_name, customer_phone, customer_type,
        total_amount, shipping_fee, payment_method, payment_status,
        secure_access_token, items, shipping_address, carrier, payment,
        assigned_workshop_id, notes, idempotency_key, created_at, updated_at
      ) values (
        v_id,
        v_order_number,
        v_uid,
        coalesce(nullif(btrim(p_order ->> 'date'), '')::timestamptz, now()),
        coalesce(p_order ->> 'estimated_delivery', ''),
        'pending_payment',
        0,
        0,
        v_customer_email,
        coalesce(p_order ->> 'customer_name', ''),
        coalesce(p_order ->> 'customer_phone', ''),
        case when v_uid is null then 'guest' else 'registered' end,
        coalesce(nullif(p_order ->> 'total_amount', '')::numeric, 0),
        coalesce(nullif(p_order ->> 'shipping_fee', '')::numeric, 0),
        coalesce(nullif(btrim(p_order ->> 'payment_method'), ''), 'cod'),
        v_payment_status,
        v_token,
        coalesce(p_order -> 'items', '[]'::jsonb),
        coalesce(p_order -> 'shipping_address', '{}'::jsonb),
        coalesce(p_order -> 'carrier', '{}'::jsonb),
        v_payment,
        v_assigned,
        coalesce(p_order ->> 'notes', ''),
        v_key,
        now(),
        now()
      );

      -- Dòng tiền (nếu caller đã biết seller_type/royalty). Không suy đoán:
      -- thiếu seller_type hợp lệ ⇒ raise, caller phải gửi dữ liệu thật.
      if p_items is not null and jsonb_array_length(p_items) > 0 then
        if jsonb_array_length(p_items) > 200 then
          raise exception 'Đơn hàng có quá nhiều dòng (tối đa 200).' using errcode = '22023';
        end if;

        for v_item in select * from jsonb_array_elements(p_items)
        loop
          if jsonb_typeof(v_item) <> 'object' then
            raise exception 'Dòng đơn không hợp lệ (phải là object).' using errcode = '22023';
          end if;
          if nullif(btrim(coalesce(v_item ->> 'product_id', '')), '') is null then
            raise exception 'Dòng đơn thiếu product_id.' using errcode = '22023';
          end if;
          if coalesce(v_item ->> 'seller_type', '') not in ('platform', 'designer') then
            raise exception 'Dòng đơn thiếu seller_type hợp lệ (platform|designer).' using errcode = '22023';
          end if;
          if coalesce(v_item ->> 'fulfillment', '') not in ('print', 'digital') then
            raise exception 'Dòng đơn thiếu fulfillment hợp lệ (print|digital).' using errcode = '22023';
          end if;

          v_item_id := null;
          if nullif(btrim(coalesce(v_item ->> 'id', '')), '') is not null then
            v_item_id := (v_item ->> 'id')::uuid;
          else
            v_item_id := gen_random_uuid();
          end if;

          insert into public.order_items (
            id, order_id, product_id, seller_type, fulfillment, quantity,
            unit_price, line_total, workshop_id, designer_id,
            workshop_commission_percent_snapshot, royalty_percent_snapshot,
            workshop_payout_amount, designer_payout_amount, platform_fee_amount
          ) values (
            v_item_id,
            v_id,
            v_item ->> 'product_id',
            v_item ->> 'seller_type',
            v_item ->> 'fulfillment',
            coalesce(nullif(v_item ->> 'quantity', '')::int, 1),
            coalesce(nullif(v_item ->> 'unit_price', '')::numeric, 0),
            coalesce(nullif(v_item ->> 'line_total', '')::numeric, 0),
            nullif(btrim(coalesce(v_item ->> 'workshop_id', '')), ''),
            (nullif(btrim(coalesce(v_item ->> 'designer_id', '')), ''))::uuid,
            (nullif(v_item ->> 'workshop_commission_percent_snapshot', ''))::numeric,
            (nullif(v_item ->> 'royalty_percent_snapshot', ''))::numeric,
            (nullif(v_item ->> 'workshop_payout_amount', ''))::numeric,
            (nullif(v_item ->> 'designer_payout_amount', ''))::numeric,
            (nullif(v_item ->> 'platform_fee_amount', ''))::numeric
          );
        end loop;
      end if;

      exit;
    exception when unique_violation then
      if v_attempt >= 3 then
        raise;
      end if;

      -- Tranh chấp idempotency: một transaction khác vừa tạo đơn cùng khoá.
      select * into v_existing
        from public.orders o
       where o.idempotency_key = v_key;
      if found and v_existing.user_id is not distinct from v_uid then
        return query select v_existing.id, v_existing.order_number,
                            v_existing.secure_access_token, false;
        return;
      end if;

      -- Tranh chấp id/order_number: sinh lại phần bị trùng rồi thử lại.
      if exists (select 1 from public.orders o where o.id = v_id) then
        v_id := 'ord-' || replace(gen_random_uuid()::text, '-', '');
      end if;
      if exists (select 1 from public.orders o where o.order_number = v_order_number) then
        v_old_number := v_order_number;
        v_order_number := '#LAYTR1X-' || lpad(floor(random() * 1000000000000)::bigint::text, 12, '0');
        -- Hướng dẫn chuyển khoản lưu cùng đơn phải mang đúng mã mới.
        if v_payment #>> '{transferInstructions,transferContent}' = v_old_number then
          v_payment := jsonb_set(v_payment, '{transferInstructions,transferContent}', to_jsonb(v_order_number));
          if jsonb_typeof(v_payment #> '{transferInstructions,lines}') = 'array' then
            v_payment := jsonb_set(v_payment, '{transferInstructions,lines}',
              (select coalesce(jsonb_agg(replace(l, v_old_number, v_order_number)), '[]'::jsonb)
                 from jsonb_array_elements_text(v_payment #> '{transferInstructions,lines}') l));
          end if;
        end if;
      end if;
    end;
  end loop;

  return query select v_id, v_order_number, v_token, true;
end;
$fn$;

revoke all on function public.create_order_atomic(jsonb, jsonb, text) from public;
-- Guest checkout là luồng có thật ⇒ cho anon gọi; mọi điều kiện an toàn đã được
-- kiểm tra lại BÊN TRONG hàm (xem khối chú thích đầu file).
grant execute on function public.create_order_atomic(jsonb, jsonb, text) to anon, authenticated;

-- Duyệt xưởng ⇒ cấp mã đối tác. `orders.assigned_workshop_id` và RLS của xưởng đều dựa trên
-- `partner_id`; thiếu nó thì xưởng đã duyệt vẫn không nhận được đơn nào.
create or replace function public.fn_workshop_assign_partner_id()
returns trigger
language plpgsql
set search_path = public
as $fn$
begin
  if new.verified_status = 'Verified' and nullif(btrim(coalesce(new.partner_id, '')), '') is null then
    new.partner_id := 'ws-' || replace(new.id::text, '-', '');
  end if;
  return new;
end
$fn$;

-- Tên bắt đầu bằng `trg_w...` để chạy SAU trigger chống chủ xưởng tự đổi cột đặc quyền.
drop trigger if exists trg_workshop_assign_partner_id on public.workshop_profiles;
create trigger trg_workshop_assign_partner_id
  before insert or update on public.workshop_profiles
  for each row execute function public.fn_workshop_assign_partner_id();

comment on function public.create_order_atomic(jsonb, jsonb, text) is
  'Tạo orders + order_items trong 1 transaction; idempotent theo orders.idempotency_key. Guest (anon) được gọi nhưng user_id/token/status/payment_status do server quyết định.';

-- ---------------------------------------------------------------------------
-- 2) XÁC NHẬN THANH TOÁN ATOMIC (admin / service_role)
--
--    - Cập nhật `orders.payment_status='paid'` + snapshot `payment` (isPaid/status/
--      paidDate), chuyển đơn `pending_payment` ⇒ `processing` (nấc >= 1).
--    - Ghi `payment_transactions` với `transaction_id = p_ref` (hoặc
--      'manual_<order_id>' khi không có ref) — UNIQUE sẵn có ⇒ idempotent.
--    - Nếu đơn có dòng `order_items.fulfillment='digital'` thì gọi
--      `finalize_digital_delivery` trong CÙNG transaction.
--
--    KHÔNG tính lại tiền/phí (cần pricing config + order_items — việc của FL-7);
--    RPC chỉ chốt trạng thái thanh toán và cấp file.
-- ---------------------------------------------------------------------------
create or replace function public.confirm_payment_atomic(
  p_order_id  text,
  p_ref       text default null
)
returns table (
  already_paid            boolean,
  payment_transaction_id  text,
  finalized_files         int
)
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_order        public.orders%rowtype;
  v_tx           public.payment_transactions%rowtype;
  v_ref          text := nullif(btrim(coalesce(p_ref, '')), '');
  v_tx_id        text;
  v_files        int := 0;
  v_is_service   boolean := coalesce((select auth.jwt() ->> 'role'), '') = 'service_role';
begin
  -- Chỉ admin thật hoặc service_role (webhook/server). KHÔNG cho người dùng tự
  -- đánh dấu đơn của mình là đã thanh toán.
  if not v_is_service and not public.is_admin() then
    raise exception 'Chỉ quản trị viên được xác nhận thanh toán.' using errcode = '42501';
  end if;

  if p_order_id is null or btrim(p_order_id) = '' then
    raise exception 'Thiếu mã đơn hàng.' using errcode = '22023';
  end if;

  select * into v_order from public.orders o where o.id = p_order_id;
  if not found then
    raise exception 'Không tìm thấy đơn hàng.' using errcode = '22023';
  end if;

  -- (1) Idempotency theo mã giao dịch (nếu caller cung cấp ref).
  if v_ref is not null then
    select * into v_tx
      from public.payment_transactions pt
     where pt.transaction_id = v_ref;
    if found then
      if v_tx.order_id is distinct from p_order_id then
        raise exception 'Mã giao dịch đã dùng cho đơn khác.' using errcode = '23505';
      end if;
      return query select true, v_tx.id, 0;
      return;
    end if;
  end if;

  -- (2) Đơn đã paid ⇒ không ghi thêm giao dịch.
  if v_order.payment_status = 'paid' then
    select * into v_tx
      from public.payment_transactions pt
     where pt.order_id = p_order_id
     order by pt.created_at desc
     limit 1;
    return query select true, v_tx.id, 0;
    return;
  end if;

  -- (3) Ghi giao dịch — transaction_id UNIQUE chống ghi trùng khi 2 admin bấm cùng lúc.
  v_tx_id := 'pt_' || replace(gen_random_uuid()::text, '-', '');
  v_ref := coalesce(v_ref, 'manual_' || p_order_id);

  begin
    insert into public.payment_transactions (
      id, order_id, transaction_id, amount, payment_gateway, payload, status, created_at
    ) values (
      v_tx_id,
      p_order_id,
      v_ref,
      coalesce(v_order.total_amount, 0),
      'manual',
      jsonb_build_object(
        'source', 'confirm_payment_atomic',
        'ref', v_ref,
        'confirmed_at', now()
      ),
      'paid',
      now()
    );
  exception when unique_violation then
    select * into v_tx
      from public.payment_transactions pt
     where pt.transaction_id = v_ref;
    if found and v_tx.order_id = p_order_id then
      return query select true, v_tx.id, 0;
      return;
    end if;
    raise;
  end;

  -- (4) Chốt trạng thái đơn (giữ status khác pending_payment nếu đơn đã đi xa hơn).
  update public.orders o
     set payment_status = 'paid',
         payment = jsonb_set(
                     jsonb_set(
                       jsonb_set(
                         coalesce(o.payment, '{}'::jsonb),
                         '{isPaid}', 'true'::jsonb, true
                       ),
                       '{status}', '"paid"'::jsonb, true
                     ),
                     '{paidDate}', to_jsonb(now()), true
                   ),
         status = case
                    when o.status = 'pending_payment' then 'processing'
                    else o.status
                  end,
         status_stage_index = greatest(coalesce(o.status_stage_index, 0), 1),
         updated_at = now()
   where o.id = p_order_id;

  -- (5) Giao file số trong cùng transaction (idempotent nhờ ux_order_files_order_path).
  if exists (
    select 1
      from public.order_items oi
     where oi.order_id = p_order_id
       and oi.fulfillment = 'digital'
  ) then
    select count(*) into v_files
      from public.finalize_digital_delivery(p_order_id, null);
  end if;

  return query select false, v_tx_id, v_files;
end;
$fn$;

revoke all on function public.confirm_payment_atomic(text, text) from public;
revoke all on function public.confirm_payment_atomic(text, text) from anon;
grant execute on function public.confirm_payment_atomic(text, text) to authenticated;

comment on function public.confirm_payment_atomic(text, text) is
  'Admin/service_role xác nhận đã nhận tiền: orders.payment_status=paid + payment_transactions + finalize_digital_delivery trong 1 transaction; idempotent theo transaction_id/trạng thái paid.';

-- ===== from scripts/sql/2026-11-09-digital-delivery.sql =====
-- ============================================================================
-- #14 — DIGITAL DELIVERY: cấp file CAD sau khi mua (idempotent, server-side)
-- Chưa áp production. Chạy sau 20261024090000_designer_publish.sql.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0) Khoá idempotency cho ON CONFLICT (order_id, storage_path)
--    Bảng hiện chưa có writer thường xuyên; vẫn kiểm trùng trước khi tạo index
--    để migration không làm sập môi trường đang có dữ liệu bẩn.
-- ---------------------------------------------------------------------------
do $do$
begin
  if exists (
    select 1
      from public.order_files
     group by order_id, storage_path
    having count(*) > 1
  ) then
    raise exception 'order_files có cặp (order_id, storage_path) trùng — dọn tay trước khi tạo unique index';
  end if;

  if not exists (
    select 1 from pg_indexes
     where schemaname = 'public' and indexname = 'ux_order_files_order_path'
  ) then
    execute 'create unique index ux_order_files_order_path
               on public.order_files (order_id, storage_path)';
  end if;
end
$do$;

-- ---------------------------------------------------------------------------
-- 1) Cấp file cho đơn đã thanh toán / đã được admin xác nhận
--    - Nguồn cấp quyền: order_items.fulfillment = 'digital' (admin ghi khi xác
--      nhận tiền) HOẶC orders.payment_status = 'paid'. KHÔNG dùng orders.items
--      vì cột đó do client gửi lên.
--    - Idempotent nhờ unique index ở bước 0.
--    - Trả 0 dòng khi đơn chưa đủ điều kiện (không phải lỗi).
-- ---------------------------------------------------------------------------
create or replace function public.finalize_digital_delivery(
  p_order_id text,
  p_token    text default null
)
returns table (
  id                 uuid,
  order_id           text,
  product_id         text,
  product_name       text,
  storage_path       text,
  license            text,
  file_format        text,
  file_size_bytes    bigint,
  watermark_required boolean,
  created_at         timestamptz
)
language plpgsql
security definer
set search_path = public
as $fn$
#variable_conflict use_column
declare
  v_uid   uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_ready boolean;
begin
  if p_order_id is null or btrim(p_order_id) = '' then
    raise exception 'Thiếu mã đơn hàng.' using errcode = '22023';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found then
    -- Không phân biệt "không tồn tại" với "không có quyền" để tránh dò mã đơn.
    raise exception 'Không có quyền với đơn hàng này.' using errcode = '42501';
  end if;

  -- Chủ đơn / admin-lab / khách có token (token >= 12 ký tự, so khớp tuyệt đối).
  if not (
       public.is_admin_or_lab()
       or (v_uid is not null and v_order.user_id = v_uid)
       or (v_order.user_id is null
           and p_token is not null
           and length(btrim(p_token)) >= 12
           and v_order.secure_access_token = btrim(p_token))
     ) then
    raise exception 'Không có quyền với đơn hàng này.' using errcode = '42501';
  end if;

  select (v_order.payment_status = 'paid')
         or exists (
              select 1
                from public.order_items oi
               where oi.order_id = v_order.id
                 and oi.fulfillment = 'digital'
            )
    into v_ready;

  if not v_ready then
    return;   -- 0 dòng: chưa thanh toán / chưa được admin xác nhận
  end if;

  insert into public.order_files (order_id, product_id, storage_path, license)
  select distinct
         v_order.id,
         da.product_id,
         da.storage_path,
         coalesce(nullif(btrim(da.license_type), ''), 'personal')
    from public.order_items oi
    join public.digital_assets da
      on da.product_id = oi.product_id
     and (oi.designer_id is null or da.designer_id = oi.designer_id)
   where oi.order_id = v_order.id
     and oi.fulfillment = 'digital'
     and da.storage_path is not null
     and btrim(da.storage_path) <> ''
  on conflict (order_id, storage_path) do nothing;

  return query
  select f.id, f.order_id, f.product_id, p.name, f.storage_path, f.license,
         coalesce(da.file_format, ''), da.file_size_bytes,
         coalesce(da.watermark_required, true), f.created_at
    from public.order_files f
    left join public.products p on p.id = f.product_id
    left join public.digital_assets da
           on da.product_id = f.product_id
          and da.storage_path = f.storage_path
   where f.order_id = v_order.id
   order by f.created_at;
end;
$fn$;

revoke all on function public.finalize_digital_delivery(text, text) from public;
revoke all on function public.finalize_digital_delivery(text, text) from anon;
grant execute on function public.finalize_digital_delivery(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Đọc file của chính mình (kèm metadata buyer không đọc trực tiếp được)
--    p_order_id = null  => trả tất cả đơn của người gọi (dùng cho /assets).
--    Vẫn lọc ownership thủ công vì SECURITY DEFINER bỏ qua RLS.
-- ---------------------------------------------------------------------------
create or replace function public.get_my_order_files(p_order_id text default null)
returns table (
  id                 uuid,
  order_id           text,
  product_id         text,
  product_name       text,
  storage_path       text,
  license            text,
  file_format        text,
  file_size_bytes    bigint,
  watermark_required boolean,
  download_limit     int,
  created_at         timestamptz
)
language sql
stable
security definer
set search_path = public
as $fn$
  select f.id, f.order_id, f.product_id, p.name, f.storage_path, f.license,
         coalesce(da.file_format, ''), da.file_size_bytes,
         coalesce(da.watermark_required, true), da.download_limit, f.created_at
    from public.order_files f
    join public.orders o on o.id = f.order_id
    left join public.products p on p.id = f.product_id
    left join public.digital_assets da
           on da.product_id = f.product_id
          and da.storage_path = f.storage_path
   where (public.is_admin_or_lab() or o.user_id = (select auth.uid()))
     and (p_order_id is null or f.order_id = p_order_id)
   order by f.created_at desc;
$fn$;

revoke all on function public.get_my_order_files(text) from public;
revoke all on function public.get_my_order_files(text) from anon;
grant execute on function public.get_my_order_files(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Gắn đơn khách vào tài khoản đang đăng nhập (điều kiện để tải file)
--    Chỉ gắn khi đơn CHƯA có chủ (user_id is null) hoặc đã là chính mình.
--    Token phải >= 12 ký tự và khớp tuyệt đối secure_access_token.
-- ---------------------------------------------------------------------------
create or replace function public.claim_guest_order(p_order_id text, p_token text)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Cần đăng nhập để gắn đơn.' using errcode = '42501';
  end if;

  if p_order_id is null or btrim(p_order_id) = ''
     or p_token is null or length(btrim(p_token)) < 12 then
    raise exception 'Thiếu mã đơn hoặc mã truy cập không hợp lệ.' using errcode = '22023';
  end if;

  update public.orders
     set user_id = v_uid,
         updated_at = now()
   where id = p_order_id
     and secure_access_token = btrim(p_token)
     and (user_id is null or user_id = v_uid);

  return found;
end;
$fn$;

revoke all on function public.claim_guest_order(text, text) from public;
revoke all on function public.claim_guest_order(text, text) from anon;
grant execute on function public.claim_guest_order(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) KHÔNG tạo policy storage mới.
--    Buyer authenticated đã có `vcube_cad_files_order_files_read` (20261010 §8.3):
--      bucket_id = 'cad-files'
--      and exists (order_files f join orders o
--                  where f.storage_path = storage.objects.name
--                    and (o.user_id = auth.uid() or is_admin_or_lab()))
--    Anon KHÔNG có quyền — khách phải claim_guest_order trước.
--    Chỉ kiểm tra policy tồn tại để migration fail sớm nếu môi trường thiếu.
-- ---------------------------------------------------------------------------
do $do$
begin
  if not exists (
    select 1 from pg_policies
     where schemaname = 'storage'
       and tablename = 'objects'
       and policyname = 'vcube_cad_files_order_files_read'
  ) then
    raise exception 'Thiếu policy storage vcube_cad_files_order_files_read — áp lại 20261010 §8.3';
  end if;
end
$do$;

comment on function public.finalize_digital_delivery(text, text) is
  'Cấp file CAD của đơn đã thanh toán/xác nhận vào order_files (idempotent). Chỉ authenticated; nguồn quyền là order_items digital + digital_assets, không dùng orders.items.';
comment on function public.get_my_order_files(text) is
  'Danh sách file của chính người gọi (admin/lab xem tất cả). Trả metadata từ digital_assets để buyer không cần đọc bảng đó.';
comment on function public.claim_guest_order(text, text) is
  'Gắn đơn khách (user_id null) vào tài khoản hiện tại khi secure_access_token khớp. Không đổi dữ liệu khác của đơn.';

-- ===== from docs/security/migration-reconciliation/20261112_baseline_reconciliation.sql =====
-- =============================================================================
-- VCUBE — RECONCILIATION DRAFT 2026-11-12 (chưa đưa vào supabase/migrations)
-- Mục tiêu: tái lập các thay đổi ĐÃ ÁP + function drift trên một DB trắng.
-- ĐIỀU KIỆN TIÊN QUYẾT (chạy trước file này):
--   1) 13 file trong supabase/migrations/ theo thứ tự tên.
--   2) scripts/sql/2026-11-09-order-atomic.sql  (create/confirm/claim RPC + order_items)
--   3) scripts/sql/2026-11-09-digital-delivery.sql (finalize/get_my_order_files gốc)
-- Sau đó chạy file này để áp containment P0-6/P0-2/P0-1/P0-3.
-- KHÔNG áp production khi chưa có DB owner review + staging.
-- Rollback: xem banner #14 ở đầu file (không có script riêng; mọi object idempotent).
-- =============================================================================

-- from docs/security/applied/2026-11-12-w1-containment.sql
create or replace function public.finalize_digital_delivery(
  p_order_id text,
  p_token text default null
)
returns table (
  id uuid, order_id text, product_id text, product_name text,
  storage_path text, license text, file_format text, file_size_bytes bigint,
  watermark_required boolean, created_at timestamptz
)
language plpgsql security definer set search_path = public, pg_temp
as $function$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_ready boolean;
  v_is_service boolean := coalesce((select auth.jwt() ->> 'role'), '') = 'service_role';
begin
  if p_order_id is null or btrim(p_order_id) = '' then
    raise exception 'Thiếu mã đơn hàng.' using errcode = '22023';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found then
    raise exception 'Không có quyền với đơn hàng này.' using errcode = '42501';
  end if;

  -- Owner | admin | service_role | guest token. KHÔNG dùng is_admin_or_lab().
  if not (
       v_is_service
       or public.is_admin()
       or (v_uid is not null and v_order.user_id = v_uid)
       or (v_order.user_id is null
           and p_token is not null
           and length(btrim(p_token)) >= 12
           and v_order.secure_access_token = btrim(p_token))
     ) then
    raise exception 'Không có quyền với đơn hàng này.' using errcode = '42501';
  end if;

  -- P0-6: CHỈ đơn paid (server xác nhận) và chưa cancelled.
  v_ready := (v_order.payment_status = 'paid' and v_order.status <> 'cancelled');

  if not v_ready then
    return;
  end if;

  insert into public.order_files (order_id, product_id, storage_path, license)
  select distinct v_order.id, da.product_id, da.storage_path,
         coalesce(nullif(btrim(da.license_type), ''), 'personal')
    from public.order_items oi
    join public.digital_assets da
      on da.product_id = oi.product_id
     and (oi.designer_id is null or da.designer_id = oi.designer_id)
   where oi.order_id = v_order.id
     and oi.fulfillment = 'digital'
     and da.storage_path is not null
     and btrim(da.storage_path) <> ''
  on conflict (order_id, storage_path) do nothing;

  return query
  select f.id, f.order_id, f.product_id, p.name, f.storage_path, f.license,
         coalesce(da.file_format, ''), da.file_size_bytes,
         coalesce(da.watermark_required, true), f.created_at
    from public.order_files f
    left join public.products p on p.id = f.product_id
    left join public.digital_assets da
           on da.product_id = f.product_id and da.storage_path = f.storage_path
   where f.order_id = v_order.id
   order by f.created_at;
end;
$function$;

drop policy if exists vcube_orders_guest_insert on public.orders;
create policy vcube_orders_guest_insert on public.orders
  for insert to anon, authenticated
  with check (
    secure_access_token is not null
    and length(btrim(secure_access_token)) >= 12
    and coalesce(btrim(customer_email), '') <> ''
    and items is not null
    and (user_id is null or user_id = (select auth.uid()))
    and status = 'pending_payment'
    and coalesce(status_stage_index, 0) = 0
    and coalesce(layer_progress, 0) = 0
    and assigned_workshop_id is null
    and payment_status in ('awaiting_payment', 'cod')
    and coalesce(payment->>'isPaid', 'false') <> 'true'
    and coalesce(payment->>'status', '') <> 'paid'
  );

-- from docs/security/applied/2026-11-12-p0-1-p0-3.sql
-- P0-3: bỏ lab khỏi order_files (giữ tên policy cho allowlist harden)
drop policy if exists vcube_order_files_buyer_read on public.order_files;
create policy vcube_order_files_buyer_read on public.order_files
  for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.orders o
    where o.id = order_files.order_id and o.user_id::text = (select auth.uid())::text
  ));

drop policy if exists vcube_order_files_staff_insert on public.order_files;
create policy vcube_order_files_staff_insert on public.order_files
  for insert to authenticated with check (public.is_admin());

drop policy if exists vcube_order_files_staff_update on public.order_files;
create policy vcube_order_files_staff_update on public.order_files
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- P0-3: storage cad-files read qua order_files: bỏ lab
drop policy if exists vcube_cad_files_order_files_read on storage.objects;
create policy vcube_cad_files_order_files_read on storage.objects
  for select to authenticated
  using (bucket_id = 'cad-files' and exists (
    select 1 from public.order_files of join public.orders o on o.id = of.order_id
    where of.storage_path = objects.name
      and (o.user_id::text = (select auth.uid())::text or public.is_admin())
  ));

-- P0-3: RPC definer không bị policy che
create or replace function public.get_my_order_files(p_order_id text default null)
returns table(id uuid, order_id text, product_id text, product_name text, storage_path text,
  license text, file_format text, file_size_bytes bigint, watermark_required boolean,
  download_limit integer, created_at timestamptz)
language sql stable security definer set search_path = public
as $function$
  select f.id, f.order_id, f.product_id, p.name, f.storage_path, f.license,
         coalesce(da.file_format, ''), da.file_size_bytes,
         coalesce(da.watermark_required, true), da.download_limit, f.created_at
    from public.order_files f
    join public.orders o on o.id = f.order_id
    left join public.products p on p.id = f.product_id
    left join public.digital_assets da on da.product_id = f.product_id and da.storage_path = f.storage_path
   where (public.is_admin() or o.user_id = (select auth.uid()))
     and (p_order_id is null or f.order_id = p_order_id)
   order by f.created_at desc;
$function$;

-- P0-1: chặn lab vào nấc sản xuất bằng PATCH trực tiếp (fail-closed vì chưa có verifier)
create or replace function public.fn_orders_stage_gate()
returns trigger language plpgsql security definer set search_path = public
as $fn$
begin
  if public.is_admin() or coalesce((select auth.jwt() ->> 'role'), '') = 'service_role' then
    return new;
  end if;
  if coalesce(old.status_stage_index, 0) < 3 and coalesce(new.status_stage_index, 0) >= 3 then
    raise exception 'VCUBE: chưa đủ hồ sơ tệp in để vào nấc sản xuất.'
      using errcode = '42501';
  end if;
  return new;
end
$fn$;

drop trigger if exists trg_orders_stage_gate on public.orders;
create trigger trg_orders_stage_gate
  before update on public.orders
  for each row execute function public.fn_orders_stage_gate();

-- from docs/security/applied/2026-11-12-warranty-scope.sql
drop policy if exists vcube_warranty_claims_staff_read on public.warranty_claims;
create policy vcube_warranty_claims_staff_read on public.warranty_claims
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = warranty_claims.order_id
        and o.assigned_workshop_id is not null
        and o.assigned_workshop_id = public.current_workshop_partner_id()
    )
  );

drop policy if exists vcube_warranty_claims_staff_update on public.warranty_claims;
create policy vcube_warranty_claims_staff_update on public.warranty_claims
  for update to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = warranty_claims.order_id
        and o.assigned_workshop_id is not null
        and o.assigned_workshop_id = public.current_workshop_partner_id()
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = warranty_claims.order_id
        and o.assigned_workshop_id is not null
        and o.assigned_workshop_id = public.current_workshop_partner_id()
    )
  );

drop policy if exists vcube_warranty_claims_customer_insert on public.warranty_claims;
create policy vcube_warranty_claims_customer_insert on public.warranty_claims
  for insert to authenticated
  with check (
    user_id::text = (select auth.uid())::text
    and exists (
      select 1 from public.orders o
      where o.id = warranty_claims.order_id
        and o.user_id::text = (select auth.uid())::text
    )
  );

-- =============================================================================
-- POST-CHECK (chạy sau commit, SELECT-only):
--   select policyname, with_check from pg_policies
--    where schemaname='public' and tablename='orders' and policyname='vcube_orders_guest_insert';
--   select pg_get_functiondef('public.finalize_digital_delivery(text,text)'::regprocedure);
--   select tgname from pg_trigger where tgrelid='public.orders'::regclass and tgname='trg_orders_stage_gate';
--   -- kỳ vọng: guest_insert có 7 điều kiện; finalize paid-only; trigger tồn tại.
-- =============================================================================

-- ===== from docs/security/applied/2026-11-12-b5-product-images.sql =====
-- =============================================================================
-- VCUBE — APPLIED 2026-11-12: B-5 designer upload ảnh listing
-- Bucket: product-images (public read, admin write sẵn có)
-- Rollback: drop policy vcube_product_images_designer_rw
-- =============================================================================

drop policy if exists vcube_product_images_designer_rw on storage.objects;
create policy vcube_product_images_designer_rw on storage.objects
  for all to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ===== from docs/security/applied/2026-11-12-b6-refund.sql =====
-- =============================================================================
-- VCUBE — APPLIED 2026-11-12: B-6 refund/revoke
-- RPC refund_order + order_files.revoked_at + order_refunds + policy filters
-- Rollback: ~/vcube-db-backups/20261112/b6-refund.old.sql
-- =============================================================================

alter table public.orders drop constraint if exists orders_payment_status_chk;
alter table public.orders add constraint orders_payment_status_chk
  check (payment_status in ('awaiting_payment','paid','cod','cancelled','unpaid','refunded')) not valid;
alter table public.orders validate constraint orders_payment_status_chk;

alter table public.order_files add column if not exists revoked_at timestamptz;
alter table public.order_files add column if not exists revoked_reason text;

create table if not exists public.order_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references public.orders(id) on delete cascade,
  amount numeric not null check (amount >= 0),
  reason text not null,
  actor uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.order_refunds enable row level security;
revoke all on public.order_refunds from anon, authenticated;
grant select on public.order_refunds to authenticated;
drop policy if exists vcube_order_refunds_admin_read on public.order_refunds;
create policy vcube_order_refunds_admin_read on public.order_refunds
  for select to authenticated using (public.is_admin());

drop policy if exists vcube_order_files_buyer_read on public.order_files;
create policy vcube_order_files_buyer_read on public.order_files
  for select to authenticated
  using (public.is_admin() or (revoked_at is null and exists (
    select 1 from public.orders o where o.id = order_files.order_id
      and o.user_id::text = (select auth.uid())::text)));

drop policy if exists vcube_cad_files_order_files_read on storage.objects;
create policy vcube_cad_files_order_files_read on storage.objects
  for select to authenticated
  using (bucket_id = 'cad-files' and exists (
    select 1 from public.order_files of join public.orders o on o.id = of.order_id
    where of.storage_path = objects.name
      and (o.user_id::text = (select auth.uid())::text or public.is_admin())
      and (of.revoked_at is null or public.is_admin())));

create or replace function public.refund_order(p_order_id text, p_amount numeric default null, p_reason text default null)
returns table(refund_id uuid, order_id text, amount numeric, revoked_files integer)
language plpgsql security definer set search_path = public, pg_temp
as $fn$
declare
  v_order public.orders%rowtype; v_amount numeric; v_reason text := nullif(btrim(coalesce(p_reason,'')),'');
  v_id uuid; v_files int := 0; v_is_service boolean := coalesce((select auth.jwt()->>'role'),'')='service_role';
begin
  if not (v_is_service or public.is_admin()) then raise exception 'Chỉ quản trị viên được hoàn tiền.' using errcode='42501'; end if;
  if p_order_id is null or btrim(p_order_id)='' then raise exception 'Thiếu mã đơn hàng.' using errcode='22023'; end if;
  select * into v_order from public.orders where id=p_order_id;
  if not found then raise exception 'Không tìm thấy đơn hàng.' using errcode='22023'; end if;
  if v_order.payment_status='refunded' then raise exception 'Đơn đã được hoàn tiền trước đó.' using errcode='23505'; end if;
  if v_order.payment_status<>'paid' then raise exception 'Chỉ hoàn tiền đơn đã thanh toán.' using errcode='22023'; end if;
  v_amount := coalesce(p_amount, v_order.total_amount, 0);
  if v_amount < 0 or v_amount > coalesce(v_order.total_amount,0) then raise exception 'Số tiền hoàn không hợp lệ.' using errcode='22023'; end if;
  if v_reason is null then raise exception 'Cần ghi lý do hoàn tiền.' using errcode='22023'; end if;
  update public.orders o set payment_status='refunded',
    payment=jsonb_set(jsonb_set(coalesce(o.payment,'{}'::jsonb),'{status}','"refunded"'::jsonb,true),'{refundedDate}',to_jsonb(now()),true),
    updated_at=now() where o.id=p_order_id;
  update public.order_files f set revoked_at=now(), revoked_reason=v_reason
   where f.order_id=p_order_id and f.revoked_at is null;
  get diagnostics v_files = row_count;
  insert into public.order_refunds(order_id,amount,reason,actor) values (p_order_id,v_amount,v_reason,(select auth.uid())) returning id into v_id;
  return query select v_id,p_order_id,v_amount,v_files;
end $fn$;
revoke all on function public.refund_order(text,numeric,text) from public, anon;
grant execute on function public.refund_order(text,numeric,text) to authenticated;

create or replace function public.get_my_order_files(p_order_id text default null)
returns table(id uuid, order_id text, product_id text, product_name text, storage_path text,
  license text, file_format text, file_size_bytes bigint, watermark_required boolean,
  download_limit integer, created_at timestamptz)
language sql stable security definer set search_path = public
as $function$
  select f.id,f.order_id,f.product_id,p.name,f.storage_path,f.license,
         coalesce(da.file_format,''),da.file_size_bytes,coalesce(da.watermark_required,true),da.download_limit,f.created_at
    from public.order_files f join public.orders o on o.id=f.order_id
    left join public.products p on p.id=f.product_id
    left join public.digital_assets da on da.product_id=f.product_id and da.storage_path=f.storage_path
   where (public.is_admin() or (o.user_id=(select auth.uid()) and f.revoked_at is null))
     and (p_order_id is null or f.order_id=p_order_id)
   order by f.created_at desc;
$function$;

-- ===== B-6: refunded => isPaid=false =====
create or replace function public.fn_orders_refund_payment_flag()
returns trigger language plpgsql security definer set search_path = public
as $fn$
begin
  if new.payment_status = 'refunded' then
    new.payment := jsonb_set(coalesce(new.payment, '{}'::jsonb), '{isPaid}', 'false'::jsonb, true);
  end if;
  return new;
end
$fn$;
drop trigger if exists trg_orders_refund_payment on public.orders;
create trigger trg_orders_refund_payment
  before update on public.orders
  for each row execute function public.fn_orders_refund_payment_flag();


-- ===== F0 (2026-11-12): chặn client tự khai giá kênh TỆP SỐ =====
-- Nguồn: docs/security/applied/2026-11-12-f0-digital-price.sql (đã áp DB).
-- Kênh in giữ nguyên hành vi (F3 vì cần quote).
alter table public.orders add column if not exists pricing_source text not null default 'legacy';
comment on column public.orders.pricing_source is
  'server = mọi dòng là tệp số và giá khớp products.price_digital; legacy = kênh in/thiếu dữ liệu (chưa ép giá).';

create or replace function public.fn_orders_digital_price()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_item jsonb;
  v_pd   numeric;
begin
  new.pricing_source := 'legacy';
  if jsonb_array_length(coalesce(new.items, '[]'::jsonb)) = 0 then
    return new;
  end if;
  if exists (select 1 from jsonb_array_elements(new.items) e
              where coalesce(e ->> 'type', '') <> 'digital') then
    return new;
  end if;
  for v_item in select * from jsonb_array_elements(new.items) loop
    select p.price_digital into v_pd from public.products p where p.id = v_item ->> 'productId';
    if v_pd is null or v_pd <= 0 then
      return new;
    end if;
    if abs(coalesce((v_item ->> 'price')::numeric, 0) - v_pd) > 0.5 then
      raise exception 'Giá tệp số không khớp giá máy chủ.' using errcode = '22023';
    end if;
  end loop;
  new.pricing_source := 'server';
  return new;
end $fn$;

drop trigger if exists trg_orders_digital_price on public.orders;
create trigger trg_orders_digital_price
  before insert or update of items on public.orders
  for each row execute function public.fn_orders_digital_price();

create or replace function public.fn_order_items_digital_price()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_pd numeric;
begin
  if new.fulfillment = 'digital' then
    select p.price_digital into v_pd from public.products p where p.id = new.product_id;
    if v_pd is not null and v_pd > 0 then
      new.unit_price := v_pd;
      new.line_total := v_pd * new.quantity;
    end if;
  end if;
  return new;
end $fn$;

drop trigger if exists trg_order_items_digital_price on public.order_items;
create trigger trg_order_items_digital_price
  before insert or update on public.order_items
  for each row execute function public.fn_order_items_digital_price();

-- ##############################################################################
-- PHẦN 14/16 — supabase/migrations/20261113_admin_containment.sql
-- Refund full-only + stage gate.
-- ##############################################################################

-- =============================================================================
-- VCUBE — 20261113: admin containment (D1 refund full-only, D3/D4 stage gate, D7 transitions)
-- Nguồn: docs/po/marketplace/W1-SECURITY-REVIEW.md (P0-1/P0-2/P0-6)
-- Idempotent: create or replace only. Không đụng #14, không đụng policy khác.
-- Rollback: xem cuối file.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- D1 — refund_order: chỉ hoàn TOÀN PHẦN, retry idempotent
-- -----------------------------------------------------------------------------
create or replace function public.refund_order(p_order_id text, p_amount numeric default null, p_reason text default null)
returns table(refund_id uuid, order_id text, amount numeric, revoked_files integer)
language plpgsql security definer set search_path = public, pg_temp
as $fn$
declare
  v_order public.orders%rowtype; v_amount numeric; v_reason text := nullif(btrim(coalesce(p_reason,'')),'');
  v_id uuid; v_files int := 0; v_is_service boolean := coalesce((select auth.jwt()->>'role'),'')='service_role';
begin
  if not (v_is_service or public.is_admin()) then raise exception 'Chỉ quản trị viên được hoàn tiền.' using errcode='42501'; end if;
  if p_order_id is null or btrim(p_order_id)='' then raise exception 'Thiếu mã đơn hàng.' using errcode='22023'; end if;
  select * into v_order from public.orders where id=p_order_id;
  if not found then raise exception 'Không tìm thấy đơn hàng.' using errcode='22023'; end if;

  -- D1: đơn đã refunded ⇒ trả bản ghi cũ (retry idempotent), không raise 23505.
  if v_order.payment_status='refunded' then
    select r.id, r.amount into v_id, v_amount
      from public.order_refunds r where r.order_id=p_order_id
     order by r.created_at desc, r.id desc limit 1;
    if v_id is null then raise exception 'Đơn đã hoàn tiền nhưng thiếu bản ghi hoàn tiền.' using errcode='23505'; end if;
    return query select v_id, p_order_id, v_amount,
      (select count(*)::int from public.order_files f where f.order_id=p_order_id and f.revoked_at is not null);
    return;
  end if;

  if v_order.payment_status<>'paid' then raise exception 'Chỉ hoàn tiền đơn đã thanh toán.' using errcode='22023'; end if;

  -- D1: hoàn một phần chưa hỗ trợ — lệch quá 0.5đ (làm tròn VND) là sai.
  if p_amount is not null and abs(p_amount - coalesce(v_order.total_amount,0)) > 0.5 then
    raise exception 'Chỉ hỗ trợ hoàn toàn phần (tổng đơn %).', coalesce(v_order.total_amount,0) using errcode='22023';
  end if;
  v_amount := coalesce(p_amount, v_order.total_amount, 0);
  if v_amount <= 0 then raise exception 'Số tiền hoàn không hợp lệ.' using errcode='22023'; end if;
  if v_reason is null then raise exception 'Cần ghi lý do hoàn tiền.' using errcode='22023'; end if;

  update public.orders o set payment_status='refunded',
    payment=jsonb_set(jsonb_set(coalesce(o.payment,'{}'::jsonb),'{status}','"refunded"'::jsonb,true),'{refundedDate}',to_jsonb(now()),true),
    updated_at=now() where o.id=p_order_id;
  update public.order_files f set revoked_at=now(), revoked_reason=v_reason
   where f.order_id=p_order_id and f.revoked_at is null;
  get diagnostics v_files = row_count;
  insert into public.order_refunds(order_id,amount,reason,actor) values (p_order_id,v_amount,v_reason,(select auth.uid())) returning id into v_id;
  return query select v_id,p_order_id,v_amount,v_files;
end $fn$;

revoke all on function public.refund_order(text,numeric,text) from public, anon;
grant execute on function public.refund_order(text,numeric,text) to authenticated;
-- service_role cần quyền này để nhánh v_is_service ở trên có nghĩa (migration/script server-side).
grant execute on function public.refund_order(text,numeric,text) to service_role;

-- -----------------------------------------------------------------------------
-- D3 + D4 — fn_orders_stage_gate: bỏ bypass admin, cấm nhảy cóc, chặn nấc >=3
-- service_role VẪN bypass (migration/seed chạy bằng khoá server).
-- -----------------------------------------------------------------------------
create or replace function public.fn_orders_stage_gate()
returns trigger language plpgsql security definer set search_path = public
as $fn$
declare
  v_old int := coalesce(old.status_stage_index,0);
  v_new int := coalesce(new.status_stage_index,0);
begin
  if coalesce((select auth.jwt() ->> 'role'), '') = 'service_role' then
    return new;
  end if;
  -- Cấm nhảy bước tuyệt đối: chỉ cho new = old + 1 (lùi nấc/giữ nguyên không chặn).
  if v_new > v_old + 1 then
    raise exception 'VCUBE: không được nhảy cóc nấc sản xuất (% → %).', v_old, v_new
      using errcode = '42501';
  end if;
  -- D4: tiến vào nấc sản xuất phải đã thanh toán và không phải COD.
  if v_new > v_old and v_new >= 3 then
    if coalesce(new.payment_status,'') <> 'paid' then
      raise exception 'Chưa xác nhận thanh toán — không vào nấc sản xuất.' using errcode = '42501';
    end if;
    if coalesce(new.payment_method,'') = 'cod' then
      raise exception 'COD chưa bật.' using errcode = '42501';
    end if;
  end if;
  return new;
end
$fn$;

-- -----------------------------------------------------------------------------
-- D7 — allowed_order_transitions: read-only, 1 dòng cho nấc kế tiếp
-- -----------------------------------------------------------------------------
create or replace function public.allowed_order_transitions(p_order_id text)
returns table(next_stage int, allowed boolean, reason text)
language plpgsql stable security definer set search_path = public, pg_temp
as $fn$
declare
  v_order public.orders%rowtype; v_next int;
begin
  if not (coalesce((select auth.jwt()->>'role'),'')='service_role' or public.is_admin()) then
    raise exception 'Chỉ quản trị viên được xem luồng chuyển nấc.' using errcode='42501';
  end if;
  if p_order_id is null or btrim(p_order_id)='' then raise exception 'Thiếu mã đơn hàng.' using errcode='22023'; end if;
  select * into v_order from public.orders where id=p_order_id;
  if not found then raise exception 'Không tìm thấy đơn hàng.' using errcode='22023'; end if;

  v_next := coalesce(v_order.status_stage_index,0) + 1;
  if v_next > 7 then
    return query select 7, false, 'Đơn đã ở nấc cuối.'::text;
    return;
  end if;
  if v_order.status in ('completed','cancelled') then
    return query select v_next, false, 'Đơn đã kết thúc — không chuyển nấc.'::text;
    return;
  end if;
  if v_order.payment_status = 'refunded' then
    return query select v_next, false, 'Đơn đã hoàn tiền — không chuyển nấc.'::text;
    return;
  end if;
  if v_next >= 3 and coalesce(v_order.payment_status,'') <> 'paid' then
    return query select v_next, false, 'Chưa xác nhận thanh toán — không vào nấc sản xuất.'::text;
    return;
  end if;
  if v_next >= 3 and coalesce(v_order.payment_method,'') = 'cod' then
    return query select v_next, false, 'COD chưa bật.'::text;
    return;
  end if;
  return query select v_next, true, null::text;
end $fn$;

revoke all on function public.allowed_order_transitions(text) from public, anon;
grant execute on function public.allowed_order_transitions(text) to authenticated;
grant execute on function public.allowed_order_transitions(text) to service_role;

-- =============================================================================
-- ROLLBACK (chạy tay, ngoài migration; KHÔNG tự chạy)
--   1) Bản gốc 2 function: ~/vcube-db-backups/20261113-admin/{refund_order,fn_orders_stage_gate}.old.sql
--      (tương đương supabase/migrations/20261112_runtime_reconciliation.sql:844 và :986)
--   2) drop function if exists public.allowed_order_transitions(text);
--   Giữ nguyên grant hiện có của refund_order sau khi khôi phục.
-- =============================================================================

-- ##############################################################################
-- PHẦN 15/16 — supabase/migrations/20261114_w21_containment.sql
-- W2.1 containment + tệp in + giá sàn + xác nhận thanh toán.
-- ##############################################################################

-- =============================================================================
-- VCUBE — 20261114: W2.1 containment (P0-A mixed price, P0-B sold asset, P0-C column surface, P0-D insert, refund conflict)
-- Nguồn: docs/po/marketplace/W1-SECURITY-REVIEW.md. Idempotent: create or replace / drop if exists.
-- Không sửa #14/#15. Rollback: xem cuối file (chạy tay).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- A1 — fn_orders_digital_price: duyệt MỌI dòng digital kể cả đơn mixed
-- server = toàn bộ là digital & khớp giá; mixed = có digital + dòng khác; legacy = thiếu dữ liệu.
-- -----------------------------------------------------------------------------
create or replace function public.fn_orders_digital_price()
returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_item jsonb; v_pd numeric; v_has_digital boolean := false; v_has_other boolean := false;
begin
  new.pricing_source := 'legacy';
  if jsonb_array_length(coalesce(new.items, '[]'::jsonb)) = 0 then
    return new;
  end if;
  for v_item in select * from jsonb_array_elements(new.items) loop
    if coalesce(v_item ->> 'type', '') <> 'digital' then
      v_has_other := true;   -- kênh in: chưa ép giá (F3)
      continue;
    end if;
    v_has_digital := true;
    select p.price_digital into v_pd from public.products p where p.id = v_item ->> 'productId';
    if v_pd is null or v_pd <= 0 then
      return new;            -- thiếu product/giá ⇒ để legacy, không đoán
    end if;
    if abs(coalesce((v_item ->> 'price')::numeric, 0) - v_pd) > 0.5 then
      raise exception 'Giá tệp số không khớp giá máy chủ.' using errcode = '22023';
    end if;
  end loop;
  if v_has_digital then
    new.pricing_source := case when v_has_other then 'mixed' else 'server' end;
  end if;
  return new;
end $fn$;

comment on column public.orders.pricing_source is
  'server = toàn bộ dòng là tệp số và giá khớp products.price_digital; mixed = có tệp số khớp giá + dòng kênh in; legacy = thiếu dữ liệu (chưa cấp file số).';

-- -----------------------------------------------------------------------------
-- A2 — finalize_digital_delivery: chỉ cấp file khi pricing_source ∈ (server, mixed)
-- Giữ nguyên chữ ký + điều kiện paid/không cancelled; legacy ⇒ 0 dòng (không raise).
-- Chủ tệp: dòng không có designer ⇒ chỉ tệp của admin; dòng có designer ⇒ designer đó phải là
-- chủ thật của sản phẩm và tệp nằm trong thư mục của họ (`oi.designer_id` do client gửi được).
-- -----------------------------------------------------------------------------
create or replace function public.finalize_digital_delivery(
  p_order_id text,
  p_token text default null
)
returns table (
  id uuid, order_id text, product_id text, product_name text,
  storage_path text, license text, file_format text, file_size_bytes bigint,
  watermark_required boolean, created_at timestamptz
)
language plpgsql security definer set search_path = public, pg_temp
as $function$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_order public.orders%rowtype;
  v_ready boolean;
  v_is_service boolean := coalesce((select auth.jwt() ->> 'role'), '') = 'service_role';
begin
  if p_order_id is null or btrim(p_order_id) = '' then
    raise exception 'Thiếu mã đơn hàng.' using errcode = '22023';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found then
    raise exception 'Không có quyền với đơn hàng này.' using errcode = '42501';
  end if;

  -- Owner | admin | service_role | guest token. KHÔNG dùng is_admin_or_lab().
  if not (
       v_is_service
       or public.is_admin()
       or (v_uid is not null and v_order.user_id = v_uid)
       or (v_order.user_id is null
           and p_token is not null
           and length(btrim(p_token)) >= 12
           and v_order.secure_access_token = btrim(p_token))
     ) then
    raise exception 'Không có quyền với đơn hàng này.' using errcode = '42501';
  end if;

  -- P0-6: CHỈ đơn paid (server xác nhận) và chưa cancelled.
  v_ready := (v_order.payment_status = 'paid' and v_order.status <> 'cancelled');

  -- P0-A: giá chưa do server chốt thì không cấp file (trả 0 dòng để checkout không gãy).
  if v_ready and v_order.pricing_source not in ('server', 'mixed') then
    v_ready := false;
  end if;

  if not v_ready then
    return;
  end if;

  insert into public.order_files (order_id, product_id, storage_path, license)
  select distinct v_order.id, da.product_id, da.storage_path,
         coalesce(nullif(btrim(da.license_type), ''), 'personal')
    from public.order_items oi
    join public.digital_assets da
      on da.product_id = oi.product_id
     and case
           when oi.designer_id is null then
             exists (select 1 from public.user_profiles up
                      where up.id = da.designer_id and up.role = 'admin')
           else
             da.designer_id = oi.designer_id
             and exists (select 1 from public.products p
                          where p.id = oi.product_id and p.designer_id = da.designer_id)
             and (da.storage_path like 'cad/' || da.designer_id || '/%'
                  or da.storage_path like 'digital/' || da.designer_id || '/%')
             and position('..' in da.storage_path) = 0
         end
   where oi.order_id = v_order.id
     and oi.fulfillment = 'digital'
     and da.storage_path is not null
     and btrim(da.storage_path) <> ''
  on conflict (order_id, storage_path) do nothing;

  return query
  select f.id, f.order_id, f.product_id, p.name, f.storage_path, f.license,
         coalesce(da.file_format, ''), da.file_size_bytes,
         coalesce(da.watermark_required, true), f.created_at
    from public.order_files f
    left join public.products p on p.id = f.product_id
    left join public.digital_assets da
           on da.product_id = f.product_id and da.storage_path = f.storage_path
   where f.order_id = v_order.id
   order by f.created_at;
end;
$function$;

revoke all on function public.finalize_digital_delivery(text, text) from public;
revoke all on function public.finalize_digital_delivery(text, text) from anon;
grant execute on function public.finalize_digital_delivery(text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- B — Storage: tách ALL thành select/insert/update/delete; asset đã bán là BẤT BIẾN
-- Scheme upload HIỆN TẠI của chủ file (`src/backend/integrations/fileStorage.ts`):
-- cad/<uid>/<uuid>/<file> ⇒ 4 policy `vcube_cad_files_cad_owner_*` (bên dưới, sau fn_asset_sold).
-- `digital/<uid>/...` chỉ còn là LEGACY/back-compat cho tệp cũ — giữ 4 policy `*_digital_owner_*`
-- để chủ tệp cũ vẫn đọc/ghi được, nhưng đừng dùng cho upload mới.
-- -----------------------------------------------------------------------------
drop policy if exists vcube_cad_files_digital_owner_rw on storage.objects;
drop policy if exists vcube_cad_files_digital_owner_select on storage.objects;
create policy vcube_cad_files_digital_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'cad-files'
         and (storage.foldername(name))[1] = 'digital'
         and (storage.foldername(name))[2] = (select auth.uid())::text);

drop policy if exists vcube_cad_files_digital_owner_insert on storage.objects;
create policy vcube_cad_files_digital_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cad-files'
              and (storage.foldername(name))[1] = 'digital'
              and (storage.foldername(name))[2] = (select auth.uid())::text);

-- RLS trên order_files che designer ⇒ NOT EXISTS inline luôn TRUE; phải hỏi qua SECURITY DEFINER.
create or replace function public.fn_asset_sold(p_path text)
returns boolean language sql stable security definer set search_path = public
as $fn$
  select exists (select 1 from public.order_files f where f.storage_path = p_path);
$fn$;
revoke all on function public.fn_asset_sold(text) from public;
grant execute on function public.fn_asset_sold(text) to authenticated;

-- Chủ file CAD THẬT: cad/<uid>/<uuid>/<file> (guard `..` + đủ ≥3 cấp như #12). Tách `ALL`
-- (`vcube_cad_files_cad_owner_rw`) thành 4 policy để UPDATE/DELETE mang guard "tệp đã bán".
drop policy if exists vcube_cad_files_cad_owner_rw on storage.objects;
drop policy if exists vcube_cad_files_cad_owner_select on storage.objects;
create policy vcube_cad_files_cad_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'cad-files'
         and (storage.foldername(name))[1] = 'cad'
         and (storage.foldername(name))[2] = (select auth.uid())::text
         and position('..' in name) = 0
         and coalesce(array_length(storage.foldername(name), 1), 0) >= 3);

drop policy if exists vcube_cad_files_cad_owner_insert on storage.objects;
create policy vcube_cad_files_cad_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cad-files'
              and (storage.foldername(name))[1] = 'cad'
              and (storage.foldername(name))[2] = (select auth.uid())::text
              and position('..' in name) = 0
              and coalesce(array_length(storage.foldername(name), 1), 0) >= 3);

-- Có dòng order_files = tệp đã bán ⇒ chủ file không sửa/xoá được nữa.
drop policy if exists vcube_cad_files_cad_owner_update on storage.objects;
create policy vcube_cad_files_cad_owner_update on storage.objects
  for update to authenticated
  using (bucket_id = 'cad-files'
         and (storage.foldername(name))[1] = 'cad'
         and (storage.foldername(name))[2] = (select auth.uid())::text
         and position('..' in name) = 0
         and coalesce(array_length(storage.foldername(name), 1), 0) >= 3
         and not public.fn_asset_sold(name))
  with check (bucket_id = 'cad-files'
              and (storage.foldername(name))[1] = 'cad'
              and (storage.foldername(name))[2] = (select auth.uid())::text
              and position('..' in name) = 0
              and coalesce(array_length(storage.foldername(name), 1), 0) >= 3
              and not public.fn_asset_sold(name));

drop policy if exists vcube_cad_files_cad_owner_delete on storage.objects;
create policy vcube_cad_files_cad_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'cad-files'
         and (storage.foldername(name))[1] = 'cad'
         and (storage.foldername(name))[2] = (select auth.uid())::text
         and position('..' in name) = 0
         and coalesce(array_length(storage.foldername(name), 1), 0) >= 3
         and not public.fn_asset_sold(name));

-- LEGACY/back-compat: tệp số cũ nằm dưới digital/<uid>/... — vẫn cho chủ tệp quản, cùng guard.
-- Có dòng order_files = tệp đã bán ⇒ chủ file không sửa/xoá được nữa.
drop policy if exists vcube_cad_files_digital_owner_update on storage.objects;
create policy vcube_cad_files_digital_owner_update on storage.objects
  for update to authenticated
  using (bucket_id = 'cad-files'
         and (storage.foldername(name))[1] = 'digital'
         and (storage.foldername(name))[2] = (select auth.uid())::text
         and not public.fn_asset_sold(name))
  with check (bucket_id = 'cad-files'
              and (storage.foldername(name))[1] = 'digital'
              and (storage.foldername(name))[2] = (select auth.uid())::text
              and not public.fn_asset_sold(name));

drop policy if exists vcube_cad_files_digital_owner_delete on storage.objects;
create policy vcube_cad_files_digital_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'cad-files'
         and (storage.foldername(name))[1] = 'digital'
         and (storage.foldername(name))[2] = (select auth.uid())::text
         and not public.fn_asset_sold(name));

-- -----------------------------------------------------------------------------
-- C — Giảm bề mặt cột: anon KHÔNG đọc/sửa/xoá orders; vẫn INSERT cho guest.
-- authenticated GIỮ column privilege (tracking/owner cần) — chặn theo DÒNG bằng RLS,
-- chưa test JWT nào trong lần này nên KHÔNG tuyên bố "hết leak".
-- -----------------------------------------------------------------------------
revoke select, update, delete, references on public.orders from anon;
grant insert on public.orders to anon;

-- -----------------------------------------------------------------------------
-- D — Chặn INSERT đơn ở trạng thái đặc quyền (kể cả service_role; seed dùng stage 0/awaiting rồi UPDATE)
-- service_role vẫn bypass UPDATE gate (fn_orders_stage_gate) cho job hợp lệ.
-- -----------------------------------------------------------------------------
create or replace function public.fn_orders_insert_guard()
returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  if coalesce(new.payment_status, '') = 'paid' then
    raise exception 'Không được tạo đơn ở trạng thái đã thanh toán.' using errcode = '42501';
  end if;
  if coalesce(new.status_stage_index, 0) > 0 then
    raise exception 'Không được tạo đơn đã qua nấc sản xuất.' using errcode = '42501';
  end if;
  return new;
end $fn$;

drop trigger if exists trg_orders_insert_guard on public.orders;
create trigger trg_orders_insert_guard
  before insert on public.orders
  for each row execute function public.fn_orders_insert_guard();

-- -----------------------------------------------------------------------------
-- F — DB-3 (C-01): GIÁ SÀN cho đơn do khách khai (chặn đơn 1đ). Không tính lại giá.
-- Chỉ kiểm lúc TẠO đơn (đổi giá niêm yết không làm kẹt đơn cũ); admin/service_role/SQL trực
-- tiếp được miễn. Sàn mỗi dòng có sản phẩm:
--   in  : price_physical × (1 − chiết khấu số lượng lớn nhất) × (1 − giảm gói economy)
--         (khắc/logo/express chỉ làm giá TĂNG; số lượng sửa được trong giỏ nên không theo bậc)
--   số  : price_digital
-- Dòng không khớp sản phẩm nào (báo giá tệp khách tải lên) KHÔNG có nguồn giá phía server ⇒
-- không có sàn theo dòng; chỉ buộc tổng đơn không thấp hơn tổng các dòng đã khai.
-- Ship: 30000 / 300000 là DEFAULT_SALES_RULES của client (dùng khi client chưa tải được cấu hình)
-- ⇒ lấy phương án có lợi cho khách giữa mặc định và cấu hình. Chưa có khuyến mãi nào ⇒ giảm giá
-- hợp lệ = 0. VAT chỉ làm tổng tăng nên không tính vào sàn.
-- -----------------------------------------------------------------------------
create or replace function public.fn_jsonb_num(p jsonb)
returns numeric language sql immutable set search_path = public as $fn$
  select case
    when jsonb_typeof(p) = 'number' then (p #>> '{}')::numeric
    when jsonb_typeof(p) = 'string' and btrim(p #>> '{}') ~ '^[0-9]+(\.[0-9]+)?$' then btrim(p #>> '{}')::numeric
  end
$fn$;

create or replace function public.fn_orders_price_floor()
returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_jwt_role text := coalesce((select auth.jwt() ->> 'role'), '');
  v_item jsonb; v_field jsonb; v_price numeric; v_qty numeric; v_list numeric; v_digital boolean;
  v_volume numeric; v_economy numeric; v_fee numeric; v_threshold numeric;
  v_lines numeric := 0; v_print numeric := 0; v_has_print boolean := false; v_min numeric;
begin
  if v_jwt_role = 'service_role' or public.is_admin()
     or (v_jwt_role = '' and coalesce(current_setting('role', true), '') not in ('anon', 'authenticated')) then
    return new;
  end if;

  if jsonb_typeof(new.items) is distinct from 'array' or new.items = '[]'::jsonb then
    raise exception 'Đơn hàng không có dòng sản phẩm.' using errcode = '22023';
  end if;

  select least(100, greatest(0, coalesce(max(public.fn_jsonb_num(tier -> 'discountPercent')), 0)))
    into v_volume
    from public.pricing_configs c
   cross join lateral jsonb_array_elements(
           case when jsonb_typeof(c.config -> 'volumeDiscounts') = 'array'
                then c.config -> 'volumeDiscounts' else '[]'::jsonb end) tier
   where c.is_active;
  select least(100, greatest(0, coalesce(max(public.fn_jsonb_num(c.config -> 'economyDiscountPercent')), 0)))
    into v_economy
    from public.pricing_configs c
   where c.is_active;
  select greatest(0, least(coalesce(min(public.fn_jsonb_num(s.settings -> 'standardShippingFee')), 30000), 30000)),
         least(coalesce(min(public.fn_jsonb_num(s.settings -> 'freeShippingThreshold')), 300000), 300000)
    into v_fee, v_threshold
    from public.site_content s;

  for v_item in select * from jsonb_array_elements(new.items) loop
    if jsonb_typeof(v_item) <> 'object'
       or jsonb_typeof(v_item -> 'price') is distinct from 'number'
       or jsonb_typeof(v_item -> 'quantity') is distinct from 'number' then
      raise exception 'Dòng đơn thiếu giá hoặc số lượng.' using errcode = '22023';
    end if;
    v_price := (v_item ->> 'price')::numeric;
    v_qty := (v_item ->> 'quantity')::numeric;
    if v_price < 0 or v_qty < 1 or v_qty <> trunc(v_qty) then
      raise exception 'Dòng đơn có giá hoặc số lượng không hợp lệ.' using errcode = '22023';
    end if;
    v_digital := coalesce(v_item ->> 'type', '') = 'digital';

    select case when v_digital then p.price_digital else p.price_physical end
      into v_list
      from public.products p
     where p.id = coalesce(nullif(v_item ->> 'productId', ''), v_item ->> 'id');
    if found then
      if coalesce(v_list, 0) <= 0 then
        raise exception 'Sản phẩm không mở bán kênh này. Vui lòng xoá khỏi giỏ.' using errcode = '22023';
      end if;
      if not v_digital then
        v_list := round(v_list * (1 - v_volume / 100) * (1 - v_economy / 100));
      end if;
      if v_price < v_list - 1 then
        raise exception 'Đơn giá thấp hơn giá bán hiện tại. Vui lòng xoá sản phẩm khỏi giỏ rồi thêm lại.'
          using errcode = '22023';
      end if;
    end if;

    v_lines := v_lines + v_price * v_qty;
    if not v_digital then
      v_has_print := true;
      v_print := v_print + v_price * v_qty;
    end if;
  end loop;

  -- Phí ship/giảm giá/thuế khai trên đơn không được âm; chưa có khuyến mãi nên không trừ gì.
  foreach v_field in array array[new.payment -> 'shippingFee', new.payment -> 'discount', new.payment -> 'tax'] loop
    if v_field is not null and jsonb_typeof(v_field) <> 'null'
       and (jsonb_typeof(v_field) <> 'number' or (v_field #>> '{}')::numeric < 0) then
      raise exception 'Phí vận chuyển, giảm giá hoặc thuế không hợp lệ.' using errcode = '22023';
    end if;
  end loop;

  v_min := v_lines + case when v_has_print and v_print < v_threshold then v_fee else 0 end - 1;
  if coalesce(new.shipping_fee, 0) < 0 or new.total_amount < v_min then
    raise exception 'Tổng tiền đơn thấp hơn tiền hàng và phí vận chuyển.' using errcode = '22023';
  end if;
  -- `payment.total` là số admin/khách nhìn thấy (mappers ưu tiên nó hơn total_amount).
  foreach v_field in array array[new.payment -> 'total', new.payment #> '{transferInstructions,amount}'] loop
    if v_field is not null and jsonb_typeof(v_field) <> 'null'
       and (jsonb_typeof(v_field) <> 'number' or (v_field #>> '{}')::numeric < v_min) then
      raise exception 'Số tiền thanh toán thấp hơn tiền hàng và phí vận chuyển.' using errcode = '22023';
    end if;
  end loop;
  return new;
end $fn$;

drop trigger if exists trg_orders_price_floor on public.orders;
create trigger trg_orders_price_floor
  before insert on public.orders
  for each row execute function public.fn_orders_price_floor();

-- -----------------------------------------------------------------------------
-- G — DB-4: xác nhận tiền thủ công trong MỘT transaction (chỉ admin).
-- Công thức chia tiền vẫn ở client (`orderMoney.computeOrderMoney`) và truyền vào `p_items` /
-- `p_snapshot`; hàm này lo tính nguyên tử: khoá dòng đơn, thay dòng tiền, đúng một giao dịch,
-- cấp tệp qua `finalize_digital_delivery` (cùng luật chủ tệp + pricing_source).
-- -----------------------------------------------------------------------------
create or replace function public.confirm_manual_payment(
  p_order_id text,
  p_amount numeric,
  p_method text default null,
  p_note text default null,
  p_items jsonb default '[]'::jsonb,
  p_snapshot jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $fn$
declare
  v_order public.orders%rowtype;
  v_now timestamptz := now();
begin
  if not public.is_admin() then
    raise exception 'Chỉ quản trị viên được xác nhận thanh toán.' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Số tiền xác nhận phải lớn hơn 0.' using errcode = '22023';
  end if;

  -- Khoá dòng đơn: phiên thứ hai chờ ở đây rồi thấy `paid`.
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Không tìm thấy đơn hàng.' using errcode = '22023';
  end if;
  if v_order.payment_status = 'paid' then
    return jsonb_build_object('status', 'already_confirmed');
  end if;
  if v_order.status = 'cancelled' or v_order.payment_status = 'refunded' then
    raise exception 'Đơn đã huỷ hoặc đã hoàn tiền — không xác nhận thanh toán.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_typeof(v_order.items) is distinct from 'array'
     or jsonb_array_length(p_items) <> jsonb_array_length(v_order.items) then
    raise exception 'Dòng tiền không khớp số dòng của đơn — tải lại đơn rồi thử lại.' using errcode = '22023';
  end if;

  -- Đơn chưa paid ⇒ mọi dòng tiền đang có là rác (xác nhận dở, hoặc client gửi lúc tạo đơn).
  delete from public.order_items where order_id = p_order_id;
  insert into public.order_items (
    order_id, product_id, seller_type, fulfillment, quantity, unit_price, line_total,
    workshop_id, designer_id, workshop_commission_percent_snapshot, royalty_percent_snapshot,
    workshop_payout_amount, designer_payout_amount, platform_fee_amount)
  select p_order_id, r.product_id, r.seller_type, r.fulfillment, r.quantity, r.unit_price, r.line_total,
         r.workshop_id, r.designer_id, r.workshop_commission_percent_snapshot, r.royalty_percent_snapshot,
         r.workshop_payout_amount, r.designer_payout_amount, r.platform_fee_amount
    from jsonb_populate_recordset(null::public.order_items, p_items) r;

  -- Lần xác nhận cũ (client nhiều bước) có thể đã ghi giao dịch paid ⇒ không ghi thêm.
  if not exists (select 1 from public.payment_transactions t where t.order_id = p_order_id and t.status = 'paid') then
    insert into public.payment_transactions (id, order_id, transaction_id, amount, payment_gateway, payload, status)
    values (
      'pay_' || p_order_id, p_order_id, 'manual_' || p_order_id, p_amount,
      coalesce(nullif(btrim(p_method), ''), 'manual'),
      jsonb_build_object('source', 'manual_confirmation', 'note', p_note,
                         'actor_id', (select auth.uid()), 'confirmed_at', v_now),
      'paid')
    on conflict (transaction_id) do update
      set amount = excluded.amount, payment_gateway = excluded.payment_gateway,
          payload = excluded.payload, status = 'paid';
  end if;

  update public.orders o set
    payment_status = 'paid',
    payment = coalesce(o.payment, '{}'::jsonb)
              || jsonb_build_object('isPaid', true, 'status', 'paid', 'paidDate', v_now),
    status = case when o.status = 'pending_payment' then 'processing' else o.status end,
    status_stage_index = greatest(coalesce(o.status_stage_index, 0), 1),
    subtotal_amount               = (p_snapshot ->> 'subtotal_amount')::numeric,
    vat_percent_snapshot          = (p_snapshot ->> 'vat_percent_snapshot')::numeric,
    vat_amount                    = (p_snapshot ->> 'vat_amount')::numeric,
    platform_fee_percent_snapshot = (p_snapshot ->> 'platform_fee_percent_snapshot')::numeric,
    platform_fixed_fee_snapshot   = (p_snapshot ->> 'platform_fixed_fee_snapshot')::numeric,
    platform_fee_amount           = (p_snapshot ->> 'platform_fee_amount')::numeric,
    workshop_payout_amount        = (p_snapshot ->> 'workshop_payout_amount')::numeric,
    designer_payout_amount        = (p_snapshot ->> 'designer_payout_amount')::numeric,
    workshop_payout_status = 'unpaid',
    designer_payout_status = 'unpaid',
    updated_at = v_now
   where o.id = p_order_id;

  if exists (select 1 from public.order_items oi where oi.order_id = p_order_id and oi.fulfillment = 'digital') then
    perform public.finalize_digital_delivery(p_order_id, null);
  end if;

  return jsonb_build_object('status', 'confirmed');
end $fn$;

revoke all on function public.confirm_manual_payment(text, numeric, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.confirm_manual_payment(text, numeric, text, text, jsonb, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- E — refund_order: retry idempotent, nhưng amount khác bản ghi cũ ⇒ 23505 (không âm thầm trả)
-- Giữ validate full-only + bắt buộc lý do như #15.
-- -----------------------------------------------------------------------------
create or replace function public.refund_order(p_order_id text, p_amount numeric default null, p_reason text default null)
returns table(refund_id uuid, order_id text, amount numeric, revoked_files integer)
language plpgsql security definer set search_path = public, pg_temp
as $fn$
declare
  v_order public.orders%rowtype; v_amount numeric; v_reason text := nullif(btrim(coalesce(p_reason,'')),'');
  v_id uuid; v_files int := 0; v_is_service boolean := coalesce((select auth.jwt()->>'role'),'')='service_role';
begin
  if not (v_is_service or public.is_admin()) then raise exception 'Chỉ quản trị viên được hoàn tiền.' using errcode='42501'; end if;
  if p_order_id is null or btrim(p_order_id)='' then raise exception 'Thiếu mã đơn hàng.' using errcode='22023'; end if;
  select * into v_order from public.orders where id=p_order_id;
  if not found then raise exception 'Không tìm thấy đơn hàng.' using errcode='22023'; end if;

  if v_order.payment_status='refunded' then
    select r.id, r.amount into v_id, v_amount
      from public.order_refunds r where r.order_id=p_order_id
     order by r.created_at desc, r.id desc limit 1;
    if v_id is null then raise exception 'Đơn đã hoàn tiền nhưng thiếu bản ghi hoàn tiền.' using errcode='23505'; end if;
    if p_amount is not null and abs(p_amount - v_amount) > 0.5 then
      raise exception 'Yêu cầu hoàn tiền xung đột với bản ghi đã có.' using errcode='23505';
    end if;
    return query select v_id, p_order_id, v_amount,
      (select count(*)::int from public.order_files f where f.order_id=p_order_id and f.revoked_at is not null);
    return;
  end if;

  if v_order.payment_status<>'paid' then raise exception 'Chỉ hoàn tiền đơn đã thanh toán.' using errcode='22023'; end if;

  -- Hoàn một phần chưa hỗ trợ — lệch quá 0.5đ (làm tròn VND) là sai.
  if p_amount is not null and abs(p_amount - coalesce(v_order.total_amount,0)) > 0.5 then
    raise exception 'Chỉ hỗ trợ hoàn toàn phần (tổng đơn %).', coalesce(v_order.total_amount,0) using errcode='22023';
  end if;
  v_amount := coalesce(p_amount, v_order.total_amount, 0);
  if v_amount <= 0 then raise exception 'Số tiền hoàn không hợp lệ.' using errcode='22023'; end if;
  if v_reason is null then raise exception 'Cần ghi lý do hoàn tiền.' using errcode='22023'; end if;

  update public.orders o set payment_status='refunded',
    payment=jsonb_set(jsonb_set(coalesce(o.payment,'{}'::jsonb),'{status}','"refunded"'::jsonb,true),'{refundedDate}',to_jsonb(now()),true),
    updated_at=now() where o.id=p_order_id;
  update public.order_files f set revoked_at=now(), revoked_reason=v_reason
   where f.order_id=p_order_id and f.revoked_at is null;
  get diagnostics v_files = row_count;
  insert into public.order_refunds(order_id,amount,reason,actor) values (p_order_id,v_amount,v_reason,(select auth.uid())) returning id into v_id;
  return query select v_id,p_order_id,v_amount,v_files;
end $fn$;

revoke all on function public.refund_order(text,numeric,text) from public, anon;
grant execute on function public.refund_order(text,numeric,text) to authenticated;
grant execute on function public.refund_order(text,numeric,text) to service_role;

-- =============================================================================
-- ROLLBACK (chạy tay, KHÔNG tự chạy) — backup definitions:
--   ~/vcube-db-backups/20261114-w21/{fn_orders_digital_price,finalize_digital_delivery,refund_order}.old.sql
--   ~/vcube-db-backups/20261114-w21/{storage_digital_owner_rw.old.sql,orders_grants.old.txt}
--   1) drop policy if exists vcube_cad_files_digital_owner_select on storage.objects;
--      drop policy if exists vcube_cad_files_digital_owner_insert on storage.objects;
--      drop policy if exists vcube_cad_files_digital_owner_update on storage.objects;
--      drop policy if exists vcube_cad_files_digital_owner_delete on storage.objects;
--      \i ~/vcube-db-backups/20261114-w21/storage_digital_owner_rw.old.sql
--      drop policy if exists vcube_cad_files_cad_owner_select on storage.objects;
--      drop policy if exists vcube_cad_files_cad_owner_insert on storage.objects;
--      drop policy if exists vcube_cad_files_cad_owner_update on storage.objects;
--      drop policy if exists vcube_cad_files_cad_owner_delete on storage.objects;
--      \i supabase/migrations/20261013110000_storage_scheme.sql   -- tái tạo cad_owner_rw (FOR ALL)
--   2) \i ~/vcube-db-backups/20261114-w21/fn_orders_digital_price.old.sql
--      \i ~/vcube-db-backups/20261114-w21/finalize_digital_delivery.old.sql
--      \i ~/vcube-db-backups/20261114-w21/refund_order.old.sql
--   3) drop trigger if exists trg_orders_insert_guard on public.orders;
--      drop function if exists public.fn_orders_insert_guard();
--      drop function if exists public.fn_asset_sold(text);
--   4) grant select, update, delete, references on public.orders to anon;   -- khôi phục ACL cũ
--   5) comment on column public.orders.pricing_source is
--        'server = mọi dòng là tệp số và giá khớp products.price_digital; legacy = kênh in/thiếu dữ liệu (chưa ép giá).';
-- =============================================================================

-- =============================================================================
-- 2026-12-14 (UP-1): tệp in khách tải lên — bucket private `print-files`.
-- Path: print/<auth.uid()>/<draft_id>/<uuid>.<ext>, tối đa 50 MB. Không có policy UPDATE
-- (không ghi đè được), không có policy nào cho anon.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('print-files', 'print-files', false, 52428800, null)
on conflict (id) do update set public = false, file_size_limit = 52428800, allowed_mime_types = null;

-- uid chủ thư mục nếu path đúng quy ước, ngược lại null.
create or replace function public.fn_print_path_owner(p_path text)
returns text language sql immutable set search_path = public as $fn$
  select case
    when p_path like 'print/%'
     and p_path ~* '^print/[0-9a-f-]{36}/[a-z0-9_-]+/[a-z0-9_-]+\.(stl|step|stp|3mf|obj|zip)$'
    then split_part(p_path, '/', 2)
  end
$fn$;

-- Tệp đang được một đơn CHƯA KẾT THÚC của chính người gọi tham chiếu ⇒ không được xoá.
create or replace function public.fn_print_file_in_use(p_path text)
returns boolean language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.orders o
     where o.user_id = (select auth.uid())
       and o.status not in ('completed', 'cancelled')
       and o.items @> jsonb_build_array(jsonb_build_object('printFile', jsonb_build_object('path', p_path))))
$fn$;

-- Xưởng Verified được giao đơn đã trả tiền, chưa huỷ. Path phải nằm dưới thư mục của CHỦ ĐƠN:
-- `orders.items` do client gửi nên không được tin path trỏ sang người khác.
create or replace function public.fn_workshop_can_read_upload(p_path text)
returns boolean language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.orders o
      join public.workshop_profiles wp
        on wp.partner_id = o.assigned_workshop_id
       and wp.verified_status = 'Verified'
       and wp.user_id::text = (select auth.uid())::text
     where o.payment_status = 'paid'
       and o.status <> 'cancelled'
       and o.user_id::text = public.fn_print_path_owner(p_path)
       and o.items @> jsonb_build_array(jsonb_build_object('printFile',
             jsonb_build_object('source', 'custom_upload', 'path', p_path))))
$fn$;

-- Xác minh tệp in phía máy chủ. Chỉ đơn đã trả tiền, chưa kết thúc; admin hoặc xưởng được giao.
--   * Dòng catalog: (order_id, product_id, path trong `cad-files`). Tệp phải thuộc đúng chủ sản
--     phẩm: policy digital_assets cho designer tự gắn tệp nên KHÔNG tin riêng product_id.
--   * Dòng khách tải lên: (order_id, NULL, path trong `print-files`). Object phải tồn tại và nằm
--     dưới thư mục của chủ đơn (đơn khách vãng lai không bao giờ xác minh được).
create or replace function public.fn_order_print_files(p_order_ids text[])
returns table (order_id text, product_id text, storage_path text)
language sql stable security definer set search_path = public as $fn$
  with allowed as (
    select o.id, o.user_id,
           case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end as items
      from public.orders o
     where o.id = any (p_order_ids)
       and o.payment_status = 'paid'
       and o.status not in ('completed', 'cancelled')
       and (public.is_admin() or exists (
             select 1 from public.workshop_profiles wp
              where wp.user_id::text = (select auth.uid())::text
                and wp.partner_id = o.assigned_workshop_id
                and wp.verified_status = 'Verified'))
  )
  select a.id, da.product_id, da.storage_path
    from allowed a
   cross join lateral jsonb_array_elements(a.items) it
    join public.products p on p.id = it ->> 'productId'
    join public.digital_assets da on da.product_id = p.id
    join storage.objects so on so.bucket_id = 'cad-files' and so.name = da.storage_path
   where coalesce(it ->> 'type', '') <> 'digital'
     and case
           when p.designer_id is not null then
             da.designer_id = p.designer_id
             and (da.storage_path like 'cad/' || p.designer_id || '/%'
                  or da.storage_path like 'digital/' || p.designer_id || '/%')
           else exists (select 1 from public.user_profiles up
                         where up.id = da.designer_id and up.role = 'admin')
         end
  union
  select a.id, null::text, so.name
    from allowed a
   cross join lateral jsonb_array_elements(a.items) it
    join storage.objects so on so.bucket_id = 'print-files' and so.name = it -> 'printFile' ->> 'path'
   where coalesce(it ->> 'type', '') <> 'digital'
     and it -> 'printFile' ->> 'source' = 'custom_upload'
     and public.fn_print_path_owner(so.name) = a.user_id::text
$fn$;

create or replace function public.fn_workshop_can_read_print_file(p_path text)
returns boolean
language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.orders o
     cross join lateral public.fn_order_print_files(array[o.id]) f
     where o.assigned_workshop_id = public.current_workshop_partner_id()
       and f.product_id is not null
       and f.storage_path = p_path)
$fn$;

revoke all on function public.fn_order_print_files(text[]) from public, anon;
revoke all on function public.fn_workshop_can_read_print_file(text) from public, anon;
revoke all on function public.fn_print_file_in_use(text) from public, anon;
revoke all on function public.fn_workshop_can_read_upload(text) from public, anon;
grant execute on function public.fn_order_print_files(text[]) to authenticated;
grant execute on function public.fn_workshop_can_read_print_file(text) to authenticated;
grant execute on function public.fn_print_file_in_use(text) to authenticated;
grant execute on function public.fn_workshop_can_read_upload(text) to authenticated;

drop policy if exists vcube_cad_files_workshop_print_read on storage.objects;
create policy vcube_cad_files_workshop_print_read on storage.objects
  for select to authenticated
  using (bucket_id = 'cad-files' and public.fn_workshop_can_read_print_file(name));

drop policy if exists vcube_print_files_owner_insert on storage.objects;
create policy vcube_print_files_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'print-files' and public.fn_print_path_owner(name) = (select auth.uid())::text);

drop policy if exists vcube_print_files_owner_select on storage.objects;
create policy vcube_print_files_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'print-files' and public.fn_print_path_owner(name) = (select auth.uid())::text);

drop policy if exists vcube_print_files_owner_delete on storage.objects;
create policy vcube_print_files_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'print-files'
         and public.fn_print_path_owner(name) = (select auth.uid())::text
         and not public.fn_print_file_in_use(name));

drop policy if exists vcube_print_files_workshop_read on storage.objects;
create policy vcube_print_files_workshop_read on storage.objects
  for select to authenticated
  using (bucket_id = 'print-files' and public.fn_workshop_can_read_upload(name));

drop policy if exists vcube_print_files_admin_read on storage.objects;
create policy vcube_print_files_admin_read on storage.objects
  for select to authenticated
  using (bucket_id = 'print-files' and public.is_admin());

-- ==============================================================================
-- 2026-12-15: yêu cầu thiết kế — mỗi bên chỉ ghi phần của mình
-- ==============================================================================
-- Policy UPDATE chỉ lọc theo HÀNG, nên khách từng tự đổi trạng thái và viết tin "designer" kèm
-- báo giá giả. Tin nhắn là mảng jsonb ⇒ chỉ cho NỐI THÊM, với `sender` đúng phía người gọi
-- (cũng chặn luôn việc ghi đè làm mất tin khi hai bên gửi cùng lúc).
create or replace function public.fn_design_request_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid     uuid := (select auth.uid());
  v_side    text;
  v_allowed text[];
  v_old     jsonb := '[]'::jsonb;
  v_new     jsonb := coalesce(new.messages, '[]'::jsonb);
  v_kept    int;
begin
  if v_uid is null or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pending' or new.designer_id is not null then
      raise exception 'Yêu cầu mới phải ở trạng thái chờ và chưa có nhà thiết kế.' using errcode = '42501';
    end if;
    v_side := 'client';
  else
    if old.designer_id = v_uid then
      v_side := 'designer';
      v_allowed := array['status', 'messages', 'unread', 'updated_at'];
    elsif old.customer_id = v_uid then
      v_side := 'client';
      v_allowed := array['messages', 'unread', 'updated_at'];
    else
      return new;  -- nhận việc qua RPC claim_design_request; UPDATE trực tiếp đã bị RLS chặn
    end if;
    if to_jsonb(new) - v_allowed is distinct from to_jsonb(old) - v_allowed then
      raise exception 'Bạn không được sửa trường này của yêu cầu thiết kế.' using errcode = '42501';
    end if;
    v_old := coalesce(old.messages, '[]'::jsonb);
  end if;

  v_kept := jsonb_array_length(v_old);
  if jsonb_typeof(v_new) <> 'array'
     or jsonb_array_length(v_new) < v_kept
     or exists (select 1 from jsonb_array_elements(v_new) with ordinality m(msg, n)
                 where (m.n <= v_kept and m.msg is distinct from v_old -> (m.n::int - 1))
                    or (m.n > v_kept and (m.msg ->> 'sender' is distinct from v_side
                                          or (v_side = 'client' and m.msg ? 'quote')))) then
    raise exception 'Tin nhắn chỉ được nối thêm dưới tên của chính bạn. Hãy tải lại rồi gửi lại.' using errcode = '42501';
  end if;

  return new;
end
$fn$;

drop trigger if exists trg_design_request_guard on public.custom_design_requests;
create trigger trg_design_request_guard
  before insert or update on public.custom_design_requests
  for each row execute function public.fn_design_request_guard();

-- ##############################################################################
-- PHẦN 16/16 — supabase/scripts/bootstrap_admin.sql
-- CẤP QUYỀN ADMIN — SỬA `v_email` (sentinel CHANGE_ME@example.com) thành email thật trước khi chạy, nếu không script sẽ raise exception.
-- ##############################################################################

-- ==============================================================================
-- VCUBE — CẤP QUYỀN ADMIN (chạy MỘT LẦN sau migration 20261010_harden_rls.sql)
-- ==============================================================================
-- Sau khi hardening, quyền admin KHÔNG còn đọc từ user_metadata hay email hardcode
-- trong policy. Nguồn duy nhất là public.user_profiles.role = 'admin'.
-- Vì vậy cần chạy script này để cấp quyền cho tài khoản của bạn, nếu không sẽ
-- không ai ghi được dữ liệu (kể cả trang /admin).
--
-- CÁCH DÙNG
--   1. `v_email` đang là sentinel 'CHANGE_ME@example.com'. Sửa thành email admin THẬT
--      của bạn trước khi chạy — nếu còn nguyên sentinel, script raise exception và
--      KHÔNG đổi gì (an toàn cho cả khi dán nhầm). Không hardcode email dự án ở đây.
--   2. Chạy trong Supabase SQL Editor.
--   3. Kiểm chứng: node scripts/verify-rls.mjs  và mở /admin sau khi đăng nhập lại.
--
-- Muốn xem danh sách tài khoản hiện có trước khi chạy? Xem cuối file.
-- ==============================================================================

do $do$
declare
  v_email     text := 'CHANGE_ME@example.com';   -- ← SỬA DÒNG NÀY
  v_uid       uuid;
  v_id_type   text;
  v_has_dname boolean;
  v_sql       text;
begin
  if v_email = 'CHANGE_ME@example.com' then
    raise exception 'Sửa v_email trước khi chạy';
  end if;

  select u.id into v_uid
    from auth.users u
   where lower(u.email) = lower(v_email)
   limit 1;

  if v_uid is null then
    raise exception 'Không tìm thấy tài khoản auth.users với email %  (kiểm tra danh sách ở cuối file)', v_email;
  end if;

  if to_regclass('public.user_profiles') is null then
    raise exception 'public.user_profiles không tồn tại — chạy migration tạo schema trước.';
  end if;

  select c.data_type into v_id_type
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'user_profiles' and c.column_name = 'id';

  select exists (
    select 1 from information_schema.columns c
     where c.table_schema = 'public' and c.table_name = 'user_profiles'
       and c.column_name = 'display_name'
  ) into v_has_dname;

  -- id có thể là TEXT (bản migration 20260904_complete) hoặc UUID (bản master)
  if v_id_type = 'uuid' then
    v_sql := 'insert into public.user_profiles (id, email, role';
    if v_has_dname then v_sql := v_sql || ', display_name'; end if;
    v_sql := v_sql || ') values ($1, $2, ''admin''';
    if v_has_dname then v_sql := v_sql || ', $3'; end if;
    v_sql := v_sql || ') on conflict (id) do update set role = ''admin''';
  else
    v_sql := 'insert into public.user_profiles (id, email, role';
    if v_has_dname then v_sql := v_sql || ', display_name'; end if;
    v_sql := v_sql || ') values ($1::text, $2, ''admin''';
    if v_has_dname then v_sql := v_sql || ', $3'; end if;
    v_sql := v_sql || ') on conflict (id) do update set role = ''admin''';
  end if;

  if v_has_dname then
    execute v_sql using v_uid, lower(v_email), split_part(v_email, '@', 1);
  else
    execute v_sql using v_uid, lower(v_email);
  end if;

  raise notice 'OK: đã cấp role=admin cho % (uid %)', lower(v_email), v_uid;
end
$do$;

-- Kiểm tra kết quả
select id, email, role, kyc_status
  from public.user_profiles
 where role = 'admin';

-- ==============================================================================
-- Xem danh sách tài khoản đang có (bỏ comment để chạy)
-- ==============================================================================
-- select u.id, u.email, u.created_at,
--        coalesce(p.role, '(chưa có profile)') as role
--   from auth.users u
--   left join public.user_profiles p on p.id::text = u.id::text
--  order by u.created_at;

-- ==============================================================================
-- Thu hồi quyền admin (bỏ comment + sửa email nếu cần)
-- ==============================================================================
-- update public.user_profiles set role = 'customer'
--  where lower(email) = lower('email-can-thu-hoi@example.com');

-- ##############################################################################
-- PHẦN 17 — KIỂM CHỨNG SAU KHI CHẠY (chỉ đọc, không thay đổi gì)
-- ##############################################################################
-- Mỗi truy vấn in ra cột `ket_qua` = 'OK' hoặc 'THIEU'/'SAI'. Không có dòng 'SAI'/'THIEU'
-- nghĩa là migration đã áp đủ. Script này CHỈ ĐỌC: chỉ select trên catalog + đếm.
-- ⚠️ Các con số "kỳ vọng" bên dưới được TÍNH ĐỘNG lúc sinh file (đếm lệnh create table
-- if not exists trong 20260901 + đọc allowlist v_keep/v_ok của 20261010), KHÔNG hardcode:
-- tại thời điểm W2b là 33 bảng · 97 policy bảng ·
-- 19 policy storage. Nếu số khi bạn dán KHÁC "kỳ vọng" ở đây thì
-- migration CHƯA được áp đủ (hoặc còn policy lạ), KHÔNG phải lỗi của file này.

-- 5.1 — Tổng số bảng thật trong schema public (kỳ vọng 33)
select count(*) as so_bang_public
  from information_schema.tables
 where table_schema = 'public' and table_type = 'BASE TABLE';

-- 5.2 — 4 bảng mới của đợt này (phải có đủ, không dòng nào thiếu)
select t.expected as bang, (c.relname is not null) as da_tao
  from (values ('app_settings'), ('setting_audit'), ('warranty_claims'), ('order_files')) as t(expected)
  left join pg_class c on c.relname = t.expected and c.relnamespace = 'public'::regnamespace
 order by t.expected;

-- 5.3 — (a) LỖI 1 đã sửa: cột site_content.settings phải TỒN TẠI
select 'site_content.settings' as muc,
       case when count(*) = 1 then 'OK' else 'THIEU' end as ket_qua,
       coalesce(max(data_type), '—') as kieu_du_lieu,
       coalesce(max(is_nullable), '—') as cho_phep_null
  from information_schema.columns
 where table_schema = 'public' and table_name = 'site_content' and column_name = 'settings';

-- 5.4 — (b) LỖI 2a đã sửa: 3 cột nghiệp vụ KHÔNG còn DEFAULT
select column_name as cot,
       case when column_default is null then 'OK' else 'SAI — con default: ' || column_default end as ket_qua
  from information_schema.columns
 where table_schema = 'public' and table_name = 'pricing_global_settings'
   and column_name in ('electricity_rate_vnd', 'labor_hourly_rate_vnd', 'vat_percent')
 order by column_name;

-- 5.5 — (b) LỖI 2b đã sửa: 2 CHECK constraint phải TỒN TẠI
select t.expected as constraint_mong_doi,
       case when c.conname is not null then 'OK' else 'THIEU' end as ket_qua
  from (values ('pricing_global_settings_vat_range_chk'),
               ('pricing_global_settings_rates_nonneg_chk')) as t(expected)
  left join pg_constraint c
         on c.conname = t.expected and c.conrelid = 'public.pricing_global_settings'::regclass
 order by t.expected;

-- 5.6 — (b) LỖI 2c đã sửa: 3 cột phải NULL (chưa cấu hình), KHÔNG được là 2850/65000/8
select 2850  as gia_tri_seed_cu, electricity_rate_vnd  as gia_tri_hien_tai,
       case when electricity_rate_vnd  is null then 'OK' else 'KIEM TRA — admin da nhap?' end as ket_qua
  from public.pricing_global_settings where id = 'global'
union all
select 65000, labor_hourly_rate_vnd,
       case when labor_hourly_rate_vnd is null then 'OK' else 'KIEM TRA — admin da nhap?' end
  from public.pricing_global_settings where id = 'global'
union all
select 8, vat_percent,
       case when vat_percent is null then 'OK' else 'KIEM TRA — admin da nhap?' end
  from public.pricing_global_settings where id = 'global';

-- 5.7 — Bảng nào CHƯA bật RLS (phải trả về 0 dòng)
select c.relname as bang_chua_bat_rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

-- 5.8 — Số policy đang có (kỳ vọng 97 policy bảng + 19 policy storage)
select count(*) as so_policy_bang from pg_policies where schemaname = 'public';
select count(*) as so_policy_storage from pg_policies where schemaname = 'storage';

-- 5.9 — 13 policy MỚI của đợt này phải có đủ
select t.expected as policy, case when p.policyname is not null then 'OK' else 'THIEU' end as ket_qua
  from (values ('vcube_app_settings_public_read'), ('vcube_app_settings_admin_insert'),
               ('vcube_app_settings_admin_update'), ('vcube_setting_audit_admin_read'),
               ('vcube_setting_audit_admin_insert'), ('vcube_warranty_claims_customer_read'),
               ('vcube_warranty_claims_customer_insert'), ('vcube_warranty_claims_staff_read'),
               ('vcube_warranty_claims_staff_update'), ('vcube_order_files_buyer_read'),
               ('vcube_order_files_staff_insert'), ('vcube_order_files_staff_update'),
               ('vcube_order_files_admin_delete')) as t(expected)
  left join pg_policies p on p.schemaname = 'public' and p.policyname = t.expected
 order by t.expected;

-- 5.10 — Policy storage mới (đọc cad-files qua order_files)
select 'vcube_cad_files_order_files_read' as policy,
       case when count(*) = 1 then 'OK' else 'THIEU' end as ket_qua
  from pg_policies
 where schemaname = 'storage' and policyname = 'vcube_cad_files_order_files_read';

-- 5.11 — Realtime: 3 bảng mới phải nằm trong publication
select t.expected as bang, case when pt.tablename is not null then 'OK' else 'THIEU' end as ket_qua
  from (values ('app_settings'), ('pricing_global_settings'), ('order_files')) as t(expected)
  left join pg_publication_tables pt
         on pt.pubname = 'supabase_realtime' and pt.schemaname = 'public' and pt.tablename = t.expected
 order by t.expected;

-- 5.12 — app_settings phải có ĐÚNG 1 hàng và tax_code phải là NULL (chưa cấu hình)
select count(*) as so_hang_app_settings,
       count(tax_code) as so_hang_co_ma_so_thue
  from public.app_settings;

-- 5.13 — Ai đang là admin
select id, email, role from public.user_profiles where role = 'admin';

-- 5.14 — Policy của Đợt 10/Đợt 25 phải có đủ (xưởng in · workshop_profiles · quotes/kyc · order_items)
select t.expected as policy, case when p.policyname is not null then 'OK' else 'THIEU' end as ket_qua
  from (values ('vcube_orders_workshop_read'),
               ('vcube_orders_workshop_update_progress'),
               ('vcube_workshop_profiles_owner_insert'),
               ('vcube_quotes_owner_read'),
               ('vcube_quotes_owner_insert'),
               ('vcube_quotes_owner_update'),
               ('vcube_quotes_admin_all'),
               ('vcube_kyc_owner_read'),
               ('vcube_kyc_owner_insert'),
               ('vcube_kyc_admin_all'),
               ('vcube_order_items_owner_read'),
               ('vcube_order_items_admin_all')) as t(expected)
  left join pg_policies p on p.schemaname = 'public' and p.policyname = t.expected
 order by t.expected;

-- 5.15 — Trigger phải có đủ (2 trigger chống sửa cột đặc quyền + các trigger cũ)
select t.expected as trigger, case when tg.tgname is not null then 'OK' else 'THIEU' end as ket_qua
  from (values ('trg_protect_order_privileged_columns'),
               ('trg_protect_workshop_profile_privileged_columns'),
               ('trg_protect_profile_privileged_columns'),
               ('trg_protect_designer_profile_privileged_columns'),
               ('trg_create_profile_for_new_user'),
               ('trg_touch_updated_at'),
               ('trg_sync_product_review_stats'),
               ('trg_sync_material_on_inventory_log')) as t(expected)
  left join pg_trigger tg on tg.tgname = t.expected and not tg.tgisinternal
 order by t.expected;

-- 5.16 — Đợt 25: bảng dòng tiền + 14 cột snapshot/payout của orders
select 'order_items (bảng)' as muc,
       case when to_regclass('public.order_items') is not null then 'OK' else 'THIEU' end as ket_qua;
select 'workshop_commission_terms (bảng riêng chiết khấu)' as muc,
       case when to_regclass('public.workshop_commission_terms') is not null then 'OK' else 'THIEU' end as ket_qua;
select 'rò rỉ đã bịt: workshop_partners.platform_commission_percent phải KHÔNG còn' as muc,
       case when count(*) = 0 then 'OK' else 'CON — cot van ton tai!' end as ket_qua
  from information_schema.columns
 where table_schema = 'public' and table_name = 'workshop_partners'
   and column_name = 'platform_commission_percent';
select count(*) as so_cot_snapshot_payout_cua_orders
  from information_schema.columns
 where table_schema = 'public' and table_name = 'orders'
   and column_name in ('subtotal_amount','vat_percent_snapshot','vat_amount',
                       'platform_fee_percent_snapshot','platform_fixed_fee_snapshot','platform_fee_amount',
                       'workshop_payout_amount','designer_payout_amount',
                       'workshop_payout_status','designer_payout_status',
                       'workshop_payout_paid_at','workshop_payout_paid_by',
                       'designer_payout_paid_at','designer_payout_paid_by');

-- 5.17 — D5(b): KHÔNG còn policy DELETE nào trên bảng quotes (kỳ vọng 0 dòng)
select count(*) as so_policy_delete_tren_quotes
  from pg_policies
 where schemaname = 'public' and tablename = 'quotes' and cmd = 'DELETE';

-- 5.19 — Đợt 25: cột materials.failure_extra_percent phải tồn tại (thay luật id.includes im lặng)
select 'materials.failure_extra_percent' as muc,
       case when count(*) = 1 then 'OK' else 'THIEU' end as ket_qua
  from information_schema.columns
 where table_schema = 'public' and table_name = 'materials'
   and column_name = 'failure_extra_percent';


-- 5.20 — Đợt 25 / C: phí nền tảng CỐ ĐỊNH phải có cột nguồn trong DB (cho platform_fixed_fee_snapshot)
select 'pricing_global_settings.marketplace_fixed_fee_vnd' as muc,
       case when count(*) = 1 then 'OK' else 'THIEU' end as ket_qua
  from information_schema.columns
 where table_schema = 'public' and table_name = 'pricing_global_settings'
   and column_name = 'marketplace_fixed_fee_vnd';

-- 5.21 — Đợt 25 / B: setting_audit.store phải có ĐÚNG MỘT CHECK và chứa order_payouts
select 'setting_audit.store: dung 1 CHECK + co order_payouts' as muc,
       case when count(*) = 1 and bool_and(pg_get_constraintdef(oid) like '%order_payouts%')
            then 'OK' else 'SAI — so CHECK = ' || count(*)::text end as ket_qua
  from pg_constraint
 where conrelid = 'public.setting_audit'::regclass
   and contype = 'c'
   and pg_get_constraintdef(oid) ilike '%store%';

-- 5.22 — Đợt 25 / A: storage policy cho designer tự quản file số (digital/<uid>/...)
select 'storage policy vcube_cad_files_digital_owner_*' as muc,
       case when count(*) = 4 then 'OK' else 'THIEU' end as ket_qua
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
   and policyname like 'vcube_cad_files_digital_owner_%';

-- 5.18 — D8(a): các cột BỊA đã được gỡ default (kỳ vọng 0 dòng)
select t.tbl || '.' || t.col as cot_con_default_bia
  from (values ('products','rating'),
               ('products','print_time'),
               ('products','designer'),
               ('products','cad_format'),
               ('materials','brand'),
               ('materials','density'),
               ('materials','cost_per_kg'),
               ('materials','price_per_gram'),
               ('materials','unit_price_multiplier'),
               ('materials','spool_weight_grams'),
               ('materials','stock_rolls_count'),
               ('materials','extruder_temp_min'),
               ('materials','extruder_temp_max'),
               ('materials','bed_temp'),
               ('printer_fleet','brand'),
               ('printer_fleet','bed_dimensions'),
               ('printer_fleet','nozzle_diameter'),
               ('printer_fleet','power_kw'),
               ('printer_fleet','acquisition_cost'),
               ('printer_fleet','expected_lifetime_hours'),
               ('printer_fleet','consumables_hourly_rate'),
               ('printer_fleet','hourly_rate'),
               ('printer_fleet','hourly_cost'),
               ('printer_fleet','max_print_speed_mms'),
               ('printer_fleet','heated_bed_max_temp'),
               ('accessories','low_stock_threshold'),
               ('accessories','supplier'),
               ('workshop_partners','rating'),
               ('workshop_partners','sla_on_time_rate'),
               ('workshop_partners','max_build_volume'),
               ('designer_profiles','rating'),
               ('workshop_machines','hourly_rate'),
               ('workshop_machines','bed_dimensions'),
               ('workshop_materials','price_per_kg'),
               ('workshop_materials','low_stock_threshold_grams'),
               ('quotes','volume_cm3'),
               ('quotes','infill_percent'),
               ('quotes','layer_height_mm'),
               ('digital_assets','file_size_bytes'),
               ('digital_assets','checksum')) as t(tbl, col)
  join information_schema.columns c
    on c.table_schema = 'public' and c.table_name = t.tbl and c.column_name = t.col
 where c.column_default is not null
 order by 1;

-- 5.23 — W2 / SEC-01: anon + authenticated KHÔNG đọc được cột nhận tiền của designer
select 'anon/authenticated KHONG doc duoc bank_account' as muc,
       case when not has_column_privilege('anon','public.designer_profiles','bank_account','select')
             and not has_column_privilege('authenticated','public.designer_profiles','bank_account','select')
            then 'OK' else 'SAI — con doc duoc bank_account' end as ket_qua;

-- 5.24 — W2 / SEC-02: trigger chặn designer tự nâng quyền phải tồn tại
select 'trg_protect_designer_profile_privileged_columns' as muc,
       case when count(*) = 1 then 'OK' else 'THIEU' end as ket_qua
  from pg_trigger
 where tgname = 'trg_protect_designer_profile_privileged_columns' and not tgisinternal;

-- 5.25 — W2 / T58: hàm tạo profile tự động + hàm guard cột designer phải tồn tại
select t.expected as ham,
       case when p.proname is not null then 'OK' else 'THIEU' end as ket_qua
  from (values ('fn_create_profile_for_new_user'),
               ('fn_protect_designer_profile_privileged_columns')) as t(expected)
  left join pg_proc p on p.proname = t.expected and p.pronamespace = 'public'::regnamespace
 order by t.expected;

-- 5.26 — W2 / SEC-02: view chợ mở phải tồn tại (definer view, cột brief không nhạy cảm)
select 'view public.open_design_requests' as muc,
       case when count(*) = 1 then 'OK' else 'THIEU' end as ket_qua
  from pg_views where schemaname = 'public' and viewname = 'open_design_requests';

-- 5.27 — W2 / SEC-02: RPC nhận việc nguyên tử phải tồn tại
select 'function claim_design_request' as muc,
       case when count(*) = 1 then 'OK' else 'THIEU' end as ket_qua
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'claim_design_request';

-- 5.28 — W2 / T22b: 4 CHECK enum-like phải tồn tại (orders + kyc_records)
select t.expected as constraint_mong_doi,
       case when c.conname is not null then 'OK' else 'THIEU' end as ket_qua
  from (values ('orders_payment_status_chk'),
               ('kyc_records_status_chk'),
               ('orders_status_chk'),
               ('orders_status_stage_index_range_chk')) as t(expected)
  left join pg_constraint c
         on c.conname = t.expected
        and c.conrelid in ('public.orders'::regclass, 'public.kyc_records'::regclass)
 order by t.expected;

-- 5.29 — W2 / T35: trigger phát trạng thái đơn + hàm phát realtime phải tồn tại
select 'trg_orders_broadcast' as muc,
       case when count(*) = 1 then 'OK' else 'THIEU' end as ket_qua
  from pg_trigger where tgname = 'trg_orders_broadcast' and not tgisinternal;
select 'function orders_broadcast_status' as muc,
       case when count(*) = 1 then 'OK' else 'THIEU' end as ket_qua
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'orders_broadcast_status';

-- 5.30 — W2 / T35: policy realtime.messages chỉ admin đọc topic orders:admin
select 'policy realtime.messages orders_admin_realtime' as muc,
       case when count(*) = 1 then 'OK' else 'THIEU' end as ket_qua
  from pg_policies
 where schemaname = 'realtime' and tablename = 'messages'
   and policyname = 'orders_admin_realtime';

-- 5.31 — W2b / SEC-01-T20: bảng designer_payout_info phải tồn tại (PII thanh toán tách khỏi designer_profiles)
select 'table public.designer_payout_info' as muc,
       case when to_regclass('public.designer_payout_info') is not null then 'OK' else 'THIEU' end as ket_qua;

-- 5.32 — W2b / T20: 4 policy của designer_payout_info (chủ sở hữu select/insert/update + admin all)
select t.expected as policy, case when p.policyname is not null then 'OK' else 'THIEU' end as ket_qua
  from (values ('vcube_designer_payout_info_owner_select'),
               ('vcube_designer_payout_info_owner_insert'),
               ('vcube_designer_payout_info_owner_update'),
               ('vcube_designer_payout_info_admin_all')) as t(expected)
  left join pg_policies p on p.schemaname = 'public' and p.policyname = t.expected
 order by t.expected;

-- 5.33 — W2b / T20: RPC chủ hồ sơ tự ghi thông tin nhận tiền (security definer) phải tồn tại
select 'function upsert_my_payout_info' as muc,
       case when count(*) = 1 then 'OK' else 'THIEU' end as ket_qua
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'upsert_my_payout_info';

-- 5.34 — chủ file CAD tự quản trong cad/<uid>/ (4 policy tách ở #16)
select 'storage policy vcube_cad_files_cad_owner_*' as muc,
       case when count(*) = 4 then 'OK' else 'THIEU' end as ket_qua
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
   and policyname like 'vcube_cad_files_cad_owner_%';
