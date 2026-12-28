import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { SITE_URL } from "@/lib/site";
import { emailFromIdToken, encrypt, exchangeCode, googleConfigured, readState } from "@/lib/google";

export const dynamic = "force-dynamic";

// Google sends the owner back here. We trust nothing until: the signed link is ours and fresh,
// the signed-in owner is the same person who started it, and they own that Channel. Then we
// require the send permission to really be granted (they can untick it on Google's screen).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const dash = `${SITE_URL}/dashboard?tab=schedule`;
  const back = (r: string) => NextResponse.redirect(`${dash}&google=${r}#google`);
  if (!googleConfigured()) return back("off");
  if (url.searchParams.get("error")) return back("declined");
  const code = url.searchParams.get("code");
  const st = readState(url.searchParams.get("state") ?? "");
  if (!code || !st) return back("e_state");

  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.id !== st.userId) return back("e_user");
  const { data: ch } = await supabase.from("channels").select("id").eq("id", st.channelId).eq("owner_id", user.id).maybeSingle();
  if (!ch) return back("e_channel");

  const tok = await exchangeCode(code);
  const email = emailFromIdToken(tok?.id_token);
  if (!tok) return back("e_token");
  if (!tok.refresh_token || !email) return back("e_refresh");
  if (!String(tok.scope ?? "").includes("gmail.send")) return back("noperm");

  const db = supabaseAdmin();
  if (!db) return back("e_db");
  const now = new Date().toISOString();
  const { error } = await db.from("channel_google_connections").upsert({
    channel_id: ch.id,
    google_email: email,
    refresh_token_enc: encrypt(tok.refresh_token),
    scope: tok.scope!,
    enabled: true,
    last_error: null,
    connected_at: now,
    updated_at: now,
  });
  if (error) console.error("google connect save failed", error.code, error.message);
  return back(error ? "e_save" : "connected");
}
