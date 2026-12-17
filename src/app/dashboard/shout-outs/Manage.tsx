"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const input = { width: "100%", background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: 12, fontSize: 16 };
const big = { padding: "14px 16px", fontSize: 16, justifyContent: "center", textAlign: "center" as const, width: "100%" };

async function api(body: object) {
  const res = await fetch("/api/shout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || "That didn't work. Try again.");
  return d;
}

export function NewLink({ channels }: { channels: { id: number; name: string }[] }) {
  const [id, setId] = useState(channels[0].id);
  const [name, setName] = useState("");
  const [job, setJob] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  async function make(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try { setUrl((await api({ action: "invite", channelId: id, name, job })).url); }
    catch (x) { setErr(x instanceof Error ? x.message : "That didn't work. Try again."); }
    setBusy(false);
  }
  const msg = `${name.trim() ? `Hey ${name.trim()}, thank` : "Thank"} you for letting us take care of you. If you have 30 seconds, would you give us a quick shout-out? ${url}`;
  async function copy() {
    try { await navigator.clipboard.writeText(msg); setCopied(true); } catch { setErr("Press and hold the message to copy it."); }
  }
  if (url) return (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="note ok" style={{ margin: 0 }}><b>Your link is ready.</b> It&apos;s just for this one customer.</div>
      <p style={{ ...input, margin: 0, fontSize: 15, lineHeight: 1.45, overflowWrap: "anywhere" }}>{msg}</p>
      <a className="btn-primary" style={big} href={`sms:?&body=${encodeURIComponent(msg)}`}>Text it from my phone</a>
      <button type="button" className="btn-ghost" style={big} onClick={copy}>{copied ? "Copied" : "Copy it"}</button>
      <button type="button" className="btn-ghost" style={big} onClick={() => { setUrl(""); setName(""); setJob(""); setCopied(false); setErr(""); }}>Make another one</button>
      {err && <p className="note" role="alert">{err}</p>}
    </div>
  );
  return (
    <form onSubmit={make} style={{ display: "grid", gap: 12 }}>
      {channels.length > 1 && <label className="field"><span>Which Channel?</span><select style={input} value={id} onChange={(e) => setId(Number(e.target.value))}>{channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      <label className="field"><span>Customer&apos;s first name <small style={{ opacity: 0.65 }}>(optional)</small></span><input style={input} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Sarah" /></label>
      <label className="field"><span>What did you do for them? <small style={{ opacity: 0.65 }}>(optional, shows under the video)</small></span><input style={input} maxLength={80} value={job} onChange={(e) => setJob(e.target.value)} placeholder="Water heater" /></label>
      <button type="submit" className="btn-primary" style={big} disabled={busy}>{busy ? "One second…" : "📣 Get a shout-out"}</button>
      {err && <p className="note" role="alert">{err}</p>}
    </form>
  );
}

export function Item({ guid, name, job, shown, libraryId }: { guid: string; name: string; job: string; shown: boolean; libraryId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState("");
  async function go(action: "show" | "hide" | "delete") {
    if (action === "delete" && !sure) return setSure(true);
    setErr(""); setBusy(true);
    try { await api({ action, guid }); router.refresh(); }
    catch (x) { setErr(x instanceof Error ? x.message : "That didn't work. Try again."); }
    setBusy(false); setSure(false);
  }
  return (
    <div style={{ display: "grid", gap: 10, padding: 12, border: "1px solid var(--color-line)", borderRadius: 16, background: "var(--color-card)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 15 }}>
        <b>{name}{job ? ` · ${job}` : ""}</b>
        <span style={{ color: shown ? "#86efac" : "var(--color-muted)", flexShrink: 0 }}>{shown ? "On your Channel" : "Only you can see it"}</span>
      </div>
      <div style={{ position: "relative", width: "100%", aspectRatio: "9 / 16", maxHeight: "55vh", background: "#000", borderRadius: 12, overflow: "hidden" }}>
        <iframe src={`https://iframe.mediadelivery.net/embed/${libraryId}/${guid}?playsinline=true`} loading="lazy" allow="fullscreen; picture-in-picture" allowFullScreen style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} title={`Shout-out from ${name}`} />
      </div>
      {shown
        ? <button type="button" className="btn-ghost" style={big} disabled={busy} onClick={() => go("hide")}>Take it off my Channel</button>
        : <button type="button" className="btn-primary" style={big} disabled={busy} onClick={() => go("show")}>Put it on my Channel</button>}
      <button type="button" disabled={busy} onClick={() => go("delete")} style={{ background: "none", border: 0, color: "#e0736c", padding: 8, cursor: "pointer" }}>{sure ? "Tap again to delete it for good" : "Delete"}</button>
      {err && <p className="note" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
