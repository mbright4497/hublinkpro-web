import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getInvite } from "@/lib/shout";
import ShoutForm from "./ShoutForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Give a shout-out | HubLinkPro", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function ShoutPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await getInvite(token);
  if (!inv) notFound();
  const { data: ch } = (await supabaseAdmin()?.from("channels").select("name,logo_url").eq("id", inv.channelId).eq("status", "live").maybeSingle()) ?? { data: null };
  if (!ch) notFound();
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "26px 16px 60px", color: "#fff" }}>
      <ShoutForm token={token} business={ch.name} logo={ch.logo_url} first={inv.name} done={inv.done} />
    </main>
  );
}
