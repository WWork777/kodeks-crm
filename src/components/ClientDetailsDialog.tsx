import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { ru } from "date-fns/locale";

interface Props {
  clientId: string;
  clientName: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}

interface Lead { id: string; name: string; stage: string; amount: number | null; source: string | null; created_at: string }
interface Deal { id: string; title: string; stage: string; amount: number | null; close_date: string | null; created_at: string }
interface Task { id: string; title: string; status: string; due_date: string | null; created_at: string }

const fmt = (d: string | null) => (d ? format(new Date(d), "d MMM yyyy", { locale: ru }) : "—");
const money = (n: number | null) => (n ? n.toLocaleString("ru-RU") + " ₽" : "—");

export function ClientDetailsDialog({ clientId, clientName, open, onOpenChange }: Props) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    Promise.all([
      supabase.from("leads").select("id,name,stage,amount,source,created_at").eq("client_id", clientId).order("created_at", { ascending: false }),
      supabase.from("deals").select("id,title,stage,amount,close_date,created_at").eq("client_id", clientId).order("created_at", { ascending: false }),
      supabase.from("tasks").select("id,title,status,due_date,created_at").eq("client_id", clientId).order("created_at", { ascending: false }),
    ]).then(([l, d, t]) => {
      setLeads((l.data ?? []) as Lead[]);
      setDeals((d.data ?? []) as Deal[]);
      setTasks((t.data ?? []) as Task[]);
      setLoading(false);
    });
  }, [open, clientId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{clientName}</DialogTitle></DialogHeader>
        <Tabs defaultValue="deals">
          <TabsList>
            <TabsTrigger value="leads">Лиды ({leads.length})</TabsTrigger>
            <TabsTrigger value="deals">Сделки ({deals.length})</TabsTrigger>
            <TabsTrigger value="tasks">Задачи ({tasks.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="leads" className="space-y-2 pt-3">
            {loading ? <p className="text-sm text-muted-foreground">Загрузка…</p>
              : leads.length === 0 ? <p className="text-sm text-muted-foreground py-6 text-center">Нет лидов</p>
              : leads.map((l) => (
                <div key={l.id} className="rounded-lg border p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{l.name}</p>
                    <p className="text-xs text-muted-foreground">{fmt(l.created_at)}{l.source ? ` · ${l.source}` : ""}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <Badge variant="outline" className="text-xs">{l.stage}</Badge>
                    <p className="text-xs text-muted-foreground mt-1">{money(l.amount)}</p>
                  </div>
                </div>
              ))}
          </TabsContent>

          <TabsContent value="deals" className="space-y-2 pt-3">
            {loading ? <p className="text-sm text-muted-foreground">Загрузка…</p>
              : deals.length === 0 ? <p className="text-sm text-muted-foreground py-6 text-center">Нет сделок</p>
              : deals.map((d) => (
                <div key={d.id} className="rounded-lg border p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{d.title}</p>
                    <p className="text-xs text-muted-foreground">{fmt(d.created_at)}{d.close_date ? ` · закрытие ${fmt(d.close_date)}` : ""}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <Badge variant="outline" className="text-xs">{d.stage}</Badge>
                    <p className="text-xs text-muted-foreground mt-1">{money(d.amount)}</p>
                  </div>
                </div>
              ))}
          </TabsContent>

          <TabsContent value="tasks" className="space-y-2 pt-3">
            {loading ? <p className="text-sm text-muted-foreground">Загрузка…</p>
              : tasks.length === 0 ? <p className="text-sm text-muted-foreground py-6 text-center">Нет задач</p>
              : tasks.map((t) => (
                <div key={t.id} className="rounded-lg border p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{t.title}</p>
                    <p className="text-xs text-muted-foreground">{t.due_date ? `срок ${fmt(t.due_date)}` : fmt(t.created_at)}</p>
                  </div>
                  <Badge variant="outline" className="text-xs shrink-0">{t.status}</Badge>
                </div>
              ))}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
