import Link from "next/link";
import ShowForm from "@/app/channel/[slug]/show/ShowForm";

export const metadata = {
  title: "Show us the job | HubLinkPro",
  description: "Not sure who to call? Film the job on your phone and we send it to one local pro who can quote it.",
  alternates: { canonical: "/show" },
};

export default async function ShowPage({ searchParams }: { searchParams: Promise<{ urgent?: string }> }) {
  const urgent = (await searchParams).urgent === "1";
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 60px", color: "#fff" }}>
      <p style={{ margin: "0 0 18px" }}><Link href={urgent ? "/sos" : "/"}>← Back</Link></p>
      <ShowForm urgent={urgent} />
    </main>
  );
}
