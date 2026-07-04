// Пересоздание пользователей в НОВОМ self-hosted Supabase через GoTrue Admin API.
// Берёт id/email/full_name из export/data/profiles.json и создаёт auth.users с ТЕМИ ЖЕ
// UUID (чтобы все FK в данных сошлись). Пароли — новые (хэши из старого Supabase недоступны).
//
//   NEW_SUPABASE_URL=http://localhost:8000 \
//   SERVICE_ROLE_KEY=<service_role нового проекта> \
//   DEFAULT_PASSWORD=Kodeks2026! \
//   node migrate/create-users.mjs
//
// Пароли можно задать индивидуально файлом migrate/passwords.json: { "<email>": "<pass>" }.
// Итоговый список логин/пароль пишется в migrate/credentials.csv для передачи клиенту.
//
// ВАЖНО: триггер on_auth_user_created при создании юзера сам вставит строку в profiles
// (и, возможно, user_roles). Точные значения потом перезатрёт import.mjs (UPSERT).
// Перед import.mjs рекомендуется очистить хвосты: truncate public.profiles, public.user_roles;
// (при session_replication_role=replica это безопасно), затем импортировать заново.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, "..", "export", "data");

const URL = process.env.NEW_SUPABASE_URL;
const SERVICE = process.env.SERVICE_ROLE_KEY;
const DEFAULT_PASSWORD = process.env.DEFAULT_PASSWORD || "Kodeks2026!";
if (!URL || !SERVICE) { console.error("Нужны NEW_SUPABASE_URL и SERVICE_ROLE_KEY"); process.exit(1); }

const profiles = JSON.parse(readFileSync(join(DATA, "profiles.json"), "utf8"));
let passwords = {};
const pf = join(__dirname, "passwords.json");
if (existsSync(pf)) passwords = JSON.parse(readFileSync(pf, "utf8"));

async function createUser(p) {
  const email = p.email;
  if (!email) return { email: null, status: "skip: нет email", id: p.id };
  const password = passwords[email] || DEFAULT_PASSWORD;
  const body = {
    id: p.id,                 // тот же UUID, что в profiles
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: p.full_name || null },
  };
  const r = await fetch(`${URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    // если юзер уже существует — обновим пароль
    if (r.status === 422 || /already/i.test(JSON.stringify(j))) {
      await fetch(`${URL}/auth/v1/admin/users/${p.id}`, {
        method: "PUT",
        headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" },
        body: JSON.stringify({ password, email_confirm: true }),
      });
      return { email, password, status: "updated" };
    }
    return { email, password, status: `ERR ${r.status}: ${JSON.stringify(j).slice(0, 160)}` };
  }
  return { email, password, status: "created" };
}

async function main() {
  const rows = [];
  for (const p of profiles) {
    const res = await createUser(p);
    console.log(`${res.status.padEnd(10)} ${res.email}`);
    rows.push(res);
  }
  const csv = "email,password,status\n" +
    rows.map((r) => `${r.email || ""},${r.password || ""},${r.status}`).join("\n") + "\n";
  writeFileSync(join(__dirname, "credentials.csv"), csv, "utf8");
  console.log(`\nГотово. Логины/пароли -> migrate/credentials.csv (${rows.length})`);
}
main().catch((e) => { console.error(e); process.exit(1); });
