import { useEffect } from "react";

// Регистрирует service worker (офлайн-просмотр). Работает только в браузере,
// на HTTPS/localhost. Ошибки не критичны — офлайн просто не включится.
export function RegisterSW() {
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const onLoad = () => {
      navigator.serviceWorker.register("/sw.js").catch((e) => {
        console.warn("[sw] registration failed:", e?.message);
      });
    };
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad, { once: true });
    return () => window.removeEventListener("load", onLoad);
  }, []);
  return null;
}
