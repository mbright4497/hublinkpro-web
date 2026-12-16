import { fetchAsset, getVideo, parseTitle } from "@/lib/bunny";
import { toPoster } from "@/lib/video-preview";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await getVideo((await params).id);
  const notYet = new Response("Not ready", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!v || !parseTitle(v.title) || v.status < 3 || v.status > 4) return notYet;
  const src = await fetchAsset(v.guid, "thumbnail.jpg");
  if (!src) return notYet;
  try {
    return new Response(new Uint8Array(await toPoster(src, !new URL(req.url).searchParams.has("clean"))), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600" } });
  } catch (e) {
    console.error("[HLP-VIDEO] poster failed", String(e));
    return notYet;
  }
}
