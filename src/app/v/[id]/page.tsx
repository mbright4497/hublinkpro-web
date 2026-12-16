import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { getVideo, libraryId, parseTitle } from "@/lib/bunny";
import { SUPABASE_URL, SUPABASE_KEY } from "@/lib/supabase/env";
import Player from "./Player";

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
  const title = d.t.to ? `${d.t.to}, ${d.ch.name} sent you a video` : `${d.ch.name} sent you a video`;
  return { title, robots: { index: false }, openGraph: { title, images: [`https://hublinkpro.com/v/${d.v.guid}/poster.jpg`] } };
}

export default async function VideoMessage({ params }: { params: Promise<{ id: string }> }) {
  const d = await load((await params).id);
  if (!d || d.v.status >= 5) notFound();
  const { ch, t, v } = d;
  return (
    <main style={{ maxWidth: 460, margin: "0 auto", padding: "24px 16px 48px", color: "#fff" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        {ch.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={ch.logo_url} alt="" width={48} height={48} style={{ borderRadius: 12, objectFit: "cover" }} />
        )}
        <div>
          <div style={{ fontWeight: 700 }}>{ch.name}</div>
          <div style={{ opacity: 0.7, fontSize: 14 }}>{t.to ? `has a message for ${t.to}` : "sent you a video"}</div>
        </div>
      </div>
      <Player id={v.guid} libraryId={libraryId()} ready={v.status === 3 || v.status === 4} name={ch.name} />
      <div style={{ display: "grid", gap: 10, marginTop: 18 }}>
        {ch.phone && <a className="btn-primary" style={{ textAlign: "center" }} href={`tel:${ch.phone.replace(/[^\d+]/g, "")}`}>Call {ch.phone}</a>}
        <Link className="btn-ghost" style={{ textAlign: "center" }} href={`/channel/${ch.slug}`}>See their work and book</Link>
      </div>
      <p style={{ textAlign: "center", opacity: 0.5, fontSize: 12, marginTop: 28 }}>Sent with <Link href="/">HubLink Video</Link></p>
    </main>
  );
}
