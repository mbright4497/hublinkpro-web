import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { sendEmail } from "@/lib/notify";
import { renderEmail } from "@/lib/email-template";
import { SITE_URL } from "@/lib/site";

// New pages do not publish themselves. The owner confirms their email by pressing a button on a link we send,
// then Matt approves in Admin. Everything here is server-only: the caller must have checked the owner.

const RESEND_WAIT_MS = 2 * 60 * 1000;

function sign(userId: string, email: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createHmac("sha256", key).update(`listing-email:${userId}:${email.toLowerCase()}`).digest("hex");
}

export const emailConfirmed = (u: { email?: string; app_metadata?: Record<string, unknown> }) =>
  !!u.email && u.app_metadata?.listing_email === u.email.toLowerCase();

async function tellAdmin(subject: string, paragraphs: string[]) {
  await sendEmail({
    to: ADMIN_EMAIL,
    subject,
    ...renderEmail({ heading: subject, paragraphs, button: { label: "Review it", url: `${SITE_URL}/admin?f=pending` }, signoff: false }),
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
    await tellAdmin(`${c.name} is waiting for your approval`, [`${c.name} (${c.email}) submitted their Channel. Their email is confirmed.`]);
    return;
  }
  await sendConfirmLink(c.user.id, c.email, c.name);
  await c.db.auth.admin.updateUserById(c.user.id, { app_metadata: { listing_link_sent: Date.now() } });
  await tellAdmin(`${c.name} signed up, email not confirmed yet`, [`${c.name} (${c.email}) submitted their Channel. It stays private until you approve it.`]);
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
  const c = await pendingChannel({ ownerId: userId });
  if (c) await tellAdmin(`${c.name} confirmed their email`, [`${c.name} (${c.email}) is waiting for your approval.`]);
  return true;
}

export function refreshPublicPages() {
  revalidatePath("/");
  revalidatePath("/channel", "layout");
}
