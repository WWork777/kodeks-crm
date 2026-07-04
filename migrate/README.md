# Переезд Kodeks CRM с Supabase Cloud на self-hosted Supabase (VPS)

Сценарий **B**: доступа к облачному Supabase нет. Схема берётся из миграций,
данные выгружены через REST API, пароли сотрудников задаются заново.

## Что уже готово (локально)
- `export/export.mjs` — выгрузка данных через REST (аккаунт `notifications@staff.local`).
- `export/data/*.json` — выгруженные данные (см. `export/data/_meta.json`):
  clients 4844, crm_history 7738, chat_messages 1361, chat_members 1242, chats 486,
  deals 158, tasks 218, crm_stages 81, leads 76, crm_comments 76, calendar_events 67,
  user_roles 8, profiles 11, crm_pipelines 8, task_statuses 6, task_boards 2, teams 1,
  team_invitations 1. Остальное пусто или таблиц нет в облачной БД
  (finance_*, bitrix_employees, staff_invitations — данных нет, создадутся пустыми).
- `migrate/init.sql` — единый дамп схемы+RLS+функций из 54 миграций (`build-schema.mjs`).
- `migrate/import.mjs` — импорт JSON в Postgres (UPSERT, `session_replication_role=replica`).
- `migrate/create-users.mjs` — пересоздание `auth.users` с теми же UUID и новыми паролями.

## Порядок на VPS (147.45.215.108) — выполнять при деплое

1. Поднять self-hosted Supabase (официальный `supabase/docker`):
   - секреты: `POSTGRES_PASSWORD`, `JWT_SECRET`, новые `ANON_KEY` и `SERVICE_ROLE_KEY`
     (подписаны этим JWT_SECRET);
   - порт API (Kong), напр. 8000; `SITE_URL`/`API_EXTERNAL_URL` = домен;
   - проверить, что Postgres/GoTrue/PostgREST/Realtime живы; память ~2-4 ГБ.

2. Схема: `psql "$DATABASE_URL" -f migrate/init.sql`
   (нужны схема `auth` и роли anon/authenticated/service_role — их даёт self-hosted Supabase).

3. Пользователи:
   `NEW_SUPABASE_URL=http://localhost:8000 SERVICE_ROLE_KEY=<новый> DEFAULT_PASSWORD=... node migrate/create-users.mjs`
   → `migrate/credentials.csv` (логин/пароль для клиента). Индивидуально — через `migrate/passwords.json`.

4. Очистить хвосты триггера и импортировать:
   - перед импортом: `truncate public.profiles, public.user_roles;` (триггер on_auth_user_created
     уже вставил строки при создании юзеров; при replica truncate безопасен);
   - `npm i pg`, затем
     `DATABASE_URL=postgresql://postgres:PASS@localhost:5432/postgres node migrate/import.mjs`.

5. Переключить приложение: в `.env` поменять `SUPABASE_URL`/`VITE_SUPABASE_URL` на новый адрес,
   `*_PUBLISHABLE_KEY` на новый ANON_KEY. Пересобрать, `pm2 restart kodeks-crm`. Аналогично
   обновить `kodeks-notifier/config.json` (URL, ANON, пароль аккаунта notifications).

6. Проверить: вход, клиенты/сделки/задачи, история, чаты/сообщения, realtime; сверить с `_meta.json`.

7. TTL access-token в GoTrue выставить больше (фикс «разлогинов»).

## Заметки
- Latency: ~0.5с → ~5мс (БД рядом с приложением, в РФ).
- Хэши паролей из облачного Supabase Auth недоступны → пароли новые.
- `init.sql` накатывать на ЧИСТУЮ базу нового Supabase.
