import { notFound } from "next/navigation";
import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { showOn } from "@/lib/show";
import { homeOn } from "@/lib/video-access";
import ShowForm from "./ShowForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Show us the job | HubLink Show", robots: { index: false } };

export default async function ShowPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!showOn(slug)) notFound();
  const { data: ch } = await (await supabaseServer()).from("channels").select("name,logo_url,phone,social_links").eq("slug", slug).eq("status", "live").maybeSingle();
  if (!ch) notFound();
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 60px", color: "#fff" }}>
      <p style={{ margin: "0 0 18px" }}><Link href={`/channel/${slug}`}>← {ch.name}</Link></p>
      <ShowForm slug={slug} home={homeOn(slug)} name={ch.name} logo={ch.logo_url} firm={homeOn(slug) ? [(ch.social_links as Record<string, string> | null)?.company, ch.phone].filter(Boolean).join(" · ") : ""} />
    </main>
  );
}
