import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";

const KEY_PREFIX = "lexcrm:lastSeen:";

export function getLastSeen(path: string): string {
  if (typeof window === "undefined") return new Date(0).toISOString();
  return localStorage.getItem(KEY_PREFIX + path) ?? new Date(0).toISOString();
}

export function markSeen(path: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY_PREFIX + path, new Date().toISOString());
  window.dispatchEvent(new CustomEvent("lexcrm:seen", { detail: path }));
}

export interface NotifCounts {
  "/tasks": number;
  "/crm": number;
}

export function useNotificationCounts(): NotifCounts {
  const { user } = useAuth();
  const [counts, setCounts] = useState<NotifCounts>({ "/tasks": 0, "/crm": 0 });

  const reload = useCallback(async () => {
    if (!user) {
      setCounts({ "/tasks": 0, "/crm": 0 });
      return;
    }
    const tasksSince = getLastSeen("/tasks");
    const crmSince = getLastSeen("/crm");

    const [{ count: tasksCount }, { count: leadsCount }, { count: dealsCount }] = await Promise.all([
      supabase
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .eq("assignee_id", user.id)
        .gt("created_at", tasksSince),
      supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("responsible_id", user.id)
        .gt("created_at", crmSince),
      supabase
        .from("deals")
        .select("id", { count: "exact", head: true })
        .eq("responsible_id", user.id)
        .gt("created_at", crmSince),
    ]);

    setCounts({
      "/tasks": tasksCount ?? 0,
      "/crm": (leadsCount ?? 0) + (dealsCount ?? 0),
    });
  }, [user]);

  const debouncedRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleReload = useCallback(() => {
    if (debouncedRef.current) clearTimeout(debouncedRef.current);
    debouncedRef.current = setTimeout(() => { reload(); }, 1500);
  }, [reload]);

  useEffect(() => {
    reload();
    if (!user) return;
    const onSeen = () => reload();
    window.addEventListener("lexcrm:seen", onSeen);

    const filter = `assignee_id=eq.${user.id}`;
    const respFilter = `responsible_id=eq.${user.id}`;
    const ch = supabase
      .channel("notif-" + user.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "tasks", filter }, scheduleReload)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "leads", filter: respFilter }, scheduleReload)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "deals", filter: respFilter }, scheduleReload)
      .subscribe();

    return () => {
      window.removeEventListener("lexcrm:seen", onSeen);
      supabase.removeChannel(ch);
      if (debouncedRef.current) clearTimeout(debouncedRef.current);
    };
  }, [user, reload, scheduleReload]);

  return counts;
}
