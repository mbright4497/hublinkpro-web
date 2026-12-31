"use client";

import { useEffect, useState } from "react";

type Prompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Kind = "ios" | "android" | "other";

// "＋ Get the app": one tap installs where the browser allows it, plain steps everywhere else.
// Shown on phones and tablets; hidden once installed and on desktop browsers that can't install.
export default function InstallApp({ name }: { name: string }) {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [kind, setKind] = useState<Kind>("other");
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) return;
    const ua = navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    setKind(ios ? "ios" : android ? "android" : "other");
    if (ios || android) setShow(true);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as Prompt);
      setShow(true);
    };
    const onInstalled = () => setShow(false);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!show) return null;

  async function install() {
    if (prompt) {
      await prompt.prompt();
      await prompt.userChoice.catch(() => null);
      setPrompt(null);
      return;
    }
    setOpen(true);
  }

  const b = { color: "#fff" } as const;
  return (
    <>
      <button type="button" onClick={install} className="btn-ghost">＋ Get the app</button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label={`Add ${name} to your home screen`} onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(3,8,18,.72)", display: "grid", alignItems: "end", zIndex: 60 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--color-ink2)", border: "1px solid var(--color-line)", borderRadius: "18px 18px 0 0", padding: "22px 22px 30px", maxWidth: 520, width: "100%", margin: "0 auto" }}>
            <h3 style={{ margin: "0 0 10px", fontSize: 19 }}>Put {name} on your home screen</h3>
            {kind === "ios" ? (
              <ol style={{ margin: "0 0 14px", paddingLeft: 20, lineHeight: 1.7, color: "var(--color-mist)" }}>
                <li>Tap the <b style={b}>Share</b> button at the bottom of Safari (the square with an arrow). Not the button on this page.</li>
                <li>Scroll down and tap <b style={b}>Add to Home Screen</b>.</li>
                <li>Tap <b style={b}>Add</b>. It opens like any other app.</li>
              </ol>
            ) : kind === "android" ? (
              <ol style={{ margin: "0 0 14px", paddingLeft: 20, lineHeight: 1.7, color: "var(--color-mist)" }}>
                <li>Tap the <b style={b}>⋮ menu</b> at the top right of Chrome.</li>
                <li>Tap <b style={b}>Add to Home screen</b> (or <b style={b}>Install app</b>).</li>
                <li>Tap <b style={b}>Add</b>.</li>
              </ol>
            ) : (
              <p style={{ margin: "0 0 14px", lineHeight: 1.7, color: "var(--color-mist)" }}>Open this page on your phone, then use your browser&apos;s menu and choose <b style={b}>Add to Home Screen</b>.</p>
            )}
            <p style={{ margin: "0 0 18px", fontSize: 14, color: "var(--color-mist)" }}>
              Opened this from an email, text or Facebook? Open it in {kind === "android" ? "Chrome" : "Safari"} first (tap the page address or the ⋯ menu and choose <b style={b}>Open in {kind === "android" ? "Chrome" : "Safari"}</b>), then follow the steps.
            </p>
            <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Got it</button>
          </div>
        </div>
      )}
    </>
  );
}
