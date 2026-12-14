// Daily setup report for Matt: who signed up, who is stuck, and what each is missing. Server-only.
// Plain database facts, no AI. Built as a pure function so it can be tested without a database.
import { SITE_URL } from "@/lib/site";
import type { EmailParts } from "@/lib/email-template";

export type ReportUser = { id: string; email: string; created_at: string; email_confirmed_at: string | null };
export type ReportChannel = {
  owner_id: string; name: string | null; status: string | null;
  logo_url: string | null; phone: string | null; services: string[] | null;
  video_url: string | null; video_file_url: string | null; updated_at: string | null;
};
export type ReportNudge = { user_id: string; kind: string };

const DAY = 86_400_000;
const MAX_STUCK_LISTED = 15;

function missingList(c: ReportChannel | undefined): string[] {
  if (!c) return ["Channel not started"];
  const m: string[] = [];
  if (!c.name) m.push("name");
  if (!c.phone) m.push("phone");
  if (!c.services || c.services.length === 0) m.push("services");
  if (!c.logo_url) m.push("logo");
  if (!c.video_url && !c.video_file_url) m.push("video");
  return m;
}

export function buildSetupReport(o: {
  users: ReportUser[];
  channels: ReportChannel[];
  nudges: ReportNudge[];
  adminEmail: string;
  nudgesLive: boolean;
  nowMs: number;
}): { subject: string; parts: EmailParts; stats: { new24h: number; week: number; weekSubmitted: number; stuck: number } } {
  const byOwner = new Map<string, ReportChannel>();
  for (const c of o.channels) byOwner.set(c.owner_id, c);
  const nudgeKinds = new Map<string, Set<string>>();
  for (const n of o.nudges) (nudgeKinds.get(n.user_id) ?? nudgeKinds.set(n.user_id, new Set()).get(n.user_id)!).add(n.kind);

  // Only confirmed accounts that are not the founder.
  const people = o.users.filter((u) => u.email_confirmed_at && u.email.toLowerCase() !== o.adminEmail.toLowerCase());
  const age = (u: ReportUser) => o.nowMs - new Date(u.created_at).getTime();
  const submitted = (u: ReportUser) => {
    const c = byOwner.get(u.id);
    return !!c && c.status !== "draft";
  };

  const new24h = people.filter((u) => age(u) < DAY).length;
  const week = people.filter((u) => age(u) < 7 * DAY);
  // Only people old enough to have had two days, so a signup from this morning doesn't count against us.
  const weekSettled = week.filter((u) => age(u) >= 2 * DAY);
  const weekSubmitted = weekSettled.filter(submitted).length;

  const stuck = people
    .filter((u) => age(u) >= DAY && age(u) < 30 * DAY && !submitted(u))
    .sort((a, b) => age(a) - age(b));

  const lines = stuck.slice(0, MAX_STUCK_LISTED).map((u) => {
    const c = byOwner.get(u.id);
    const days = Math.floor(age(u) / DAY);
    const kinds = nudgeKinds.get(u.id);
    const mail = kinds?.has("optout") ? "opted out of emails" : kinds && kinds.size ? `emailed ${[...kinds].filter((k) => k !== "optout").sort().join(" + ")}` : "no email yet";
    const label = c?.name ? `${c.name} (${u.email})` : u.email;
    return `${label}: day ${days}, missing ${missingList(c).join(", ")}; ${mail}`;
  });
  if (stuck.length > MAX_STUCK_LISTED) lines.push(`…and ${stuck.length - MAX_STUCK_LISTED} more in Admin.`);

  const share = weekSettled.length ? `${weekSubmitted} of ${weekSettled.length}` : "none old enough yet";
  const paragraphs = [
    `New confirmed signups in the last 24 hours: ${new24h}. Signups in the last 7 days: ${week.length}.`,
    `Of the ${weekSettled.length} from the last 7 days that are at least 2 days old, ${share} have submitted or published a Channel. (This counts anyone no longer in draft. We don't record the publish date, so it's a snapshot, not a strict 48-hour number.)`,
    o.nudgesLive
      ? "Help emails (day 1 and day 5) are ON."
      : "Help emails (day 1 and day 5) are OFF. Nobody is being nudged until NUDGES_ENABLED is set to true in Vercel.",
    stuck.length ? `Stuck right now (${stuck.length}):` : "Nobody is stuck right now.",
  ];

  return {
    subject: `HubLinkPro setup report: ${new24h} new, ${stuck.length} stuck`,
    parts: {
      preheader: `${new24h} new in 24 hours, ${stuck.length} stuck.`,
      heading: "Setup report",
      paragraphs,
      bullets: lines.length ? lines : undefined,
      button: { label: "Open Admin", url: `${SITE_URL}/admin` },
      signoff: false,
      footerNote: "This goes only to you. Turn it off by removing SETUP_REPORT_ENABLED in Vercel.",
    },
    stats: { new24h, week: week.length, weekSubmitted, stuck: stuck.length },
  };
}
