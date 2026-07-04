// Служебные/бот-аккаунты, которые не должны мелькать в списках выбора людей
// (выбор ответственного, сотрудники, мессенджер и т.п.).
export const HIDDEN_USER_EMAILS = [
  "sitebot@staff.local",
  "notifications@staff.local",
];

export function isHiddenUser(
  u: { email?: string | null } | null | undefined,
): boolean {
  const e = u?.email?.toLowerCase().trim();
  return !!e && HIDDEN_USER_EMAILS.includes(e);
}
