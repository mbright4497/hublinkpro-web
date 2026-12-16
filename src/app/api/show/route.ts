import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { bunnyReady } from "@/lib/bunny";
import { ownerEmail, sendEmail } from "@/lib/notify";
import { renderEmail } from "@/lib/email-template";
import { SITE_URL } from "@/lib/site";
import { ShowLimit, deleteShow, finishShow, myShow, showOn, startShow } from "@/lib/show";

const no = (error: string, status: number) => NextResponse.json({ error }, { status });
const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    if (b.action === "start") {
      if (!bunnyReady()) return no("Video isn't set up here.", 503);
      const slug = clip(b.slug, 200);
      if (!showOn(slug) || clip(b.company_site, 200)) return no("Not available.", 404);
      const who = { name: clip(b.name, 120), phone: clip(b.phone, 30), town: clip(b.town, 80), note: clip(b.note, 2000) };
      if (!who.name || who.phone.replace(/\D/g, "").length < 10) return no("Add your name and a phone number so they can reach you.", 400);
      const { data: ch } = await (await supabaseServer()).from("channels").select("id").eq("slug", slug).eq("status", "live").maybeSingle();
      if (!ch) return no("Not available.", 404);
      const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
      return NextResponse.json(await startShow(ch.id, ip, who, Array.isArray(b.photos) ? b.photos.map(String) : []));
    }
    if (b.action === "done") {
      const r = await finishShow(clip(b.guid, 60), clip(b.token, 60));
      if (!r) return no("The video didn't make it up. Try again.", 409);
      if (r.first) {
        const { data: ch } = (await supabaseAdmin()?.from("channels").select("owner_id").eq("id", r.rec.channelId).maybeSingle()) ?? { data: null };
        const to = ch?.owner_id ? await ownerEmail(ch.owner_id) : null;
        const { name, town, phone } = r.rec;
        const heading = `${name}${town ? ` in ${town}` : ""} sent you a video and wants a quote`;
        if (to) await sendEmail({ to, subject: heading.replace(/[\r\n]/g, " "), ...renderEmail({
          preheader: "They filmed the job for you.",
          heading,
          paragraphs: [`${name} filmed the job and picked you to quote it.`, `Their number is ${phone}. Watch it first, then call them or send a video back.`],
          button: { label: "Watch it", url: `${SITE_URL}/dashboard/show/${r.rec.guid}` },
          signoff: false,
          footerNote: "HubLink Show. You get this when somebody sends you a job from your Channel.",
        }), log: { channelId: r.rec.channelId, label: "HubLink Show alert to owner" } });
      }
      return NextResponse.json({ ok: true });
    }
    if (b.action === "delete") {
      const rec = await myShow(clip(b.guid, 60));
      if (!rec) return no("Not available.", 403);
      await deleteShow(rec);
      return NextResponse.json({ ok: true });
    }
    return no("Unknown action.", 400);
  } catch (e) {
    if (e instanceof ShowLimit) return no("That's the limit for today. Call them or try again tomorrow.", 429);
    console.error("[HLP-SHOW]", String(b.action), String(e));
    return no("That didn't work. Try again.", 500);
  }
}
