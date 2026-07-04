import { useEffect, useState, useCallback } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { isHiddenUser } from "@/lib/hidden-users";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { ALL_PAGES } from "@/lib/pages";
import { Checkbox } from "@/components/ui/checkbox";
import { Mail, Trash2, UserPlus, Shield, Eye, KeyRound, Pencil } from "lucide-react";
import { toast } from "sonner";
import { createStaffAccount, setStaffPassword } from "@/lib/staff.functions";

import { translateError } from "@/lib/error-messages";
export const Route = createFileRoute("/_app/staff")({ component: StaffPage });

interface Staff { id: string; full_name: string | null; email: string | null; position: string | null; phone: string | null; }
interface RoleRow { user_id: string; role: string; }
interface Invite { id: string; email: string; role: string; accepted: boolean; created_at: string; }

const ROLES = [
  { value: "admin", label: "Владелец" },
  { value: "lawyer", label: "Юрист" },
  { value: "assistant", label: "Помощник юриста" },
  { value: "receptionist", label: "Администратор" },
  { value: "it", label: "IT-специалист" },
];

function StaffPage() {
  const { user } = useAuth();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [roles, setRoles] = useState<Record<string, string[]>>({});
  const [invites, setInvites] = useState<Invite[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);

  const load = useCallback(async () => {
    const [{ data: profiles }, { data: rs }, { data: inv }] = await Promise.all([
      supabase.from("profiles").select("id,full_name,email,position,phone"),
      supabase.from("user_roles").select("user_id,role"),
      supabase.from("team_invitations").select("*").order("created_at", { ascending: false }),
    ]);
    setStaff((profiles ?? []) as Staff[]);
    const rmap: Record<string, string[]> = {};
    ((rs ?? []) as RoleRow[]).forEach((r) => {
      rmap[r.user_id] = [...(rmap[r.user_id] ?? []), r.role];
    });
    setRoles(rmap);
    setInvites((inv ?? []) as Invite[]);
    if (user) setIsAdmin((rmap[user.id] ?? []).includes("admin"));
  }, [user]);
  useEffect(() => { load(); }, [load]);

  const roleLabel = (r: string) => ROLES.find((x) => x.value === r)?.label ?? r;

  // Only show profiles that still belong to the team (have at least one role).
  // Excluded members lose their roles and therefore drop off this list.
  const visibleStaff = staff.filter(
    (s) => (s.id === user?.id || (roles[s.id]?.length ?? 0) > 0) && !isHiddenUser(s)
  );

  async function setUserRole(userId: string, role: string) {
    // team-scoped RLS requires team_id on the new row
    const { data: prof } = await supabase.from("profiles").select("team_id").eq("id", userId).maybeSingle();
    const teamId = (prof as { team_id: string | null } | null)?.team_id ?? null;
    await supabase.from("user_roles").delete().eq("user_id", userId);
    const { error } = await supabase
      .from("user_roles")
      .insert({ user_id: userId, role: role as never, team_id: teamId as never });
    if (error) return toast.error(translateError(error));
    toast.success("Роль обновлена");
    load();
  }

  async function removeStaff(userId: string) {
    // RLS has no DELETE policy on profiles, so the profile row itself cannot be removed
    // via the API. We revoke everything the admin IS allowed to delete — roles and page
    // permissions — which removes the member from the team list (filtered by having a role).
    await supabase.from("user_hidden_pages").delete().eq("user_id", userId);
    const { error } = await supabase.from("user_roles").delete().eq("user_id", userId);
    if (error) return toast.error(translateError(error));
    toast.success("Сотрудник исключён");
    load();
  }

  async function deleteInvite(id: string) {
    await supabase.from("team_invitations").delete().eq("id", id);
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight gradient-text inline-block">Сотрудники</h1>
          <p className="text-muted-foreground rounded-none text-sm">​Команда
</p>
        </div>
        {isAdmin && <InviteDialog onCreated={load} />}
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Сотрудник</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Должность</TableHead>
              <TableHead>Телефон</TableHead>
              <TableHead>Роль</TableHead>
              {isAdmin && <TableHead className="w-[60px]"></TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleStaff.length === 0 ? (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Нет сотрудников</TableCell></TableRow>
            ) : visibleStaff.map((s) => (
              <TableRow key={s.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Avatar className="h-8 w-8"><AvatarFallback className="bg-primary text-primary-foreground text-xs">{(s.full_name ?? s.email ?? "?")[0]?.toUpperCase()}</AvatarFallback></Avatar>
                    <span className="font-medium">{s.full_name ?? "—"}</span>
                  </div>
                </TableCell>
                <TableCell>{s.email}</TableCell>
                <TableCell>{s.position ?? "—"}</TableCell>
                <TableCell>{s.phone ?? "—"}</TableCell>
                <TableCell>
                  {isAdmin && s.id !== user?.id ? (
                    <Select value={(roles[s.id] ?? [])[0] ?? ""} onValueChange={(v) => setUserRole(s.id, v)}>
                      <SelectTrigger className="w-[160px] h-8"><SelectValue placeholder="—" /></SelectTrigger>
                      <SelectContent>
                        {ROLES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {(roles[s.id] ?? []).map((r) => (
                        <Badge key={r} variant={r === "admin" ? "default" : "secondary"}>{roleLabel(r)}</Badge>
                      ))}
                    </div>
                  )}
                </TableCell>
                {isAdmin && (
                  <TableCell>
                    {s.id !== user?.id && (
                      <div className="flex items-center gap-1">
                        <EditStaffDialog staff={s} onSaved={load} />
                        <PermissionsDialog userId={s.id} userName={s.full_name ?? s.email ?? ""} />
                        <ResetPasswordDialog userId={s.id} userName={s.full_name ?? s.email ?? ""} />
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button size="icon" variant="ghost" className="text-destructive hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Исключить сотрудника?</AlertDialogTitle>
                              <AlertDialogDescription>Роль и права доступа будут удалены, сотрудник пропадёт из списка команды. Аккаунт авторизации останется.</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Отмена</AlertDialogCancel>
                              <AlertDialogAction onClick={() => removeStaff(s.id)}>Исключить</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    )}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {isAdmin && invites.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold mb-3 flex items-center gap-2"><Mail className="h-4 w-4" /> Приглашения</h2>
          <Card>
            <Table>
              <TableHeader>
                <TableRow><TableHead>Email</TableHead><TableHead>Роль</TableHead><TableHead>Статус</TableHead><TableHead>Создано</TableHead><TableHead className="w-[60px]"></TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {invites.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="font-mono text-sm">{i.email}</TableCell>
                    <TableCell><Badge variant="outline"><Shield className="h-3 w-3 mr-1" />{roleLabel(i.role)}</Badge></TableCell>
                    <TableCell>{i.accepted ? <Badge className="bg-success text-success-foreground">Принято</Badge> : <Badge variant="secondary">Ожидает</Badge>}</TableCell>
                    <TableCell>{new Date(i.created_at).toLocaleDateString("ru-RU")}</TableCell>
                    <TableCell>
                      <Button size="icon" variant="ghost" onClick={() => deleteInvite(i.id)}><Trash2 className="h-4 w-4" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </div>
      )}
    </div>
  );
}

function InviteDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [position, setPosition] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("lawyer");
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!login.trim() || !password || !fullName.trim()) return;
    setSaving(true);
    try {
      const res: any = await createStaffAccount({ data: {
        login: login.trim(), password, full_name: fullName.trim(),
        position: position.trim() || null, phone: phone.trim() || null,
        role: role as "admin" | "lawyer" | "assistant" | "receptionist" | "it",
      }});
      if (res?.reattached) {
        toast.success(`Сотрудник восстановлен в команде. Логин: ${login.trim().toLowerCase()} (пароль прежний)`);
      } else {
        toast.success(`Сотрудник создан. Логин: ${login.trim().toLowerCase()}`);
      }
      setLogin(""); setPassword(""); setFullName(""); setPosition(""); setPhone(""); setRole("lawyer");
      setOpen(false);
      onCreated();
    } catch (e) {
      toast.error((e as Error).message || "Не удалось создать сотрудника");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2"><UserPlus className="h-4 w-4" /> Добавить сотрудника</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Новый сотрудник</DialogTitle></DialogHeader>
        <div className="space-y-3 py-2">
          <div className="grid gap-2">
            <Label>Имя</Label>
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Иван Иванов" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Логин</Label>
              <Input value={login} onChange={(e) => setLogin(e.target.value)} placeholder="ivan" autoComplete="off" />
            </div>
            <div className="grid gap-2">
              <Label>Пароль</Label>
              <Input type="text" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="мин. 6 символов" autoComplete="new-password" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Должность</Label>
              <Input value={position} onChange={(e) => setPosition(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label>Телефон</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label>Роль</Label>
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <p className="text-xs text-muted-foreground">Сотрудник входит по логину и паролю — email не нужен.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Отмена</Button>
          <Button onClick={submit} disabled={saving || !login.trim() || !password || !fullName.trim()}>{saving ? "..." : "Создать"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditStaffDialog({ staff, onSaved }: { staff: Staff; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState(staff.full_name ?? "");
  const [position, setPosition] = useState(staff.position ?? "");
  const [phone, setPhone] = useState(staff.phone ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setFullName(staff.full_name ?? "");
      setPosition(staff.position ?? "");
      setPhone(staff.phone ?? "");
    }
  }, [open, staff]);

  async function save() {
    setSaving(true);
    const { data: rows, error } = await supabase
      .from("profiles")
      .update({
        full_name: fullName.trim() || null,
        position: position.trim() || null,
        phone: phone.trim() || null,
      })
      .eq("id", staff.id)
      .select("id");
    setSaving(false);
    if (error) return toast.error(translateError(error));
    if (!rows || rows.length === 0) return toast.error("Недостаточно прав для изменения профиля");
    toast.success("Профиль обновлён");
    setOpen(false);
    onSaved();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" title="Редактировать"><Pencil className="h-4 w-4" /></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Редактировать сотрудника</DialogTitle></DialogHeader>
        <div className="space-y-3 py-2">
          <div className="grid gap-2">
            <Label>Имя</Label>
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Должность</Label>
              <Input value={position} onChange={(e) => setPosition(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label>Телефон</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Отмена</Button>
          <Button onClick={save} disabled={saving}>{saving ? "..." : "Сохранить"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ userId, userName }: { userId: string; userName: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (password.length < 6) return toast.error("Минимум 6 символов");
    setSaving(true);
    try {
      await setStaffPassword({ data: { user_id: userId, password } });
      toast.success("Пароль обновлён");
      setPassword("");
      setOpen(false);
    } catch (e) {
      toast.error((e as Error).message || "Не удалось обновить пароль");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" title="Сменить пароль"><KeyRound className="h-4 w-4" /></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Сменить пароль</DialogTitle>
          <p className="text-sm text-muted-foreground">{userName}</p>
        </DialogHeader>
        <div className="grid gap-2 py-2">
          <Label>Новый пароль</Label>
          <Input type="text" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="мин. 6 символов" autoComplete="new-password" />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Отмена</Button>
          <Button onClick={submit} disabled={saving || password.length < 6}>{saving ? "..." : "Сохранить"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PermissionsDialog({ userId, userName }: { userId: string; userName: string }) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    supabase
      .from("user_hidden_pages")
      .select("page_key")
      .eq("user_id", userId)
      .then(({ data }) => {
        setHidden(new Set((data ?? []).map((r) => r.page_key as string)));
        setLoading(false);
      });
  }, [open, userId]);

  function toggle(key: string, visible: boolean) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (visible) next.delete(key); else next.add(key);
      return next;
    });
  }

  async function save() {
    setLoading(true);
    // team-scoped RLS requires team_id on each row
    const { data: prof } = await supabase.from("profiles").select("team_id").eq("id", userId).maybeSingle();
    const teamId = (prof as { team_id: string | null } | null)?.team_id ?? null;
    const { error: delErr } = await supabase.from("user_hidden_pages").delete().eq("user_id", userId);
    if (delErr) { setLoading(false); return toast.error(translateError(delErr)); }
    const rows = Array.from(hidden).map((page_key) => ({ user_id: userId, page_key, team_id: teamId }));
    if (rows.length > 0) {
      const { error } = await supabase.from("user_hidden_pages").insert(rows as never);
      if (error) { setLoading(false); return toast.error(translateError(error)); }
    }
    setLoading(false);
    toast.success("Доступ обновлён");
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" title="Доступ к разделам"><Eye className="h-4 w-4" /></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Доступ к разделам</DialogTitle>
          <p className="text-sm text-muted-foreground">{userName}</p>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 py-2">
          {ALL_PAGES.map((p) => {
            const visible = !hidden.has(p.key);
            return (
              <label key={p.key} className="flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2 cursor-pointer hover:bg-accent/40">
                <Checkbox checked={visible} onCheckedChange={(c) => toggle(p.key, !!c)} />
                <span className="text-sm">{p.label}</span>
              </label>
            );
          })}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Отмена</Button>
          <Button onClick={save} disabled={loading}>{loading ? "..." : "Сохранить"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
