// Emails that send themselves when something happens to a Channel. All best-effort: the change is
// already saved, so an email problem must never break it. Each send is recorded in message_log.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { SITE_URL } from "@/lib/site";
import { sendEmail, ownerEmail, SUPPORT_EMAIL } from "@/lib/notify";
import { renderEmail, type EmailParts } from "@/lib/email-template";

export type ChannelEvent = "submitted" | "live" | "pro";

type Ch = { name: string; slug: string; owner_id: string; status: string; pro_until: string | null };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", year: "numeric" });

function compose(event: ChannelEvent, ch: Ch): { subject: string; label: string; parts: EmailParts } {
  const dashboard = { label: "Open my dashboard", url: `${SITE_URL}/dashboard` };
  if (event === "submitted") {
    return {
      subject: `We got your Channel: ${ch.name}`,
      label: "Channel submitted",
      parts: { heading: "Your Channel is in line", paragraphs: [`${ch.name} has been submitted. I'll take a look, and you'll get an email when it's live.`], button: dashboard },
    };
  }
  if (event === "live") {
    return {
      subject: `${ch.name} is live on HubLinkPro`,
      label: "Channel live",
      parts: { heading: "Your Channel is live", paragraphs: [`${ch.name} is now public on HubLinkPro. Open it, check it over, and share the link.`], button: { label: "View my Channel", url: `${SITE_URL}/channel/${ch.slug}` } },
    };
  }
  const until = ch.pro_until ? ` It's free through ${day(ch.pro_until)}.` : "";
  const draft = ch.status === "draft" ? ["Your Channel is still a draft. Sign in and finish it so people can find you."] : [];
  return {
    subject: "Pro is on for your HubLinkPro Channel",
    label: "Pro turned on",
    parts: { heading: "You have Pro", paragraphs: [`Pro is turned on for ${ch.name}.${until}`, ...draft], button: dashboard },
  };
}

export async function notifyChannelEvent(event: ChannelEvent, channelId: number): Promise<void> {
  try {
    const db = supabaseAdmin();
    if (!db) { console.error("[HLP-EMAIL] event skipped: SUPABASE_SERVICE_ROLE_KEY is not set"); return; }
    const { data } = await db.from("channels").select("name,slug,owner_id,status,pro_until").eq("id", channelId).maybeSingle();
    const ch = data as Ch | null;
    if (!ch) return;
    const to = await ownerEmail(ch.owner_id);
    const { subject, label, parts } = compose(event, ch);
    if (to) await sendEmail({ to, replyTo: SUPPORT_EMAIL, subject, ...renderEmail(parts), log: { channelId, userId: ch.owner_id, label } });
    // A submitted Channel waits on Matt, so he hears about it too.
    if (event === "submitted") {
      await sendEmail({
        to: ADMIN_EMAIL,
        subject: `Waiting for approval: ${ch.name}`,
        ...renderEmail({ heading: "A Channel is waiting for you", paragraphs: [`${ch.name}${to ? ` (${to})` : ""} was just submitted.`], button: { label: "Open admin", url: `${SITE_URL}/admin` }, signoff: false, footerNote: "Sent automatically by HubLinkPro." }),
        log: { channelId, label: "Approval needed" },
      });
    }
  } catch (e) {
    console.error("[HLP-EMAIL] event failed", event, String(e));
  }
}
