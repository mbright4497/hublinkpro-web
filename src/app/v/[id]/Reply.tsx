"use client";
import { useState } from "react";

export default function Reply({ id, name }: { id: string; name: string }) {
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [err, setErr] = useState("");
  async function send() {
    if (!text.trim()) return setErr("Type your message first.");
    setState("busy"); setErr("");
    try {
      const res = await fetch("/api/video-messages/reply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, text }) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || "That didn't send. Try again.");
      setState("sent");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That didn't send. Try again.");
      setState("idle");
    }
  }
  if (state === "sent") return <p style={{ margin: 0 }}>Sent. {name} will see it.</p>;
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={1000} aria-label={`Message to ${name}`} placeholder={`Got a question? Ask ${name}…`}
        style={{ width: "100%", background: "#08101f", color: "#fff", border: "1px solid #21314f", borderRadius: 12, padding: 12, fontSize: 16 }} />
      <button type="button" className="btn-primary" style={{ justifyContent: "center", textAlign: "center" }} disabled={state === "busy"} onClick={send}>{state === "busy" ? "Sending…" : "Send"}</button>
      {err && <p className="note" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
