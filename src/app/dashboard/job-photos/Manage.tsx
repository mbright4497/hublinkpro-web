"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import BeforeAfter from "@/components/BeforeAfter";

const input = { width: "100%", background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: 12, fontSize: 16 };
const big = { padding: "14px 16px", fontSize: 16, justifyContent: "center", textAlign: "center" as const, width: "100%" };

// Re-draws the photo on the phone: makes it small enough to upload fast and drops the GPS location.
async function shrink(f: File): Promise<Blob> {
  const url = URL.createObjectURL(f);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.8));
    if (!blob) throw new Error();
    return blob;
  } catch { throw new Error("We couldn't open that photo. Try a different one."); }
  finally { URL.revokeObjectURL(url); }
}

function Pick({ label, hint, file, onPick }: { label: string; hint?: string; file: File | null; onPick: (f: File | null) => void }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!file) return setSrc("");
    const u = URL.createObjectURL(file);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <label style={{ position: "relative", display: "grid", placeItems: "center", alignContent: "center", gap: 6, aspectRatio: "4 / 5", borderRadius: 14, border: "1px dashed var(--color-line)", background: src ? `url(${src}) center / cover` : "var(--color-card)", cursor: "pointer", textAlign: "center", overflow: "hidden" }}>
      {!src && <><span style={{ fontSize: 30 }}>📷</span><b>{label}</b>{hint && <small style={{ opacity: 0.65 }}>{hint}</small>}</>}
      {src && <span style={{ position: "absolute", top: 8, left: 8, padding: "4px 10px", borderRadius: 999, background: "rgba(6,16,33,.75)", fontSize: 12, fontWeight: 600 }}>{label}</span>}
      <input type="file" accept="image/*" onChange={(e) => onPick(e.target.files?.[0] ?? null)} style={{ position: "absolute", inset: 0, opacity: 0, width: "100%" }} aria-label={`${label} photo`} />
    </label>
  );
}

export function NewJob({ channels, initialTitle = "" }: { channels: { id: number; name: string }[]; initialTitle?: string }) {
  const router = useRouter();
  const [ch, setCh] = useState(channels[0].id);
  const [title, setTitle] = useState(initialTitle);
  const [before, setBefore] = useState<File | null>(null);
  const [after, setAfter] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  async function make(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!after) return setErr("Add the after photo.");
    setBusy(true);
    try {
      const f = new FormData();
      f.set("channelId", String(ch)); f.set("title", title);
      f.set("after", await shrink(after), "after.jpg");
      if (before) f.set("before", await shrink(before), "before.jpg");
      const res = await fetch("/api/job-photos", { method: "POST", body: f });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "That didn't work. Try again.");
      setUrl(d.url); router.refresh();
    } catch (x) { setErr(x instanceof Error ? x.message : "That didn't work. Try again."); }
    setBusy(false);
  }
  const msg = `All done! Here's how it turned out: ${url}`;
  async function copy() {
    try { await navigator.clipboard.writeText(msg); setCopied(true); } catch { setErr("Press and hold the message to copy it."); }
  }
  if (url) return (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="note ok" style={{ margin: 0 }}><b>It&apos;s ready to send.</b> It&apos;s also saved below if you want it on your Channel.</div>
      <p style={{ ...input, margin: 0, fontSize: 15, lineHeight: 1.45, overflowWrap: "anywhere" }}>{msg}</p>
      <a className="btn-primary" style={big} href={`sms:?&body=${encodeURIComponent(msg)}`}>Text it to my customer</a>
      <button type="button" className="btn-ghost" style={big} onClick={copy}>{copied ? "Copied" : "Copy it"}</button>
      <button type="button" className="btn-ghost" style={big} onClick={() => { setUrl(""); setTitle(""); setBefore(null); setAfter(null); setCopied(false); setErr(""); }}>Add another job</button>
      {err && <p className="note" role="alert">{err}</p>}
    </div>
  );
  return (
    <form onSubmit={make} style={{ display: "grid", gap: 12 }}>
      {channels.length > 1 && <label className="field"><span>Which Channel?</span><select style={input} value={ch} onChange={(e) => setCh(Number(e.target.value))}>{channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <Pick label="Before" hint="if you have one" file={before} onPick={setBefore} />
        <Pick label="After" file={after} onPick={setAfter} />
      </div>
      <label className="field"><span>What was the job? <small style={{ opacity: 0.65 }}>(optional)</small></span><input style={input} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New roof" /></label>
      <button type="submit" className="btn-primary" style={big} disabled={busy}>{busy ? "Loading your photos…" : "📸 Make my link"}</button>
      {err && <p className="note" role="alert">{err}</p>}
    </form>
  );
}

export function Item({ id, title, before, shown }: { id: string; title: string; before: boolean; shown: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState("");
  async function go(action: "show" | "hide" | "delete") {
    if (action === "delete" && !sure) return setSure(true);
    setErr(""); setBusy(true);
    try {
      const res = await fetch("/api/job-photos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, id }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "That didn't work. Try again.");
      router.refresh();
    } catch (x) { setErr(x instanceof Error ? x.message : "That didn't work. Try again."); }
    setBusy(false); setSure(false);
  }
  return (
    <div style={{ display: "grid", gap: 10, padding: 12, border: "1px solid var(--color-line)", borderRadius: 16, background: "var(--color-card)" }}>
      <span style={{ fontSize: 14, color: shown ? "#86efac" : "var(--color-muted)" }}>{shown ? "On your Channel" : "Not on your Channel"}</span>
      <BeforeAfter id={id} before={before} title={title} />
      {shown
        ? <button type="button" className="btn-ghost" style={big} disabled={busy} onClick={() => go("hide")}>Take it off my Channel</button>
        : <><p style={{ margin: 0, fontSize: 13, color: "var(--color-muted)" }}>Check for house numbers, license plates and people before you post it.</p>
          <button type="button" className="btn-primary" style={big} disabled={busy} onClick={() => go("show")}>Put it on my Channel</button></>}
      <a className="btn-ghost" style={big} href={`sms:?&body=${encodeURIComponent(`All done! Here's how it turned out: https://hublinkpro.com/job/${id}`)}`}>Text it to my customer</a>
      <button type="button" disabled={busy} onClick={() => go("delete")} style={{ background: "none", border: 0, color: "#e0736c", padding: 8, cursor: "pointer" }}>{sure ? "Tap again to delete it for good" : "Delete"}</button>
      {err && <p className="note" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
