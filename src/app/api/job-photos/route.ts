import { NextResponse } from "next/server";
import { ownedChannels } from "@/lib/shout";
import { SITE_URL } from "@/lib/site";
import * as J from "@/lib/job-photos";

const no = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  try {
    if (req.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const { channels } = await ownedChannels();
      const f = await req.formData();
      const ch = channels.find((c) => c.id === Number(f.get("channelId")));
      if (!ch) return no("Log in again and try once more.", 403);
      const after = f.get("after"), before = f.get("before");
      if (!(after instanceof File) || !after.size) return no("Add the after photo.", 400);
      const id = await J.createJob(ch.id, String(f.get("title") ?? "").trim().slice(0, 80), after, before instanceof File && before.size ? before : null);
      return NextResponse.json({ url: `${SITE_URL}/job/${id}` });
    }
    const b = (await req.json().catch(() => ({}))) as { action?: string; id?: string };
    if (b.action !== "show" && b.action !== "hide" && b.action !== "delete") return no("Unknown action.", 400);
    const job = await J.myJob(String(b.id ?? ""));
    if (!job) return no("Not available.", 403);
    if (b.action === "delete") await J.deleteJob(job);
    else await J.setJobShown(job, b.action === "show");
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof J.JobLimit) return no("That's a lot of jobs for one day. Try again tomorrow.", 429);
    if (e instanceof J.BadPhoto) return no("That photo didn't work. Try a different one.", 400);
    console.error("[HLP-JOB]", String(e));
    return no("That didn't work. Try again.", 500);
  }
}
