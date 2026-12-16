"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as tus from "tus-js-client";
import Extras from "./Extras";

const MAX = 180;
type Phase = "idle" | "live" | "recording" | "review" | "working";

export default function Recorder() {
  const router = useRouter();
  const [to, setTo] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [secs, setSecs] = useState(0);
  const [link, setLink] = useState("");
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");
  const [gif, setGif] = useState<File | null>(null);
  const [gifWait, setGifWait] = useState(true);
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [prep, setPrep] = useState<"done" | "saving" | "failed">("done");

  function addFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    setErr("");
    if (picked.some((f) => f.size > 15 * 1024 * 1024)) return setErr("That file is over 15 MB.");
    const next = [...files.filter((f) => !picked.some((p) => p.name === f.name)), ...picked];
    if (next.length > 5) return setErr("You can attach up to 5 files.");
    setFiles(next);
  }

  // The message and paperwork are typed before recording, and saved to the video as soon as it has an id.
  async function saveExtras(id: string) {
    const text = note.trim();
    if (!text && !files.length) return;
    setPrep("saving");
    const post = async (body: object) => {
      const res = await fetch("/api/video-messages/extras", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) });
      const out = (await res.json().catch(() => ({}))) as { url?: string };
      if (!res.ok) throw new Error();
      return out;
    };
    try {
      if (text) await post({ action: "note", text });
      for (const f of files) {
        const { url } = await post({ action: "upload", name: f.name });
        const put = await fetch(url!, { method: "PUT", headers: { "Content-Type": f.type || "application/octet-stream" }, body: f });
        if (!put.ok) throw new Error();
      }
      setPrep("done");
    } catch {
      setPrep("failed");
    }
  }
  // "Send a video back" from HubLink Show arrives with the person's name already known.
  useEffect(() => { const q = new URLSearchParams(location.search).get("to"); if (q) setTo(q.slice(0, 40)); }, []);
  const view = useRef<HTMLVideoElement>(null);
  // A finished take waits here until they watch it and pick Use it. Nothing uploads before that.
  const [take, setTake] = useState<{ file: Blob; url: string; recorded: boolean } | null>(null);
  const review = (file: Blob, recorded: boolean) => { setErr(""); setTake({ file, url: URL.createObjectURL(file), recorded }); setPhase("review"); };
  useEffect(() => { const url = take?.url; return () => { if (url) URL.revokeObjectURL(url); }; }, [take]);
  function useTake() {
    if (!take) return;
    if (!named) return needName();
    const f = take.file;
    setTake(null); void send(f);
  }
  function redo() {
    const again = take?.recorded;
    setTake(null); setSecs(0); setPhase("idle");
    if (again) void openCamera();
  }
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const upload = useRef<tus.Upload | null>(null);

  const stopCamera = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  useEffect(() => () => stopCamera(), []);
  // Coming back to the page with the Back button restores it from memory, old name and all.
  useEffect(() => {
    const fresh = (e: PageTransitionEvent) => { if (e.persisted) location.reload(); };
    window.addEventListener("pageshow", fresh);
    return () => window.removeEventListener("pageshow", fresh);
  }, []);
  useEffect(() => {
    if (phase !== "recording") return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);
  useEffect(() => { if (secs >= MAX && rec.current?.state === "recording") rec.current.stop(); }, [secs]);
  useEffect(() => {
    if (pct === null || pct >= 100) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pct]);

  // Once the upload lands, wait for the moving preview (Bunny takes a little while to make it).
  useEffect(() => {
    if (pct !== 100 || !link) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const began = Date.now();
    const poll = async () => {
      try {
        const res = await fetch(`${link}/preview.gif`);
        if (res.ok) {
          const blob = await res.blob();
          if (!stop) { setGif(new File([blob], "video.gif", { type: "image/gif" })); setGifWait(false); }
          return;
        }
      } catch {}
      if (stop) return;
      if (Date.now() - began > 600_000) return setGifWait(false);
      timer = setTimeout(poll, 4000);
    };
    void poll();
    return () => { stop = true; clearTimeout(timer); };
  }, [pct, link]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const t = document.createElement("textarea");
      t.value = link; document.body.appendChild(t); t.select();
      const ok = document.execCommand("copy"); t.remove();
      if (!ok) return setErr("Couldn't copy. Press and hold the link to copy it.");
    }
    setCopied("link");
  }

  async function copyForEmail() {
    const html = `<a href="${link}"><img src="${link}/preview.gif" width="280" alt="Play my video" style="border-radius:12px;display:block"></a><p><a href="${link}">Watch my video</a></p>`;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([link], { type: "text/plain" }) })]);
      setCopied("email");
    } catch {
      setErr("This browser won't copy pictures. Use Copy link instead.");
    }
  }

  async function send(file: Blob) {
    setGif(null); setGifWait(true); setCopied("");
    setErr(""); setPhase("working"); setPct(0); setLink("");
    try {
      const res = await fetch("/api/video-messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Something went wrong. Try again.");
      void saveExtras(d.guid);
      setLink(`${location.origin}/v/${d.guid}`);
      upload.current = new tus.Upload(file, {
        endpoint: "https://video.bunnycdn.com/tusupload",
        retryDelays: [0, 2000, 5000, 10000, 20000, 60000, 60000],
        headers: { AuthorizationSignature: d.signature, AuthorizationExpire: String(d.expire), VideoId: d.guid, LibraryId: String(d.libraryId) },
        metadata: { filetype: file.type || "video/mp4" },
        onProgress: (sent, total) => setPct(Math.min(99, Math.round((sent / total) * 100))),
        onSuccess: () => setPct(100),
        onError: () => setErr("The upload stopped. Check your signal and tap Try again."),
      });
      upload.current.start();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong. Try again.");
      setPhase("idle"); setPct(null);
    }
  }

  async function openCamera() {
    setErr("");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } } });
      setPhase("live");
      requestAnimationFrame(() => { if (view.current) { view.current.srcObject = stream.current; void view.current.play(); } });
    } catch {
      setErr("Couldn't open the camera. Allow camera and microphone, or pick a video from your phone.");
    }
  }

  function start() {
    if (!stream.current) return;
    const type = ["video/mp4", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream.current, { mimeType: type, videoBitsPerSecond: 2_500_000 });
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => { stopCamera(); review(new Blob(chunks, { type: r.mimeType }), true); };
    rec.current = r;
    setSecs(0); r.start(1000); setPhase("recording");
  }

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const probe = document.createElement("video");
    const url = URL.createObjectURL(f);
    probe.preload = "metadata";
    probe.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      if (probe.duration > MAX + 5) return setErr("Keep it under 3 minutes.");
      stopCamera(); review(f, false);
    };
    probe.onerror = () => { URL.revokeObjectURL(url); setErr("That file doesn't look like a video."); };
    probe.src = url;
  }

  const named = to.trim().length > 0;
  const needName = () => setErr("Type who it's for first, so we can tell you when they watch it.");
  const msg = `${named ? `Hey ${to.trim().split(/ at |,/)[0]}, ` : ""}I made you a quick video: ${link}`;
  const big = { padding: "14px 18px", fontSize: 17, textAlign: "center" as const, justifyContent: "center" };

  if (phase === "working")
    return (
      <div style={{ display: "grid", gap: 12 }}>
        {link ? <>
          <p style={{ margin: 0 }}>{gif ? "Your video is ready. Send it." : "Your video is made."}</p>
          {pct === 100 && gifWait && <p className="lead" style={{ fontSize: 14, margin: 0 }}>Processing your video. This can take a few minutes. Keep this page open and Text it will light up when it&apos;s ready to play.</p>}
          {gif && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`${link}/preview.gif`} alt="Your video preview" style={{ width: 200, borderRadius: 14, justifySelf: "center" }} />
          )}
          {/* Link alone: the phone turns it into a tappable picture card and hides the address. */}
          {prep === "failed" && <p className="note" role="alert">Your message or attachment didn&apos;t save. Check it under &quot;Add a note or paperwork&quot; before you send this.</p>}
          {pct === 100 && (gif || !gifWait) && prep !== "saving"
            ? <a className="btn-primary" style={big} href={`sms:?&body=${encodeURIComponent(link)}`}>Text it</a>
            : <span className="btn-primary" style={{ ...big, opacity: 0.5 }} aria-disabled>Text it (waiting on your video…)</span>}
          {gif && <button type="button" className="btn-ghost" style={big} onClick={copyForEmail}>{copied === "email" ? "Copied. Paste it into your email." : "Copy for email, with the moving preview"}</button>}
          <a className="btn-ghost" style={big} href={`mailto:?subject=${encodeURIComponent("I made you a quick video")}&body=${encodeURIComponent(msg)}`}>Email it</a>
          <button type="button" className="btn-ghost" style={big} onClick={copyLink}>{copied === "link" ? "Copied" : "Copy link"}</button>
          <input readOnly value={link} aria-label="Video link" onFocus={(e) => e.target.select()} style={{ width: "100%", background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: 10, fontSize: 14 }} />
          <p className="lead" style={{ fontSize: 14, margin: 0 }}>{pct === 100 ? "Uploaded." : `Uploading ${pct ?? 0}%. Keep this page open until it says Uploaded.`}</p>
        </> : <p>Getting your link…</p>}
        {err && <><p className="note">{err}</p>{pct !== 100 && <button type="button" className="btn-primary" onClick={() => { setErr(""); upload.current?.start(); }}>Try again</button>}</>}
        {link && prep === "saving" && <p className="lead" style={{ fontSize: 14, margin: 0 }}>Adding your message and paperwork…</p>}
        {link && prep !== "saving" && <details style={{ border: "1px solid var(--color-line)", borderRadius: 10, padding: 12 }}>
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>Add a note or paperwork</summary>
          <Extras id={link.split("/v/")[1]} />
        </details>}
        {pct === 100 && <button type="button" className="btn-ghost" style={big} onClick={() => { setPhase("idle"); setTo(""); setLink(""); setPct(null); setCopied(""); setGif(null); setGifWait(true); setSecs(0); setErr(""); setNote(""); setFiles([]); setPrep("done"); router.refresh(); }}>Make another</button>}
      </div>
    );

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {phase !== "recording" && (
        <label className="field">
          <span>Who&apos;s it for? We&apos;ll tell you when they watch it.</span>
          <input name="hublink-video-recipient" autoComplete="off" value={to} onChange={(e) => { setTo(e.target.value); setErr(""); }} maxLength={40} placeholder="Sarah, or Joe at Bristol Fence" style={{ width: "100%", background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: "12px", fontSize: 16 }} />
        </label>
      )}
      {phase === "idle" && <>
        <label className="field">
          <span>Message to them <small style={{ opacity: 0.65 }}>(optional)</small></span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={3} autoComplete="off" placeholder="Here's that estimate we talked about." style={{ width: "100%", background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: "12px", fontSize: 16 }} />
        </label>
        {files.map((f) => (
          <div key={f.name} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, border: "1px solid var(--color-line)", borderRadius: 10, padding: "10px 12px", fontSize: 14 }}>
            <span style={{ overflowWrap: "anywhere", minWidth: 0 }}>📄 {f.name}</span>
            <button type="button" style={{ background: "none", border: 0, color: "#f09a52", cursor: "pointer" }} onClick={() => setFiles(files.filter((x) => x !== f))}>Remove</button>
          </div>
        ))}
        <label style={{ display: "block", textAlign: "center", border: "1px dashed #33476e", borderRadius: 11, padding: 13, fontSize: 15, fontWeight: 600, color: "#f09a52", cursor: "pointer", marginBottom: 6 }}>
          📎 Attach paperwork or a photo
          <input type="file" hidden multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={addFiles} />
        </label>
      </>}
      {phase === "review" && take && <>
        <video key={take.url} src={take.url} controls playsInline style={{ width: "100%", maxHeight: "55vh", background: "#000", borderRadius: 14 }} />
        <button type="button" className="btn-primary" style={big} onClick={useTake}>Use it</button>
        <button type="button" className="btn-ghost" style={big} onClick={redo}>{take.recorded ? "Do it over" : "Pick a different one"}</button>
      </>}
      {(phase === "live" || phase === "recording") && (
        <video ref={view} muted playsInline style={{ width: "100%", maxHeight: "55vh", background: "#000", borderRadius: 14, objectFit: "cover", transform: "scaleX(-1)" }} />
      )}
      {phase === "idle" && <button type="button" className="btn-primary" style={big} onClick={() => (named ? openCamera() : needName())}>Record a video</button>}
      {phase === "live" && <button type="button" className="btn-primary" style={big} onClick={() => (named ? start() : needName())}>● Start recording</button>}
      {phase === "recording" && <button type="button" className="btn-primary" style={{ ...big, background: "#e0342c" }} onClick={() => rec.current?.stop()}>■ Stop · {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</button>}
      {(phase === "idle" || phase === "live") && (
        <label className="btn-ghost" style={{ ...big, cursor: "pointer" }}>
          Pick one from my phone
          <input type="file" accept="video/*" hidden onClick={(e) => { if (!named) { e.preventDefault(); needName(); } }} onChange={pick} />
        </label>
      )}
      {err && <p className="note">{err}</p>}
    </div>
  );
}
