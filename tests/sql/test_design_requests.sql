-- Khách không giả được báo giá / trạng thái; designer không giả được lời khách.
\set ON_ERROR_STOP 1
create schema if not exists t;
create function t.msg(p_sender text, p_text text) returns jsonb language sql as
  $$ select jsonb_build_object('id', gen_random_uuid()::text, 'sender', p_sender, 'text', p_text) $$;
grant execute on function t.msg(text, text) to authenticated;
create function t.denied(p_sql text, p_label text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'KHÔNG bị chặn: %', p_label;
exception when insufficient_privilege then null;
end $$;
grant execute on function t.denied(text, text) to authenticated;

-- Khách = ...0001, designer = ...0002.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'kh@test.local'),
  ('00000000-0000-0000-0000-0000000000d1', 'tk@test.local') on conflict do nothing;
insert into public.user_profiles (id, email) select id, email from auth.users on conflict (id) do nothing;
alter table public.user_profiles disable trigger user;
update public.user_profiles set role = 'designer' where id = '00000000-0000-0000-0000-0000000000d1';
alter table public.user_profiles enable trigger user;

select t.login('00000000-0000-0000-0000-0000000000c1'); set role authenticated;
insert into public.custom_design_requests (id, customer_id, title, messages)
  values ('r1', auth.uid(), 'Vỏ hộp', jsonb_build_array(t.msg('client', 'xin chào')));
select t.denied($q$insert into public.custom_design_requests (id, customer_id, status) values ('r2', auth.uid(), 'quoted')$q$, 'tạo yêu cầu đã báo giá');
select t.denied($q$insert into public.custom_design_requests (id, customer_id, messages) values ('r3', auth.uid(), jsonb_build_array(t.msg('designer', 'giả')))$q$, 'tạo tin giả designer');
select t.denied($q$update public.custom_design_requests set status = 'completed' where id = 'r1'$q$, 'khách đổi trạng thái');
select t.denied($q$update public.custom_design_requests set designer_id = auth.uid() where id = 'r1'$q$, 'khách tự gán designer');
select t.denied($q$update public.custom_design_requests set budget = '1' where id = 'r1'$q$, 'khách sửa ngân sách');
select t.denied($q$update public.custom_design_requests set messages = messages || t.msg('designer', 'giả') where id = 'r1'$q$, 'khách giả tin designer');
select t.denied($q$update public.custom_design_requests set messages = messages || (t.msg('client', 'x') || '{"quote":{"amount":1}}') where id = 'r1'$q$, 'khách giả báo giá');
select t.denied($q$update public.custom_design_requests set messages = '[]' where id = 'r1'$q$, 'khách xoá lịch sử');
update public.custom_design_requests set messages = messages || t.msg('client', 'thêm'), unread = true where id = 'r1';

reset role; select t.login('00000000-0000-0000-0000-0000000000d1'); set role authenticated;
select t.expect(public.claim_design_request('r1') = 'r1', 'designer nhận việc được');
select t.denied($q$update public.custom_design_requests set messages = messages || t.msg('client', 'giả') where id = 'r1'$q$, 'designer giả lời khách');
select t.denied($q$update public.custom_design_requests set messages = jsonb_build_array(t.msg('designer', 'đè')) where id = 'r1'$q$, 'designer viết đè lịch sử');
select t.denied($q$update public.custom_design_requests set customer_id = auth.uid() where id = 'r1'$q$, 'designer đổi chủ');
update public.custom_design_requests
   set status = 'quoted', messages = messages || (t.msg('designer', 'báo giá') || '{"quote":{"amount":500000}}') where id = 'r1';
select t.expect((select jsonb_array_length(messages) = 3 and status = 'quoted' from public.custom_design_requests where id = 'r1'), 'designer báo giá được');

reset role; select t.login('00000000-0000-0000-0000-0000000000c1'); set role authenticated;
update public.custom_design_requests set messages = messages || t.msg('client', 'đồng ý') where id = 'r1';
select t.expect((select jsonb_array_length(messages) = 4 from public.custom_design_requests where id = 'r1'), 'khách trả lời được');
reset role; select set_config('request.jwt.claims', '', false);
