import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, Building2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { translateError } from "@/lib/error-messages";

export const Route = createFileRoute("/onboarding")({ component: OnboardingPage });

function OnboardingPage() {
  const { user, teamId, loading, refreshTeam, signOut } = useAuth();
  const navigate = useNavigate();
  const [teamName, setTeamName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) navigate({ to: "/login" });
    else if (teamId) navigate({ to: "/dashboard" });
  }, [user, teamId, loading, navigate]);

  async function createTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !teamName.trim()) return;
    setSaving(true);
    const { data: teamId, error } = await (supabase as any).rpc("create_team_for_current_user", {
      _name: teamName.trim(),
    });
    if (error || !teamId) { setSaving(false); return toast.error(translateError(error ?? "")); }

    setSaving(false);
    toast.success("Команда создана");
    await refreshTeam();
    navigate({ to: "/dashboard" });
  }

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background to-secondary p-4">
      <div className="w-full max-w-2xl space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold gradient-text inline-block">Добро пожаловать!</h1>
          <p className="text-muted-foreground">
            Чтобы начать работу, создайте свою команду или дождитесь приглашения от администратора.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Building2 className="h-5 w-5" />
              </div>
              <CardTitle>Создать команду</CardTitle>
              <CardDescription>Вы станете администратором новой команды</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={createTeam} className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="team">Название команды</Label>
                  <Input
                    id="team"
                    placeholder="Например, Юр-бюро «Альфа»"
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={saving}>
                  {saving ? "Создание..." : "Создать команду"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
                <Users className="h-5 w-5" />
              </div>
              <CardTitle>Присоединиться к команде</CardTitle>
              <CardDescription>По приглашению администратора</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Администратор должен добавить ваш email <span className="font-medium text-foreground">{user.email}</span> в
                разделе «Сотрудники». После приглашения войдите снова — вы автоматически попадёте в команду.
              </p>
              <Button
                variant="outline"
                className="w-full"
                onClick={async () => { await signOut(); navigate({ to: "/login" }); }}
              >
                Выйти и войти заново
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
