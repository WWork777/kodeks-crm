import { supabase } from "@/integrations/supabase/client";
import { isHiddenUser } from "@/lib/hidden-users";

export type ChatKind = "task" | "deal" | "lead" | "direct" | "group";
export type MessageKind = "text" | "system" | "file";

export type ChatRow = {
  id: string;
  team_id: string;
  kind: ChatKind;
  entity_type: string | null;
  entity_id: string | null;
  title: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ChatMessage = {
  id: string;
  chat_id: string;
  team_id: string;
  author_id: string | null;
  kind: MessageKind;
  body: string | null;
  meta: Record<string, unknown>;
  created_at: string;
};

export type ChatMember = {
  id: string;
  chat_id: string;
  user_id: string;
  last_read_at: string;
};

export type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
};

export type ChatListItem = ChatRow & {
  members: { user_id: string; last_read_at: string }[];
  last_message: ChatMessage | null;
  unread: number;
  display_title: string;
  display_subtitle: string | null;
};

const sb = supabase as any;

export async function listChats(_userId: string): Promise<ChatListItem[]> {
  const { data, error } = await sb.rpc("list_chats_overview");
  if (error || !data) return [];
  return (data as any[]).map((r) => {
    let display_title = r.title ?? "Чат";
    let display_subtitle: string | null = null;
    if (r.kind === "direct") {
      display_title = r.other_full_name || r.other_email || "Сотрудник";
      display_subtitle = "Личный чат";
    } else if (r.kind === "task") display_subtitle = "Задача";
    else if (r.kind === "deal") display_subtitle = "Сделка";
    else if (r.kind === "lead") display_subtitle = "Лид";

    const last_message: ChatMessage | null = r.last_message_id
      ? {
          id: r.last_message_id,
          chat_id: r.id,
          team_id: r.team_id,
          author_id: r.last_message_author_id,
          kind: r.last_message_kind,
          body: r.last_message_body,
          meta: r.last_message_meta ?? {},
          created_at: r.last_message_created_at,
        }
      : null;

    return {
      id: r.id,
      team_id: r.team_id,
      kind: r.kind,
      entity_type: r.entity_type,
      entity_id: r.entity_id,
      title: r.title,
      created_by: r.created_by,
      created_at: r.created_at,
      updated_at: r.updated_at,
      members: (r.member_ids ?? []).map((id: string) => ({ user_id: id, last_read_at: "" })),
      last_message,
      unread: r.unread_count ?? 0,
      display_title,
      display_subtitle,
    } as ChatListItem;
  });
}

export async function markAllChatsRead(): Promise<void> {
  await sb.rpc("mark_all_chats_read");
}

export async function listMessages(chatId: string, limit = 200): Promise<ChatMessage[]> {
  const { data } = await sb
    .from("chat_messages")
    .select("*")
    .eq("chat_id", chatId)
    .order("created_at", { ascending: true })
    .limit(limit);
  return (data ?? []) as ChatMessage[];
}

export async function sendMessage(chatId: string, teamId: string, authorId: string, body: string) {
  const trimmed = body.trim();
  if (!trimmed) return;
  await sb.from("chat_messages").insert({
    chat_id: chatId,
    team_id: teamId,
    author_id: authorId,
    kind: "text",
    body: trimmed,
  });
}

export async function markRead(chatId: string) {
  await sb.rpc("mark_chat_read", { _chat_id: chatId });
}

export async function joinChat(chatId: string) {
  await sb.rpc("join_chat", { _chat_id: chatId });
}

export async function ensureTeamGeneralChat(teamId: string): Promise<string | null> {
  const { data } = await sb.rpc("ensure_team_general_chat", { _team_id: teamId });
  return (data as string | null) ?? null;
}

export async function getOrCreateDirectChat(otherUserId: string): Promise<string> {
  const { data, error } = await sb.rpc("get_or_create_direct_chat", { _other_user_id: otherUserId });
  if (error) throw error;
  return data as string;
}

export async function getEntityChatId(
  entityType: "task" | "deal" | "lead",
  entityId: string,
): Promise<string | null> {
  const { data } = await sb
    .from("chats")
    .select("id")
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .maybeSingle();
  return (data?.id as string | null) ?? null;
}

export async function listTeamProfiles(teamId: string): Promise<Profile[]> {
  const { data } = await sb
    .from("profiles")
    .select("id,full_name,email,avatar_url")
    .eq("team_id", teamId)
    .order("full_name", { ascending: true });
  return ((data ?? []) as Profile[]).filter((p) => !isHiddenUser(p));
}

export function entityRoute(
  entityType: string | null,
  entityId: string | null,
): { to: string; search: Record<string, string> } | null {
  if (!entityType || !entityId) return null;
  switch (entityType) {
    case "task": return { to: "/tasks", search: { taskId: entityId } };
    case "deal": return { to: "/crm", search: { dealId: entityId, tab: "deals" } };
    case "lead": return { to: "/crm", search: { leadId: entityId, tab: "leads" } };
    default: return null;
  }
}
