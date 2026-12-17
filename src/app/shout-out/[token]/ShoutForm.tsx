"use client";
import { useEffect, useState } from "react";
import * as tus from "tus-js-client";

const big = { padding: "16px 18px", fontSize: 17, textAlign: "center" as const, justifyContent: "center", cursor: "pointer", width: "100%" };
const input = { width: "100%", background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: 12, fontSize: 16 };

export default function ShoutForm({ token, business, logo, first, done }: { token: string; business: string; logo: string | null; first: string; done: boolean }) {
  const [step, setStep] = useState<"film" | "watch" | "sending" | "sent" | "message" | "messaged">(done ? "sent" : "film");
  const [take, setTake] = useState<{ file: File; url: string } | null>(null);
  const [ok, setOk] = useState(false);
  const [name, setName] = useState(first);
  const [reach, setReach] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState("");
  useEffect(() => { const url = take?.url; return () => { if (url) URL.revokeObjectURL(url); }; }, [take]);
  useEffect(() => {
    if (step !== "sending") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [step]);

  const api = async (body: object) => {
    const res = await fetch("/api/shout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ...body }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "That didn't work. Try again.");
    return d;
  };

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErr("");
    const url = URL.createObjectURL(file);
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.onloadedmetadata = () => {
      if (probe.duration > 65) { URL.revokeObjectURL(url); return setErr("Keep it under a minute. 30 seconds is perfect."); }
      setTake({ file, url }); setStep("watch");
    };
    probe.onerror = () => { URL.revokeObjectURL(url); setErr("That file doesn't look like a video."); };
    probe.src = url;
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!take) return setStep("film");
    setErr(""); setStep("sending"); setPct(0);
    try {
      const d = await api({ action: "start", ok });
      await new Promise<void>((yes, bad) => {
        new tus.Upload(take.file, {
          endpoint: "https://video.bunnycdn.com/tusupload",
          retryDelays: [0, 2000, 5000, 10000, 20000],
          headers: { AuthorizationSignature: d.signature, AuthorizationExpire: String(d.expire), VideoId: d.guid, LibraryId: String(d.libraryId) },
          metadata: { filetype: take.file.type || "video/mp4" },
          onProgress: (sent, total) => setPct(Math.min(99, Math.round((sent / total) * 100))),
          onSuccess: () => yes(),
          onError: () => bad(new Error("The upload stopped. Check your signal and hit Send again.")),
        }).start();
      });
      for (let tries = 0; ; tries++) {
        try { await api({ action: "done", name }); break; }
        catch (x) { if (tries >= 4) throw x; await new Promise((r) => setTimeout(r, 3000)); }
      }
      setStep("sent");
    } catch (x) {
      setErr(x instanceof Error ? x.message : "That didn't work. Try again.");
      setStep("watch");
    }
  }

  async function message(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try { await api({ action: "message", name, reach, text }); setStep("messaged"); }
    catch (x) { setErr(x instanceof Error ? x.message : "That didn't work. Try again."); }
    setBusy(false);
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" width={56} height={56} style={{ borderRadius: 15, objectFit: "contain", background: "#fff", flexShrink: 0 }} />
        )}
        <div>
          <div style={{ color: "var(--color-brand2)", fontSize: 11, letterSpacing: ".2em", fontWeight: 800 }}>SHOUT-OUT</div>
          <h1 style={{ fontSize: 24, margin: "3px 0 0", lineHeight: 1.2 }}>{step === "message" || step === "messaged" ? `Message ${business}` : `Give ${business} a shout-out`}</h1>
        </div>
      </div>

      {step === "film" && <>
        <p className="lead" style={{ fontSize: 16, margin: 0 }}>30 seconds. Just tell folks how it went.</p>
        <label className="btn-primary" style={big}>🎥 Record my shout-out
          <input type="file" accept="video/*" capture="user" hidden onChange={pick} />
        </label>
        <label className="btn-ghost" style={big}>I already took the video
          <input type="file" accept="video/*" hidden onChange={pick} />
        </label>
        <button type="button" className="btn-ghost" style={big} onClick={() => { setErr(""); setStep("message"); }}>Message them privately</button>
      </>}

      {step === "watch" && take && <form onSubmit={send} style={{ display: "grid", gap: 12 }}>
        <video key={take.url} src={take.url} controls playsInline style={{ width: "100%", maxHeight: "50vh", background: "#000", borderRadius: 14 }} />
        <label className="field"><span>Your first name</span><input style={input} required maxLength={60} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="check"><input type="checkbox" required checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>It&apos;s OK for {business} to post this video and my first name on their HubLinkPro page. I can ask them to take it down any time.</span></label>
        <button type="submit" className="btn-primary" style={big}>Send it</button>
        <button type="button" className="btn-ghost" style={big} onClick={() => { setTake(null); setStep("film"); }}>Do it over</button>
      </form>}

      {step === "sending" && <p className="lead" style={{ fontSize: 16, margin: 0 }} role="status">Sending… {pct}%. Keep this page open.</p>}
      {step === "sent" && <div className="note ok" role="status"><b>Sent. Thank you!</b> {business} has your shout-out.</div>}

      {step === "message" && <form onSubmit={message} style={{ display: "grid", gap: 12 }}>
        <p className="lead" style={{ fontSize: 15, margin: 0 }}>This goes to {business} and nobody else. It isn&apos;t posted anywhere.</p>
        <label className="field"><span>Your name</span><input style={input} required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Phone or email, so they can get back to you</span><input style={input} required maxLength={120} value={reach} onChange={(e) => setReach(e.target.value)} /></label>
        <label className="field"><span>Your message</span><textarea style={input} required rows={5} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <button type="submit" className="btn-primary" style={big} disabled={busy}>{busy ? "Sending…" : "Send it privately"}</button>
        <button type="button" className="btn-ghost" style={big} onClick={() => { setErr(""); setStep("film"); }}>Back</button>
      </form>}
      {step === "messaged" && <div className="note ok" role="status"><b>Sent.</b> Only {business} got it.</div>}

      {err && <p className="note" role="alert">{err}</p>}
    </div>
  );
}
