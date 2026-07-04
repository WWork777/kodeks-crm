import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import { LogOut, User as UserIcon, Settings } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";

const TITLES: Record<string, string> = {
  "/": "Главная",
  "/crm": "CRM",
  "/tasks": "Задачи",
  "/clients": "Клиенты",
  
  "/documents": "Документы",
  "/calendar": "Календарь",
  
  "/staff": "Сотрудники",
  "/settings": "Настройки",
};

export function AppHeader() {
  const { user, roles, signOut } = useAuth();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const initial = user?.email?.[0]?.toUpperCase() ?? "?";

  const matchedKey =
    Object.keys(TITLES)
      .filter((k) => k !== "/")
      .find((k) => path.startsWith(k)) ?? (path === "/" ? "/" : "");
  const pageTitle = TITLES[matchedKey] ?? "";

  return (
    <header className="header-underline sticky top-0 z-30 flex h-14 items-center gap-3 glass px-4">
      <SidebarTrigger className="rounded-lg" />
      <div className="flex items-center gap-2 min-w-0">
        <img src="/favicon.svg" alt="КодексЪ" className="h-6 w-6 hidden sm:inline-block" />
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground hidden sm:inline">
          КодексЪ CRM
        </span>
        <span className="text-muted-foreground hidden sm:inline">/</span>
        <span className="text-sm font-semibold truncate">{pageTitle}</span>
      </div>
      <div className="ml-auto flex items-center gap-2">
        {roles[0] && (
          <Badge
            variant="secondary"
            className="capitalize rounded-full px-3 hidden sm:inline-flex border border-border/60"
          >
            {roles[0] === "admin" ? "Администратор" : roles[0] === "lawyer" ? "Юрист" : "Ассистент"}
          </Badge>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="rounded-full ring-2 ring-transparent hover:ring-primary/30 transition-all"
            >
              <Avatar className="h-8 w-8">
                <AvatarFallback className="gradient-vibrant text-primary-foreground font-semibold">
                  {initial}
                </AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60 rounded-xl">
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col">
                <span className="font-semibold truncate">{user?.email}</span>
                <span className="text-xs text-muted-foreground capitalize">
                  {roles[0] === "admin"
                    ? "Администратор"
                    : roles[0] === "lawyer"
                      ? "Юрист"
                      : "Ассистент"}
                </span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate({ to: "/dashboard" })} className="rounded-lg">
              <UserIcon className="mr-2 h-4 w-4" /> Главная
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => navigate({ to: "/staff" })} className="rounded-lg">
              <Settings className="mr-2 h-4 w-4" /> Настройки
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={async () => {
                await signOut();
                navigate({ to: "/login" });
              }}
              className="rounded-lg text-destructive focus:text-destructive"
            >
              <LogOut className="mr-2 h-4 w-4" /> Выйти
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
