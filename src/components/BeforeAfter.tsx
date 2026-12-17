"use client";
import { useState } from "react";

// One finished job. With a before photo it's a slider you drag; without one it's just the photo.
export default function BeforeAfter({ id, before, title }: { id: string; before: boolean; title: string }) {
  const [x, setX] = useState(50);
  const img = { position: "absolute" as const, inset: 0, width: "100%", height: "100%", objectFit: "cover" as const };
  const tag = { position: "absolute" as const, top: 10, padding: "4px 10px", borderRadius: 999, background: "rgba(6,16,33,.75)", color: "#fff", fontSize: 12, fontWeight: 600, pointerEvents: "none" as const };
  return (
    <figure style={{ margin: 0 }}>
      <div style={{ position: "relative", width: "100%", aspectRatio: "4 / 5", borderRadius: 16, overflow: "hidden", border: "1px solid var(--color-line)", background: "var(--color-card)" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/job/${id}/img/after`} alt={title ? `${title}, after` : "Finished job"} loading="lazy" style={img} />
        {before && <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/job/${id}/img/before`} alt={title ? `${title}, before` : "Before the job"} loading="lazy" style={{ ...img, clipPath: `inset(0 ${100 - x}% 0 0)` }} />
          <span aria-hidden style={{ position: "absolute", top: 0, bottom: 0, left: `${x}%`, width: 3, marginLeft: -1.5, background: "#fff", pointerEvents: "none" }}>
            <span style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", width: 42, height: 42, borderRadius: "50%", background: "linear-gradient(90deg, var(--color-brand), var(--color-brand2))", display: "grid", placeItems: "center", color: "#fff", fontSize: 16 }}>↔</span>
          </span>
          {x > 22 && <span style={{ ...tag, left: 10 }}>Before</span>}
          {x < 78 && <span style={{ ...tag, right: 10 }}>After</span>}
          <input type="range" min={0} max={100} value={x} onChange={(e) => setX(Number(e.target.value))} aria-label="Slide between before and after" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", margin: 0, opacity: 0, cursor: "ew-resize", touchAction: "pan-y" }} />
        </>}
      </div>
      {title && <figcaption style={{ marginTop: 6, fontSize: 14, color: "var(--color-mist)" }}>{title}</figcaption>}
    </figure>
  );
}
