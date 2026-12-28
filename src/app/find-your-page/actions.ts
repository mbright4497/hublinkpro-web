"use server";

import { redirect } from "next/navigation";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { FROM } from "@/lib/notify";
import { textEmail } from "@/lib/email-template";
import { unclaimedChannelName } from "@/lib/claim-lookup";

const clip = (v: FormDataEntryValue | null, n: number) => String(v ?? "").trim().slice(0, n);

// An owner asks for their private link. We do NOT show or send it here: a person at the keyboard could be anyone.
// The request goes to the team, who send the link to the contact we already hold for that business.
export async function requestClaimLink(formData: FormData) {
  if (clip(formData.get("company_site"), 200)) redirect("/find-your-page?sent=1"); // honeypot
  const id = Number(clip(formData.get("channel_id"), 12));
  const email = clip(formData.get("email"), 200);
  const phone = clip(formData.get("phone"), 40);
  if (!Number.isInteger(id) || id < 1 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || phone.replace(/\D/g, "").length < 10) redirect("/find-your-page?error=1");
  const name = await unclaimedChannelName(id);
  if (!name) redirect("/find-your-page?error=1");

  if (process.env.RESEND_API_KEY) {
    try {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: FROM,
          to: [process.env.CONTACT_NOTIFY_EMAIL || ADMIN_EMAIL],
          reply_to: email,
          subject: `Claim request: ${name}`,
          ...textEmail(`Claim request: ${name}`, `Someone asked for the private link to the page for ${name}.\n\nEmail: ${email}\nPhone: ${phone}\n\nCheck the phone matches the business before you send the link. Admin lists every private link.`, "Reply to this email to answer them directly."),
        }),
      });
    } catch (e) {
      console.error("[HLP-CLAIM-REQUEST] email error", String(e));
    }
  }
  redirect("/find-your-page?sent=1");
}
