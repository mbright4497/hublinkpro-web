import QRCode from "qrcode";
import { isClaimToken } from "@/lib/claims";
import { supabaseAdmin } from "@/lib/supabase/admin";

// QR for a private claim link, for walking into a shop. The link itself is the key, so only a real, unclaimed token gets one.
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isClaimToken(token)) return new Response("Not found", { status: 404 });
  const db = supabaseAdmin();
  const { data } = db ? await db.from("channel_claims").select("claimed_at").eq("token", token).maybeSingle() : { data: null };
  if (!data || data.claimed_at) return new Response("Not found", { status: 404 });
  const svg = await QRCode.toString(`https://hublinkpro.com/claim/${token}`, { type: "svg", errorCorrectionLevel: "M", margin: 2, color: { dark: "#0b1220", light: "#ffffff" } });
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "private, no-store" } });
}
