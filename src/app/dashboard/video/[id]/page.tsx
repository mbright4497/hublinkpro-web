import Link from "next/link";
import { notFound } from "next/navigation";
import { loadOwned } from "@/lib/video-owner";
import { watchedAt } from "@/lib/bunny";
import Extras from "../Extras";
import Manage from "./Manage";
import { getState } from "@/lib/video-extras";

export const dynamic = "force-dynamic";
export const metadata = { title: "HubLink Video | HubLinkPro", robots: { index: false } };

export default async function SentVideo({ params }: { params: Promise<{ id: string }> }) {
  const d = await loadOwned((await params).id);
  if (!d?.isOwner) notFound();
  const s = await getState(d.v.guid);
  const to = d.t.to || s.to;
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 60px", color: "#fff" }}>
      <p style={{ margin: "0 0 8px" }}><Link href="/dashboard/video/sent">← My videos</Link></p>
      <h1 style={{ fontSize: 26, margin: "0 0 4px" }}>{to ? `Video for ${to}` : "Your video"}</h1>
      <p className="lead" style={{ fontSize: 14, margin: "0 0 14px" }}>{watchedAt(d.v) ? "Watched" : "Not watched yet"}</p>
      <Link className="btn-ghost" style={{ display: "block", textAlign: "center" }} href={`/v/${d.v.guid}`}>See what they see</Link>
      <Manage id={d.v.guid} saved={s.saved} shown={s.shown} />
      <Extras id={d.v.guid} />
    </main>
  );
}
