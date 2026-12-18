import { randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { parseServices, starterCopy } from "@/lib/starter";
import { SOCIALS, hostMatches } from "@/lib/media";

// Unclaimed pages. A Channel with no owner, kept as a private draft, shown only at /claim/<token>.
// Everything here uses the service key, so it is server-only and the caller must already be trusted (admin or a signed batch).

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "channel";

export const newClaimToken = () => randomBytes(24).toString("base64url");
export const isClaimToken = (t: string) => /^[A-Za-z0-9_-]{24,64}$/.test(t);

export type UnclaimedInput = {
  name: string;
  networkId: number;
  city: string;
  phone: string;
  services: string; // comma separated, same as the quick start form
  rating?: number | null;
  ratingCount?: number | null;
  website?: string | null;
  socials?: Record<string, string>; // facebook, instagram, youtube ... only kept when the link really is that site
  source: string;
  sourceRef?: string | null;
};

export async function createUnclaimedChannel(
  input: UnclaimedInput,
): Promise<{ ok: true; id: number; slug: string; token: string } | { ok: false; error: string }> {
  const db = supabaseAdmin();
  if (!db) return { ok: false, error: "The service key is not set on this deployment." };

  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 100);
  const city = input.city.replace(/\s+/g, " ").trim().slice(0, 60);
  const phone = input.phone.trim().slice(0, 30);
  const services = parseServices(input.services);
  if (!name || !city || !input.networkId) return { ok: false, error: "Name, category and city are required." };
  if (phone.replace(/\D/g, "").length < 10) return { ok: false, error: "A 10 digit phone number is required." };

  const rating = input.rating != null && input.rating >= 1 && input.rating <= 5 ? Math.round(input.rating * 10) / 10 : null;
  const ratingCount = rating != null && input.ratingCount != null && input.ratingCount > 0 ? Math.floor(input.ratingCount) : null;

  const social_links: Record<string, string> = {};
  for (const sc of SOCIALS) {
    const v = input.socials?.[sc.key]?.trim();
    if (v && /^https:\/\//i.test(v) && v.length <= 300 && hostMatches(v, sc.hosts)) social_links[sc.key] = v;
  }
  const site = input.website?.trim();
  const website = site && /^https:\/\//i.test(site) && site.length <= 300 ? site : null;

  const copy = starterCopy({ name, services, city });
  const slug = `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`;
  const { data: made, error } = await db
    .from("channels")
    .insert({
      owner_id: null,
      slug,
      name,
      network_id: input.networkId,
      services,
      city,
      phone,
      tagline: copy.tagline,
      description: copy.description,
      social_links,
      website,
      status: "draft", // never "pending": pending pages go live on first visit
    })
    .select("id")
    .single();
  if (error || !made) return { ok: false, error: `Could not create the page: ${error?.message ?? "unknown error"}` };

  const token = newClaimToken();
  const { error: claimError } = await db.from("channel_claims").insert({
    channel_id: made.id,
    token,
    source: input.source.slice(0, 40),
    source_ref: input.sourceRef?.slice(0, 80) ?? null,
    google_rating: rating,
    google_rating_count: ratingCount,
  });
  if (claimError) {
    await db.from("channels").delete().eq("id", made.id); // no half-made pages
    return { ok: false, error: `Could not create the claim link: ${claimError.message}` };
  }
  return { ok: true, id: made.id, slug, token };
}

export type ClaimView = {
  token: string;
  claimedAt: string | null;
  rating: number | null;
  ratingCount: number | null;
  channel: {
    id: number;
    name: string;
    city: string | null;
    phone: string | null;
    website: string | null;
    socials: Record<string, string>;
    services: string[] | null;
    tagline: string | null;
    description: string | null;
    heroImageUrl: string | null;
    logoUrl: string | null;
    category: string | null;
  };
};

// Looks up one page by its private token. Returns null for anything that is not a real token, so the page can 404.
export async function loadClaim(token: string): Promise<ClaimView | null> {
  if (!isClaimToken(token)) return null;
  const db = supabaseAdmin();
  if (!db) return null;
  const { data } = await db
    .from("channel_claims")
    .select("token,claimed_at,google_rating,google_rating_count,channels(id,name,city,phone,website,social_links,services,tagline,description,hero_image_url,logo_url,networks(name))")
    .eq("token", token)
    .maybeSingle();
  if (!data) return null;
  const ch = Array.isArray(data.channels) ? data.channels[0] : data.channels;
  if (!ch) return null;
  const net = Array.isArray(ch.networks) ? ch.networks[0] : ch.networks;
  return {
    token: data.token,
    claimedAt: data.claimed_at,
    rating: data.google_rating != null ? Number(data.google_rating) : null,
    ratingCount: data.google_rating_count,
    channel: {
      id: ch.id,
      name: ch.name,
      city: ch.city,
      phone: ch.phone,
      website: ch.website ?? null,
      socials: (ch.social_links as Record<string, string> | null) ?? {},
      services: ch.services,
      tagline: ch.tagline,
      description: ch.description,
      heroImageUrl: ch.hero_image_url,
      logoUrl: ch.logo_url,
      category: net?.name ?? null,
    },
  };
}

// Admin list of pages that still have no owner.
export async function listUnclaimed(): Promise<{ id: number; name: string; city: string | null; token: string; source: string | null; createdAt: string; claimedAt: string | null }[]> {
  const db = supabaseAdmin();
  if (!db) return [];
  const { data } = await db
    .from("channel_claims")
    .select("token,source,created_at,claimed_at,channels(id,name,city)")
    .order("created_at", { ascending: false })
    .limit(100);
  return (data ?? []).flatMap((r) => {
    const ch = Array.isArray(r.channels) ? r.channels[0] : r.channels;
    return ch ? [{ id: ch.id, name: ch.name, city: ch.city, token: r.token, source: r.source, createdAt: r.created_at, claimedAt: r.claimed_at }] : [];
  });
}
