// Генерирует секреты для self-hosted Supabase: JWT_SECRET и подписанные им ANON_KEY /
// SERVICE_ROLE_KEY (JWT, exp ~10 лет), плюс пароли Postgres и дашборда.
// Пишет migrate/supabase.secrets.env (НЕ коммитить). Запуск: node migrate/gen-secrets.mjs
import { createHmac, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const b64url = (b) => Buffer.from(b).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
function jwt(payload, secret) {
  const h = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const p = b64url(JSON.stringify(payload));
  const s = createHmac("sha256", secret).update(`${h}.${p}`).digest();
  return `${h}.${p}.${b64url(s)}`;
}
// пароль без спецсимволов, ломающих env/URL
const pw = (n = 24) => randomBytes(n * 2).toString("base64").replace(/[^a-zA-Z0-9]/g, "").slice(0, n);

const JWT_SECRET = pw(48);
const iat = Math.floor(Date.now() / 1000);
const exp = iat + 60 * 60 * 24 * 365 * 10; // 10 лет
const ANON_KEY = jwt({ role: "anon", iss: "supabase", iat, exp }, JWT_SECRET);
const SERVICE_ROLE_KEY = jwt({ role: "service_role", iss: "supabase", iat, exp }, JWT_SECRET);

const POSTGRES_PASSWORD = pw(32);
const DASHBOARD_USERNAME = "kodeks";
const DASHBOARD_PASSWORD = pw(20);
const SECRET_KEY_BASE = pw(64);
const VAULT_ENC_KEY = pw(32);

const lines = {
  POSTGRES_PASSWORD, JWT_SECRET, ANON_KEY, SERVICE_ROLE_KEY,
  DASHBOARD_USERNAME, DASHBOARD_PASSWORD, SECRET_KEY_BASE, VAULT_ENC_KEY,
};
const out = Object.entries(lines).map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
writeFileSync(join(__dirname, "supabase.secrets.env"), out, "utf8");
console.log("Секреты записаны в migrate/supabase.secrets.env");
console.log("ANON_KEY:", ANON_KEY.slice(0, 40) + "...");
console.log("SERVICE_ROLE_KEY:", SERVICE_ROLE_KEY.slice(0, 40) + "...");
