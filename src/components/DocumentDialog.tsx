import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { FileUpload } from "./FileUpload";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";

export interface DocRecord {
  id?: string;
  title?: string;
  doc_type?: string | null;
  file_url?: string | null;
  content?: string | null;
}

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial?: DocRecord | null;
  onSaved: () => void;
}

export function DocumentDialog({ open, onOpenChange, initial, onSaved }: Props) {
  const { user } = useAuth();
  const [v, setV] = useState<DocRecord>({});
  const [mode, setMode] = useState<"file" | "link">("file");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setV(initial ?? { title: "", doc_type: "", file_url: "", content: "" });
      setMode(initial?.file_url && /^https?:\/\//.test(initial.file_url) && !initial.file_url.includes("/storage/") ? "link" : "file");
    }
  }, [open, initial]);

  async function submit() {
    if (!user || !v.title) return;
    setSaving(true);
    const payload = {
      title: v.title,
      doc_type: v.doc_type || null,
      file_url: v.file_url || null,
      content: v.content || null,
    };
    const { error } = initial?.id
      ? await supabase.from("documents").update(payload).eq("id", initial.id)
      : await supabase.from("documents").insert({ ...payload, created_by: user.id });
    setSaving(false);
    if (error) return toast.error(translateError(error));
    toast.success(initial?.id ? "Сохранено" : "Создано");
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{initial?.id ? "Редактировать документ" : "Новый документ"}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-2">
            <Label>Название *</Label>
            <Input value={v.title ?? ""} onChange={(e) => setV((f) => ({ ...f, title: e.target.value }))} />
          </div>
          <div className="space-y-2">
            <Label>Тип</Label>
            <Input placeholder="договор, иск, претензия..." value={v.doc_type ?? ""} onChange={(e) => setV((f) => ({ ...f, doc_type: e.target.value }))} />
          </div>
          <div className="space-y-2">
            <Label>Источник</Label>
            <Tabs value={mode} onValueChange={(m) => setMode(m as "file" | "link")}>
              <TabsList className="grid grid-cols-2 w-full">
                <TabsTrigger value="file">Файл</TabsTrigger>
                <TabsTrigger value="link">Ссылка</TabsTrigger>
              </TabsList>
              <TabsContent value="file" className="pt-2">
                <div className="flex items-center gap-2">
                  <FileUpload folder="documents" onUploaded={(info) => setV((f) => ({ ...f, file_url: info.url, title: f.title || info.name }))} />
                  {v.file_url && <a href={v.file_url} target="_blank" rel="noreferrer" className="text-xs text-primary truncate">Открыть текущий</a>}
                </div>
              </TabsContent>
              <TabsContent value="link" className="pt-2">
                <Input placeholder="https://..." value={v.file_url ?? ""} onChange={(e) => setV((f) => ({ ...f, file_url: e.target.value }))} />
              </TabsContent>
            </Tabs>
          </div>
          <div className="space-y-2">
            <Label>Содержание</Label>
            <Textarea rows={5} value={v.content ?? ""} onChange={(e) => setV((f) => ({ ...f, content: e.target.value }))} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button onClick={submit} disabled={saving || !v.title}>{saving ? "..." : "Сохранить"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
