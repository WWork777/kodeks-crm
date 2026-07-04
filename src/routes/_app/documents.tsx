import { useEffect, useState, useCallback } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { CreateRecordDialog } from "@/components/CreateRecordDialog";
import { DocumentDialog, type DocRecord } from "@/components/DocumentDialog";
import { GenerateFromTemplateDialog } from "@/components/GenerateFromTemplateDialog";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";
import { ExternalLink, FileText, Link as LinkIcon, Pencil, Plus, Trash2 } from "lucide-react";

export const Route = createFileRoute("/_app/documents")({
  component: DocumentsPage,
});

interface Doc { id: string; title: string; doc_type: string | null; file_url: string | null; content: string | null; created_at: string; }
interface Tpl { id: string; title: string; doc_type: string | null; body: string; }

function DocumentsPage() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [tpls, setTpls] = useState<Tpl[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<DocRecord | null>(null);

  const loadDocs = useCallback(async () => {
    const { data } = await supabase.from("documents").select("id,title,doc_type,file_url,content,created_at").order("created_at", { ascending: false });
    setDocs((data ?? []) as Doc[]);
  }, []);
  const loadTpls = useCallback(async () => {
    const { data } = await supabase.from("document_templates").select("id,title,doc_type,body").order("created_at", { ascending: false });
    setTpls((data ?? []) as Tpl[]);
  }, []);
  useEffect(() => { loadDocs(); loadTpls(); }, [loadDocs, loadTpls]);

  async function remove(id: string) {
    const { error } = await supabase.from("documents").delete().eq("id", id);
    if (error) return toast.error(translateError(error));
    toast.success("Удалено");
    loadDocs();
  }

  function isLink(url: string | null) {
    return !!url && /^https?:\/\//.test(url) && !url.includes("/storage/");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-bold tracking-tight gradient-text inline-block">Документы</h1>
        <p className="text-muted-foreground">Реестр документов и шаблоны</p>
      </div>

      <Tabs defaultValue="docs">
        <TabsList>
          <TabsTrigger value="docs">Документы</TabsTrigger>
          <TabsTrigger value="templates">Шаблоны</TabsTrigger>
        </TabsList>

        <TabsContent value="docs" className="space-y-4">
          <div className="flex justify-end gap-2">
            <GenerateFromTemplateDialog onCreated={loadDocs} />
            <Button onClick={() => { setEditing(null); setOpen(true); }}>
              <Plus className="mr-2 h-4 w-4" /> Документ
            </Button>
          </div>
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Название</TableHead>
                  <TableHead>Тип</TableHead>
                  <TableHead>Источник</TableHead>
                  <TableHead>Создан</TableHead>
                  <TableHead className="w-[100px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {docs.length === 0 ? (
                  <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">Нет документов</TableCell></TableRow>
                ) : docs.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-medium">
                      <span className="flex items-center gap-2">
                        {isLink(d.file_url) ? <LinkIcon className="h-4 w-4 text-primary" /> : <FileText className="h-4 w-4 text-primary" />}
                        {d.title}
                      </span>
                    </TableCell>
                    <TableCell>{d.doc_type ?? "—"}</TableCell>
                    <TableCell>
                      {d.file_url ? (
                        <a href={d.file_url} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-1">
                          {isLink(d.file_url) ? "Перейти" : "Открыть"} <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : "—"}
                    </TableCell>
                    <TableCell>{new Date(d.created_at).toLocaleDateString("ru-RU")}</TableCell>
                    <TableCell>
                      <div className="flex gap-1 justify-end">
                        <Button size="icon" variant="ghost" onClick={() => { setEditing(d as DocRecord); setOpen(true); }}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button size="icon" variant="ghost"><Trash2 className="h-4 w-4 text-destructive" /></Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Удалить документ?</AlertDialogTitle>
                              <AlertDialogDescription>Это действие нельзя отменить.</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Отмена</AlertDialogCancel>
                              <AlertDialogAction onClick={() => remove(d.id)}>Удалить</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <DocumentDialog open={open} onOpenChange={setOpen} initial={editing} onSaved={loadDocs} />
        </TabsContent>

        <TabsContent value="templates" className="space-y-4">
          <div className="flex justify-end">
            <CreateRecordDialog
              table="document_templates"
              title="Новый шаблон"
              onCreated={loadTpls}
              fields={[
                { name: "title", label: "Название шаблона", required: true },
                { name: "doc_type", label: "Тип" },
                { name: "body", label: "Тело шаблона", type: "textarea", required: true },
              ]}
            />
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {tpls.length === 0 ? (
              <p className="text-muted-foreground">Нет шаблонов</p>
            ) : tpls.map((t) => (
              <Card key={t.id}>
                <CardHeader>
                  <CardTitle className="text-base">{t.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs uppercase text-muted-foreground">{t.doc_type}</p>
                  <p className="mt-2 line-clamp-4 text-sm">{t.body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
