// Собирает все supabase/migrations/*.sql в один migrate/init.sql в хронологическом
// порядке (имена файлов начинаются с таймстемпа). Накатывается на self-hosted Supabase,
// где уже есть схема auth/storage и роли anon/authenticated/service_role.
// Запуск: node migrate/build-schema.mjs

import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIG = join(__dirname, "..", "supabase", "migrations");
const OUT = join(__dirname, "init.sql");

const files = readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort();
let out = `-- АВТОСБОРКА из supabase/migrations (${files.length} файлов)\n`;
out += `-- Накатывать на self-hosted Supabase (нужны схема auth и роли anon/authenticated/service_role).\n`;
out += `-- Сгенерировано ${new Date().toISOString()}\n\n`;

// Делаем "ALTER PUBLICATION supabase_realtime ADD TABLE <t>;" идемпотентным —
// миграции добавляют одни и те же таблицы по нескольку раз, а Postgres не умеет
// ADD TABLE IF NOT EXISTS и падает с "already member of publication".
function idempotentPublication(sql) {
  return sql.replace(
    /ALTER\s+PUBLICATION\s+(\w+)\s+ADD\s+TABLE\s+((?:ONLY\s+)?[\w".]+)\s*;/gi,
    (_m, pub, tbl) => {
      const bare = tbl.replace(/^ONLY\s+/i, "");
      const name = bare.includes(".") ? bare.split(".").pop().replace(/"/g, "") : bare.replace(/"/g, "");
      const schema = bare.includes(".") ? bare.split(".")[0].replace(/"/g, "") : "public";
      return `DO $pub$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='${pub}' AND schemaname='${schema}' AND tablename='${name}') THEN
    ALTER PUBLICATION ${pub} ADD TABLE ${bare};
  END IF;
END $pub$;`;
    }
  );
}

for (const f of files) {
  let sql = readFileSync(join(MIG, f), "utf8");
  sql = idempotentPublication(sql);
  out += `\n-- ======================================================================\n`;
  out += `-- ${f}\n`;
  out += `-- ======================================================================\n`;
  out += sql.replace(/\s*$/, "") + "\n";
}

writeFileSync(OUT, out, "utf8");
console.log(`init.sql собран: ${files.length} миграций, ${out.length} байт -> ${OUT}`);
