#!/usr/bin/env bash
# DB-4: hai admin bấm xác nhận cùng lúc ⇒ một giao dịch, không nhân đôi order_items.
# run.sh gọi với PG_CONTAINER + PG_DB (DB đã có chuỗi migration + fixtures).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
q() { docker exec -i "$PG_CONTAINER" psql -q -At -U postgres -v ON_ERROR_STOP=1 -d "$PG_DB" "$@"; }
q < "$here/confirm_seed.sql" >/dev/null

call="select t.login('00000000-0000-0000-0000-00000000000a'); set role authenticated;"
body=$(q -c "select t.confirm_sql('o1')")
# Phiên 1 giữ transaction mở 3 giây sau khi xác nhận.
first=$(mktemp); second=$(mktemp); trap 'rm -f "$first" "$second"' EXIT
printf '%s\nbegin;\n%s;\nselect pg_sleep(3);\ncommit;\n' "$call" "$body" | q >"$first" 2>&1 &
# Chờ phiên 1 thật sự đang ngủ trong transaction rồi mới mở phiên 2.
for i in $(seq 1 50); do
  [ "$(q -c "select count(*) from pg_stat_activity where wait_event = 'PgSleep'")" = "1" ] && break
  [ "$i" = 50 ] && { echo "phiên 1 không chạy được:"; cat "$first"; exit 1; }
  sleep 0.1
done
printf '%s\n%s;\n' "$call" "$body" | q >"$second" 2>&1
wait
grep -q '"confirmed"' "$first" || { echo "phiên 1:"; cat "$first"; exit 1; }
grep -q 'already_confirmed' "$second" || { echo "phiên 2:"; cat "$second"; exit 1; }
got=$(q -c "select (select count(*) from public.payment_transactions where order_id='o1') || ' ' ||
                   (select count(*) from public.order_items where order_id='o1') || ' ' ||
                   (select count(*) from public.order_files where order_id='o1')")
[ "$got" = "1 3 2" ] || { echo "giao dịch/dòng/tệp = $got (mong 1 3 2)"; exit 1; }
