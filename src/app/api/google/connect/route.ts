import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/site";
import { authUrl, googleConfigured, signState } from "@/lib/google";

export const dynamic = "force-dynamic";

// The owner presses Connect Google in their dashboard. We check they are signed in and own a
// Channel, then send them to Google's own Allow screen. Nothing is saved until they come back.
export async function GET() {
  const dash = `${SITE_URL}/dashboard?tab=schedule`;
  if (!googleConfigured()) return NextResponse.redirect(`${dash}&google=off#google`);
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${SITE_URL}/login`);
  const { data: ch } = await supabase.from("channels").select("id").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  if (!ch) return NextResponse.redirect(`${dash}&google=error#google`);
  return NextResponse.redirect(authUrl(signState(ch.id, user.id)));
}
