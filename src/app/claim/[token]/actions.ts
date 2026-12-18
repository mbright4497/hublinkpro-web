"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isClaimToken } from "@/lib/claims";
import { publishPending, refreshPublicPages } from "@/lib/autopublish";

// The owner presses Claim. The link is single use: the first signed-in owner to press it gets the page.
// Order matters: take the claim first (one atomic update that only works while it is still open), then hand over the
// page, then publish. If handing over fails, the claim is put back so the link still works.
export async function claimPage(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  if (!isClaimToken(token)) redirect("/");
  const back = (e: string) => redirect(`/claim/${token}?e=${e}`);

  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  if (!user) redirect(`/login?claim=${token}`);

  const db = supabaseAdmin();
  if (!db) return back("down");

  // One Channel per owner for now, same as the rest of the dashboard.
  const { data: mine } = await db.from("channels").select("id").eq("owner_id", user.id).limit(1).maybeSingle();
  if (mine) return back("has");

  const { data: taken } = await db
    .from("channel_claims")
    .update({ claimed_at: new Date().toISOString(), claimed_by: user.id })
    .eq("token", token)
    .is("claimed_at", null)
    .select("channel_id")
    .maybeSingle();
  if (!taken) return back("taken");

  const { data: moved, error } = await db
    .from("channels")
    .update({ owner_id: user.id, status: "pending" }) // pending, then publishPending makes it live like a normal Channel
    .eq("id", taken.channel_id)
    .is("owner_id", null)
    .select("id")
    .maybeSingle();
  if (error || !moved) {
    await db.from("channel_claims").update({ claimed_at: null, claimed_by: null }).eq("token", token);
    return back("fail");
  }

  await publishPending({ id: moved.id });
  refreshPublicPages();
  redirect("/dashboard?tab=home&submitted=1");
}
