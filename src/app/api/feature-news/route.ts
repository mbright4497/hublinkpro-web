// Sends whatever is already approved in NEWS to members who haven't had it. Safe to call more than once,
// takes no input and returns only counts, so it needs no secret.
import { NextResponse } from "next/server";
import { sendFeatureNews } from "@/lib/feature-news";

export const maxDuration = 60;

export async function POST() {
  try {
    return NextResponse.json(await sendFeatureNews());
  } catch (e) {
    console.error("[HLP-NEWS]", String(e));
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
