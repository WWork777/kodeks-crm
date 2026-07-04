import { useEffect, useState, useMemo } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ClientPicker } from "@/components/ClientPicker";
import { AssigneePicker } from "@/components/AssigneePicker";
import { TaskComments } from "@/components/TaskComments";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";
import { Trash2, ListChecks, CalendarDays, User, Building2, Phone } from "lucide-react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: string;
  due_date: string | null;
  client_id: string | null;
  assignee_id: string | null;
}

interface ClientLite { id: string; name: string; type: string; phone: string | null }

export function TaskDetailDialog({
  taskId, open, onOpenChange, onChanged,
  statusOptions = [],
}: {
  taskId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onChanged?: () => void;
  statusOptions?: { value: string; label: string }[];
}) {
  const [t, setT] = useState<Task | null>(null);
  const [client, setClient] = useState<ClientLite | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !taskId) return;
    supabase.from("tasks").select("id,title,description,status,due_date,client_id,assignee_id").eq("id", taskId).maybeSingle()
      .then(({ data }) => setT(data as Task | null));
  }, [open, taskId]);

  useEffect(() => {
    if (!t?.client_id) { setClient(null); return; }
    supabase.from("clients").select("id,name,type,phone").eq("id", t.client_id).maybeSingle()
      .then(({ data }) => setClient((data ?? null) as ClientLite | null));
  }, [t?.client_id]);

  const statusLabel = useMemo(
    () => statusOptions.find((o) => o.value === t?.status)?.label ?? t?.status ?? "",
    [statusOptions, t?.status],
  );

  if (!t) return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl rounded-2xl">
        <div className="py-10 text-center text-muted-foreground">Загрузка…</div>
      </DialogContent>
    </Dialog>
  );

  const dueLocal = t.due_date ? new Date(t.due_date).toISOString().slice(0, 16) : "";
  const dueDate = t.due_date ? new Date(t.due_date) : null;

  async function save() {
    if (!t) return;
    setSaving(true);
    const { error } = await supabase.from("tasks").update({
      title: t.title,
      description: t.description,
      status: t.status,
      due_date: t.due_date,
      client_id: t.client_id,
      assignee_id: t.assignee_id,
    }).eq("id", t.id);
    setSaving(false);
    if (error) return toast.error(translateError(error));
    toast.success("Сохранено");
    onChanged?.();
    onOpenChange(false);
  }

  async function remove() {
    if (!t) return;
    if (!confirm("Удалить задачу?")) return;
    const { error } = await supabase.from("tasks").delete().eq("id", t.id);
    if (error) return toast.error(translateError(error));
    toast.success("Удалено");
    onChanged?.();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-full p-0 overflow-hidden flex flex-col rounded-2xl shadow-elegant max-h-[92vh]">
        {/* Header */}
        <div className="border-b shrink-0 bg-card">
          <div className="px-6 pt-5 pb-4 pr-14">
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mb-1.5">
              <Badge variant="outline" className="rounded-full text-xs uppercase tracking-wider font-semibold gap-1">
                <ListChecks className="h-3 w-3" /> Задача
              </Badge>
              {statusLabel && (
                <Badge variant="secondary" className="rounded-full text-xs">{statusLabel}</Badge>
              )}
              {dueDate && (
                <span className="text-xs inline-flex items-center gap-1 text-muted-foreground">
                  <CalendarDays className="h-3 w-3" />
                  {format(dueDate, "d MMM yyyy, HH:mm", { locale: ru })}
                </span>
              )}
              {client && (
                <span className="text-sm inline-flex items-center gap-1 text-muted-foreground">
                  {client.type === "company" ? <Building2 className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
                  {client.name}
                </span>
              )}
              {client?.phone && (
                <a href={`tel:${client.phone}`} className="text-sm inline-flex items-center gap-1 text-primary hover:underline" title="Позвонить">
                  <Phone className="h-3.5 w-3.5" />
                  {client.phone}
                </a>
              )}
            </div>
            <h2 className="text-2xl font-bold tracking-tight">{t.title || "Без названия"}</h2>
          </div>
        </div>

        {/* Body */}
        <ScrollArea className="flex-1 min-h-0 bg-muted/20">
          <div className="p-5 space-y-4">
            <FieldSection title="Основное">
              <FieldRow label="Название">
                <Input value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} />
              </FieldRow>
              <FieldRow label="Описание">
                <Textarea rows={3} value={t.description ?? ""} onChange={(e) => setT({ ...t, description: e.target.value })} />
              </FieldRow>
            </FieldSection>

            <FieldSection title="Параметры">
              <div className="grid grid-cols-2 gap-3">
                <FieldRow label="Срок">
                  <Input type="datetime-local" value={dueLocal}
                    onChange={(e) => setT({ ...t, due_date: e.target.value ? new Date(e.target.value).toISOString() : null })} />
                </FieldRow>
                {statusOptions.length > 0 && (
                  <FieldRow label="Статус">
                    <select className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                      value={t.status} onChange={(e) => setT({ ...t, status: e.target.value })}>
                      {statusOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </FieldRow>
                )}
              </div>
            </FieldSection>

            <FieldSection title="Связи">
              <FieldRow label="Клиент">
                <ClientPicker value={t.client_id} onChange={(id) => setT({ ...t, client_id: id })} />
              </FieldRow>
              <FieldRow label="Ответственный">
                <AssigneePicker value={t.assignee_id} onChange={(id) => setT({ ...t, assignee_id: id })} />
              </FieldRow>
            </FieldSection>

            <FieldSection title="Чат задачи">
              <div className="h-80">
                <TaskComments taskId={t.id} />
              </div>
            </FieldSection>
          </div>
        </ScrollArea>

        {/* Footer */}
        <div className="border-t bg-card px-5 py-3 flex items-center gap-2">
          <Button variant="destructive" onClick={remove} className="mr-auto"><Trash2 className="h-4 w-4 mr-1" />Удалить</Button>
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
