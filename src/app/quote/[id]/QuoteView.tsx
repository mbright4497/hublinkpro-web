"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const big = { padding: "16px 18px", fontSize: 17, textAlign: "center" as const, justifyContent: "center", cursor: "pointer", width: "100%" };
const input = { width: "100%", background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: 12, fontSize: 16 };

type Props = { id: string; business: string; logo: string | null; name: string; what: string; price: string; guid: string | null; ready: boolean; libraryId: string; answered: "yes" | "no" | null; owner: boolean };

export default function QuoteView({ id, business, logo, name, what, price, guid, ready, libraryId, answered, owner }: Props) {
  const [answer, setAnswer] = useState(answered);
  const [step, setStep] = useState<"look" | "ask" | "asked">("look");
  const [text, setText] = useState("");
  const [reach, setReach] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const router = useRouter();
  const waiting = !!guid && !ready;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [waiting, router]);
  const api = async (body: object) => {
    const res = await fetch("/api/quotes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "That didn't work. Try again.");
  };
  // Counted from the browser, so a text-message link preview doesn't count as the customer opening it.
  useEffect(() => {
    if (owner) return;
    fetch("/api/quotes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "open", id }), keepalive: true }).catch(() => null);
  }, [id, owner]);

  async function say(a: "yes" | "no") {
    if (owner) return setErr("This is how your customer sees it. The buttons work for them.");
    setErr(""); setBusy(true);
    try { await api({ action: "answer", answer: a }); setAnswer(a); }
    catch (x) { setErr(x instanceof Error ? x.message : "That didn't work. Try again."); }
    setBusy(false);
  }
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (owner) return setErr("This is how your customer sees it. The buttons work for them.");
    setErr(""); setBusy(true);
    try { await api({ action: "question", text, reach }); setStep("asked"); setText(""); }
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
          <div style={{ color: "var(--color-brand2)", fontSize: 11, letterSpacing: ".2em", fontWeight: 800 }}>QUOTE FOR {name.toUpperCase()}</div>
          <h1 style={{ fontSize: 23, margin: "3px 0 0", lineHeight: 1.2 }}>{business}</h1>
        </div>
      </div>
      {waiting && (
        <div role="status" style={{ padding: "34px 20px", textAlign: "center", borderRadius: 16, background: "radial-gradient(circle at 50% 30%, #25375c 0%, #0b1324 70%)", border: "1px solid var(--color-line)", fontSize: 15, lineHeight: 1.45 }}>{business} made you a video. It&apos;ll show up here in a minute.</div>
      )}
      {guid && ready && (
        <div style={{ position: "relative", width: "100%", aspectRatio: "4 / 5", background: "#000", borderRadius: 16, overflow: "hidden", border: "1px solid var(--color-line)" }}>
          <iframe src={`https://iframe.mediadelivery.net/embed/${libraryId}/${guid}?playsinline=true`} allow="fullscreen; picture-in-picture" allowFullScreen style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} title={`Video from ${business}`} />
        </div>
      )}
      <div style={{ padding: 18, borderRadius: 16, background: "var(--color-card)", border: "1px solid var(--color-line)" }}>
        <p style={{ margin: 0, fontSize: 17, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{what}</p>
        <div style={{ marginTop: 14, fontSize: 40, fontWeight: 800, letterSpacing: "-.02em" }}>{price}</div>
      </div>

      {step === "ask" ? (
        <form onSubmit={ask} style={{ display: "grid", gap: 12 }}>
          <label className="field"><span>Your question</span><textarea style={input} required rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></label>
          <label className="field"><span>Phone or email, so they can get back to you</span><input style={input} required maxLength={120} value={reach} onChange={(e) => setReach(e.target.value)} /></label>
          <button type="submit" className="btn-primary" style={big} disabled={busy}>{busy ? "Sending…" : "Send my question"}</button>
          <button type="button" className="btn-ghost" style={big} onClick={() => { setErr(""); setStep("look"); }}>Back</button>
        </form>
      ) : answer === "yes" ? (
        <div className="note ok" role="status"><b>You&apos;re on.</b> We let {business} know. They&apos;ll be in touch to set it up.</div>
      ) : (
        <>
          {step === "asked" && <div className="note ok" role="status"><b>Sent.</b> Only {business} got it.</div>}
          {answer === "no" && <div className="note" role="status">No problem, we let {business} know. If you change your mind, the button still works.</div>}
          <button type="button" className="btn-primary" style={big} disabled={busy} onClick={() => say("yes")}>Let&apos;s do it</button>
          <button type="button" className="btn-ghost" style={big} disabled={busy} onClick={() => { setErr(""); setStep("ask"); }}>I have a question</button>
          {answer !== "no" && <button type="button" className="btn-ghost" style={big} disabled={busy} onClick={() => say("no")}>Not right now</button>}
          <p style={{ margin: 0, textAlign: "center", fontSize: 13, color: "var(--color-muted)" }}>This just lets {business} know. It isn&apos;t a contract and you don&apos;t pay anything here.</p>
        </>
      )}
      {err && <p className="note" role="alert">{err}</p>}
      <p style={{ textAlign: "center", marginTop: 12, fontSize: 13, color: "var(--color-muted)" }}>Sent with HubLinkPro</p>
    </div>
  );
}
