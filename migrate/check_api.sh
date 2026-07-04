#!/usr/bin/env bash
cd /root/supabase-kodeks/supabase/docker
echo "--- ps ---"
docker compose ps --format '{{.Name}} {{.Status}}'
A=$(grep '^ANON_KEY=' .env | cut -d= -f2)
echo "--- REST ping ---"
curl -s -o /dev/null -w 'rest:%{http_code}\n' "http://localhost:8000/rest/v1/" -H "apikey: $A"
echo "--- AUTH health ---"
curl -s -o /dev/null -w 'auth:%{http_code}\n' "http://localhost:8000/auth/v1/health" -H "apikey: $A"
echo "--- storage logs (last 5) ---"
docker logs supabase-storage 2>&1 | tail -5
