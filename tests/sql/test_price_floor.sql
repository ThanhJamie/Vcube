-- DB-3 (C-01): server từ chối đơn khai giá dưới sàn. Cấu hình trong fixtures.sql:
--   p1 price_physical 100000 / digital 30000; p2 chỉ bán tệp (digital 40000); p3 200000.
--   chiết khấu số lượng tối đa 30%, economy 10%, khắc 50000, logo 80000,
--   ship 30000, ngưỡng miễn phí cấu hình 500000 (client dùng mặc định 300000 khi chưa tải được).
\set ON_ERROR_STOP 1

-- Một đơn như CheckoutView gửi: total = hàng + ship (+ VAT), payment.total = total_amount.
create function t.line(p_product text, p_price numeric, p_qty int default 1, p_type text default 'physical')
returns jsonb language sql as $$
  select jsonb_build_object('id', 'cart-1', 'productId', p_product, 'type', p_type, 'price', p_price, 'quantity', p_qty)
$$;
create function t.order_sql(p_items jsonb, p_total numeric, p_ship numeric default 0, p_payment jsonb default '{}')
returns text language plpgsql as $$
begin
  return format(
    'select * from public.create_order_atomic(%L::jsonb, ''[]''::jsonb, %L)',
    jsonb_build_object('customer_email', 'x@test.local', 'total_amount', p_total, 'shipping_fee', p_ship,
      'items', p_items,
      'payment', jsonb_build_object('total', p_total, 'shippingFee', p_ship, 'discount', 0) || p_payment),
    gen_random_uuid()::text);
end $$;
create function t.accept(p_items jsonb, p_total numeric, p_ship numeric, p_label text, p_payment jsonb default '{}')
returns void language plpgsql as $$
begin perform t.ok(t.order_sql(p_items, p_total, p_ship, p_payment), p_label); end $$;
create function t.reject(p_items jsonb, p_total numeric, p_ship numeric, p_label text, p_payment jsonb default '{}')
returns void language plpgsql as $$
begin perform t.expect_error(t.order_sql(p_items, p_total, p_ship, p_payment), '22023', p_label); end $$;
grant execute on all functions in schema t to anon, authenticated;

select t.anon(); set role anon;

-- Đơn hợp lệ từ UI hiện tại ------------------------------------------------------
-- PDP / QuickView: giá niêm yết, có VAT 8% và không VAT.
select t.accept(jsonb_build_array(t.line('p1', 100000)), 140400, 30000, 'PDP 1 cái + ship + VAT');
select t.accept(jsonb_build_array(t.line('p1', 100000)), 130000, 30000, 'PDP 1 cái, VAT chưa cấu hình');
-- PDP khắc chữ + 50 cái: round((100000+50000)*0.7).
select t.accept(jsonb_build_array(t.line('p1', 105000, 50)), 5670000, 0, 'PDP khắc + chiết khấu số lượng');
-- Giảm số lượng trong giỏ sau khi đã nhận giá sỉ (giá dòng giữ nguyên).
select t.accept(jsonb_build_array(t.line('p1', 70000, 1)), 105600, 30000, 'giá sỉ, số lượng sửa trong giỏ');
-- Personalize: economy + 50+ = đúng sàn round(100000*0.7*0.9).
select t.accept(jsonb_build_array(t.line('p1', 63000, 50)), 3402000, 0, 'Personalize economy + 50 cái (đúng sàn)');
-- Personalize: express + logo + khắc.
select t.accept(jsonb_build_array(t.line('p1', 299000, 1)), 355320, 30000, 'Personalize express + logo + khắc');
-- Báo giá tệp tải lên: không có sản phẩm ⇒ không có sàn theo dòng.
select t.accept(jsonb_build_array(t.line('ana-1765000000000', 45000, 2)), 129600, 30000, 'báo giá tệp tải lên');
-- Tệp số: không ship.
select t.accept(jsonb_build_array(t.line('p1', 30000, 1, 'digital')), 32400, 0, 'tệp số');
select t.accept(jsonb_build_array(t.line('p2', 40000, 1, 'digital')), 40000, 0, 'tệp số của sản phẩm không bán in');
-- Trộn in + tệp số + báo giá.
select t.accept(jsonb_build_array(t.line('p1', 100000), t.line('p1', 30000, 1, 'digital'), t.line('ana-2', 45000)),
                221400, 30000, 'đơn trộn');
-- Miễn phí ship: theo ngưỡng mặc định 300000 của client (cấu hình là 500000) và theo cấu hình.
select t.accept(jsonb_build_array(t.line('p1', 100000, 3)), 324000, 0, 'freeship theo ngưỡng mặc định');
select t.accept(jsonb_build_array(t.line('p1', 100000, 3)), 356400, 30000, 'client theo ngưỡng 500000 vẫn thu ship');
-- Sai số làm tròn 1đ.
select t.accept(jsonb_build_array(t.line('p1', 62999, 50)), 3149950, 0, 'lệch làm tròn 1đ');
-- Khách đã đăng nhập đi đường insert thẳng (VITE_ATOMIC_ORDER=false).
reset role; select t.login('00000000-0000-0000-0000-00000000000b'); set role authenticated;
select t.ok($$insert into public.orders (id, order_number, user_id, secure_access_token, customer_email, total_amount, shipping_fee, payment_status, items, payment)
  values ('legacy-ok', 'L1', '00000000-0000-0000-0000-00000000000b', 'sec_legacy_00000', 'x@test.local', 130000, 30000, 'awaiting_payment',
          '[{"productId":"p1","type":"physical","price":100000,"quantity":1}]', '{"total":130000,"shippingFee":30000}')$$,
  'đường ghi cũ');

-- Đơn bị từ chối ------------------------------------------------------------------
reset role; select t.anon(); set role anon;
select t.reject(jsonb_build_array(t.line('p1', 1)), 30001, 30000, 'đơn giá 1đ');
select t.reject(jsonb_build_array(t.line('p1', 62998, 50)), 3149900, 0, 'dưới sàn 2đ');
select t.reject(jsonb_build_array(t.line('p1', 100000)), 1, 30000, 'total 1đ với giá dòng đúng');
select t.reject(jsonb_build_array(t.line('p1', 100000)), 100000, 0, 'bỏ ship khi dưới ngưỡng');
select t.reject(jsonb_build_array(t.line('p1', 100000)), 130000, 30000, 'payment.total 1đ', '{"total":1}');
select t.reject(jsonb_build_array(t.line('p1', 100000)), 130000, 30000, 'số tiền chuyển khoản 1đ', '{"transferInstructions":{"amount":1}}');
select t.reject(jsonb_build_array(t.line('p1', 100000)), 130000, 30000, 'discount âm', '{"discount":-1}');
select t.reject(jsonb_build_array(t.line('p1', 100000)), 100000, 30000, 'discount tự khai (chưa có khuyến mãi)', '{"discount":30000}');
select t.reject(jsonb_build_array(t.line('p1', 100000)), 130000, -30000, 'ship âm');
select t.reject(jsonb_build_array(t.line('p1', 100000)), 130000, 30000, 'payment.shippingFee âm', '{"shippingFee":-1}');
select t.reject(jsonb_build_array(t.line('p1', 100000), t.line('ana-1', -90000)), 130000, 30000, 'dòng giá âm');
select t.reject(jsonb_build_array(t.line('p1', 100000, 0)), 130000, 30000, 'số lượng 0');
select t.reject(jsonb_build_array(t.line('p1', 100000, -1), t.line('p1', 100000, 2)), 130000, 30000, 'số lượng âm');
select t.reject(jsonb_build_array(jsonb_build_object('productId', 'p1', 'price', 100000)), 130000, 30000, 'thiếu số lượng');
select t.reject('[]'::jsonb, 1, 0, 'đơn không có dòng nào');
select t.reject('["x"]'::jsonb, 1, 0, 'dòng không phải object');
select t.reject(jsonb_build_array(t.line('p2', 1)), 30001, 30000, 'đặt in sản phẩm không bán in');
select t.reject(jsonb_build_array(t.line('p1', 1, 1, 'digital')), 1, 0, 'tệp số 1đ');
-- Dòng số thiếu sản phẩm đứng trước không được che dòng số sau.
select t.reject(jsonb_build_array(t.line('ghost', 1, 1, 'digital'), t.line('p1', 1, 1, 'digital')), 2, 0, 'né kiểm bằng dòng ma');
select t.expect_error($$insert into public.orders (id, order_number, secure_access_token, customer_email, total_amount, items)
  values ('direct-1d', 'D1', 'sec_direct_000000', 'x@test.local', 1,
          '[{"productId":"p1","type":"physical","price":1,"quantity":1}]')$$, '22023', 'insert thẳng cũng bị chặn');

-- Admin / service key / SQL trực tiếp không bị ràng buộc; cập nhật trạng thái không kiểm lại giá.
reset role; select t.login('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.accept(jsonb_build_array(t.line('p1', 1)), 1, 0, 'admin tạo đơn giá tay');
reset role; select set_config('request.jwt.claims', '{"role":"service_role"}', false); set role service_role;
select t.ok($$insert into public.orders (id, order_number, secure_access_token, customer_email, total_amount, items)
  values ('svc', 'S1', 'sec_service_00000', 'x@test.local', 1, '[{"productId":"p1","price":1,"quantity":1}]')$$, 'service_role');
reset role; select set_config('request.jwt.claims', '', false);
update public.products set price_physical = 900000 where id = 'p1';
select t.login('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.ok($$update public.orders set status = 'processing', items = items where id = 'legacy-ok'$$, 'đổi giá niêm yết không làm kẹt đơn cũ');
reset role; select set_config('request.jwt.claims', '', false);
update public.products set price_physical = 100000 where id = 'p1';

-- Chưa cấu hình công thức giá ⇒ không có chiết khấu nào hợp lệ.
delete from public.pricing_configs;
delete from public.site_content;
select t.anon(); set role anon;
select t.accept(jsonb_build_array(t.line('p1', 100000)), 130000, 30000, 'không cấu hình: giá niêm yết');
select t.reject(jsonb_build_array(t.line('p1', 70000)), 100000, 30000, 'không cấu hình: không có chiết khấu');
