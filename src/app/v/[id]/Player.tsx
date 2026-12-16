"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function Player({ id, libraryId, ready, name }: { id: string; libraryId: string; ready: boolean; name: string }) {
  const [playing, setPlaying] = useState(false);
  const router = useRouter();
  useEffect(() => {
    if (ready) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [ready, router]);
  const box = { position: "relative" as const, width: "100%", maxWidth: 420, aspectRatio: "9 / 16", maxHeight: "68vh", margin: "0 auto", background: "#000", borderRadius: 18, overflow: "hidden" };
  if (!ready)
    return <div style={{ ...box, display: "grid", placeItems: "center", textAlign: "center", padding: 24 }}>{name}&apos;s video is almost ready. It&apos;ll show up here by itself.</div>;
  if (playing)
    return <div style={box}><iframe src={`https://iframe.mediadelivery.net/embed/${libraryId}/${id}?autoplay=true&playsinline=true`} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} title={`Video from ${name}`} /></div>;
  return (
    <button type="button" aria-label={`Play ${name}'s video`} style={{ ...box, display: "grid", placeItems: "center", border: 0, color: "#fff", cursor: "pointer", background: `#0b1324 url(/v/${id}/preview.gif) center / cover, #0b1324 url(/v/${id}/poster.jpg) center / cover` }}
      onClick={() => {
        setPlaying(true);
        void fetch("/api/video-messages/watched", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }), keepalive: true }).catch(() => {});
      }}>
      <span aria-hidden style={{ width: 84, height: 84, borderRadius: "50%", background: "linear-gradient(100deg,#c8623b,#f09a52)", display: "grid", placeItems: "center", boxShadow: "0 0 0 12px rgba(255,255,255,.14)" }}>
        <svg width="34" height="34" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z" /></svg>
      </span>
    </button>
  );
}
