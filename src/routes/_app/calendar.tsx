import { useEffect, useState, useCallback, useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { CreateRecordDialog } from "@/components/CreateRecordDialog";
import { EventsCalendar } from "@/components/EventsCalendar";
import { AssigneePicker } from "@/components/AssigneePicker";
import { EventDetailDialog } from "@/components/EventDetailDialog";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Plus, Calendar as CalendarIcon, Users } from "lucide-react";

export const Route = createFileRoute("/_app/calendar")({
  component: CalendarPage,
});

const EVENT_TYPES = [
  { value: "hearing", label: "С/З" },
  { value: "meeting", label: "Встреча" },
  { value: "deadline", label: "Дедлайн" },
  { value: "call", label: "Звонок" },
  { value: "other", label: "Другое" },
];

interface Ev { id: string; title: string; event_type: string; starts_at: string; ends_at: string | null; location: string | null; owner_id: string | null; description: string | null; deal_id: string | null; lead_id: string | null; }
interface Deal { id: string; title: string; }
interface Lead { id: string; name: string; }

function CalendarPage() {
  const [events, setEvents] = useState<Ev[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [filterUser, setFilterUser] = useState<string | null>(null);
  const [filterLink, setFilterLink] = useState<string>("all");
  const [openEventId, setOpenEventId] = useState<string | null>(null);
  const [createDay, setCreateDay] = useState<Date | null>(null);

  const [offline, setOffline] = useState(false);

  const loadE = useCallback(async () => {
    try {
      const { data, error } = await supabase.from("calendar_events").select("id,title,event_type,starts_at,ends_at,location,owner_id,description,deal_id,lead_id").order("starts_at");
      if (error) throw error;
      const rows = (data ?? []) as Ev[];
      setEvents(rows);
      // сохраняем последнее расписание для офлайн-просмотра (напр. в суде без интернета)
      try { localStorage.setItem("kodeks_cal_events", JSON.stringify(rows)); } catch { /* quota */ }
    } catch {
      // офлайн/ошибка — показываем последнее сохранённое
      try {
        const cached = JSON.parse(localStorage.getItem("kodeks_cal_events") || "null");
        if (Array.isArray(cached)) setEvents(cached as Ev[]);
      } catch { /* ignore */ }
    }
  }, []);

  const loadD = useCallback(async () => {
    const { data } = await supabase.from("deals").select("id,title").order("created_at", { ascending: false }).limit(1000);
    setDeals((data ?? []) as Deal[]);
  }, []);
  const loadL = useCallback(async () => {
    const { data } = await supabase.from("leads").select("id,name").order("created_at", { ascending: false }).limit(1000);
    setLeads((data ?? []) as Lead[]);
  }, []);
  useEffect(() => { loadE(); loadD(); loadL(); }, [loadE, loadD, loadL]);

  // Мгновенно показать последнее сохранённое расписание (до/без сети), затем обновить сетью
  useEffect(() => {
    try {
      const cached = JSON.parse(localStorage.getItem("kodeks_cal_events") || "null");
      if (Array.isArray(cached) && cached.length) setEvents((cur) => (cur.length ? cur : (cached as Ev[])));
    } catch { /* ignore */ }
  }, []);

  // Индикатор офлайна + автообновление при возврате сети
  useEffect(() => {
    const upd = () => setOffline(typeof navigator !== "undefined" && !navigator.onLine);
    upd();
    const on = () => { setOffline(false); loadE(); loadD(); loadL(); };
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, [loadE, loadD, loadL]);

  const filteredEvents = useMemo(() => events.filter((e) => {
    if (filterUser && e.owner_id !== filterUser) return false;
    if (filterLink === "all") return true;
    if (filterLink.startsWith("deal:")) return e.deal_id === filterLink.slice(5);
    if (filterLink.startsWith("lead:")) return e.lead_id === filterLink.slice(5);
    return true;
  }), [events, filterUser, filterLink]);

  const dealsById = useMemo(() => new Map(deals.map((d) => [d.id, d.title])), [deals]);
  const leadsById = useMemo(() => new Map(leads.map((l) => [l.id, l.name])), [leads]);

  const eventItems = filteredEvents.map((e) => {
    const linkLabel = e.deal_id ? `Сделка: ${dealsById.get(e.deal_id) ?? "—"}` : e.lead_id ? `Лид: ${leadsById.get(e.lead_id) ?? "—"}` : "";
    return {
      id: e.id, title: e.title, date: new Date(e.starts_at),
      endDate: e.ends_at ? new Date(e.ends_at) : undefined,
      ownerId: e.owner_id,
      color: "primary" as const,
      badge: EVENT_TYPES.find((t) => t.value === e.event_type)?.label,
      description: [linkLabel, e.description].filter(Boolean).join(" · ") || undefined,
      meta: `${format(new Date(e.starts_at), "HH:mm", { locale: ru })}${e.location ? ` · ${e.location}` : ""}`,
    };
  });

  return (
    <div className="space-y-6">
      {offline && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <CalendarIcon className="h-4 w-4 shrink-0" />
          Нет интернета — показано последнее сохранённое расписание (только просмотр). Данные обновятся автоматически, когда появится связь.
        </div>
      )}
      <div>
        <h1 className="text-4xl font-bold tracking-tight gradient-text inline-block">Календарь</h1>
        <p className="text-muted-foreground">События и заседания</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5 min-w-[220px]">
          <Label className="text-xs">Фильтр по сотруднику</Label>
          <AssigneePicker value={filterUser} onChange={setFilterUser} placeholder="Все сотрудники" />
        </div>
        <div className="space-y-1.5 min-w-[260px]">
          <Label className="text-xs">Фильтр по сделке / лиду</Label>
          <select
            value={filterLink}
            onChange={(e) => setFilterLink(e.target.value)}
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
          >
            <option value="all">Все</option>
            <optgroup label="Сделки">
              {deals.map((d) => <option key={d.id} value={`deal:${d.id}`}>{d.title}</option>)}
            </optgroup>
            <optgroup label="Лиды">
              {leads.map((l) => <option key={l.id} value={`lead:${l.id}`}>{l.name}</option>)}
            </optgroup>
          </select>
        </div>
      </div>

      {(() => {
        const eventFields = (defaultType: string) => [
          { name: "title", label: "Название", required: true },
          { name: "event_type", label: "Тип", type: "select" as const, defaultValue: defaultType, options: EVENT_TYPES },
          { name: "starts_at", label: "Начало", type: "datetime-local" as const, required: true },
          { name: "ends_at", label: "Конец", type: "datetime-local" as const },
          { name: "location", label: "Место" },
          { name: "deal_id", label: "Сделка (опционально)", type: "select" as const, options: deals.map((d) => ({ value: d.id, label: d.title })) },
          { name: "lead_id", label: "Лид (опционально)", type: "select" as const, options: leads.map((l) => ({ value: l.id, label: l.name })) },
          { name: "description", label: "Описание", type: "textarea" as const },
        ];
        const menuItemCls = "flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted text-left";
        return (
          <div className="flex justify-end">
            <Popover>
              <PopoverTrigger asChild>
                <Button className="gap-1.5"><Plus className="h-4 w-4" /> Создать</Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-56 p-1">
                <CreateRecordDialog
                  table="calendar_events" title="Новое событие" onCreated={loadE} fields={eventFields("hearing")}
                  trigger={<button className={menuItemCls}><CalendarIcon className="h-4 w-4 text-primary" /> Событие</button>}
                />
                <CreateRecordDialog
                  table="calendar_events" title="Новая встреча" onCreated={loadE} fields={eventFields("meeting")}
                  trigger={<button className={menuItemCls}><Users className="h-4 w-4 text-primary" /> Встреча</button>}
                />
              </PopoverContent>
            </Popover>
          </div>
        );
      })()}

      <EventsCalendar
        items={eventItems}
        onItemClick={(id) => setOpenEventId(id)}
        onAddForDay={(d) => setCreateDay(d)}
        legend={[
          { label: "Событие", color: "primary" },
        ]}
      />

      <CreateRecordDialog
        table="calendar_events"
        title={createDay ? `Новое событие · ${format(createDay, "d MMMM", { locale: ru })}` : "Новое событие"}
        onCreated={loadE}
        open={!!createDay}
        onOpenChange={(o) => !o && setCreateDay(null)}
        fields={[
          { name: "title", label: "Название", required: true },
          { name: "event_type", label: "Тип", type: "select", defaultValue: "hearing", options: EVENT_TYPES },
          { name: "starts_at", label: "Начало", type: "datetime-local", required: true, defaultValue: createDay ? format(createDay, "yyyy-MM-dd'T'09:00") : "" },
          { name: "ends_at", label: "Конец", type: "datetime-local", defaultValue: createDay ? format(createDay, "yyyy-MM-dd'T'10:00") : "" },
          { name: "location", label: "Место" },
          { name: "deal_id", label: "Сделка (опционально)", type: "select", options: deals.map((d) => ({ value: d.id, label: d.title })) },
          { name: "lead_id", label: "Лид (опционально)", type: "select", options: leads.map((l) => ({ value: l.id, label: l.name })) },
          { name: "description", label: "Описание", type: "textarea" },
        ]}
      />

      <EventDetailDialog
        eventId={openEventId}
        open={!!openEventId}
        onOpenChange={(o) => !o && setOpenEventId(null)}
        onChanged={loadE}
        typeOptions={EVENT_TYPES}
        deals={deals}
        leads={leads}
      />
    </div>
  );
}
