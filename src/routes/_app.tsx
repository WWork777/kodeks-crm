import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { AppHeader } from "@/components/AppHeader";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

function AppLayout() {
  const { user, loading, canSeePage, isAdmin, teamId } = useAuth();
  const { bgUrl, bgOpacity } = useTheme();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });


  useEffect(() => {
    if (loading) return;
    if (!user) navigate({ to: "/login" });
    else if (!teamId) navigate({ to: "/onboarding" });
  }, [loading, user, teamId, navigate]);

  useEffect(() => {
    if (loading || !user || isAdmin) return;
    const key = "/" + (path.split("/")[1] || "dashboard");
    if (!canSeePage(key)) navigate({ to: "/dashboard" });
  }, [path, loading, user, isAdmin, canSeePage, navigate]);

  if (loading || !user || !teamId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <SidebarProvider>
      {bgUrl && (
        <div
          className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
          aria-hidden
          style={{ backgroundImage: `url(${bgUrl})`, opacity: bgOpacity }}
        />
      )}
      <div className="flex min-h-screen w-full relative">
        <div
          className="pointer-events-none fixed inset-0 -z-10 opacity-60"
          aria-hidden
          style={{
            backgroundImage:
              "radial-gradient(800px circle at 0% 0%, color-mix(in oklab, var(--primary) 10%, transparent), transparent 60%), radial-gradient(700px circle at 100% 100%, color-mix(in oklab, var(--accent) 10%, transparent), transparent 55%)",
          }}
        />
        <AppSidebar />
        <SidebarInset className="flex flex-1 flex-col bg-transparent min-w-0">
          <AppHeader />
          <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-[1600px] w-full mx-auto animate-fade-in-up min-w-0">
            <Outlet />
          </main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
