import { NextResponse, after } from "next/server";
import { loadOwned } from "@/lib/video-owner";
import { fileUrl, markOpened } from "@/lib/video-extras";
import { ownerEmail, sendEmail } from "@/lib/notify";
import { renderEmail } from "@/lib/email-template";

// Opens one attachment. The first time somebody other than the sender opens it, the sender hears about it.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; name: string }> }) {
  const p = await params;
  const name = decodeURIComponent(p.name);
  const d = await loadOwned(p.id);
  const url = d && (await fileUrl(d.v.guid, name));
  if (!d || !url) return new NextResponse("That file isn't available.", { status: 404 });
  if (!d.isOwner)
    after(async () => {
      if (!(await markOpened(d.v.guid, name))) return;
      const to = await ownerEmail(d.ownerId);
      const who = d.t.to || "Somebody";
      if (to) await sendEmail({ to, subject: `${who} just opened ${name}`, ...renderEmail({
        preheader: "Good time to call them.",
        heading: `${who} just opened ${name}`,
        paragraphs: ["They're looking at the paperwork you sent.", "Good time to call them."],
        button: { label: "See it", url: `https://hublinkpro.com/dashboard/video/${d.v.guid}` },
        signoff: false,
        footerNote: "HubLink Video. You get this the first time somebody opens a file you attached.",
      }), log: { label: "Video file opened" } });
    });
  return NextResponse.redirect(url, 302);
}
