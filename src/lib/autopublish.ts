import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { sendEmail } from "@/lib/notify";
import { renderEmail } from "@/lib/email-template";
import { SITE_URL } from "@/lib/site";

// A Channel is live the moment its owner presses Publish. No approval step; Matt gets told and can pause it.
// Only ever moves pending -> live, so drafts stay private and a paused Channel stays paused.
// Server-only: the caller must have checked the owner, or be publishing a row already marked pending.
export async function publishPending(match: { id: number } | { slug: string }): Promise<boolean> {
  const db = supabaseAdmin();
  if (!db) return false;
  let q = db.from("channels").update({ status: "live" }).eq("status", "pending");
  q = "id" in match ? q.eq("id", match.id) : q.eq("slug", match.slug);
  const { data, error } = await q.select("id,name,slug");
  if (error) { console.error("[auto-publish]", error.message); return false; }
  const ch = data?.[0];
  if (!ch) return false;
  const url = `${SITE_URL}/channel/${ch.slug}`;
  await sendEmail({
    to: ADMIN_EMAIL,
    subject: `${ch.name} just went live`,
    ...renderEmail({
      heading: `${ch.name} just went live`,
      paragraphs: [`${ch.name} just published their Channel.`, `If it shouldn't be up, pause it here: ${SITE_URL}/admin?f=live`],
      button: { label: "See their Channel", url },
      signoff: false,
    }),
    log: { label: "Channel went live (to Matt)" },
  }).catch(() => false);
  return true;
}

export function refreshPublicPages() {
  revalidatePath("/");
  revalidatePath("/channel", "layout");
}
