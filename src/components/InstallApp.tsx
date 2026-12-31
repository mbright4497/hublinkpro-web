"use client";

import { useEffect, useState } from "react";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

// A quiet "Add to home screen" button. No popups, no banners: it only shows where installing is possible.
export default function InstallApp({ name, variant = "button" }: { name: string; variant?: "button" | "bar" }) {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [ios, setIos] = useState(false);
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) return;
    const ua = navigator.userAgent;
    const inApp = /FBAN|FBAV|Instagram|Line\/|MicroMessenger/i.test(ua); // in-app browsers can't install
    const isIos = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1);
    setIos(isIos);
    if (isIos && !inApp) setHidden(false);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as Prompt);
      setHidden(false);
    };
    const onInstalled = () => setHidden(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (hidden) return null;

  async function install() {
    if (prompt) {
      await prompt.prompt();
      await prompt.userChoice.catch(() => null);
      setPrompt(null);
      return;
    }
    if (ios) setOpen(true);
  }

  return (
    <>
      <button type="button" onClick={install} className={variant === "bar" ? "abtn" : "btn-ghost"}>
        {variant === "bar" ? "＋ App" : "＋ Add to home screen"}
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label={`Add ${name} to your home screen`} onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(3,8,18,.72)", display: "grid", alignItems: "end", zIndex: 60 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--color-ink2)", border: "1px solid var(--color-line)", borderRadius: "18px 18px 0 0", padding: "22px 22px 30px", maxWidth: 520, width: "100%", margin: "0 auto" }}>
            <h3 style={{ margin: "0 0 10px", fontSize: 19 }}>Add {name} to your home screen</h3>
            <ol style={{ margin: "0 0 18px", paddingLeft: 20, lineHeight: 1.7, color: "var(--color-mist)" }}>
              <li>Tap the <b style={{ color: "#fff" }}>Share</b> button in Safari (the square with an arrow).</li>
              <li>Scroll down and tap <b style={{ color: "#fff" }}>Add to Home Screen</b>.</li>
              <li>Tap <b style={{ color: "#fff" }}>Add</b>. It opens like any other app.</li>
            </ol>
            <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Got it</button>
          </div>
        </div>
      )}
    </>
  );
}
