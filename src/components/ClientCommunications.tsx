import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { Phone, Mail, MessageSquare, Users as UsersIcon, Trash2, Plus } from "lucide-react";

interface Comm {
  id: string; channel: string; direction: string | null; subject: string | null;
  body: string | null; occurred_at: string; created_by: string | null;
}

const CHANNELS = [
  { value: "call", label: "Звонок", icon: Phone },
  { value: "email", label: "Письмо", icon: Mail },
  { value: "meeting", label: "Встреча", icon: UsersIcon },
  { value: "note", label: "Заметка", icon: MessageSquare },
];

export function ClientCommunications({ clientId }: { clientId: string }) {
  const { user } = useAuth();
  const [items, setItems] = useState<Comm[]>([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ channel: "call", direction: "outbound", subject: "", body: "" });

  const load = useCallback(async () => {
    const { data } = await supabase.from("client_communications")
      .select("*").eq("client_id", clientId).order("occurred_at", { ascending: false });
    setItems((data ?? []) as Comm[]);
  }, [clientId]);

  useEffect(() => { load(); }, [load]);

  async function add() {
    if (!user) return;
    const { error } = await supabase.from("client_communications").insert({
      client_id: clientId, channel: form.channel, direction: form.direction,
      subject: form.subject || null, body: form.body || null, created_by: user.id,
    });
    if (error) return toast.error(translateError(error));
    setForm({ channel: "call", direction: "outbound", subject: "", body: "" });
    setAdding(false);
    load();
  }

  async function remove(id: string) {
    await supabase.from("client_communications").delete().eq("id", id);
    load();
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label className="text-sm font-semibold">История коммуникаций</Label>
        <Button size="sm" variant="outline" onClick={() => setAdding((a) => !a)}>
          <Plus className="h-3.5 w-3.5 mr-1" /> Добавить
        </Button>
      </div>

      {adding && (
        <div className="rounded-lg border p-3 space-y-2 bg-muted/30">
          <div className="grid grid-cols-2 gap-2">
            <Select value={form.channel} onValueChange={(v) => setForm({ ...form, channel: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{CHANNELS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={form.direction} onValueChange={(v) => setForm({ ...form, direction: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="outbound">Исходящий</SelectItem>
                <SelectItem value="inbound">Входящий</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Input placeholder="Тема" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          <Textarea placeholder="Заметки" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} rows={2} />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>Отмена</Button>
            <Button size="sm" onClick={add}>Сохранить</Button>
          </div>
        </div>
      )}

      <div className="space-y-2 max-h-64 overflow-y-auto">
        {items.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-4">Пока нет записей</p>
        ) : items.map((c) => {
          const Ch = CHANNELS.find((x) => x.value === c.channel)?.icon ?? MessageSquare;
          return (
            <div key={c.id} className="rounded-lg border p-2.5 group">
              <div className="flex items-center gap-2 text-xs">
                <Ch className="h-3.5 w-3.5 text-primary" />
                <Badge variant="outline" className="text-[10px]">{CHANNELS.find((x) => x.value === c.channel)?.label}</Badge>
                {c.direction && <span className="text-muted-foreground">{c.direction === "inbound" ? "↓" : "↑"}</span>}
                <span className="ml-auto text-muted-foreground">{format(new Date(c.occurred_at), "d MMM HH:mm", { locale: ru })}</span>
                <button onClick={() => remove(c.id)} className="opacity-0 group-hover:opacity-100">
                  <Trash2 className="h-3 w-3 text-destructive" />
                </button>
              </div>
              {c.subject && <p className="text-sm font-medium mt-1">{c.subject}</p>}
              {c.body && <p className="text-xs text-muted-foreground mt-0.5 whitespace-pre-wrap">{c.body}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
