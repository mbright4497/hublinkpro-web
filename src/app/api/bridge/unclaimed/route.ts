import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { createUnclaimedChannel } from "@/lib/claims";
import { SITE_URL } from "@/lib/site";
import { bridgeAuthorized, networkNameFor, servicesFrom } from "@/lib/bridge";

export const dynamic = "force-dynamic";

// HQ asks for a private page for one approved business. Safe to call twice: the same HQ id returns the same link.
export async function POST(req: Request) {
  if (!bridgeAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: "no" }, { status: 401 });
  const db = supabaseAdmin();
  if (!db) return NextResponse.json({ error: "not set up" }, { status: 503 });

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "bad body" }, { status: 400 }); }
  const str = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : "");
  const ref = str("hqId").slice(0, 80);
  if (!ref) return NextResponse.json({ error: "hqId needed" }, { status: 400 });

  const origin = SITE_URL;

  const { data: existing } = await db.from("channel_claims").select("token,claimed_at").eq("source", "hq").eq("source_ref", ref).maybeSingle();
  if (existing) {
    if (existing.claimed_at) return NextResponse.json({ error: "already claimed" }, { status: 409 });
    return NextResponse.json({ ok: true, url: `${origin}/claim/${existing.token}`, existing: true });
  }

  const category = str("category");
  const { data: net } = await db.from("networks").select("id").eq("name", networkNameFor(category)).maybeSingle();
  if (!net) return NextResponse.json({ error: "category not mapped" }, { status: 422 });

  const r = await createUnclaimedChannel({
    name: str("name"),
    networkId: net.id,
    city: str("city"),
    phone: str("phone"),
    services: servicesFrom(category),
    website: str("website") || null,
    source: "hq",
    sourceRef: ref,
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 422 });
  return NextResponse.json({ ok: true, url: `${origin}/claim/${r.token}` });
}
