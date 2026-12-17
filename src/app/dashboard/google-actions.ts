"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { decrypt, googleConfigured } from "@/lib/google";

// Disconnect Google: tell Google to cancel the permission, then delete our copy.
export async function disconnectGoogle() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: ch } = await supabase.from("channels").select("id").eq("owner_id", user.id).order("id").limit(1).maybeSingle();
  const db = supabaseAdmin();
  if (ch && db) {
    const { data: conn } = await db.from("channel_google_connections").select("refresh_token_enc").eq("channel_id", ch.id).maybeSingle();
    if (conn && googleConfigured()) {
      try {
        await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: decrypt(conn.refresh_token_enc) }) });
      } catch {
        // Revoking is best effort; we delete our copy either way.
      }
    }
    await db.from("channel_google_connections").delete().eq("channel_id", ch.id);
  }
  redirect("/dashboard?tab=schedule&google=disconnected#google");
}
