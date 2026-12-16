// Who has HubLink Video and HubLink Show while we roll them out. Add a Channel slug to turn both on for that member.
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { supabaseServer } from "@/lib/supabase/server";

export const MEMBER_SLUGS = ["chrystal-r-crispin-realtor-qyj4", "cory-smith-meade-tractor-of-johnson-city-be3d"];
// Channels where the Show button asks "What's my home worth?" instead of "Show us the job".
const HOME_SLUGS = new Set(["chrystal-r-crispin-realtor-qyj4"]);
export const homeOn = (slug: string) => HOME_SLUGS.has(slug);

export async function canUseVideo(user: { id: string; email?: string | null }) {
  if (user.email === ADMIN_EMAIL) return true;
  const { data } = await (await supabaseServer()).from("channels").select("id").eq("owner_id", user.id).in("slug", MEMBER_SLUGS).limit(1);
  return !!data?.length;
}
