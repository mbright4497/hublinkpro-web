import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { sendEmail, SUPPORT_EMAIL } from "@/lib/notify";
import { buildNudge, type Candidate } from "@/lib/nudge";
import { renderEmail } from "@/lib/email-template";
import { etToday } from "@/lib/briefing";
import { sendFeatureNews } from "@/lib/feature-news";
import { buildSetupReport, type ReportUser, type ReportChannel, type ReportNudge } from "@/lib/setupreport";

export const dynamic = "force-dynamic";

// Runs daily from Vercel Cron (vercel.json). Vercel sends "Authorization: Bearer $CRON_SECRET".
// Nothing is emailed unless NUDGES_ENABLED=true; otherwise it only reports who WOULD get an email.
// Add ?dry=1 to force a dry run.
// After the nudges it also builds a daily setup report for Matt (who is new, who is stuck, what is missing).
// That email only goes out when SETUP_REPORT_ENABLED=true; otherwise the numbers just appear in this response.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const db = supabaseAdmin();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set" }, { status: 503 });

  const live = process.env.NUDGES_ENABLED === "true" && new URL(req.url).searchParams.get("dry") !== "1";
  const result: { live: boolean; sent: { kind: string; email: string }[]; wouldSend: { kind: string; email: string; hasChannel: boolean }[]; failed: string[]; report?: unknown } = {
    live, sent: [], wouldSend: [], failed: [],
  };
  let budget = 25; // cap per run

  for (const kind of ["day1", "day5"] as const) {
    const { data, error } = await db.rpc("signup_nudge_candidates", { p_kind: kind, p_admin_email: ADMIN_EMAIL });
    if (error) { result.failed.push(`${kind}: ${error.message}`); continue; }
    for (const c of (data ?? []) as Candidate[]) {
      if (!live) { result.wouldSend.push({ kind, email: c.email, hasChannel: c.has_channel }); continue; }
      if (budget-- <= 0) break;
      // Claim first (unique user_id+kind), so two overlapping runs can never both send.
      const { error: claimErr } = await db.from("signup_nudges").insert({ user_id: c.user_id, kind });
      if (claimErr) continue;
      const { subject, text, html } = buildNudge(kind, c);
      const ok = await sendEmail({ to: c.email, subject, text, html, replyTo: SUPPORT_EMAIL, log: { userId: c.user_id, label: `Signup nudge (${kind})` } });
      if (ok) result.sent.push({ kind, email: c.email });
      else {
        await db.from("signup_nudges").delete().eq("user_id", c.user_id).eq("kind", kind); // let tomorrow retry
        result.failed.push(`${kind}: send failed for ${c.email}`);
      }
    }
  }

  // Setup report for Matt. Isolated: a problem here must never undo or hide the nudges above.
  try {
    const REPORT_LABEL = "Setup report to Matt";
    const reportLive = process.env.SETUP_REPORT_ENABLED === "true" && new URL(req.url).searchParams.get("dry") !== "1";
    const users: ReportUser[] = [];
    for (let page = 1; page <= 10; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw new Error(error.message);
      for (const u of data.users) users.push({ id: u.id, email: u.email ?? "", created_at: u.created_at, email_confirmed_at: u.email_confirmed_at ?? null });
      if (data.users.length < 200) break;
    }
    const [{ data: channels }, { data: nudges }] = await Promise.all([
      db.from("channels").select("owner_id,name,status,logo_url,phone,services,video_url,video_file_url,updated_at"),
      db.from("signup_nudges").select("user_id,kind"),
    ]);
    const now = new Date();
    const rep = buildSetupReport({ users, channels: (channels ?? []) as ReportChannel[], nudges: (nudges ?? []) as ReportNudge[], adminEmail: ADMIN_EMAIL, nudgesLive: process.env.NUDGES_ENABLED === "true", nowMs: now.getTime() });
    result.report = { live: reportLive, subject: rep.subject, stats: rep.stats };
    if (reportLive) {
      const { data: already } = await db.from("message_log").select("id").eq("label", REPORT_LABEL).gte("created_at", etToday(now).startIso).limit(1);
      if (!already?.length) await sendEmail({ to: ADMIN_EMAIL, subject: rep.subject, ...renderEmail(rep.parts), log: { label: REPORT_LABEL } });
    }
  } catch (e) {
    result.failed.push(`setup report: ${e instanceof Error ? e.message : "failed"}`);
  }
  // Feature emails held back by the once-a-week rule go out here when their week is up.
  if (new URL(req.url).searchParams.get("dry") !== "1") {
    try { await sendFeatureNews(); }
    catch (e) { result.failed.push(`feature news: ${e instanceof Error ? e.message : "failed"}`); }
  }
  return NextResponse.json(result);
}
