import Link from "next/link";
import { redirect } from "next/navigation";
import { channelJobs } from "@/lib/job-photos";
import { ownedChannels } from "@/lib/shout";
import { Item, NewJob } from "./Manage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Job photos | HubLinkPro", robots: { index: false } };

export default async function JobPhotosPage({ searchParams }: { searchParams: Promise<{ title?: string }> }) {
  const { title = "" } = await searchParams;
  const { user, channels } = await ownedChannels();
  if (!user) redirect("/login");
  const all = (await Promise.all(channels.map((c) => channelJobs(c.id)))).flat();
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 60px", color: "#fff" }}>
      <p style={{ margin: "0 0 14px" }}><Link href="/dashboard">← Dashboard</Link></p>
      <h1 style={{ fontSize: 27, margin: "0 0 8px" }}>Job photos</h1>
      <p className="lead" style={{ fontSize: 15, margin: "0 0 20px" }}>Add a before and after, then text it to your customer. Nothing goes on your Channel until you put it there.</p>
      {channels.length === 0
        ? <p className="note">Once your Channel is live, you can add job photos here.</p>
        : <NewJob initialTitle={String(title).slice(0, 80)} channels={channels.map(({ id, name }) => ({ id, name }))} />}
      {all.length > 0 && <>
        <h2 className="dsec">Your jobs</h2>
        <div style={{ display: "grid", gap: 22, marginTop: 14 }}>
          {all.map((j) => <Item key={j.id} id={j.id} title={j.title} before={j.before} shown={j.shown} />)}
        </div>
      </>}
    </main>
  );
}
