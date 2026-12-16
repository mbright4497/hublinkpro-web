import { fetchAsset, getVideo, parseTitle } from "@/lib/bunny";
import { toGif } from "@/lib/video-preview";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await getVideo((await params).id);
  const notYet = new Response("Not ready", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!v || !parseTitle(v.title) || v.status !== 4) return notYet;
  const src = await fetchAsset(v.guid, "preview.webp");
  if (!src) return notYet;
  try {
    return new Response(new Uint8Array(await toGif(src, !new URL(req.url).searchParams.has("clean"))), { headers: { "Content-Type": "image/gif", "Cache-Control": "public, max-age=86400, s-maxage=604800" } });
  } catch (e) {
    console.error("[HLP-VIDEO] gif failed", String(e));
    return notYet;
  }
}
