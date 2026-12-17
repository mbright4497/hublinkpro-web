import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { libraryId } from "@/lib/bunny";
import { getAnswer, getQuote, money } from "@/lib/quotes";
import QuoteView from "./QuoteView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your quote | HubLinkPro", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = await getQuote(id);
  if (!q) notFound();
  const { data: ch } = (await supabaseAdmin()?.from("channels").select("name,logo_url,owner_id").eq("id", q.channelId).eq("status", "live").maybeSingle()) ?? { data: null };
  if (!ch) notFound();
  const [ans, { data: { user } }] = await Promise.all([getAnswer(id), (await supabaseServer()).auth.getUser()]);
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "26px 16px 60px", color: "#fff" }}>
      <QuoteView id={id} business={ch.name} logo={ch.logo_url} name={q.name} what={q.what} price={money(q.amount)} guid={q.guid ?? null} libraryId={libraryId()} answered={ans?.answer ?? null} owner={!!user && user.id === ch.owner_id} />
    </main>
  );
}
