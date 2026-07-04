import { useEffect, useState, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { AssigneePicker } from "@/components/AssigneePicker";
import { EventDetailDialog } from "@/components/EventDetailDialog";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";
import { CalendarDays, CheckSquare, Plus, Clock, MapPin, Trash2 } from "lucide-react";

const TASK_STATUSES = [
  { value: "todo", label: "К выполнению" },
  { value: "in_progress", label: "В работе" },
  { value: "done", label: "Готово" },
  { value: "cancelled", label: "Отменено" },
];

const EVENT_TYPES = [
  { value: "meeting", label: "Встреча" },
  { value: "call", label: "Звонок" },
  { value: "hearing", label: "С/З" },
  { value: "deadline", label: "Дедлайн" },
  { value: "other", label: "Другое" },
];

// Кемерово = UTC+7: вводимое в datetime-local трактуем как кемеровское время
const KEMEROVO_OFFSET_MS = 7 * 60 * 60 * 1000;
const fromKemerovo = (v: string) => v ? new Date((v.length === 16 ? v + ":00" : v) + "+07:00").toISOString() : null;
const fmtKemerovo = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + KEMEROVO_OFFSET_MS);
  const months = ["янв","фев","мар","апр","мая","июн","июл","авг","сен","окт","ноя","дек"];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]}, ${String(d.getUTCHours()).padStart(2,"0")}:${String(d.getUTCMinutes()).padStart(2,"0")}`;
};

interface TaskRow { id: string; title: string; status: string; due_date: string | null; assignee_id: string | null; }
interface EventRow { id: string; title: string; event_type: string; starts_at: string; ends_at: string | null; location: string | null; owner_id: string | null; }

interface Props {
  entityType: "lead" | "deal";
  entityId: string;
  clientId: string | null;
}

export function EntityTasksMeetings({ entityType, entityId, clientId }: Props) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const linkField = entityType === "lead" ? "lead_id" : "deal_id";
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [openEventId, setOpenEventId] = useState<string | null>(null);
  // Открыть задачу через URL (?taskId=...) на роуте /crm — переживает обновление страницы
  const openTask = (id: string) => navigate({ search: (prev: Record<string, unknown>) => ({ ...prev, taskId: id }) } as never);
  const [eventOpen, setEventOpen] = useState(false);

  const load = useCallback(async () => {
    const [{ data: t }, { data: e }] = await Promise.all([
      supabase.from("tasks").select("id,title,status,due_date,assignee_id").eq(linkField, entityId).order("created_at", { ascending: false }),
      supabase.from("calendar_events").select("id,title,event_type,starts_at,ends_at,location,owner_id").eq(linkField, entityId).order("starts_at", { ascending: true }),
    ]);
    setTasks((t ?? []) as TaskRow[]);
    setEvents((e ?? []) as EventRow[]);
  }, [linkField, entityId]);

  useEffect(() => { load(); }, [load]);

  // Когда задачу закрыли (taskId исчез из URL) — обновляем список задач сущности
  const search = useSearch({ strict: false }) as { taskId?: string };
  const prevTaskId = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (prevTaskId.current && !search.taskId) load();
    prevTaskId.current = search.taskId;
  }, [search.taskId, load]);

  // Создаём черновик задачи (привязан к лиду/сделке и клиенту) и открываем полное окно — как на странице «Задачи»
  async function createTaskDraft() {
    if (!user) return;
    const { data: boards } = await supabase
      .from("task_boards").select("id").order("position").order("created_at").limit(1);
    const boardId = boards?.[0]?.id ?? null;
    let status = "todo";
    if (boardId) {
      const { data: st } = await supabase
        .from("task_statuses").select("key").eq("board_id", boardId).order("position").limit(1);
      if (st?.[0]?.key) status = st[0].key;
    }
    const { data, error } = await supabase.from("tasks").insert({
      title: "Новая задача",
      status,
      board_id: boardId,
      created_by: user.id,
      assignee_id: user.id,
      client_id: clientId,
      [linkField]: entityId,
    } as never).select("id").single();
    if (error) return toast.error(translateError(error));
    await load();
    openTask((data as { id: string }).id);
  }

  async function deleteTask(id: string) {
    if (!confirm("Удалить задачу?")) return;
    const { error } = await supabase.from("tasks").delete().eq("id", id);
    if (error) return toast.error(translateError(error));
    setTasks((prev) => prev.filter((t) => t.id !== id));
    toast.success("Задача удалена");
  }

  return (
    <div className="space-y-6">
      {/* Meetings */}
      <section className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-primary" /> Встречи и события
            <Badge variant="secondary" className="rounded-full">{events.length}</Badge>
          </h3>
          <Button size="sm" onClick={() => setEventOpen(true)} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" /> Запланировать
          </Button>
        </div>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">Событий пока нет</p>
        ) : (
          <ul className="space-y-2">
            {events.map((ev) => (
              <li key={ev.id}>
                <button
                  onClick={() => setOpenEventId(ev.id)}
                  className="w-full text-left rounded-lg border bg-background hover:border-primary/50 hover:shadow-sm transition-all p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm truncate">{ev.title}</p>
                      <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mt-1 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{fmtKemerovo(ev.starts_at)}</span>
                        {ev.location && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{ev.location}</span>}
                      </div>
                    </div>
                    <Badge variant="outline" className="shrink-0 text-[10px]">
                      {EVENT_TYPES.find((t) => t.value === ev.event_type)?.label ?? ev.event_type}
                    </Badge>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Tasks */}
      <section className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <CheckSquare className="h-4 w-4 text-primary" /> Задачи
            <Badge variant="secondary" className="rounded-full">{tasks.length}</Badge>
          </h3>
          <Button size="sm" onClick={createTaskDraft} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" /> Добавить задачу
          </Button>
        </div>
        {tasks.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">Задач пока нет</p>
        ) : (
          <ul className="space-y-2">
            {tasks.map((t) => (
              <li
                key={t.id}
                className="flex items-stretch gap-1 rounded-lg border bg-background hover:border-primary/50 hover:shadow-sm transition-all"
              >
                <button
                  onClick={() => openTask(t.id)}
                  className="flex-1 min-w-0 text-left p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm truncate">{t.title}</p>
                      {t.due_date && (
                        <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                          <Clock className="h-3 w-3" />{fmtKemerovo(t.due_date)}
                        </p>
                      )}
                    </div>
                    <Badge
                      variant="outline"
                      className={`shrink-0 text-[10px] ${t.status === "done" ? "bg-green-500/10 text-green-700 border-green-500/30" : t.status === "cancelled" ? "bg-destructive/10 text-destructive border-destructive/30" : "bg-amber-500/10 text-amber-700 border-amber-500/30"}`}
                    >
                      {TASK_STATUSES.find((s) => s.value === t.status)?.label ?? t.status}
                    </Badge>
                  </div>
                </button>
                <button
                  onClick={() => deleteTask(t.id)}
                  className="shrink-0 px-3 text-muted-foreground hover:text-destructive transition-colors"
                  title="Удалить задачу"
                  aria-label="Удалить задачу"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CreateEventInline
        open={eventOpen}
        onOpenChange={setEventOpen}
        entityField={linkField}
        entityId={entityId}
        onCreated={load}
      />
      <EventDetailDialog
        eventId={openEventId}
        open={!!openEventId}
        onOpenChange={(o) => !o && setOpenEventId(null)}
        onChanged={load}
        typeOptions={EVENT_TYPES}
      />
    </div>
  );
}

function CreateEventInline({
  open, onOpenChange, entityField, entityId, onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  entityField: "lead_id" | "deal_id";
  entityId: string;
  onCreated: () => void;
}) {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [eventType, setEventType] = useState("meeting");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [duration, setDuration] = useState<string>("60"); // minutes; "0" = ручной
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle(""); setEventType("meeting"); setStartsAt(""); setEndsAt("");
      setDuration("60");
      setLocation(""); setDescription(""); setOwnerId(user?.id ?? null);
    }
  }, [open, user]);

  // Авто-окончание по выбранной длительности
  useEffect(() => {
    if (!startsAt || duration === "0") return;
    const start = new Date(startsAt);
    if (isNaN(start.getTime())) return;
    const end = new Date(start.getTime() + parseInt(duration, 10) * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    setEndsAt(`${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}`);
  }, [startsAt, duration]);

  async function submit() {
    if (!user || !title.trim() || !startsAt) return;
    setSaving(true);
    const payload: Record<string, unknown> = {
      title: title.trim(),
      event_type: eventType,
      starts_at: fromKemerovo(startsAt) ?? new Date(startsAt).toISOString(),
      ends_at: fromKemerovo(endsAt),
      location: location || null,
      description: description || null,
      owner_id: ownerId,
      created_by: user.id,
      [entityField]: entityId,
    };
    const { error } = await supabase.from("calendar_events").insert(payload as never);
    setSaving(false);
    if (error) return toast.error(translateError(error));
    toast.success("Событие создано — отображается в календаре");
    onOpenChange(false);
    onCreated();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Запланировать встречу</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Label>Название *</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label>Тип</Label>
            <select className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              value={eventType} onChange={(e) => setEventType(e.target.value)}>
              {EVENT_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Начало *</Label>
              <Input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Длительность</Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              >
                <option value="30">30 минут</option>
                <option value="60">1 час</option>
                <option value="120">2 часа</option>
                <option value="240">4 часа</option>
                <option value="480">8 часов (день)</option>
                <option value="0">Ручной ввод</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Конец</Label>
            <Input
              type="datetime-local"
              value={endsAt}
              onChange={(e) => { setEndsAt(e.target.value); setDuration("0"); }}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Место</Label>
            <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Адрес, ссылка на Zoom..." />
          </div>
          <div className="space-y-1.5">
            <Label>Ответственный</Label>
            <AssigneePicker value={ownerId} onChange={setOwnerId} />
          </div>
          <div className="space-y-1.5">
            <Label>Описание</Label>
            <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button onClick={submit} disabled={saving || !title.trim() || !startsAt}>Запланировать</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
