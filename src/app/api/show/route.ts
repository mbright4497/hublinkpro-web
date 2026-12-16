import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { bunnyReady } from "@/lib/bunny";
import { ownerEmail, sendEmail } from "@/lib/notify";
import { renderEmail } from "@/lib/email-template";
import { SITE_URL } from "@/lib/site";
import { ShowLimit, deleteShow, finishShow, myShow, nextPro, showOn, startShow } from "@/lib/show";
import { showKind } from "@/lib/show-kinds";
import { homeOn } from "@/lib/video-access";

const no = (error: string, status: number) => NextResponse.json({ error }, { status });
const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    if (b.action === "start") {
      if (!bunnyReady()) return no("Video isn't set up here.", 503);
      const slug = clip(b.slug, 200);
      if ((b.pool !== true && !showOn(slug)) || clip(b.company_site, 200)) return no("Not available.", 404);
      const home = b.pool !== true && (homeOn(slug) || (slug === "hublinkpro" && b.home === true));
      const who = { home: home || undefined, name: clip(b.name, 120), phone: clip(b.phone, 30), town: clip(b.town, home ? 200 : 80), note: clip(b.note, 2000), pool: undefined as { kind: string; zip: string; urgent: boolean } | undefined };
      if (!who.name || who.phone.replace(/\D/g, "").length < 10) return no("Add your name and a phone number so they can reach you.", 400);
      if (home && !who.town) return no("Add the home's address.", 400);
      let id: number | null;
      if (b.pool === true) {
        const kind = clip(b.kind, 30), zip = clip(b.zip, 5);
        if (!showKind(kind)) return no("Pick what kind of job it is.", 400);
        if (!/^\d{5}$/.test(zip)) return no("Add your 5-digit ZIP so it goes to somebody near you.", 400);
        who.pool = { kind, zip, urgent: b.urgent === true };
        id = await nextPro(kind, zip);
      } else {
        const { data } = await (await supabaseServer()).from("channels").select("id").eq("slug", slug).eq("status", "live").maybeSingle();
        id = (data?.id as number | undefined) ?? null;
      }
      if (!id) return no("Not available.", 404);
      const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
      return NextResponse.json(await startShow(id, ip, who, Array.isArray(b.photos) ? b.photos.map(String) : []));
    }
    if (b.action === "done") {
      const r = await finishShow(clip(b.guid, 60), clip(b.token, 60));
      if (!r) return no("The video didn't make it up. Try again.", 409);
      if (r.first) {
        const { data: ch } = (await supabaseAdmin()?.from("channels").select("owner_id").eq("id", r.rec.channelId).maybeSingle()) ?? { data: null };
        const to = ch?.owner_id ? await ownerEmail(ch.owner_id) : null;
        const { name, town, phone } = r.rec;
        const pool = r.rec.pool;
        const home = r.rec.home;
        const heading = home
          ? `${name} wants to know what their home is worth`
          : pool
          ? `${pool.urgent ? "URGENT: " : ""}${pool.kind === "other" ? "A job" : `${showKind(pool.kind)?.label} job`} in ${pool.zip}. ${name} sent a video.`
          : `${name}${town ? ` in ${town}` : ""} sent you a video and wants a quote`;
        if (to) await sendEmail({ to, subject: heading.replace(/[\r\n]/g, " "), ...renderEmail({
          preheader: "They filmed the job for you.",
          heading,
          paragraphs: [home ? `${name} filmed their home at ${town} and asked for a free home value report (CMA).` : pool ? `${name} filmed a job on HubLinkPro and you're next in line for it.${pool.urgent ? " They came in from the emergency page, so call them now." : ""}` : `${name} filmed the job and picked you to quote it.`, `Their number is ${phone}. Watch it first, then call them or send a video back.`],
          button: { label: "Watch it", url: `${SITE_URL}/dashboard/show/${r.rec.guid}` },
          signoff: false,
          footerNote: "HubLink Show. You get this when somebody sends you a job on HubLinkPro.",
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
