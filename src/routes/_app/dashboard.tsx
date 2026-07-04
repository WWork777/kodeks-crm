import { createFileRoute, Link } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import {
  LayoutDashboard,
  Users,
  UserCog,
  Briefcase,
  FileText,
  Calendar,
  Settings,
  ListTodo,
  Activity,
  BarChart3,
  MessageSquare,
  ArrowRight,
} from "lucide-react";

export const Route = createFileRoute("/_app/dashboard")({
  component: Dashboard,
});

const groups = [
  {
    label: "Рабочее пространство",
    items: [
      { title: "Главная", url: "/dashboard", icon: LayoutDashboard, desc: "Обзор и навигация" },
      { title: "CRM", url: "/crm", icon: Briefcase, desc: "Лиды и сделки" },
      { title: "Задачи", url: "/tasks", icon: ListTodo, desc: "Список дел" },
      { title: "Мессенджер", url: "/messenger", icon: MessageSquare, desc: "Переписка" },
      { title: "Календарь", url: "/calendar", icon: Calendar, desc: "События и дела" },
      { title: "Активность", url: "/activity", icon: Activity, desc: "История действий" },
      { title: "Отчёты", url: "/reports", icon: BarChart3, desc: "Аналитика" },
    ],
  },
  {
    label: "Записи",
    items: [
      { title: "Клиенты", url: "/clients", icon: Users, desc: "База клиентов" },
      { title: "Документы", url: "/documents", icon: FileText, desc: "Файлы и шаблоны" },
    ],
  },
  {
    label: "Управление",
    items: [
      { title: "Сотрудники", url: "/staff", icon: UserCog, desc: "Команда и роли" },
      { title: "Настройки", url: "/settings", icon: Settings, desc: "Профиль и внешний вид" },
    ],
  },
];

function Dashboard() {
  return (
    <div className="space-y-10">
      <div>
        <p className="text-xs uppercase tracking-wider font-semibold text-muted-foreground mb-2">Главная</p>
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight gradient-text inline-block">Главная</h1>
        <p className="text-muted-foreground mt-2">Выберите раздел для работы</p>
      </div>

      {groups.map((group) => (
        <section key={group.label}>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4">
            {group.label}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {group.items.map((item, i) => (
              <Link key={item.url} to={item.url}>
                <Card className="hover-lift relative overflow-hidden border-border/60 bg-card h-full group">
                  <div
                    className={`absolute inset-x-0 top-0 h-1 opacity-90 ${
                      i % 3 === 0 ? "gradient-primary" : i % 3 === 1 ? "gradient-accent" : "gradient-vibrant"
                    }`}
                    aria-hidden
                  />
                  <CardContent className="flex items-center gap-4 p-5">
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-primary-foreground shadow-glow ${
                        i % 3 === 0 ? "gradient-primary" : i % 3 === 1 ? "gradient-accent" : "gradient-vibrant"
                      }`}
                    >
                      <item.icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm truncate">{item.title}</p>
                      <p className="text-xs text-muted-foreground truncate">{item.desc}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all shrink-0" />
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
