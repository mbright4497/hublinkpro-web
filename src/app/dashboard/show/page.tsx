import Link from "next/link";
import { redirect } from "next/navigation";
import VideoLogo from "@/components/VideoLogo";
import { myShows } from "@/lib/show";

export const dynamic = "force-dynamic";
export const metadata = { title: "Jobs people sent me | HubLink Show", robots: { index: false } };

export default async function Shows() {
  const { user, shows } = await myShows();
  if (!user) redirect("/login");
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 60px", color: "#fff" }}>
      <p style={{ margin: "0 0 8px" }}><Link href="/dashboard">← Dashboard</Link></p>
      <h1 style={{ margin: "16px 0 14px" }}><VideoLogo size={58} word="SHOW" /></h1>
      <p className="lead" style={{ fontSize: 14, margin: "0 0 20px" }}>Jobs people filmed and sent you for a quote. Only you can see these.</p>
      {shows.length === 0 && <p className="lead" style={{ fontSize: 14 }}>Nothing yet.</p>}
      <div style={{ display: "grid", gap: 8 }}>
        {shows.map((s) => (
          <Link key={s.guid} href={`/dashboard/show/${s.guid}`} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: 12, border: "1px solid var(--color-line)", borderRadius: 10 }}>
            <span>{s.name}{s.town ? ` · ${s.town}` : ""}</span>
            <span style={{ opacity: 0.7, fontSize: 14 }}>{new Date(s.at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" })}</span>
          </Link>
        ))}
      </div>
    </main>
  );
}
