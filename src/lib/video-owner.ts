import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getVideo, parseTitle } from "@/lib/bunny";

// Loads a video message with its owner, and says whether the person asking is that owner.
export async function loadOwned(id: string) {
  const v = await getVideo(id);
  const t = v && parseTitle(v.title);
  const db = supabaseAdmin();
  if (!v || !t || !db) return null;
  const { data: ch } = await db.from("channels").select("owner_id").eq("id", t.channelId).maybeSingle();
  if (!ch?.owner_id) return null;
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  return { v, t, ownerId: ch.owner_id as string, isOwner: user?.id === ch.owner_id };
}
