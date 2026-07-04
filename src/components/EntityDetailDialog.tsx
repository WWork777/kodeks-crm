import { useEffect, useState, useCallback, useMemo } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog as MiniDialog,
  DialogContent as MiniContent,
  DialogHeader as MiniHeader,
  DialogTitle as MiniTitle,
  DialogFooter as MiniFooter,
} from "@/components/ui/dialog";
import {
  Send, Trash2, CheckCircle2, ArrowRight, XCircle, User, Building2,
  CalendarDays, Wallet, MessageSquare, Info, History as HistoryIcon, Paperclip, Sparkles, Phone,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { ClientPicker } from "./ClientPicker";
import { AssigneePicker } from "./AssigneePicker";
import { DealAttachments } from "./DealAttachments";
import { EntityTasksMeetings } from "./EntityTasksMeetings";
import { ListChecks } from "lucide-react";
import type { Stage } from "./StagesManager";

interface Props {
  entityType: "lead" | "deal";
  entityId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  stages: Stage[];
  dealStages?: Stage[];
  onUpdated: () => void;
}

interface Comment { id: string; body: string; author_id: string; created_at: string; }
interface History { id: string; action: string; field: string | null; old_value: string | null; new_value: string | null; actor_id: string | null; created_at: string; }
interface Profile { id: string; full_name: string | null; email: string | null; }
interface ClientLite { id: string; name: string; type: string; phone: string | null; email: string | null; }

export function EntityDetailDialog({ entityType, entityId, open, onOpenChange, stages, dealStages = [], onUpdated }: Props) {
  const { user, teamId } = useAuth();
  const [record, setRecord] = useState<Record<string, unknown> | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [history, setHistory] = useState<History[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [client, setClient] = useState<ClientLite | null>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [pipelines, setPipelines] = useState<{ id: string; name: string }[]>([]);
  const [localStages, setLocalStages] = useState<Stage[]>([]);

  const table = entityType === "lead" ? "leads" : "deals";

  const loadRecord = useCallback(async () => {
    if (!entityId) return;
    const { data: rec } = await supabase.from(table).select("*").eq("id", entityId).maybeSingle();
    setRecord(rec as Record<string, unknown> | null);
    const cid = (rec as Record<string, unknown> | null)?.client_id as string | null;
    if (cid) {
      const { data: cl } = await supabase.from("clients").select("id,name,type,phone,email").eq("id", cid).maybeSingle();
      setClient((cl ?? null) as ClientLite | null);
    } else {
      setClient(null);
    }
  }, [entityId, table]);

  const loadComments = useCallback(async () => {
    if (!entityId) return;
    const { data: c } = await supabase
      .from("crm_comments").select("*")
      .eq("entity_type", entityType).eq("entity_id", entityId)
      .order("created_at", { ascending: false }).limit(100);
    setComments(((c ?? []) as Comment[]).slice().reverse());
  }, [entityId, entityType]);

  const loadHistory = useCallback(async () => {
    if (!entityId) return;
    const { data: h } = await supabase
      .from("crm_history").select("*")
      .eq("entity_type", entityType).eq("entity_id", entityId)
      .order("created_at", { ascending: false }).limit(100);
    setHistory((h ?? []) as History[]);
  }, [entityId, entityType]);

  const loadProfiles = useCallback(async () => {
    const { data: p } = await supabase.from("profiles").select("id,full_name,email");
    const map: Record<string, Profile> = {};
    (p ?? []).forEach((x) => { map[x.id] = x as Profile; });
    setProfiles(map);
  }, []);

  const loadAll = useCallback(async () => {
    await Promise.all([loadRecord(), loadComments(), loadHistory()]);
  }, [loadRecord, loadComments, loadHistory]);

  // Open: load record + feed in parallel; profiles loaded once.
  useEffect(() => {
    if (!open || !entityId) return;
    loadRecord();
    loadComments();
    loadHistory();
  }, [open, entityId, loadRecord, loadComments, loadHistory]);

  useEffect(() => { if (open) loadProfiles(); }, [open, loadProfiles]);

  // Load pipelines for this entity type (for pipeline switcher)
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("crm_pipelines")
        .select("id,name,position")
        .eq("entity_type", entityType)
        .order("position");
      if (!cancelled) setPipelines((data ?? []).map((p) => ({ id: p.id, name: p.name })));
    })();
    return () => { cancelled = true; };
  }, [open, entityType]);

  // Load stages for the record's pipeline (so stage select stays correct after switching)
  const recordPipelineId = (record?.pipeline_id as string | null) ?? null;
  useEffect(() => {
    if (!open || !recordPipelineId) { setLocalStages([]); return; }
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("crm_stages")
        .select("id,entity_type,key,name,color,position,is_won,is_lost,pipeline_id,archived")
        .eq("pipeline_id", recordPipelineId)
        .order("position");
      if (!cancelled) setLocalStages((data ?? []) as Stage[]);
    })();
    return () => { cancelled = true; };
  }, [open, recordPipelineId]);

  async function changePipeline(newPipelineId: string) {
    if (!entityId || newPipelineId === recordPipelineId) return;
    const { data } = await supabase
      .from("crm_stages")
      .select("key,position")
      .eq("pipeline_id", newPipelineId)
      .order("position")
      .limit(1);
    const firstStage = data?.[0]?.key;
    if (!firstStage) return toast.error("В выбранной воронке нет стадий");
    setSaving(true);
    const { error } = await supabase
      .from(table)
      .update({ pipeline_id: newPipelineId, stage: firstStage } as never)
      .eq("id", entityId);
    setSaving(false);
    if (error) return toast.error(translateError(error));
    toast.success("Воронка изменена");
    await loadRecord();
    onUpdated();
  }

  useEffect(() => {
    if (!open || !entityId) return;
    const ch = supabase
      .channel(`crm-${entityType}-${entityId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "crm_comments", filter: `entity_id=eq.${entityId}` }, () => loadComments())
      .on("postgres_changes", { event: "*", schema: "public", table: "crm_history", filter: `entity_id=eq.${entityId}` }, () => loadHistory())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [open, entityId, entityType, loadComments, loadHistory]);

  async function send() {
    if (!user || !text.trim() || !entityId) return;
    const body = text.trim();
    setText("");
    const { error } = await supabase.from("crm_comments").insert({ entity_type: entityType, entity_id: entityId, author_id: user.id, body });
    if (error) { toast.error(translateError(error)); return; }
    // Баг1: realtime через прокси нестабилен — показываем коммент сразу
    await loadComments();
    // Баг2: дублируем коммент в чат сущности, чтобы он был виден в мессенджере
    if (teamId) {
      try {
        const ttl = String((record?.[entityType === "lead" ? "name" : "title"] as string) ?? "");
        const { data: cid } = await (supabase as any).rpc("ensure_entity_chat", {
          _team_id: teamId, _kind: entityType, _entity_type: entityType, _entity_id: entityId,
          _title: ttl || null, _members: [user.id],
        });
        if (cid) {
          await supabase.from("chat_messages").insert({ chat_id: cid as string, team_id: teamId, author_id: user.id, kind: "text", body } as never);
        }
      } catch { /* не критично */ }
    }
  }

  async function delComment(id: string) {
    const { error } = await supabase.from("crm_comments").delete().eq("id", id);
    if (error) { toast.error(translateError(error)); return; }
    await loadComments();
  }

  async function update(field: string, value: unknown) {
    if (!entityId) return;
    setSaving(true);
    const { error } = await supabase.from(table).update({ [field]: value } as never).eq("id", entityId);
    setSaving(false);
    if (error) return toast.error(translateError(error));
    await loadRecord();
    onUpdated();
  }

  async function rejectLead() {
    if (!entityId) return;
    const lost = stages.find((s) => (s as unknown as { is_lost?: boolean }).is_lost);
    if (!lost) return toast.error("Создайте стадию с признаком «Проиграна» в настройках стадий");
    await update("stage", lost.key);
    toast.success("Лид забракован");
    onOpenChange(false);
  }

  const titleField = entityType === "lead" ? "name" : "title";
  const effectiveStages = localStages.length ? localStages : stages;
  const stageObj = useMemo(() => effectiveStages.find((s) => s.key === record?.stage), [effectiveStages, record]);
  const stageName = (k: string) => effectiveStages.find((s) => s.key === k)?.name ?? k;
  const profName = (id: string | null) => id ? (profiles[id]?.full_name ?? profiles[id]?.email ?? id.slice(0, 6)) : "—";
  const initials = (name: string | null) => (name ?? "?").split(" ").map((s) => s[0]).slice(0, 2).join("").toUpperCase();

  // Merged activity feed (comments + history) — newest first
  type FeedItem =
    | { kind: "comment"; id: string; at: string; author_id: string | null; body: string }
    | { kind: "history"; id: string; at: string; actor_id: string | null; action: string; field: string | null; old_value: string | null; new_value: string | null };
  const feed: FeedItem[] = useMemo(() => {
    const arr: FeedItem[] = [
      ...comments.map((c) => ({ kind: "comment" as const, id: c.id, at: c.created_at, author_id: c.author_id, body: c.body })),
      ...history.map((h) => ({ kind: "history" as const, id: h.id, at: h.created_at, actor_id: h.actor_id, action: h.action, field: h.field, old_value: h.old_value, new_value: h.new_value })),
    ];
    arr.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    return arr;
  }, [comments, history]);

  if (!record) return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl h-[85vh] rounded-2xl">
        <div className="flex items-center justify-center h-full text-muted-foreground">Загрузка...</div>
      </DialogContent>
    </Dialog>
  );

  const title = String(record[titleField] ?? "");
  const amount = record.amount ? Number(record.amount) : null;
  const created = record.created_at ? new Date(String(record.created_at)) : null;


  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-7xl w-full h-[92vh] p-0 overflow-hidden flex flex-col rounded-2xl shadow-elegant max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none max-sm:border-0">
          {/* Header */}
          <div className="border-b shrink-0 bg-card">
            <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3 pr-12 sm:pr-14 flex items-start justify-between gap-3 sm:gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mb-1.5">
                  <Badge variant="outline" className="rounded-full text-xs uppercase tracking-wider font-semibold">
                    {entityType === "lead" ? "Лид" : "Сделка"}
                  </Badge>
                  {amount ? (
                    <span className="text-sm font-semibold inline-flex items-center gap-1 text-foreground">
                      <Wallet className="h-3.5 w-3.5" />
                      {amount.toLocaleString("ru-RU")} ₽
                    </span>
                  ) : null}
                  {client && (
                    <span className="text-sm inline-flex items-center gap-1 text-muted-foreground">
                      {client.type === "company" ? <Building2 className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
                      {client.name}
                    </span>
                  )}
                  {client?.phone && (() => {
                    const phones = client.phone.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
                    const first = phones[0] ?? client.phone;
                    return (
                      <a
                        href={`tel:${first}`}
                        className="text-sm inline-flex items-center gap-1 text-primary hover:underline"
                        title={phones.join(", ")}
                      >
                        <Phone className="h-3.5 w-3.5" />
                        {first}{phones.length > 1 ? ` +${phones.length - 1}` : ""}
                      </a>
                    );
                  })()}
                  {created && (
                    <span className="text-xs inline-flex items-center gap-1 text-muted-foreground">
                      <CalendarDays className="h-3 w-3" />
                      {format(created, "d MMM yyyy", { locale: ru })}
                    </span>
                  )}
                </div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight truncate">{title || "Без названия"}</h2>
              </div>
              {entityType === "lead" && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button className="gap-2 shadow-glow shrink-0 max-sm:px-3">
                      <CheckCircle2 className="h-4 w-4" /> <span className="max-sm:hidden">Завершить</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuItem onClick={() => setConvertOpen(true)} className="gap-2 py-2.5">
                      <Sparkles className="h-4 w-4 text-primary" />
                      <div>
                        <p className="font-medium">Создать сделку</p>
                        <p className="text-xs text-muted-foreground shadow-none">На основе этого лида</p>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={rejectLead} className="gap-2 py-2.5 text-destructive focus:text-destructive">
                      <XCircle className="h-4 w-4" />
                      <div>
                        <p className="font-medium">Забраковать</p>
                        <p className="text-xs text-muted-foreground shadow-none">Перевести в проигранные</p>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>

            {/* Stage chevron bar */}
            <div className="px-4 sm:px-6 pb-3 overflow-x-auto">
              <div className="flex items-stretch gap-0 min-w-fit">
                {effectiveStages.map((s, idx) => {
                  const active = s.key === record.stage;
                  const color = (s as unknown as { color?: string }).color || "#64748b";
                  const clip = idx === 0
                    ? "polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%)"
                    : idx === effectiveStages.length - 1
                      ? "polygon(0 0, 100% 0, 100% 100%, 0 100%, 10px 50%)"
                      : "polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%, 10px 50%)";
                  const style: React.CSSProperties = {
                    clipPath: clip,
                    marginLeft: idx === 0 ? 0 : -1,
                    backgroundColor: active ? color : `color-mix(in oklab, ${color} 14%, transparent)`,
                    color: active ? "#fff" : `color-mix(in oklab, ${color} 85%, var(--foreground))`,
                  };
                  return (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => update("stage", s.key)}
                      className="relative px-4 py-2 text-xs font-medium whitespace-nowrap min-w-[120px] text-center transition-colors hover:brightness-110"
                      style={style}
                      title={s.name}
                    >
                      <span className="truncate block">{s.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Body: left fields + right activity (на мобильном — вертикальный стек) */}
          <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[minmax(0,440px)_1fr] overflow-hidden">
            {/* Left fields panel */}
            <ScrollArea className="bg-muted/20 border-b lg:border-b-0 lg:border-r max-lg:h-[28vh] max-lg:shrink-0">
              <div className="p-4 sm:p-5 space-y-4">
                <FieldSection title="Основное">
                  <FieldRow label={entityType === "lead" ? "Имя" : "Название"}>
                    <Input
                      defaultValue={String(record[titleField] ?? "")}
                      onBlur={(e) => e.target.value !== record[titleField] && update(titleField, e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Воронка">
                    <Select
                      value={recordPipelineId ?? ""}
                      onValueChange={(v) => changePipeline(v)}
                      disabled={saving || pipelines.length === 0}
                    >
                      <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                      <SelectContent>
                        {pipelines.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FieldRow>
                  <FieldRow label="Стадия">
                    <Select value={String(record.stage ?? "")} onValueChange={(v) => update("stage", v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {effectiveStages.map((s) => <SelectItem key={s.key} value={s.key}>{s.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FieldRow>
                  <FieldRow label="Сумма">
                    <Input
                      type="number"
                      defaultValue={String(record.amount ?? "")}
                      onBlur={(e) => Number(e.target.value) !== Number(record.amount) && update("amount", Number(e.target.value) || 0)}
                    />
                  </FieldRow>
                  <FieldRow label="Клиент">
                    <ClientPicker value={(record.client_id as string) ?? null} onChange={(id) => update("client_id", id)} />
                    {client?.phone && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5">
                        {client.phone.split(/[,;]/).map((s) => s.trim()).filter(Boolean).map((p, i) => (
                          <a key={i} href={`tel:${p}`} className="text-xs text-primary hover:underline inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" />{p}
                          </a>
                        ))}
                      </div>
                    )}
                    {client?.email && (
                      <a href={`mailto:${client.email}`} className="text-xs text-muted-foreground hover:underline block mt-1 truncate">
                        {client.email}
                      </a>
                    )}
                  </FieldRow>
                  <FieldRow label="Ответственный">
                    <AssigneePicker value={(record.responsible_id as string) ?? null} onChange={(id) => update("responsible_id", id)} />
                  </FieldRow>
                </FieldSection>

                <FieldSection title="Комментарий / заметки">
                  <Textarea
                    rows={5}
                    defaultValue={String(record.notes ?? "")}
                    onBlur={(e) => e.target.value !== (record.notes ?? "") && update("notes", e.target.value)}
                    placeholder="Описание, особенности, договорённости…"
                  />
                </FieldSection>

                {entityType === "deal" && (
                  <FieldSection title="Судебное дело · Первая инстанция">
                    <FieldRow label="№ дела">
                      <Input
                        defaultValue={String(record.case_number ?? "")}
                        onBlur={(e) => e.target.value !== (record.case_number ?? "") && update("case_number", e.target.value || null)}
                        placeholder="А40-12345/2025"
                      />
                    </FieldRow>
                    <FieldRow label="Наименование суда">
                      <Input
                        defaultValue={String(record.court_name ?? "")}
                        onBlur={(e) => e.target.value !== (record.court_name ?? "") && update("court_name", e.target.value || null)}
                      />
                    </FieldRow>
                    <FieldRow label="Судья">
                      <Input
                        defaultValue={String(record.judge ?? "")}
                        onBlur={(e) => e.target.value !== (record.judge ?? "") && update("judge", e.target.value || null)}
                      />
                    </FieldRow>
                    <FieldRow label="Истец">
                      <Input
                        defaultValue={String(record.plaintiff ?? "")}
                        onBlur={(e) => e.target.value !== (record.plaintiff ?? "") && update("plaintiff", e.target.value || null)}
                      />
                    </FieldRow>
                    <FieldRow label="Ответчик">
                      <Input
                        defaultValue={String(record.defendant ?? "")}
                        onBlur={(e) => e.target.value !== (record.defendant ?? "") && update("defendant", e.target.value || null)}
                      />
                    </FieldRow>
                    <FieldRow label="Ссылка на дело">
                      <Input
                        type="url"
                        defaultValue={String(record.court_url ?? "")}
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          const normalized = v && !/^https?:\/\//i.test(v) ? `https://${v}` : v;
                          if (normalized !== (record.court_url ?? "")) {
                            if (normalized !== e.target.value) e.target.value = normalized;
                            update("court_url", normalized || null);
                          }
                        }}
                      />
                      {record.court_url ? (
                        <a
                          href={/^https?:\/\//i.test(String(record.court_url)) ? String(record.court_url) : `https://${record.court_url}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block text-xs text-primary underline break-all hover:opacity-80 mt-1"
                        >
                          Открыть дело →
                        </a>
                      ) : null}
                    </FieldRow>

                    <Accordion type="multiple" className="border-t pt-1">
                      {([
                        { key: "appeal", label: "Апелляционная инстанция" },
                        { key: "cassation", label: "Кассационная инстанция" },
                        { key: "supreme", label: "Верховный суд" },
                      ] as const).map((inst) => {
                        const instances = (record.instances as Record<string, Record<string, string | null>> | null) ?? {};
                        const data = instances[inst.key] ?? {};
                        const saveInst = (field: string, value: string) => {
                          const next = { ...instances, [inst.key]: { ...data, [field]: value || null } };
                          update("instances", next);
                        };
                        return (
                          <AccordionItem key={inst.key} value={inst.key}>
                            <AccordionTrigger className="text-sm font-medium">{inst.label}</AccordionTrigger>
                            <AccordionContent>
                              <div className="space-y-3 pt-2">
                                <FieldRow label="№ дела">
                                  <Input defaultValue={data.case_number ?? ""} onBlur={(e) => e.target.value !== (data.case_number ?? "") && saveInst("case_number", e.target.value)} />
                                </FieldRow>
                                <FieldRow label="Наименование суда">
                                  <Input defaultValue={data.court_name ?? ""} onBlur={(e) => e.target.value !== (data.court_name ?? "") && saveInst("court_name", e.target.value)} />
                                </FieldRow>
                                <FieldRow label="Судья">
                                  <Input defaultValue={data.judge ?? ""} onBlur={(e) => e.target.value !== (data.judge ?? "") && saveInst("judge", e.target.value)} />
                                </FieldRow>
                                <FieldRow label="Истец">
                                  <Input defaultValue={data.plaintiff ?? ""} onBlur={(e) => e.target.value !== (data.plaintiff ?? "") && saveInst("plaintiff", e.target.value)} />
                                </FieldRow>
                                <FieldRow label="Ответчик">
                                  <Input defaultValue={data.defendant ?? ""} onBlur={(e) => e.target.value !== (data.defendant ?? "") && saveInst("defendant", e.target.value)} />
                                </FieldRow>
                                <FieldRow label="Ссылка на дело">
                                  <Input
                                    type="url"
                                    defaultValue={data.court_url ?? ""}
                                    onBlur={(e) => {
                                      const v = e.target.value.trim();
                                      const normalized = v && !/^https?:\/\//i.test(v) ? `https://${v}` : v;
                                      if (normalized !== (data.court_url ?? "")) {
                                        if (normalized !== e.target.value) e.target.value = normalized;
                                        saveInst("court_url", normalized);
                                      }
                                    }}
                                  />
                                  {data.court_url ? (
                                    <a
                                      href={/^https?:\/\//i.test(data.court_url) ? data.court_url : `https://${data.court_url}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-block text-xs text-primary underline break-all hover:opacity-80 mt-1"
                                    >
                                      Открыть дело →
                                    </a>
                                  ) : null}
                                </FieldRow>
                              </div>
                            </AccordionContent>
                          </AccordionItem>
                        );
                      })}
                    </Accordion>
                  </FieldSection>
                )}

                {saving && <p className="text-xs text-muted-foreground">Сохранение…</p>}
              </div>
            </ScrollArea>

            {/* Right: activity feed */}
            <Tabs defaultValue="activity" className="flex flex-col min-h-0 flex-1 overflow-hidden">
              <div className="px-4 sm:px-5 pt-3 shrink-0 border-b bg-card overflow-x-auto">
                <TabsList className="rounded-full bg-muted/60 p-1 h-auto">
                  <TabsTrigger value="activity" className="rounded-full data-[state=active]:shadow-sm gap-1.5">
                    <MessageSquare className="h-3.5 w-3.5" /> Активность
                    {feed.length > 0 && <span className="ml-1 text-xs opacity-70">{feed.length}</span>}
                  </TabsTrigger>
                  <TabsTrigger value="plan" className="rounded-full data-[state=active]:shadow-sm gap-1.5">
                    <ListChecks className="h-3.5 w-3.5" /> Задачи и встречи
                  </TabsTrigger>
                  {entityType === "deal" && (
                    <TabsTrigger value="files" className="rounded-full data-[state=active]:shadow-sm gap-1.5">
                      <Paperclip className="h-3.5 w-3.5" /> Вложения
                    </TabsTrigger>
                  )}
                </TabsList>
              </div>

              <TabsContent value="activity" className="flex-1 overflow-hidden flex flex-col mt-0">
                {/* Composer */}
                <div className="border-b p-4 bg-card shrink-0">
                  <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-2">Комментарий</div>
                  <Textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        if (text.trim()) send();
                      }
                    }}
                    placeholder="Написать комментарий и нажать Enter…"
                    rows={2}
                    className="resize-none"
                  />
                  <div className="flex justify-end mt-2">
                    <Button onClick={send} disabled={!text.trim()} size="sm" className="gap-1.5">
                      <Send className="h-3.5 w-3.5" /> Отправить
                    </Button>
                  </div>
                </div>

                {/* Feed */}
                <ScrollArea className="flex-1">
                  <div className="p-5">
                    {feed.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-12 text-center">
                        <MessageSquare className="h-10 w-10 mx-auto mb-2 opacity-30" />
                        Активности пока нет
                      </p>
                    ) : (
                      <ol className="relative border-l-2 border-border ml-3 space-y-4">
                        {feed.map((item) => {
                          const when = format(new Date(item.at), "d MMM HH:mm", { locale: ru });
                          if (item.kind === "comment") {
                            const mine = item.author_id === user?.id;
                            return (
                              <li key={`c-${item.id}`} className="pl-5 relative group">
                                <span className="absolute -left-[9px] top-1.5 h-4 w-4 rounded-full ring-4 ring-background bg-primary/10 flex items-center justify-center">
                                  <MessageSquare className="h-2.5 w-2.5 text-primary" />
                                </span>
                                <div className="rounded-xl border bg-card p-3 shadow-sm">
                                  <div className="flex items-baseline justify-between gap-3 mb-1">
                                    <div className="text-xs text-muted-foreground">
                                      <span className="font-semibold text-foreground">{profName(item.author_id)}</span>
                                      <span className="ml-1.5 text-[10px] uppercase tracking-wider bg-primary/10 text-primary px-1.5 py-0.5 rounded">Комментарий</span>
                                    </div>
                                    <span className="text-xs text-muted-foreground whitespace-nowrap flex items-center gap-2">
                                      {when}
                                      {mine && (
                                        <button
                                          onClick={() => delComment(item.id)}
                                          className="opacity-0 group-hover:opacity-100 transition-opacity"
                                          title="Удалить"
                                        >
                                          <Trash2 className="h-3 w-3 text-muted-foreground hover:text-destructive" />
                                        </button>
                                      )}
                                    </span>
                                  </div>
                                  <p className="text-sm whitespace-pre-wrap break-words">{item.body}</p>
                                </div>
                              </li>
                            );
                          }
                          return (
                            <li key={`h-${item.id}`} className="pl-5 relative">
                              <span className={`absolute -left-[7px] top-2 h-3 w-3 rounded-full ring-4 ring-background ${item.action === "created" ? "bg-primary" : "bg-accent"}`} />
                              <div className="flex items-baseline justify-between gap-3 py-1">
                                <div className="text-sm">
                                  <span className="font-semibold">{profName(item.actor_id)}</span>{" "}
                                  {item.action === "created" ? (
                                    <span className="text-muted-foreground">создал(а) запись</span>
                                  ) : (
                                    <span className="text-muted-foreground">
                                      изменил(а) <span className="font-medium text-foreground">{fieldLabel(item.field)}</span>:{" "}
                                      <span className="line-through opacity-60">{item.field === "stage" ? stageName(item.old_value ?? "") : (item.old_value ?? "—")}</span>
                                      <ArrowRight className="inline h-3 w-3 mx-1" />
                                      <span className="font-medium text-foreground">{item.field === "stage" ? stageName(item.new_value ?? "") : (item.new_value ?? "—")}</span>
                                    </span>
                                  )}
                                </div>
                                <span className="text-xs text-muted-foreground whitespace-nowrap">{when}</span>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </div>
                </ScrollArea>
              </TabsContent>

              {entityId && (
                <TabsContent value="plan" className="flex-1 overflow-y-auto p-5 mt-0">
                  <EntityTasksMeetings
                    entityType={entityType}
                    entityId={entityId}
                    clientId={(record.client_id as string) ?? null}
                  />
                </TabsContent>
              )}

              {entityType === "deal" && entityId && (
                <TabsContent value="files" className="flex-1 overflow-y-auto p-5 mt-0">
                  <DealAttachments dealId={entityId} />
                </TabsContent>
              )}
            </Tabs>
          </div>
        </DialogContent>
      </Dialog>

      {entityType === "lead" && record && (
        <ConvertLeadDialog
          open={convertOpen}
          onOpenChange={setConvertOpen}
          lead={record}
          onDone={() => {
            onOpenChange(false);
            onUpdated();
          }}
        />
      )}
    </>
  );
}

function ConvertLeadDialog({
  open, onOpenChange, lead, onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  lead: Record<string, unknown>;
  onDone: () => void;
}) {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [pipelineId, setPipelineId] = useState<string>("");
  const [stage, setStage] = useState("");
  const [saving, setSaving] = useState(false);
  const [pipelines, setPipelines] = useState<{ id: string; name: string }[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);

  useEffect(() => {
    if (!open) return;
    setTitle(String(lead.name ?? ""));
    setAmount(lead.amount ? String(lead.amount) : "");
    (async () => {
      const { data } = await supabase
        .from("crm_pipelines")
        .select("id,name")
        .eq("entity_type", "deal")
        .order("position");
      const list = (data ?? []) as { id: string; name: string }[];
      setPipelines(list);
      if (list[0]) setPipelineId((prev) => prev || list[0].id);
    })();
  }, [open, lead]);

  useEffect(() => {
    if (!pipelineId) { setStages([]); return; }
    (async () => {
      const { data } = await supabase
        .from("crm_stages")
        .select("*")
        .eq("entity_type", "deal")
        .eq("pipeline_id", pipelineId)
        .order("position");
      const s = (data ?? []) as Stage[];
      setStages(s);
      setStage(s[0]?.key ?? "");
    })();
  }, [pipelineId]);

  async function submit() {
    if (!user || !title || !stage || !pipelineId) return;
    setSaving(true);
    const { error } = await supabase.from("deals").insert({
      title,
      amount: amount ? Number(amount) : 0,
      stage,
      pipeline_id: pipelineId,
      client_id: (lead.client_id as string) ?? null,
      notes: lead.notes ? `Из лида: ${lead.notes}` : "Создано из лида",
      created_by: user.id,
    });
    if (error) {
      setSaving(false);
      return toast.error(translateError(error));
    }
    const { error: delErr } = await supabase.from("leads").delete().eq("id", lead.id as string);
    setSaving(false);
    if (delErr) return toast.error(translateError(delErr));
    toast.success("Лид переведён в сделку");
    onOpenChange(false);
    onDone();
  }

  return (
    <MiniDialog open={open} onOpenChange={onOpenChange}>
      <MiniContent className="max-w-md rounded-2xl">
        <MiniHeader>
          <MiniTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Создать сделку из лида
          </MiniTitle>
        </MiniHeader>
        <div className="space-y-3">
          <div className="space-y-2">
            <Label>Название *</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Сумма</Label>
            <Input
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={amount ? Number(amount).toLocaleString("ru-RU") : ""}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
                setAmount(digits);
              }}
            />
          </div>
          <div className="space-y-2">
            <Label>Воронка *</Label>
            <Select value={pipelineId} onValueChange={setPipelineId}>
              <SelectTrigger><SelectValue placeholder="Выберите воронку" /></SelectTrigger>
              <SelectContent>
                {pipelines.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {pipelines.length === 0 && (
              <p className="text-xs text-destructive">Нет воронок для сделок. Создайте их во вкладке «Сделки».</p>
            )}
          </div>
          <div className="space-y-2">
            <Label>Стадия *</Label>
            <Select value={stage} onValueChange={setStage}>
              <SelectTrigger><SelectValue placeholder="Выберите" /></SelectTrigger>
              <SelectContent>
                {stages.map((s) => <SelectItem key={s.key} value={s.key}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {pipelineId && stages.length === 0 && (
              <p className="text-xs text-destructive">Нет стадий в этой воронке.</p>
            )}
          </div>
        </div>
        <MiniFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button onClick={submit} disabled={saving || !title || !stage || !pipelineId} className="gap-2">
            {saving ? "..." : <><Sparkles className="h-4 w-4" /> Создать</>}
          </Button>
        </MiniFooter>
      </MiniContent>
    </MiniDialog>
  );
}

function fieldLabel(f: string | null) {
  return ({ stage: "стадию", amount: "сумму", responsible_id: "ответственного" } as Record<string, string>)[f ?? ""] ?? f ?? "";
}

function FieldSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-4 space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground font-medium">{label}</Label>
      {children}
    </div>
  );
}
