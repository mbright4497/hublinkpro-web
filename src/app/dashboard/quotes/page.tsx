import Link from "next/link";
import { redirect } from "next/navigation";
import { channelQuotes, money } from "@/lib/quotes";
import { ownedChannels } from "@/lib/shout";
import { Item, NewQuote } from "./Manage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Quotes | HubLinkPro", robots: { index: false } };

export default async function QuotesPage() {
  const { user, channels } = await ownedChannels();
  if (!user) redirect("/login");
  const all = (await Promise.all(channels.map((c) => channelQuotes(c.id)))).flat();
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 60px", color: "#fff" }}>
      <p style={{ margin: "0 0 14px" }}><Link href="/dashboard">← Dashboard</Link></p>
      <h1 style={{ fontSize: 27, margin: "0 0 8px" }}>Send a quote</h1>
      <p className="lead" style={{ fontSize: 15, margin: "0 0 20px" }}>Who it&apos;s for, what the job is, how much. Add a video if you want, then text it.</p>
      {channels.length === 0
        ? <p className="note">Once your Channel is live, you can send quotes here.</p>
        : <NewQuote channels={channels.map(({ id, name }) => ({ id, name }))} />}
      {all.length > 0 && <>
        <h2 className="dsec">Your quotes</h2>
        <div style={{ display: "grid", gap: 14, marginTop: 14 }}>
          {all.map((q) => <Item key={q.id} id={q.id} name={q.name} what={q.what} price={money(q.amount)} answer={q.answer} opens={q.opens} questions={q.questions} />)}
        </div>
      </>}
    </main>
  );
}
