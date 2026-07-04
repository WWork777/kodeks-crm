import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ClientPicker } from "./ClientPicker";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";
import { Sparkles } from "lucide-react";

interface Tpl { id: string; title: string; doc_type: string | null; body: string; }
interface Client { id: string; name: string; email: string | null; phone: string | null; inn: string | null; address: string | null; position: string | null; }

function fillTemplate(body: string, client: Client | null): string {
  if (!client) return body;
  const map: Record<string, string> = {
    "{{client.name}}": client.name ?? "",
    "{{client.email}}": client.email ?? "",
    "{{client.phone}}": client.phone ?? "",
    "{{client.inn}}": client.inn ?? "",
    "{{client.address}}": client.address ?? "",
    "{{client.position}}": client.position ?? "",
    "{{date}}": new Date().toLocaleDateString("ru-RU"),
  };
  return Object.entries(map).reduce((s, [k, v]) => s.split(k).join(v), body);
}

export function GenerateFromTemplateDialog({ onCreated }: { onCreated: () => void }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [tpls, setTpls] = useState<Tpl[]>([]);
  const [tplId, setTplId] = useState<string>("");
  const [clientId, setClientId] = useState<string | null>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    supabase.from("document_templates").select("id,title,doc_type,body").order("created_at", { ascending: false })
      .then(({ data }) => setTpls((data ?? []) as Tpl[]));
  }, [open]);

  useEffect(() => {
    if (!clientId) { setClient(null); return; }
    supabase.from("clients").select("id,name,email,phone,inn,address,position").eq("id", clientId).maybeSingle()
      .then(({ data }) => setClient(data as Client | null));
  }, [clientId]);

  useEffect(() => {
    const tpl = tpls.find((t) => t.id === tplId);
    if (!tpl) return;
    if (!title) setTitle(tpl.title);
    setContent(fillTemplate(tpl.body, client));
  }, [tplId, client, tpls]);

  async function save() {
    if (!user || !title.trim()) return;
    setSaving(true);
    const tpl = tpls.find((t) => t.id === tplId);
    const { error } = await supabase.from("documents").insert({
      title: title.trim(),
      doc_type: tpl?.doc_type ?? null,
      content,
      client_id: clientId,
      created_by: user.id,
    });
    setSaving(false);
    if (error) return toast.error(translateError(error));
    toast.success("Документ создан");
    setOpen(false);
    setTplId(""); setClientId(null); setTitle(""); setContent("");
    onCreated();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="outline" onClick={() => setOpen(true)} className="gap-2">
        <Sparkles className="h-4 w-4" /> Из шаблона
      </Button>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Создать документ из шаблона</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Шаблон</Label>
            <Select value={tplId} onValueChange={setTplId}>
              <SelectTrigger><SelectValue placeholder="Выберите шаблон" /></SelectTrigger>
              <SelectContent>
                {tpls.length === 0 && <SelectItem value="__none" disabled>Нет шаблонов</SelectItem>}
                {tpls.map((t) => <SelectItem key={t.id} value={t.id}>{t.title}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Клиент</Label>
            <ClientPicker value={clientId} onChange={setClientId} />
            <p className="text-xs text-muted-foreground">Доступные переменные: {"{{client.name}}, {{client.email}}, {{client.phone}}, {{client.inn}}, {{client.address}}, {{client.position}}, {{date}}"}</p>
          </div>
          <div className="space-y-1.5">
            <Label>Название</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Содержание (после подстановки)</Label>
            <Textarea rows={10} value={content} onChange={(e) => setContent(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Отмена</Button>
          <Button onClick={save} disabled={saving || !title.trim() || !tplId}>{saving ? "..." : "Создать"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
