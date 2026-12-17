// Still frame for a shout-out the owner has put on their Channel. Anything not approved is a 404.
import { fetchAsset } from "@/lib/bunny";
import { isShown } from "@/lib/shout";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await isShown(id).catch(() => false))) return new Response(null, { status: 404 });
  const img = await fetchAsset(id, "thumbnail.jpg");
  if (!img) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(img), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300" } });
}
