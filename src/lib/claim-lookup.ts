import { supabaseAdmin } from "@/lib/supabase/admin";

// Public lookup for "is my business already here?". It answers with public facts only
// (name, town, trade). It never returns the private claim token: that token is the key to the page,
// so anyone who could read it could take over a business that is not theirs.

export type UnclaimedMatch = { channelId: number; name: string; city: string | null; category: string | null };

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "");
const digits = (s: string) => s.replace(/\D/g, "");

export async function findUnclaimed(query: string): Promise<UnclaimedMatch[]> {
  const q = query.trim().slice(0, 80);
  const qn = norm(q);
  const qd = digits(q);
  const byPhone = qd.length >= 10;
  if (!byPhone && qn.length < 3) return [];
  const db = supabaseAdmin();
  if (!db) return [];
  const { data } = await db
    .from("channel_claims")
    .select("claimed_at,channels(id,name,city,phone,networks(name))")
    .is("claimed_at", null)
    .limit(500);
  const out: UnclaimedMatch[] = [];
  for (const r of data ?? []) {
    const ch = Array.isArray(r.channels) ? r.channels[0] : r.channels;
    if (!ch) continue;
    const hit = byPhone ? digits(ch.phone ?? "").endsWith(qd.slice(-10)) : norm(ch.name).includes(qn);
    if (!hit) continue;
    const net = Array.isArray(ch.networks) ? ch.networks[0] : ch.networks;
    out.push({ channelId: ch.id, name: ch.name, city: ch.city, category: net?.name ?? null });
    if (out.length >= 5) break;
  }
  return out;
}

export async function unclaimedChannelName(channelId: number): Promise<string | null> {
  const db = supabaseAdmin();
  if (!db) return null;
  const { data } = await db.from("channel_claims").select("claimed_at,channels(name)").eq("channel_id", channelId).is("claimed_at", null).maybeSingle();
  const ch = Array.isArray(data?.channels) ? data?.channels[0] : data?.channels;
  return ch?.name ?? null;
}
