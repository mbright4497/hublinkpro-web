import Link from "next/link";
import ShowForm from "@/app/channel/[slug]/show/ShowForm";

export const metadata = {
  title: "What's your home worth? | HubLinkPro",
  description: "Film a quick walkthrough of your home on your phone and get a free home value report.",
  alternates: { canonical: "/home-value" },
};

export default function HomeValuePage() {
  return (
    <main style={{ maxWidth: 480, margin: "0 auto", padding: "20px 16px 60px", color: "#fff" }}>
      <p style={{ margin: "0 0 18px" }}><Link href="/">← Back</Link></p>
      <ShowForm slug="hublinkpro" name="Matt Bright" home />
    </main>
  );
}
