import { NextResponse } from "next/server";
import { liveChannelForApp, shortName, APP_NAVY } from "@/lib/channel-app";

// Each Channel installs as its own app: its name, its logo, and it opens on its own page.
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await liveChannelForApp(slug);
  if (!c) return new NextResponse(null, { status: 404 });
  const base = `/channel/${c.slug}`;
  const body = {
    id: `${base}?source=app`,
    name: c.name.slice(0, 45),
    short_name: shortName(c.name),
    description: c.tagline ?? `${c.name} on HubLinkPro`,
    start_url: `${base}?source=app`,
    scope: base,
    display: "standalone",
    orientation: "portrait",
    background_color: APP_NAVY,
    theme_color: APP_NAVY,
    icons: [
      { src: `${base}/app-icon/192`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${base}/app-icon/512`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${base}/app-icon/512`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return new NextResponse(JSON.stringify(body), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=300, s-maxage=300" },
  });
}
