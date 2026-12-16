import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { getVideo, libraryId } from "@/lib/bunny";
import { fileUrl, getExtras } from "@/lib/video-extras";
import { myShow } from "@/lib/show";
import Delete from "./Delete";
import { canUseVideo } from "@/lib/video-access";
import { showKind } from "@/lib/show-kinds";

export const dynamic = "force-dynamic";
export const metadata = { title: "A job for you | HubLink Show", robots: { index: false } };

export default async function ShowDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  if (!user) redirect("/login");
  const s = await myShow(id);
  if (!s) notFound();
  const [v, extras] = await Promise.all([getVideo(id), getExtras(id)]);
  const photos = (await Promise.all(extras.files.map((f) => fileUrl(id, f.name)))).filter((u): u is string => !!u);
  const canVideo = await canUseVideo(user);
  const phone = s.phone.replace(/[^\d+]/g, "");
  const ready = v?.status === 3 || v?.status === 4;
  const action = { justifyContent: "center", textAlign: "center" as const, padding: "14px 8px" };
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 60px", color: "#fff" }}>
      <p style={{ margin: "0 0 14px" }}><Link href="/dashboard/show">← Jobs people sent me</Link></p>
      {ready ? (
        <div style={{ position: "relative", width: "100%", aspectRatio: "9 / 16", maxHeight: "65vh", background: "#000", borderRadius: 18, overflow: "hidden" }}>
          <iframe src={`https://iframe.mediadelivery.net/embed/${libraryId()}/${id}?playsinline=true`} allow="fullscreen; picture-in-picture" allowFullScreen style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} title={`Video from ${s.name}`} />
        </div>
      ) : (
        <p className="note">Their video is still processing. It can take a few minutes. Refresh in a bit.</p>
      )}
      <h1 style={{ fontSize: 23, margin: "18px 0 4px" }}>{s.name}{s.town && !s.home ? ` in ${s.town}` : ""}</h1>
      {s.home && <div style={{ color: "#f09a52", fontSize: 15, fontWeight: 600, margin: "2px 0 6px" }}>Home value · {s.town}</div>}
      <div style={{ color: "#9fb0ca", fontSize: 15 }}>{s.phone}</div>
      {s.pool && <div style={{ color: "#f09a52", fontSize: 14, fontWeight: 600, marginTop: 6 }}>{s.pool.urgent ? "Urgent · " : ""}{showKind(s.pool.kind)?.label} · {s.pool.zip}</div>}
      {s.note && <p style={{ fontSize: 15, lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{s.note}</p>}
      {photos.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginTop: 14 }}>
          {photos.map((u) => (
            // eslint-disable-next-line @next/next/no-img-element
            <a key={u} href={u} target="_blank" rel="noopener"><img src={u} alt="Photo of the job" style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 10 }} /></a>
          ))}
        </div>
      )}
      <div style={{ display: "grid", gap: 10, marginTop: 20 }}>
        {/* Members without HubLink Video get Call and Text. */}
        {canVideo && <Link className="btn-primary" style={action} href={`/dashboard/video?to=${encodeURIComponent(s.name.slice(0, 40))}`}>🎥 Send a video back</Link>}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <a className="btn-ghost" style={action} href={`tel:${phone}`}>Call</a>
          <a className="btn-ghost" style={action} href={`sms:${phone}`}>Text</a>
        </div>
        <Delete id={id} />
      </div>
    </main>
  );
}
