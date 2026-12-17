import Link from "next/link";
import { redirect } from "next/navigation";
import { libraryId } from "@/lib/bunny";
import { channelShouts, ownedChannels } from "@/lib/shout";
import { Item, NewLink } from "./Manage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shout-outs | HubLinkPro", robots: { index: false } };

export default async function ShoutsPage() {
  const { user, channels } = await ownedChannels();
  if (!user) redirect("/login");
  const all = (await Promise.all(channels.map((c) => channelShouts(c.id)))).flat();
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 60px", color: "#fff" }}>
      <p style={{ margin: "0 0 14px" }}><Link href="/dashboard">← Dashboard</Link></p>
      <h1 style={{ fontSize: 27, margin: "0 0 8px" }}>Shout-outs</h1>
      <p className="lead" style={{ fontSize: 15, margin: "0 0 20px" }}>Send a happy customer a link. They film 30 seconds. Nobody sees it until you put it on your Channel.</p>
      {channels.length === 0
        ? <p className="note">Once your Channel is live, you can ask for shout-outs here.</p>
        : <NewLink channels={channels.map(({ id, name }) => ({ id, name }))} />}
      {channels.length > 0 && <>
        <h2 className="dsec">Sent to you</h2>
        {all.length === 0 && <p className="lead" style={{ fontSize: 14 }}>Nothing yet. They&apos;ll show up here.</p>}
        <div style={{ display: "grid", gap: 22, marginTop: 14 }}>
          {all.map((s) => <Item key={s.guid} guid={s.guid} name={s.name} job={s.job} shown={s.shown} libraryId={libraryId()} />)}
        </div>
      </>}
    </main>
  );
}
