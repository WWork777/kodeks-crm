import { useEffect, useState, useCallback, useRef, useLayoutEffect, useMemo, memo } from "react";
import { createPortal } from "react-dom";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, User, Building2, MessageSquare, CalendarDays, Briefcase, X, Settings2, Search } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";
import { StagesManager, type Stage } from "@/components/StagesManager";
import { UserAvatar } from "@/components/UserAvatar";
import { ClientPicker } from "@/components/ClientPicker";
import { AssigneePicker } from "@/components/AssigneePicker";
import { EntityDetailDialog } from "@/components/EntityDetailDialog";
import { TaskFullDialog } from "@/components/TaskFullDialog";
import { CreateRecordDialog } from "@/components/CreateRecordDialog";
import { EventsCalendar } from "@/components/EventsCalendar";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";

const crmSearchSchema = z.object({
  dealId: z.string().optional(),
  leadId: z.string().optional(),
  // задача, открытая из карточки лида/сделки — в URL, чтобы переживала обновление страницы
  taskId: z.string().optional(),
  tab: z.enum(["leads", "deals", "calendar"]).optional(),
  // откуда открыли сделку/лид — чтобы при закрытии вернуться туда же (календарь/задачи)
  from: z.enum(["calendar", "tasks"]).optional(),
});

export const Route = createFileRoute("/_app/crm")({
  component: CRMPage,
  validateSearch: (s) => crmSearchSchema.parse(s),
});

interface Lead {
  id: string;
  name: string;
  stage: string;
  amount: number | null;
  client_id: string | null;
  notes: string | null;
  created_at: string;
  pipeline_id: string | null;
  responsible_id: string | null;
}
interface Deal {
  id: string;
  title: string;
  stage: string;
  amount: number | null;
  client_id: string | null;
  notes: string | null;
  created_at: string;
  pipeline_id: string | null;
  responsible_id: string | null;
}
interface Pipeline { id: string; name: string; entity_type: "lead" | "deal"; position: number; }
interface ClientLite {
  id: string;
  name: string;
  type: string;
}
interface ProfileLite { id: string; full_name: string | null; email: string | null; avatar_url: string | null }

const CRM_PAGE_SIZE = 500;
const CRM_MAX_INITIAL_ITEMS = 1000;

function CRMPage() {
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [leadStages, setLeadStages] = useState<Stage[]>([]);
  const [dealStages, setDealStages] = useState<Stage[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [clients, setClients] = useState<Record<string, ClientLite>>({});
  const [profiles, setProfiles] = useState<Record<string, ProfileLite>>({});
  const profileCacheRef = useRef<Record<string, ProfileLite>>({});
  const [detail, setDetail] = useState<{ type: "lead" | "deal"; id: string } | null>(null);
  const [leadPipelineId, setLeadPipelineId] = useState<string | null>(null);
  const [dealPipelineId, setDealPipelineId] = useState<string | null>(null);
  const [leadView, setLeadView] = useState<"active" | "archived">("active");
  const [dealView, setDealView] = useState<"active" | "archived">("active");
  const [leadQuery, setLeadQuery] = useState("");
  const [dealQuery, setDealQuery] = useState("");
  const [dealFilterResponsible, setDealFilterResponsible] = useState<string | null>(null);
  const [dealNoTasks, setDealNoTasks] = useState(false);
  const [dealsWithTasks, setDealsWithTasks] = useState<Set<string>>(new Set());
  const clientCacheRef = useRef<Record<string, ClientLite>>({});

  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/crm" });
  const [tab, setTab] = useState<string>(search.tab ?? (search.dealId ? "deals" : search.leadId ? "leads" : "leads"));

  useEffect(() => {
    if (search.dealId) {
      setDetail({ type: "deal", id: search.dealId });
      // если открыли из календаря — держим фоном вкладку календаря, чтобы туда и вернуться
      setTab(search.from === "calendar" ? "calendar" : "deals");
    } else if (search.leadId) {
      setDetail({ type: "lead", id: search.leadId });
      setTab(search.from === "calendar" ? "calendar" : "leads");
    }
  }, [search.dealId, search.leadId, search.from]);

  const closeDetail = () => {
    setDetail(null);
    // вернуться туда, откуда открыли карточку
    if (search.from === "tasks") { navigate({ to: "/tasks", search: {} as never }); return; }
    if (search.from === "calendar") setTab("calendar");
    if (search.dealId || search.leadId) {
      navigate({ search: (prev: Record<string, unknown>) => ({ ...prev, dealId: undefined, leadId: undefined, from: undefined }), replace: true });
    }
  };

  const loadPipelines = useCallback(async () => {
    const { data } = await supabase.from("crm_pipelines").select("id,name,entity_type,position").order("position");
    const list = (data ?? []) as Pipeline[];
    setPipelines(list);
    setLeadPipelineId((cur) => cur ?? list.find((p) => p.entity_type === "lead")?.id ?? null);
    setDealPipelineId((cur) => cur ?? list.find((p) => p.entity_type === "deal")?.id ?? null);
  }, []);
  const loadStages = useCallback(async () => {
    const { data } = await supabase.from("crm_stages").select("id,entity_type,key,name,color,position,is_won,is_lost,pipeline_id,archived").order("position");
    const all = (data ?? []) as Stage[];
    setLeadStages(all.filter((s) => s.entity_type === "lead"));
    setDealStages(all.filter((s) => s.entity_type === "deal"));
  }, []);
  const hydrateClients = useCallback(async (ids: Array<string | null>) => {
    const missing = Array.from(new Set(ids.filter(Boolean) as string[]))
      .filter((id) => !clientCacheRef.current[id]);
    if (!missing.length) return;
    const chunks: string[][] = [];
    for (let i = 0; i < missing.length; i += CRM_PAGE_SIZE) chunks.push(missing.slice(i, i + CRM_PAGE_SIZE));
    const results = await Promise.all(chunks.map((chunk) => supabase.from("clients").select("id,name,type").in("id", chunk)));
    const next = { ...clientCacheRef.current };
    results.flatMap((r) => r.data ?? []).forEach((c) => { next[c.id] = c as ClientLite; });
    clientCacheRef.current = next;
    setClients(next);
  }, []);
  const hydrateProfiles = useCallback(async (ids: Array<string | null>) => {
    const missing = Array.from(new Set(ids.filter(Boolean) as string[]))
      .filter((id) => !profileCacheRef.current[id]);
    if (!missing.length) return;
    const { data } = await supabase.from("profiles").select("id,full_name,email,avatar_url").in("id", missing);
    const next = { ...profileCacheRef.current };
    (data ?? []).forEach((p: any) => { next[p.id] = p as ProfileLite; });
    profileCacheRef.current = next;
    setProfiles(next);
  }, []);
  const loadLeads = useCallback(async () => {
    if (!leadPipelineId) { setLeads([]); return; }
    const stageKeys = leadStages
      .filter((s) => s.pipeline_id === leadPipelineId && !!s.archived === (leadView === "archived"))
      .map((s) => s.key);
    if (!stageKeys.length) { setLeads([]); return; }
    const { data } = await supabase
      .from("leads")
      .select("id,name,stage,amount,client_id,notes,created_at,pipeline_id,responsible_id")
      .eq("pipeline_id", leadPipelineId)
      .in("stage", stageKeys)
      .order("created_at", { ascending: false })
      .limit(CRM_MAX_INITIAL_ITEMS);
    const all = (data ?? []) as Lead[];
    setLeads(all);
    void hydrateClients(all.map((l) => l.client_id));
    void hydrateProfiles(all.map((l) => l.responsible_id));
  }, [leadPipelineId, leadStages, leadView, hydrateClients, hydrateProfiles]);
  const loadDeals = useCallback(async () => {
    if (!dealPipelineId) { setDeals([]); return; }
    const stageKeys = dealStages
      .filter((s) => s.pipeline_id === dealPipelineId && !!s.archived === (dealView === "archived"))
      .map((s) => s.key);
    if (!stageKeys.length) { setDeals([]); return; }
    const { data } = await supabase
      .from("deals")
      .select("id,title,stage,amount,client_id,notes,created_at,pipeline_id,responsible_id")
      .eq("pipeline_id", dealPipelineId)
      .in("stage", stageKeys)
      .order("created_at", { ascending: false })
      .limit(CRM_MAX_INITIAL_ITEMS);
    const all = (data ?? []) as Deal[];
    setDeals(all);
    void hydrateClients(all.map((d) => d.client_id));
    void hydrateProfiles(all.map((d) => d.responsible_id));
    // какие сделки имеют активные задачи — для фильтра «без задач».
    // Грузим все незавершённые задачи со ссылкой на сделку и строим множество на клиенте.
    // (НЕ передаём deal_id списком в URL — при сотнях сделок URL раздувается и nginx/Kong отдаёт 502.)
    if (all.length) {
      const { data: tk } = await supabase
        .from("tasks")
        .select("deal_id")
        .not("deal_id", "is", null)
        .neq("status", "done")
        .limit(5000);
      setDealsWithTasks(new Set((tk ?? []).map((r: any) => r.deal_id).filter(Boolean)));
    } else {
      setDealsWithTasks(new Set());
    }
  }, [dealPipelineId, dealStages, dealView, hydrateClients, hydrateProfiles]);

  useEffect(() => { loadPipelines(); loadStages(); }, [loadPipelines, loadStages]);
  useEffect(() => {
    if (tab === "leads" && leadStages.length) loadLeads();
  }, [tab, leadStages.length, loadLeads]);
  useEffect(() => {
    if (tab === "deals" && dealStages.length) loadDeals();
  }, [tab, dealStages.length, loadDeals]);
  useEffect(() => { import("@/lib/notifications").then((m) => m.markSeen("/crm")); }, []);

  // filtered by selected pipeline + archive view (memoized to avoid re-running on every render)
  const visibleLeadStages = useMemo(
    () => leadStages.filter((s) => s.pipeline_id === leadPipelineId && !!s.archived === (leadView === "archived")),
    [leadStages, leadPipelineId, leadView]
  );
  const visibleDealStages = useMemo(
    () => dealStages.filter((s) => s.pipeline_id === dealPipelineId && !!s.archived === (dealView === "archived")),
    [dealStages, dealPipelineId, dealView]
  );
  const visibleLeads = useMemo(() => {
    const keys = new Set(visibleLeadStages.map((s) => s.key));
    return leads.filter((l) => l.pipeline_id === leadPipelineId && keys.has(l.stage));
  }, [leads, leadPipelineId, visibleLeadStages]);
  const visibleDeals = useMemo(() => {
    const keys = new Set(visibleDealStages.map((s) => s.key));
    return deals.filter((d) => d.pipeline_id === dealPipelineId && keys.has(d.stage));
  }, [deals, dealPipelineId, visibleDealStages]);

  const leadPipelines = useMemo(() => pipelines.filter((p) => p.entity_type === "lead"), [pipelines]);
  const dealPipelines = useMemo(() => pipelines.filter((p) => p.entity_type === "deal"), [pipelines]);

  async function moveLead(id: string, stage: string) {
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, stage } : l)));
    const { error } = await supabase.from("leads").update({ stage }).eq("id", id);
    if (error) {
      toast.error(translateError(error));
      loadLeads();
    }
  }
  async function moveDeal(id: string, stage: string) {
    setDeals((prev) => prev.map((d) => (d.id === id ? { ...d, stage } : d)));
    const { error } = await supabase.from("deals").update({ stage }).eq("id", id);
    if (error) {
      toast.error(translateError(error));
      loadDeals();
    }
  }
  async function deleteLead(id: string) {
    const { error } = await supabase.from("leads").delete().eq("id", id);
    if (error) return toast.error(translateError(error));
    toast.success("Лид удалён");
    loadLeads();
  }
  async function deleteDeal(id: string) {
    const { error } = await supabase.from("deals").delete().eq("id", id);
    if (error) return toast.error(translateError(error));
    toast.success("Сделка удалена");
    loadDeals();
  }

  async function renameStage(id: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const { error } = await supabase.from("crm_stages").update({ name: trimmed }).eq("id", id);
    if (error) return toast.error(translateError(error));
    loadStages();
  }
  async function deleteStage(id: string) {
    const { error } = await supabase.from("crm_stages").delete().eq("id", id);
    if (error) return toast.error(translateError(error));
    toast.success("Колонка удалена");
    loadStages();
  }
  async function addStage(entityType: "lead" | "deal", pipelineId: string, name: string, position: number) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const key = `s_${Date.now()}`;
    const { error } = await supabase.from("crm_stages").insert({
      entity_type: entityType, key, name: trimmed, position, pipeline_id: pipelineId,
    });
    if (error) return toast.error(translateError(error));
    loadStages();
  }

  const leadItems = useMemo<KanbanItem[]>(
    () => {
      const q = leadQuery.trim().toLowerCase();
      const arr = visibleLeads.map((l) => ({
        id: l.id, stage: l.stage, title: l.name, amount: l.amount, notes: l.notes,
        created_at: l.created_at,
        client: l.client_id ? clients[l.client_id] : undefined,
        responsible: l.responsible_id ? profiles[l.responsible_id] : undefined,
        kind: "lead" as const,
      }));
      if (!q) return arr;
      return arr.filter((i) =>
        i.title?.toLowerCase().includes(q) ||
        i.notes?.toLowerCase().includes(q) ||
        i.client?.name?.toLowerCase().includes(q) ||
        String(i.amount ?? "").includes(q)
      );
    },
    [visibleLeads, clients, profiles, leadQuery]
  );
  const dealItems = useMemo<KanbanItem[]>(
    () => {
      const q = dealQuery.trim().toLowerCase();
      let src = visibleDeals;
      if (dealFilterResponsible) src = src.filter((d) => d.responsible_id === dealFilterResponsible);
      if (dealNoTasks) src = src.filter((d) => !dealsWithTasks.has(d.id));
      const arr = src.map((d) => ({
        id: d.id, stage: d.stage, title: d.title, amount: d.amount, notes: d.notes,
        created_at: d.created_at,
        client: d.client_id ? clients[d.client_id] : undefined,
        responsible: d.responsible_id ? profiles[d.responsible_id] : undefined,
      }));
      if (!q) return arr;
      return arr.filter((i) =>
        i.title?.toLowerCase().includes(q) ||
        i.notes?.toLowerCase().includes(q) ||
        i.client?.name?.toLowerCase().includes(q) ||
        String(i.amount ?? "").includes(q)
      );
    },
    [visibleDeals, clients, profiles, dealQuery, dealFilterResponsible, dealNoTasks, dealsWithTasks]
  );

  const totalLeadsAmount = useMemo(() => visibleLeads.reduce((s, l) => s + Number(l.amount ?? 0), 0), [visibleLeads]);
  const totalDealsAmount = useMemo(() => visibleDeals.reduce((s, d) => s + Number(d.amount ?? 0), 0), [visibleDeals]);



  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight gradient-text inline-block">CRM</h1>
          <p className="text-muted-foreground mt-1">Лиды, сделки, календарь</p>
        </div>
        <div className="flex gap-3">
          <StatChip label="Лиды" value={visibleLeads.length} amount={totalLeadsAmount} />
          <StatChip label="Сделки" value={visibleDeals.length} amount={totalDealsAmount} />
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="rounded-full bg-muted/60 p-1 h-auto">
          <TabsTrigger value="leads" className="rounded-full data-[state=active]:shadow-sm">Лиды</TabsTrigger>
          <TabsTrigger value="deals" className="rounded-full data-[state=active]:shadow-sm">Сделки</TabsTrigger>
          <TabsTrigger value="calendar" className="rounded-full data-[state=active]:shadow-sm">Календарь</TabsTrigger>
        </TabsList>

        <TabsContent value="leads" className="space-y-4">
          <PipelineBar
            entityType="lead"
            pipelines={leadPipelines}
            selectedId={leadPipelineId}
            onSelect={setLeadPipelineId}
            onChanged={() => { loadPipelines(); loadStages(); }}
          />
          <div className="sticky top-16 z-20 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 -mr-2 pr-2 py-2 bg-background rounded-xl">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <ArchiveToggle value={leadView} onChange={setLeadView} />
              <div className="relative flex-1 min-w-0 lg:max-w-xs">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={leadQuery}
                  onChange={(e) => setLeadQuery(e.target.value)}
                  placeholder="Поиск по лидам..."
                  className="pl-8 h-9"
                />
              </div>
            </div>
            <div className="flex gap-2 shrink-0">
              <StagesManager entityType="lead" pipelineId={leadPipelineId} onChanged={loadStages} />
              <CreateLeadDialog
                stages={visibleLeadStages}
                pipelineId={leadPipelineId}
                onCreated={() => {
                  loadLeads();
                }}
              />
            </div>
          </div>

          <KanbanBoard
            stages={visibleLeadStages}
            items={leadItems}
            onMove={moveLead}
            onOpen={(id) => setDetail({ type: "lead", id })}
            onDelete={deleteLead}
            onRenameStage={renameStage}
            onDeleteStage={deleteStage}
            onAddStage={leadPipelineId ? (name) => addStage("lead", leadPipelineId, name, visibleLeadStages.length) : undefined}
          />
        </TabsContent>

        <TabsContent value="deals" className="space-y-4">
          <PipelineBar
            entityType="deal"
            pipelines={dealPipelines}
            selectedId={dealPipelineId}
            onSelect={setDealPipelineId}
            onChanged={() => { loadPipelines(); loadStages(); }}
          />
          <div className="sticky top-16 z-20 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 -mr-2 pr-2 py-2 bg-background rounded-xl">
            <div className="flex items-center gap-2 flex-1 min-w-0 flex-wrap">
              <ArchiveToggle value={dealView} onChange={setDealView} />
              <div className="relative flex-1 min-w-0 lg:max-w-xs">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={dealQuery}
                  onChange={(e) => setDealQuery(e.target.value)}
                  placeholder="Поиск по сделкам..."
                  className="pl-8 h-9"
                />
              </div>
              <div className="w-[200px]">
                <AssigneePicker
                  value={dealFilterResponsible}
                  onChange={setDealFilterResponsible}
                  placeholder="Все ответственные"
                />
              </div>
              <Button
                variant={dealNoTasks ? "default" : "outline"}
                size="sm"
                className="h-9"
                onClick={() => setDealNoTasks((v) => !v)}
              >
                Без задач
              </Button>
              {(dealFilterResponsible || dealNoTasks) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9"
                  onClick={() => { setDealFilterResponsible(null); setDealNoTasks(false); }}
                >
                  Сбросить
                </Button>
              )}
            </div>
            <div className="flex gap-2 shrink-0">
              <StagesManager entityType="deal" pipelineId={dealPipelineId} onChanged={loadStages} />
              <CreateDealDialog
                stages={visibleDealStages}
                pipelineId={dealPipelineId}
                onCreated={() => {
                  loadDeals();
                }}
              />
            </div>
          </div>

          <KanbanBoard
            stages={visibleDealStages}
            items={dealItems}
            onMove={moveDeal}
            onOpen={(id) => setDetail({ type: "deal", id })}
            onDelete={deleteDeal}
            onRenameStage={renameStage}
            onDeleteStage={deleteStage}
            onAddStage={dealPipelineId ? (name) => addStage("deal", dealPipelineId, name, visibleDealStages.length) : undefined}
          />
        </TabsContent>

        <TabsContent value="calendar" className="space-y-4">
          <CrmCalendar />
        </TabsContent>
      </Tabs>

      {detail && (
        <EntityDetailDialog
          entityType={detail.type}
          entityId={detail.id}
          open={!!detail}
          onOpenChange={(o) => !o && closeDetail()}
          stages={detail.type === "lead" ? visibleLeadStages : visibleDealStages}
          dealStages={visibleDealStages}
          onUpdated={() => {
            loadLeads();
            loadDeals();
          }}
        />
      )}

      {/* Задача, открытая из карточки лида/сделки — на уровне страницы, чтобы переживала обновление (?taskId=...) */}
      {search.taskId && (
        <TaskFullDialog
          taskId={search.taskId}
          open={!!search.taskId}
          onOpenChange={(o) => { if (!o) navigate({ search: (prev: Record<string, unknown>) => ({ ...prev, taskId: undefined }), replace: true }); }}
          onChanged={() => { loadLeads(); loadDeals(); }}
        />
      )}
    </div>
  );
}

function ArchiveToggle({ value, onChange }: { value: "active" | "archived"; onChange: (v: "active" | "archived") => void }) {
  return (
    <div className="inline-flex rounded-full bg-muted/60 p-1">
      <button
        type="button"
        onClick={() => onChange("active")}
        className={`px-3 py-1 text-sm rounded-full transition ${value === "active" ? "bg-background shadow-sm font-medium" : "text-muted-foreground"}`}
      >
        В работе
      </button>
      <button
        type="button"
        onClick={() => onChange("archived")}
        className={`px-3 py-1 text-sm rounded-full transition ${value === "archived" ? "bg-background shadow-sm font-medium" : "text-muted-foreground"}`}
      >
        В архиве
      </button>
    </div>
  );
}


function PipelineBar({
  entityType, pipelines, selectedId, onSelect, onChanged,
}: {
  entityType: "lead" | "deal";
  pipelines: Pipeline[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onChanged: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  async function createPipeline() {
    const trimmed = newName.trim();
    if (!trimmed) { setAdding(false); return; }
    const { data, error } = await supabase
      .from("crm_pipelines")
      .insert({ entity_type: entityType, name: trimmed, position: pipelines.length })
      .select("id")
      .single();
    if (error) return toast.error(translateError(error));
    setNewName(""); setAdding(false);
    if (data?.id) {
      const suffix = Math.random().toString(36).slice(2, 8);
      const defaults = entityType === "deal"
        ? [
            { key: `prep_${suffix}`,     name: "Подготовка иска", position: 0, is_won: false, is_lost: false, color: "#64748b" },
            { key: `filed_${suffix}`,    name: "Подача в суд",    position: 1, is_won: false, is_lost: false, color: "#0ea5e9" },
            { key: `hearings_${suffix}`, name: "Заседания",       position: 2, is_won: false, is_lost: false, color: "#a855f7" },
            { key: `decision_${suffix}`, name: "Решение",         position: 3, is_won: false, is_lost: false, color: "#6366f1" },
            { key: `won_${suffix}`,      name: "Выиграно",        position: 4, is_won: true,  is_lost: false, color: "#10b981" },
            { key: `lost_${suffix}`,     name: "Проиграно",       position: 5, is_won: false, is_lost: true,  color: "#ef4444" },
          ]
        : [
            { key: `new_${suffix}`,       name: "Новый",        position: 0, is_won: false, is_lost: false, color: "#64748b" },
            { key: `contacted_${suffix}`, name: "В работе",     position: 1, is_won: false, is_lost: false, color: "#0ea5e9" },
            { key: `qualified_${suffix}`, name: "Квалифицирован", position: 2, is_won: false, is_lost: false, color: "#a855f7" },
            { key: `won_${suffix}`,       name: "Конвертирован", position: 3, is_won: true,  is_lost: false, color: "#10b981" },
            { key: `lost_${suffix}`,      name: "Отказ",        position: 4, is_won: false, is_lost: true,  color: "#ef4444" },
          ];
      await supabase.from("crm_stages").insert(
        defaults.map((s) => ({ ...s, entity_type: entityType, pipeline_id: data.id })),
      );
      onSelect(data.id);
    }
    onChanged();
  }
  async function renamePipeline(id: string) {
    const trimmed = editName.trim();
    setEditingId(null);
    if (!trimmed) return;
    const { error } = await supabase.from("crm_pipelines").update({ name: trimmed }).eq("id", id);
    if (error) return toast.error(translateError(error));
    onChanged();
  }
  async function deletePipeline(id: string) {
    const { error } = await supabase.from("crm_pipelines").delete().eq("id", id);
    if (error) return toast.error(translateError(error));
    toast.success("Воронка удалена");
    const remaining = pipelines.filter((p) => p.id !== id);
    if (selectedId === id) onSelect(remaining[0]?.id ?? "");
    onChanged();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {pipelines.map((p) => {
        const active = p.id === selectedId;
        const isEditing = editingId === p.id;
        return (
          <div
            key={p.id}
            className={`group flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition-colors ${active ? "bg-primary text-primary-foreground border-primary shadow-sm" : "bg-card hover:border-primary/50"}`}
          >
            {isEditing ? (
              <Input
                autoFocus
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onBlur={() => renamePipeline(p.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") renamePipeline(p.id);
                  if (e.key === "Escape") setEditingId(null);
                }}
                className="h-6 text-sm w-40 bg-background text-foreground"
              />
            ) : (
              <>
                <button onClick={() => onSelect(p.id)} className="font-medium">{p.name}</button>
                {active && (
                  <>
                    <button
                      onClick={() => { setEditingId(p.id); setEditName(p.name); }}
                      className="ml-1 opacity-70 hover:opacity-100"
                      title="Переименовать"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                    </button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <button className="opacity-70 hover:opacity-100" title="Удалить воронку">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Удалить воронку «{p.name}»?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Все её стадии будут удалены. Карточки останутся в базе, но без привязки к воронке.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Отмена</AlertDialogCancel>
                          <AlertDialogAction onClick={() => deletePipeline(p.id)}>Удалить</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </>
                )}
              </>
            )}
          </div>
        );
      })}

      {adding ? (
        <div className="flex items-center gap-1">
          <Input
            autoFocus
            placeholder="Название воронки"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onBlur={createPipeline}
            onKeyDown={(e) => {
              if (e.key === "Enter") createPipeline();
              if (e.key === "Escape") { setNewName(""); setAdding(false); }
            }}
            className="h-8 text-sm w-48"
          />
        </div>
      ) : (
        <button
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-1 rounded-full border border-dashed px-3 py-1.5 text-sm text-muted-foreground hover:border-primary hover:text-primary transition-colors"
        >
          <Plus className="h-3.5 w-3.5" /> Воронка
        </button>
      )}
    </div>
  );
}

interface KanbanItem {
  id: string;
  stage: string;
  title: string;
  amount: number | null;
  notes: string | null;
  created_at: string;
  client?: ClientLite;
  responsible?: ProfileLite;
  kind?: "lead" | "deal";
}

// Bitrix-style stage colors cycled by column position
const BITRIX_STAGE_COLORS = [
  "#ef6c47", "#8a94a6", "#4fb3c7", "#3fae46",
  "#e4b32d", "#a570d4", "#5b8def", "#ec4899",
];
function stageColor(stage: Stage, index: number): string {
  const s = stage as Stage & { is_won?: boolean; is_lost?: boolean; color?: string | null };
  if (s.color) return s.color;
  if (s.is_won) return "#3fae46";
  if (s.is_lost) return "#94a3b8";
  return BITRIX_STAGE_COLORS[index % BITRIX_STAGE_COLORS.length];
}

function KanbanBoard({
  stages,
  items,
  onMove,
  onOpen,
  onDelete,
  onRenameStage,
  onDeleteStage,
  onAddStage,
}: {
  stages: Stage[];
  items: KanbanItem[];
  onMove: (id: string, stage: string) => void;
  onOpen: (id: string) => void;
  onDelete?: (id: string) => void;
  onRenameStage?: (id: string, name: string) => void;
  onDeleteStage?: (id: string) => void;
  onAddStage?: (name: string) => void;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = activeId ? (items.find((i) => i.id === activeId) ?? null) : null;

  function handleDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const id = e.active.id as string;
    const overId = e.over?.id as string | undefined;
    if (!overId) return;
    const targetStage =
      stages.find((s) => s.key === overId)?.key ?? items.find((i) => i.id === overId)?.stage;
    const current = items.find((i) => i.id === id)?.stage;
    if (targetStage && targetStage !== current) onMove(id, targetStage);
  }

  const totalCols = stages.length + (onAddStage ? 1 : 0);

  // Группируем карточки по стадии один раз вместо N .filter()
  const byStage = useMemo(() => {
    const map = new Map<string, KanbanItem[]>();
    for (const it of items) {
      const arr = map.get(it.stage);
      if (arr) arr.push(it);
      else map.set(it.stage, [it]);
    }
    return map;
  }, [items]);

  const topScrollRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [scrollWidth, setScrollWidth] = useState(0);

  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const update = () => setScrollWidth(board.scrollWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(board);
    return () => ro.disconnect();
  }, [stages.length, items.length]);

  const syncing = useRef(false);
  const onTopScroll = () => {
    if (syncing.current) { syncing.current = false; return; }
    if (boardRef.current && topScrollRef.current) {
      syncing.current = true;
      boardRef.current.scrollLeft = topScrollRef.current.scrollLeft;
    }
  };
  const onBoardScroll = () => {
    if (syncing.current) { syncing.current = false; return; }
    if (boardRef.current && topScrollRef.current) {
      syncing.current = true;
      topScrollRef.current.scrollLeft = boardRef.current.scrollLeft;
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={(e) => setActiveId(e.active.id as string)}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={handleDragEnd}
    >
      <div ref={topScrollRef} onScroll={onTopScroll} className="overflow-x-auto mb-2">
        <div style={{ width: scrollWidth, height: 1 }} />
      </div>
      <div
        ref={boardRef}
        onScroll={onBoardScroll}
        className="grid gap-4 overflow-x-auto"
        style={{ gridTemplateColumns: `repeat(${Math.max(totalCols, 1)}, minmax(240px, 1fr))` }}
      >
        {stages.map((s, idx) => {
          const stageItems = byStage.get(s.key) ?? [];
          return (
            <KanbanColumn
              key={s.id}
              stage={s}
              colorIndex={idx}
              items={stageItems}
              onOpen={onOpen}
              onDelete={onDelete}
              activeId={activeId}
              onRenameStage={onRenameStage}
              onDeleteStage={onDeleteStage}
            />
          );
        })}
        {onAddStage && <AddStageColumn onAdd={onAddStage} />}
      </div>
      {typeof document !== "undefined" &&
        createPortal(
          <DragOverlay>
            {active && <KanbanCard item={active} onOpen={() => {}} dragging />}
          </DragOverlay>,
          document.body,
        )}
    </DndContext>
  );
}

function KanbanColumn({
  stage,
  colorIndex,
  items,
  onOpen,
  onDelete,
  activeId,
  onRenameStage,
  onDeleteStage,
}: {
  stage: Stage;
  colorIndex: number;
  items: KanbanItem[];
  onOpen: (id: string) => void;
  onDelete?: (id: string) => void;
  activeId: string | null;
  onRenameStage?: (id: string, name: string) => void;
  onDeleteStage?: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.key });
  const total = items.reduce((s, i) => s + Number(i.amount ?? 0), 0);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(stage.name);
  useEffect(() => { setName(stage.name); }, [stage.name]);

  const color = stageColor(stage, colorIndex);

  function commitRename() {
    setEditing(false);
    const trimmed = name.trim();
    if (trimmed && trimmed !== stage.name && onRenameStage) onRenameStage(stage.id, trimmed);
    else setName(stage.name);
  }

  return (
    <div
      ref={setNodeRef}
      className={`group/col relative flex flex-col max-h-[calc(100vh-260px)] transition-colors ${isOver ? "ring-2 ring-primary/60 rounded-xl" : ""}`}
    >
      {/* Bitrix-style colored header banner */}
      <div
        className="flex items-center gap-2 px-3 py-2 rounded-md text-white shadow-sm shrink-0"
        style={{ backgroundColor: color }}
      >
        {editing && onRenameStage ? (
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRename();
              if (e.key === "Escape") { setName(stage.name); setEditing(false); }
            }}
            className="h-6 text-sm font-semibold bg-white/90 text-foreground border-0"
          />
        ) : (
          <h3
            className={`text-sm font-semibold tracking-tight truncate flex-1 ${onRenameStage ? "cursor-text" : ""}`}
            onClick={() => onRenameStage && setEditing(true)}
            title={onRenameStage ? "Кликните, чтобы переименовать" : undefined}
          >
            {stage.name}
          </h3>
        )}
        <span className="text-sm font-semibold opacity-90 tabular-nums">{items.length}</span>
        {onDeleteStage && !editing && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                className="opacity-0 group-hover/col:opacity-100 transition-opacity inline-flex items-center justify-center rounded-full bg-white/20 hover:bg-white/30 text-white h-5 w-5"
                title="Удалить колонку"
              >
                <X className="h-3 w-3" />
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Удалить колонку «{stage.name}»?</AlertDialogTitle>
                <AlertDialogDescription>
                  Карточки в ней останутся в базе, но не будут отображаться. Действие нельзя отменить.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Отмена</AlertDialogCancel>
                <AlertDialogAction onClick={() => onDeleteStage(stage.id)}>Удалить</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      {/* Amount total row, Bitrix-like */}
      <div className="px-2 py-2 text-center text-sm font-medium text-muted-foreground shrink-0">
        {total > 0 ? `${total.toLocaleString("ru-RU")} ₽` : "0 ₽"}
      </div>

      {/* Cards area */}
      <div className="space-y-2 min-h-[40px] overflow-y-auto pr-1 flex-1 px-1 pb-2">
        {items.map((it) => (
          <DraggableCard key={it.id} item={it} onOpen={onOpen} onDelete={onDelete} hidden={activeId === it.id} />
        ))}
        {items.length === 0 && (
          <div className="rounded-xl border border-dashed border-border/60 py-6 text-center text-xs text-muted-foreground">
            Перетащите сюда
          </div>
        )}
      </div>
    </div>
  );
}

function AddStageColumn({ onAdd }: { onAdd: (name: string) => void }) {
  const [active, setActive] = useState(false);
  const [name, setName] = useState("");
  function commit() {
    const trimmed = name.trim();
    if (trimmed) onAdd(trimmed);
    setName("");
    setActive(false);
  }
  if (!active) {
    return (
      <button
        onClick={() => setActive(true)}
        className="rounded-2xl border border-dashed border-border/60 hover:border-primary/60 hover:bg-primary/5 text-sm text-muted-foreground hover:text-primary transition-colors py-6 px-3 flex items-center justify-center gap-2 min-h-[120px]"
      >
        <Plus className="h-4 w-4" />
        Добавить колонку
      </button>
    );
  }
  return (
    <div className="rounded-2xl border bg-card p-3 pt-4 space-y-2">
      <Input
        autoFocus
        placeholder="Название колонки"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") { setName(""); setActive(false); }
        }}
        className="h-8 text-sm"
      />
      <div className="flex gap-2">
        <Button size="sm" onClick={commit} className="flex-1">Создать</Button>
        <Button size="sm" variant="ghost" onClick={() => { setName(""); setActive(false); }}>Отмена</Button>
      </div>
    </div>
  );
}


function StatChip({ label, value, amount }: { label: string; value: number; amount: number }) {
  return (
    <div className="rounded-2xl border bg-card px-4 py-2 shadow-sm">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">{label}</p>
      <div className="flex items-baseline gap-2 mt-0.5">
        <span className="text-xl font-bold gradient-text">{value}</span>
        {amount > 0 && (
          <span className="text-xs text-muted-foreground">· {amount.toLocaleString("ru-RU")} ₽</span>
        )}
      </div>
    </div>
  );
}

function DraggableCard({
  item,
  onOpen,
  onDelete,
  hidden,
}: {
  item: KanbanItem;
  onOpen: (id: string) => void;
  onDelete?: (id: string) => void;
  hidden: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: item.id });
  const style: React.CSSProperties = {
    opacity: hidden || isDragging ? 0 : 1,
    visibility: hidden || isDragging ? "hidden" : "visible",
  };
  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <KanbanCard item={item} onOpen={onOpen} onDelete={onDelete} />
    </div>
  );
}

function KanbanCard({
  item,
  onOpen,
  onDelete,
  dragging,
}: {
  item: KanbanItem;
  onOpen: (id: string) => void;
  onDelete?: (id: string) => void;
  dragging?: boolean;
}) {
  return (
    <Card
      onClick={() => !dragging && onOpen(item.id)}
      className={`group relative cursor-grab active:cursor-grabbing p-3 space-y-2 rounded-xl border-border/60 hover:border-primary/60 ${dragging ? "shadow-lg ring-2 ring-primary/40 transition-none rotate-1" : "transition-colors"}`}
    >
      {!dragging && (
        <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          {onDelete && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); }}
                  className="inline-flex items-center justify-center rounded-full bg-destructive/10 hover:bg-destructive/20 text-destructive h-6 w-6"
                  title="Удалить"
                >
                  <X className="h-3 w-3" />
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent onClick={(e) => e.stopPropagation()}>
                <AlertDialogHeader>
                  <AlertDialogTitle>Удалить карточку?</AlertDialogTitle>
                  <AlertDialogDescription>Действие нельзя отменить.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Отмена</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onDelete(item.id)}>Удалить</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      )}
      <p className="font-medium leading-tight pr-20">{item.title}</p>
      {item.amount ? (
        <p className="text-sm font-semibold text-primary">
          {Number(item.amount).toLocaleString("ru-RU")} ₽
        </p>
      ) : null}
      {item.client && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground shadow-none">
          {item.client.type === "company" ? (
            <Building2 className="h-3 w-3" />
          ) : (
            <User className="h-3 w-3" />
          )}
          <span className="truncate">{item.client.name}</span>
        </div>
      )}
      {item.notes && (
        <div className="flex items-start gap-1.5 text-xs text-muted-foreground shadow-none">
          <MessageSquare className="h-3 w-3 mt-0.5 shrink-0" />
          <span className="line-clamp-2">{item.notes}</span>
        </div>
      )}
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground shadow-none pt-1 border-t">
        <CalendarDays className="h-3 w-3" />
        <span className="flex-1 truncate">
          {format(new Date(item.created_at), item.kind === "lead" ? "d MMM yyyy, HH:mm" : "d MMM yyyy", { locale: ru })}
        </span>
        {item.responsible && (
          <UserAvatar user={item.responsible} size="xs" role="responsible" roleLabel="Ответственный" />
        )}
      </div>
    </Card>
  );
}

function CreateLeadDialog({ stages, pipelineId, onCreated }: { stages: Stage[]; pipelineId: string | null; onCreated: () => void }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    source: "",
    amount: "",
    notes: "",
    stage: "",
    client_id: null as string | null,
    responsible_id: null as string | null,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && stages[0] && !form.stage) setForm((f) => ({ ...f, stage: stages[0].key }));
  }, [open, stages, form.stage]);

  async function submit() {
    if (!user || !form.name) return;
    setSaving(true);
    const { error } = await supabase.from("leads").insert({
      pipeline_id: pipelineId,
      name: form.name,
      source: form.source || null,
      amount: form.amount ? Number(form.amount) : 0,
      notes: form.notes || null,
      stage: form.stage || stages[0]?.key,
      client_id: form.client_id,
      responsible_id: form.responsible_id,
      created_by: user.id,
    });
    setSaving(false);
    if (error) return toast.error(translateError(error));
    toast.success("Лид создан");
    setOpen(false);
    setForm({ name: "", source: "", amount: "", notes: "", stage: "", client_id: null, responsible_id: null });
    onCreated();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 h-4 w-4" /> Лид
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Новый лид</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Название *">
            <Input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </Field>
          <Field label="Клиент">
            <ClientPicker
              value={form.client_id}
              onChange={(id) => setForm((f) => ({ ...f, client_id: id }))}
            />
          </Field>
          <Field label="Ответственный">
            <AssigneePicker
              value={form.responsible_id}
              onChange={(id) => setForm((f) => ({ ...f, responsible_id: id }))}
            />
          </Field>
          <Field label="Источник">
            <Input
              value={form.source}
              onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}
            />
          </Field>
          <Field label="Сумма">
            <Input
              type="number"
              value={form.amount}
              onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
            />
          </Field>
          <Field label="Стадия">
            <Select value={form.stage} onValueChange={(v) => setForm((f) => ({ ...f, stage: v }))}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {stages.map((s) => (
                  <SelectItem key={s.key} value={s.key}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Комментарий">
            <Textarea
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Отмена
          </Button>
          <Button onClick={submit} disabled={saving || !form.name}>
            {saving ? "..." : "Создать"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateDealDialog({ stages, pipelineId, onCreated }: { stages: Stage[]; pipelineId: string | null; onCreated: () => void }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    amount: "",
    close_date: "",
    notes: "",
    stage: "",
    client_id: null as string | null,
    responsible_id: null as string | null,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && stages[0] && !form.stage) setForm((f) => ({ ...f, stage: stages[0].key }));
  }, [open, stages, form.stage]);

  async function submit() {
    if (!user || !form.title) return;
    setSaving(true);
    const { error } = await supabase.from("deals").insert({
      pipeline_id: pipelineId,
      title: form.title,
      amount: form.amount ? Number(form.amount) : 0,
      close_date: form.close_date || null,
      notes: form.notes || null,
      stage: form.stage || stages[0]?.key,
      client_id: form.client_id,
      responsible_id: form.responsible_id,
      created_by: user.id,
    });
    setSaving(false);
    if (error) return toast.error(translateError(error));
    toast.success("Сделка создана");
    setOpen(false);
    setForm({ title: "", amount: "", close_date: "", notes: "", stage: "", client_id: null, responsible_id: null });
    onCreated();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 h-4 w-4" /> Сделка
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Новая сделка</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Название *">
            <Input
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </Field>
          <Field label="Клиент">
            <ClientPicker
              value={form.client_id}
              onChange={(id) => setForm((f) => ({ ...f, client_id: id }))}
            />
          </Field>
          <Field label="Ответственный">
            <AssigneePicker
              value={form.responsible_id}
              onChange={(id) => setForm((f) => ({ ...f, responsible_id: id }))}
            />
          </Field>
          <Field label="Сумма">
            <Input
              type="number"
              value={form.amount}
              onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
            />
          </Field>
          <Field label="Дата закрытия">
            <Input
              type="date"
              value={form.close_date}
              onChange={(e) => setForm((f) => ({ ...f, close_date: e.target.value }))}
            />
          </Field>
          <Field label="Стадия">
            <Select value={form.stage} onValueChange={(v) => setForm((f) => ({ ...f, stage: v }))}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {stages.map((s) => (
                  <SelectItem key={s.key} value={s.key}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Комментарий">
            <Textarea
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Отмена
          </Button>
          <Button onClick={submit} disabled={saving || !form.title}>
            {saving ? "..." : "Создать"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

const EVENT_TYPES = [
  { value: "hearing", label: "С/З" },
  { value: "meeting", label: "Встреча" },
  { value: "deadline", label: "Дедлайн" },
  { value: "call", label: "Звонок" },
  { value: "other", label: "Другое" },
];

interface Ev {
  id: string;
  title: string;
  event_type: string;
  starts_at: string;
  location: string | null;
}

function CrmCalendar() {
  const [events, setEvents] = useState<Ev[]>([]);
  const load = useCallback(async () => {
    const { data } = await supabase
      .from("calendar_events")
      .select("id,title,event_type,starts_at,location")
      .order("starts_at");
    setEvents((data ?? []) as Ev[]);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const items = events.map((e) => ({
    id: e.id,
    title: e.title,
    date: new Date(e.starts_at),
    badge: EVENT_TYPES.find((t) => t.value === e.event_type)?.label,
    meta: `${format(new Date(e.starts_at), "HH:mm", { locale: ru })}${e.location ? ` · ${e.location}` : ""}`,
  }));

  return (
    <>
      <div className="flex justify-end">
        <CreateRecordDialog
          table="calendar_events"
          title="Новое событие"
          onCreated={load}
          fields={[
            { name: "title", label: "Название", required: true },
            {
              name: "event_type",
              label: "Тип",
              type: "select",
              defaultValue: "meeting",
              options: EVENT_TYPES,
            },
            { name: "starts_at", label: "Начало", type: "datetime-local", required: true },
            { name: "ends_at", label: "Конец", type: "datetime-local" },
            { name: "location", label: "Место" },
            { name: "description", label: "Описание", type: "textarea" },
          ]}
        />
      </div>
      <div className="mt-4">
        <EventsCalendar items={items} />
      </div>
    </>
  );
}
