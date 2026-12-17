"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import * as tus from "tus-js-client";

const input = { width: "100%", background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: 12, fontSize: 16 };
const big = { padding: "14px 16px", fontSize: 16, justifyContent: "center", textAlign: "center" as const, width: "100%", cursor: "pointer" };

async function api(body: object) {
  const res = await fetch("/api/quotes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || "That didn't work. Try again.");
  return d;
}
const message = (name: string, id: string) => `Hey ${name}, here's your quote: https://hublinkpro.com/quote/${id}`;

async function sendVideo(id: string, file: File, onPct: (n: number) => void) {
  const d = await api({ action: "video-start", id });
  await new Promise<void>((yes, bad) => {
    new tus.Upload(file, {
      endpoint: "https://video.bunnycdn.com/tusupload",
      retryDelays: [0, 2000, 5000, 10000, 20000],
      headers: { AuthorizationSignature: d.signature, AuthorizationExpire: String(d.expire), VideoId: d.guid, LibraryId: String(d.libraryId) },
      metadata: { filetype: file.type || "video/mp4" },
      onProgress: (sent, total) => onPct(Math.min(99, Math.round((sent / total) * 100))),
      onSuccess: () => yes(),
      onError: () => bad(new Error("The video upload stopped. Check your signal and try again.")),
    }).start();
  });
  for (let tries = 0; ; tries++) {
    try { return await api({ action: "video-done", id, guid: d.guid }); }
    catch (x) { if (tries >= 4) throw x; await new Promise((r) => setTimeout(r, 3000)); }
  }
}

export function NewQuote({ channels }: { channels: { id: number; name: string }[] }) {
  const router = useRouter();
  const [ch, setCh] = useState(channels[0].id);
  const [name, setName] = useState("");
  const [what, setWhat] = useState("");
  const [amount, setAmount] = useState("");
  const [take, setTake] = useState<{ file: File; url: string } | null>(null);
  const [id, setId] = useState("");
  const [ready, setReady] = useState(false);
  const [withVideo, setWithVideo] = useState(false);
  const [busy, setBusy] = useState("");
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { const url = take?.url; return () => { if (url) URL.revokeObjectURL(url); }; }, [take]);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErr("");
    const url = URL.createObjectURL(file);
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.onloadedmetadata = () => {
      if (probe.duration > 185) { URL.revokeObjectURL(url); return setErr("Keep it under 3 minutes. 20 seconds is plenty."); }
      setTake({ file, url });
    };
    probe.onerror = () => { URL.revokeObjectURL(url); setErr("That file doesn't look like a video."); };
    probe.src = url;
  }

  async function make(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setBusy("One second…");
    let qid = id;
    try {
      // If the video failed last time the quote already exists, so only the video is retried.
      if (!qid) { qid = (await api({ action: "create", channelId: ch, name, what, amount })).id as string; setId(qid); }
      if (take) { await sendVideo(qid, take.file, (n) => setBusy(`Sending your video… ${n}%`)); setWithVideo(true); }
      setReady(true); router.refresh();
    } catch (x) { setErr(x instanceof Error ? x.message : "That didn't work. Try again."); }
    setBusy("");
  }
  async function copy() {
    try { await navigator.clipboard.writeText(message(name.trim(), id)); setCopied(true); } catch { setErr("Press and hold the message to copy it."); }
  }
  if (ready) return (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="note ok" style={{ margin: 0 }}><b>It&apos;s ready to send.</b> We&apos;ll email you when they answer.{withVideo ? " Your video takes a minute to get ready on their end." : ""}</div>
      <p style={{ ...input, margin: 0, fontSize: 15, lineHeight: 1.45, overflowWrap: "anywhere" }}>{message(name.trim(), id)}</p>
      <a className="btn-primary" style={big} href={`sms:?&body=${encodeURIComponent(message(name.trim(), id))}`}>Text it to {name.trim()}</a>
      <button type="button" className="btn-ghost" style={big} onClick={copy}>{copied ? "Copied" : "Copy it"}</button>
      <button type="button" className="btn-ghost" style={big} onClick={() => { setId(""); setReady(false); setWithVideo(false); setName(""); setWhat(""); setAmount(""); setTake(null); setCopied(false); setErr(""); }}>Make another quote</button>
      {err && <p className="note" role="alert">{err}</p>}
    </div>
  );
  const locked = !!id;
  return (
    <form onSubmit={make} style={{ display: "grid", gap: 12 }}>
      {channels.length > 1 && <label className="field"><span>Which Channel?</span><select style={input} disabled={locked} value={ch} onChange={(e) => setCh(Number(e.target.value))}>{channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      <label className="field"><span>Who&apos;s it for?</span><input style={input} required disabled={locked} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Jim" /></label>
      <label className="field"><span>What&apos;s the job?</span><textarea style={input} required disabled={locked} rows={3} maxLength={600} value={what} onChange={(e) => setWhat(e.target.value)} placeholder="New gearbox on the bush hog, parts and labor" /></label>
      <label className="field"><span>How much?</span><input style={input} required disabled={locked} inputMode="decimal" maxLength={14} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1450" /></label>
      {take ? <>
        <video key={take.url} src={take.url} controls playsInline style={{ width: "100%", maxHeight: "45vh", background: "#000", borderRadius: 14 }} />
        {!busy && <button type="button" className="btn-ghost" style={big} onClick={() => setTake(null)}>Take the video off</button>}
      </> : <>
        <label className="btn-ghost" style={big}>🎥 Add a video (optional)
          <input type="file" accept="video/*" capture="user" hidden onChange={pick} />
        </label>
        <label style={{ textAlign: "center", fontSize: 14, color: "var(--color-muted)", textDecoration: "underline", cursor: "pointer" }}>or use one I already took
          <input type="file" accept="video/*" hidden onChange={pick} />
        </label>
      </>}
      <button type="submit" className="btn-primary" style={big} disabled={!!busy}>{busy || "💵 Make my quote"}</button>
      {err && <p className="note" role="alert">{err}</p>}
    </form>
  );
}

export function Item({ id, name, what, price, answer, opens, questions }: { id: string; name: string; what: string; price: string; answer: "yes" | "no" | null; opens: number; questions: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState("");
  async function del() {
    if (!sure) return setSure(true);
    setErr(""); setBusy(true);
    try { await api({ action: "delete", id }); router.refresh(); }
    catch (x) { setErr(x instanceof Error ? x.message : "That didn't work. Try again."); }
    setBusy(false); setSure(false);
  }
  const [label, color] = answer === "yes" ? ["✓ Said yes", "#86efac"] : answer === "no" ? ["Not right now", "var(--color-muted)"]
    : questions ? ["Has a question. Check your email", "var(--color-brand2)"]
    : opens ? [`Opened ${opens === 1 ? "once" : `${opens} times`}, no answer yet`, "var(--color-brand2)"] : ["Not opened yet", "var(--color-muted)"];
  return (
    <div style={{ display: "grid", gap: 10, padding: 14, border: "1px solid var(--color-line)", borderRadius: 16, background: "var(--color-card)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><b>{name}</b><b>{price}</b></div>
      <p style={{ margin: 0, fontSize: 14, color: "var(--color-mist)", overflowWrap: "anywhere" }}>{what}</p>
      <span style={{ fontSize: 14, fontWeight: 600, color }}>{label}</span>
      {answer === "yes"
        ? <a className="btn-primary" style={big} href={`/dashboard/job-photos?title=${encodeURIComponent(what.slice(0, 80))}`}>📸 Job&apos;s done? Add the after picture</a>
        : <a className="btn-ghost" style={big} href={`sms:?&body=${encodeURIComponent(message(name, id))}`}>Text it again</a>}
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <a href={`/quote/${id}`} style={{ padding: 8, fontSize: 14, color: "var(--color-muted)" }}>See what they see</a>
        <button type="button" disabled={busy} onClick={del} style={{ background: "none", border: 0, color: "#e0736c", padding: 8, cursor: "pointer" }}>{sure ? "Tap again to delete" : "Delete"}</button>
      </div>
      {err && <p className="note" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
