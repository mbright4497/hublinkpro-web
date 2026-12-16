import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import VideoLogo from "@/components/VideoLogo";
import { getVideo, libraryId, parseTitle } from "@/lib/bunny";
import { SUPABASE_URL, SUPABASE_KEY } from "@/lib/supabase/env";
import Player from "./Player";
import Reply from "./Reply";
import { getExtras } from "@/lib/video-extras";

export const dynamic = "force-dynamic";

type Ch = { name: string; slug: string; logo_url: string | null; phone: string | null };

async function load(id: string) {
  const v = await getVideo(id);
  const t = v && parseTitle(v.title);
  if (!v || !t) return null;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/channels?id=eq.${t.channelId}&status=eq.live&select=name,slug,logo_url,phone`, { headers: { apikey: SUPABASE_KEY }, cache: "no-store" });
  const ch = res.ok ? ((await res.json()) as Ch[])[0] : undefined;
  return ch ? { v, t, ch } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const d = await load((await params).id);
  if (!d) return { title: "HubLinkPro", robots: { index: false } };
  const first = d.t.to.split(/ at |,|\s/)[0];
  const title = first ? `${first}, I made you a video` : "I made you a video";
  const description = `Tap to watch. From ${d.ch.name}`;
  return { title, description, robots: { index: false }, openGraph: { title, description, images: [{ url: `https://hublinkpro.com/v/${d.v.guid}/poster.jpg?card`, width: 1200, height: 900 }] } };
}

export default async function VideoMessage({ params }: { params: Promise<{ id: string }> }) {
  const d = await load((await params).id);
  if (!d || d.v.status >= 5) notFound();
  const { ch, t, v } = d;
  const extras = await getExtras(v.guid);
  const first = t.to.split(/ at |,/)[0].trim();
  const phone = ch.phone?.replace(/[^\d+]/g, "");
  const card = { background: "#101b30", border: "1px solid #21314f", borderRadius: 18, padding: 15, marginTop: 14 };
  const label = { fontSize: 11, letterSpacing: ".12em", color: "#f09a52", fontWeight: 700, marginBottom: 8, textTransform: "uppercase" as const };
  const action = { flex: 1, justifyContent: "center", textAlign: "center" as const, padding: "13px 8px" };
  return (
    <main style={{ maxWidth: 460, margin: "0 auto", padding: "16px 16px 48px", color: "#fff" }}>
      <Player id={v.guid} libraryId={libraryId()} ready={v.status === 3 || v.status === 4} name={ch.name} logo={ch.logo_url} />
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 16 }}>
        {ch.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={ch.logo_url} alt="" width={68} height={68} style={{ borderRadius: 18, objectFit: "contain", background: "#fff", flexShrink: 0 }} />
        )}
        <div>
          <h1 style={{ fontSize: 21, fontWeight: 700, margin: 0, lineHeight: 1.25 }}>{first ? `${first}, this is for you` : "This is for you"}</h1>
          <div style={{ color: "#9fb0ca", fontSize: 14 }}>from {ch.name}</div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
        {phone && <a className="btn-primary" style={action} href={`tel:${phone}`}>Call</a>}
        {phone && <a className="btn-ghost" style={action} href={`sms:${phone}`}>Text</a>}
        <Link className="btn-ghost" style={action} href={`/channel/${ch.slug}`}>See our work</Link>
      </div>
      {extras.note && (
        <div style={card}>
          <div style={label}>A note from {ch.name}</div>
          <div style={{ fontSize: 15, lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{extras.note}</div>
        </div>
      )}
      {extras.files.length > 0 && (
        <div style={card}>
          <div style={label}>For you</div>
          {extras.files.map((f) => (
            <a key={f.name} href={`/v/${v.guid}/file/${encodeURIComponent(f.name)}`} target="_blank" rel="nofollow noopener" style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", color: "#fff" }}>
              <span aria-hidden style={{ width: 40, height: 40, borderRadius: 11, background: "#1b2a48", display: "grid", placeItems: "center", flexShrink: 0 }}>{/\.(jpe?g|png)$/i.test(f.name) ? "📷" : "📄"}</span>
              <span style={{ fontSize: 14, fontWeight: 600, overflowWrap: "anywhere", minWidth: 0 }}>{f.name}</span>
              <span style={{ marginLeft: "auto", color: "#f09a52", fontSize: 13, fontWeight: 600 }}>Open</span>
            </a>
          ))}
        </div>
      )}
      <div style={card}>
        <div style={label}>Write back</div>
        <Reply id={v.guid} name={ch.name} />
      </div>
      <p style={{ display: "grid", justifyItems: "center", gap: 9, marginTop: 34 }}>
        <span style={{ fontSize: 10, letterSpacing: ".2em", color: "#7f8ea6", fontWeight: 600 }}>SENT WITH</span>
        <Link href="/"><VideoLogo size={32} /></Link>
      </p>
    </main>
  );
}
