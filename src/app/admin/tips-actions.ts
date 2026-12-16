"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { sendEmail, SUPPORT_EMAIL } from "@/lib/notify";
import { buildTips, TIPS_LABEL } from "@/lib/tips";

const back = (msg: string) => `/admin?view=email&tips=${encodeURIComponent(msg)}`;

async function admin() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.email !== ADMIN_EMAIL) redirect("/");
  return user;
}

export async function testTips() {
  const me = await admin();
  const m = buildTips(me.id, true);
  const ok = await sendEmail({ to: ADMIN_EMAIL, ...m, replyTo: SUPPORT_EMAIL, log: { label: "Tips email (test to Matt)" } });
  redirect(back(ok ? "Test sent to you. Check your inbox." : "The test didn't send."));
}

export async function sendTips(formData: FormData) {
  await admin();
  if (formData.get("sure") !== "on") redirect(back("Check the box first. Nothing was sent."));
  const db = supabaseAdmin();
  if (!db || !process.env.CRON_SECRET) redirect(back("Not set up on this deployment. Nothing was sent."));

  const users: { id: string; email: string }[] = [];
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) redirect(back("Couldn't load the list. Nothing was sent."));
    for (const u of data.users) if (u.email && u.email_confirmed_at && u.email !== ADMIN_EMAIL) users.push({ id: u.id, email: u.email });
    if (data.users.length < 200) break;
  }
  // If either list can't be read, stop: guessing could email someone who opted out or already got it.
  const [out, sent, chans] = await Promise.all([
    db.from("signup_nudges").select("user_id").eq("kind", "optout"),
    db.from("message_log").select("user_id").eq("label", TIPS_LABEL).eq("ok", true),
    db.from("channels").select("owner_id"),
  ]);
  if (out.error || sent.error || chans.error) redirect(back("Couldn't check who to skip. Nothing was sent."));
  const skip = new Set([...out.data, ...sent.data].map((r) => r.user_id));
  const owners = new Set(chans.data.map((r) => r.owner_id));
  const todo = users.filter((u) => !skip.has(u.id));

  let ok = 0, failed = 0;
  const start = Date.now();
  for (const u of todo.slice(0, 80)) {
    if (Date.now() - start > 45_000) break; // stay inside the function time limit; press again for the rest
    if (await sendEmail({ to: u.email, ...buildTips(u.id, owners.has(u.id)), replyTo: SUPPORT_EMAIL, log: { userId: u.id, label: TIPS_LABEL } })) ok++;
    else failed++;
    await new Promise((r) => setTimeout(r, 600)); // Resend allows 2 a second
  }
  const left = todo.length - ok - failed;
  redirect(back(`Sent ${ok}.${failed ? ` ${failed} failed.` : ""}${left ? ` ${left} left, press send again.` : ""}`));
}
