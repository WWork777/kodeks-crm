import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type Theme = "light" | "dark" | "system";
type Accent = "default" | "violet" | "emerald" | "rose" | "amber";

interface ThemeCtx {
  theme: Theme;
  setTheme: (t: Theme) => void;
  accent: Accent;
  setAccent: (a: Accent) => void;
  radius: number;
  setRadius: (r: number) => void;
  bgUrl: string | null;
  setBgUrl: (u: string | null) => void;
  bgOpacity: number;
  setBgOpacity: (o: number) => void;
}

const Ctx = createContext<ThemeCtx | null>(null);

const ACCENTS: Record<Accent, { primary: string; ring: string; glow: string }> = {
  default: { primary: "oklch(0.28 0.04 230)", ring: "oklch(0.42 0.06 220)", glow: "oklch(0.42 0.06 220)" },
  violet:  { primary: "oklch(0.45 0.18 295)", ring: "oklch(0.55 0.2 295)",  glow: "oklch(0.55 0.2 295)" },
  emerald: { primary: "oklch(0.5 0.14 160)",  ring: "oklch(0.6 0.15 160)",  glow: "oklch(0.6 0.15 160)" },
  rose:    { primary: "oklch(0.55 0.18 15)",  ring: "oklch(0.65 0.2 15)",   glow: "oklch(0.65 0.2 15)" },
  amber:   { primary: "oklch(0.6 0.16 70)",   ring: "oklch(0.7 0.17 70)",   glow: "oklch(0.7 0.17 70)" },
};

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("light");
  const [accent, setAccentState] = useState<Accent>("default");
  const [radius, setRadiusState] = useState<number>(0.85);
  const [bgUrl, setBgUrlState] = useState<string | null>(null);
  const [bgOpacity, setBgOpacityState] = useState<number>(0.35);

  useEffect(() => {
    const t = (localStorage.getItem("ui-theme") as Theme) || "light";
    const a = (localStorage.getItem("ui-accent") as Accent) || "default";
    const r = Number(localStorage.getItem("ui-radius") || "0.85");
    const bg = localStorage.getItem("ui-bg-url");
    const bo = Number(localStorage.getItem("ui-bg-opacity") || "0.35");
    setThemeState(t); setAccentState(a); setRadiusState(r);
    setBgUrlState(bg || null); setBgOpacityState(isNaN(bo) ? 0.35 : bo);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const isDark = theme === "dark" || (theme === "system" && prefersDark);
      root.classList.toggle("dark", isDark);
    };
    apply();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    const a = ACCENTS[accent];
    root.style.setProperty("--primary", a.primary);
    root.style.setProperty("--ring", a.ring);
    root.style.setProperty("--accent", a.glow);
  }, [accent]);

  useEffect(() => {
    document.documentElement.style.setProperty("--radius", `${radius}rem`);
  }, [radius]);

  const setTheme = (t: Theme) => { localStorage.setItem("ui-theme", t); setThemeState(t); };
  const setAccent = (a: Accent) => { localStorage.setItem("ui-accent", a); setAccentState(a); };
  const setRadius = (r: number) => { localStorage.setItem("ui-radius", String(r)); setRadiusState(r); };
  const setBgUrl = (u: string | null) => {
    if (u) localStorage.setItem("ui-bg-url", u); else localStorage.removeItem("ui-bg-url");
    setBgUrlState(u);
  };
  const setBgOpacity = (o: number) => { localStorage.setItem("ui-bg-opacity", String(o)); setBgOpacityState(o); };

  return <Ctx.Provider value={{ theme, setTheme, accent, setAccent, radius, setRadius, bgUrl, setBgUrl, bgOpacity, setBgOpacity }}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTheme outside provider");
  return v;
}

export const ACCENT_OPTIONS: { value: Accent; label: string; color: string }[] = [
  { value: "default", label: "Графит", color: "oklch(0.42 0.06 220)" },
  { value: "violet", label: "Фиолет", color: "oklch(0.55 0.2 295)" },
  { value: "emerald", label: "Изумруд", color: "oklch(0.6 0.15 160)" },
  { value: "rose", label: "Роза", color: "oklch(0.65 0.2 15)" },
  { value: "amber", label: "Янтарь", color: "oklch(0.7 0.17 70)" },
];
