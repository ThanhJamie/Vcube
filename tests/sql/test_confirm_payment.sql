-- @seed confirm_seed.sql
-- DB-4: xác nhận tiền thủ công trong MỘT transaction.
\set ON_ERROR_STOP 1
select t.anon(); set role anon;
select t.expect_error(t.confirm_sql('o1'), '42501', 'anon không gọi được');
reset role; select t.login('00000000-0000-0000-0000-00000000000b'); set role authenticated;
select t.expect_error(t.confirm_sql('o1'), '42501', 'chủ đơn không tự xác nhận');
reset role; select t.login('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.expect_error(t.confirm_sql('khong-co'), '22023', 'đơn không tồn tại');
select t.expect_error($$select public.confirm_manual_payment('o1', 0, null, null, '[]', '{}')$$, '22023', 'số tiền 0');
select t.expect_error($$select public.confirm_manual_payment('o1', 210000, null, null, '[]', '{}')$$, '22023', 'thiếu dòng tiền');
select t.expect((select status = 'pending_payment' and payment_status = 'awaiting_payment' from public.orders where id = 'o1'), 'lỗi thì không đổi gì');

select t.expect((select public.confirm_manual_payment('o1', 210000, 'vietqr_manual', 'ghi chú',
  (select jsonb_agg(x) from jsonb_array_elements('[{"product_id":"p1","seller_type":"platform","fulfillment":"digital","quantity":1,"unit_price":30000,"line_total":30000},
     {"product_id":"p3","seller_type":"designer","fulfillment":"digital","quantity":1,"unit_price":50000,"line_total":50000,"designer_id":"00000000-0000-0000-0000-00000000000d"},
     {"product_id":"p1","seller_type":"platform","fulfillment":"print","quantity":1,"unit_price":100000,"line_total":100000}]') x),
  '{"subtotal_amount":180000,"designer_payout_amount":2500,"vat_amount":null}') ->> 'status') = 'confirmed', 'xác nhận');
select t.expect((select payment_status = 'paid' and status = 'processing' and status_stage_index = 1
                    and payment ->> 'status' = 'paid' and (payment ->> 'isPaid')::boolean and payment ? 'paidDate'
                    and (payment ->> 'total')::numeric = 210000
                    and subtotal_amount = 180000 and designer_payout_amount = 2500 and vat_amount is null
                    and workshop_payout_status = 'unpaid' and designer_payout_status = 'unpaid'
                   from public.orders where id = 'o1'), 'đơn đã paid + snapshot');
select t.expect((select count(*) from public.order_items where order_id = 'o1') = 3, 'đúng 3 dòng tiền, dòng rác đã bị thay');
select t.expect((select count(*) = 1 and min(transaction_id) = 'manual_o1' and min(amount) = 210000 and min(status) = 'paid'
                    and min(payload ->> 'actor_id') = '00000000-0000-0000-0000-00000000000a'
                   from public.payment_transactions where order_id = 'o1'), 'một giao dịch');
select t.expect((select array_agg(storage_path order by storage_path) from public.order_files where order_id = 'o1')
  = array['cad/00000000-0000-0000-0000-00000000000a/u/p1.stl', 'cad/00000000-0000-0000-0000-00000000000d/u/p3.stl'],
  'chỉ cấp tệp đúng chủ (không cấp tệp designer khác gắn nhầm)');

select t.ok(t.confirm_sql('o1'), 'gọi lần hai không lỗi');
select t.expect((select count(*) from public.payment_transactions where order_id = 'o1') = 1
  and (select count(*) from public.order_items where order_id = 'o1') = 3
  and (select count(*) from public.order_files where order_id = 'o1') = 2, 'lần hai không ghi thêm');

-- Đơn huỷ không xác nhận được.
reset role; select set_config('request.jwt.claims', '', false);
insert into public.orders (id, order_number, secure_access_token, status, items)
values ('o-cancel', 'o-cancel', 'sec_cancel_000000', 'cancelled', '[{"productId":"ana","price":1000,"quantity":1}]');
select t.login('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.expect_error($$select public.confirm_manual_payment('o-cancel', 1000, null, null,
  '[{"product_id":"ana","seller_type":"platform","fulfillment":"print","quantity":1,"unit_price":1000,"line_total":1000}]', '{}')$$,
  '22023', 'đơn đã huỷ');

-- Lần xác nhận cũ chết giữa chừng (đã có giao dịch paid, đơn chưa paid): hoàn tất, không thêm giao dịch.
reset role; select set_config('request.jwt.claims', '', false);
insert into public.orders (id, order_number, secure_access_token, items)
values ('o-half', 'o-half', 'sec_half_00000000', '[{"productId":"ana","price":1000,"quantity":1}]');
insert into public.payment_transactions (id, order_id, transaction_id, amount, status)
values ('pay_o-half', 'o-half', 'manual_o-half', 1000, 'paid');
select t.login('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select public.confirm_manual_payment('o-half', 1000, null, null,
  '[{"product_id":"ana","seller_type":"platform","fulfillment":"print","quantity":1,"unit_price":1000,"line_total":1000}]', '{}');
select t.expect((select payment_status from public.orders where id = 'o-half') = 'paid'
  and (select count(*) from public.payment_transactions where order_id = 'o-half') = 1, 'gỡ đơn kẹt');
