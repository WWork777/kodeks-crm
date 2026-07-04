#!/usr/bin/env bash
# Накат схемы init.sql в supabase-db. ON_ERROR_STOP=1 — остановка на первой ошибке.
set -o pipefail
cd /root/supabase-kodeks
echo "=== applying init.sql ==="
docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U postgres -d postgres < init.sql 2>&1 | tail -40
rc=${PIPESTATUS[0]}
echo "=== psql exit: $rc ==="
echo "=== public tables count ==="
docker exec -i supabase-db psql -U postgres -d postgres -tc "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE';"
exit $rc
