#!/usr/bin/env node
/**
 * Dữ liệu mẫu để xem và thao tác thử — GỠ SẠCH được trước khi release.
 *
 *   node scripts/demo-data.mjs            # chỉ in kế hoạch
 *   node scripts/demo-data.mjs --apply    # tạo (chạy lại được, tạo lại từ đầu)
 *   node scripts/demo-data.mjs --remove   # xoá sạch
 *
 * Ghi vào DB qua scripts/db-query.mjs (SUPABASE_ACCESS_TOKEN); tệp lên kho bằng phiên của
 * tài khoản thiết kế mẫu. Mật khẩu sinh ngẫu nhiên, lưu ở .loop/demo-accounts.txt (gitignored).
 * Mọi hàng nhận diện được: id `demo-…` / `d0d0d0d0-…`, tên `[DEMO] …`, email `@laytr1x.test`.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { buildModels } from './demo-data/models.mjs';

const mode = process.argv.includes('--apply') ? 'apply' : process.argv.includes('--remove') ? 'remove' : 'plan';
const env = Object.fromEntries(
  readFileSync('.env', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
);
const ACCOUNTS_FILE = '.loop/demo-accounts.txt';

const uid = (n) => `d0d0d0d0-0000-4000-8000-${String(n).padStart(12, '0')}`;
const BUYER = { id: uid(1), email: 'demo.khach@laytr1x.test', role: 'customer', name: '[DEMO] Khách mua' };
const DESIGNER = { id: uid(2), email: 'demo.thietke@laytr1x.test', role: 'designer', name: '[DEMO] Nhà thiết kế' };
const WORKSHOP = { id: uid(3), email: 'demo.xuong@laytr1x.test', role: 'lab', name: '[DEMO] Xưởng in' };
const USERS = [BUYER, DESIGNER, WORKSHOP];
const WORKSHOP_ID = uid(10);
const PARTNER_ID = `ws-${WORKSHOP_ID.replaceAll('-', '')}`;

const q = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v)
  : `'${(typeof v === 'object' ? JSON.stringify(v) : String(v)).replaceAll("'", "''")}'`);
const insert = (table, rows) => rows.map((r) =>
  `insert into public.${table} (${Object.keys(r).map((k) => `"${k}"`).join(',')}) values (${Object.values(r).map(q).join(',')});`).join('\n');

/** Chạy SQL trong MỘT transaction: lỗi ở đâu thì không ghi gì. */
function sql(body) {
  mkdirSync('.loop', { recursive: true });
  const file = '.loop/demo-data.sql';
  writeFileSync(file, `begin;\n${body}\ncommit;\n`, { mode: 0o600 });
  try {
    execFileSync('node', ['scripts/db-query.mjs', '--file', file, '--apply'], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Error(`SQL thất bại:\n${e.stdout}${e.stderr}`);
  } finally {
    unlinkSync(file); // có thể chứa mật khẩu mẫu
  }
}

function password() {
  const found = existsSync(ACCOUNTS_FILE) && readFileSync(ACCOUNTS_FILE, 'utf8').match(/^Mật khẩu chung: (\S+)$/m);
  return found ? found[1] : `Demo-${randomBytes(12).toString('base64url')}`;
}

async function login(user, pass) {
  const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { error } = await sb.auth.signInWithPassword({ email: user.email, password: pass });
  if (error) throw new Error(`Đăng nhập ${user.email} thất bại: ${error.message}`);
  return sb;
}

/* ── Danh mục ─────────────────────────────────────────────────────────────── */
const PRINTERS = [
  { id: 'demo-printer-p1s', name: '[DEMO] FDM 256', brand: 'DEMO', model: 'F256', technology: 'FDM', bed_dimensions: { x: 256, y: 256, z: 256 }, nozzle_diameter: 0.4, power_kw: 0.15, acquisition_cost: 18000000, expected_lifetime_hours: 6000, consumables_hourly_rate: 1500, hourly_rate: 12000, max_print_speed_mms: 250, heated_bed_max_temp: 100, has_enclosure: true, has_ams: true, status: 'idle' },
  { id: 'demo-printer-k1m', name: '[DEMO] FDM 300', brand: 'DEMO', model: 'F300', technology: 'FDM', bed_dimensions: { x: 300, y: 300, z: 300 }, nozzle_diameter: 0.4, power_kw: 0.2, acquisition_cost: 25000000, expected_lifetime_hours: 6000, consumables_hourly_rate: 2000, hourly_rate: 16000, max_print_speed_mms: 300, heated_bed_max_temp: 110, has_enclosure: true, has_ams: false, status: 'idle' },
];
const material = (id, name, density, costPerKg, pricePerGram, desc, colors) => ({
  id, name: `[DEMO] ${name}`, brand: 'DEMO', type: 'FDM', density, cost_per_kg: costPerKg, price_per_gram: pricePerGram,
  unit_price_multiplier: 2, spool_weight_grams: 1000, colors, desc, in_stock: true, stock_rolls_count: 8,
});
const MATERIALS = [
  material('demo-mat-pla', 'PLA', 1.24, 320000, 700, 'Dễ in, bề mặt đẹp, dùng cho đồ trang trí.', ['Trắng', 'Đen', 'Cam']),
  material('demo-mat-petg', 'PETG', 1.27, 360000, 800, 'Dai và chịu ẩm, dùng cho đồ ngoài trời.', ['Đen', 'Xanh']),
  material('demo-mat-tpu', 'TPU', 1.21, 520000, 1200, 'Dẻo, dùng cho đệm và kẹp.', ['Đen']),
];
const ACCESSORIES = [
  ['demo-acc-insert', 'Ốc cấy M3', 'fastener', 'cái', 800, 2000, 500],
  ['demo-acc-magnet', 'Nam châm 6x2', 'magnet', 'cái', 700, 1500, 300],
  ['demo-acc-box', 'Hộp quà kraft', 'packaging', 'hộp', 4000, 9000, 60],
].map(([id, name, category, unit, cost, price, stock]) => ({
  id, sku: id.toUpperCase(), name: `[DEMO] ${name}`, type: category, category, unit, cost_price: cost, price,
  stock_quantity: stock, low_stock_threshold: 50, in_stock: true,
}));

/* ── Sản phẩm: mỗi tệp STL là hình khối thật do script tự dựng ─────────────── */
const PRODUCTS = [
  { key: 'vase', name: 'Chậu cây xoắn để bàn', category: 'tabletop', price: 145000, digital: 39000, owner: null, mats: ['demo-mat-pla', 'demo-mat-petg'], tags: ['decor', 'vase'], desc: 'Chậu nhỏ thân xoắn cho cây mọng nước, đáy kín.' },
  { key: 'gear', name: 'Bánh răng 24 răng', category: 'mechanical', price: 65000, digital: 29000, owner: null, mats: ['demo-mat-petg', 'demo-mat-pla'], tags: ['cơ khí'], desc: 'Bánh răng thẳng 24 răng, lỗ trục 10 mm.' },
  { key: 'stand', name: 'Giá đỡ điện thoại', category: 'tools', price: 89000, digital: 25000, owner: null, mats: ['demo-mat-pla'], tags: ['bàn làm việc'], desc: 'Giá đỡ nghiêng, có gờ giữ máy.' },
  { key: 'clip', name: 'Kẹp giữ dây cáp', category: 'tools', price: 25000, digital: 15000, owner: null, mats: ['demo-mat-tpu', 'demo-mat-petg'], tags: ['bàn làm việc'], desc: 'Kẹp chữ C giữ dây trên mép bàn.' },
  { key: 'coaster', name: 'Đế lót ly viền nổi', category: 'tabletop', price: 55000, digital: 19000, owner: DESIGNER, mats: ['demo-mat-pla'], tags: ['decor'], desc: 'Đế lót ly tròn có viền chống trượt.' },
  { key: 'spacer', name: 'Đệm cách tròn M10', category: 'mechanical', price: 18000, digital: 9000, owner: DESIGNER, mats: ['demo-mat-petg'], tags: ['cơ khí'], desc: 'Vòng đệm cách dày 8 mm.' },
  { key: 'bowl', name: 'Khay đựng đồ lặt vặt', category: 'tabletop', price: 98000, digital: 29000, owner: DESIGNER, mats: ['demo-mat-pla'], tags: ['decor'], desc: 'Khay tròn để chìa khoá, ốc vít.', pending: true },
];
const productId = (p) => `demo-${p.key}`;

/* ── Đơn mẫu ──────────────────────────────────────────────────────────────── */
const ADDRESS = { fullName: BUYER.name, phone: '0900000000', email: BUYER.email, address: '1 Đường Mẫu', city: 'Hà Nội', district: 'Cầu Giấy' };
const ORDERS = [
  { n: 1, key: 'vase', qty: 2, stage: 0, note: 'Chờ admin xác nhận tiền' },
  { n: 2, key: 'gear', qty: 4, stage: 1, note: 'Đã thanh toán, chờ sản xuất' },
  { n: 3, key: 'stand', qty: 1, stage: 4, note: 'Đang in' },
  { n: 4, key: 'coaster', qty: 6, stage: 6, note: 'Đã đóng gói, xưởng nhập mã vận đơn để giao' },
  { n: 5, key: 'clip', qty: 10, stage: 7, done: true, note: 'Hoàn tất' },
  { n: 6, key: 'coaster', qty: 1, stage: 1, digital: true, note: 'Mua tệp số, tải được trong tài khoản' },
];
/** Khớp MY_ORDER_STATUS_BY_STAGE (src/backend/services/workshop/constants.ts). */
const STATUS = ['pending_payment', 'processing', 'processing', 'processing', 'printing', 'post_processing', 'packaging', 'shipping'];

const claims = (user) => `select set_config('request.jwt.claims', ${user
  ? q({ sub: user.id, role: 'authenticated' }) : "''"}, true);`;
/** Phiên admin giả lập trong transaction — lấy id admin thật, không tạo admin mới. */
const asAdmin = `select set_config('request.jwt.claims', json_build_object('sub', (select id from public.user_profiles where role='admin' order by created_at limit 1), 'role', 'authenticated')::text, true);`;

function orderSql(o, urls) {
  const p = PRODUCTS.find((x) => x.key === o.key);
  const price = o.digital ? p.digital : p.price;
  const subtotal = price * o.qty;
  const shipping = o.digital || subtotal >= 500000 ? 0 : 30000;
  const tax = Math.round(subtotal * 0.08);
  const total = subtotal + shipping + tax;
  const fee = Math.round(subtotal * 0.08) + 5000;
  const id = `demo-order-${o.n}`;
  const items = [{
    id: `demo-line-${o.n}`, productId: productId(p), type: o.digital ? 'digital' : 'physical', name: `[DEMO] ${p.name}`,
    designer: p.owner?.name ?? 'Laytr1x', designerId: p.owner?.id ?? null, image: urls[p.key] ?? '', price, quantity: o.qty,
    ...(o.digital ? { fileFormat: 'STL', licenseType: 'personal' } : { material: '[DEMO] PLA', color: 'Trắng' }),
  }];
  const order = {
    id, order_number: `#LAYTR1X-DEMO-${o.n}`, estimated_delivery: o.digital ? '' : '3–5 ngày',
    customer_email: BUYER.email, customer_name: BUYER.name, customer_phone: ADDRESS.phone,
    total_amount: total, shipping_fee: shipping, payment_method: 'VietQR Chuyển Khoản', payment_status: 'awaiting_payment',
    items, shipping_address: ADDRESS, carrier: { name: '', trackingCode: '' },
    payment: { method: 'VietQR Chuyển Khoản', paidDate: '', subtotalPhysical: o.digital ? 0 : subtotal, subtotalDigital: o.digital ? subtotal : 0, shippingFee: shipping, discount: 0, tax, vatRate: 0.08, total, isPaid: false, status: 'awaiting_payment' },
    assigned_workshop_id: o.digital ? null : PARTNER_ID, notes: `[DEMO] ${o.note}`,
  };
  const lines = [{
    product_id: productId(p), seller_type: p.owner ? 'designer' : 'platform', fulfillment: o.digital ? 'digital' : 'print',
    quantity: o.qty, unit_price: price, line_total: subtotal, workshop_id: o.digital ? null : PARTNER_ID, designer_id: p.owner?.id ?? null,
  }];
  const out = [claims(BUYER), `select * from public.create_order_atomic(${q(order)}::jsonb, ${q(lines)}::jsonb, ${q(`demo-idempotency-${o.n}`)});`, asAdmin];
  if (o.stage >= 1) {
    out.push(`select * from public.confirm_payment_atomic(${q(id)}, ${q(`demo-pay-${o.n}`)});`);
    out.push(`update public.orders set subtotal_amount=${subtotal}, vat_percent_snapshot=8, vat_amount=${tax}, platform_fee_percent_snapshot=8, platform_fixed_fee_snapshot=5000, platform_fee_amount=${fee}, workshop_payout_amount=${o.digital ? 'null' : subtotal - fee + shipping} where id=${q(id)};`);
  }
  // Trigger chỉ cho đi từng nấc một.
  for (let s = 2; s <= o.stage; s += 1) out.push(`update public.orders set status_stage_index=${s}, status=${q(STATUS[s])} where id=${q(id)};`);
  if (o.done) out.push(`update public.orders set status='completed', carrier=${q({ name: '[DEMO] Vận chuyển', trackingCode: `DEMO${o.n}0001` })} where id=${q(id)};`);
  return out.join('\n');
}

/* ── Xoá ──────────────────────────────────────────────────────────────────── */
const userIds = USERS.map((u) => q(u.id)).join(',');
const DELETE_ORDERS = `
delete from public.order_files where order_id in (select id from public.orders where id like 'demo-%' or user_id in (${userIds}));
delete from public.payment_transactions where order_id in (select id from public.orders where id like 'demo-%' or user_id in (${userIds}));
delete from public.order_refunds where order_id in (select id from public.orders where id like 'demo-%' or user_id in (${userIds}));
delete from public.order_items where order_id in (select id from public.orders where id like 'demo-%' or user_id in (${userIds}));
delete from public.orders where id like 'demo-%' or user_id in (${userIds});`;

/** Xoá tệp của tài khoản thiết kế qua Storage API (Supabase cấm xoá thẳng bảng storage). */
async function removeFiles(pass) {
  let sb;
  try { sb = await login(DESIGNER, pass); } catch { return; } // chưa có tài khoản ⇒ chưa có tệp
  for (const [bucket, root] of [['product-images', DESIGNER.id], ['cad-files', `cad/${DESIGNER.id}`]]) {
    const walk = async (dir) => {
      const { data, error } = await sb.storage.from(bucket).list(dir, { limit: 100 });
      if (error) throw new Error(`Liệt kê ${bucket}: ${error.message}`);
      const out = [];
      for (const e of data ?? []) out.push(...(e.id ? [`${dir}/${e.name}`] : await walk(`${dir}/${e.name}`)));
      return out;
    };
    const paths = await walk(root);
    if (paths.length) {
      const { error } = await sb.storage.from(bucket).remove(paths);
      if (error) throw new Error(`Xoá tệp ${bucket}: ${error.message}`);
    }
  }
}

async function removeAll(pass) {
  sql(DELETE_ORDERS);
  await removeFiles(pass);
  sql(`
delete from public.custom_design_requests where customer_id in (${userIds});
delete from public.digital_assets where product_id like 'demo-%';
delete from public.products where id like 'demo-%';
delete from public.workshop_machines where workshop_id=${q(WORKSHOP_ID)};
delete from public.workshop_materials where workshop_id=${q(WORKSHOP_ID)};
delete from public.workshop_profiles where id=${q(WORKSHOP_ID)};
delete from public.accessories where id like 'demo-%';
delete from public.materials where id like 'demo-%';
delete from public.printer_fleet where id like 'demo-%';
delete from auth.users where id in (${userIds});`);
}

/* ── Tạo ──────────────────────────────────────────────────────────────────── */
async function apply(pass) {
  await removeAll(pass);
  mkdirSync('.loop', { recursive: true });
  writeFileSync(ACCOUNTS_FILE, `Tài khoản mẫu (xoá: node scripts/demo-data.mjs --remove)\nMật khẩu chung: ${pass}\n${USERS.map((u) => `${u.name}: ${u.email}`).join('\n')}\n`, { mode: 0o600 });

  sql(`${USERS.map((u) => `
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
values ('00000000-0000-0000-0000-000000000000', ${q(u.id)}, 'authenticated', 'authenticated', ${q(u.email)}, extensions.crypt(${q(pass)}, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', ${q({ display_name: u.name, full_name: u.name, role: u.role })}, now(), now(), '', '', '', '');
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), ${q(u.id)}, ${q(u.id)}, ${q({ sub: u.id, email: u.email, email_verified: true })}, 'email', now(), now(), now());`).join('\n')}
${insert('printer_fleet', PRINTERS)}
${insert('materials', MATERIALS)}
${insert('accessories', ACCESSORIES)}
${insert('workshop_profiles', [{ id: WORKSHOP_ID, user_id: WORKSHOP.id, workshop_name: '[DEMO] Xưởng in Cầu Giấy', address: '1 Đường Mẫu, Cầu Giấy, Hà Nội', region: 'Bắc', total_machines: 2, active_machines_now: 1, verified_status: 'Verified', contact_phone: '0900000000', contact_email: WORKSHOP.email }])}
${insert('workshop_machines', PRINTERS.map((p) => ({ workshop_id: WORKSHOP_ID, name: p.name, brand: p.brand, model: p.model, technology: p.technology, bed_dimensions: p.bed_dimensions, status: 'idle', hourly_rate: p.hourly_rate })))}
${insert('workshop_materials', MATERIALS.map((m, i) => ({ workshop_id: WORKSHOP_ID, name: m.name, type: 'FDM', color: m.colors[0], current_stock_grams: [3000, 1800, 150][i], low_stock_threshold_grams: 500, price_per_kg: m.cost_per_kg, stock_status: i === 2 ? 'LowStock' : 'InStock' })))}`);

  const sb = await login(DESIGNER, pass);
  const models = buildModels();
  const files = {};
  const urls = {};
  for (const p of PRODUCTS) {
    const model = models[p.key];
    const imagePath = `${DESIGNER.id}/demo-${p.key}.png`;
    const up = await sb.storage.from('product-images').upload(imagePath, model.png, { contentType: 'image/png', upsert: true });
    if (up.error) throw new Error(`Tải ảnh ${p.key}: ${up.error.message}`);
    urls[p.key] = sb.storage.from('product-images').getPublicUrl(imagePath).data.publicUrl;
    const cadPath = `cad/${DESIGNER.id}/demo-${p.key}/${p.key}.stl`;
    const cad = await sb.storage.from('cad-files').upload(cadPath, model.stl, { contentType: 'model/stl', upsert: true });
    if (cad.error) throw new Error(`Tải STL ${p.key}: ${cad.error.message}`);
    files[p.key] = { cadPath, size: model.stl.length, dims: model.dims };
  }

  sql(`
${insert('products', PRODUCTS.map((p) => ({
    id: productId(p), sku: `DEMO-${p.key.toUpperCase()}`, name: `[DEMO] ${p.name}`, category: p.category,
    designer: p.owner?.name ?? 'Laytr1x', designer_id: p.owner?.id ?? null, seller_type: p.owner ? 'designer' : 'platform',
    price_physical: p.price, price_digital: p.digital, images: [urls[p.key]], thumbnail_url: urls[p.key],
    cad_format: 'STL', file_size_bytes: files[p.key].size, description: `${p.desc} Sản phẩm mẫu để thử giao diện.`,
    features: ['Tệp STL kín, in không cần chỉnh sửa'], specs: { dimensions: files[p.key].dims, technology: 'FDM' },
    supported_materials: p.mats.map((m) => MATERIALS.find((x) => x.id === m).name),
    colors: [{ name: 'Trắng', hex: '#f4f4f0', available: true }, { name: 'Đen', hex: '#222222', available: true }, { name: 'Cam', hex: '#f97316', available: true }],
    tags: p.tags, license_type: 'Standard', reviews_count: 0, prints_count: 0, production_readiness: 'ready_to_print',
    status: p.pending ? 'under review' : 'published',
  })))}
${insert('digital_assets', PRODUCTS.map((p) => ({ product_id: productId(p), designer_id: DESIGNER.id, storage_path: files[p.key].cadPath, file_format: 'STL', file_size_bytes: files[p.key].size, license_type: 'personal', watermark_required: false })))}
-- Tệp của sản phẩm nền tảng do admin đứng tên: máy chủ chỉ tin tệp đúng chủ sản phẩm.
update public.digital_assets set designer_id=(select id from public.user_profiles where role='admin' order by created_at limit 1)
  where product_id in (${PRODUCTS.filter((p) => !p.owner).map((p) => q(productId(p))).join(',')});
update public.designer_profiles set display_name=${q(DESIGNER.name)}, verified_status='Verified', bio='Tài khoản mẫu.' where user_id=${q(DESIGNER.id)};
${insert('custom_design_requests', [
    { id: uid(21), customer_id: BUYER.id, designer_id: DESIGNER.id, title: '[DEMO] Vỏ hộp cho mạch ESP32', client_name: BUYER.name, client_initials: 'KM', status: 'pending', budget: '500.000 đ', deadline: '7 ngày', service_type: 'custom_cad', target_specs: { material: 'PETG', email: BUYER.email }, reference_files: [], messages: [{ id: 'demo-msg-1', sender: 'client', senderName: BUYER.name, senderInitials: 'KM', time: '09:00', text: 'Mình cần hộp đựng mạch ESP32, có lỗ cổng USB và nắp vặn ốc M3.' }], unread: true },
    { id: uid(22), customer_id: BUYER.id, designer_id: null, title: '[DEMO] Móc treo tai nghe gắn bàn', client_name: BUYER.name, client_initials: 'KM', status: 'pending', budget: '200.000 đ', deadline: '10 ngày', service_type: 'custom_cad', target_specs: { material: 'PLA' }, reference_files: [], messages: [{ id: 'demo-msg-2', sender: 'client', senderName: BUYER.name, senderInitials: 'KM', time: '10:00', text: 'Kẹp được mặt bàn dày 25 mm.' }], unread: true },
  ])}`);

  sql(ORDERS.map((o) => orderSql(o, urls)).join('\n'));
}

const pass = password();
if (mode === 'apply') await apply(pass);
if (mode === 'remove') {
  await removeAll(pass);
  if (existsSync(ACCOUNTS_FILE)) unlinkSync(ACCOUNTS_FILE);
}
console.log(mode === 'remove' ? 'Đã xoá toàn bộ dữ liệu mẫu.' : [
  mode === 'apply' ? 'Đã tạo dữ liệu mẫu:' : 'KẾ HOẠCH (chưa ghi gì; thêm --apply để tạo):',
  `  ${PRODUCTS.length} sản phẩm (1 chờ duyệt) · ${MATERIALS.length} vật liệu · ${PRINTERS.length} máy in · ${ACCESSORIES.length} phụ kiện`,
  `  ${USERS.length} tài khoản · 1 xưởng đã duyệt · ${ORDERS.length} đơn · 2 yêu cầu thiết kế`,
  mode === 'apply' ? `  Đăng nhập: xem ${ACCOUNTS_FILE}` : '',
].join('\n'));
