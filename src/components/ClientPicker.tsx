import { useEffect, useState, useCallback, useRef } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronsUpDown, Plus, User, Building2, Check, AlertCircle, RotateCw, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";
import { cn } from "@/lib/utils";

interface ClientItem { id: string; name: string; type: string; phone?: string | null; }

const SEARCH_LIMIT = 30;

export function ClientPicker({ value, onChange }: { value: string | null; onChange: (id: string | null, name?: string) => void; }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ClientItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<ClientItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: "", type: "individual", email: "", phone: "" });
  const [saving, setSaving] = useState(false);
  const reqId = useRef(0);

  // Подтягиваем выбранного клиента ОТДЕЛЬНО по id — он не зависит от поиска и не теряется.
  useEffect(() => {
    if (!value) { setSelectedItem(null); return; }
    let cancelled = false;
    supabase.from("clients").select("id,name,type").eq("id", value).maybeSingle()
      .then(({ data }) => { if (!cancelled && data) setSelectedItem(data as ClientItem); });
    return () => { cancelled = true; };
  }, [value]);

  const load = useCallback(async (q: string) => {
    const id = ++reqId.current;
    setLoading(true); setError(null);
    let req = supabase.from("clients").select("id,name,type,phone").order("name").limit(SEARCH_LIMIT);
    const s = q.trim().replace(/[,()*]/g, " ");
    if (s) {
      const p = `%${s}%`;
      // поиск по имени, email, телефону (в т.ч. по цифрам номера) и ИНН
      const digits = s.replace(/\D/g, "");
      const phoneClause = digits ? `,phone.ilike.%${digits}%` : "";
      req = req.or(`name.ilike.${p},email.ilike.${p},phone.ilike.${p},inn.ilike.${p}${phoneClause}`);
    }
    const { data, error: err } = await req;
    if (id !== reqId.current) return;
    setLoading(false);
    if (err) { setError(translateError(err) || "Не удалось загрузить клиентов"); return; }
    setItems((data ?? []) as ClientItem[]);
  }, []);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => { load(query); }, 200);
    return () => clearTimeout(t);
  }, [open, query, load]);

  async function createClient() {
    if (!user || !form.name.trim()) return;
    setSaving(true);
    const { data, error: err } = await supabase.from("clients").insert({
      name: form.name.trim(), type: form.type as "individual" | "company",
      email: form.email || null, phone: form.phone || null, created_by: user.id,
    }).select("id,name,type").single();
    setSaving(false);
    if (err) return toast.error(translateError(err));
    toast.success("Клиент создан");
    setSelectedItem(data as ClientItem);
    onChange(data.id, data.name);
    setCreateOpen(false);
    setForm({ name: "", type: "individual", email: "", phone: "" });
  }

  const display = selectedItem;

  return (
    <>
      <Popover open={open} onOpenChange={setOpen} modal>
        <PopoverTrigger asChild>
          <Button variant="outline" role="combobox" className="w-full justify-between">
            {display ? (
              <span className="flex items-center gap-2 truncate">
                {display.type === "company" ? <Building2 className="h-4 w-4 shrink-0" /> : <User className="h-4 w-4 shrink-0" />}
                <span className="truncate">{display.name}</span>
              </span>
            ) : value ? (
              <span className="text-muted-foreground">Загрузка клиента…</span>
            ) : (
              <span className="text-muted-foreground">Выберите клиента</span>
            )}
            <ChevronsUpDown className="ml-2 h-4 w-4 opacity-50 shrink-0" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[340px] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Поиск по имени, email, телефону, ИНН…" value={query} onValueChange={setQuery} />
            <div className="border-b p-1">
              <button
                type="button"
                onClick={() => { setOpen(false); setCreateOpen(true); }}
                className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-sm font-medium text-primary hover:bg-accent"
              >
                <Plus className="h-4 w-4" /> Создать нового клиента
              </button>
            </div>
            <CommandList>
              {error ? (
                <div className="p-3 text-sm">
                  <div className="flex items-start gap-2 text-destructive">
                    <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                  <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => load(query)}>
                    <RotateCw className="h-3.5 w-3.5 mr-1" /> Повторить
                  </Button>
                </div>
              ) : loading ? (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Загрузка…
                </div>
              ) : (
                <>
                  <CommandEmpty>Ничего не найдено</CommandEmpty>
                  <CommandGroup>
                    {value && (
                      <CommandItem onSelect={() => { onChange(null); setSelectedItem(null); setOpen(false); }}>
                        <span className="text-muted-foreground">Очистить</span>
                      </CommandItem>
                    )}
                    {items.map((c) => (
                      <CommandItem key={c.id} value={c.id} onSelect={() => { setSelectedItem(c); onChange(c.id, c.name); setOpen(false); }}>
                        {c.type === "company" ? <Building2 className="mr-2 h-4 w-4 shrink-0" /> : <User className="mr-2 h-4 w-4 shrink-0" />}
                        <span className="flex flex-col min-w-0">
                          <span className="truncate">{c.name}</span>
                          {c.phone && <span className="text-xs text-muted-foreground truncate">{c.phone}</span>}
                        </span>
                        <Check className={cn("ml-auto h-4 w-4 shrink-0", value === c.id ? "opacity-100" : "opacity-0")} />
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Новый клиент</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-2">
              <Label>Тип</Label>
              <Select value={form.type} onValueChange={(v) => setForm((f) => ({ ...f, type: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="individual">Контакт (физ. лицо)</SelectItem>
                  <SelectItem value="company">Компания (юр. лицо)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{form.type === "company" ? "Название" : "ФИО"} *</Label>
              <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Телефон</Label>
              <Input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Отмена</Button>
            <Button onClick={createClient} disabled={saving || !form.name.trim()}>{saving ? "Сохранение..." : "Создать"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
