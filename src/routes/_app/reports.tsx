import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_app/reports")({ component: ReportsPage });

interface Row {
  id: string;
  name: string;
  closedTasks: number;
  openTasks: number;
  overdueTasks: number;
  hours: number;
  revenue: number;
}

// Служебные/тестовые профили — не показываем в отчётах
const EXCLUDED_NAMES = new Set(
  ["test", "тест", "уведомления", "сайт (приём заявок)", "йцуйцу"]
);
// Дубль профиля «Стрельникова Ксения Сергеевна» без задач (ksechik.09@staff.local)
const EXCLUDED_IDS = new Set(["e0134235-ccc8-4c29-9de3-4619a24e7e64"]);

function ReportsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [{ data: profiles }, { data: tasks }, { data: time }, { data: invoices }, { data: deals }] = await Promise.all([
        supabase.from("profiles").select("id,full_name,email"),
        supabase.from("tasks").select("assignee_id,status,due_date"),
        supabase.from("time_entries").select("user_id,hours,rate"),
        supabase.from("invoices").select("amount,created_by,status,transaction_type").eq("status", "paid").eq("transaction_type", "income"),
        supabase.from("deals").select("amount,responsible_id,stage"),
      ]);

      const now = Date.now();
      const map: Record<string, Row> = {};
      (profiles ?? []).forEach((p: any) => {
        const name = (p.full_name || "").trim();
        if (EXCLUDED_NAMES.has(name.toLowerCase()) || EXCLUDED_IDS.has(p.id)) return;
        map[p.id] = {
          id: p.id,
          name: name || p.email || p.id.slice(0, 6),
          closedTasks: 0, openTasks: 0, overdueTasks: 0, hours: 0, revenue: 0,
        };
      });
      (tasks ?? []).forEach((t: any) => {
        if (!t.assignee_id || !map[t.assignee_id]) return;
        if (t.status === "done") {
          map[t.assignee_id].closedTasks++;
        } else {
          map[t.assignee_id].openTasks++;
          if (t.due_date && new Date(t.due_date).getTime() < now) map[t.assignee_id].overdueTasks++;
        }
      });
      (time ?? []).forEach((t: any) => {
        if (!map[t.user_id]) return;
        map[t.user_id].hours += Number(t.hours ?? 0);
      });
      (invoices ?? []).forEach((i: any) => {
        if (!i.created_by || !map[i.created_by]) return;
        map[i.created_by].revenue += Number(i.amount ?? 0);
      });
      (deals ?? []).forEach((d: any) => {
        if (!d.responsible_id || !map[d.responsible_id] || d.stage !== "won") return;
        map[d.responsible_id].revenue += Number(d.amount ?? 0);
      });

      setRows(Object.values(map).sort((a, b) => b.revenue - a.revenue));
      setLoading(false);
    })();
  }, []);

  const totals = rows.reduce(
    (a, r) => ({ open: a.open + r.openTasks, overdue: a.overdue + r.overdueTasks, closed: a.closed + r.closedTasks, hours: a.hours + r.hours, revenue: a.revenue + r.revenue }),
    { open: 0, overdue: 0, closed: 0, hours: 0, revenue: 0 },
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-4xl font-bold tracking-tight gradient-text inline-block">Отчёты</h1>
        <p className="text-muted-foreground">Производительность сотрудников</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Открыто задач</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold">{totals.open}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Просрочено задач</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold text-destructive">{totals.overdue}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Закрыто задач</CardTitle></CardHeader><CardContent><p className="text-3xl font-bold">{totals.closed}</p></CardContent></Card>
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Сотрудник</TableHead>
              <TableHead className="text-right">Открыто</TableHead>
              <TableHead className="text-right">Просрочено</TableHead>
              <TableHead className="text-right">Закрыто</TableHead>
              <TableHead className="text-right">Часов</TableHead>
              <TableHead className="text-right">Выручка ₽</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Загрузка...</TableCell></TableRow>
            ) : rows.length === 0 ? (
              <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground">Нет данных</TableCell></TableRow>
            ) : rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell className="text-right">{r.openTasks}</TableCell>
                <TableCell className="text-right text-destructive">{r.overdueTasks}</TableCell>
                <TableCell className="text-right">{r.closedTasks}</TableCell>
                <TableCell className="text-right">{r.hours.toFixed(1)}</TableCell>
                <TableCell className="text-right font-semibold">{r.revenue.toLocaleString("ru-RU")}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
