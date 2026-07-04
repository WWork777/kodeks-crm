// Преобразует технические ошибки (Supabase / Postgres / Auth) в понятные русские сообщения.

const RULES: Array<{ test: RegExp; message: string }> = [
  // Auth
  { test: /invalid login credentials/i, message: "Неверный email или пароль" },
  { test: /email not confirmed/i, message: "Email не подтверждён. Проверьте почту" },
  { test: /user already registered/i, message: "Пользователь с таким email уже зарегистрирован" },
  { test: /user not found/i, message: "Пользователь не найден" },
  { test: /password should be at least/i, message: "Пароль должен быть не короче 6 символов" },
  { test: /weak.?password/i, message: "Слишком простой пароль" },
  { test: /signup.?disabled/i, message: "Регистрация отключена" },
  { test: /email.?rate.?limit/i, message: "Слишком много писем. Попробуйте позже" },
  { test: /rate limit/i, message: "Слишком много запросов. Попробуйте позже" },
  { test: /invalid.?email/i, message: "Некорректный email" },
  { test: /token.*(expired|invalid)/i, message: "Срок действия ссылки истёк" },
  { test: /jwt|not authenticated|auth session missing/i, message: "Сессия истекла. Войдите снова" },

  // Permissions / RLS
  { test: /row[- ]level security|violates.*policy|permission denied|not authorized|insufficient.?privilege/i, message: "Недостаточно прав для этого действия" },

  // Constraints
  { test: /duplicate key|unique constraint/i, message: "Такая запись уже существует" },
  { test: /foreign key|violates foreign key/i, message: "Запись связана с другими данными и не может быть изменена" },
  { test: /not[- ]null|null value in column/i, message: "Заполните обязательные поля" },
  { test: /check constraint/i, message: "Введённые данные не прошли проверку" },
  { test: /value too long/i, message: "Слишком длинное значение" },
  { test: /invalid input syntax|invalid.*uuid|invalid.*format/i, message: "Некорректный формат данных" },

  // Storage
  { test: /payload too large|file.?size|exceeded.*size/i, message: "Файл слишком большой" },
  { test: /bucket.*not found/i, message: "Хранилище не найдено" },
  { test: /object.*not found|not.?found/i, message: "Не найдено" },
  { test: /mime.?type|invalid.?file.?type/i, message: "Недопустимый тип файла" },

  // Network
  { test: /failed to fetch|networkerror|network request failed/i, message: "Нет соединения с сервером" },
  { test: /timeout|timed out/i, message: "Превышено время ожидания" },
  { test: /aborted/i, message: "Запрос отменён" },

  // Generic
  { test: /internal server error|500/i, message: "Внутренняя ошибка сервера" },
  { test: /bad request|400/i, message: "Некорректный запрос" },
  { test: /forbidden|403/i, message: "Доступ запрещён" },
  { test: /unauthorized|401/i, message: "Требуется авторизация" },
];

export function translateError(input: unknown, fallback = "Что-то пошло не так. Попробуйте ещё раз"): string {
  if (!input) return fallback;
  let raw: string;
  if (typeof input === "string") raw = input;
  else if (input instanceof Error) raw = input.message;
  else if (typeof input === "object" && input !== null && "message" in input) {
    raw = String((input as { message: unknown }).message ?? "");
  } else {
    raw = String(input);
  }
  if (!raw.trim()) return fallback;

  // Already in Russian — keep as-is.
  if (/[а-яё]/i.test(raw)) return raw;

  for (const rule of RULES) {
    if (rule.test.test(raw)) return rule.message;
  }
  return fallback;
}
