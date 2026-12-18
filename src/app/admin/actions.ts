"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomInt } from "node:crypto";
import { supabaseServer } from "@/lib/supabase/server";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { toE164 } from "@/lib/twilio";
import { createUnclaimedChannel } from "@/lib/claims";

export async function setChannelStatus(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");
  const id = Number(formData.get("id"));
  const status = String(formData.get("status"));
  if (!id || !["live", "paused", "pending", "draft"].includes(status)) return;
  // The database re-checks admin via RLS + trigger, so this can't be forged from the client.
  await supabase.from("channels").update({ status }).eq("id", id);
  revalidatePath("/admin");
  revalidatePath(`/admin/channel/${id}`);
  revalidatePath("/"); // so they show up on (or drop off) the homepage right away
  revalidatePath("/channel", "layout");
}

export async function markMessageRead(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");
  const id = Number(formData.get("id"));
  if (!id) return;
  // RLS also restricts this update to the admin.
  await supabase.from("contact_messages").update({ read: true }).eq("id", id);
  revalidatePath("/admin");
}

export async function saveNote(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");
  const userId = String(formData.get("user_id") ?? "");
  const note = String(formData.get("note") ?? "").slice(0, 2000);
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return;
  // admin_notes is admin-only via RLS.
  await supabase.from("admin_notes").upsert({ user_id: userId, note, updated_at: new Date().toISOString() });
  revalidatePath("/admin");
}


const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L lookalikes

export async function createCode(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");
  let code = String(formData.get("code") ?? "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40);
  if (!code) code = "HLP-" + Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
  if (code.length < 4) redirect("/admin?view=codes&code=short");
  const label = String(formData.get("label") ?? "").trim().slice(0, 120);
  const months = Math.min(60, Math.max(1, Number(formData.get("months")) || 12));
  const max_uses = Math.min(1000, Math.max(1, Number(formData.get("max_uses")) || 1));
  const exp = String(formData.get("expires") ?? "");
  const expires_at = /^\d{4}-\d{2}-\d{2}$/.test(exp) ? new Date(`${exp}T23:59:59-05:00`).toISOString() : null;
  // promo_codes is admin-only via RLS.
  const { error } = await supabase.from("promo_codes").insert({ code, label, months, max_uses, expires_at });
  if (error) redirect(`/admin?view=codes&code=${error.code === "23505" ? "dup" : "error"}`);
  revalidatePath("/admin");
  redirect(`/admin?view=codes&code=made&c=${encodeURIComponent(code)}`);
}

export async function setCodeActive(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");
  const id = Number(formData.get("id"));
  if (!id) return;
  await supabase.from("promo_codes").update({ active: formData.get("active") === "1" }).eq("id", id);
  revalidatePath("/admin");
}

export async function assignTrackingNumber(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");
  const slug = String(formData.get("slug") ?? "").trim().toLowerCase();
  const raw = String(formData.get("number") ?? "").trim();
  const number = raw ? toE164(raw) : null; // blank clears the number
  if (!slug || (raw && !number)) redirect("/admin?view=tracking&trk=invalid#tracking");
  const { data, error } = await supabase.from("channels").update({ tracking_number: number }).eq("slug", slug).select("id");
  if (error) redirect(`/admin?view=tracking&trk=${error.code === "23505" ? "taken" : "error"}#tracking`);
  if (!data?.length) redirect("/admin?view=tracking&trk=noslug#tracking");
  revalidatePath("/admin");
  redirect("/admin?view=tracking&trk=saved#tracking");
}

export async function setMarketLaunched(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");
  const slug = String(formData.get("slug") ?? "");
  const launched = formData.get("launched") === "1";
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) return;
  // RLS: only the admin can write markets.
  await supabase.from("markets").update({ launched }).eq("slug", slug);
  revalidatePath("/admin");
  revalidatePath("/");
}

export async function assignChannelMarket(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");
  const slug = String(formData.get("slug") ?? "").trim().toLowerCase();
  const marketSlug = String(formData.get("market") ?? "");
  if (!slug || !/^[a-z0-9-]{2,40}$/.test(marketSlug)) redirect("/admin?view=markets&mkt=invalid#markets");
  const { data: m } = await supabase.from("markets").select("id").eq("slug", marketSlug).maybeSingle();
  if (!m) redirect("/admin?view=markets&mkt=invalid#markets");
  const { data, error } = await supabase.from("channels").update({ market_id: m.id }).eq("slug", slug).select("id");
  if (error) redirect("/admin?view=markets&mkt=error#markets");
  if (!data?.length) redirect("/admin?view=markets&mkt=noslug#markets");
  revalidatePath("/admin");
  redirect("/admin?view=markets&mkt=saved#markets");
}

// Emails a founding code from support@hublinkpro.com (the site's sender), logged so delivery shows in Admin.
export async function emailCode(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");
  const to = String(formData.get("to") ?? "").trim();
  const id = Number(formData.get("id"));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !id) redirect("/admin?view=codes&mailed=invalid");
  const { data: cd } = await supabase.from("promo_codes").select("code,months,active").eq("id", id).maybeSingle();
  if (!cd || !cd.active) redirect("/admin?view=codes&mailed=invalid");
  const { sendEmail, SUPPORT_EMAIL } = await import("@/lib/notify");
  const { renderEmail, codeEmail } = await import("@/lib/email-template");
  const { subject, parts } = codeEmail({ code: cd.code, months: cd.months });
  const ok = await sendEmail({ to, replyTo: SUPPORT_EMAIL, subject, ...renderEmail(parts), log: { label: "Founding code" } });
  redirect(`/admin?view=codes&mailed=${ok ? "sent" : "failed"}`);
}

// Emails the owner "you're set up" after Matt submitted their Channel / applied a code by hand.
// Sent from support@hublinkpro.com through the site and logged under Email delivery.
export async function emailSetup(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");
  const id = Number(formData.get("id"));
  const first = String(formData.get("first_name") ?? "").trim().slice(0, 40);
  if (!id) redirect("/admin?view=signups&mailed=invalid");
  const { supabaseAdmin } = await import("@/lib/supabase/admin");
  const db = supabaseAdmin();
  if (!db) redirect(`/admin?view=signups&mailed=failed&why=${encodeURIComponent("SUPABASE_SERVICE_ROLE_KEY is not set on this deployment")}`);
  const { data: ch } = await db.from("channels").select("name,owner_id,status,comp_code_id").eq("id", id).maybeSingle();
  if (!ch) redirect("/admin?view=signups&mailed=invalid");
  const { sendEmailDetailed, ownerEmail, SUPPORT_EMAIL } = await import("@/lib/notify");
  const to = await ownerEmail(ch.owner_id);
  if (!to) redirect(`/admin?view=signups&mailed=failed&why=${encodeURIComponent("Could not look up the owner's email address")}`);
  let months: number | undefined;
  if (ch.comp_code_id) {
    const { data: pc } = await db.from("promo_codes").select("months").eq("id", ch.comp_code_id).maybeSingle();
    months = pc?.months ?? undefined;
  }
  const { renderEmail, setupEmail } = await import("@/lib/email-template");
  const { subject, parts } = setupEmail({ name: first || undefined, channelName: ch.status === "pending" ? ch.name : undefined, codeMonths: months });
  const r = await sendEmailDetailed({ to, replyTo: SUPPORT_EMAIL, subject, ...renderEmail(parts), log: { label: "Setup email", channelId: id, userId: ch.owner_id } });
  redirect(r.ok ? "/admin?view=signups&mailed=sent" : `/admin?view=signups&mailed=failed&why=${encodeURIComponent(r.error ?? "unknown")}`);
}

// Make a private, unclaimed page (admin only). Used to test the claim flow on yourself before any real business gets a link.
export async function makeUnclaimed(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");
  const rating = Number(formData.get("rating"));
  const count = Number(formData.get("rating_count"));
  const r = await createUnclaimedChannel({
    name: String(formData.get("name") ?? ""),
    networkId: Number(formData.get("network_id")) || 0,
    city: String(formData.get("city") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    services: String(formData.get("services") ?? ""),
    rating: rating > 0 ? rating : null,
    ratingCount: count > 0 ? count : null,
    website: String(formData.get("website") ?? ""),
    socials: {
      facebook: String(formData.get("facebook") ?? ""),
      instagram: String(formData.get("instagram") ?? ""),
      youtube: String(formData.get("youtube") ?? ""),
    },
    source: "admin_test",
  });
  revalidatePath("/admin");
  if (!r.ok) redirect(`/admin?view=unclaimed&unc=error&why=${encodeURIComponent(r.error.slice(0, 160))}`);
  redirect("/admin?view=unclaimed&unc=made");
}
