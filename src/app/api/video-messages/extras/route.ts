import { NextResponse } from "next/server";
import { loadOwned } from "@/lib/video-owner";
import { cleanName, getExtras, getState, removeFile, saveNote, uploadUrl, MAX_FILES } from "@/lib/video-extras";

const no = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(req: Request) {
  const d = await loadOwned(new URL(req.url).searchParams.get("id") ?? "");
  if (!d?.isOwner) return no("Not available.", 403);
  return NextResponse.json(await getExtras(d.v.guid));
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { id?: unknown; action?: unknown; text?: unknown; name?: unknown };
  const d = await loadOwned(String(b.id ?? ""));
  if (!d?.isOwner) return no("Not available.", 403);
  const guid = d.v.guid;
  try {
    if ((b.action === "note" || b.action === "upload") && (await getState(guid)).shown)
      return no("This video is on your public page. Take it off your page first.", 409);
    if (b.action === "note" || b.action === "private") {
      await saveNote(guid, b.action, String(b.text ?? "").trim().slice(0, 2000));
      return NextResponse.json({ ok: true });
    }
    const name = cleanName(String(b.name ?? ""));
    if (!name) return no("Attach a PDF, Word file, JPG or PNG.", 400);
    if (b.action === "upload") {
      const url = await uploadUrl(guid, name);
      return url ? NextResponse.json({ url }) : no(`You can attach up to ${MAX_FILES} files.`, 400);
    }
    if (b.action === "remove") {
      await removeFile(guid, name);
      return NextResponse.json({ ok: true });
    }
    return no("Unknown action.", 400);
  } catch (e) {
    console.error("[HLP-VIDEO] extras failed", String(e));
    return no("That didn't save. Try again.", 500);
  }
}
