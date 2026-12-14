-- Theo sau: mã đơn dự phòng khi trùng, và xưởng chưa/không còn được duyệt không đọc đơn.
\set ON_ERROR_STOP 1
create function t.place(p_id text, p_number text, p_payment jsonb) returns table(order_id text, order_number text)
language sql as $$
  select c.order_id, c.order_number from public.create_order_atomic(
    jsonb_build_object('id', p_id, 'order_number', p_number, 'customer_email', 'x@test.local', 'total_amount', 130000,
      'shipping_fee', 30000, 'payment', p_payment,
      'items', '[{"productId":"p1","type":"physical","price":100000,"quantity":1}]'::jsonb),
    '[]'::jsonb, gen_random_uuid()::text) c
$$;
grant execute on all functions in schema t to anon, authenticated;

select t.anon(); set role anon;
select t.expect((select order_number from t.place('a1', '#LAYTR1X-000000000001', '{"total":130000}')) = '#LAYTR1X-000000000001', 'giữ mã client');
select order_number as n2 from t.place('a2', '#LAYTR1X-000000000001',
  '{"total":130000,"transferInstructions":{"amount":130000,"transferContent":"#LAYTR1X-000000000001","lines":["Ngân hàng: X","Nội dung chuyển khoản: #LAYTR1X-000000000001"]}}') \gset
select t.expect(:'n2' ~ '^#LAYTR1X-[0-9]{12}$' and :'n2' <> '#LAYTR1X-000000000001', 'mã dự phòng đúng định dạng LAYTR1X');
select t.expect((select order_number from t.place('a3', '', '{"total":130000}')) ~ '^#LAYTR1X-[0-9]{12}$', 'thiếu mã cũng đúng định dạng');
-- id trùng thì không đổi mã đơn của khách.
select t.expect((select order_number from t.place('a1', '#LAYTR1X-000000000009', '{"total":130000}')) = '#LAYTR1X-000000000009', 'chỉ đổi id');
reset role; select set_config('request.jwt.claims', '', false);
select t.expect((select payment #>> '{transferInstructions,transferContent}' = :'n2'
                    and payment #>> '{transferInstructions,lines,1}' = 'Nội dung chuyển khoản: ' || :'n2'
                    and payment #>> '{transferInstructions,lines,0}' = 'Ngân hàng: X'
                   from public.orders where id = 'a2'), 'hướng dẫn chuyển khoản theo mã mới');

-- Xưởng phải Verified mới đọc được đơn được giao (đơn chứa liên hệ khách).
update public.orders set assigned_workshop_id = 'wp1' where id = 'a1';
update public.orders set assigned_workshop_id = 'wp2' where id = 'a2';
update public.orders set assigned_workshop_id = 'wp3' where id = 'a3';
select t.login('00000000-0000-0000-0000-00000000000f'); set role authenticated;
select t.expect((select array_agg(id) from public.orders) = array['a1'], 'xưởng Verified đọc đơn của mình');
reset role; select t.login('00000000-0000-0000-0000-000000000011'); set role authenticated;
select t.expect(t.count('select 1 from public.orders') = 0, 'xưởng Suspended không đọc');
reset role; select set_config('request.jwt.claims', '', false);
alter table public.workshop_profiles disable trigger user;
update public.workshop_profiles set verified_status = 'Pending' where partner_id = 'wp2';
alter table public.workshop_profiles enable trigger user;
select t.login('00000000-0000-0000-0000-000000000010'); set role authenticated;
select t.expect(t.count('select 1 from public.orders') = 0, 'xưởng Pending không đọc');
