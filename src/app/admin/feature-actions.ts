"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { sendEmail, ownerEmail, SUPPORT_EMAIL } from "@/lib/notify";
import { buildFeatureEmail, featureLabel, FEATURE_EMAILS, type FeatureKey } from "@/lib/feature-email";

const back = (msg: string) => `/admin?view=email&feature=${encodeURIComponent(msg)}`;

export async function sendFeature(formData: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");

  const k = String(formData.get("who")) as FeatureKey;
  if (!Object.hasOwn(FEATURE_EMAILS, k)) redirect(back("Nothing was sent."));
  const m = buildFeatureEmail(k);
  const name = FEATURE_EMAILS[k].name;

  if (formData.get("mode") !== "real") {
    const ok = await sendEmail({ to: ADMIN_EMAIL, ...m, replyTo: SUPPORT_EMAIL, log: { label: `${featureLabel(k)} test to Matt` } });
    redirect(back(ok ? `${name}'s email is in your inbox.` : "The test didn't send."));
  }
  if (formData.get("sure") !== "on") redirect(back("Check the box first. Nothing was sent."));
  const db = supabaseAdmin();
  if (!db) redirect(back("Not set up on this deployment. Nothing was sent."));
  const [sent, ch] = await Promise.all([
    db.from("message_log").select("user_id").eq("label", featureLabel(k)).eq("ok", true).limit(1),
    db.from("channels").select("owner_id").eq("slug", FEATURE_EMAILS[k].slug).maybeSingle(),
  ]);
  if (sent.error || ch.error || !ch.data) redirect(back("Couldn't look them up. Nothing was sent."));
  if (sent.data.length) redirect(back(`${name} already got this one.`));
  const to = await ownerEmail(ch.data.owner_id);
  if (!to) redirect(back(`Couldn't find ${name}'s email. Nothing was sent.`));
  const ok = await sendEmail({ to, ...m, replyTo: SUPPORT_EMAIL, log: { userId: ch.data.owner_id, label: featureLabel(k) } });
  redirect(back(ok ? `Sent to ${name}.` : `The email to ${name} didn't send.`));
}
