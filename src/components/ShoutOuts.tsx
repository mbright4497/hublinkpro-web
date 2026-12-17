"use client";
import { useState } from "react";

// Customer shout-outs the owner chose to show. No stars, no scores.
export default function ShoutOuts({ items, libraryId }: { items: { guid: string; name: string; job: string }[]; libraryId: string }) {
  const [playing, setPlaying] = useState<string | null>(null);
  if (!items.length) return null;
  return (
    <>
      <h2 style={{ fontSize: 20, marginTop: 8 }}>What customers say</h2>
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", marginBottom: 28 }}>
        {items.map((s) => {
          const box = { position: "relative" as const, width: "100%", aspectRatio: "9 / 16", borderRadius: 16, overflow: "hidden", border: "1px solid var(--color-line)", background: "var(--color-card)" };
          return (
            <figure key={s.guid} style={{ margin: 0 }}>
              {playing === s.guid ? (
                <div style={box}>
                  <iframe src={`https://iframe.mediadelivery.net/embed/${libraryId}/${s.guid}?autoplay=true&playsinline=true`} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} title={`Shout-out from ${s.name}`} />
                </div>
              ) : (
                <button type="button" aria-label={`Play ${s.name}'s shout-out`} onClick={() => setPlaying(s.guid)} style={{ ...box, display: "grid", placeItems: "center", cursor: "pointer", padding: 0, background: `url(/shout-out/p/${s.guid}) center / cover no-repeat, var(--color-card)` }}>
                  <span aria-hidden style={{ width: 58, height: 58, borderRadius: "50%", background: "linear-gradient(90deg, var(--color-brand), var(--color-brand2))", display: "grid", placeItems: "center" }}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z" /></svg>
                  </span>
                </button>
              )}
              <figcaption style={{ marginTop: 6, fontSize: 14, color: "var(--color-mist)" }}>{s.name}{s.job ? ` · ${s.job}` : ""}</figcaption>
            </figure>
          );
        })}
      </div>
    </>
  );
}
