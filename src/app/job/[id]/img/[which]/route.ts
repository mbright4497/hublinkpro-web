import { jobImage } from "@/lib/job-photos";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; which: string }> }) {
  const { id, which } = await params;
  if (which !== "before" && which !== "after") return new Response(null, { status: 404 });
  const img = await jobImage(id, which).catch(() => null);
  if (!img) return new Response(null, { status: 404 });
  return new Response(img, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex" } });
}
