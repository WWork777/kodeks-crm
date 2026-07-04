import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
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

const INVOICE_STATUSES = [
  { value: "draft", label: "Черновик" },
  { value: "sent", label: "Выставлен" },
  { value: "paid", label: "Оплачен" },
  { value: "overdue", label: "Просрочен" },
  { value: "cancelled", label: "Отменен" },
];
const TX_TYPES = [
  { value: "income", label: "Доход" },
  { value: "expense", label: "Расход" },
];

export interface InvoiceRecord {
  id?: string;
  number?: string | null;
  amount?: number | string;
  status?: string;
  issue_date?: string;
  due_date?: string | null;
  transaction_type?: string;
  notes?: string | null;
  client_id?: string | null;
}

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial?: InvoiceRecord | null;
  onSaved: () => void;
}

export function InvoiceDialog({ open, onOpenChange, initial, onSaved }: Props) {
  const { user } = useAuth();
  const [v, setV] = useState<InvoiceRecord>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setV(initial ?? {
        transaction_type: "income",
        status: "draft",
        issue_date: new Date().toISOString().slice(0, 10),
      });
    }
  }, [open, initial]);

  async function submit() {
    if (!user) return;
    setSaving(true);
    const payload = {
      transaction_type: v.transaction_type ?? "income",
      number: v.number || null,
      amount: Number(v.amount) || 0,
      status: (v.status ?? "draft") as "draft" | "sent" | "paid" | "overdue" | "cancelled",
      issue_date: v.issue_date || new Date().toISOString().slice(0, 10),
      due_date: v.due_date || null,
      notes: v.notes || null,
      client_id: v.client_id || null,
    };
    const { error } = initial?.id
      ? await supabase.from("invoices").update(payload).eq("id", initial.id)
      : await supabase.from("invoices").insert({ ...payload, created_by: user.id });
    setSaving(false);
    if (error) return toast.error(translateError(error));
    toast.success(initial?.id ? "Сохранено" : "Создано");
    onOpenChange(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial?.id ? "Редактировать счёт" : "Новый счёт"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="space-y-2">
            <Label>Тип операции</Label>
            <Select value={v.transaction_type ?? "income"} onValueChange={(x) => setV((p) => ({ ...p, transaction_type: x }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{TX_TYPES.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Клиент</Label>
            <ClientPicker value={v.client_id ?? null} onChange={(id) => setV((p) => ({ ...p, client_id: id }))} />
          </div>
          <div className="space-y-2">
            <Label>Номер счёта</Label>
            <Input value={v.number ?? ""} onChange={(e) => setV((p) => ({ ...p, number: e.target.value }))} />
          </div>
          <div className="space-y-2">
            <Label>Сумма *</Label>
            <Input type="number" value={v.amount ?? ""} onChange={(e) => setV((p) => ({ ...p, amount: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Дата выставления</Label>
              <Input type="date" value={v.issue_date ?? ""} onChange={(e) => setV((p) => ({ ...p, issue_date: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Срок оплаты</Label>
              <Input type="date" value={v.due_date ?? ""} onChange={(e) => setV((p) => ({ ...p, due_date: e.target.value }))} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Статус</Label>
            <Select value={v.status ?? "draft"} onValueChange={(x) => setV((p) => ({ ...p, status: x }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{INVOICE_STATUSES.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Примечание</Label>
            <Textarea value={v.notes ?? ""} onChange={(e) => setV((p) => ({ ...p, notes: e.target.value }))} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button onClick={submit} disabled={saving}>{saving ? "Сохранение..." : "Сохранить"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { INVOICE_STATUSES, TX_TYPES };
