import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useChats, useChatMessages, useTeamProfiles } from "@/hooks/use-messenger";
import { useAuth } from "@/lib/auth-context";
import { getOrCreateDirectChat, entityRoute, type ChatListItem, type ChatMessage } from "@/lib/messenger";
import { TaskFullDialog } from "@/components/TaskFullDialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  MessageSquare, Send, Search, Plus, Briefcase, ListTodo, Sparkles,
  ArrowRight, Users, Hash, CheckCheck,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const KIND_ICON: Record<string, any> = {
  task: ListTodo,
  deal: Briefcase,
  lead: Sparkles,
  direct: Hash,
  group: Users,
};

const KIND_LABEL: Record<string, string> = {
  task: "Задачи",
  deal: "Сделки",
  lead: "Лиды",
  direct: "Личные",
  group: "Группы",
};

function fmtTime(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("ru", { day: "2-digit", month: "2-digit" });
}

export function MessengerLayout({
  initialChatId,
  onChatChange,
  className,
}: {
  initialChatId?: string | null;
  onChatChange?: (id: string | null) => void;
  className?: string;
}) {
  const { chats, loading, totalUnread, markAllRead } = useChats();
  const [activeId, setActiveId] = useState<string | null>(initialChatId ?? null);
  const [filter, setFilter] = useState<"all" | "task" | "deal" | "lead" | "direct">("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (initialChatId !== undefined) setActiveId(initialChatId);
  }, [initialChatId]);

  useEffect(() => {
    onChatChange?.(activeId);
  }, [activeId]);

  const filtered = useMemo(() => {
    let arr = chats;
    if (filter !== "all") arr = arr.filter((c) => c.kind === filter);
    if (search.trim()) {
      const q = search.toLowerCase();
      arr = arr.filter((c) => c.display_title.toLowerCase().includes(q));
    }
    return arr;
  }, [chats, filter, search]);

  const active = chats.find((c) => c.id === activeId) ?? null;

  return (
    <div className={cn("grid grid-cols-12 gap-4 h-[calc(100vh-13rem)] min-h-[480px]", className)}>
      <aside className="col-span-12 md:col-span-4 lg:col-span-3 min-w-0 flex flex-col rounded-2xl border border-border bg-card overflow-hidden">
        <header className="p-3 border-b border-border space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-sm flex items-center gap-2">
              <MessageSquare className="h-4 w-4" /> Чаты
            </h2>
            <div className="flex items-center gap-1">
              {totalUnread > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-[11px] gap-1"
                  onClick={markAllRead}
                  title="Прочитать все"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Прочитать все
                </Button>
              )}
              <NewDirectChatButton onCreated={(id) => setActiveId(id)} />
            </div>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Поиск..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-sm"
            />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto -mx-1 px-1">
            {(["all", "task", "deal", "lead", "direct"] as const).map((k) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={cn(
                  "px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition",
                  filter === k
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/50 text-muted-foreground hover:bg-muted",
                )}
              >
                {k === "all" ? "Все" : KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </header>
        <ScrollArea className="flex-1 [&>[data-radix-scroll-area-viewport]>div]:!block [&>[data-radix-scroll-area-viewport]>div]:!w-full">
          <ul className="p-1">
            {loading && <li className="p-4 text-xs text-muted-foreground">Загрузка...</li>}
            {!loading && filtered.length === 0 && (
              <li className="p-6 text-xs text-muted-foreground text-center">Чатов пока нет</li>
            )}
            {filtered.map((c) => (
              <ChatRow key={c.id} chat={c} active={c.id === activeId} onClick={() => setActiveId(c.id)} />
            ))}
          </ul>
        </ScrollArea>
      </aside>

      <section className="col-span-12 md:col-span-8 lg:col-span-9 min-w-0 rounded-2xl border border-border bg-card flex flex-col overflow-hidden">
        {active ? (
          <ChatWindow chat={active} />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground">
            <MessageSquare className="h-10 w-10 mb-3 opacity-30" />
            <div className="text-sm">Выберите чат слева</div>
          </div>
        )}
      </section>
    </div>
  );
}

function ChatRow({ chat, active, onClick }: { chat: ChatListItem; active: boolean; onClick: () => void }) {
  const Icon = KIND_ICON[chat.kind] ?? MessageSquare;
  const last = chat.last_message;
  const preview = last
    ? last.kind === "system"
      ? `• ${last.body ?? "Изменение"}`
      : last.body ?? ""
    : "Нет сообщений";

  return (
    <li>
      <button
        onClick={onClick}
        className={cn(
          "w-full text-left p-2.5 rounded-xl flex items-start gap-3 transition",
          active ? "bg-accent" : "hover:bg-accent/50",
        )}
      >
        <div
          className={cn(
            "h-9 w-9 rounded-full flex items-center justify-center shrink-0",
            active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
          )}
        >
          <Icon className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <div className="text-sm font-medium truncate">{chat.display_title}</div>
            {last && (
              <div className="text-[10px] text-muted-foreground shrink-0">{fmtTime(last.created_at)}</div>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className={cn("text-xs truncate", chat.unread > 0 ? "text-foreground font-medium" : "text-muted-foreground")}>
              {preview}
            </div>
            {chat.unread > 0 && (
              <Badge className="h-4 min-w-4 px-1 text-[10px]">{chat.unread > 99 ? "99+" : chat.unread}</Badge>
            )}
          </div>
        </div>
      </button>
    </li>
  );
}

function ChatWindow({ chat }: { chat: ChatListItem }) {
  const { messages, loading, send } = useChatMessages(chat.id);
  const [text, setText] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const profiles = useTeamProfiles();
  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const navigate = useNavigate();
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const Icon = KIND_ICON[chat.kind] ?? MessageSquare;
  const entityHref = entityRoute(chat.entity_type, chat.entity_id);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages.length, chat.id]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const v = text;
    setText("");
    await send(v);
  };

  return (
    <>
      <header className="p-4 border-b border-border flex items-center gap-3">
        <div className="h-9 w-9 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <Icon className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-sm truncate">{chat.display_title}</div>
          <div className="text-[11px] text-muted-foreground">
            {chat.display_subtitle} · {chat.members.length} участн.
          </div>
        </div>
        {entityHref && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              // для задачи открываем модалку прямо в мессенджере, для сделки/лида — переходим
              if (chat.kind === "task" && chat.entity_id) setOpenTaskId(chat.entity_id);
              else navigate({ to: entityHref.to, search: entityHref.search as never });
            }}
          >
            Перейти к {chat.kind === "task" ? "задаче" : chat.kind === "deal" ? "сделке" : "лиду"}
            <ArrowRight className="h-3.5 w-3.5 ml-1" />
          </Button>
        )}
      </header>

      <TaskFullDialog
        taskId={openTaskId}
        open={!!openTaskId}
        onOpenChange={(o) => !o && setOpenTaskId(null)}
      />

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
        {loading && <div className="text-xs text-muted-foreground text-center">Загрузка...</div>}
        {!loading && messages.length === 0 && (
          <div className="text-xs text-muted-foreground text-center pt-12">Сообщений ещё нет</div>
        )}
        {messages.map((m) => (
          <MessageBubble
            key={m.id}
            msg={m}
            authorName={
              m.author_id ? profileMap.get(m.author_id)?.full_name ?? profileMap.get(m.author_id)?.email ?? "Сотрудник" : ""
            }
            authorAvatar={m.author_id ? profileMap.get(m.author_id)?.avatar_url ?? null : null}
            onOpenTask={setOpenTaskId}
          />
        ))}
      </div>

      <form onSubmit={handleSend} className="p-3 border-t border-border flex items-center gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Сообщение..."
          className="flex-1"
        />
        <Button type="submit" size="icon" disabled={!text.trim()}>
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </>
  );
}

function MessageBubble({
  msg, authorName, authorAvatar, onOpenTask,
}: {
  msg: ChatMessage;
  authorName: string;
  authorAvatar: string | null;
  onOpenTask?: (taskId: string) => void;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();

  if (msg.kind === "system") {
    const meta = msg.meta as Record<string, any>;
    const href = entityRoute(meta?.entity_type ?? null, meta?.entity_id ?? null);
    return (
      <div className="flex justify-center">
        <button
          onClick={() => {
            if (meta?.entity_type === "task" && meta?.entity_id && onOpenTask) {
              onOpenTask(meta.entity_id as string);
            } else if (href) {
              navigate({ to: href.to, search: href.search as never });
            }
          }}
          disabled={!href}
          className={cn(
            "text-[11px] px-3 py-1.5 rounded-full bg-muted text-muted-foreground inline-flex items-center gap-1.5",
            href && "hover:bg-accent hover:text-foreground transition cursor-pointer",
          )}
        >
          {msg.body}
          {href && <ArrowRight className="h-3 w-3" />}
        </button>
      </div>
    );
  }

  const isMine = msg.author_id === user?.id;
  return (
    <div className={cn("flex gap-2", isMine ? "justify-end" : "justify-start")}>
      {!isMine && (
        <Avatar className="h-7 w-7 shrink-0">
          {authorAvatar && <AvatarImage src={authorAvatar} />}
          <AvatarFallback className="text-[10px]">{(authorName[0] ?? "?").toUpperCase()}</AvatarFallback>
        </Avatar>
      )}
      <div className={cn("max-w-[75%]", isMine && "items-end")}>
        {!isMine && <div className="text-[11px] text-muted-foreground mb-0.5 px-1">{authorName}</div>}
        <div
          className={cn(
            "px-3 py-2 rounded-2xl text-sm whitespace-pre-wrap break-words",
            isMine ? "bg-primary text-primary-foreground rounded-br-sm" : "bg-muted rounded-bl-sm",
          )}
        >
          {msg.body}
        </div>
        <div className={cn("text-[10px] text-muted-foreground mt-0.5 px-1", isMine && "text-right")}>
          {fmtTime(msg.created_at)}
        </div>
      </div>
    </div>
  );
}

function NewDirectChatButton({ onCreated }: { onCreated: (id: string) => void }) {
  const profiles = useTeamProfiles();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const others = profiles.filter((p) => p.id !== user?.id);

  const start = async (uid: string) => {
    const id = await getOrCreateDirectChat(uid);
    onCreated(id);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" className="h-7 w-7"><Plus className="h-4 w-4" /></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Новый чат с сотрудником</DialogTitle></DialogHeader>
        <ul className="max-h-80 overflow-y-auto divide-y divide-border">
          {others.length === 0 && <li className="text-sm text-muted-foreground p-4">Нет других сотрудников</li>}
          {others.map((p) => (
            <li key={p.id}>
              <button
                onClick={() => start(p.id)}
                className="w-full text-left p-3 hover:bg-accent flex items-center gap-3 transition"
              >
                <Avatar className="h-8 w-8">
                  {p.avatar_url && <AvatarImage src={p.avatar_url} />}
                  <AvatarFallback>{(p.full_name?.[0] ?? p.email?.[0] ?? "?").toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="flex-1">
                  <div className="text-sm font-medium">{p.full_name ?? p.email}</div>
                  <div className="text-[11px] text-muted-foreground">{p.email}</div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
