import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getVideo, markWatched, parseTitle, watchedAt } from "@/lib/bunny";
import { ownerEmail, sendEmail } from "@/lib/notify";
import { renderEmail } from "@/lib/email-template";

// First time somebody presses play: stamp the video and email the owner once.
export async function POST(req: Request) {
  const { id } = (await req.json().catch(() => ({}))) as { id?: unknown };
  const v = await getVideo(String(id ?? ""));
  const t = v && parseTitle(v.title);
  if (!v || !t || watchedAt(v) || v.status < 3) return NextResponse.json({ ok: true });
  const db = supabaseAdmin();
  if (!db) return NextResponse.json({ ok: true });
  const { data: ch } = await db.from("channels").select("owner_id").eq("id", t.channelId).maybeSingle();
  if (!ch?.owner_id) return NextResponse.json({ ok: true });
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  if (user?.id === ch.owner_id) return NextResponse.json({ ok: true }); // owner checking their own video
  if (await markWatched(v.guid)) {
    const to = await ownerEmail(ch.owner_id);
    const who = t.to || "Somebody";
    if (to) await sendEmail({ to, subject: `${who} just watched your video`, ...renderEmail({
      preheader: "Good time to call them.",
      heading: `${who} just watched your video`,
      paragraphs: [`${who} just hit play on the video you sent.`, "Good time to call them."],
      button: { label: "See the video", url: `https://hublinkpro.com/v/${v.guid}` },
      signoff: false,
      footerNote: "HubLink Video. You get this the first time somebody plays a video you send.",
    }), log: { label: "Video watched" } });
  }
  return NextResponse.json({ ok: true });
}
