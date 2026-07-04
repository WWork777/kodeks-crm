import { useEffect, useState, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { AssigneePicker } from "@/components/AssigneePicker";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";
import { Trash2, ExternalLink, CalendarDays, MapPin, Users } from "lucide-react";

interface Ev {
  id: string;
  title: string;
  event_type: string;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  description: string | null;
  owner_id: string | null;
  deal_id: string | null;
  lead_id: string | null;
}

interface DealOpt { id: string; title: string; }
interface LeadOpt { id: string; name: string; }

export function EventDetailDialog({
  eventId, open, onOpenChange, onChanged,
  typeOptions = [],
  deals = [],
  leads = [],
}: {
  eventId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onChanged?: () => void;
  typeOptions?: { value: string; label: string }[];
  deals?: DealOpt[];
  leads?: LeadOpt[];
}) {
  const [e, setE] = useState<Ev | null>(null);
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();

  function openLinked() {
    if (!e) return;
    if (e.deal_id) {
      onOpenChange(false);
      navigate({ to: "/crm", search: { dealId: e.deal_id, tab: "calendar", from: "calendar" } as never });
    } else if (e.lead_id) {
      onOpenChange(false);
      navigate({ to: "/crm", search: { leadId: e.lead_id, tab: "calendar", from: "calendar" } as never });
    }
  }

  useEffect(() => {
    if (!open || !eventId) return;
    supabase.from("calendar_events").select("id,title,event_type,starts_at,ends_at,location,description,owner_id,deal_id,lead_id").eq("id", eventId).maybeSingle()
      .then(({ data }) => setE(data as Ev | null));
  }, [open, eventId]);

  const typeLabel = useMemo(
    () => typeOptions.find((o) => o.value === e?.event_type)?.label ?? e?.event_type ?? "",
    [typeOptions, e?.event_type],
  );

  if (!e) return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl rounded-2xl">
        <div className="py-10 text-center text-muted-foreground">Загрузка…</div>
      </DialogContent>
    </Dialog>
  );

  // Кемерово = UTC+7: показываем «настенное» время Кемерово, а вводимое трактуем как кемеровское
  const KEMEROVO_OFFSET_MS = 7 * 60 * 60 * 1000;
  const toLocal = (s: string | null) => s ? new Date(new Date(s).getTime() + KEMEROVO_OFFSET_MS).toISOString().slice(0, 16) : "";
  const fromLocal = (v: string) => v ? new Date((v.length === 16 ? v + ":00" : v) + "+07:00").toISOString() : null;
  const MON = ["янв","фев","мар","апр","мая","июн","июл","авг","сен","окт","ноя","дек"];
  const fmtK = (iso: string, withDate: boolean) => {
    const d = new Date(new Date(iso).getTime() + KEMEROVO_OFFSET_MS);
    const hm = `${String(d.getUTCHours()).padStart(2,"0")}:${String(d.getUTCMinutes()).padStart(2,"0")}`;
    return withDate ? `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${hm}` : hm;
  };

  async function save() {
    if (!e) return;
    setSaving(true);
    const { error } = await supabase.from("calendar_events").update({
      title: e.title,
      event_type: e.event_type as never,
      starts_at: e.starts_at,
      ends_at: e.ends_at,
      location: e.location,
      description: e.description,
      owner_id: e.owner_id,
      deal_id: e.deal_id,
      lead_id: e.lead_id,
    }).eq("id", e.id);
    setSaving(false);
    if (error) return toast.error(translateError(error));
    toast.success("Сохранено");
    onChanged?.();
    onOpenChange(false);
  }

  async function remove() {
    if (!e) return;
    if (!confirm("Удалить событие?")) return;
    const { error } = await supabase.from("calendar_events").delete().eq("id", e.id);
    if (error) return toast.error(translateError(error));
    toast.success("Удалено");
    onChanged?.();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-full p-0 overflow-hidden !flex flex-col max-h-[85vh] rounded-2xl shadow-elegant">
        {/* Header */}
        <div className="border-b shrink-0 bg-card">
          <div className="px-6 pt-5 pb-4 pr-14">
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mb-1.5">
              <Badge variant="outline" className="rounded-full text-xs uppercase tracking-wider font-semibold gap-1">
                <Users className="h-3 w-3" /> Событие
              </Badge>
              {typeLabel && (
                <Badge variant="secondary" className="rounded-full text-xs">{typeLabel}</Badge>
              )}
              <span className="text-xs inline-flex items-center gap-1 text-muted-foreground">
                <CalendarDays className="h-3 w-3" />
                {fmtK(e.starts_at, true)}
                {e.ends_at ? ` – ${fmtK(e.ends_at, false)}` : ""}
              </span>
              {e.location && (
                <span className="text-xs inline-flex items-center gap-1 text-muted-foreground">
                  <MapPin className="h-3 w-3" />
                  {e.location}
                </span>
              )}
            </div>
            <h2 className="text-2xl font-bold tracking-tight">{e.title || "Без названия"}</h2>
          </div>
        </div>

        {/* Body */}
        <div className="bg-muted/20 flex-1 overflow-y-auto min-h-0">
          <div className="p-5 space-y-4">
            <FieldSection title="Основное">
              <FieldRow label="Название">
                <Input value={e.title} onChange={(ev) => setE({ ...e, title: ev.target.value })} />
              </FieldRow>
              {typeOptions.length > 0 && (
                <FieldRow label="Тип">
                  <select className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                    value={e.event_type} onChange={(ev) => setE({ ...e, event_type: ev.target.value })}>
                    {typeOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </FieldRow>
              )}
              <FieldRow label="Описание">
                <Textarea rows={3} value={e.description ?? ""} onChange={(ev) => setE({ ...e, description: ev.target.value })} />
              </FieldRow>
            </FieldSection>

            <FieldSection title="Время и место">
              <div className="grid grid-cols-2 gap-3">
                <FieldRow label="Начало">
                  <Input type="datetime-local" value={toLocal(e.starts_at)}
                    onChange={(ev) => setE({ ...e, starts_at: fromLocal(ev.target.value) ?? e.starts_at })} />
                </FieldRow>
                <FieldRow label="Конец">
                  <Input type="datetime-local" value={toLocal(e.ends_at)}
                    onChange={(ev) => setE({ ...e, ends_at: fromLocal(ev.target.value) })} />
                </FieldRow>
              </div>
              <FieldRow label="Место">
                <Input value={e.location ?? ""} onChange={(ev) => setE({ ...e, location: ev.target.value })} />
              </FieldRow>
            </FieldSection>

            <FieldSection title="Связи">
              <FieldRow label="Ответственный">
                <AssigneePicker value={e.owner_id} onChange={(id) => setE({ ...e, owner_id: id })} />
              </FieldRow>
              <div className="grid grid-cols-2 gap-3">
                <FieldRow label="Сделка">
                  <select className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
                    value={e.deal_id ?? ""}
                    onChange={(ev) => setE({ ...e, deal_id: ev.target.value || null, lead_id: ev.target.value ? null : e.lead_id })}>
                    <option value="">— не выбрана —</option>
                    {deals.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
                  </select>
                </FieldRow>
                <FieldRow label="Лид">
                  <select className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
                    value={e.lead_id ?? ""}
                    onChange={(ev) => setE({ ...e, lead_id: ev.target.value || null, deal_id: ev.target.value ? null : e.deal_id })}>
                    <option value="">— не выбран —</option>
                    {leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </FieldRow>
              </div>
            </FieldSection>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t bg-card px-5 py-3 flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="destructive" onClick={remove} className="mr-auto"><Trash2 className="h-4 w-4 mr-1" />Удалить</Button>
          {(e.deal_id || e.lead_id) && (
            <Button variant="secondary" onClick={openLinked}>
              <ExternalLink className="h-4 w-4 mr-1" />
              {e.deal_id ? "Открыть сделку" : "Открыть лид"}
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button onClick={save} disabled={saving} className="shadow-glow">Сохранить</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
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
