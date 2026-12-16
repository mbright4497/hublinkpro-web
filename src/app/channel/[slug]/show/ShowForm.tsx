"use client";
import { useEffect, useState } from "react";
import * as tus from "tus-js-client";
import VideoLogo from "@/components/VideoLogo";

const MAX = 120;
const big = { padding: "16px 18px", fontSize: 17, textAlign: "center" as const, justifyContent: "center", cursor: "pointer" };
const input = { width: "100%", background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: 12, fontSize: 16 };

export default function ShowForm({ slug, name: pro, logo }: { slug: string; name: string; logo: string | null }) {
  const [step, setStep] = useState<"film" | "watch" | "you" | "sending" | "sent">("film");
  const [take, setTake] = useState<{ file: File; url: string } | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [f, setF] = useState({ name: "", phone: "", town: "", note: "", company_site: "" });
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState("");
  useEffect(() => { const url = take?.url; return () => { if (url) URL.revokeObjectURL(url); }; }, [take]);
  useEffect(() => {
    if (step !== "sending") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [step]);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErr("");
    const url = URL.createObjectURL(file);
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.onloadedmetadata = () => {
      if (probe.duration > MAX + 5) { URL.revokeObjectURL(url); return setErr("Keep it under 2 minutes."); }
      setTake({ file, url }); setStep("watch");
    };
    probe.onerror = () => { URL.revokeObjectURL(url); setErr("That file doesn't look like a video."); };
    probe.src = url;
  }

  function addPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    setErr("");
    if (picked.some((p) => p.size > 15 * 1024 * 1024)) return setErr("That photo is over 15 MB.");
    if (photos.length + picked.length > 5) return setErr("You can add up to 5 photos.");
    setPhotos([...photos, ...picked]);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!take) return setStep("film");
    setErr(""); setStep("sending"); setPct(0);
    const api = async (body: object) => {
      const res = await fetch("/api/show", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "That didn't work. Try again.");
      return d;
    };
    try {
      // Every photo gets a plain unique name, since phones call them all "image.jpg".
      const names = photos.map((p, i) => `photo-${i + 1}.${p.type === "image/png" ? "png" : "jpg"}`);
      const d = await api({ action: "start", slug, ...f, photos: names });
      await new Promise<void>((ok, bad) => {
        new tus.Upload(take.file, {
          endpoint: "https://video.bunnycdn.com/tusupload",
          retryDelays: [0, 2000, 5000, 10000, 20000],
          headers: { AuthorizationSignature: d.signature, AuthorizationExpire: String(d.expire), VideoId: d.guid, LibraryId: String(d.libraryId) },
          metadata: { filetype: take.file.type || "video/mp4" },
          onProgress: (sent, total) => setPct(Math.min(99, Math.round((sent / total) * 100))),
          onSuccess: () => ok(),
          onError: () => bad(new Error("The upload stopped. Check your signal and hit Send again.")),
        }).start();
      });
      await Promise.all(photos.map((p, i) => d.uploads[i] && fetch(d.uploads[i], { method: "PUT", headers: { "Content-Type": p.type || "image/jpeg" }, body: p }).catch(() => null)));
      for (let tries = 0; ; tries++) {
        try { await api({ action: "done", guid: d.guid, token: d.token }); break; }
        catch (x) { if (tries >= 4) throw x; await new Promise((r) => setTimeout(r, 3000)); }
      }
      setStep("sent");
    } catch (x) {
      setErr(x instanceof Error ? x.message : "That didn't work. Try again.");
      setStep("you");
    }
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" width={56} height={56} style={{ borderRadius: 15, objectFit: "contain", background: "#fff", flexShrink: 0 }} />
        )}
        <div>
          <h1 style={{ fontSize: 25, margin: 0, lineHeight: 1.2 }}>Show us the job</h1>
          <div style={{ color: "#9fb0ca", fontSize: 14 }}>Goes to {pro} and nobody else</div>
        </div>
      </div>

      {step === "film" && <>
        <p className="lead" style={{ fontSize: 15, margin: 0 }}>Point your phone at it and talk, like you would if they were standing there. What&apos;s wrong, about how big, when you want it done.</p>
        <label className="btn-primary" style={big}>🎥 Film it
          <input type="file" accept="video/*" capture="environment" hidden onChange={pick} />
        </label>
        <label className="btn-ghost" style={big}>I already took the video
          <input type="file" accept="video/*" hidden onChange={pick} />
        </label>
      </>}

      {step === "watch" && take && <>
        <video key={take.url} src={take.url} controls playsInline style={{ width: "100%", maxHeight: "55vh", background: "#000", borderRadius: 14 }} />
        <button type="button" className="btn-primary" style={big} onClick={() => setStep("you")}>Use it</button>
        <button type="button" className="btn-ghost" style={big} onClick={() => { setTake(null); setStep("film"); }}>Do it over</button>
      </>}

      {step === "you" && <form onSubmit={send} style={{ display: "grid", gap: 12 }}>
        <label className="field"><span>Your name</span><input style={input} required maxLength={120} autoComplete="name" value={f.name} onChange={set("name")} /></label>
        <label className="field"><span>Your phone, so they can get back to you</span><input style={input} required type="tel" maxLength={30} autoComplete="tel" value={f.phone} onChange={set("phone")} /></label>
        <label className="field"><span>Town <small style={{ opacity: 0.65 }}>(optional)</small></span><input style={input} maxLength={80} placeholder="Johnson City" value={f.town} onChange={set("town")} /></label>
        <label className="field"><span>Anything else? <small style={{ opacity: 0.65 }}>(optional)</small></span><textarea style={input} rows={3} maxLength={2000} value={f.note} onChange={set("note")} /></label>
        <input aria-hidden tabIndex={-1} autoComplete="off" name="company_site" value={f.company_site} onChange={set("company_site")} style={{ position: "absolute", left: -9999 }} />
        {photos.map((p, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, border: "1px solid var(--color-line)", borderRadius: 10, padding: "10px 12px", fontSize: 14 }}>
            <span style={{ overflowWrap: "anywhere", minWidth: 0 }}>📷 {p.name}</span>
            <button type="button" style={{ background: "none", border: 0, color: "#f09a52", cursor: "pointer" }} onClick={() => setPhotos(photos.filter((x) => x !== p))}>Remove</button>
          </div>
        ))}
        <label style={{ display: "block", textAlign: "center", border: "1px dashed #33476e", borderRadius: 11, padding: 13, fontSize: 15, fontWeight: 600, color: "#f09a52", cursor: "pointer" }}>
          📎 Add photos (optional)
          <input type="file" hidden multiple accept="image/jpeg,image/png" onChange={addPhotos} />
        </label>
        <button type="submit" className="btn-primary" style={big}>Send it</button>
        <button type="button" className="btn-ghost" style={big} onClick={() => setStep("watch")}>Back to my video</button>
      </form>}

      {step === "sending" && <p className="lead" style={{ fontSize: 16, margin: 0 }} role="status">Sending… {pct}%. Keep this page open.</p>}

      {step === "sent" && <div className="note ok" role="status"><b>Sent.</b> {pro} has your video and will get back to you at {f.phone}.</div>}

      {err && <p className="note" role="alert">{err}</p>}

      <p style={{ display: "grid", justifyItems: "center", gap: 9, marginTop: 24 }}>
        <span style={{ fontSize: 10, letterSpacing: ".2em", color: "#7f8ea6", fontWeight: 600 }}>POWERED BY</span>
        <VideoLogo size={32} word="SHOW" />
      </p>
    </div>
  );
}
