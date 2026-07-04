import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";

import { translateError } from "@/lib/error-messages";
interface Field {
  name: string;
  label: string;
  type?: "text" | "textarea" | "number" | "date" | "datetime-local" | "email" | "select";
  required?: boolean;
  options?: { value: string; label: string }[];
  defaultValue?: string;
}

interface Props {
  table: string;
  title: string;
  fields: Field[];
  onCreated?: () => void;
  trigger?: React.ReactNode;
  extra?: Record<string, unknown>;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
}

export function CreateRecordDialog({ table, title, fields, onCreated, trigger, extra, open: openProp, onOpenChange }: Props) {
  const { user } = useAuth();
  const [openState, setOpenState] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : openState;
  const setOpen = (o: boolean) => { if (!controlled) setOpenState(o); onOpenChange?.(o); };
  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      const init: Record<string, string> = {};
      fields.forEach((f) => (init[f.name] = f.defaultValue ?? ""));
      setValues(init);
    }
  }, [open, fields]);

  async function submit() {
    if (!user) return;
    setSaving(true);
    const payload: Record<string, unknown> = { ...extra, created_by: user.id };
    for (const f of fields) {
      const v = values[f.name];
      if (v === "" || v === undefined) continue;
      if (f.type === "number") payload[f.name] = Number(v);
      // datetime-local: трактуем введённое как кемеровское время (UTC+7) и храним в UTC,
      // иначе Postgres примет «настенное» время за UTC и вывод сдвинет его на +7 часов.
      else if (f.type === "datetime-local")
        payload[f.name] = new Date((v.length === 16 ? v + ":00" : v) + "+07:00").toISOString();
      else payload[f.name] = v;
    }
    const { error } = await supabase.from(table as never).insert(payload as never);
    setSaving(false);
    if (error) return toast.error(translateError(error));
    toast.success("Создано");
    setOpen(false);
    onCreated?.();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!controlled && (
        <DialogTrigger asChild>
          {trigger ?? (
            <Button>
              <Plus className="mr-2 h-4 w-4" /> Создать
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          {fields.map((f) => (
            <div key={f.name} className="space-y-2">
              <Label>{f.label}{f.required && " *"}</Label>
              {f.type === "textarea" ? (
                <Textarea value={values[f.name] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} />
              ) : f.type === "select" ? (
                <Select value={values[f.name] ?? ""} onValueChange={(val) => setValues((v) => ({ ...v, [f.name]: val }))}>
                  <SelectTrigger><SelectValue placeholder="Выберите" /></SelectTrigger>
                  <SelectContent>
                    {f.options?.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  type={f.type ?? "text"}
                  value={values[f.name] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              )}
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Отмена</Button>
          <Button onClick={submit} disabled={saving}>{saving ? "Сохранение..." : "Сохранить"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
