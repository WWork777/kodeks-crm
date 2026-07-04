import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ChevronLeft, ChevronRight, AlertTriangle, Plus } from "lucide-react";
import {
  addMonths, subMonths, startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  eachDayOfInterval, format, isSameMonth, isSameDay, isToday,
  addWeeks, subWeeks, addDays, subDays,
} from "date-fns";
import { ru } from "date-fns/locale";
import { cn } from "@/lib/utils";

export interface CalendarItem {
  id: string;
  title: string;
  date: Date;
  endDate?: Date;
  ownerId?: string | null;
  badge?: string;
  meta?: string;
  description?: string;
  color?: "primary" | "success" | "danger" | "warning";
}

const DOTS = {
  primary: "bg-primary",
  success: "bg-emerald-500",
  danger: "bg-rose-500",
  warning: "bg-amber-500",
} as const;

const BARS = {
  primary: "bg-primary/15 text-primary border-primary/30",
  success: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  danger: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
  warning: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
} as const;

interface Legend { label: string; color: keyof typeof DOTS; }
type View = "month" | "week" | "day";

function detectConflicts(items: CalendarItem[]): Set<string> {
  const conflicts = new Set<string>();
  const byOwner: Record<string, CalendarItem[]> = {};
  items.forEach((it) => {
    const k = it.ownerId ?? "_none_";
    (byOwner[k] ??= []).push(it);
  });
  Object.entries(byOwner).forEach(([k, arr]) => {
    if (k === "_none_") return;
    for (let i = 0; i < arr.length; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        const a = arr[i], b = arr[j];
        const aEnd = a.endDate ?? new Date(a.date.getTime() + 60 * 60 * 1000);
        const bEnd = b.endDate ?? new Date(b.date.getTime() + 60 * 60 * 1000);
        if (a.date < bEnd && b.date < aEnd) {
          conflicts.add(a.id); conflicts.add(b.id);
        }
      }
    }
  });
  return conflicts;
}

export function EventsCalendar({
  items, emptyText = "Нет событий", legend, onItemClick, onAddForDay,
}: {
  items: CalendarItem[];
  emptyText?: string;
  legend?: Legend[];
  onItemClick?: (id: string) => void;
  onAddForDay?: (date: Date) => void;
}) {
  const [cursor, setCursor] = useState(new Date());
  const [selected, setSelected] = useState<Date | null>(new Date());
  const [view, setView] = useState<View>("month");
  const [dayModal, setDayModal] = useState<Date | null>(null);

  const conflicts = useMemo(() => detectConflicts(items), [items]);

  const days = useMemo(() => {
    if (view === "month") {
      const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 });
      const end = endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 });
      return eachDayOfInterval({ start, end });
    }
    if (view === "week") {
      const start = startOfWeek(cursor, { weekStartsOn: 1 });
      const end = endOfWeek(cursor, { weekStartsOn: 1 });
      return eachDayOfInterval({ start, end });
    }
    return [cursor];
  }, [cursor, view]);

  const itemsByDay = useMemo(() => {
    const m = new Map<string, CalendarItem[]>();
    for (const it of items) {
      const key = format(it.date, "yyyy-MM-dd");
      const arr = m.get(key) ?? [];
      arr.push(it);
      m.set(key, arr);
    }
    return m;
  }, [items]);

  const selectedItems = selected
    ? (itemsByDay.get(format(selected, "yyyy-MM-dd")) ?? []).sort((a, b) => +a.date - +b.date)
    : [];

  const next = () => setCursor((c) => view === "month" ? addMonths(c, 1) : view === "week" ? addWeeks(c, 1) : addDays(c, 1));
  const prev = () => setCursor((c) => view === "month" ? subMonths(c, 1) : view === "week" ? subWeeks(c, 1) : subDays(c, 1));

  const headerLabel = view === "month"
    ? `${format(cursor, "LLLL", { locale: ru })} ${format(cursor, "yyyy")}`
    : view === "week"
    ? `${format(startOfWeek(cursor, { weekStartsOn: 1 }), "d MMM", { locale: ru })} – ${format(endOfWeek(cursor, { weekStartsOn: 1 }), "d MMM yyyy", { locale: ru })}`
    : format(cursor, "d MMMM yyyy", { locale: ru });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" onClick={prev}><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="outline" size="icon" onClick={next}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <h2 className="text-xl font-bold capitalize">{headerLabel}</h2>
        <div className="flex rounded-md border overflow-hidden ml-2">
          {(["month", "week", "day"] as View[]).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={cn("px-3 py-1.5 text-xs font-medium uppercase", view === v ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted")}
            >
              {v === "month" ? "Месяц" : v === "week" ? "Неделя" : "День"}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3">
          {legend?.map((l) => (
            <div key={l.label} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={cn("h-2 w-2 rounded-full", DOTS[l.color])} />
              <span className="uppercase tracking-wide">{l.label}</span>
            </div>
          ))}
          {conflicts.size > 0 && (
            <span className="flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400">
              <AlertTriangle className="h-3.5 w-3.5" /> {conflicts.size / 2 | 0} конфликт{(conflicts.size / 2 | 0) === 1 ? "" : "ов"}
            </span>
          )}
          <Button variant="outline" onClick={() => { const t = new Date(); setCursor(t); setSelected(t); }}>Сегодня</Button>
        </div>
      </div>

      {view === "month" && (
        <>
          <div className="grid grid-cols-7 border-b">
            {["пн", "вт", "ср", "чт", "пт", "сб", "вс"].map((d) => (
              <div key={d} className="py-2 text-center text-xs uppercase tracking-widest text-muted-foreground">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px rounded-lg overflow-hidden bg-border border">
            {days.map((day) => {
              const key = format(day, "yyyy-MM-dd");
              const dayItems = (itemsByDay.get(key) ?? []).sort((a, b) => +a.date - +b.date);
              const inMonth = isSameMonth(day, cursor);
              const sel = selected && isSameDay(day, selected);
              const today = isToday(day);
              const visible = dayItems.slice(0, 3);
              const more = dayItems.length - visible.length;
              return (
                <div
                  key={key}
                  role="button"
                  tabIndex={0}
                  onClick={() => { setSelected(day); setDayModal(day); }}
                  onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setSelected(day); setDayModal(day); } }}
                  className={cn(
                    "min-h-[84px] sm:min-h-[130px] bg-background p-1 sm:p-1.5 text-left transition-colors hover:bg-muted/50 cursor-pointer",
                    !inMonth && "opacity-40",
                    sel && "ring-2 ring-primary ring-inset",
                  )}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium", today && "bg-primary text-primary-foreground")}>
                      {format(day, "d")}
                    </span>
                  </div>

                  {/* Mobile: компактные строки с названиями (как в системном календаре) */}
                  <div className="sm:hidden space-y-0.5">
                    {dayItems.slice(0, 3).map((it) => (
                      <div
                        key={it.id}
                        className={cn(
                          "rounded-sm px-1 py-0.5 text-[9px] leading-tight",
                          BARS[it.color ?? "primary"],
                          conflicts.has(it.id) && "ring-1 ring-rose-500",
                        )}
                      >
                        <span className="line-clamp-2 font-medium">{it.title}</span>
                      </div>
                    ))}
                    {dayItems.length > 3 && <div className="text-[9px] leading-none text-muted-foreground px-1">+{dayItems.length - 3}</div>}
                  </div>

                  {/* Desktop: полные бары */}
                  <div className="hidden sm:block space-y-1">
                    {visible.map((it) => {
                      const time = format(it.date, "HH:mm");
                      const endTime = it.endDate ? format(it.endDate, "HH:mm") : null;
                      return (
                        <div
                          key={it.id}
                          title={`${time}${endTime ? `–${endTime}` : ""} · ${it.title}`}
                          onClick={(e) => { if (onItemClick) { e.stopPropagation(); onItemClick(it.id); } }}
                          className={cn(
                            "rounded border px-1.5 py-1 text-[10px] leading-tight",
                            BARS[it.color ?? "primary"],
                            conflicts.has(it.id) && "ring-1 ring-rose-500",
                            onItemClick && "cursor-pointer hover:opacity-80",
                          )}
                        >
                          <div className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-1">
                            <span className="font-bold tabular-nums shrink-0 inline-flex items-center gap-1">
                              {time}
                              {conflicts.has(it.id) && <AlertTriangle className="h-3 w-3 text-rose-500 shrink-0" />}
                            </span>
                            <span className="font-semibold uppercase tracking-wide line-clamp-2 sm:truncate sm:flex-1">{it.title}</span>
                          </div>
                        </div>
                      );
                    })}
                    {more > 0 && <div className="text-[10px] text-muted-foreground px-1.5">+ ещё {more}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {view === "week" && (
        <div className="rounded-lg border overflow-x-auto">
          <div className="grid grid-cols-[48px_repeat(7,minmax(80px,1fr))] sm:grid-cols-[60px_repeat(7,1fr)] border-b bg-muted/30 min-w-[620px] sm:min-w-0">
            <div />
            {days.map((day) => {
              const today = isToday(day);
              const sel = selected && isSameDay(day, selected);
              return (
                <button
                  key={+day}
                  onClick={() => setSelected(day)}
                  className={cn("py-2 text-center text-xs border-l hover:bg-muted/50 transition-colors", sel && "bg-primary/10")}
                >
                  <div className="uppercase tracking-widest text-muted-foreground">{format(day, "EEE", { locale: ru })}</div>
                  <div className={cn("inline-flex h-6 min-w-6 px-1.5 items-center justify-center rounded-full text-sm font-semibold mt-0.5", today && "bg-primary text-primary-foreground")}>
                    {format(day, "d")}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="max-h-[640px] overflow-y-auto min-w-[620px] sm:min-w-0">
            {Array.from({ length: 15 }).map((_, idx) => {
              const h = idx + 7;
              return (
                <div key={h} className="grid grid-cols-[48px_repeat(7,minmax(80px,1fr))] sm:grid-cols-[60px_repeat(7,1fr)] border-t first:border-t-0 min-h-[56px]">
                  <div className="text-[11px] text-muted-foreground tabular-nums px-2 pt-1">{String(h).padStart(2, "0")}:00</div>
                  {days.map((day) => {
                    const dayItems = (itemsByDay.get(format(day, "yyyy-MM-dd")) ?? []).filter((it) => it.date.getHours() === h);
                    return (
                      <div key={+day} className="border-l p-1 space-y-1 min-w-0 overflow-hidden">
                        {dayItems.map((it) => (
                          <div key={it.id}
                            onClick={() => onItemClick?.(it.id)}
                            title={`${format(it.date, "HH:mm")} · ${it.title}`}
                            className={cn("rounded border px-1.5 py-1 text-[10px] leading-tight min-w-0", BARS[it.color ?? "primary"], conflicts.has(it.id) && "ring-1 ring-rose-500", onItemClick && "cursor-pointer hover:opacity-80")}>
                            <div className="font-bold tabular-nums">{format(it.date, "HH:mm")}{it.endDate ? `–${format(it.endDate, "HH:mm")}` : ""}</div>
                            <div className="line-clamp-2 break-words font-semibold">{it.title}</div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {view === "day" && (
        <div className="rounded-lg border divide-y max-h-[640px] overflow-y-auto">
          {Array.from({ length: 15 }).map((_, idx) => {
            const h = idx + 7;
            const hourItems = ((itemsByDay.get(format(cursor, "yyyy-MM-dd")) ?? []) as CalendarItem[]).filter((it) => it.date.getHours() === h);
            return (
              <div key={h} className="flex gap-3 px-3 py-2">
                <div className="w-14 text-xs text-muted-foreground tabular-nums pt-0.5">{String(h).padStart(2, "0")}:00</div>
                <div className="flex-1 space-y-1 min-h-[36px] min-w-0">
                  {hourItems.map((it) => (
                    <div key={it.id}
                      onClick={() => onItemClick?.(it.id)}
                      className={cn("rounded border px-2 py-1.5 text-xs flex items-center gap-2 min-w-0", BARS[it.color ?? "primary"], conflicts.has(it.id) && "ring-1 ring-rose-500", onItemClick && "cursor-pointer hover:opacity-80")}>
                      <span className="font-bold tabular-nums shrink-0">{format(it.date, "HH:mm")}{it.endDate ? `–${format(it.endDate, "HH:mm")}` : ""}</span>
                      <span className="truncate font-medium">{it.title}</span>
                      {it.badge && <span className="ml-auto text-[10px] uppercase tracking-wide opacity-70">{it.badge}</span>}
                      {conflicts.has(it.id) && <AlertTriangle className="h-3 w-3 text-rose-500" />}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {view === "month" && selected && (
        <div className="rounded-lg border p-4">
          <h3 className="mb-3 font-semibold">{format(selected, "d MMMM yyyy", { locale: ru })}</h3>
          {selectedItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">{emptyText}</p>
          ) : (
            <ul className="divide-y">
              {selectedItems.map((it) => (
                <li key={it.id}
                  onClick={() => onItemClick?.(it.id)}
                  className={cn("flex items-center justify-between py-2.5", onItemClick && "cursor-pointer hover:bg-muted/40 -mx-2 px-2 rounded")}>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={cn("h-2 w-2 rounded-full shrink-0", DOTS[it.color ?? "primary"])} />
                    <div className="min-w-0">
                      <p className="font-medium truncate flex items-center gap-1">
                        {it.title}
                        {conflicts.has(it.id) && <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />}
                      </p>
                      {it.description && <p className="text-xs text-foreground/80 mt-0.5 line-clamp-2">{it.description}</p>}
                      {it.meta && <p className="text-xs text-muted-foreground">{it.meta}</p>}
                    </div>
                  </div>
                  {it.badge && <span className="text-sm font-semibold tabular-nums">{it.badge}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Модалка дня — список событий + добавить */}
      <Dialog open={!!dayModal} onOpenChange={(o) => !o && setDayModal(null)}>
        <DialogContent className="max-w-md w-full p-0 overflow-hidden !flex flex-col max-h-[80vh] rounded-2xl">
          {dayModal && (() => {
            const dayEvents = (itemsByDay.get(format(dayModal, "yyyy-MM-dd")) ?? []).sort((a, b) => +a.date - +b.date);
            return (
              <>
                <div className="border-b px-5 py-4 pr-12 shrink-0">
                  <div className="text-2xl font-bold leading-none">{format(dayModal, "d")}</div>
                  <div className="text-sm text-muted-foreground capitalize">{format(dayModal, "EEEE, LLLL", { locale: ru })}</div>
                </div>

                <div className="flex-1 overflow-y-auto min-h-0 p-3">
                  {dayEvents.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">{emptyText}</p>
                  ) : (
                    <ul className="space-y-1">
                      {dayEvents.map((it) => (
                        <li key={it.id}
                          onClick={() => { onItemClick?.(it.id); setDayModal(null); }}
                          className={cn("flex items-start gap-3 rounded-lg px-3 py-2.5", onItemClick && "cursor-pointer hover:bg-muted/50")}>
                          <span className="text-sm font-bold tabular-nums pt-0.5 w-12 shrink-0 text-muted-foreground">{format(it.date, "HH:mm")}</span>
                          <span className={cn("mt-1 h-3 w-1 rounded-full shrink-0", DOTS[it.color ?? "primary"])} />
                          <div className="min-w-0 flex-1">
                            <div className="font-medium leading-snug flex items-center gap-1">
                              {it.title}
                              {conflicts.has(it.id) && <AlertTriangle className="h-3.5 w-3.5 text-rose-500 shrink-0" />}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {format(it.date, "HH:mm")}{it.endDate ? ` – ${format(it.endDate, "HH:mm")}` : ""}
                              {it.badge ? ` · ${it.badge}` : ""}
                            </div>
                            {it.description && <div className="text-xs text-foreground/70 mt-0.5 line-clamp-2">{it.description}</div>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {onAddForDay && (
                  <div className="border-t p-3 shrink-0">
                    <Button className="w-full gap-1.5" onClick={() => { const d = dayModal; setDayModal(null); onAddForDay(d); }}>
                      <Plus className="h-4 w-4" /> Добавить событие на {format(dayModal, "d MMM", { locale: ru })}
                    </Button>
                  </div>
                )}
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
