import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { bunnyReady } from "@/lib/bunny";
import { ownerEmail, sendEmail } from "@/lib/notify";
import { renderEmail } from "@/lib/email-template";
import { SITE_URL } from "@/lib/site";
import { ownedChannels } from "@/lib/shout";
import * as Q from "@/lib/quotes";

const no = (error: string, status: number) => NextResponse.json({ error }, { status });
const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const line = (s: string) => s.replace(/[\r\n]/g, " ");

async function ownerOf(channelId: number) {
  const { data } = (await supabaseAdmin()?.from("channels").select("owner_id").eq("id", channelId).eq("status", "live").maybeSingle()) ?? { data: null };
  return data?.owner_id ? { email: await ownerEmail(data.owner_id) } : null;
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = clip(b.action, 20), id = clip(b.id, 60);
  try {
    if (action === "create") {
      const { channels } = await ownedChannels();
      const ch = channels.find((c) => c.id === Number(b.channelId));
      if (!ch) return no("Log in again and try once more.", 403);
      const name = clip(b.name, 60), what = clip(b.what, 600), amount = Q.parseAmount(b.amount);
      if (!name || !what) return no("Put in who it's for and what the job is.", 400);
      if (!amount) return no("Put in the price as a number, like 1450.", 400);
      return NextResponse.json({ id: await Q.createQuote(ch.id, name, what, amount) });
    }
    if (action === "video-start" || action === "video-done" || action === "delete") {
      const q = await Q.myQuote(id);
      if (!q) return no("Not available.", 403);
      if (action === "delete") { await Q.deleteQuote(q); return NextResponse.json({ ok: true }); }
      if (!bunnyReady()) return no("Video isn't set up here.", 503);
      if (action === "video-start") return NextResponse.json(await Q.startVideo(q));
      if (!(await Q.finishVideo(q, clip(b.guid, 60)))) return no("The video didn't make it up. Try again.", 409);
      return NextResponse.json({ ok: true });
    }

    // Everything below is the customer, holding the private link.
    const q = await Q.getQuote(id);
    const owner = q && (await ownerOf(q.channelId));
    if (!q || !owner) return no("This quote isn't available any more.", 404);
    if (action === "open") { await Q.recordOpen(q.id); return NextResponse.json({ ok: true }); }
    const price = Q.money(q.amount);
    if (action === "answer") {
      const answer = b.answer === "yes" ? "yes" : b.answer === "no" ? "no" : null;
      if (!answer) return no("Unknown answer.", 400);
      if ((await Q.setAnswer(q.id, answer)) && owner.email) {
        const yes = answer === "yes";
        const heading = yes ? `${q.name} said yes` : `${q.name} said not right now`;
        await sendEmail({ to: owner.email, subject: line(`${heading} (${price})`), ...renderEmail({
          preheader: yes ? "Give them a call and get it on the books." : "At least you know.",
          heading,
          paragraphs: [`Your quote to ${q.name} for ${price}:`, q.what, yes ? "They tapped Let's do it. Give them a call and get it on the books." : "They tapped Not right now. You might try them again in a few weeks."],
          button: { label: "See your quotes", url: `${SITE_URL}/dashboard/quotes` },
          signoff: false,
          footerNote: "You get this when a customer answers a quote you sent on HubLinkPro.",
        }), log: { channelId: q.channelId, label: "Quote answer to owner" } });
      }
      return NextResponse.json({ ok: true });
    }
    if (action === "question") {
      const text = clip(b.text, 2000), reach = clip(b.reach, 120);
      if (!text || !reach) return no("Add your question and how to reach you.", 400);
      if (!owner.email) return no("That didn't go through. Give them a call instead.", 502);
      await Q.useQuestion(q.id);
      const sent = await sendEmail({ to: owner.email, subject: line(`${q.name} has a question about your ${price} quote`), ...renderEmail({
        preheader: "Only you got this.",
        heading: `${q.name} has a question`,
        paragraphs: [text, `Reach them at: ${reach}`, `The quote: ${q.what} (${price})`],
        signoff: false,
        footerNote: "Sent through HubLinkPro to you and nobody else.",
      }), log: { channelId: q.channelId, label: "Quote question to owner" } });
      if (!sent) return no("That didn't go through. Give them a call instead.", 502);
      return NextResponse.json({ ok: true });
    }
    return no("Unknown action.", 400);
  } catch (e) {
    if (e instanceof Q.QuoteLimit) return no("That's the limit on this for now. Give them a call.", 429);
    console.error("[HLP-QUOTE]", action, String(e));
    return no("That didn't work. Try again.", 500);
  }
}
