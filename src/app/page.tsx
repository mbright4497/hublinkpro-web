import type { Metadata } from "next";
import MarketHome from "@/components/MarketHome";
import { getDefaultMarket } from "@/lib/markets";

export const revalidate = 60;

// Pin the homepage canonical to "/" (the layout default resolved it to "/index").
export const metadata: Metadata = {
  title: "HubLinkPro | Local pros and food trucks in the Tri-Cities, TN",
  description:
    "Find local pros and food trucks across the Tri-Cities, Tennessee. Every business has its own page with its real work, and you can contact or book them direct.",
  alternates: { canonical: "/" },
  // Page-level openGraph replaces the layout's, so repeat the fields and pin the url to "/" (it resolved to "/index").
  openGraph: {
    title: "HubLinkPro | Your neighborhood's best, all in one place.",
    description: "Local pros and food trucks across the Tri-Cities, Tennessee. Founding listings are open.",
    type: "website",
    url: "/",
    siteName: "HubLinkPro",
  },
};

export default async function Home() {
  return <MarketHome market={await getDefaultMarket()} />;
}
