# -*- coding: utf-8 -*-
# Запускается НА СЕРВЕРЕ. Строит docker/.env из .env.example + secrets, с нужными оверрайдами.
# python3 _make_env.py <docker_dir> <secrets_file>
import sys, re
docker_dir, secrets_file = sys.argv[1], sys.argv[2]
secrets = {}
for line in open(secrets_file, encoding="utf-8"):
    line = line.strip()
    if not line or "=" not in line: continue
    k, v = line.split("=", 1); secrets[k] = v

over = dict(secrets)
over["PG_META_CRYPTO_KEY"] = secrets.get("VAULT_ENC_KEY", "")
over["POOLER_TENANT_ID"] = "kodeks"
over["SUPABASE_PUBLIC_URL"] = "http://localhost:8000"
over["API_EXTERNAL_URL"] = "http://localhost:8000"
over["SITE_URL"] = "https://kodeks-crm.ru"
over["JWT_EXPIRY"] = "36000"                 # 10ч — фикс «разлогинов»
over["ENABLE_EMAIL_AUTOCONFIRM"] = "true"    # без SMTP подтверждать сразу

src = open(docker_dir + "/.env.example", encoding="utf-8").read().splitlines()
out = []
seen = set()
for line in src:
    m = re.match(r'^([A-Z0-9_]+)=', line)
    if m and m.group(1) in over:
        k = m.group(1); out.append(f"{k}={over[k]}"); seen.add(k)
    else:
        out.append(line)
# добавим то, чего не было в примере
for k, v in over.items():
    if k not in seen: out.append(f"{k}={v}")
open(docker_dir + "/.env", "w", encoding="utf-8").write("\n".join(out) + "\n")
print("written", docker_dir + "/.env", "overrides:", sorted(over.keys()))
