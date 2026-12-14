#!/usr/bin/env bash
# Chạy test SQL trên Postgres dùng-một-lần (Docker). KHÔNG chạm Supabase thật.
#   bash tests/sql/run.sh            # mọi tests/sql/test_*.sql (+ concurrency_*.sh)
#   bash tests/sql/run.sh print      # chỉ file có chữ "print"
# Cần Docker + image postgres:15-alpine. Container do script tạo và tự xoá khi thoát.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
filter="${1:-}"
export PG_CONTAINER="laytr1x-sqltest-$$"
docker run -d --rm --name "$PG_CONTAINER" -e POSTGRES_PASSWORD=x postgres:15-alpine >/dev/null
trap 'docker rm -f "$PG_CONTAINER" >/dev/null' EXIT
# Chờ server thật (TCP), không phải server tạm lúc initdb.
until docker exec "$PG_CONTAINER" pg_isready -q -h 127.0.0.1 -U postgres; do sleep 0.3; done

run() { docker exec -i "$PG_CONTAINER" psql -q -At -U postgres -v ON_ERROR_STOP=1 -d "$@"; }

docker exec "$PG_CONTAINER" createdb -U postgres template_chain
run template_chain < "$here/supabase-stubs.sql" >/dev/null 2>&1
for f in "$repo"/supabase/migrations/*.sql; do
  case "$f" in *drop_designer_bank*) continue ;; esac   # cổng H — chưa áp
  run template_chain < "$f" >/dev/null 2>&1 || { echo "MIGRATION FAIL: $(basename "$f")"; run template_chain < "$f"; exit 1; }
done
# Chạy lại file cuối: chuỗi phải idempotent.
run template_chain < "$repo/supabase/migrations/20261114_w21_containment.sql" >/dev/null 2>&1 || { echo "RERUN FAIL: 20261114"; exit 1; }
run template_chain < "$here/fixtures.sql" >/dev/null

fail=0; i=0
for f in "$here"/test_*.sql "$here"/concurrency_*.sh; do
  [ -e "$f" ] || continue
  [[ "$(basename "$f")" == *"$filter"* ]] || continue
  i=$((i + 1)); db="case$i"
  docker exec "$PG_CONTAINER" createdb -U postgres -T template_chain "$db"
  if [[ "$f" == *.sh ]]; then out=$(PG_DB="$db" bash "$f" 2>&1) && ok=1 || ok=0
  else
    # `-- @seed <file>` ở dòng đầu: nạp file đó trước (psql đọc stdin nên không dùng \ir được).
    seed=$(sed -n '1s/^-- @seed //p' "$f")
    out=$({ [ -z "$seed" ] || cat "$here/$seed"; cat "$f"; } | run "$db" 2>&1) && ok=1 || ok=0
  fi
  if [ "$ok" = 1 ]; then echo "PASS $(basename "$f")"; else echo "FAIL $(basename "$f")"; echo "$out" | grep -v '^NOTICE' | grep -v '^$' | head -15; fail=1; fi
done
[ "$i" -gt 0 ] || { echo "Không có test nào khớp '$filter'"; exit 1; }
exit $fail
