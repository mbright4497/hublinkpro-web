"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { fmtWhen, tzLabel } from "@/lib/booking";
import { sendEmail, ownerEmail } from "@/lib/notify";
import { renderEmail, requestAlertEmail, requestConfirmEmail, bookingAlertEmail, bookingConfirmEmail } from "@/lib/email-template";
import { SITE_URL } from "@/lib/site";
import { recordRequestReply } from "@/lib/automation";
import { sendConsentedSms } from "@/lib/sms";
import { appointmentIcs, sendViaChannelGmail } from "@/lib/google";
import { logMessage } from "@/lib/msglog";

const BOOKING_CONSENT_TEXT =
  "I agree to receive text messages about this request from the business and from HubLinkPro on its behalf. Message frequency varies. Message and data rates may apply. Reply STOP to opt out, HELP for help. Consent is not a condition of purchase.";

const clip = (v: FormDataEntryValue | null, n: number) => String(v ?? "").trim().slice(0, n);

export async function requestBooking(formData: FormData) {
  const slug = clip(formData.get("slug"), 200);
  const back = `/channel/${encodeURIComponent(slug)}`;

  // Honeypot: real people never fill this hidden field. Pretend success.
  if (clip(formData.get("company_site"), 200)) redirect(`${back}?requested=1#book`);

  const name = clip(formData.get("name"), 120);
  const phone = clip(formData.get("phone"), 30);
  const email = clip(formData.get("email"), 200) || null;
  const service = clip(formData.get("service"), 120) || null;
  const message = clip(formData.get("message"), 2000) || null;
  const preferred_time = clip(formData.get("preferred_time"), 200) || null;
  const consent = formData.get("sms_consent") === "on";

  if (!name || phone.replace(/\D/g, "").length < 7) redirect(`${back}?reqerror=1#book`);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) redirect(`${back}?reqerror=1#book`);

  const supabase = await supabaseServer();
  const { data: ch } = await supabase
    .from("channels")
    .select("id,name,phone,status,owner_id,city,market_id,sms_consent")
    .eq("slug", slug)
    .eq("status", "live")
    .maybeSingle();
  if (!ch) redirect(back);

  const startedAt = Date.now();
  const { error } = await supabase.from("booking_requests").insert({
    channel_id: ch.id,
    name,
    phone,
    email,
    service,
    message,
    preferred_time,
    sms_consent: consent,
    sms_consent_text: consent ? BOOKING_CONSENT_TEXT : null,
    sms_consent_at: consent ? new Date().toISOString() : null,
  });
  if (error) redirect(`${back}?reqerror=1#book`);

  // Speed-to-lead: the owner hears about it and the customer gets a confirmation right away.
  // Best-effort and sent together, so a slow or failed email never blocks the visitor.
  // Each send is recorded in message_log by sendEmail.
  const ownerTo = await ownerEmail(ch.owner_id);
  const lead = { name, phone, email, service, message, preferredTime: preferred_time };
  const confirm = requestConfirmEmail({ lead, channelName: ch.name, channelPhone: ch.phone, channelUrl: `${SITE_URL}/channel/${encodeURIComponent(slug)}` });
  const alert = requestAlertEmail({ lead });
  const [confirmed] = await Promise.all([
    email ? sendEmail({ to: email, subject: confirm.subject, ...renderEmail(confirm.parts), log: { channelId: ch.id, label: "Request confirmation to customer" } }) : Promise.resolve(false),
    ownerTo ? sendEmail({ to: ownerTo, replyTo: email ?? undefined, subject: alert.subject, ...renderEmail(alert.parts), log: { channelId: ch.id, label: "New request alert to owner" } }) : Promise.resolve(false),
    // Texts (off unless SMS_TRANSACTIONAL_ENABLED): only to people who checked their own consent box.
    sendConsentedSms({
      to: phone,
      consent,
      channelId: ch.id,
      label: "Request confirmation text to customer",
      body: `HubLinkPro: Thanks for your ${service ? `${service} ` : ""}request to ${ch.name}. They'll be in touch soon. Msg frequency varies. Reply STOP to opt out, HELP for help.`,
    }),
    sendConsentedSms({
      to: ch.phone,
      consent: !!ch.sms_consent,
      channelId: ch.id,
      label: "New request text to owner",
      body: `HubLinkPro: New request from a${ch.city ? ` ${ch.city}` : ""} customer. See and reply: ${SITE_URL}/dashboard`,
    }),
  ]);
  // Feeds the response-time badge and the public automation feed (real events only).
  if (confirmed) await recordRequestReply({ channelId: ch.id, channelName: ch.name, city: ch.city, marketId: ch.market_id, phone, startedAt });

  // Best-effort hand-off to GoHighLevel. The request is already saved, so this never blocks the visitor.
  if (process.env.HLP_INTAKE_WEBHOOK_URL) {
    try {
      await fetch(process.env.HLP_INTAKE_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "booking-request",
          channel: ch.name,
          channel_slug: slug,
          name,
          phone,
          email,
          service,
          message,
          preferred_time,
          sms_consent: consent,
          sms_consent_text: consent ? BOOKING_CONSENT_TEXT : null,
          received_at: new Date().toISOString(),
        }),
      });
    } catch (e) {
      console.error("[HLP-BOOKING] webhook error", String(e));
    }
  }

  redirect(`${back}?requested=1#book`);
}

// Book a real time slot. The database re-checks the slot is open and blocks double-booking,
// so two people clicking the same time can never both get it.
export async function bookSlot(formData: FormData) {
  const slug = clip(formData.get("slug"), 200);
  const back = `/channel/${encodeURIComponent(slug)}`;
  const slot = clip(formData.get("slot"), 40);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(clip(formData.get("day"), 10)) ? clip(formData.get("day"), 10) : "";
  const dayQ = day ? `day=${day}&` : "";

  // Honeypot: real people never fill this hidden field. Pretend success.
  if (clip(formData.get("company_site"), 200)) redirect(`${back}?requested=1#book`);

  const name = clip(formData.get("name"), 120);
  const phone = clip(formData.get("phone"), 30);
  const email = clip(formData.get("email"), 200) || null;
  const service = clip(formData.get("service"), 120) || null;
  const message = clip(formData.get("message"), 2000) || null;
  const consent = formData.get("sms_consent") === "on";

  const startMs = Date.parse(slot);
  if (!slot || Number.isNaN(startMs)) redirect(`${back}?${dayQ}bkerror=slot#book`);
  if (!name || phone.replace(/\D/g, "").length < 7) redirect(`${back}?${dayQ}bkerror=info&slot=${encodeURIComponent(slot)}#book`);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) redirect(`${back}?${dayQ}bkerror=info&slot=${encodeURIComponent(slot)}#book`);

  const supabase = await supabaseServer();
  const { data: ch } = await supabase
    .from("channels")
    .select("id,name,phone,owner_id,booking_timezone,slot_minutes,city,sms_consent")
    .eq("slug", slug)
    .eq("status", "live")
    .eq("booking_enabled", true)
    .maybeSingle();
  if (!ch) redirect(back);

  const { data: bookingId, error } = await supabase.rpc("book_slot", {
    p_channel_id: ch.id,
    p_start: new Date(startMs).toISOString(),
    p_name: name,
    p_phone: phone,
    p_email: email,
    p_service: service,
    p_message: message,
    p_consent: consent,
    p_consent_text: consent ? BOOKING_CONSENT_TEXT : null,
  });
  if (error || bookingId == null) {
    const m = error?.message ?? "";
    const why = m.includes("slot_taken") ? "taken" : m.includes("too_many") ? "limit" : "error";
    redirect(`${back}?${dayQ}bkerror=${why}#book`);
  }

  const startIso = new Date(startMs).toISOString();
  const when = fmtWhen(startIso, ch.booking_timezone);
  const zone = tzLabel(ch.booking_timezone);

  // Best-effort emails. The booking is already saved.
  let emailed = false;
  const lead = { name, phone, email, service, message };
  if (email) {
    const c = bookingConfirmEmail({ lead, channelName: ch.name, channelPhone: ch.phone, channelUrl: `${SITE_URL}/channel/${encodeURIComponent(slug)}`, when, zone });
    const rendered = renderEmail(c.parts);
    // If the owner connected Google, send from their own Gmail (with an add-to-calendar file).
    // Any problem at all falls through to the normal sender below, so the customer always gets it.
    const viaGmail = await sendViaChannelGmail(ch.id, ch.name, {
      to: email,
      subject: c.subject,
      ...rendered,
      ics: appointmentIcs({ uid: `booking-${bookingId}`, startIso, minutes: ch.slot_minutes ?? 30, title: `Appointment with ${ch.name}`, description: ch.phone ? `Call ${ch.phone} if anything changes.` : undefined }),
    });
    if (viaGmail) {
      emailed = true;
      await logMessage({ channelId: ch.id, label: "Booking confirmation to customer (owner's Gmail)", medium: "email", to: email, subject: c.subject, body: rendered.text, ok: true });
    } else {
      emailed = await sendEmail({ to: email, subject: c.subject, ...rendered, log: { channelId: ch.id, label: "Booking confirmation to customer" } });
    }
  }
  await Promise.all([
    sendConsentedSms({
      to: phone,
      consent,
      channelId: ch.id,
      label: "Booking confirmation text to customer",
      body: `HubLinkPro: Your appointment with ${ch.name} is confirmed for ${when} ${zone}. Reply STOP to opt out, HELP for help.`,
    }),
    sendConsentedSms({
      to: ch.phone,
      consent: !!ch.sms_consent,
      channelId: ch.id,
      label: "New booking text to owner",
      body: `HubLinkPro: New booking from a${ch.city ? ` ${ch.city}` : ""} customer. See and reply: ${SITE_URL}/dashboard`,
    }),
  ]);
  const to = await ownerEmail(ch.owner_id);
  if (to) {
    const a = bookingAlertEmail({ lead, when, zone });
    await sendEmail({ to, replyTo: email ?? undefined, subject: a.subject, ...renderEmail(a.parts), log: { channelId: ch.id, label: "New booking alert to owner" } });
  }

  redirect(`${back}?booked=${encodeURIComponent(startIso)}${emailed ? "&emailed=1" : ""}#book`);
}
