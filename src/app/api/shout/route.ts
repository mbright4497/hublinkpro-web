import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { bunnyReady } from "@/lib/bunny";
import { ownerEmail, sendEmail } from "@/lib/notify";
import { renderEmail } from "@/lib/email-template";
import { SITE_URL } from "@/lib/site";
import * as S from "@/lib/shout";

const no = (error: string, status: number) => NextResponse.json({ error }, { status });
const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

async function channel(id: number) {
  const { data } = (await supabaseAdmin()?.from("channels").select("owner_id").eq("id", id).eq("status", "live").maybeSingle()) ?? { data: null };
  return data?.owner_id ? await ownerEmail(data.owner_id) : null;
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = clip(b.action, 20);
  try {
    if (action === "invite") {
      const { channels } = await S.ownedChannels();
      const ch = channels.find((c) => c.id === Number(b.channelId));
      if (!ch) return no("Log in again and try once more.", 403);
      const token = await S.createInvite(ch.id, clip(b.name, 60), clip(b.job, 80));
      return NextResponse.json({ url: `${SITE_URL}/shout-out/${token}` });
    }
    if (action === "show" || action === "hide" || action === "delete") {
      const rec = await S.myShout(clip(b.guid, 60));
      if (!rec) return no("Not available.", 403);
      if (action === "delete") await S.deleteShout(rec);
      else await S.setShown(rec, action === "show");
      return NextResponse.json({ ok: true });
    }
    const inv = await S.getInvite(clip(b.token, 60));
    if (!inv) return no("This link doesn't work. Ask them to send you a new one.", 404);
    if (action === "start") {
      if (!bunnyReady()) return no("Video isn't set up here.", 503);
      if (inv.done) return no("You already sent this one. Thank you!", 409);
      if (b.ok !== true) return no("Check the box so they can post it.", 400);
      return NextResponse.json(await S.startShout(inv));
    }
    if (action === "done") {
      const name = clip(b.name, 60);
      if (!name) return no("Add your first name.", 400);
      const rec = await S.finishShout(inv, name);
      if (!rec) return no("The video didn't make it up. Try again.", 409);
      if (rec !== "again") {
        const to = await channel(inv.channelId);
        const heading = `${name} sent you a shout-out`;
        if (to) await sendEmail({ to, subject: heading.replace(/[\r\n]/g, " "), ...renderEmail({
          preheader: "Nobody sees it until you say so.",
          heading,
          paragraphs: [`${name} filmed a shout-out for your business.`, "Watch it, and if you like it, put it on your Channel. Nobody sees it until you say so."],
          button: { label: "Watch it", url: `${SITE_URL}/dashboard/shout-outs` },
          signoff: false,
          footerNote: "You get this when a customer you sent a link to records a shout-out on HubLinkPro.",
        }), log: { channelId: inv.channelId, label: "Shout-out alert to owner" } });
      }
      return NextResponse.json({ ok: true });
    }
    if (action === "message") {
      const text = clip(b.text, 2000), name = clip(b.name, 60), reach = clip(b.reach, 120);
      if (!text || !name || !reach) return no("Add your name, how to reach you and your message.", 400);
      const to = await channel(inv.channelId);
      if (!to) return no("That didn't go through. Give them a call instead.", 502);
      await S.useMessage(inv);
      const sent = await sendEmail({ to, subject: `Private message from ${name}`.replace(/[\r\n]/g, " "), ...renderEmail({
        preheader: "Only you got this.",
        heading: `${name} wants a word with you`,
        paragraphs: ["A customer sent you this privately from your shout-out link. It isn't posted anywhere.", text, `Reach them at: ${reach}`],
        signoff: false,
        footerNote: "Sent through HubLinkPro to you and nobody else.",
      }), log: { channelId: inv.channelId, label: "Shout-out private message to owner" } });
      if (sent === false) return no("That didn't go through. Give them a call instead.", 502);
      return NextResponse.json({ ok: true });
    }
    return no("Unknown action.", 400);
  } catch (e) {
    if (e instanceof S.ShoutLimit) return no("That's the limit on this for now. Try again tomorrow.", 429);
    console.error("[HLP-SHOUT]", action, String(e));
    return no("That didn't work. Try again.", 500);
  }
}
