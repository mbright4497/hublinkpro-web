import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { sendEmail } from "@/lib/notify";
import { renderEmail } from "@/lib/email-template";
import { SITE_URL } from "@/lib/site";

// New pages publish themselves once the owner confirms their email and a few automatic checks pass.
// Anything that fails a check stays private and waits for Matt in Admin. Matt gets an email either way.
// Everything here is server-only: the caller must have checked the owner.

const RESEND_WAIT_MS = 2 * 60 * 1000;

function sign(userId: string, email: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createHmac("sha256", key).update(`listing-email:${userId}:${email.toLowerCase()}`).digest("hex");
}

export const emailConfirmed = (u: { email?: string; app_metadata?: Record<string, unknown> }) =>
  !!u.email && u.app_metadata?.listing_email === u.email.toLowerCase();

// The admin page is 404 unless you are signed in, so the review button goes through sign-in first and lands back on the list.
const REVIEW_URL = `${SITE_URL}/login?mode=signin&next=${encodeURIComponent("/admin?f=pending")}`;

async function tellAdmin(subject: string, paragraphs: string[], button: { label: string; url: string } = { label: "Review it", url: REVIEW_URL }) {
  await sendEmail({
    to: ADMIN_EMAIL,
    subject,
    ...renderEmail({ heading: subject, paragraphs, button, signoff: false }),
    log: { label: "Channel waiting (to Matt)" },
  }).catch(() => false);
}

async function sendConfirmLink(userId: string, email: string, business: string) {
  const sig = sign(userId, email);
  if (!sig) return false;
  return sendEmail({
    to: email,
    subject: "Confirm your email for your HubLinkPro page",
    ...renderEmail({
      heading: "Confirm your email",
      paragraphs: [`Somebody set up a HubLinkPro page for ${business} with this email address. If that was you, confirm it below. We review the page before it goes live.`, "If it wasn't you, ignore this email and the page stays private."],
      button: { label: "Confirm my email", url: `${SITE_URL}/confirm-listing?u=${userId}&s=${sig}` },
    }),
    log: { userId, label: "Confirm listing email" },
  });
}

// Throwaway-mailbox domains. Not exhaustive: it only has to catch the obvious junk, and Matt can still pause a page.
const THROWAWAY = new Set(["mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "temp-mail.org", "yopmail.com", "trashmail.com", "sharklasers.com", "getnada.com", "dispostable.com", "maildrop.cc", "throwawaymail.com", "fakeinbox.com"]);

// Returns why a page should wait for Matt, or null if it looks fine.
export function reviewConcern(name: string, email: string): string | null {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  if (!domain || THROWAWAY.has(domain)) return "the email looks like a throwaway address";
  const n = name.trim();
  if (n.length < 2 || n.length > 80) return "the business name is missing or very long";
  if (/https?:|www\.|\.com\b|<|>/i.test(n)) return "the business name looks like a link or code";
  return null;
}

// Publishes a pending Channel whose owner has confirmed their email, if the checks pass.
async function publishIfFine(ownerOrId: { id: number } | { ownerId: string }): Promise<"live" | "waiting" | "none"> {
  const c = await pendingChannel(ownerOrId);
  if (!c) return "none";
  if (!emailConfirmed(c.user)) return "waiting";
  const concern = reviewConcern(c.name, c.email);
  if (concern) {
    await tellAdmin(`${c.name} needs your look before it goes live`, [`${c.name} (${c.email}) confirmed their email, but ${concern}. It stays private until you approve it.`]);
    return "waiting";
  }
  const { data: done } = await c.db.from("channels").update({ status: "live" }).eq("owner_id", c.user.id).eq("status", "pending").select("slug").maybeSingle();
  if (!done) return "none";
  refreshPublicPages();
  await tellAdmin(`${c.name} just went live`, [`${c.name} (${c.email}) confirmed their email and passed the checks, so their page published itself. If it looks wrong, pause it from Admin.`], { label: "See the page", url: `${SITE_URL}/channel/${done.slug}` });
  return "live";
}

async function pendingChannel(ownerOrId: { id: number } | { ownerId: string }) {
  const db = supabaseAdmin();
  if (!db) return null;
  let q = db.from("channels").select("name,owner_id").eq("status", "pending");
  q = "id" in ownerOrId ? q.eq("id", ownerOrId.id) : q.eq("owner_id", ownerOrId.ownerId);
  const { data } = await q.limit(1).maybeSingle();
  if (!data?.owner_id) return null;
  const { data: u } = await db.auth.admin.getUserById(data.owner_id);
  if (!u.user?.email) return null;
  return { db, name: data.name as string, user: u.user, email: u.user.email };
}

// Call once, right after a Channel moves to "pending".
export async function submitForReview(id: number) {
  const c = await pendingChannel({ id });
  if (!c) return;
  if (emailConfirmed(c.user)) {
    await publishIfFine({ id });
    return;
  }
  await sendConfirmLink(c.user.id, c.email, c.name);
  await c.db.auth.admin.updateUserById(c.user.id, { app_metadata: { listing_link_sent: Date.now() } });
  await tellAdmin(`${c.name} signed up, email not confirmed yet`, [`${c.name} (${c.email}) submitted their Channel. It goes live on its own once they confirm their email.`]);
}

export async function resendConfirmLink(ownerId: string) {
  const c = await pendingChannel({ ownerId });
  if (!c || emailConfirmed(c.user)) return;
  if (Date.now() - Number(c.user.app_metadata?.listing_link_sent ?? 0) < RESEND_WAIT_MS) return;
  await c.db.auth.admin.updateUserById(c.user.id, { app_metadata: { listing_link_sent: Date.now() } });
  await sendConfirmLink(c.user.id, c.email, c.name);
}

export async function confirmListingEmail(userId: string, sig: string): Promise<boolean> {
  const db = supabaseAdmin();
  if (!db || !/^[0-9a-f-]{36}$/i.test(userId) || !/^[0-9a-f]{64}$/.test(sig)) return false;
  const { data } = await db.auth.admin.getUserById(userId);
  const user = data.user;
  if (!user?.email) return false;
  const want = sign(userId, user.email);
  if (!want || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return false;
  if (emailConfirmed(user)) return true;
  const { error } = await db.auth.admin.updateUserById(userId, { app_metadata: { listing_email: user.email.toLowerCase() } });
  if (error) return false;
  await publishIfFine({ ownerId: userId });
  return true;
}

export function refreshPublicPages() {
  revalidatePath("/");
  revalidatePath("/channel", "layout");
}
