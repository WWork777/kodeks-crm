import { useEffect, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Link2, FileIcon, Trash2, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";
import { FileUpload } from "./FileUpload";

interface Att { id: string; kind: string; title: string | null; url: string; storage_path: string | null; created_by: string | null; }

export function DealAttachments({ dealId }: { dealId: string }) {
  const { user } = useAuth();
  const [items, setItems] = useState<Att[]>([]);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkForm, setLinkForm] = useState({ title: "", url: "" });

  const load = useCallback(async () => {
    const { data } = await supabase.from("deal_attachments").select("*").eq("deal_id", dealId).order("created_at", { ascending: false });
    setItems((data ?? []) as Att[]);
  }, [dealId]);
  useEffect(() => { load(); }, [load]);

  async function addLink() {
    if (!user || !linkForm.url) return;
    const { error } = await supabase.from("deal_attachments").insert({
      deal_id: dealId, kind: "link", title: linkForm.title || linkForm.url, url: linkForm.url, created_by: user.id,
    });
    if (error) return toast.error(translateError(error));
    setLinkForm({ title: "", url: "" }); setLinkOpen(false); load();
  }

  async function addFile(info: { url: string; path: string; name: string }) {
    if (!user) return;
    const { error } = await supabase.from("deal_attachments").insert({
      deal_id: dealId, kind: "file", title: info.name, url: info.url, storage_path: info.path, created_by: user.id,
    });
    if (error) return toast.error(translateError(error));
    load();
  }

  async function remove(a: Att) {
    if (!confirm("Удалить вложение?")) return;
    if (a.storage_path) await supabase.storage.from("attachments").remove([a.storage_path]);
    await supabase.from("deal_attachments").delete().eq("id", a.id);
    load();
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <FileUpload folder={`deals/${dealId}`} onUploaded={addFile} />
        <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
          <DialogTrigger asChild>
            <Button variant="outline"><Plus className="mr-2 h-4 w-4" /> Ссылка</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Добавить ссылку</DialogTitle></DialogHeader>
            <div className="grid gap-3">
              <div className="space-y-2"><Label>Название</Label><Input value={linkForm.title} onChange={(e) => setLinkForm((f) => ({ ...f, title: e.target.value }))} /></div>
              <div className="space-y-2"><Label>URL *</Label><Input value={linkForm.url} onChange={(e) => setLinkForm((f) => ({ ...f, url: e.target.value }))} placeholder="https://..." /></div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setLinkOpen(false)}>Отмена</Button>
              <Button onClick={addLink} disabled={!linkForm.url}>Добавить</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">Вложений пока нет</p>
      ) : (
        <ul className="space-y-2">
          {items.map((a) => (
            <li key={a.id} className="flex items-center gap-2 rounded-md border p-2">
              {a.kind === "file" ? <FileIcon className="h-4 w-4 text-primary" /> : <Link2 className="h-4 w-4 text-primary" />}
              <a href={a.url} target="_blank" rel="noreferrer" className="flex-1 truncate text-sm hover:underline">{a.title || a.url}</a>
              <Button size="icon" variant="ghost" onClick={() => remove(a)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
