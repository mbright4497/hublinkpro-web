import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { canUseVideo } from "@/lib/video-access";
import { bunnyReady, listVideos, parseTitle, watchedAt, type BunnyVideo } from "@/lib/bunny";
import { getState } from "@/lib/video-extras";

export const dynamic = "force-dynamic";
export const metadata = { title: "My videos | HubLink Video", robots: { index: false } };

// Private beta: admin only until Matt opens it to members.
export default async function MyVideos() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!(await canUseVideo(user))) notFound();
  const { data: ch } = await supabase.from("channels").select("id").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  if (!ch) redirect("/dashboard");
  let videos: BunnyVideo[] = [];
  if (bunnyReady()) videos = await listVideos(ch.id).catch(() => []);
  const states = await Promise.all(videos.map((v) => getState(v.guid)));
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 60px", color: "#fff" }}>
      <p style={{ margin: "0 0 8px" }}><Link href="/dashboard/video">← Record a video</Link></p>
      <h1 style={{ fontSize: 26, margin: "0 0 18px" }}>My videos</h1>
      {videos.length === 0 && <p className="lead" style={{ fontSize: 14 }}>No videos yet.</p>}
      <div style={{ display: "grid", gap: 8 }}>
        {videos.map((v, i) => (
          <Link key={v.guid} href={`/dashboard/video/${v.guid}`} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: 12, border: "1px solid var(--color-line)", borderRadius: 10 }}>
            <span>{parseTitle(v.title)?.to || states[i].to || "No name"}</span>
            <span style={{ opacity: 0.7, fontSize: 14 }}>{states[i].shown ? "On your page" : `${states[i].saved ? "Saved · " : ""}${watchedAt(v) ? "Watched" : "Not watched yet"}`}</span>
          </Link>
        ))}
      </div>
    </main>
  );
}
