import { useEffect, useState, useMemo, memo, useCallback, useRef } from "react";
import { createFileRoute, useNavigate, getRouteApi } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ClientPicker } from "@/components/ClientPicker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { AssigneePicker } from "@/components/AssigneePicker";
import { TaskComments } from "@/components/TaskComments";
import { EditClientDialog, type Client } from "@/routes/_app/clients";
import { markSeen } from "@/lib/notifications";
import { Plus, X, CalendarDays, User, Trash2, Settings2, Pencil, Check, ChevronsUpDown, Flame, MoreHorizontal, Play, CircleDot, Briefcase, Building2, Clock, Hash, ExternalLink, Video, UserPlus, Search as SearchIcon, PanelRightOpen, Eye, FileText, Paperclip, CheckSquare, FolderKanban, Users, Bell, Link2, GitBranch, BarChart3, Timer, Tag } from "lucide-react";
import {
  DndContext, DragOverlay, PointerSensor, pointerWithin,
  useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { createPortal } from "react-dom";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { UserAvatar } from "@/components/UserAvatar";

import { z } from "zod";

export const Route = createFileRoute("/_app/tasks")({
  validateSearch: (s) => z.object({ taskId: z.string().optional() }).parse(s),
  component: TasksPage,
});

interface Board { id: string; name: string }
interface Status { id: string; board_id: string; key: string; name: string; color: string | null; position: number }
interface Task {
  id: string; title: string; description: string | null;
  status: string; due_date: string | null; client_id: string | null; board_id: string | null;
  assignee_id: string | null;
  created_by: string | null;
  deal_id: string | null;
  lead_id: string | null;
  priority: string | null;
}
interface ClientLite { id: string; name: string }
interface ProfileLite { id: string; full_name: string | null; email: string | null; avatar_url?: string | null }
interface DealLite { id: string; title: string; client_name?: string | null }

const COLORS = ["#64748b", "#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6"];

const DEFAULT_STATUSES = [
  { key: "todo", name: "К выполнению", color: "#64748b" },
  { key: "in_progress", name: "В работе", color: "#3b82f6" },
  { key: "done", name: "Готово", color: "#10b981" },
];

const RELATION_CHUNK_SIZE = 80;

type ViewMode = "board" | "deadline";

const DEADLINE_BUCKETS = [
  { id: "overdue", title: "Просрочены", color: "#ef4444" },
  { id: "today", title: "На сегодня", color: "#f59e0b" },
  { id: "tomorrow", title: "На завтра", color: "#eab308" },
  { id: "week", title: "На этой неделе", color: "#3b82f6" },
  { id: "next_week", title: "На следующей неделе", color: "#8b5cf6" },
  { id: "later", title: "Больше двух недель", color: "#64748b" },
  { id: "done", title: "Завершены", color: "#10b981" },
] as const;

// Кемерово = UTC+7 (Asia/Krasnoyarsk)
const KEMEROVO_OFFSET_MS = 7 * 60 * 60 * 1000;
// Возвращает полночь "сегодня" по Кемерово в виде UTC-таймстемпа
function startOfTodayKemerovo(nowMs = Date.now()): number {
  const nowK = new Date(nowMs + KEMEROVO_OFFSET_MS);
  const y = nowK.getUTCFullYear();
  const m = nowK.getUTCMonth();
  const d = nowK.getUTCDate();
  return Date.UTC(y, m, d) - KEMEROVO_OFFSET_MS;
}

// Полночь понедельника текущей недели по Кемерово (неделя начинается с понедельника)
function startOfWeekKemerovo(nowMs = Date.now()): number {
  const startOfToday = startOfTodayKemerovo(nowMs);
  const dow = new Date(startOfToday + KEMEROVO_OFFSET_MS).getUTCDay(); // 0=вс..6=сб
  const daysFromMonday = (dow + 6) % 7;
  return startOfToday - daysFromMonday * 24 * 60 * 60 * 1000;
}

function bucketFor(t: Task, nowMs = Date.now()): typeof DEADLINE_BUCKETS[number]["id"] | null {
  if (t.status === "done") return "done";
  if (t.status === "cancelled") return null;
  const startOfToday = startOfTodayKemerovo(nowMs);
  const endOfToday = startOfToday + 24 * 60 * 60 * 1000;
  const endOfTomorrow = startOfToday + 2 * 24 * 60 * 60 * 1000;
  // границы недель — по календарю (до конца текущей/следующей недели, пн-вс), а не «+7/+14 дней»
  const startOfWeek = startOfWeekKemerovo(nowMs);
  const endOfThisWeek = startOfWeek + 7 * 24 * 60 * 60 * 1000;
  const endOfNextWeek = startOfWeek + 14 * 24 * 60 * 60 * 1000;
  if (!t.due_date) return "later";
  const due = new Date(t.due_date).getTime();
  if (due <= nowMs) return "overdue";
  if (due < endOfToday) return "today";
  if (due < endOfTomorrow) return "tomorrow";
  if (due < endOfThisWeek) return "week";
  if (due < endOfNextWeek) return "next_week";
  return "later";
}

// Парсит строку datetime-local ("2026-05-21T14:00") как время по Кемерово
export function parseKemerovoLocal(s: string): string | null {
  if (!s) return null;
  // s = YYYY-MM-DDTHH:MM (или с :SS)
  const withSec = s.length === 16 ? s + ":00" : s;
  return new Date(withSec + "+07:00").toISOString();
}

// Форматирует UTC-таймстемп в строку "d MMM HH:mm" по Кемерово
function formatKemerovo(iso: string): string {
  const d = new Date(new Date(iso).getTime() + KEMEROVO_OFFSET_MS);
  const months = ["янв","фев","мар","апр","мая","июн","июл","авг","сен","окт","ноя","дек"];
  const day = d.getUTCDate();
  const mon = months[d.getUTCMonth()];
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${day} ${mon} ${hh}:${mm}`;
}

function TasksPage() {
  const { user, teamId } = useAuth();
  const [boards, setBoards] = useState<Board[]>([]);
  const [boardId, setBoardId] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [clients, setClients] = useState<Record<string, ClientLite>>({});
  const [profiles, setProfiles] = useState<Record<string, ProfileLite>>({});
  const [deals, setDeals] = useState<Record<string, DealLite>>({});
  const clientsRef = useRef<Record<string, ClientLite>>({});
  const profilesRef = useRef<Record<string, ProfileLite>>({});
  const dealsRef = useRef<Record<string, DealLite>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  // карточка клиента поверх страницы задач (открывается из задачи, при закрытии остаёмся здесь же)
  const [viewClient, setViewClient] = useState<Client | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [search, setSearch] = useState("");
  const [filterAssignee, setFilterAssignee] = useState<string | null>(null);
  const [filterDue, setFilterDue] = useState<string>("all");

  

  const [boardOpen, setBoardOpen] = useState(false);

  const routeApi = getRouteApi("/_app/tasks");
  const { taskId: incomingTaskId } = routeApi.useSearch();
  const navigateRoute = useNavigate();

  // Открыть/закрыть карточку задачи ЧЕРЕЗ URL (?taskId=...) — чтобы она переживала обновление страницы
  const openTaskUrl = useCallback((id: string) => {
    setEditingId(id);
    navigateRoute({ to: "/tasks", search: { taskId: id } });
  }, [navigateRoute]);
  const closeTaskUrl = useCallback(() => {
    setEditingId(null);
    navigateRoute({ to: "/tasks", search: {}, replace: true });
  }, [navigateRoute]);

  // Пришли по ссылке ?taskId=... (или после обновления страницы) — открываем карточку, параметр НЕ очищаем
  useEffect(() => {
    if (!incomingTaskId || incomingTaskId === editingId) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("tasks")
        .select("id,board_id")
        .eq("id", incomingTaskId)
        .maybeSingle();
      if (cancelled || !data) return;
      if (data.board_id) setBoardId(data.board_id);
      setEditingId(data.id);
    })();
    return () => { cancelled = true; };
  }, [incomingTaskId, editingId]);


  
  const [newBoardName, setNewBoardName] = useState("");

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  async function ensureDefaultBoard() {
    if (!user) return null;
    const { data } = await supabase.from("task_boards").select("id,name").order("position").order("created_at");
    if (data && data.length) return data as Board[];
    const { data: b, error } = await supabase.from("task_boards").insert({ name: "Основная", created_by: user.id }).select("id,name").single();
    if (error || !b) return [];
    await supabase.from("task_statuses").insert(
      DEFAULT_STATUSES.map((s, i) => ({ ...s, position: i, board_id: b.id, created_by: user.id }))
    );
    return [b as Board];
  }

  async function loadBoards() {
    const list = await ensureDefaultBoard();
    if (!list) return;
    setBoards(list);
    setBoardId((cur) => cur && list.some((b) => b.id === cur) ? cur : list[0]?.id ?? null);
  }

  async function loadStatusesAndTasks(bid: string) {
    const [{ data: st }, { data: ts }] = await Promise.all([
      supabase.from("task_statuses").select("id,board_id,key,name,color,position").eq("board_id", bid).order("position"),
      supabase.from("tasks").select("id,title,description,status,due_date,client_id,board_id,assignee_id,created_by,deal_id,lead_id,priority").eq("board_id", bid).order("created_at", { ascending: false }).limit(600),
    ]);
    const taskList = (ts ?? []) as Task[];
    setStatuses((st ?? []) as Status[]);
    setTasks(taskList);
    void hydrateTaskRelations(taskList);
  }

  async function hydrateTaskRelations(taskList: Task[]) {
    const ids = Array.from(new Set(taskList.map((t) => t.client_id).filter(Boolean))) as string[];
    const missingClientIds = ids.filter((id) => !clientsRef.current[id]);
    if (missingClientIds.length) {
      const chunks: string[][] = [];
      for (let i = 0; i < missingClientIds.length; i += RELATION_CHUNK_SIZE) chunks.push(missingClientIds.slice(i, i + RELATION_CHUNK_SIZE));
      const results = await Promise.all(chunks.map((chunk) => supabase.from("clients").select("id,name").in("id", chunk)));
      const next = { ...clientsRef.current };
      results.flatMap((r) => r.data ?? []).forEach((c: any) => { next[c.id] = c; });
      clientsRef.current = next;
      setClients(next);
    }
    const pids = Array.from(new Set(
      taskList.flatMap((t) => [t.assignee_id, t.created_by]).filter(Boolean)
    )) as string[];
    const missingProfileIds = pids.filter((id) => !profilesRef.current[id]);
    if (missingProfileIds.length) {
      const chunks: string[][] = [];
      for (let i = 0; i < missingProfileIds.length; i += RELATION_CHUNK_SIZE) chunks.push(missingProfileIds.slice(i, i + RELATION_CHUNK_SIZE));
      const results = await Promise.all(chunks.map((chunk) => supabase.from("profiles").select("id,full_name,email,avatar_url").in("id", chunk)));
      const next = { ...profilesRef.current };
      results.flatMap((r) => r.data ?? []).forEach((p: any) => { next[p.id] = p; });
      profilesRef.current = next;
      setProfiles(next);
    }
    const dids = Array.from(new Set(taskList.map((t) => t.deal_id).filter(Boolean))) as string[];
    const missingDealIds = dids.filter((id) => !dealsRef.current[id]);
    if (missingDealIds.length) {
      const chunks: string[][] = [];
      for (let i = 0; i < missingDealIds.length; i += RELATION_CHUNK_SIZE) chunks.push(missingDealIds.slice(i, i + RELATION_CHUNK_SIZE));
      const results = await Promise.all(chunks.map((chunk) => supabase.from("deals").select("id,title").in("id", chunk)));
      const next = { ...dealsRef.current };
      results.flatMap((r) => r.data ?? []).forEach((d: any) => { next[d.id] = d; });
      dealsRef.current = next;
      setDeals(next);
    }
  }

  useEffect(() => { loadBoards(); }, [user]);
  useEffect(() => { if (boardId) loadStatusesAndTasks(boardId); }, [boardId]);
  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(tick);
  }, []);
  useEffect(() => {
    markSeen("/tasks");
    if (teamId) (supabase as any).rpc("notify_overdue_tasks", { _team_id: teamId }).then(() => {});
  }, [teamId]);

  // Live updates: подписываемся на изменения, перезагружаем с дебаунсом, чтобы не лагало
  useEffect(() => {
    if (!boardId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleReload = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { loadStatusesAndTasks(boardId); }, 800);
    };
    const ch = supabase
      .channel("tasks-live-" + boardId)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks", filter: `board_id=eq.${boardId}` }, scheduleReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "task_statuses", filter: `board_id=eq.${boardId}` }, scheduleReload)
      .subscribe();
    return () => { if (timer) clearTimeout(timer); supabase.removeChannel(ch); };
  }, [boardId]);

  // Подтягиваем свежие данные при возврате во вкладку
  useEffect(() => {
    const onFocus = () => { if (boardId && document.visibilityState === "visible") loadStatusesAndTasks(boardId); };
    document.addEventListener("visibilitychange", onFocus);
    return () => { document.removeEventListener("visibilitychange", onFocus); };
  }, [boardId]);

  async function createBoard() {
    if (!user || !newBoardName.trim()) return;
    const { data, error } = await supabase.from("task_boards").insert({ name: newBoardName.trim(), created_by: user.id }).select("id,name").single();
    if (error || !data) return toast.error(translateError(error, "Ошибка"));
    await supabase.from("task_statuses").insert(
      DEFAULT_STATUSES.map((s, i) => ({ ...s, position: i, board_id: data.id, created_by: user.id }))
    );
    setNewBoardName("");
    setBoardOpen(false);
    setBoards((b) => [...b, data as Board]);
    setBoardId(data.id);
    toast.success("Доска создана");
  }

  async function renameBoard(id: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const { error } = await supabase.from("task_boards").update({ name: trimmed }).eq("id", id);
    if (error) return toast.error(translateError(error));
    setBoards((arr) => arr.map((b) => (b.id === id ? { ...b, name: trimmed } : b)));
    toast.success("Доска переименована");
  }

  async function deleteBoard(id: string) {
    const { error } = await supabase.from("task_boards").delete().eq("id", id);
    if (error) return toast.error(translateError(error));
    const rest = boards.filter((b) => b.id !== id);
    setBoards(rest);
    setBoardId(rest[0]?.id ?? null);
    toast.success("Доска удалена");
  }

  async function addStatus(name: string, color: string) {
    if (!user || !boardId || !name.trim()) return;
    const key = name.toLowerCase().replace(/\s+/g, "_") + "_" + Math.random().toString(36).slice(2, 6);
    const position = statuses.length;
    const { data, error } = await supabase.from("task_statuses").insert({
      board_id: boardId, key, name: name.trim(), color, position, created_by: user.id,
    }).select("*").single();
    if (error) return toast.error(translateError(error));
    setStatuses((s) => [...s, data as Status]);
  }

  async function updateStatus(id: string, patch: { name?: string; color?: string }) {
    const clean: { name?: string; color?: string } = {};
    if (patch.name !== undefined) clean.name = patch.name.trim();
    if (patch.color !== undefined) clean.color = patch.color;
    if (!Object.keys(clean).length) return;
    const { error } = await supabase.from("task_statuses").update(clean).eq("id", id);
    if (error) return toast.error(translateError(error));
    setStatuses((arr) => arr.map((s) => (s.id === id ? { ...s, ...clean } as Status : s)));
  }

  async function removeStatus(s: Status) {
    const { error } = await supabase.from("task_statuses").delete().eq("id", s.id);
    if (error) return toast.error(translateError(error));
    setStatuses((arr) => arr.filter((x) => x.id !== s.id));
  }

  // Создаём черновик задачи и сразу открываем его в полном диалоге (как при редактировании)
  async function startCreateTask() {
    if (!user || !boardId) return;
    const status = statuses[0]?.key;
    if (!status) return toast.error("Сначала добавьте статус");
    const { data, error } = await supabase.from("tasks").insert({
      title: "Новая задача",
      status,
      board_id: boardId,
      created_by: user.id,
      assignee_id: user.id,
    } as any).select("id,title,description,status,due_date,client_id,board_id,assignee_id,created_by,deal_id,lead_id,priority").single();
    if (error) return toast.error(translateError(error));
    setTasks((t) => [data as Task, ...t]);
    openTaskUrl((data as Task).id);
  }

  async function deleteTask(id: string) {
    const { error } = await supabase.from("tasks").delete().eq("id", id);
    if (error) return toast.error(translateError(error));
    setTasks((t) => t.filter((x) => x.id !== id));
  }

  function dueForBucket(bucket: string): { due_date?: string | null; status?: string } {
    const startToday = startOfTodayKemerovo(nowMs);
    const H = 60 * 60 * 1000;
    const D = 24 * H;
    switch (bucket) {
      case "overdue":   return { due_date: new Date(nowMs - H).toISOString() };
      case "today":     return { due_date: new Date(startToday + 18 * H).toISOString() };
      case "tomorrow":  return { due_date: new Date(startToday + D + 18 * H).toISOString() };
      case "week":      return { due_date: new Date(startToday + 3 * D + 18 * H).toISOString() };
      case "next_week": return { due_date: new Date(startToday + 8 * D + 12 * H).toISOString() };
      case "later":     return { due_date: new Date(startToday + 21 * D + 12 * H).toISOString() };
      case "done":      return { status: "done" };
      default:          return {};
    }
  }

  async function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const id = String(e.active.id);
    const bucket = e.over?.id as string | undefined;
    if (!bucket) return;
    const task = tasks.find((t) => t.id === id);
    if (!task) return;
    if (bucketFor(task, nowMs) === bucket) return;

    const patch: any = dueForBucket(bucket);
    if (bucket !== "done" && task.status === "done") {
      const firstAlive = statuses.find((s) => s.key !== "done")?.key ?? statuses[0]?.key ?? "todo";
      patch.status = firstAlive;
    }

    setTasks((arr) => arr.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    const { error } = await supabase.from("tasks").update(patch).eq("id", id);
    if (error) { toast.error(translateError(error)); if (boardId) loadStatusesAndTasks(boardId); }
  }

  async function updateTask(id: string, patch: Record<string, any>) {
    const dbPatch: any = { ...patch };
    if ("due_date_local" in dbPatch) {
      dbPatch.due_date = dbPatch.due_date_local ? parseKemerovoLocal(dbPatch.due_date_local) : null;
      delete dbPatch.due_date_local;
    }
    setTasks((arr) => arr.map((t) => (t.id === id ? { ...t, ...dbPatch } : t)));
    const { error } = await supabase.from("tasks").update(dbPatch).eq("id", id);
    if (error) { toast.error(translateError(error)); if (boardId) loadStatusesAndTasks(boardId); }
  }

  const active = useMemo(() => tasks.find((t) => t.id === activeId), [tasks, activeId]);
  const currentBoard = useMemo(() => boards.find((b) => b.id === boardId), [boards, boardId]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      // Фильтр по ответственному
      if (filterAssignee && t.assignee_id !== filterAssignee) return false;
      // Фильтр по сроку (по тем же корзинам, что и режим «по срокам»)
      if (filterDue !== "all" && bucketFor(t, nowMs) !== filterDue) return false;
      // Поиск
      if (q) {
        const client = t.client_id ? clients[t.client_id]?.name : "";
        const assignee = t.assignee_id ? (profiles[t.assignee_id]?.full_name || profiles[t.assignee_id]?.email || "") : "";
        const deal = t.deal_id ? deals[t.deal_id]?.title : "";
        const match =
          t.title.toLowerCase().includes(q) ||
          (t.description ?? "").toLowerCase().includes(q) ||
          (client ?? "").toLowerCase().includes(q) ||
          (assignee ?? "").toLowerCase().includes(q) ||
          (deal ?? "").toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [tasks, search, clients, profiles, deals, filterAssignee, filterDue, nowMs]);

  // Один проход по задачам вместо 6 .filter()
  const bucketed = useMemo(() => {
    const map: Record<string, Task[]> = { overdue: [], today: [], tomorrow: [], week: [], next_week: [], later: [], done: [] };
    for (const t of filteredTasks) {
      const b = bucketFor(t, nowMs);
      if (b) map[b].push(t);
    }
    return map;
  }, [filteredTasks, nowMs]);


  const handleOpen = useCallback((id: string) => openTaskUrl(id), [openTaskUrl]);
  const handleDelete = useCallback((id: string) => { deleteTask(id); }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold gradient-text inline-block">Задачи</h1>
          <p className="text-sm text-muted-foreground mt-1">Доски, статусы и задачи под ваши процессы</p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <Button disabled={!boardId || statuses.length === 0} onClick={startCreateTask}>
            <Plus className="h-4 w-4 mr-1" /> Задача
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1 min-w-[200px]">
          <Label className="text-xs">Поиск</Label>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по задачам…"
            className="h-9"
          />
        </div>
        <div className="space-y-1 min-w-[200px]">
          <Label className="text-xs">Ответственный</Label>
          <AssigneePicker value={filterAssignee} onChange={setFilterAssignee} placeholder="Все исполнители" />
        </div>
        <div className="space-y-1 min-w-[180px]">
          <Label className="text-xs">Срок</Label>
          <select
            value={filterDue}
            onChange={(e) => setFilterDue(e.target.value)}
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
          >
            <option value="all">Любой срок</option>
            {DEADLINE_BUCKETS.map((b) => (
              <option key={b.id} value={b.id}>{b.title}</option>
            ))}
          </select>
        </div>
        {(filterAssignee || filterDue !== "all" || search) && (
          <Button variant="ghost" size="sm" className="h-9" onClick={() => { setFilterAssignee(null); setFilterDue("all"); setSearch(""); }}>
            Сбросить
          </Button>
        )}
      </div>

      {/* Board tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b pb-2">

        {boards.map((b) => (
          <BoardTab
            key={b.id}
            board={b}
            active={boardId === b.id}
            canDelete={boards.length > 1}
            onSelect={() => setBoardId(b.id)}
            onRename={(name) => renameBoard(b.id, name)}
            onDelete={() => deleteBoard(b.id)}
          />
        ))}
        <Dialog open={boardOpen} onOpenChange={setBoardOpen}>
          <DialogTrigger asChild>
            <Button variant="ghost" size="sm" className="rounded-full"><Plus className="h-4 w-4 mr-1" /> Доска</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Новая доска</DialogTitle></DialogHeader>
            <div className="space-y-2">
              <Label>Название</Label>
              <Input value={newBoardName} onChange={(e) => setNewBoardName(e.target.value)} placeholder="Например: Судебные дела" />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setBoardOpen(false)}>Отмена</Button>
              <Button onClick={createBoard} disabled={!newBoardName.trim()}>Создать</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {currentBoard && (
        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={(e) => setActiveId(String(e.active.id))}
          onDragCancel={() => setActiveId(null)}
          onDragEnd={onDragEnd}
        >
          <div className="flex gap-4 overflow-x-auto pb-3 -mx-2 px-2 snap-x">
            {DEADLINE_BUCKETS.map((b) => {
              const items = bucketed[b.id] ?? [];
              return (
                <DeadlineBucket key={b.id} id={b.id} title={b.title} color={b.color} count={items.length}>
                  {items.map((t) => (
                    <TaskCard
                      key={t.id}
                      task={t}
                      clientName={t.client_id ? clients[t.client_id]?.name : undefined}
                      creator={t.created_by ? profiles[t.created_by] : undefined}
                      assignee={t.assignee_id ? profiles[t.assignee_id] : undefined}
                      dealTitle={t.deal_id ? deals[t.deal_id]?.title : undefined}
                      onOpen={handleOpen}
                      onDelete={handleDelete}
                    />
                  ))}
                  {items.length === 0 && (
                    <div className="text-xs text-muted-foreground text-center py-6 border border-dashed rounded-xl">
                      Пусто
                    </div>
                  )}
                </DeadlineBucket>
              );
            })}
          </div>
          {createPortal(
            <DragOverlay>{active ? <TaskCardView task={active} clientName={active.client_id ? clients[active.client_id]?.name : undefined} /> : null}</DragOverlay>,
            document.body
          )}
        </DndContext>
      )}

      <EditTaskDialog
        task={tasks.find((t) => t.id === editingId) ?? null}
        statuses={statuses}
        onClose={() => closeTaskUrl()}
        onSave={(patch, close) => { if (editingId) updateTask(editingId, patch); if (close) closeTaskUrl(); }}
        onDelete={(id) => { deleteTask(id); closeTaskUrl(); }}
        onOpenClient={async (id) => {
          closeTaskUrl();
          const { data } = await supabase.from("clients").select("*").eq("id", id).maybeSingle();
          if (data) setViewClient(data as Client);
        }}
      />

      {viewClient && (
        <EditClientDialog
          client={viewClient}
          open={!!viewClient}
          onOpenChange={(o) => !o && setViewClient(null)}
          onSaved={() => setViewClient(null)}
        />
      )}
    </div>
  );
}

function DeadlineBucket({ id, title, color, count, children }: { id: string; title: string; color: string; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={`rounded-2xl border bg-card p-3 flex-shrink-0 w-[300px] snap-start transition-colors flex flex-col max-h-[calc(100vh-220px)] ${isOver ? "border-primary/60 bg-primary/5" : ""}`}
    >
      <div className="flex items-center gap-2 mb-3 px-1 shrink-0">
        <span className="h-2 w-2 rounded-full" style={{ background: color }} />
        <h3 className="text-sm font-semibold">{title}</h3>
        <Badge variant="secondary" className="ml-auto">{count}</Badge>
      </div>
      <div className="space-y-2 min-h-[80px] overflow-y-auto pr-1 flex-1">{children}</div>
    </div>
  );
}


export function EditTaskDialog({ task, statuses, onClose, onSave, onDelete, onOpenClient }: {
  task: Task | null;
  statuses: Status[];
  onClose: () => void;
  onSave: (patch: Record<string, any>, close?: boolean) => void;
  onDelete: (id: string) => void;
  onOpenClient?: (clientId: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("");
  const [dueLocal, setDueLocal] = useState("");
  const [clientId, setClientId] = useState<string | null>(null);
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [createdById, setCreatedById] = useState<string | null>(null);
  const [dealId, setDealId] = useState<string | null>(null);
  const [allDeals, setAllDeals] = useState<DealLite[]>([]);
  const [dealsLoaded, setDealsLoaded] = useState(false);
  const [dealsLoading, setDealsLoading] = useState(false);
  const [dealSearch, setDealSearch] = useState("");
  const [priority, setPriority] = useState<string>("normal");
  // привязанный лид (только чтение) — задачи из лида хранят lead_id
  const [leadId, setLeadId] = useState<string | null>(null);
  const [leadName, setLeadName] = useState<string>("");
  const navigate = useNavigate();

  // Refs for the due-date picker (Safari/Mac has no native calendar icon) and
  // for measuring the bottom action bar so the chat ends exactly at its top line.
  const dueInputRef = useRef<HTMLInputElement>(null);
  const actionBarRef = useRef<HTMLDivElement>(null);
  const [actionBarH, setActionBarH] = useState(64);

  useEffect(() => {
    const el = actionBarRef.current;
    if (!el) return;
    const update = () => setActionBarH(el.offsetHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [task?.id, status]);


  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setDescription(task.description ?? "");
    setStatus(task.status);
    setClientId(task.client_id);
    setAssigneeId(task.assignee_id);
    setCreatedById(task.created_by);
    setDealId(task.deal_id);
    setLeadId(task.lead_id);
    setLeadName("");
    if (task.lead_id) {
      supabase.from("leads").select("name").eq("id", task.lead_id).maybeSingle()
        .then(({ data }) => setLeadName((data as any)?.name ?? "Лид"));
    }
    setPriority(task.priority ?? "normal");
    setDealSearch("");

    if (task.due_date) {
      const d = new Date(new Date(task.due_date).getTime() + KEMEROVO_OFFSET_MS);
      const pad = (n: number) => String(n).padStart(2, "0");
      setDueLocal(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`);
    } else {
      setDueLocal("");
    }
  }, [task?.id]);

  // Lightweight: only fetch the linked deal for label display.
  // Full list loads lazily when the combobox is opened.
  useEffect(() => {
    if (!task) return;
    setAllDeals([]);
    setDealsLoaded(false);
    if (!task.deal_id) return;
    let cancelled = false;
    (async () => {
      const { data: cur } = await supabase
        .from("deals")
        .select("id,title,clients(name)")
        .eq("id", task.deal_id as string)
        .maybeSingle();
      if (cur && !cancelled) {
        setAllDeals([{ id: (cur as any).id, title: (cur as any).title, client_name: (cur as any).clients?.name ?? null }]);
      }
    })();
    return () => { cancelled = true; };
  }, [task?.id]);

  const loadAllDeals = useCallback(async () => {
    if (dealsLoaded || dealsLoading) return;
    setDealsLoading(true);
    const { data } = await supabase
      .from("deals")
      .select("id,title,clients(name)")
      .order("created_at", { ascending: false })
      .limit(500);
    const list: DealLite[] = (data ?? []).map((d: any) => ({
      id: d.id, title: d.title, client_name: d.clients?.name ?? null,
    }));
    setAllDeals((prev) => {
      const map = new Map<string, DealLite>();
      list.forEach((d) => map.set(d.id, d));
      prev.forEach((d) => { if (!map.has(d.id)) map.set(d.id, d); });
      return Array.from(map.values());
    });
    setDealsLoaded(true);
    setDealsLoading(false);
  }, [dealsLoaded, dealsLoading]);


  const [createdAt, setCreatedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!task) { setCreatedAt(null); return; }
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("tasks")
        .select("created_at")
        .eq("id", task.id)
        .maybeSingle();
      if (cancelled || !data) return;
      setCreatedAt((data as any).created_at ?? null);
    })();
    return () => { cancelled = true; };
  }, [task?.id]);

  const currentStatus = statuses.find((s) => s.key === status);
  const statusColor = currentStatus?.color ?? (status === "done" ? "#10b981" : "#64748b");
  const isDone = status === "done";
  const dueDisplay = dueLocal
    ? (() => {
        const [d, t] = dueLocal.split("T");
        const [y, m, day] = d.split("-");
        const months = ["янв","фев","мар","апр","мая","июн","июл","авг","сен","окт","ноя","дек"];
        return `${parseInt(day, 10)} ${months[parseInt(m, 10) - 1]} ${t}`;
      })()
    : "—";

  const createdDisplay = createdAt ? formatKemerovo(createdAt) : "—";
  const shortId = task ? task.id.slice(0, 8) : "";

  function commit(extra: Record<string, any> = {}, close = false) {
    onSave({
      title: title.trim() || (task?.title ?? ""),
      description: description || null,
      status,
      client_id: clientId,
      assignee_id: assigneeId,
      created_by: createdById,
      deal_id: dealId,
      due_date_local: dueLocal,
      ...extra,
    }, close);
  }

  const [descOpen, setDescOpen] = useState(!!description);
  useEffect(() => { setDescOpen(!!description); }, [task?.id]);

  const startDisplay = createdAt ? formatKemerovo(createdAt) : "—";
  const endDisplay = dueLocal
    ? (() => {
        const [d, t] = dueLocal.split("T");
        return `${d.split("-").reverse().join(".")} ${t}`;
      })()
    : "—";




  return (
    <Dialog open={!!task} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-[1180px] w-[96vw] h-[92vh] p-0 gap-0 overflow-y-auto md:overflow-hidden">
        {task && (
          <div className="flex flex-col md:grid md:grid-cols-[1fr_minmax(380px,460px)] md:grid-rows-[minmax(0,1fr)] md:h-full md:min-h-0">
            {/* LEFT: task panel */}
            <div className="flex flex-col min-h-0 border-r bg-card">
              {/* Header */}
              <div className="flex items-start gap-3 px-6 pt-5 pb-3 pr-14 shrink-0">
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="flex-1 h-auto text-[22px] font-semibold border-0 shadow-none focus-visible:ring-0 px-0 bg-transparent"
                  placeholder="Название задачи"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = priority === "high" ? "normal" : "high";
                    setPriority(next);
                    if (task) onSave({ priority: next });
                  }}
                  className={`transition shrink-0 mt-1 ${priority === "high" ? "text-orange-500" : "text-muted-foreground hover:text-orange-500"}`}
                  title={priority === "high" ? "Высокий приоритет (нажмите чтобы снять)" : "Отметить как высокий приоритет"}
                >
                  <Flame className="h-5 w-5" fill={priority === "high" ? "currentColor" : "none"} />
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="text-muted-foreground hover:text-foreground transition shrink-0 mt-1" title="Меню">
                      <MoreHorizontal className="h-5 w-5" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem onClick={() => { commit(); toast.success("Сохранено"); }}>
                      Сохранить изменения
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => {
                      const next = priority === "high" ? "normal" : "high";
                      setPriority(next);
                      if (task) onSave({ priority: next });
                    }}>
                      {priority === "high" ? "Снять приоритет" : "Высокий приоритет"}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => {
                        if (task && confirm("Удалить задачу?")) onDelete(task.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4 mr-2" /> Удалить задачу
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Scrollable body */}
              <div className="md:flex-1 md:overflow-y-auto px-6 pb-4 space-y-4 md:min-h-0">
                {/* Description — Bitrix style: just label + pencil unless expanded */}
                {descOpen ? (
                  <Textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    onBlur={() => { if (!description) setDescOpen(false); }}
                    placeholder="Описание"
                    autoFocus
                    className="min-h-[80px] resize-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setDescOpen(true)}
                    className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition text-sm py-2"
                  >
                    Описание <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}

                {/* Main fields card */}
                <div className="rounded-xl border bg-card overflow-hidden">
                  <FieldRow icon={<User className="h-4 w-4" />} label="Постановщик">
                    <AssigneePicker value={createdById} onChange={setCreatedById} placeholder="Не назначен" />
                  </FieldRow>
                  <FieldRow icon={<User className="h-4 w-4 text-blue-500" />} label="Исполнитель">
                    <AssigneePicker value={assigneeId} onChange={(id) => { setAssigneeId(id); }} />
                  </FieldRow>
                  <FieldRow icon={<CalendarDays className="h-4 w-4 text-blue-500" />} label="Крайний срок">
                    <div className="flex items-center gap-1">
                      <Input
                        ref={dueInputRef}
                        type="datetime-local"
                        value={dueLocal}
                        onChange={(e) => setDueLocal(e.target.value)}
                        className="h-8 border-0 shadow-none focus-visible:ring-0 px-0 bg-transparent font-medium min-w-[180px]"
                      />
                      <button
                        type="button"
                        title="Открыть календарь"
                        className="shrink-0 text-muted-foreground hover:text-primary transition p-1"
                        onClick={() => {
                          const el = dueInputRef.current as any;
                          if (el?.showPicker) el.showPicker();
                          else el?.focus();
                        }}
                      >
                        <CalendarDays className="h-4 w-4" />
                      </button>
                    </div>
                  </FieldRow>
                  <FieldRow icon={<CircleDot className="h-4 w-4" style={{ color: statusColor }} />} label="Статус">
                    <select
                      className="h-8 bg-transparent text-sm font-medium outline-none cursor-pointer hover:text-primary"
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      {statuses.map((s) => <option key={s.id} value={s.key}>{s.name}</option>)}
                      <option value="done">Готово</option>
                    </select>
                  </FieldRow>
                  <FieldRow icon={<CalendarDays className="h-4 w-4" />} label="Дата создания">
                    <span className="text-muted-foreground">
                      {createdDisplay}
                      <span className="mx-2 opacity-50">/</span>
                      <span className="opacity-70">ID: {shortId}</span>
                    </span>
                  </FieldRow>
                </div>

                {/* Dates card — Bitrix дублирует план */}
                <div className="rounded-xl border bg-card overflow-hidden">
                  <FieldRow icon={<CalendarDays className="h-4 w-4" />} label="Дата начала">
                    <span className="font-medium">{startDisplay}</span>
                  </FieldRow>
                  <FieldRow icon={<CalendarDays className="h-4 w-4" />} label="Дата завершения">
                    <span className="font-medium">{endDisplay}</span>
                  </FieldRow>
                </div>

                {/* Client + Deal card */}
                <div className="rounded-xl border bg-card overflow-hidden">
                  <FieldRow
                    icon={<Building2 className="h-4 w-4" />}
                    label="Клиент"
                    action={clientId && (
                      <button
                        type="button"
                        className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                        onClick={() => { if (onOpenClient && clientId) onOpenClient(clientId); else { onClose(); navigate({ to: "/clients", search: { clientId, from: "tasks" } as any }); } }}
                      >
                        Открыть <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                  >
                    <ClientPicker value={clientId} onChange={setClientId} />
                  </FieldRow>
                  <FieldRow
                    icon={<Briefcase className="h-4 w-4" />}
                    label="Сделка"
                    action={dealId && (
                      <button
                        type="button"
                        className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                        onClick={() => { onClose(); navigate({ to: "/crm", search: { dealId, tab: "deals", from: "tasks" } as any }); }}
                      >
                        Открыть <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                  >
                    <DealCombobox
                      value={dealId}
                      onChange={setDealId}
                      items={allDeals}
                      search={dealSearch}
                      onSearchChange={setDealSearch}
                      onOpen={loadAllDeals}
                      loading={dealsLoading}
                    />
                  </FieldRow>
                  {leadId && (
                    <FieldRow
                      icon={<User className="h-4 w-4" />}
                      label="Лид"
                      action={(
                        <button
                          type="button"
                          className="text-xs text-primary hover:underline inline-flex items-center gap-1"
                          onClick={() => { onClose(); navigate({ to: "/crm", search: { leadId, tab: "leads", from: "tasks" } as any }); }}
                        >
                          Открыть <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                    >
                      <span className="text-sm">{leadName || "—"}</span>
                    </FieldRow>
                  )}
                </div>



              </div>

              {/* Bottom action bar */}
              <div ref={actionBarRef} className="flex items-center gap-2 px-6 py-3 border-t bg-card shrink-0 flex-wrap">
                {/* Primary save button — keeps dialog open */}
                <Button
                  onClick={() => { commit(); toast.success("Сохранено"); }}
                  disabled={!title.trim()}
                >
                  Сохранить
                </Button>
                {!isDone ? (
                  <>
                    {/* Начать: set in_progress and save without closing */}
                    {status !== "in_progress" && (
                      <Button
                        variant="outline"
                        className="border-blue-500 text-blue-600 hover:bg-blue-50"
                        onClick={() => {
                          const inProgress = statuses.find((s) => s.key === "in_progress")?.key
                            ?? statuses.find((s) => s.key !== "done")?.key
                            ?? "in_progress";
                          setStatus(inProgress);
                          commit({ status: inProgress });
                          toast.success("Задача начата");
                        }}
                        disabled={!title.trim()}
                      >
                        <Play className="h-4 w-4 mr-1" /> Начать
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => { setStatus("done"); commit({ status: "done" }); toast.success("Задача завершена"); }}
                    >
                      Завершить
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => {
                      const next = statuses.find((s) => s.key !== "done")?.key ?? "todo";
                      setStatus(next);
                      commit({ status: next });
                      toast.success("Задача возобновлена");
                    }}
                  >
                    <Play className="h-4 w-4 mr-1" /> Возобновить
                  </Button>
                )}
                {/* Close without saving */}
                <Button variant="ghost" onClick={onClose} className="ml-auto">
                  Закрыть
                </Button>
              </div>
            </div>

            {/* RIGHT: chat panel — visible on all screen sizes */}
            <div className="flex flex-col min-h-0 bg-muted/20 border-t md:border-t-0 max-md:h-[70vh]">
              <div className="flex items-center gap-3 px-5 py-3.5 border-b bg-card shrink-0">
                <div className="h-9 w-9 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                  <User className="h-4 w-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold">Чат задачи</div>
                  <div className="text-xs text-muted-foreground">Комментарии и обсуждение</div>
                </div>
              </div>
              <div className="flex-1 min-h-0 px-4 py-3 flex flex-col">
                <TaskComments taskId={task.id} />
              </div>
              {/* Spacer so the chat ends exactly at the line above the action buttons */}
              <div className="hidden md:block shrink-0 border-t bg-card/40" style={{ height: actionBarH }} />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function FieldRow({ icon, label, children, action }: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[160px_1fr_auto] items-center gap-3 px-4 py-2 border-b last:border-b-0 min-h-[44px] hover:bg-muted/30 transition-colors">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="text-muted-foreground/70">{icon}</span>
        {label}
      </div>
      <div className="text-sm min-w-0">{children}</div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}

function StatusEditor({ statuses, onAdd, onUpdate, onRemove }: {
  statuses: Status[];
  onAdd: (n: string, c: string) => void;
  onUpdate: (id: string, patch: { name?: string; color?: string }) => void;
  onRemove: (s: Status) => void;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {statuses.map((s) => (
          <div key={s.id} className="flex items-center gap-2 rounded-lg border p-2">
            <Popover>
              <PopoverTrigger asChild>
                <button className="h-4 w-4 rounded-full border" style={{ background: s.color ?? "#64748b" }} aria-label="Цвет" />
              </PopoverTrigger>
              <PopoverContent className="w-auto p-2">
                <div className="flex gap-1.5 flex-wrap max-w-[160px]">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      onClick={() => onUpdate(s.id, { color: c })}
                      className={`h-6 w-6 rounded-full border-2 transition ${s.color === c ? "border-foreground scale-110" : "border-transparent"}`}
                      style={{ background: c }}
                      aria-label={c}
                    />
                  ))}
                </div>
              </PopoverContent>
            </Popover>
            {editingId === s.id ? (
              <>
                <Input
                  className="h-7 flex-1"
                  value={editingName}
                  autoFocus
                  onChange={(e) => setEditingName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { onUpdate(s.id, { name: editingName }); setEditingId(null); }
                    if (e.key === "Escape") setEditingId(null);
                  }}
                />
                <Button size="icon" variant="ghost" onClick={() => { onUpdate(s.id, { name: editingName }); setEditingId(null); }}>
                  <Check className="h-4 w-4" />
                </Button>
              </>
            ) : (
              <>
                <span className="text-sm flex-1">{s.name}</span>
                <Button size="icon" variant="ghost" onClick={() => { setEditingId(s.id); setEditingName(s.name); }}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
            <Button size="icon" variant="ghost" onClick={() => onRemove(s)}>
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </div>
        ))}
        {statuses.length === 0 && <div className="text-xs text-muted-foreground">Пока нет статусов</div>}
      </div>
      <div className="space-y-2 border-t pt-3">
        <Label>Новый статус</Label>
        <div className="flex gap-2">
          <Input placeholder="Название" value={name} onChange={(e) => setName(e.target.value)} />
          <Button onClick={() => { onAdd(name, color); setName(""); }} disabled={!name.trim()}>
            <Plus className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex gap-2 flex-wrap">
          {COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              className={`h-6 w-6 rounded-full border-2 transition ${color === c ? "border-foreground scale-110" : "border-transparent"}`}
              style={{ background: c }}
              aria-label={c}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function BoardTab({ board, active, canDelete, onSelect, onRename, onDelete }: {
  board: Board; active: boolean; canDelete: boolean;
  onSelect: () => void; onRename: (name: string) => void; onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(board.name);
  return (
    <div className={`group flex items-center rounded-full border transition ${active ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:border-primary/40"}`}>
      {editing ? (
        <Input
          className="h-7 w-36 mx-1 text-sm bg-transparent"
          value={val}
          autoFocus
          onChange={(e) => setVal(e.target.value)}
          onBlur={() => { if (val.trim() && val.trim() !== board.name) onRename(val); setEditing(false); }}
          onKeyDown={(e) => {
            if (e.key === "Enter") { if (val.trim() && val.trim() !== board.name) onRename(val); setEditing(false); }
            if (e.key === "Escape") { setVal(board.name); setEditing(false); }
          }}
        />
      ) : (
        <button onClick={onSelect} onDoubleClick={() => { setVal(board.name); setEditing(true); }} className="px-3 py-1.5 text-sm font-medium">
          {board.name}
        </button>
      )}
      {active && !editing && (
        <button className="px-1.5 opacity-60 hover:opacity-100" aria-label="Переименовать" onClick={(e) => { e.stopPropagation(); setVal(board.name); setEditing(true); }}>
          <Pencil className="h-3 w-3" />
        </button>
      )}
      {canDelete && !editing && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button className="px-2 opacity-50 hover:opacity-100" aria-label="Удалить доску">
              <X className="h-3.5 w-3.5" />
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Удалить доску «{board.name}»?</AlertDialogTitle>
              <AlertDialogDescription>Все задачи и статусы доски будут удалены.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Отмена</AlertDialogCancel>
              <AlertDialogAction onClick={onDelete}>Удалить</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

function Column({ id, title, color, count, onRename, onDelete, children }: { id: string; title: string; color: string; count: number; onRename?: (name: string) => void; onDelete?: () => void; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  useEffect(() => { setValue(title); }, [title]);
  function commit() {
    setEditing(false);
    const v = value.trim();
    if (v && v !== title) onRename?.(v);
    else setValue(title);
  }
  return (
    <div
      ref={setNodeRef}
      className={`group/col rounded-2xl border bg-card p-3 transition-colors ${isOver ? "border-primary/60 bg-primary/5" : ""}`}
    >
      <div className="flex items-center gap-2 mb-3 px-1">
        <span className="h-2 w-2 rounded-full shrink-0" style={{ background: color }} />
        {editing && onRename ? (
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") { setValue(title); setEditing(false); }
            }}
            className="text-sm font-semibold bg-transparent border-b border-primary/40 outline-none flex-1 min-w-0"
          />
        ) : (
          <h3
            className={`text-sm font-semibold truncate ${onRename ? "cursor-text hover:text-primary" : ""}`}
            onDoubleClick={() => onRename && setEditing(true)}
            title={onRename ? "Двойной клик — переименовать" : undefined}
          >
            {title}
          </h3>
        )}
        <Badge variant="secondary" className="ml-auto shrink-0">{count}</Badge>
        {onDelete && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                className="opacity-0 group-hover/col:opacity-60 hover:!opacity-100 text-muted-foreground hover:text-destructive transition shrink-0"
                aria-label="Удалить колонку"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Удалить колонку «{title}»?</AlertDialogTitle>
                <AlertDialogDescription>
                  Задачи в этой колонке останутся в базе, но пропадут из доски, пока вы не переназначите им статус.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Отмена</AlertDialogCancel>
                <AlertDialogAction onClick={onDelete}>Удалить</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      <div className="space-y-2 min-h-[80px]">{children}</div>
    </div>
  );
}


function AddColumnTile({ onAdd }: { onAdd: (name: string, color: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  return (
    <>
      <button
        onClick={() => { setName(""); setColor(COLORS[0]); setOpen(true); }}
        className="rounded-2xl border border-dashed bg-card/30 hover:bg-card/60 hover:border-primary/50 transition-colors p-3 flex items-center justify-center min-h-[120px] text-sm text-muted-foreground hover:text-foreground"
      >
        <Plus className="h-4 w-4 mr-1" /> Добавить колонку
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Новая колонка</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label>Название</Label>
              <Input value={name} autoFocus onChange={(e) => setName(e.target.value)} placeholder="Например: На проверке" />
            </div>
            <div className="space-y-2">
              <Label>Цвет</Label>
              <div className="flex gap-2 flex-wrap">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setColor(c)}
                    className={`h-7 w-7 rounded-full border-2 transition ${color === c ? "border-foreground scale-110" : "border-transparent"}`}
                    style={{ background: c }}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Отмена</Button>
            <Button onClick={() => { onAdd(name, color); setOpen(false); }} disabled={!name.trim()}>Добавить</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const TaskCard = memo(function TaskCard({ task, clientName, creator, assignee, dealTitle, onOpen, onDelete }: { task: Task; clientName?: string; creator?: ProfileLite; assignee?: ProfileLite; dealTitle?: string; onOpen?: (id: string) => void; onDelete: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id });
  const [confirmOpen, setConfirmOpen] = useState(false);
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} className={`group ${isDragging ? "opacity-30" : ""}`}>
      <Card
        className="p-3 hover:border-primary/60 transition-colors cursor-pointer"
        onClick={(e) => { e.stopPropagation(); if (!isDragging) onOpen?.(task.id); }}
        title="Открыть задачу"
      >
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <div className="font-medium text-sm truncate">{task.title}</div>
            {task.description && <div className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{task.description}</div>}
            <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-muted-foreground">
              {task.due_date && (
                <span className="inline-flex items-center gap-1">
                  <CalendarDays className="h-3 w-3" />
                  {formatKemerovo(task.due_date)}
                </span>
              )}
              {clientName && (
                <span className="inline-flex items-center gap-1">
                  <User className="h-3 w-3" /> {clientName}
                </span>
              )}
            </div>
            {dealTitle && (
              <div className="mt-1.5 text-[11px]">
                <Badge variant="outline" className="font-normal max-w-full truncate">Сделка: {dealTitle}</Badge>
              </div>
            )}
            {(creator || assignee) && (
              <div className="flex items-center gap-1 mt-2">
                {creator && <UserAvatar user={creator} size="xs" role="creator" roleLabel="Поставил" />}
                {assignee && <UserAvatar user={assignee} size="xs" role="assignee" roleLabel="Исполнитель" />}
              </div>
            )}
          </div>
          <button
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); setConfirmOpen(true); }}
            className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-colors"
            aria-label="Удалить"
          >
            <X className="h-4 w-4" />
          </button>
          {confirmOpen && (
            <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Удалить задачу?</AlertDialogTitle>
                  <AlertDialogDescription>Это действие нельзя отменить.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Отмена</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onDelete(task.id)}>Удалить</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </Card>
    </div>
  );
});

function TaskCardView({ task, clientName }: { task: Task; clientName?: string }) {
  return (
    <Card className="p-3 border-primary/60">
      <div className="font-medium text-sm">{task.title}</div>
      {clientName && <div className="text-[11px] text-muted-foreground mt-1">{clientName}</div>}
    </Card>
  );
}

function DealCombobox({
  value, onChange, items, search, onSearchChange, onOpen, loading,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  items: DealLite[];
  search: string;
  onSearchChange: (s: string) => void;
  onOpen?: () => void;
  loading?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? items.find((d) => d.id === value) : null;
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) onOpen?.(); }} modal>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="h-9 w-full justify-between font-normal"
        >
          <span className="truncate">{selected?.title ?? "— без сделки —"}</span>
          <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0 ml-2" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="p-0 w-[--radix-popover-trigger-width] max-h-[60vh]" align="start">
        <Command
          filter={(value, search) => {
            if (!search.trim()) return 1;
            const haystack = value.toLowerCase();
            const tokens = search.toLowerCase().split(/\s+/).filter(Boolean);
            return tokens.every((t) => haystack.includes(t)) ? 1 : 0;
          }}
        >
          <CommandInput
            placeholder="Поиск по сделке или клиенту…"
            value={search}
            onValueChange={onSearchChange}
          />
          <CommandList className="max-h-[50vh]">
            <CommandEmpty>Ничего не найдено</CommandEmpty>
            <CommandGroup>
              <CommandItem
                value="без сделки none"
                onSelect={() => { onChange(null); setOpen(false); }}
              >
                <Check className={`h-4 w-4 mr-2 ${!value ? "opacity-100" : "opacity-0"}`} />
                — без сделки —
              </CommandItem>
              {items.map((d) => (
                <CommandItem
                  key={d.id}
                  value={`${d.title} ${d.client_name ?? ""} ${d.id}`}
                  onSelect={() => { onChange(d.id); setOpen(false); }}
                >
                  <Check className={`h-4 w-4 mr-2 shrink-0 ${value === d.id ? "opacity-100" : "opacity-0"}`} />
                  <div className="flex flex-col min-w-0">
                    <span className="truncate">{d.title}</span>
                    {d.client_name ? (
                      <span className="truncate text-xs text-muted-foreground">{d.client_name}</span>
                    ) : null}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
