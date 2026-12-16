import Link from "next/link";
import VideoLogo from "@/components/VideoLogo";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { bunnyReady, listVideos, parseTitle, watchedAt, type BunnyVideo } from "@/lib/bunny";
import Recorder from "./Recorder";
import { getState } from "@/lib/video-extras";

export const dynamic = "force-dynamic";
export const metadata = { title: "HubLink Video | HubLinkPro", robots: { index: false } };

// Private beta: admin only until Matt opens it to members.
export default async function VideoMessagesPage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (user.email !== ADMIN_EMAIL) notFound();
  const { data: ch } = await supabase.from("channels").select("id").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  if (!ch) redirect("/dashboard");
  let videos: BunnyVideo[] = [];
  if (bunnyReady()) videos = await listVideos(ch.id).catch(() => []);
  const states = await Promise.all(videos.map((v) => getState(v.guid)));
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 60px", color: "#fff" }}>
      <p style={{ margin: "0 0 8px" }}><Link href="/dashboard">← Dashboard</Link></p>
      <h1 style={{ margin: "16px 0 14px" }}><VideoLogo size={58} /></h1>
      <p className="lead" style={{ fontSize: 14, margin: "0 0 20px" }}>Record it, text it, and we&apos;ll email you when they watch. Up to 3 minutes.</p>
      {bunnyReady() ? <Recorder /> : <p className="note">Video isn&apos;t set up on this deployment.</p>}
      {videos.length > 0 && (
        <>
          <h2 style={{ fontSize: 18, margin: "32px 0 10px" }}>Sent</h2>
          <div style={{ display: "grid", gap: 8 }}>
            {videos.map((v, i) => {
              const t = parseTitle(v.title);
              return (
                <Link key={v.guid} href={`/dashboard/video/${v.guid}`} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: 12, border: "1px solid var(--color-line)", borderRadius: 10 }}>
                  <span>{t?.to || states[i].to || "No name"}</span>
                  <span style={{ opacity: 0.7, fontSize: 14 }}>{states[i].shown ? "On your page" : `${states[i].saved ? "Saved · " : ""}${watchedAt(v) ? "Watched" : "Not watched yet"}`}</span>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </main>
  );
}
