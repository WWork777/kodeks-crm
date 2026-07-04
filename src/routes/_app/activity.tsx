import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { Activity, MessageSquare } from "lucide-react";

export const Route = createFileRoute("/_app/activity")({ component: ActivityPage });

interface Item {
  id: string;
  kind: "history" | "comment";
  entity_type: string;
  entity_id: string;
  actor: string;
  text: string;
  created_at: string;
}

function ActivityPage() {
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [{ data: hist }, { data: comm }, { data: sysMsgs }, { data: events }, { data: prof }, { data: stages }] = await Promise.all([
        supabase.from("crm_history").select("id,entity_type,entity_id,actor_id,action,field,old_value,new_value,created_at")
          .order("created_at", { ascending: false }).limit(100),
        supabase.from("crm_comments").select("id,entity_type,entity_id,author_id,body,created_at")
          .order("created_at", { ascending: false }).limit(60),
        (supabase as any).from("chat_messages").select("id,body,meta,created_at,author_id")
          .eq("kind", "system").order("created_at", { ascending: false }).limit(100),
        supabase.from("calendar_events").select("id,title,starts_at,created_by,created_at,deal_id,lead_id")
          .order("created_at", { ascending: false }).limit(40),
        supabase.from("profiles").select("id,full_name,email"),
        supabase.from("crm_stages").select("key,name,entity_type"),
      ]);
      const profMap: Record<string, string> = {};
      (prof ?? []).forEach((p: any) => { profMap[p.id] = p.full_name || p.email || p.id.slice(0, 6); });
      const stageMap: Record<string, string> = {};
      (stages ?? []).forEach((s: any) => { stageMap[`${s.entity_type}:${s.key}`] = s.name; });
      const stageName = (entity: string, key: string | null) => {
        if (!key) return "—";
        return stageMap[`${entity}:${key}`] ?? stageMap[`lead:${key}`] ?? stageMap[`deal:${key}`] ?? key;
      };

      const merged: Item[] = [];
      (hist ?? []).forEach((h: any) => {
        const actor = h.actor_id ? (profMap[h.actor_id] ?? "—") : "Система";
        let text = "";
        if (h.action === "created") text = `создал ${labelEntity(h.entity_type)} «${h.new_value ?? ""}»`;
        else if (h.field === "stage") text = `изменил стадию ${labelEntity(h.entity_type)}: ${stageName(h.entity_type, h.old_value)} → ${stageName(h.entity_type, h.new_value)}`;
        else if (h.field === "amount") text = `обновил сумму: ${h.old_value} → ${h.new_value} ₽`;
        else if (h.field === "responsible_id") {
          const oldName = h.old_value ? (profMap[h.old_value] ?? "—") : "—";
          const newName = h.new_value ? (profMap[h.new_value] ?? "—") : "—";
          text = `сменил ответственного: ${oldName} → ${newName}`;
        }
        else text = `${h.action} ${h.field ?? ""}`;
        merged.push({ id: "h" + h.id, kind: "history", entity_type: h.entity_type, entity_id: h.entity_id, actor, text, created_at: h.created_at });
      });
      (comm ?? []).forEach((c: any) => {
        const actor = profMap[c.author_id] ?? "—";
        merged.push({ id: "c" + c.id, kind: "comment", entity_type: c.entity_type, entity_id: c.entity_id, actor, text: c.body, created_at: c.created_at });
      });
      (sysMsgs ?? []).forEach((m: any) => {
        const et = m.meta?.entity_type ?? "—";
        const eid = m.meta?.entity_id ?? "";
        merged.push({ id: "s" + m.id, kind: "history", entity_type: et, entity_id: eid, actor: "Система", text: m.body ?? "", created_at: m.created_at });
      });
      (events ?? []).forEach((e: any) => {
        const actor = e.created_by ? (profMap[e.created_by] ?? "—") : "—";
        merged.push({
          id: "e" + e.id,
          kind: "history",
          entity_type: e.deal_id ? "deal" : e.lead_id ? "lead" : "event",
          entity_id: e.deal_id ?? e.lead_id ?? e.id,
          actor,
          text: `запланировал встречу «${e.title}» на ${format(new Date(e.starts_at), "d MMM HH:mm", { locale: ru })}`,
          created_at: e.created_at,
        });
      });
      merged.sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
      if (mounted) setItems(merged.slice(0, 200));
    })();
    return () => { mounted = false; };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-bold tracking-tight gradient-text inline-block">Активность</h1>
        <p className="text-muted-foreground">Лента действий команды</p>
      </div>

      <Card className="p-4">
        {items.length === 0 ? (
          <p className="text-center text-muted-foreground py-12">Пока нет событий</p>
        ) : (
          <ul className="space-y-3">
            {items.map((it) => (
              <li key={it.id} className="flex gap-3 border-b last:border-0 pb-3 last:pb-0">
                <div className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 ${it.kind === "comment" ? "bg-primary/10 text-primary" : "bg-accent/10 text-accent-foreground"}`}>
                  {it.kind === "comment" ? <MessageSquare className="h-4 w-4" /> : <Activity className="h-4 w-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-semibold">{it.actor}</span>{" "}
                    <span className="text-muted-foreground">{it.kind === "comment" ? "написал в " + labelEntity(it.entity_type) : it.text}</span>
                  </p>
                  {it.kind === "comment" && <p className="text-sm mt-1 break-words">{it.text}</p>}
                  <div className="flex items-center gap-2 mt-1">
                    <Badge variant="outline" className="text-[10px] uppercase">{labelEntity(it.entity_type)}</Badge>
                    <span className="text-xs text-muted-foreground">{format(new Date(it.created_at), "d MMM HH:mm", { locale: ru })}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function labelEntity(t: string) {
  switch (t) {
    case "lead": return "лид";
    case "deal": return "сделку";
    case "task": return "задачу";
    default: return t;
  }
}
