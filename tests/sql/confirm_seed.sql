-- Đơn chờ xác nhận tiền + tệp số (dùng chung cho test_confirm_payment.sql và concurrency_confirm.sh).
insert into public.digital_assets (product_id, designer_id, storage_path) values
 ('p1', '00000000-0000-0000-0000-00000000000a', 'cad/00000000-0000-0000-0000-00000000000a/u/p1.stl'),
 -- tệp của designer 2 gắn nhầm vào sản phẩm của designer 1: KHÔNG được cấp
 ('p3', '00000000-0000-0000-0000-00000000000e', 'cad/00000000-0000-0000-0000-00000000000e/u/evil.stl'),
 ('p3', '00000000-0000-0000-0000-00000000000d', 'cad/00000000-0000-0000-0000-00000000000d/u/p3.stl');
insert into public.orders (id, order_number, user_id, secure_access_token, customer_email, total_amount, payment_status, items, payment)
values ('o1', 'o1', '00000000-0000-0000-0000-00000000000b', 'sec_confirm_000000', 'x@test.local', 210000, 'awaiting_payment',
  '[{"id":"p1","productId":"p1","type":"digital","price":30000,"quantity":1},
    {"id":"p3","productId":"p3","type":"digital","price":50000,"quantity":1},
    {"id":"cart-1","productId":"p1","type":"physical","price":100000,"quantity":1}]',
  '{"total":210000,"status":"awaiting_payment","isPaid":false}');
-- Dòng tiền rác do client gửi kèm lúc tạo đơn: xác nhận phải thay, không cộng dồn.
insert into public.order_items (order_id, product_id, seller_type, fulfillment, quantity, unit_price, line_total, designer_payout_amount)
values ('o1', 'p1', 'designer', 'print', 1, 1, 1, 999999);

create function t.confirm_sql(p_order text) returns text language sql as $$
  select format($q$select public.confirm_manual_payment(%L, 210000, 'vietqr_manual', 'ghi chú', %L::jsonb, %L::jsonb)$q$,
    p_order,
    '[{"product_id":"p1","seller_type":"platform","fulfillment":"digital","quantity":1,"unit_price":30000,"line_total":30000},
      {"product_id":"p3","seller_type":"designer","fulfillment":"digital","quantity":1,"unit_price":50000,"line_total":50000,"designer_id":"00000000-0000-0000-0000-00000000000d","designer_payout_amount":2500},
      {"product_id":"p1","seller_type":"platform","fulfillment":"print","quantity":1,"unit_price":100000,"line_total":100000,"workshop_commission_percent_snapshot":null}]',
    '{"subtotal_amount":180000,"vat_percent_snapshot":null,"vat_amount":null,"platform_fee_amount":null,"designer_payout_amount":2500}')
$$;
grant execute on all functions in schema t to anon, authenticated;
