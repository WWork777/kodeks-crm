import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";
import { EditTaskDialog, parseKemerovoLocal } from "@/routes/_app/tasks";

/**
 * Full task dialog (identical to the one on the Tasks page) usable anywhere by id.
 * Loads the task row and the statuses of its board, and handles save/delete itself.
 */
export function TaskFullDialog({
  taskId, open, onOpenChange, onChanged,
}: {
  taskId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onChanged?: () => void;
}) {
  const [task, setTask] = useState<any>(null);
  const [statuses, setStatuses] = useState<any[]>([]);

  useEffect(() => {
    if (!open || !taskId) { setTask(null); return; }
    let cancelled = false;
    (async () => {
      const { data: t } = await supabase
        .from("tasks")
        .select("id,title,description,status,due_date,client_id,board_id,assignee_id,created_by,deal_id,priority")
        .eq("id", taskId)
        .maybeSingle();
      if (cancelled) return;
      setTask(t ?? null);
      if ((t as any)?.board_id) {
        const { data: st } = await supabase
          .from("task_statuses")
          .select("id,board_id,key,name,color,position")
          .eq("board_id", (t as any).board_id)
          .order("position");
        if (!cancelled) setStatuses(st ?? []);
      } else {
        setStatuses([]);
      }
    })();
    return () => { cancelled = true; };
  }, [open, taskId]);

  async function handleSave(patch: Record<string, any>, close?: boolean) {
    if (!taskId) return;
    const dbPatch: any = { ...patch };
    if ("due_date_local" in dbPatch) {
      dbPatch.due_date = dbPatch.due_date_local ? parseKemerovoLocal(dbPatch.due_date_local) : null;
      delete dbPatch.due_date_local;
    }
    const { error } = await supabase.from("tasks").update(dbPatch).eq("id", taskId);
    if (error) { toast.error(translateError(error)); return; }
    setTask((prev: any) => (prev ? { ...prev, ...dbPatch } : prev));
    onChanged?.();
    if (close) onOpenChange(false);
  }

  async function handleDelete(id: string) {
    const { error } = await supabase.from("tasks").delete().eq("id", id);
    if (error) { toast.error(translateError(error)); return; }
    toast.success("Задача удалена");
    onChanged?.();
    onOpenChange(false);
  }

  if (!open) return null;

  return (
    <EditTaskDialog
      task={task}
      statuses={statuses}
      onClose={() => onOpenChange(false)}
      onSave={handleSave}
      onDelete={handleDelete}
    />
  );
}
