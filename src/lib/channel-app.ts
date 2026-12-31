import { supabaseServer } from "@/lib/supabase/server";

export const APP_NAVY = "#061021";

// Public facts a Channel's installable app needs. Only live Channels have an app.
export async function liveChannelForApp(slug: string) {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("channels").select("slug,name,tagline,logo_url,status").eq("slug", slug).eq("status", "live").maybeSingle();
  return data as { slug: string; name: string; tagline: string | null; logo_url: string | null; status: string } | null;
}

// "Bright Night Anesthesia" -> "Bright Night" (home-screen labels are cut around 12 characters).
export function shortName(name: string) {
  const n = name.trim();
  if (n.length <= 12) return n;
  const cut = n.slice(0, 12);
  const sp = cut.lastIndexOf(" ");
  return (sp > 3 ? cut.slice(0, sp) : cut).trim();
}
