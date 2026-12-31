import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { liveChannelForApp, APP_NAVY } from "@/lib/channel-app";

export const runtime = "nodejs";

const SIZES = new Set([180, 192, 512]);

// The Channel's own logo on a clean tile, kept inside the "maskable" safe zone so phones can round it.
// No logo (or one we can't read): the first letter of the business name in the brand orange.
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; size: string }> }) {
  const { slug, size: sizeStr } = await params;
  const size = Number(sizeStr);
  if (!SIZES.has(size)) return new NextResponse(null, { status: 404 });
  const c = await liveChannelForApp(slug);
  if (!c) return new NextResponse(null, { status: 404 });

  let logo: string | null = null;
  if (c.logo_url) {
    try {
      const res = await fetch(c.logo_url, { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const inner = Math.round(size * 0.56);
        const png = await sharp(Buffer.from(await res.arrayBuffer())).resize(inner, inner, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } }).png().toBuffer();
        logo = `data:image/png;base64,${png.toString("base64")}`;
      }
    } catch {
      logo = null;
    }
  }

  const initial = (c.name.trim()[0] ?? "H").toUpperCase();
  const tile = Math.round(size * 0.68);
  const image = new ImageResponse(
    (
      <div style={{ width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center", background: APP_NAVY }}>
        {logo ? (
          <div style={{ width: tile, height: tile, display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff", borderRadius: Math.round(tile * 0.22) }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} width={Math.round(size * 0.56)} height={Math.round(size * 0.56)} alt="" />
          </div>
        ) : (
          <div style={{ width: tile, height: tile, display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg, #fb923c, #d85a30)", borderRadius: Math.round(tile * 0.22), color: "#1a1205", fontSize: Math.round(tile * 0.62), fontWeight: 800 }}>
            {initial}
          </div>
        )}
      </div>
    ),
    { width: size, height: size },
  );
  image.headers.set("Cache-Control", "public, max-age=3600, s-maxage=86400");
  return image;
}
