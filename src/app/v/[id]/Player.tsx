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
    <button type="button" style={{ ...box, display: "grid", placeItems: "center", border: 0, color: "#fff", cursor: "pointer" }}
      onClick={() => {
        setPlaying(true);
        void fetch("/api/video-messages/watched", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }), keepalive: true }).catch(() => {});
      }}>
      <span style={{ fontSize: 20, fontWeight: 600 }}>▶ Play {name}&apos;s video</span>
    </button>
  );
}
