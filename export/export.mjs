// Выгрузка всех данных Kodeks CRM из Supabase Cloud через REST API.
// Логинится как notifications@staff.local (RLS пускает читать данные всей команды).
// Пишет export/data/<table>.json (массив строк) + export/data/_meta.json со счётчиками.
// Запуск: node export/export.mjs
//   ограничить набор: KODEKS_ONLY=leads,calendar_events node export/export.mjs
// Без внешних зависимостей (Node 18+, нативный fetch).
//
// Соединение до зарубежного Supabase нестабильное и рвёт TLS на крупных ответах,
// поэтому: keyset-пагинация по id, адаптивный размер страницы (при обрыве дробим)
// и gzip, чтобы уменьшить объём.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const OUT = join(__dirname, "data");
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

function parseEnv(p) {
  const o = {};
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m) o[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return o;
}
const env = parseEnv(join(ROOT, ".env"));
const SUPABASE_URL = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const ANON = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
const EMAIL = process.env.KODEKS_EMAIL || "notifications@staff.local";
const PASSWORD = process.env.KODEKS_PASSWORD || "notifications";

const TABLES = [
  "user_roles", "profiles", "clients", "leads", "deals", "cases", "case_events",
  "documents", "document_templates", "tasks", "calendar_events", "time_entries",
  "invoices", "crm_stages", "crm_comments", "crm_history", "deal_attachments",
  "client_custom_fields", "staff_invitations", "task_boards", "task_statuses",
  "user_hidden_pages", "teams", "team_invitations", "client_communications",
  "chats", "chat_members", "chat_messages", "crm_pipelines", "finance_access",
  "finance_members", "finance_accounts", "finance_articles", "finance_projects",
  "finance_counterparties", "finance_operations", "app_settings",
  "bitrix_employees", "task_comments",
];

// Ограничить набор: KODEKS_ONLY=leads,calendar_events node export/export.mjs
const ONLY = (process.env.KODEKS_ONLY || "").split(",").map((s) => s.trim()).filter(Boolean);
const RUN_TABLES = ONLY.length ? TABLES.filter((t) => ONLY.includes(t)) : TABLES;

let token = null;
async function signIn() {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error("auth failed: " + JSON.stringify(j));
  token = j.access_token;
  console.log("[auth] signed in as", EMAIL);
}

const REQ_TIMEOUT = 45000;
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

// низкоуровневый GET с таймаутом; бросает при сетевой/HTTP ошибке (e.status для HTTP)
async function get(query) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQ_TIMEOUT);
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${query}`, {
      headers: { apikey: ANON, Authorization: `Bearer ${token}`, "Accept-Encoding": "gzip" },
      signal: ctrl.signal,
      keepalive: false,
    });
    if (r.status === 401) { await signIn(); throw new Error("reauth"); }
    if (!r.ok) {
      const body = await r.text();
      const err = new Error(`http ${r.status}: ${body.slice(0, 160)}`);
      err.status = r.status;
      throw err;
    }
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

// GET с ретраями на сетевые обрывы (для пробных/мелких запросов)
async function getRetry(query, tries = 6) {
  for (let i = 1; ; i++) {
    try {
      return await get(query);
    } catch (e) {
      if (String(e.message) === "reauth") { i--; continue; }
      if (e.status) throw e;            // HTTP-ошибка — не ретраим
      if (i >= tries) throw e;          // сетевой обрыв — ретраим
      await sleep(Math.min(1000 * 2 ** (i - 1), 10000));
    }
  }
}

// keyset-пагинация по id с адаптивным размером страницы.
async function fetchAll(table) {
  let useId = true;
  try {
    await getRetry(`${table}?select=id&limit=1`);
  } catch (e) {
    if (e.status === 400) useId = false; // нет колонки id
    else throw e;                        // 404 и т.п. — пробросим выше
  }

  const rows = [];
  const seen = new Set();
  let size = 500, lastId = null, offset = 0;

  while (true) {
    let q;
    if (useId) {
      q = `${table}?select=*&order=id.asc&limit=${size}`;
      if (lastId !== null) q += `&id=gt.${encodeURIComponent(lastId)}`;
    } else {
      q = `${table}?select=*&limit=${size}&offset=${offset}`;
    }

    let chunk;
    try {
      chunk = await get(q);
    } catch (e) {
      if (String(e.message) === "reauth") continue;
      if (!e.status) { // сетевой обрыв => уменьшаем страницу
        if (size > 1) {
          size = size <= 25 ? Math.max(1, Math.floor(size / 5)) : Math.floor(size / 5);
          process.stdout.write(`    ${table}: обрыв, уменьшаю страницу до ${size}\n`);
          await sleep(1000);
        } else {
          await sleep(3000);
          process.stdout.write(`    ${table}: обрыв на size=1, повтор\n`);
        }
        continue;
      }
      throw e;
    }

    for (const row of chunk) {
      if (useId) { if (seen.has(row.id)) continue; seen.add(row.id); }
      rows.push(row);
    }
    if (chunk.length < size) break;
    if (useId) lastId = chunk[chunk.length - 1].id; else offset += chunk.length;
    if (size < 500) size = Math.min(500, size * 5);
    process.stdout.write(`    ${table}: ${rows.length}...\r`);
  }
  return rows;
}

async function main() {
  await signIn();
  const meta = { exportedAt: new Date().toISOString(), source: SUPABASE_URL, counts: {}, errors: {} };
  for (const t of RUN_TABLES) {
    try {
      const rows = await fetchAll(t);
      writeFileSync(join(OUT, `${t}.json`), JSON.stringify(rows, null, 0));
      meta.counts[t] = rows.length;
      console.log(`[ok] ${t}: ${rows.length}            `);
    } catch (e) {
      meta.errors[t] = String(e.message || e);
      console.error(`[ERR] ${t}: ${e.message || e}`);
    }
  }
  // обновляем _meta.json, сохраняя прошлые счётчики при частичном прогоне
  let prev = {};
  try { prev = JSON.parse(readFileSync(join(OUT, "_meta.json"), "utf8")); } catch {}
  const merged = {
    exportedAt: meta.exportedAt,
    source: SUPABASE_URL,
    counts: { ...(prev.counts || {}), ...meta.counts },
    errors: { ...(prev.errors || {}), ...meta.errors },
  };
  // вычищаем из errors то, что в этом прогоне успешно выгрузилось
  for (const k of Object.keys(meta.counts)) delete merged.errors[k];
  writeFileSync(join(OUT, "_meta.json"), JSON.stringify(merged, null, 2));
  console.log("\nИтог прогона:", JSON.stringify(meta.counts));
  if (Object.keys(meta.errors).length) console.log("Ошибки прогона:", JSON.stringify(meta.errors, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
