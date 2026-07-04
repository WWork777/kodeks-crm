import { useEffect, useRef, useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

// Версия = время старта серверного процесса (см. server-start.mjs, эндпоинт /__version).
// При каждом деплое pm2 перезапускается → токен меняется → показываем окно обновления.
const POLL_MS = 60_000;

// Безопасно ли перезагрузить страницу без спроса: пользователь не печатает и нет открытых окон/меню.
function isSafeToReload(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (el) {
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable) return false;
  }
  // открытые диалоги/поповеры/дропдауны Radix помечают body атрибутами и aria-состояниями
  if (document.querySelector('[role="dialog"],[role="alertdialog"],[data-state="open"]')) return false;
  return true;
}

async function fetchVersion(): Promise<string | null> {
  try {
    const r = await fetch("/__version", { cache: "no-store" });
    if (!r.ok) return null;
    const j = await r.json();
    return (j?.v as string) ?? null;
  } catch {
    return null;
  }
}

export function UpdateNotifier() {
  const [open, setOpen] = useState(false);
  const baseline = useRef<string | null>(null); // версия на момент загрузки страницы
  const dismissed = useRef<string | null>(null); // версия, которую пользователь отложил

  useEffect(() => {
    let stopped = false;

    (async () => {
      const v = await fetchVersion();
      if (!stopped && v) baseline.current = v;
    })();

    const id = window.setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const v = await fetchVersion();
      if (stopped || !v) return;
      if (baseline.current && v !== baseline.current && v !== dismissed.current) {
        dismissed.current = v; // запомним, чтобы не дёргать повторно, пока версия не сменится снова
        // Если пользователь ничего не заполняет и нет открытых модалок — обновляем сами.
        // Иначе показываем окно, чтобы не потерять несохранённый ввод.
        if (isSafeToReload()) {
          window.location.reload();
        } else {
          setOpen(true);
        }
      }
    }, POLL_MS);

    return () => { stopped = true; window.clearInterval(id); };
  }, []);

  function reload() {
    // HTML-документ не кэшируется, а ассеты с хешами в имени — обычный reload подтянет свежую версию
    window.location.reload();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RefreshCw className="h-5 w-5 text-primary" />
            Доступно обновление
          </DialogTitle>
          <DialogDescription>
            Вышла новая версия КодексЪ CRM. Обновите страницу, чтобы получить последние изменения.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Позже</Button>
          <Button onClick={reload}>
            <RefreshCw className="h-4 w-4 mr-1" /> Обновить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
