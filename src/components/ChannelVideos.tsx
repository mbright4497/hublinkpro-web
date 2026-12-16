"use client";
import { useState } from "react";

// Videos the owner chose to show on their Channel. Plays in place and doesn't count as a "watched" alert.
export default function ChannelVideos({ ids, libraryId, name }: { ids: string[]; libraryId: string; name: string }) {
  const [playing, setPlaying] = useState<string | null>(null);
  if (!ids.length) return null;
  return (
    <>
      <h2 style={{ fontSize: 20, marginTop: 8 }}>Videos</h2>
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", marginBottom: 28 }}>
        {ids.map((id) => {
          const box = { position: "relative" as const, aspectRatio: "9 / 16", borderRadius: 16, overflow: "hidden", border: "1px solid var(--color-line)", background: "#0b1324" };
          return playing === id ? (
            <div key={id} style={box}>
              <iframe src={`https://iframe.mediadelivery.net/embed/${libraryId}/${id}?autoplay=true&playsinline=true`} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} title={`Video from ${name}`} />
            </div>
          ) : (
            <button key={id} type="button" aria-label={`Play a video from ${name}`} onClick={() => setPlaying(id)} style={{ ...box, display: "grid", placeItems: "center", cursor: "pointer", padding: 0, background: `url(/v/${id}/poster.jpg?clean) center / cover no-repeat, #0b1324` }}>
              <span aria-hidden style={{ width: 58, height: 58, borderRadius: "50%", background: "linear-gradient(100deg,#c8623b,#f09a52)", display: "grid", placeItems: "center" }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z" /></svg>
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
