// Automatic "we added something" emails to members.
//
// How it's used: a feature PR adds an entry to NEWS with tell: false and shows Matt the email.
//   "merge N"                    -> leave tell false. It ships, nobody is emailed.
//   "merge N and tell everybody" -> set tell: true and `at` to now, merge, wait for the production
//                                   deploy to succeed, then: curl -X POST https://hublinkpro.com/api/feature-news
// The daily nudges cron also calls sendFeatureNews, which picks up anything held back by the once-a-week rule.
// Never set tell: true unless Matt said "tell everybody" for that PR.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { sendEmail, SUPPORT_EMAIL } from "@/lib/notify";
import { renderEmail } from "@/lib/email-template";
import { optoutSig } from "@/lib/nudge";
import { SITE_URL } from "@/lib/site";

export type News = {
  id: string; // never reuse or rename: it's how we know who already got it
  at: string; // ISO time it was approved
  tell: boolean;
  now?: boolean; // Matt said send it now: skips the once-a-week rule for this one
  subject: string; // also the headline
  paragraphs: string[];
  button: { label: string; path: string }; // path on hublinkpro.com, e.g. "/dashboard/shout-outs"
};

export const NEWS: News[] = [
  {
    id: "quotes",
    at: "2026-12-17T12:43:55Z",
    tell: true,
    now: true,
    subject: "Text a customer a quote with your face on it",
    paragraphs: ["You can send a quote from your phone now. Put in who it's for, what the job is and how much. If you want, record 20 seconds telling them why.", "They get a link and tap Let's do it, I have a question or Not right now. We email you when they answer, and you can see if they opened it."],
    button: { label: "Send a quote", path: "/dashboard/quotes" },
  },
  {
    id: "job-photos",
    at: "2026-12-17T12:17:39Z",
    tell: true,
    subject: "Show off the job you just finished",
    paragraphs: ["You can put a before and after on your Channel now. Take the pictures, text the link to your customer, and if you like how it looks, tap once and it's on your page.", "You probably have a few on your phone already. Start with the best one."],
    button: { label: "Add job photos", path: "/dashboard/job-photos" },
  },
];

const LABEL = "Feature news";
const DAY = 864e5;

// What this member should get right now. Empty means leave them alone.
export function due(news: News[], joined: number, got: Set<string>, lastSent: number, now: number) {
  const held = now - lastSent < 7 * DAY;
  return news.filter((n) => {
    if (held && !n.now) return false;
    const at = Date.parse(n.at);
    return n.tell && at <= now && now - at < 30 * DAY && joined < at && !got.has(n.id);
  });
}

export function buildNews(items: News[], userId: string) {
  const one = items.length === 1 ? items[0] : null;
  const subject = one ? one.subject : "A few new things on your HubLinkPro account";
  return {
    subject,
    ...renderEmail({
      preheader: one ? "New on your HubLinkPro account." : items.map((n) => n.subject).join(". "),
      heading: subject,
      paragraphs: one ? one.paragraphs : items.flatMap((n) => [n.subject.toUpperCase(), ...n.paragraphs, `${SITE_URL}${n.button.path}`]),
      button: one ? { label: one.button.label, url: `${SITE_URL}${one.button.path}` } : { label: "Open my dashboard", url: `${SITE_URL}/dashboard` },
      optoutUrl: `${SITE_URL}/api/nudge/optout?u=${userId}&s=${optoutSig(userId)}`,
      footerNote: "Questions? Just reply to this email and it comes straight to me. HubLinkPro, a brand of Bright LLC · Johnson City, TN 37604.",
    }),
  };
}

export async function sendFeatureNews() {
  const result = { sent: 0, failed: 0, left: 0 };
  const now = Date.now();
  if (process.env.VERCEL_ENV !== "production" || !NEWS.some((n) => due([n], 0, new Set(), 0, now).length)) return result;
  const db = supabaseAdmin();
  if (!db || !process.env.CRON_SECRET) throw new Error("not configured");

  const users: { id: string; email: string; joined: number }[] = [];
  for (let page = 1; page <= 25; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    for (const u of data.users) if (u.email && u.email_confirmed_at && u.email !== ADMIN_EMAIL) users.push({ id: u.id, email: u.email, joined: Date.parse(u.created_at) });
    if (data.users.length < 200) break;
  }
  // If we can't read who opted out, nobody gets anything.
  const out = await db.from("signup_nudges").select("user_id").eq("kind", "optout");
  if (out.error) throw out.error;
  const skip = new Set(out.data.map((r) => r.user_id));

  const box = db.storage.from("video-files");
  for (const u of users) {
    if (skip.has(u.id)) continue;
    const { data: files, error } = await box.list(`news/${u.id}`, { limit: 200 });
    if (error) throw error;
    const got = new Set(files.map((f) => f.name));
    const lastSent = Math.max(0, ...files.map((f) => Date.parse(f.created_at ?? "") || now));
    const items = due(NEWS, u.joined, got, lastSent, now);
    if (!items.length) continue;
    if (Date.now() - now > 40_000) { result.left++; continue; }
    // Claim each item first. Without upsert only one caller can create the marker, so two runs can't double-send.
    const claimed: News[] = [];
    for (const n of items) {
      const { error: taken } = await box.upload(`news/${u.id}/${n.id}`, "1", { contentType: "text/plain" });
      if (!taken) claimed.push(n);
    }
    if (!claimed.length) continue;
    const ok = await sendEmail({ to: u.email, ...buildNews(claimed, u.id), replyTo: SUPPORT_EMAIL, log: { userId: u.id, label: `${LABEL}: ${claimed.map((n) => n.id).join(", ")}` } });
    if (ok) result.sent++;
    else {
      result.failed++;
      await box.remove(claimed.map((n) => `news/${u.id}/${n.id}`));
    }
    await new Promise((r) => setTimeout(r, 600)); // Resend allows 2 a second
  }
  return result;
}
