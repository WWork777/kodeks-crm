import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { useTheme, ACCENT_OPTIONS } from "@/lib/theme-context";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Sun, Moon, Monitor, Check, Trash2, Camera, User, Palette, Image as ImageIcon, Sliders } from "lucide-react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/UserAvatar";
import { cn } from "@/lib/utils";

import { translateError } from "@/lib/error-messages";
export const Route = createFileRoute("/_app/settings")({ component: SettingsPage });

type Section = "profile" | "theme" | "accent" | "background";

function SettingsPage() {
  const { theme, setTheme, accent, setAccent, radius, setRadius, bgUrl, setBgUrl, bgOpacity, setBgOpacity } = useTheme();
  const { user } = useAuth();
  const [section, setSection] = useState<Section>("profile");
  const [profile, setProfile] = useState({ full_name: "", position: "", phone: "", avatar_url: "" });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  async function onBgFile(file: File) {
    if (!user) return;
    setUploading(true);
    const ext = file.name.split(".").pop() || "jpg";
    const path = `backgrounds/${user.id}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("attachments").upload(path, file, { upsert: true, contentType: file.type });
    if (error) { setUploading(false); return toast.error(translateError(error)); }
    const { data } = supabase.storage.from("attachments").getPublicUrl(path);
    setBgUrl(data.publicUrl);
    setUploading(false);
    toast.success("Фон установлен");
  }

  async function onAvatarFile(file: File) {
    if (!user) return;
    setUploadingAvatar(true);
    const ext = file.name.split(".").pop() || "jpg";
    const path = `avatars/${user.id}/${Date.now()}.${ext}`;
    const up = await supabase.storage.from("attachments").upload(path, file, { upsert: true, contentType: file.type });
    if (up.error) { setUploadingAvatar(false); return toast.error(translateError(up.error)); }
    const { data } = supabase.storage.from("attachments").getPublicUrl(path);
    const url = data.publicUrl;
    const { error } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", user.id);
    setUploadingAvatar(false);
    if (error) return toast.error(translateError(error));
    setProfile((p) => ({ ...p, avatar_url: url }));
    toast.success("Аватар обновлён");
  }

  async function deleteAvatar() {
    if (!user) return;
    setUploadingAvatar(true);
    const { error } = await supabase.from("profiles").update({ avatar_url: null }).eq("id", user.id);
    setUploadingAvatar(false);
    if (error) return toast.error(translateError(error));
    setProfile((p) => ({ ...p, avatar_url: "" }));
    toast.success("Аватар удалён");
  }

  useEffect(() => {
    if (!user) return;
    supabase.from("profiles").select("full_name,position,phone,avatar_url").eq("id", user.id).maybeSingle()
      .then(({ data }) => data && setProfile({ full_name: data.full_name ?? "", position: data.position ?? "", phone: data.phone ?? "", avatar_url: data.avatar_url ?? "" }));
  }, [user]);

  async function saveProfile() {
    if (!user) return;
    setSaving(true);
    const { error } = await supabase.from("profiles").update({
      full_name: profile.full_name,
      position: profile.position,
      phone: profile.phone,
    }).eq("id", user.id);
    setSaving(false);
    if (error) return toast.error(translateError(error));
    toast.success("Профиль сохранён");
  }

  const themes = [
    { value: "light", label: "Светлая", icon: Sun },
    { value: "dark", label: "Тёмная", icon: Moon },
    { value: "system", label: "Системная", icon: Monitor },
  ] as const;

  const nav: { id: Section; label: string; icon: typeof User; desc: string }[] = [
    { id: "profile", label: "Профиль", icon: User, desc: "Личные данные и аватар" },
    { id: "theme", label: "Тема", icon: Sun, desc: "Светлая, тёмная, системная" },
    { id: "accent", label: "Внешний вид", icon: Palette, desc: "Цвет акцента и скругления" },
    { id: "background", label: "Фон", icon: ImageIcon, desc: "Фоновое изображение" },
  ];

  return (
    <div className="space-y-6 max-w-7xl">
      <div>
        <h1 className="text-4xl font-bold tracking-tight gradient-text inline-block">Настройки</h1>
        <p className="text-muted-foreground">Внешний вид и личные данные</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6 items-start">
        {/* Вертикальная навигация */}
        <Card className="lg:sticky lg:top-4">
          <CardContent className="p-2">
            <nav className="flex lg:flex-col gap-1 overflow-x-auto">
              {nav.map((n) => {
                const active = section === n.id;
                return (
                  <button
                    key={n.id}
                    onClick={() => setSection(n.id)}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-all w-full min-w-fit lg:min-w-0",
                      active ? "bg-primary/10 text-primary" : "hover:bg-muted text-foreground/80"
                    )}
                  >
                    <n.icon className={cn("h-4 w-4 shrink-0", active && "text-primary")} />
                    <div className="hidden lg:block min-w-0">
                      <div className="text-sm font-medium leading-tight">{n.label}</div>
                      <div className="text-xs text-muted-foreground truncate">{n.desc}</div>
                    </div>
                    <span className="lg:hidden text-sm font-medium">{n.label}</span>
                  </button>
                );
              })}
            </nav>
          </CardContent>
        </Card>

        {/* Контент */}
        <div className="min-w-0">
          {section === "profile" && (
            <Card>
              <CardContent className="p-6 space-y-5">
                <div>
                  <h2 className="text-lg font-semibold">Профиль</h2>
                  <p className="text-sm text-muted-foreground">Ваши личные данные</p>
                </div>
                <div className="flex items-center gap-4">
                  <label className="relative cursor-pointer group">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) onAvatarFile(f); e.currentTarget.value = ""; }}
                    />
                    <UserAvatar
                      user={{ id: user?.id, full_name: profile.full_name, email: user?.email ?? null, avatar_url: profile.avatar_url || null }}
                      size="md"
                      className="h-20 w-20 text-xl"
                    />
                    <div className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Camera className="h-5 w-5 text-white" />
                    </div>
                  </label>
                  <div className="flex items-center gap-2">
                    <label>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) onAvatarFile(f); e.currentTarget.value = ""; }}
                      />
                      <Button asChild variant="outline" disabled={uploadingAvatar} size="sm">
                        <span>{uploadingAvatar ? "Загрузка…" : profile.avatar_url ? "Заменить" : "Загрузить аватар"}</span>
                      </Button>
                    </label>
                    {profile.avatar_url && (
                      <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive" onClick={deleteAvatar} disabled={uploadingAvatar} title="Удалить аватар">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="grid gap-1.5"><Label className="text-sm">Email</Label><Input value={user?.email ?? ""} disabled /></div>
                  <div className="grid gap-1.5"><Label className="text-sm">Имя</Label><Input value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} /></div>
                  <div className="grid gap-1.5"><Label className="text-sm">Должность</Label><Input value={profile.position} onChange={(e) => setProfile({ ...profile, position: e.target.value })} /></div>
                  <div className="grid gap-1.5"><Label className="text-sm">Телефон</Label><Input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></div>
                </div>
                <Button onClick={saveProfile} disabled={saving} size="sm">{saving ? "Сохранение…" : "Сохранить"}</Button>
              </CardContent>
            </Card>
          )}

          {section === "theme" && (
            <Card>
              <CardContent className="p-6 space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">Тема</h2>
                  <p className="text-sm text-muted-foreground">Выберите оформление интерфейса</p>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {themes.map((t) => (
                    <button
                      key={t.value}
                      onClick={() => setTheme(t.value)}
                      className={`relative rounded-xl border-2 p-4 flex flex-col items-center gap-2 transition-all ${theme === t.value ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"}`}
                    >
                      <t.icon className="h-6 w-6" />
                      <span className="text-sm font-medium">{t.label}</span>
                      {theme === t.value && <Check className="absolute top-2 right-2 h-4 w-4 text-primary" />}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {section === "accent" && (
            <Card>
              <CardContent className="p-6 space-y-6">
                <div>
                  <h2 className="text-lg font-semibold">Внешний вид</h2>
                  <p className="text-sm text-muted-foreground">Акцентный цвет и скругление углов</p>
                </div>
                <div className="space-y-3">
                  <Label className="text-sm font-medium">Цветовая схема</Label>
                  <div className="flex flex-wrap gap-2">
                    {ACCENT_OPTIONS.map((a) => (
                      <button
                        key={a.value}
                        onClick={() => setAccent(a.value)}
                        className={`relative rounded-xl border-2 p-2 flex items-center gap-2 transition-all ${accent === a.value ? "border-primary" : "border-border hover:border-primary/40"}`}
                      >
                        <span className="h-5 w-5 rounded-full" style={{ background: a.color }} />
                        <span className="text-sm font-medium pr-1">{a.label}</span>
                        {accent === a.value && <Check className="h-3.5 w-3.5 text-primary" />}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-3">
                  <Label className="text-sm font-medium flex items-center gap-2"><Sliders className="h-4 w-4" /> Скругления ({radius.toFixed(2)} rem)</Label>
                  <Slider value={[radius]} min={0} max={1.5} step={0.05} onValueChange={(v) => setRadius(v[0])} />
                </div>
              </CardContent>
            </Card>
          )}

          {section === "background" && (
            <Card>
              <CardContent className="p-6 space-y-4">
                <div>
                  <h2 className="text-lg font-semibold">Фоновое изображение</h2>
                  <p className="text-sm text-muted-foreground">Применяется ко всему интерфейсу</p>
                </div>
                {bgUrl && (
                  <div className="rounded-xl border overflow-hidden h-48 bg-cover bg-center" style={{ backgroundImage: `url(${bgUrl})` }} />
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) onBgFile(f); e.currentTarget.value = ""; }}
                    />
                    <Button asChild disabled={uploading} size="sm">
                      <span>{uploading ? "Загрузка…" : bgUrl ? "Заменить" : "Загрузить изображение"}</span>
                    </Button>
                  </label>
                  {bgUrl && (
                    <Button variant="outline" size="sm" onClick={() => setBgUrl(null)}>Убрать фон</Button>
                  )}
                </div>
                {bgUrl && (
                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground">Прозрачность ({Math.round(bgOpacity * 100)}%)</Label>
                    <Slider value={[bgOpacity]} min={0.05} max={1} step={0.05} onValueChange={(v) => setBgOpacity(v[0])} />
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
