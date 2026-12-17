import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getJob } from "@/lib/job-photos";
import BeforeAfter from "@/components/BeforeAfter";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your finished job | HubLinkPro", robots: { index: false, follow: false } };

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = await getJob(id);
  if (!job) notFound();
  const { data: ch } = (await supabaseAdmin()?.from("channels").select("name,slug,logo_url").eq("id", job.channelId).eq("status", "live").maybeSingle()) ?? { data: null };
  if (!ch) notFound();
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "26px 16px 60px", color: "#fff" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {ch.logo_url && <img src={ch.logo_url} alt="" style={{ width: 52, height: 52, borderRadius: 14, objectFit: "cover" }} />}
        <div>
          <div style={{ fontWeight: 700, fontSize: 18 }}>{ch.name}</div>
          <div style={{ color: "var(--color-muted)", fontSize: 14 }}>sent you photos of the job</div>
        </div>
      </div>
      <BeforeAfter id={job.id} before={job.before} title={job.title} />
      <a className="btn-primary" style={{ display: "flex", justifyContent: "center", marginTop: 20, padding: "14px 16px" }} href={`/channel/${ch.slug}`}>See more from {ch.name}</a>
      <p style={{ textAlign: "center", marginTop: 26, fontSize: 13, color: "var(--color-muted)" }}>Sent with HubLinkPro</p>
    </main>
  );
}
