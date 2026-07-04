// Импорт выгруженных JSON (export/data/*.json) в self-hosted Supabase Postgres.
// ЗАПУСКАТЬ НА VPS, когда self-hosted Supabase уже поднят и init.sql накатан,
// и УЖЕ созданы пользователи в auth.users (см. create-users.mjs) — иначе FK повиснут.
//
//   npm i pg
//   DATABASE_URL=postgresql://postgres:PASS@localhost:5432/postgres node migrate/import.mjs
//
// Использует session_replication_role=replica: на время загрузки отключает триггеры
// и проверки FK, поэтому порядок таблиц не важен и updated_at-триггеры не мешают.
// UPSERT по первичному ключу (id, либо составной для join-таблиц) — идемпотентно.

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, "..", "export", "data");

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) { console.error("Нет DATABASE_URL"); process.exit(1); }

// Порядок загрузки: сначала справочники/родители (для наглядности; FK всё равно
// отключены через replica). Остальные таблицы из data/ добавятся автоматически.
const PREFERRED = [
  "profiles", "user_roles", "teams", "team_invitations",
  "crm_pipelines", "crm_stages", "task_boards", "task_statuses",
  "clients", "client_custom_fields", "client_communications",
  "leads", "deals", "deal_attachments", "cases", "case_events",
  "documents", "document_templates", "invoices", "time_entries",
  "tasks", "task_comments", "calendar_events",
  "crm_comments", "crm_history",
  "chats", "chat_members", "chat_messages",
  "staff_invitations", "user_hidden_pages", "app_settings",
];

// join-таблицы без собственного id → составной ключ конфликта
const CONFLICT_KEYS = {
  user_roles: ["user_id", "role"],
  chat_members: ["chat_id", "user_id"],
  user_hidden_pages: ["user_id", "page_key"],
  finance_access: ["user_id"],
  finance_members: ["finance_id", "user_id"],
};

const BATCH = 200;

const { Client } = pg;
const client = new Client({ connectionString: DATABASE_URL });

async function columnTypes(table) {
  const r = await client.query(
    `select column_name, data_type, udt_name
       from information_schema.columns
      where table_schema='public' and table_name=$1`, [table]);
  const m = {};
  for (const row of r.rows) m[row.column_name] = { data_type: row.data_type, udt: row.udt_name };
  return m;
}

// приводим значение JS к виду, понятному node-postgres, с учётом типа колонки
function coerce(val, type) {
  if (val === null || val === undefined) return null;
  const udt = type?.udt || "";
  if (type?.data_type === "ARRAY") return val;            // node-pg сам сделает массивный литерал
  if (udt === "jsonb" || udt === "json") return JSON.stringify(val); // приведём через ::jsonb
  if (typeof val === "object") return JSON.stringify(val);
  return val;
}

async function importTable(table) {
  const file = join(DATA, `${table}.json`);
  if (!existsSync(file)) return;
  const rows = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(rows) || rows.length === 0) { console.log(`-- ${table}: 0`); return; }

  const types = await columnTypes(table);
  const cols = Object.keys(rows[0]).filter((c) => c in types); // только реально существующие колонки
  const conflict = CONFLICT_KEYS[table] || (cols.includes("id") ? ["id"] : null);

  let done = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const slice = rows.slice(i, i + BATCH);
    const params = [];
    const tuples = slice.map((row) => {
      const ph = cols.map((c) => {
        const t = types[c];
        const v = coerce(row[c], t);
        params.push(v);
        const idx = params.length;
        return (t?.udt === "jsonb" || t?.udt === "json") ? `$${idx}::jsonb` : `$${idx}`;
      });
      return `(${ph.join(",")})`;
    });
    let sql = `insert into public.${table} (${cols.map((c) => `"${c}"`).join(",")}) values ${tuples.join(",")}`;
    if (conflict) {
      const upd = cols.filter((c) => !conflict.includes(c));
      sql += ` on conflict (${conflict.map((c) => `"${c}"`).join(",")}) do ` +
        (upd.length ? `update set ${upd.map((c) => `"${c}"=excluded."${c}"`).join(",")}` : "nothing");
    } else {
      sql += ` on conflict do nothing`;
    }
    await client.query(sql, params);
    done += slice.length;
  }
  console.log(`[ok] ${table}: ${done}`);
}

async function main() {
  await client.connect();
  await client.query("set session_replication_role = replica");
  try {
    const present = readdirSync(DATA).filter((f) => f.endsWith(".json") && f !== "_meta.json").map((f) => f.replace(/\.json$/, ""));
    const order = [...PREFERRED.filter((t) => present.includes(t)), ...present.filter((t) => !PREFERRED.includes(t))];
    for (const t of order) await importTable(t);
  } finally {
    await client.query("set session_replication_role = origin");
    await client.end();
  }
  console.log("Импорт завершён.");
}
main().catch((e) => { console.error(e); process.exit(1); });
