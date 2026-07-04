import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Settings2, Trash2, Plus, ArrowUp, ArrowDown, GripVertical, Archive, ArchiveRestore } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

import { translateError } from "@/lib/error-messages";
export interface Stage { id: string; key: string; name: string; position: number; entity_type: string; pipeline_id: string; archived?: boolean; }

export function StagesManager({
  entityType, pipelineId, onChanged,
}: { entityType: "lead" | "deal"; pipelineId: string | null; onChanged: () => void; }) {
  const [open, setOpen] = useState(false);
  const [stages, setStages] = useState<Stage[]>([]);
  const [newName, setNewName] = useState("");

  async function load() {
    if (!pipelineId) { setStages([]); return; }
    const { data } = await supabase
      .from("crm_stages")
      .select("*")
      .eq("entity_type", entityType)
      .eq("pipeline_id", pipelineId)
      .order("position");
    setStages((data ?? []) as Stage[]);
  }
  useEffect(() => { if (open) load(); }, [open, entityType, pipelineId]);

  async function add() {
    if (!newName.trim() || !pipelineId) return;
    const key = `s_${Date.now()}`;
    const { error } = await supabase.from("crm_stages").insert({
      entity_type: entityType, key, name: newName.trim(), position: stages.length, pipeline_id: pipelineId,
    });
    if (error) return toast.error(translateError(error));
    setNewName(""); await load(); onChanged();
  }

  async function rename(id: string, name: string) {
    const { error } = await supabase.from("crm_stages").update({ name }).eq("id", id);
    if (error) return toast.error(translateError(error));
    onChanged();
  }

  async function remove(id: string) {
    if (!confirm("Удалить стадию? Карточки в ней останутся, но без отображения.")) return;
    const { error } = await supabase.from("crm_stages").delete().eq("id", id);
    if (error) return toast.error(translateError(error));
    await load(); onChanged();
  }

  async function toggleArchive(id: string, archived: boolean) {
    const { error } = await supabase.from("crm_stages").update({ archived }).eq("id", id);
    if (error) return toast.error(translateError(error));
    await load(); onChanged();
  }

  async function move(idx: number, dir: -1 | 1) {
    const a = stages[idx]; const b = stages[idx + dir];
    if (!a || !b) return;
    await supabase.from("crm_stages").update({ position: b.position }).eq("id", a.id);
    await supabase.from("crm_stages").update({ position: a.position }).eq("id", b.id);
    await load(); onChanged();
  }

  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  async function reorder(fromId: string, toId: string) {
    if (fromId === toId) return;
    const from = stages.findIndex((s) => s.id === fromId);
    const to = stages.findIndex((s) => s.id === toId);
    if (from < 0 || to < 0) return;
    const next = [...stages];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setStages(next.map((s, i) => ({ ...s, position: i })));
    await Promise.all(
      next.map((s, i) =>
        s.position !== i ? supabase.from("crm_stages").update({ position: i }).eq("id", s.id) : null,
      ),
    );
    await load();
    onChanged();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={!pipelineId}><Settings2 className="mr-2 h-4 w-4" /> Стадии</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Стадии воронки</DialogTitle></DialogHeader>
        <div className="space-y-2">
          {stages.map((s, i) => (
            <div
              key={s.id}
              draggable
              onDragStart={(e) => { setDragId(s.id); e.dataTransfer.effectAllowed = "move"; }}
              onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (overId !== s.id) setOverId(s.id); }}
              onDragLeave={() => { if (overId === s.id) setOverId(null); }}
              onDrop={(e) => { e.preventDefault(); if (dragId) reorder(dragId, s.id); setDragId(null); setOverId(null); }}
              onDragEnd={() => { setDragId(null); setOverId(null); }}
              className={`flex items-center gap-2 rounded-md transition ${dragId === s.id ? "opacity-40" : ""} ${overId === s.id && dragId !== s.id ? "ring-2 ring-primary/50 bg-primary/5" : ""}`}
            >
              <button
                type="button"
                className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground p-1"
                aria-label="Перетащить"
                onMouseDown={(e) => e.currentTarget.parentElement?.setAttribute("draggable", "true")}
              >
                <GripVertical className="h-4 w-4" />
              </button>
              <Input defaultValue={s.name} onBlur={(e) => e.target.value !== s.name && rename(s.id, e.target.value)} />
              <Button size="icon" variant="ghost" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" onClick={() => move(i, 1)} disabled={i === stages.length - 1}><ArrowDown className="h-4 w-4" /></Button>
              <Button
                size="icon"
                variant="ghost"
                title={s.archived ? "Вернуть в работу" : "Архивировать"}
                onClick={() => toggleArchive(s.id, !s.archived)}
              >
                {s.archived ? <ArchiveRestore className="h-4 w-4 text-primary" /> : <Archive className="h-4 w-4 text-muted-foreground" />}
              </Button>
              <Button size="icon" variant="ghost" onClick={() => remove(s.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
            </div>
          ))}
          <div className="flex gap-2 pt-2 border-t">
            <Input placeholder="Новая стадия" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
            <Button onClick={add}><Plus className="h-4 w-4" /></Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
