## Что чистим

В базе сейчас почти всё — из Bitrix (импортировано через вебхук):
- `leads` — 5557 из Bitrix, ручных 0
- `deals` — 1702 из Bitrix, ручных 1
- `tasks` — 21762 из Bitrix, ручных 1
- `clients` — 4761 из Bitrix, ручных 1
- `bitrix_employees` — 10 (вся таблица — синк из Bitrix)
- `chats` — 32, `chat_messages` — 94 (накопилось от триггеров на эти записи)

В коде остались хвосты Bitrix-интеграции, которые .lovable/plan.md велел не трогать, плюс активный мессенджер.

---

## План

### 1. Удалить данные, импортированные из Bitrix (миграция в data-режиме через `insert`-инструмент)

В порядке зависимостей:
- `calendar_events` — где `description ~ '[bitrix:'` (на всякий случай, сейчас 0)
- `tasks` — где `bitrix_id IS NOT NULL OR description ~ '[bitrix:'`
- `deals` — где `bitrix_id IS NOT NULL OR notes ~ '[bitrix:'`
- `leads` — где `bitrix_id IS NOT NULL OR notes ~ '[bitrix:'`
- `clients` — где `bitrix_contact_id IS NOT NULL OR bitrix_company_id IS NOT NULL OR notes ~ '[bitrix:'`
- `bitrix_employees` — `TRUNCATE`
- Все `chat_messages` и `chats`, у которых `entity_type IN ('task','deal','lead')` и `entity_id` уже не существует (после каскадного удаления выше)
- Сбросить bitrix-поля в `app_settings`: `bitrix_sync_minutes = 0`, обнулить `bitrix_last_sync_*`, обнулить `bitrix_sync_secret`

По одной ручной записи в `deals/tasks/clients` остаются нетронутыми.

### 2. Очистить мессенджер
Решение: оставить фичу (роут, страницу, общий чат), но очистить накопленную историю — удалить все `chat_messages` и все `chats` кроме «Общего чата», + соответствующие `chat_members`. Триггеры на `tasks/deals/leads` создадут новые чаты автоматически по мере появления записей.

Если хочешь снести мессенджер полностью (страницу, пункт сайдбара, хук, библиотеку, триггеры в БД) — скажи, я расширю план.

### 3. Снести Bitrix-интеграцию из кода

Удалить файлы:
- `src/routes/api/public/hooks/bitrix-sync.ts` — вебхук-эндпоинт синка
- `scripts/bitrix-activities-import.mjs`
- `scripts/bitrix-catchup.mjs`
- `scripts/bitrix-employees-import.mjs`
- `scripts/bitrix-leads-sync.mjs`
- `scripts/bitrix-pipelines-build.mjs`
- `scripts/bitrix-remap.mjs`
- `scripts/bitrix-remap-apply.mjs`
- `scripts/bitrix-tasks-import.mjs`

Поправить:
- `src/routes/_app/settings.tsx` — убрать карточку «Синхронизация с Битрикс24» (state `syncMinutes/lastSync/saving/syncing`, функции `loadSyncSettings/saveSync/runSyncNow`, импорты `Slider`, `Select*`, `RefreshCw`, константу `FREQ_OPTIONS`)
- `.lovable/plan.md` — выкинуть упоминания «оставляем bitrix-скрипты»

### 4. БД: убрать инфраструктуру синка

Миграция:
- `DROP FUNCTION IF EXISTS public._bitrix_sync_call(text)`
- Удалить cron-job `bitrix-sync` (если есть): `SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname LIKE 'bitrix%'`
- `DROP TABLE IF EXISTS public.bitrix_employees`
- `ALTER TABLE public.app_settings DROP COLUMN bitrix_sync_minutes, DROP COLUMN bitrix_last_sync_at, DROP COLUMN bitrix_last_sync_tasks, DROP COLUMN bitrix_last_sync_contacts, DROP COLUMN bitrix_last_sync_companies, DROP COLUMN bitrix_last_sync_leads, DROP COLUMN bitrix_last_sync_deals, DROP COLUMN bitrix_sync_secret`
- `ALTER TABLE public.leads DROP COLUMN bitrix_id`
- `ALTER TABLE public.deals DROP COLUMN bitrix_id`
- `ALTER TABLE public.tasks DROP COLUMN bitrix_id`
- `ALTER TABLE public.clients DROP COLUMN bitrix_contact_id, DROP COLUMN bitrix_company_id`

### 5. Секреты

Удалить из секретов: `BITRIX24_WEBHOOK_URL`, `BITRIX_SYNC_SECRET`, `ADESK_API_TOKEN`. (Подтверди — снесу через secrets-tool.)

---

## Чего НЕ делаю

- Не трогаю воронки/стадии CRM (`crm_pipelines`, `crm_stages`) — они уже общие, не помечены как «битриксовые».
- Не удаляю мессенджер целиком (только данные). Если нужно — отдельным заходом.
- Не удаляю ручные `deals/tasks/clients` (по одной штуке).