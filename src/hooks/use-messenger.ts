import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import {
  listChats, listMessages, markRead, listTeamProfiles, joinChat, ensureTeamGeneralChat,
  markAllChatsRead,
  type ChatListItem, type ChatMessage, type Profile,
} from "@/lib/messenger";

const sb = supabase as any;

export function useChats() {
  const { user, teamId } = useAuth();
  const [chats, setChats] = useState<ChatListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const ensuredRef = useRef(false);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
    if (!user) return;
    const items = await listChats(user.id);
    setChats(items);
    setLoading(false);
  }, [user?.id]);

  const scheduleReload = useCallback(() => {
    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    reloadTimerRef.current = setTimeout(() => { reload(); }, 600);
  }, [reload]);

  const markAllRead = useCallback(async () => {
    await markAllChatsRead();
    setChats((prev) => prev.map((c) => ({ ...c, unread: 0 })));
  }, []);

  useEffect(() => {
    if (!user || !teamId) return;
    let cancelled = false;
    (async () => {
      if (!ensuredRef.current) {
        ensuredRef.current = true;
        await ensureTeamGeneralChat(teamId);
      }
      if (!cancelled) await reload();
    })();

    const channel = supabase
      .channel(`chats-overview-${user.id}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages" }, () => scheduleReload())
      .on("postgres_changes", { event: "*", schema: "public", table: "chats" }, () => scheduleReload())
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_members" }, () => scheduleReload())
      .subscribe();
    return () => {
      cancelled = true;
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [user?.id, teamId, reload, scheduleReload]);

  const totalUnread = useMemo(() => chats.reduce((s, c) => s + c.unread, 0), [chats]);

  return { chats, loading, totalUnread, reload, markAllRead };
}

export function useChatMessages(chatId: string | null) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const channelRef = useRef<any>(null);

  useEffect(() => {
    if (!chatId) { setMessages([]); setLoading(false); return; }
    let active = true;
    setLoading(true);
    setMessages([]);
    if (user) joinChat(chatId);
    listMessages(chatId).then((m) => { if (active) { setMessages((prev) => mergeMessages(prev, m)); setLoading(false); } });

    const ch = supabase
      .channel(`chat-msgs-${chatId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_messages", filter: `chat_id=eq.${chatId}` },
        (p) => {
          const msg = p.new as ChatMessage;
          setMessages((prev) => mergeMessages(prev, [msg]));
        })
      .subscribe();
    channelRef.current = ch;

    if (user) markRead(chatId);

    return () => {
      active = false;
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, [chatId, user?.id]);

  // mark read whenever messages change & user is active
  useEffect(() => {
    if (chatId && user && messages.length > 0) markRead(chatId);
  }, [chatId, user?.id, messages.length]);

  const send = async (body: string) => {
    if (!chatId || !user) return;
    const trimmed = body.trim();
    if (!trimmed) return;
    const teamId = (messages[0]?.team_id) || (await getChatTeam(chatId));
    if (!teamId) return;
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const optimistic: ChatMessage = {
      id: tempId,
      chat_id: chatId,
      team_id: teamId,
      author_id: user.id,
      kind: "text",
      body: trimmed,
      meta: {},
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    await joinChat(chatId);
    const { data, error } = await sb
      .from("chat_messages")
      .insert({ chat_id: chatId, team_id: teamId, author_id: user.id, kind: "text", body: trimmed })
      .select()
      .single();
    if (error) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      return;
    }
    setMessages((prev) => {
      const withoutTemp = prev.filter((m) => m.id !== tempId);
      return withoutTemp.some((m) => m.id === data.id) ? withoutTemp : [...withoutTemp, data as ChatMessage];
    });
  };

  return { messages, loading, send };
}

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
}

async function getChatTeam(chatId: string): Promise<string | null> {
  const { data } = await sb.from("chats").select("team_id").eq("id", chatId).maybeSingle();
  return (data?.team_id as string | null) ?? null;
}

export function useTeamProfiles() {
  const { teamId } = useAuth();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  useEffect(() => {
    if (!teamId) return;
    listTeamProfiles(teamId).then(setProfiles);
  }, [teamId]);
  return profiles;
}
