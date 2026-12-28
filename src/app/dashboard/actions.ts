"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { SUPABASE_URL } from "@/lib/supabase/env";
import { BUCKET, SOCIALS, hostMatches, isReelUrl } from "@/lib/media";
import { SLOT_LENGTHS, TIMEZONES } from "@/lib/booking";
import { toE164 } from "@/lib/twilio";
import { isHex, accentReadable } from "@/lib/accent";
import { bgAllowed } from "@/lib/background";
import { SOS_CATEGORIES } from "@/lib/sos-categories";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { parseServices, starterCopy } from "@/lib/starter";
import { submitForReview, resendConfirmLink, refreshPublicPages } from "@/lib/autopublish";

const SMS_CONSENT_TEXT =
  "I agree to receive text messages from HubLinkPro about my Channel, my leads, and my account. Message frequency varies. Message and data rates may apply. Reply STOP to opt out, HELP for help. Consent is not a condition of purchase.";

function cleanUrl(v: FormDataEntryValue | null): string | null | "invalid" {
  const s = String(v ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : "invalid";
  } catch {
    return "invalid";
  }
}

// Only addresses inside this owner's own storage folder are accepted for uploaded media.
function mediaUrl(v: FormDataEntryValue | null, userId: string): string | null {
  const s = String(v ?? "").trim();
  return s.startsWith(`${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${userId}/`) ? s : null;
}

const list = (v: FormDataEntryValue | null) =>
  String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 30);

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "channel";

export async function saveChannel(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const id = Number(formData.get("id")) || null;
  const intent = String(formData.get("intent") ?? "save");
  const name = String(formData.get("name") ?? "").trim().slice(0, 100);
  if (!name) redirect("/dashboard?error=name");

  const website = cleanUrl(formData.get("website"));
  const booking_url = cleanUrl(formData.get("booking_url"));
  const video_url = cleanUrl(formData.get("video_url"));
  if ([website, booking_url, video_url].includes("invalid")) redirect("/dashboard?error=url");
  const contactEmail = String(formData.get("contact_email") ?? "").trim().slice(0, 120);
  if (contactEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contactEmail)) redirect("/dashboard?error=email");

  // Social links: web addresses, each on the right platform.
  const social_links: Record<string, string> = {};
  for (const sc of SOCIALS) {
    const u = cleanUrl(formData.get(`social_${sc.key}`));
    if (u === "invalid" || (u && !hostMatches(u, sc.hosts))) redirect("/dashboard?error=social");
    if (u) social_links[sc.key] = u;
  }

  // The company they work for or own. Kept in this jsonb (not a link) so it needs no new column.
  const company = String(formData.get("company") ?? "").trim().slice(0, 120);
  if (company) social_links.company = company;

  // Reels: one address per line, from the supported platforms, max 6.
  const reels: string[] = [];
  for (const line of String(formData.get("reels") ?? "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 6)) {
    const u = cleanUrl(line);
    if (u === "invalid" || !u || !isReelUrl(u)) redirect("/dashboard?error=reel");
    reels.push(u);
  }

  const consent = formData.get("sms_consent") === "on";
  const fields = {
    logo_url: mediaUrl(formData.get("logo_url"), user.id),
    hero_image_url: mediaUrl(formData.get("hero_image_url"), user.id),
    video_file_url: mediaUrl(formData.get("video_file_url"), user.id),
    social_links,
    reels,
    name,
    network_id: Number(formData.get("network_id")) || null,
    services: list(formData.get("services")),
    tagline: String(formData.get("tagline") ?? "").trim().slice(0, 120) || null,
    description: String(formData.get("description") ?? "").trim().slice(0, 2000) || null,
    phone: String(formData.get("phone") ?? "").trim().slice(0, 30) || null,
    website,
    booking_url,
    video_url,
    city: String(formData.get("city") ?? "").trim().slice(0, 60) || null,
    zip_codes: list(formData.get("zip_codes")).filter((z) => /^\d{5}$/.test(z)),
    is_food_truck: formData.get("is_food_truck") === "on",
    contact_email: contactEmail || null,
  };
  // Accent color: only saved when it is a readable color. The database also refuses it on free Channels.
  const accentRaw = String(formData.get("accent_color") ?? "").trim();
  const accentField = formData.has("accent_color") ? { accent_color: isHex(accentRaw) && accentReadable(accentRaw) ? accentRaw : null } : {};

  const bgRaw = String(formData.get("bg_color") ?? "").trim();
  const bgField = formData.has("bg_color") ? { bg_color: bgAllowed(bgRaw) ? bgRaw : null } : {};

  let current: { id: number; status: string; sms_consent: boolean } | null = null;
  if (id) {
    const { data } = await supabase.from("channels").select("id,status,sms_consent").eq("id", id).maybeSingle();
    current = data;
    if (!current) redirect("/dashboard?error=notfound");
  }

  // Consent is only ever recorded from the box the owner actually checked, with the exact text shown.
  const consentFields =
    consent && !current?.sms_consent
      ? { sms_consent: true, sms_consent_text: SMS_CONSENT_TEXT, sms_consent_at: new Date().toISOString() }
      : {};

  // Saving is submitting: once there's a name and a category, a draft goes to review. Nobody has to find a second button.
  const wantsReview = intent === "submit" || !!fields.network_id;
  const status = wantsReview && (!current || current.status === "draft") ? "pending" : undefined;

  let publishId = current?.id ?? null;
  if (current) {
    const { error } = await supabase
      .from("channels")
      .update({ ...fields, ...accentField, ...bgField, ...consentFields, ...(status ? { status } : {}) })
      .eq("id", current.id);
    if (error) redirect("/dashboard?error=save");
  } else {
    const slug = `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`;
    const { data: made, error } = await supabase
      .from("channels")
      .insert({ ...fields, ...accentField, ...bgField, ...consentFields, owner_id: user.id, slug, status: status ?? "draft" })
      .select("id")
      .single();
    if (error) redirect("/dashboard?error=save");
    publishId = made.id;
  }

  // Best-effort lead hand-off to GHL when a Channel is submitted. Never blocks the owner.
  if (status === "pending" && process.env.HLP_INTAKE_WEBHOOK_URL) {
    fetch(process.env.HLP_INTAKE_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "channel-submitted",
        business: name,
        email: user.email,
        phone: fields.phone,
        sms_consent: consent,
        sms_consent_text: consent ? SMS_CONSENT_TEXT : null,
        received_at: new Date().toISOString(),
      }),
    }).catch((e) => console.error("[HLP-INTAKE] webhook error", String(e)));
  }

  if (status === "pending" && publishId) await submitForReview(publishId);

  revalidatePath("/"); // the homepage poster shows this Channel's logo
  revalidatePath("/channel", "layout");
  redirect(status === "pending" ? "/dashboard?submitted=1" : "/dashboard?saved=1");
}

// Quick start: five answers become a Channel waiting for review. Copy is a plain template built only from what the owner typed.
// It goes live once the owner's email is confirmed and Matt approves it.
export async function quickStart(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // One Channel per owner for now, same as the rest of the dashboard.
  const { data: existing } = await supabase.from("channels").select("id").eq("owner_id", user.id).limit(1).maybeSingle();
  if (existing) redirect("/dashboard");

  const name = String(formData.get("name") ?? "").trim().slice(0, 100);
  const networkId = Number(formData.get("network_id")) || null;
  const services = parseServices(String(formData.get("services") ?? ""));
  const city = String(formData.get("city") ?? "").trim().slice(0, 60);
  const phone = String(formData.get("phone") ?? "").trim().slice(0, 30);
  if (!name || !networkId || !city || phone.replace(/\D/g, "").length < 10) redirect("/dashboard?error=quick");

  const copy = starterCopy({ name, services, city });
  const slug = `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`;
  const { data: made, error } = await supabase.from("channels").insert({
    owner_id: user.id,
    slug,
    name,
    network_id: networkId,
    services,
    city,
    phone,
    tagline: copy.tagline,
    description: copy.description,
    hero_image_url: mediaUrl(formData.get("hero_image_url"), user.id),
    status: "pending",
  }).select("id").single();
  if (error) redirect("/dashboard?error=save");

  await submitForReview(made.id);
  refreshPublicPages();
  revalidatePath("/dashboard");
  redirect("/dashboard?tab=home&submitted=1");
}

// One-tap publish from the dashboard Home tab: the same "pending" step as the form's publish button,
// without making the owner scroll a long form. Only a name and a category are required to go in line.
export async function publishChannel() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: ch } = await supabase.from("channels").select("id,name,network_id,status").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  if (!ch) redirect("/dashboard?tab=look");
  if (ch.status !== "draft") redirect("/dashboard");
  if (!ch.name?.trim() || !ch.network_id) redirect("/dashboard?tab=look&error=publish");
  const { error } = await supabase.from("channels").update({ status: "pending" }).eq("id", ch.id);
  if (error) redirect("/dashboard?error=save");
  await submitForReview(ch.id);
  refreshPublicPages();
  revalidatePath("/dashboard");
  redirect("/dashboard?submitted=1");
}

export async function resendListingLink() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await resendConfirmLink(user.id);
  redirect("/dashboard?sent=1");
}

export async function signOut() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/");
}

export async function setRequestStatus(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const id = Number(formData.get("id"));
  const status = String(formData.get("status"));
  if (!Number.isInteger(id) || !["new", "contacted", "booked", "closed"].includes(status)) redirect("/dashboard");
  // RLS limits this to requests on the signed-in owner's own Channel.
  await supabase.from("booking_requests").update({ status }).eq("id", id);
  redirect("/dashboard?tab=schedule#requests");
}

export async function addPortfolioItem(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: ch } = await supabase.from("channels").select("id,slug").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  if (!ch) redirect("/dashboard");
  const title = String(formData.get("title") ?? "").trim().slice(0, 80);
  const caption = String(formData.get("caption") ?? "").trim().slice(0, 300) || null;
  const image = mediaUrl(formData.get("image_url"), user.id);
  const before = image ? mediaUrl(formData.get("before_url"), user.id) : null;
  const video = mediaUrl(formData.get("video_url"), user.id);
  if (!title || (!image && !video)) redirect("/dashboard?work=missing#work");
  // The database enforces the free-tier limit and that the Channel belongs to this owner (RLS).
  const { error } = await supabase
    .from("portfolio_items")
    .insert({ channel_id: ch.id, title, caption, image_url: image, before_url: before, video_url: video });
  if (error) redirect(`/dashboard?work=${error.message.includes("portfolio_limit") ? "limit" : "error"}#work`);
  revalidatePath(`/channel/${ch.slug}`);
  if (formData.get("return") === "channel") redirect(`/channel/${ch.slug}`);
  redirect("/dashboard?work=added#work");
}

export async function deletePortfolioItem(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) redirect("/dashboard");
  // RLS limits deletes to items on the signed-in owner's own Channel.
  await supabase.from("portfolio_items").delete().eq("id", id);
  redirect("/dashboard?work=removed#work");
}


export async function redeemCode(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const code = String(formData.get("code") ?? "").trim().slice(0, 40);
  if (!code) redirect("/dashboard?code=empty#plan");
  // The database checks the code, the limits, and who you are. Nothing here can grant Pro by itself.
  const { data, error } = await supabase.rpc("redeem_promo", { p_code: code });
  const result = error ? "error" : String(data ?? "error");
  revalidatePath("/dashboard");
  redirect(`/dashboard?code=${encodeURIComponent(result)}#plan`);
}

// Owner's booking calendar: on/off, slot length, notice, window, and one working window per weekday.
export async function saveAvailability(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: ch } = await supabase.from("channels").select("id,slug").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  if (!ch) redirect("/dashboard");

  const enabled = formData.get("booking_enabled") === "on";
  const slot = Number(formData.get("slot_minutes"));
  const tz = String(formData.get("booking_timezone") ?? "");
  const notice = Number(formData.get("booking_notice_hours"));
  const windowDays = Number(formData.get("booking_window_days"));
  if (
    !SLOT_LENGTHS.includes(slot) ||
    !TIMEZONES.some((t) => t.value === tz) ||
    !Number.isInteger(notice) || notice < 0 || notice > 336 ||
    !Number.isInteger(windowDays) || windowDays < 1 || windowDays > 90
  ) redirect("/dashboard?cal=invalid#bookings");

  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  const rules: { channel_id: number; weekday: number; start_time: string; end_time: string }[] = [];
  for (let d = 0; d < 7; d++) {
    if (formData.get(`day_${d}`) !== "on") continue;
    const start = String(formData.get(`start_${d}`) ?? "");
    const end = String(formData.get(`end_${d}`) ?? "");
    if (!time.test(start) || !time.test(end) || end <= start) redirect("/dashboard?cal=hours#bookings");
    rules.push({ channel_id: ch.id, weekday: d, start_time: start, end_time: end });
  }
  if (enabled && rules.length === 0) redirect("/dashboard?cal=nodays#bookings");

  // RLS limits both writes to this owner's own Channel.
  const { error: upErr } = await supabase
    .from("channels")
    .update({
      booking_enabled: enabled,
      slot_minutes: slot,
      booking_timezone: tz,
      booking_notice_hours: notice,
      booking_window_days: windowDays,
    })
    .eq("id", ch.id);
  if (upErr) redirect("/dashboard?cal=error#bookings");

  const { error: delErr } = await supabase.from("availability_rules").delete().eq("channel_id", ch.id);
  if (delErr) redirect("/dashboard?cal=error#bookings");
  if (rules.length) {
    const { error: insErr } = await supabase.from("availability_rules").insert(rules);
    if (insErr) redirect("/dashboard?cal=error#bookings");
  }
  revalidatePath(`/channel/${ch.slug}`);
  redirect("/dashboard?cal=saved#bookings");
}

export async function cancelBooking(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) redirect("/dashboard?tab=schedule#bookings");
  // RLS limits this to bookings on the signed-in owner's own Channel.
  await supabase.from("bookings").update({ status: "cancelled" }).eq("id", id).eq("status", "confirmed");
  redirect("/dashboard?cal=cancelled#bookings");
}

export async function saveCalls(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: ch } = await supabase.from("channels").select("id,tracking_number").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  if (!ch) redirect("/dashboard");

  const raw = String(formData.get("forward_to") ?? "").trim();
  const forward = raw ? toE164(raw) : null;
  if (raw && !forward) redirect("/dashboard?calls=badphone#calls");
  const textBack = formData.get("missed_call_text") === "on";
  if (textBack && !ch.tracking_number) redirect("/dashboard?calls=nonumber#calls");
  if (textBack && !forward) redirect("/dashboard?calls=nophone#calls");

  // RLS limits this to the owner's own Channel; the database trigger stops owners touching tracking_number.
  const { error } = await supabase.from("channels").update({ forward_to: forward, missed_call_text: textBack }).eq("id", ch.id);
  if (error) redirect("/dashboard?calls=error#calls");
  revalidatePath("/dashboard");
  redirect("/dashboard?calls=saved#calls");
}

// SOS: Pro owners turn on-call on/off and choose which emergencies they take.
export async function saveSos(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: ch } = await supabase.from("channels").select("id,tier,forward_to").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  if (!ch) redirect("/dashboard");
  if (ch.tier !== "pro") redirect("/dashboard?sos=pro#sos");
  const onCall = formData.get("on_call") === "on";
  if (onCall && !ch.forward_to) redirect("/dashboard?sos=nophone#sos");
  const cats = SOS_CATEGORIES.map((c) => c.slug).filter((slug) => formData.get(`cat_${slug}`) === "on");
  if (onCall && !cats.length) redirect("/dashboard?sos=nocats#sos");
  const fees: Record<string, string> = {};
  for (const slug of cats) {
    const v = String(formData.get(`fee_${slug}`) ?? "").trim().slice(0, 40);
    if (v) fees[slug] = v;
  }
  const { error } = await supabase.from("channels").update({ on_call: onCall, sos_categories: cats, sos_fee_ranges: fees }).eq("id", ch.id);
  if (error) redirect("/dashboard?sos=error#sos");
  revalidatePath("/dashboard");
  redirect("/dashboard?sos=saved#sos");
}

// SOS job progress. Tables are server-only, so verify the signed-in owner owns the claim, then use the service role.
async function ownedSosJob(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: ch } = await supabase.from("channels").select("id").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  const id = Number(formData.get("id"));
  const db = supabaseAdmin();
  if (!ch || !db || !Number.isInteger(id)) redirect("/dashboard?tab=schedule#sos");
  return { db, id, channelId: ch.id };
}

export async function sosArrived(formData: FormData) {
  const { db, id, channelId } = await ownedSosJob(formData);
  await db.from("sos_requests").update({ status: "arrived", arrived_at: new Date().toISOString() })
    .eq("id", id).eq("claimed_channel_id", channelId).eq("status", "claimed");
  revalidatePath("/dashboard");
  redirect("/dashboard?sos=arrived#sos");
}

export async function sosDone(formData: FormData) {
  const { db, id, channelId } = await ownedSosJob(formData);
  await db.from("sos_requests").update({ status: "done", done_at: new Date().toISOString() })
    .eq("id", id).eq("claimed_channel_id", channelId).in("status", ["claimed", "arrived"]);
  revalidatePath("/dashboard");
  redirect("/dashboard?sos=done#sos");
}

// Food trucks: "I'm here now" saves where the truck is for a few hours, then it disappears on its own.
export async function truckGoLive(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: ch } = await supabase
    .from("channels").select("id,is_food_truck").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  if (!ch || !ch.is_food_truck) redirect("/dashboard?tab=work&error=save");

  const lat = Number(formData.get("lat"));
  const lng = Number(formData.get("lng"));
  const hours = Math.min(12, Math.max(1, Math.round(Number(formData.get("hours")) || 4)));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    redirect("/dashboard?tab=work&error=location");
  }
  const note = String(formData.get("note") ?? "").trim().slice(0, 120) || null;
  const { error } = await supabase.from("truck_locations").upsert(
    { channel_id: ch.id, lat, lng, note, live_until: new Date(Date.now() + hours * 3_600_000).toISOString(), updated_at: new Date().toISOString() },
    { onConflict: "channel_id" },
  );
  if (error) redirect("/dashboard?tab=work&error=save");
  revalidatePath("/food-trucks");
  redirect("/dashboard?tab=work&truck=live#truck");
}

export async function truckGoOffline() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: ch } = await supabase
    .from("channels").select("id").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  if (ch) await supabase.from("truck_locations").delete().eq("channel_id", ch.id);
  revalidatePath("/food-trucks");
  redirect("/dashboard?tab=work&truck=off#truck");
}
