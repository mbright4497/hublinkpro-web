"use client";
import { useEffect, useState } from "react";

type Data = { note: string; privateNote: string; files: { name: string }[]; replies: { text: string; at: string }[] };
const box = { width: "100%", background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 10, padding: 12, fontSize: 16 } as const;

// Note, paperwork, private note and replies for one video the sender owns.
export default function Extras({ id }: { id: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(keepText = false) {
    const res = await fetch(`/api/video-messages/extras?id=${id}`, { cache: "no-store" });
    if (!res.ok) return setMsg("Couldn't load notes and paperwork. Refresh the page.");
    const fresh = (await res.json()) as Data;
    setD((old) => (keepText && old ? { ...fresh, note: old.note, privateNote: old.privateNote } : fresh));
  }
  useEffect(() => { void load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function post(body: object) {
    const res = await fetch("/api/video-messages/extras", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || "That didn't save. Try again.");
    return out as { url?: string };
  }

  async function run(fn: () => Promise<void>, done: string) {
    setBusy(true); setMsg("");
    try { await fn(); setMsg(done); } catch (e) { setMsg(e instanceof Error ? e.message : "That didn't work. Try again."); }
    setBusy(false);
  }

  function attach(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 15 * 1024 * 1024) return setMsg("That file is over 15 MB.");
    void run(async () => {
      const { url } = await post({ action: "upload", name: f.name });
      const put = await fetch(url!, { method: "PUT", headers: { "Content-Type": f.type || "application/octet-stream" }, body: f });
      if (!put.ok) throw new Error("The upload didn't finish. Try again.");
      await load(true);
    }, "Attached.");
  }

  if (!d) return msg ? <p className="note">{msg}</p> : null;
  return (
    <div style={{ display: "grid", gap: 12, marginTop: 20 }}>
      {d.replies.length > 0 && (
        <>
          <b>They wrote back</b>
          {d.replies.map((r, i) => <div key={i} style={{ ...box, whiteSpace: "pre-wrap" }}>{r.text}</div>)}
        </>
      )}
      <b>Note to them</b>
      <textarea autoComplete="off" style={box} rows={3} maxLength={2000} placeholder="Here's that estimate we talked about." value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} />
      <button type="button" className="btn-ghost" disabled={busy} onClick={() => run(async () => { await post({ action: "note", text: d.note }); }, "Note saved. They'll see it on the video page.")}>Save note</button>
      <b>Paperwork</b>
      {d.files.map((f) => (
        <div key={f.name} style={{ ...box, display: "flex", justifyContent: "space-between", gap: 10 }}>
          <span style={{ overflowWrap: "anywhere" }}>📄 {f.name}</span>
          <button type="button" disabled={busy} style={{ background: "none", border: 0, color: "#f09a52", cursor: "pointer" }} onClick={() => run(async () => { await post({ action: "remove", name: f.name }); await load(true); }, "Removed.")}>Remove</button>
        </div>
      ))}
      <label className="btn-ghost" style={{ textAlign: "center", cursor: "pointer" }}>
        Attach a file
        <input type="file" hidden disabled={busy} accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={attach} />
      </label>
      <p style={{ margin: 0, fontSize: 13, opacity: 0.7 }}>Anyone with the video link can open these. Nothing with a Social or bank info on it.</p>
      <b>Private note <span style={{ fontWeight: 400, opacity: 0.7 }}>(only you see this)</span></b>
      <textarea autoComplete="off" style={box} rows={2} maxLength={2000} placeholder="Call her Friday." value={d.privateNote} onChange={(e) => setD({ ...d, privateNote: e.target.value })} />
      <button type="button" className="btn-ghost" disabled={busy} onClick={() => run(async () => { await post({ action: "private", text: d.privateNote }); }, "Private note saved.")}>Save private note</button>
      {msg && <p className="note">{msg}</p>}
    </div>
  );
}
