import { useEffect, useState, useCallback, useMemo } from "react";
import { createFileRoute, getRouteApi, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { CreateRecordDialog } from "@/components/CreateRecordDialog";
import { ClientCommunications } from "@/components/ClientCommunications";
import { ClientDetailsDialog } from "@/components/ClientDetailsDialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Building2, User, Pencil, Trash2, Plus, X, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";

import { translateError } from "@/lib/error-messages";
export const Route = createFileRoute("/_app/clients")({
  validateSearch: (s) => z.object({ clientId: z.string().optional(), from: z.enum(["tasks"]).optional() }).parse(s),
  component: ClientsPage,
});

const clientsRouteApi = getRouteApi("/_app/clients");

export interface Client {
  id: string; type: string; name: string; email: string | null; phone: string | null; inn: string | null;
  position: string | null; company_id: string | null; address: string | null; notes: string | null;
}
interface CustomField { id: string; client_id: string; field_key: string; field_value: string | null; }

const PAGE_SIZE = 50;

// Несколько телефонов хранятся в одном текстовом поле phone через запятую.
function splitPhones(s: string | null): string[] {
  const arr = (s ?? "").split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
  return arr.length ? arr : [""];
}
function joinPhones(arr: string[]): string | null {
  const v = arr.map((x) => x.trim()).filter(Boolean).join(", ");
  return v || null;
}

function escapeOr(s: string) {
  // PostgREST .or() value needs commas/parens escaped
  return s.replace(/[,()*]/g, " ").trim();
}

function useClientsPage(type: "individual" | "company", search: string, page: number) {
  const [rows, setRows] = useState<Client[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    let query = supabase
      .from("clients")
      .select("id,type,name,email,phone,inn,position,company_id,address,notes", { count: "exact" })
      .eq("type", type);

    const s = escapeOr(search);
    if (s) {
      const pattern = `%${s}%`;
      query = query.or(
        `name.ilike.${pattern},email.ilike.${pattern},phone.ilike.${pattern},inn.ilike.${pattern},position.ilike.${pattern}`
      );
    }

    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data, count, error } = await query
      .order("created_at", { ascending: false })
      .range(from, to);

    setLoading(false);
    if (error) {
      toast.error(translateError(error));
      return;
    }
    setRows((data ?? []) as Client[]);
    setTotal(count ?? 0);
  }, [type, search, page]);

  useEffect(() => { load(); }, [load]);

  return { rows, total, loading, reload: load };
}

function ClientsPage() {
  const [editing, setEditing] = useState<Client | null>(null);
  const [viewing, setViewing] = useState<Client | null>(null);
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [contactsPage, setContactsPage] = useState(0);
  const [companiesPage, setCompaniesPage] = useState(0);

  // Открыть карточку клиента, если пришли по ссылке ?clientId=... (например из задачи)
  const { clientId: incomingClientId, from: incomingFrom } = clientsRouteApi.useSearch();
  const navigateClients = useNavigate();
  // запоминаем, что пришли из задач, чтобы при закрытии карточки вернуться на /tasks
  const [cameFromTasks, setCameFromTasks] = useState(false);
  useEffect(() => {
    if (!incomingClientId) return;
    let cancelled = false;
    const fromTasks = incomingFrom === "tasks";
    (async () => {
      const { data } = await supabase.from("clients").select("*").eq("id", incomingClientId).maybeSingle();
      if (cancelled || !data) return;
      setViewing(data as Client);
      setCameFromTasks(fromTasks);
      navigateClients({ to: "/clients", search: {}, replace: true });
    })();
    return () => { cancelled = true; };
  }, [incomingClientId, incomingFrom, navigateClients]);

  // debounce
  useEffect(() => {
    const t = setTimeout(() => { setQ(qInput); setContactsPage(0); setCompaniesPage(0); }, 300);
    return () => clearTimeout(t);
  }, [qInput]);

  const contacts = useClientsPage("individual", q, contactsPage);
  const companies = useClientsPage("company", q, companiesPage);

  // company name lookup for visible contacts
  const [companyById, setCompanyById] = useState<Record<string, string>>({});
  useEffect(() => {
    const ids = Array.from(new Set(contacts.rows.map(c => c.company_id).filter(Boolean) as string[]));
    const missing = ids.filter(id => !(id in companyById));
    if (missing.length === 0) return;
    supabase.from("clients").select("id,name").in("id", missing).then(({ data }) => {
      if (!data) return;
      setCompanyById(prev => ({ ...prev, ...Object.fromEntries(data.map((c: any) => [c.id, c.name])) }));
    });
  }, [contacts.rows, companyById]);

  // companies for select in create dialog (cap 200, search not needed here)
  const [allCompanies, setAllCompanies] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    supabase.from("clients").select("id,name").eq("type", "company").order("name").limit(500)
      .then(({ data }) => setAllCompanies((data ?? []) as any));
  }, [companies.total]);
  const companyOptions = useMemo(() => allCompanies.map(c => ({ value: c.id, label: c.name })), [allCompanies]);

  async function remove(id: string) {
    const { error } = await supabase.from("clients").delete().eq("id", id);
    if (error) return toast.error(translateError(error));
    toast.success("Удалено");
    contacts.reload();
    companies.reload();
  }

  const reloadAll = () => { contacts.reload(); companies.reload(); };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-bold tracking-tight gradient-text inline-block">Клиенты</h1>
        <p className="text-muted-foreground">Контакты и компании</p>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Поиск по имени, email, телефону, ИНН…"
          value={qInput}
          onChange={(e) => setQInput(e.target.value)}
          className="pl-9"
        />
      </div>

      <Tabs defaultValue="contacts">
        <TabsList>
          <TabsTrigger value="contacts"><User className="mr-2 h-4 w-4" /> Контакты ({contacts.total})</TabsTrigger>
          <TabsTrigger value="companies"><Building2 className="mr-2 h-4 w-4" /> Компании ({companies.total})</TabsTrigger>
        </TabsList>

        <TabsContent value="contacts" className="space-y-4">
          <div className="flex justify-end">
            <CreateRecordDialog
              table="clients" title="Новый контакт" onCreated={reloadAll}
              extra={{ type: "individual" }}
              fields={[
                { name: "name", label: "ФИО", required: true },
                { name: "position", label: "Должность" },
                ...(companyOptions.length > 0
                  ? [{ name: "company_id", label: "Компания", type: "select" as const, options: companyOptions }]
                  : []),
                { name: "email", label: "Email", type: "email" },
                { name: "phone", label: "Телефон" },
                { name: "notes", label: "Заметки", type: "textarea" },
              ]}
            />
          </div>
          <Card>
            <Table>
              <TableHeader>
                <TableRow><TableHead>ФИО</TableHead><TableHead>Должность</TableHead><TableHead>Компания</TableHead><TableHead>Email</TableHead><TableHead>Телефон</TableHead><TableHead className="w-[100px]"></TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {contacts.loading ? (
                  <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Загрузка…</TableCell></TableRow>
                ) : contacts.rows.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Нет контактов</TableCell></TableRow>
                ) : contacts.rows.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">
                      <button onClick={() => setViewing(c)} className="hover:underline text-left">{c.name}</button>
                    </TableCell>
                    <TableCell>{c.position ?? "—"}</TableCell>
                    <TableCell>{c.company_id ? companyById[c.company_id] ?? "—" : "—"}</TableCell>
                    <TableCell>{c.email}</TableCell>
                    <TableCell>{c.phone}</TableCell>
                    <TableCell><RowActions onEdit={() => setEditing(c)} onDelete={() => remove(c.id)} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pager page={contactsPage} total={contacts.total} onChange={setContactsPage} />
        </TabsContent>

        <TabsContent value="companies" className="space-y-4">
          <div className="flex justify-end">
            <CreateRecordDialog
              table="clients" title="Новая компания" onCreated={reloadAll}
              extra={{ type: "company" }}
              fields={[
                { name: "name", label: "Название", required: true },
                { name: "inn", label: "ИНН" },
                { name: "email", label: "Email", type: "email" },
                { name: "phone", label: "Телефон" },
                { name: "address", label: "Адрес" },
                { name: "notes", label: "Заметки", type: "textarea" },
              ]}
            />
          </div>
          <Card>
            <Table>
              <TableHeader>
                <TableRow><TableHead>Компания</TableHead><TableHead>ИНН</TableHead><TableHead>Email</TableHead><TableHead>Телефон</TableHead><TableHead className="w-[100px]"></TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {companies.loading ? (
                  <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">Загрузка…</TableCell></TableRow>
                ) : companies.rows.length === 0 ? (
                  <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-8">Нет компаний</TableCell></TableRow>
                ) : companies.rows.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">
                      <button onClick={() => setViewing(c)} className="hover:underline text-left">{c.name}</button>
                    </TableCell>
                    <TableCell>{c.inn ?? "—"}</TableCell>
                    <TableCell>{c.email}</TableCell>
                    <TableCell>{c.phone}</TableCell>
                    <TableCell><RowActions onEdit={() => setEditing(c)} onDelete={() => remove(c.id)} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pager page={companiesPage} total={companies.total} onChange={setCompaniesPage} />
        </TabsContent>
      </Tabs>

      {editing && (
        <EditClientDialog
          client={editing}
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
          onSaved={() => { setEditing(null); reloadAll(); }}
        />
      )}
      {viewing && (
        <ClientDetailsDialog
          clientId={viewing.id}
          clientName={viewing.name}
          open={!!viewing}
          onOpenChange={(o) => {
            if (o) return;
            setViewing(null);
            if (cameFromTasks) { setCameFromTasks(false); navigateClients({ to: "/tasks", search: {} as never }); }
          }}
        />
      )}
    </div>
  );
}

function Pager({ page, total, onChange }: { page: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (total <= PAGE_SIZE) return null;
  return (
    <div className="flex items-center justify-between text-sm text-muted-foreground">
      <span>Показано {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} из {total}</span>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" disabled={page === 0} onClick={() => onChange(page - 1)}>
          <ChevronLeft className="h-4 w-4" /> Назад
        </Button>
        <span>Стр. {page + 1} / {pages}</span>
        <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => onChange(page + 1)}>
          Вперёд <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function RowActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="flex justify-end gap-1">
      <Button size="icon" variant="ghost" onClick={onEdit}><Pencil className="h-4 w-4" /></Button>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button size="icon" variant="ghost" className="text-destructive hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить?</AlertDialogTitle>
            <AlertDialogDescription>Действие нельзя отменить.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete}>Удалить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function EditClientDialog({ client, open, onOpenChange, onSaved }: {
  client: Client; open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void;
}) {
  const { user } = useAuth();
  const [form, setForm] = useState({ ...client });
  const [phones, setPhones] = useState<string[]>(splitPhones(client.phone));
  const [custom, setCustom] = useState<CustomField[]>([]);
  const [newKey, setNewKey] = useState("");
  const [newVal, setNewVal] = useState("");
  const [saving, setSaving] = useState(false);

  const loadCustom = useCallback(async () => {
    const { data } = await supabase.from("client_custom_fields")
      .select("*").eq("client_id", client.id).order("created_at");
    setCustom((data ?? []) as CustomField[]);
  }, [client.id]);

  useEffect(() => { setForm({ ...client }); setPhones(splitPhones(client.phone)); loadCustom(); }, [client, loadCustom]);

  async function save() {
    setSaving(true);
    const { error } = await supabase.from("clients").update({
      name: form.name, email: form.email, phone: joinPhones(phones),
      inn: form.inn, position: form.position, address: form.address,
      notes: form.notes, company_id: form.company_id,
    }).eq("id", client.id);
    setSaving(false);
    if (error) return toast.error(translateError(error));
    toast.success("Сохранено");
    onSaved();
  }

  async function addField() {
    if (!user || !newKey.trim()) return;
    const { error } = await supabase.from("client_custom_fields").insert({
      client_id: client.id, field_key: newKey.trim(), field_value: newVal.trim() || null, created_by: user.id,
    });
    if (error) return toast.error(translateError(error));
    setNewKey(""); setNewVal("");
    loadCustom();
  }

  async function delField(id: string) {
    await supabase.from("client_custom_fields").delete().eq("id", id);
    loadCustom();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Редактировать</DialogTitle></DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="grid gap-2"><Label>Имя</Label><Input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          {client.type === "individual" && (
            <div className="grid gap-2"><Label>Должность</Label><Input value={form.position ?? ""} onChange={(e) => setForm({ ...form, position: e.target.value })} /></div>
          )}
          {client.type === "company" && (
            <div className="grid gap-2"><Label>ИНН</Label><Input value={form.inn ?? ""} onChange={(e) => setForm({ ...form, inn: e.target.value })} /></div>
          )}
          <div className="grid gap-2"><Label>Email</Label><Input type="email" value={form.email ?? ""} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="можно несколько через запятую" /></div>
          <div className="grid gap-2">
            <Label>Телефоны</Label>
            <div className="space-y-2">
              {phones.map((p, i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    value={p}
                    placeholder="+7 ..."
                    onChange={(e) => setPhones((arr) => arr.map((x, j) => (j === i ? e.target.value : x)))}
                  />
                  {phones.length > 1 && (
                    <Button type="button" size="icon" variant="ghost" className="shrink-0" onClick={() => setPhones((arr) => arr.filter((_, j) => j !== i))}>
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
              {phones.length < 5 && (
                <Button type="button" size="sm" variant="outline" onClick={() => setPhones((arr) => [...arr, ""])}>
                  <Plus className="h-4 w-4 mr-1" /> Добавить телефон
                </Button>
              )}
            </div>
          </div>
          <div className="grid gap-2"><Label>Адрес</Label><Input value={form.address ?? ""} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          <div className="grid gap-2"><Label>Заметки</Label><Textarea value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>

          <div className="border-t pt-4">
            <Label className="text-sm font-semibold">Дополнительные поля</Label>
            <div className="space-y-2 mt-2">
              {custom.map((f) => (
                <div key={f.id} className="flex items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2">
                  <span className="text-xs font-medium text-muted-foreground min-w-[100px]">{f.field_key}</span>
                  <span className="text-sm flex-1">{f.field_value}</span>
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => delField(f.id)}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
              <div className="flex gap-2">
                <Input placeholder="Название поля" value={newKey} onChange={(e) => setNewKey(e.target.value)} className="flex-1" />
                <Input placeholder="Значение" value={newVal} onChange={(e) => setNewVal(e.target.value)} className="flex-1" />
                <Button size="icon" variant="outline" onClick={addField}><Plus className="h-4 w-4" /></Button>
              </div>
            </div>
          </div>

          <div className="border-t pt-4">
            <ClientCommunications clientId={client.id} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button onClick={save} disabled={saving}>{saving ? "..." : "Сохранить"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Unused legacy import kept for type unused warning prevention
void Badge;
