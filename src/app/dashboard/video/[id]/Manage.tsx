"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function Manage({ id, saved, shown }: { id: string; saved: boolean; shown: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  async function run(action: string, ask?: string) {
    if (ask && !window.confirm(ask)) return;
    setBusy(action); setErr("");
    try {
      const res = await fetch("/api/video-messages/manage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action }) });
      if (!res.ok) { setErr(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "That didn't work. Try again."); return; }
      if (action === "delete") router.replace("/dashboard/video/sent");
      router.refresh();
    } catch { setErr("That didn't work. Check your signal and try again."); }
    finally { setBusy(""); }
  }
  const b = { display: "block", width: "100%", textAlign: "center" as const, justifyContent: "center", cursor: "pointer" };
  return (
    <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
      {!shown && (
        <button type="button" className="btn-ghost" style={b} disabled={!!busy} onClick={() => run(saved ? "unsave" : "save")}>
          {saved ? "✓ Saved (tap to unsave)" : "Save"}
        </button>
      )}
      {shown ? (
        <button type="button" className="btn-ghost" style={b} disabled={!!busy} onClick={() => run("hide")}>✓ On your page (tap to take it off)</button>
      ) : (
        <button type="button" className="btn-primary" style={b} disabled={!!busy} onClick={() => run("show", "Everybody who visits your page will be able to watch this. If you say somebody's name or anything private in it, don't post it.\n\nPut it on your page?")}>Show on my page</button>
      )}
      <button type="button" className="btn-ghost" style={{ ...b, color: "#ff8d8d" }} disabled={!!busy} onClick={() => run("delete", "Delete this video for good? The link you sent will stop working, and any paperwork and replies go with it.")}>Delete</button>
      {err && <p className="note" role="alert" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
