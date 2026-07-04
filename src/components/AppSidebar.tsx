import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Users,
  UserCog,
  Briefcase,
  
  FileText,
  Calendar,
  
  Scale3d,
  Settings,
  ListTodo,
  Activity,
  BarChart3,
  MessageSquare,
} from "lucide-react";
import { useChats } from "@/hooks/use-messenger";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/lib/auth-context";
import { useNotificationCounts } from "@/lib/notifications";

const workspace = [
  { title: "Главная", url: "/dashboard", icon: LayoutDashboard },
  { title: "CRM", url: "/crm", icon: Briefcase },
  { title: "Задачи", url: "/tasks", icon: ListTodo },
  { title: "Мессенджер", url: "/messenger", icon: MessageSquare },
  { title: "Календарь", url: "/calendar", icon: Calendar },
  { title: "Активность", url: "/activity", icon: Activity },
  { title: "Отчёты", url: "/reports", icon: BarChart3 },
];

const records = [
  { title: "Клиенты", url: "/clients", icon: Users },
  { title: "Документы", url: "/documents", icon: FileText },
];

const ops = [
  { title: "Сотрудники", url: "/staff", icon: UserCog },
  { title: "Настройки", url: "/settings", icon: Settings },
];

export function AppSidebar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { user, canSeePage } = useAuth();
  const counts = useNotificationCounts();
  const { totalUnread } = useChats();
  const { isMobile, setOpenMobile } = useSidebar();
  const handleNav = () => { if (isMobile) setOpenMobile(false); };
  const isActive = (url: string) => path === url || path.startsWith(url + "/");
  const filter = <T extends { url: string }>(arr: T[]) => arr.filter((i) => canSeePage(i.url));

  const renderItems = (items: typeof workspace) => (
    <SidebarMenu>
      {items.map((item) => {
        const active = isActive(item.url);
        const baseCount = (counts as unknown as Record<string, number>)[item.url] ?? 0;
        const count = item.url === "/messenger" ? totalUnread : baseCount;
        return (
          <SidebarMenuItem key={item.url}>
            <SidebarMenuButton
              asChild
              isActive={active}
              tooltip={count > 0 ? `${item.title} (${count})` : item.title}
              className="group/item rounded-xl data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold"
            >
              <Link to={item.url} onClick={handleNav} className="flex items-center gap-2.5 relative">
                {active && (
                  <span
                    className="absolute -left-2 top-1/2 -translate-y-1/2 h-5 w-1 rounded-full gradient-vibrant"
                    aria-hidden
                  />
                )}
                <span className="relative shrink-0">
                  <item.icon className="h-4 w-4" />
                  {count > 0 && (
                    <span className="hidden group-data-[collapsible=icon]:flex absolute -top-1.5 -right-1.5 items-center justify-center min-w-[14px] h-[14px] px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-bold leading-none ring-2 ring-sidebar">
                      {count > 9 ? "9+" : count}
                    </span>
                  )}
                </span>
                <span className="flex-1">{item.title}</span>
                {count > 0 && (
                  <span className="ml-auto inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold group-data-[collapsible=icon]:hidden">
                    {count > 99 ? "99+" : count}
                  </span>
                )}
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <Link to="/dashboard" onClick={handleNav} className="flex items-center gap-2.5 px-2 py-3">
          <img src="/favicon.svg" alt="КодексЪ" className="h-9 w-9 shrink-0 rounded-xl shadow-glow" />

          <div className="flex flex-col leading-tight group-data-[collapsible=icon]:hidden">
            <span className="text-sm font-bold tracking-tight">КодексЪ CRM</span>
          </div>
        </Link>
      </SidebarHeader>
      <SidebarContent className="gap-0">
        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] uppercase tracking-wider font-semibold opacity-60">
            Рабочее пространство
          </SidebarGroupLabel>
          <SidebarGroupContent>{renderItems(filter(workspace))}</SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] uppercase tracking-wider font-semibold opacity-60">
            Записи
          </SidebarGroupLabel>
          <SidebarGroupContent>{renderItems(filter(records))}</SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] uppercase tracking-wider font-semibold opacity-60">
            Управление
          </SidebarGroupLabel>
          <SidebarGroupContent>{renderItems(filter(ops))}</SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border group-data-[collapsible=icon]:hidden">
        <div className="px-2 py-2 text-[11px] text-sidebar-foreground/60 truncate">
          {user?.email}
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
