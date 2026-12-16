import Link from "next/link";
import VideoLogo from "@/components/VideoLogo";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { bunnyReady } from "@/lib/bunny";
import Recorder from "./Recorder";

export const dynamic = "force-dynamic";
export const metadata = { title: "HubLink Video | HubLinkPro", robots: { index: false } };

// Private beta: admin only until Matt opens it to members.
// This screen is only about the video being made. Past videos live at /dashboard/video/sent.
export default async function VideoMessagesPage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (user.email !== ADMIN_EMAIL) notFound();
  const { data: ch } = await supabase.from("channels").select("id").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  if (!ch) redirect("/dashboard");
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 60px", color: "#fff" }}>
      <p style={{ margin: "0 0 8px", display: "flex", justifyContent: "space-between" }}>
        <Link href="/dashboard">← Dashboard</Link>
        <Link href="/dashboard/show">Jobs people sent me</Link>
        <Link href="/dashboard/video/sent">My videos</Link>
      </p>
      <h1 style={{ margin: "16px 0 14px" }}><VideoLogo size={58} /></h1>
      <p className="lead" style={{ fontSize: 14, margin: "0 0 20px" }}>Record it, text it, and we&apos;ll email you when they watch. Up to 3 minutes.</p>
      {bunnyReady() ? <Recorder /> : <p className="note">Video isn&apos;t set up on this deployment.</p>}
    </main>
  );
}
