import { NextResponse } from "next/server";
import { loadOwned } from "@/lib/video-owner";
import { deleteVideo, makeTitle, setTitle } from "@/lib/bunny";
import { getExtras, getState, purge, setOnPage, setState } from "@/lib/video-extras";

const no = (error: string, status: number) => NextResponse.json({ error }, { status });

// Owner actions on a sent video: save/unsave, show on or take off the Channel page, delete.
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { id?: unknown; action?: unknown };
  const d = await loadOwned(String(b.id ?? ""));
  if (!d?.isOwner) return no("Not available.", 403);
  const { guid } = d.v;
  const ch = d.t.channelId;
  try {
    const s = await getState(guid);
    switch (b.action) {
      case "save":
      case "unsave":
        await setState(guid, { ...s, saved: b.action === "save" });
        break;
      case "show": {
        if (d.v.status !== 3 && d.v.status !== 4) return no("Give it a minute to finish processing, then try again.", 409);
        const x = await getExtras(guid);
        if (x.note || x.files.length) return no("This one has a note or paperwork meant for one person. Take those off first, or record a new one for your page.", 409);
        const to = d.t.to || s.to;
        // Name comes off before the video goes public.
        await setState(guid, { saved: true, shown: true, to });
        await setTitle(guid, makeTitle(ch, ""));
        await setOnPage(ch, guid, true);
        break;
      }
      case "hide":
        await setOnPage(ch, guid, false);
        if (s.to) await setTitle(guid, makeTitle(ch, s.to));
        await setState(guid, { ...s, shown: false });
        break;
      case "delete":
        if (s.shown) await setOnPage(ch, guid, false);
        await deleteVideo(guid);
        await purge(guid);
        break;
      default:
        return no("Unknown action.", 400);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[HLP-VIDEO] manage failed", String(b.action), String(e));
    return no("That didn't work. Try again.", 500);
  }
}
