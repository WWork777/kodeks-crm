import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type AppRole = "admin" | "lawyer" | "assistant" | "receptionist" | "it";

interface AuthCtx {
  user: User | null;
  session: Session | null;
  roles: AppRole[];
  hiddenPages: string[];
  teamId: string | null;
  loading: boolean;
  isAdmin: boolean;
  canSeePage: (key: string) => boolean;
  refreshHidden: () => Promise<void>;
  refreshTeam: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [hiddenPages, setHiddenPages] = useState<string[]>([]);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadAll(uid: string) {
    await (supabase as any).rpc("ensure_profile_for_current_user");

    const [{ data: prof }, { data: rs }, { data: hp }] = await Promise.all([
      supabase.from("profiles").select("team_id").eq("id", uid).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", uid),
      supabase.from("user_hidden_pages").select("page_key").eq("user_id", uid),
    ]);
    setTeamId((prof?.team_id as string | null) ?? null);
    setRoles((rs ?? []).map((r) => r.role as AppRole));
    setHiddenPages((hp ?? []).map((r) => r.page_key as string));
  }

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) {
        setTimeout(() => loadAll(s.user.id), 0);
      } else {
        setRoles([]); setHiddenPages([]); setTeamId(null);
      }
    });

    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) loadAll(s.user.id).finally(() => setLoading(false));
      else setLoading(false);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const isAdmin = roles.includes("admin");

  // Доступ по ролям по умолчанию. admin и it — полный доступ.
  const ROLE_ALLOWED_PAGES: Record<Exclude<AppRole, "admin" | "it">, string[]> = {
    lawyer: ["/dashboard","/crm","/tasks","/calendar","/activity","/clients","/documents","/settings"],
    assistant: ["/dashboard","/crm","/tasks","/calendar","/activity","/clients","/documents","/settings"],
    receptionist: ["/dashboard","/crm","/tasks","/calendar","/clients","/settings"],
  };

  const hasFullAccess = isAdmin || roles.includes("it");
  const allowedByRole = (key: string): boolean => {
    if (hasFullAccess) return true;
    if (roles.length === 0) return true;
    return roles.some((r) => {
      if (r === "admin" || r === "it") return true;
      const list = ROLE_ALLOWED_PAGES[r as Exclude<AppRole, "admin" | "it">];
      return list ? list.includes(key) : true;
    });
  };

  return (
    <Ctx.Provider
      value={{
        user, session, roles, hiddenPages, teamId, loading, isAdmin,
        canSeePage: (key: string) => hasFullAccess || (allowedByRole(key) && !hiddenPages.includes(key)),
        refreshHidden: async () => { if (user) await loadAll(user.id); },
        refreshTeam: async () => { if (user) await loadAll(user.id); },
        signOut: async () => { await supabase.auth.signOut(); },
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}
