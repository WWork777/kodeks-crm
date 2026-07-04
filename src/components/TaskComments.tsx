import { useEffect, useState, useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";

interface ChatMsgRow { id: string; body: string | null; author_id: string | null; created_at: string; }
interface ProfileLite { id: string; full_name: string | null; email: string | null }

// Кемерово = UTC+7
const KEMEROVO_OFFSET_MS = 7 * 60 * 60 * 1000;
function formatKemerovo(iso: string): string {
  const d = new Date(new Date(iso).getTime() + KEMEROVO_OFFSET_MS);
  const months = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  const day = d.getUTCDate();
  const mon = months[d.getUTCMonth()];
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${day} ${mon} ${hh}:${mm}`;
}

export function TaskComments({ taskId }: { taskId: string }) {
  const { user, teamId } = useAuth();
  const [chatId, setChatId] = useState<string | null>(null);
  const [items, setItems] = useState<ChatMsgRow[]>([]);
  const [authors, setAuthors] = useState<Record<string, ProfileLite>>({});
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);

  // Ensure chat exists and current user is a member.
  // Always go through the SECURITY DEFINER RPC: RLS forbids non-admins from self-joining
  // task chats via a direct chat_members insert, so this is the only correct join path.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!user || !teamId) return;
      const { data: created, error } = await (supabase as any).rpc("ensure_entity_chat", {
        _team_id: teamId, _kind: "task", _entity_type: "task",
        _entity_id: taskId, _title: null, _members: [user.id],
      });
      if (error) console.error("[TaskComments] ensure_entity_chat failed:", error.message);
      if (!cancelled) setChatId((created as string | null) ?? null);
    })();
    return () => { cancelled = true; };
  }, [taskId, user?.id, teamId]);

  const load = useCallback(async (cid: string) => {
    const { data } = await supabase
      .from("chat_messages")
      .select("id,body,author_id,created_at")
      .eq("chat_id", cid)
      .order("created_at", { ascending: false })
      .limit(200);
    const list = (data ?? []) as ChatMsgRow[];
    setItems(list);
    const aids = Array.from(new Set(list.map((c) => c.author_id).filter(Boolean))) as string[];
    if (aids.length) {
      const { data: ps } = await supabase.from("profiles").select("id,full_name,email").in("id", aids);
      const next: Record<string, ProfileLite> = {};
      (ps ?? []).forEach((p: any) => { next[p.id] = p; });
      setAuthors(next);
    }
  }, []);

  useEffect(() => {
    if (!chatId) return;
    load(chatId);
    const ch = supabase
      .channel(`task-comments-${chatId}`)
      .on("postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_messages", filter: `chat_id=eq.${chatId}` },
        () => load(chatId))
      .on("postgres_changes",
        { event: "DELETE", schema: "public", table: "chat_messages", filter: `chat_id=eq.${chatId}` },
        () => load(chatId))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [chatId, load]);

  async function ensureChat(): Promise<string | null> {
    if (!teamId || !user) return null;
    const { data } = await (supabase as any).rpc("ensure_entity_chat", {
      _team_id: teamId, _kind: "task", _entity_type: "task",
      _entity_id: taskId, _title: null, _members: [user.id],
    });
    return (data as string | null) ?? null;
  }

  async function add() {
    const body = text.trim();
    if (!body || !user || !teamId) return;
    setSaving(true);
    let cid = chatId ?? (await ensureChat());
    if (!cid) { setSaving(false); return toast.error("Не удалось открыть чат задачи"); }
    setChatId(cid);

    let { error } = await supabase.from("chat_messages").insert({
      chat_id: cid, team_id: teamId, author_id: user.id, kind: "text", body,
    } as any);
    if (error) {
      // Most likely not a member yet — join via the SECURITY DEFINER RPC and retry once.
      await ensureChat();
      ({ error } = await supabase.from("chat_messages").insert({
        chat_id: cid, team_id: teamId, author_id: user.id, kind: "text", body,
      } as any));
    }
    setSaving(false);
    if (error) return toast.error(translateError(error));
    setText("");
    load(cid);
  }

  async function remove(id: string) {
    const { error } = await supabase.from("chat_messages").delete().eq("id", id);
    if (error) return toast.error(translateError(error));
    setItems((arr) => arr.filter((c) => c.id !== id));
  }

  return (
    <div className="flex flex-col h-full min-h-0 border-t pt-3">
      <div className="flex items-center justify-between shrink-0 mb-2">
        <Label>Комментарии (чат задачи)</Label>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground py-2 text-center flex-1">Комментариев нет</p>
      ) : (
        <ul className="space-y-2 flex-1 min-h-0 overflow-y-auto pr-1 mb-2">
          {[...items].reverse().map((c) => {
            const a = c.author_id ? authors[c.author_id] : null;
            const name = a?.full_name || a?.email || "—";
            return (
              <li key={c.id} className="rounded-lg border bg-background p-2">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{name}</span> · {formatKemerovo(c.created_at)}
                  </div>
                  {c.author_id === user?.id && (
                    <button
                      onClick={() => remove(c.id)}
                      className="text-xs text-muted-foreground hover:text-destructive"
                      title="Удалить"
                    >×</button>
                  )}
                </div>
                <div className="text-sm whitespace-pre-wrap">{c.body}</div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex gap-2 items-center min-w-0 shrink-0 mt-auto pt-2 border-t">
        <Input
          className="flex-1 min-w-0"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Написать комментарий и нажать Enter…"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.stopPropagation();
              if (text.trim() && !saving) add();
            }
          }}
        />
        <Button size="sm" className="shrink-0" onClick={add} disabled={saving || !text.trim()}>Отправить</Button>
      </div>
    </div>
  );
}
