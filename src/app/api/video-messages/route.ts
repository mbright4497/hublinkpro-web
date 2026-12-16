import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { MONTHLY_CAP, bunnyReady, createVideo, listVideos, makeTitle } from "@/lib/bunny";

// Starts a video message: makes an empty video on Bunny and hands the browser a one-video upload signature.
// Private beta: admin only until Matt opens it to members.
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) return NextResponse.json({ error: "Not available." }, { status: 403 });
  if (!bunnyReady()) return NextResponse.json({ error: "Video isn't set up on this deployment." }, { status: 503 });
  const { data: ch } = await supabase.from("channels").select("id").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  if (!ch) return NextResponse.json({ error: "Create your Channel first." }, { status: 400 });
  const body = (await req.json().catch(() => ({}))) as { to?: unknown };
  const to = String(body.to ?? "").replace(/[|\r\n]/g, " ").trim().slice(0, 40);
  try {
    const month = new Date().toISOString().slice(0, 7);
    const used = (await listVideos(ch.id)).filter((v) => v.dateUploaded?.startsWith(month)).length;
    if (used >= MONTHLY_CAP) return NextResponse.json({ error: `You've sent ${MONTHLY_CAP} videos this month.` }, { status: 429 });
    return NextResponse.json(await createVideo(makeTitle(ch.id, to)));
  } catch (e) {
    console.error("[HLP-VIDEO] create failed", String(e));
    return NextResponse.json({ error: "Couldn't reach the video service. Try again." }, { status: 502 });
  }
}
