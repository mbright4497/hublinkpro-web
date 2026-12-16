import { NextResponse } from "next/server";
import { loadOwned } from "@/lib/video-owner";
import { addReply } from "@/lib/video-extras";
import { ownerEmail, sendEmail } from "@/lib/notify";
import { renderEmail } from "@/lib/email-template";

// The person who got the video writes back. Saved on the video and emailed to the sender.
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { id?: unknown; text?: unknown };
  const text = String(b.text ?? "").trim().slice(0, 1000);
  if (!text) return NextResponse.json({ error: "Type your message first." }, { status: 400 });
  const d = await loadOwned(String(b.id ?? ""));
  if (!d) return NextResponse.json({ error: "This video isn't available." }, { status: 404 });
  try {
    if (!(await addReply(d.v.guid, text))) return NextResponse.json({ error: "Give them a call or a text instead." }, { status: 429 });
  } catch (e) {
    console.error("[HLP-VIDEO] reply failed", String(e));
    return NextResponse.json({ error: "That didn't send. Try again." }, { status: 500 });
  }
  const to = await ownerEmail(d.ownerId);
  const who = d.t.to || "Somebody";
  if (to) await sendEmail({ to, subject: `${who} wrote back to your video`, ...renderEmail({
    preheader: text.slice(0, 90),
    heading: `${who} wrote back`,
    paragraphs: [text],
    button: { label: "See it", url: `https://hublinkpro.com/dashboard/video/${d.v.guid}` },
    signoff: false,
    footerNote: "HubLink Video. Somebody replied on a video you sent. Replying to this email won't reach them.",
  }), log: { label: "Video reply" } });
  return NextResponse.json({ ok: true });
}
