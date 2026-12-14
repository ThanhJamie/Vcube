-- UP-1: bucket `print-files`, quyền theo vai và xác minh phía máy chủ.
\set ON_ERROR_STOP 1
\set buyer    '00000000-0000-0000-0000-00000000000b'
\set stranger '00000000-0000-0000-0000-00000000000c'
\set own  'print/00000000-0000-0000-0000-00000000000b/draft-1/11111111-1111-1111-1111-111111111111.stl'
\set free 'print/00000000-0000-0000-0000-00000000000b/draft-2/22222222-2222-2222-2222-222222222222.3mf'
\set theirs 'print/00000000-0000-0000-0000-00000000000c/draft-1/33333333-3333-3333-3333-333333333333.stl'

select t.expect((select public = false and file_size_limit = 52428800 from storage.buckets where id = 'print-files'),
                'bucket private, tối đa 50 MB');

-- upload ----------------------------------------------------------------------
select t.anon(); set role anon;
select t.expect_error(format($$insert into storage.objects(bucket_id,name) values ('print-files', %L)$$, :'own'), '42501', 'anon không upload');
reset role; select t.login(:'buyer'); set role authenticated;
select t.expect_error(format($$insert into storage.objects(bucket_id,name) values ('print-files', %L)$$, :'theirs'), '42501', 'không upload vào thư mục người khác');
select t.expect_error(format($$insert into storage.objects(bucket_id,name) values ('print-files', 'print/%s/d/x.exe')$$, :'buyer'), '42501', 'đuôi lạ');
select t.expect_error(format($$insert into storage.objects(bucket_id,name) values ('print-files', 'print/%s/x.stl')$$, :'buyer'), '42501', 'thiếu draft_id');
select t.expect_error(format($$insert into storage.objects(bucket_id,name) values ('print-files', 'print/%s/d/e/x.stl')$$, :'buyer'), '42501', 'thừa cấp thư mục');
select t.expect_error(format($$insert into storage.objects(bucket_id,name) values ('print-files', 'other/%s/d/x.stl')$$, :'buyer'), '42501', 'sai tiền tố');
select t.ok(format($$insert into storage.objects(bucket_id,name) values ('print-files', %L)$$, :'own'), 'upload tệp của mình');
select t.ok(format($$insert into storage.objects(bucket_id,name) values ('print-files', %L)$$, :'free'), 'upload tệp thứ hai');
select t.ok(format($$insert into storage.objects(bucket_id,name) values ('print-files', 'print/%s/d3/a.%s')$$, :'buyer', ext), 'đuôi ' || ext)
  from unnest(array['step','stp','obj','zip','STL']) ext;
reset role; select t.login(:'stranger'); set role authenticated;
select t.ok(format($$insert into storage.objects(bucket_id,name) values ('print-files', %L)$$, :'theirs'), 'người lạ upload tệp của họ');

-- đọc / ghi đè ----------------------------------------------------------------
select t.expect(t.count(format($$select 1 from storage.objects where name = %L$$, :'own')) = 0, 'người lạ không đọc');
reset role; select t.anon(); set role anon;
select t.expect(t.count($$select 1 from storage.objects where bucket_id = 'print-files'$$) = 0, 'anon không đọc gì');
reset role; select t.login('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.expect(t.count($$select 1 from storage.objects where bucket_id = 'print-files'$$) = 8, 'admin đọc tất cả');
reset role; select t.login(:'buyer'); set role authenticated;
select t.expect(t.count($$select 1 from storage.objects where bucket_id = 'print-files'$$) = 7, 'chủ đọc đúng tệp của mình');
select t.expect(t.affected(format($$update storage.objects set name = name || 'x' where name = %L$$, :'own')) = 0, 'không có quyền ghi đè/đổi tên');

-- đơn tham chiếu tệp ------------------------------------------------------------
reset role; select set_config('request.jwt.claims', '', false);
insert into public.orders (id, order_number, user_id, secure_access_token, customer_email, total_amount, assigned_workshop_id, items)
select v.id, v.id, v.uid::uuid, 'sec_' || md5(v.id), 'x@test.local', 100000, v.wp,
       jsonb_build_array(jsonb_build_object('id', 'l1', 'productId', 'ana-1', 'type', 'physical', 'price', 100000, 'quantity', 1,
         'printFile', jsonb_build_object('source', 'custom_upload', 'path', v.path, 'name', 'a.stl')))
  from (values
    ('o-own',     :'buyer',    'wp1', :'own'),
    ('o-steal',   :'stranger', 'wp2', :'own'),      -- trỏ sang tệp của người khác
    ('o-ghost',   :'buyer',    'wp1', 'print/00000000-0000-0000-0000-00000000000b/draft-9/khong-co.stl'),
    ('o-guest',   null,        'wp1', :'free')
  ) as v(id, uid, wp, path);

select t.login('00000000-0000-0000-0000-00000000000f'); set role authenticated;
select t.expect(t.count($$select 1 from storage.objects where bucket_id = 'print-files'$$) = 0, 'đơn chưa trả tiền: xưởng không đọc');
reset role; select set_config('request.jwt.claims', '', false);
update public.orders set payment_status = 'paid';

select t.login('00000000-0000-0000-0000-00000000000f'); set role authenticated;
select t.expect((select array_agg(name) from storage.objects where bucket_id = 'print-files') = array[:'own'], 'xưởng được giao chỉ đọc đúng tệp của đơn');
reset role; select t.login('00000000-0000-0000-0000-000000000010'); set role authenticated;
select t.expect(t.count($$select 1 from storage.objects where bucket_id = 'print-files'$$) = 0, 'đơn trỏ sang tệp người khác không mở quyền');
reset role; select t.login('00000000-0000-0000-0000-000000000011'); set role authenticated;
select t.expect(t.count($$select 1 from storage.objects where bucket_id = 'print-files'$$) = 0, 'xưởng tạm ngưng không đọc');

-- fn_order_print_files ----------------------------------------------------------
reset role; select t.login('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.expect((select array_agg(order_id || ' ' || coalesce(product_id, '-') || ' ' || storage_path)
                   from public.fn_order_print_files(array['o-own','o-steal','o-ghost','o-guest']))
                = array['o-own - ' || :'own'],
                'chỉ dòng có object thật dưới tiền tố của CHỦ ĐƠN được xác minh (product_id null)');
reset role; select t.login('00000000-0000-0000-0000-00000000000f'); set role authenticated;
select t.expect(t.count($$select 1 from public.fn_order_print_files(array['o-own'])$$) = 1, 'xưởng được giao xác minh được');
reset role; select t.login('00000000-0000-0000-0000-000000000010'); set role authenticated;
select t.expect(t.count($$select 1 from public.fn_order_print_files(array['o-own'])$$) = 0, 'xưởng khác không');
reset role; select t.login(:'buyer'); set role authenticated;
select t.expect(t.count($$select 1 from public.fn_order_print_files(array['o-own'])$$) = 0, 'khách không gọi ra gì');

-- xoá -------------------------------------------------------------------------
select t.expect(t.affected(format($$delete from storage.objects where name = %L$$, :'own')) = 0, 'không xoá tệp của đơn đang chạy');
select t.expect(t.affected(format($$delete from storage.objects where name = %L$$, :'free')) = 1, 'tệp không đơn nào của mình tham chiếu thì xoá được');

reset role; select set_config('request.jwt.claims', '', false);
update public.orders set status = 'completed' where id = 'o-own';
select t.login('00000000-0000-0000-0000-00000000000f'); set role authenticated;
select t.expect(t.count($$select 1 from storage.objects where bucket_id = 'print-files'$$) = 1, 'đơn đã xong (đã trả, không huỷ): xưởng vẫn đọc');
reset role; select set_config('request.jwt.claims', '', false);
update public.orders set status = 'cancelled' where id = 'o-own';
select t.login('00000000-0000-0000-0000-00000000000f'); set role authenticated;
select t.expect(t.count($$select 1 from storage.objects where bucket_id = 'print-files'$$) = 0, 'đơn huỷ: xưởng không đọc');
reset role; select t.login(:'buyer'); set role authenticated;
select t.expect(t.affected(format($$delete from storage.objects where name = %L$$, :'own')) = 1, 'đơn đã huỷ: chủ xoá được');

-- catalog không đổi hành vi ------------------------------------------------------
reset role; select set_config('request.jwt.claims', '', false);
insert into storage.objects (bucket_id, name) values ('cad-files', 'cad/00000000-0000-0000-0000-00000000000a/u/p1.stl');
insert into public.digital_assets (product_id, designer_id, storage_path)
values ('p1', '00000000-0000-0000-0000-00000000000a', 'cad/00000000-0000-0000-0000-00000000000a/u/p1.stl');
insert into public.orders (id, order_number, user_id, secure_access_token, customer_email, total_amount, assigned_workshop_id, items)
values ('o-cat', 'o-cat', :'buyer', 'sec_catalog_000000', 'x@test.local', 130000, 'wp1',
        '[{"productId":"p1","type":"physical","price":100000,"quantity":1}]');
update public.orders set payment_status = 'paid' where id = 'o-cat';
select t.login('00000000-0000-0000-0000-00000000000f'); set role authenticated;
select t.expect((select product_id from public.fn_order_print_files(array['o-cat'])) = 'p1', 'dòng catalog vẫn trả product_id');
select t.expect(t.count($$select 1 from storage.objects where bucket_id = 'cad-files'$$) = 1, 'xưởng vẫn đọc tệp catalog của đơn');
