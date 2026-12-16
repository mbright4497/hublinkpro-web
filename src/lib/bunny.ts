// Server-only helpers for Bunny Stream (video messages). The API key never leaves the server:
// browsers upload with a short-lived signature scoped to one video.
import { createHash } from "node:crypto";

const API = "https://video.bunnycdn.com";
const lib = () => process.env.BUNNY_STREAM_LIBRARY_ID?.trim() ?? "";
const key = () => process.env.BUNNY_STREAM_API_KEY?.trim() ?? "";

export const MAX_SECONDS = 180;
export const MONTHLY_CAP = 20;
export const bunnyReady = () => !!lib() && !!key();
export const libraryId = lib;
export const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type BunnyVideo = {
  guid: string; title: string; status: number; dateUploaded: string;
  metaTags?: { property: string; value: string }[] | null;
};

async function call(path: string, init?: RequestInit) {
  return fetch(`${API}/library/${lib()}${path}`, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    headers: { AccessKey: key(), "Content-Type": "application/json", Accept: "application/json" },
  });
}

// The owning Channel and the recipient's first name live in the video title: "ch12|Sarah".
export const makeTitle = (channelId: number, to: string) => `ch${channelId}|${to}`;
export function parseTitle(title: string) {
  const m = /^ch(\d+)\|(.*)$/.exec(title);
  return m ? { channelId: Number(m[1]), to: m[2] } : null;
}
export const watchedAt = (v: BunnyVideo) => v.metaTags?.find((t) => t.property === "watched")?.value ?? null;

export async function getVideo(guid: string): Promise<BunnyVideo | null> {
  if (!bunnyReady() || !GUID.test(guid)) return null;
  const res = await call(`/videos/${guid}`);
  return res.ok ? ((await res.json()) as BunnyVideo) : null;
}

export async function listVideos(channelId: number): Promise<BunnyVideo[]> {
  const prefix = `ch${channelId}|`;
  const res = await call(`/videos?itemsPerPage=100&orderBy=date&search=${encodeURIComponent(prefix)}`);
  if (!res.ok) throw new Error(`Bunny list ${res.status}`);
  const { items } = (await res.json()) as { items: BunnyVideo[] };
  return items.filter((v) => v.title.startsWith(prefix));
}

export async function createVideo(title: string) {
  const res = await call(`/videos`, { method: "POST", body: JSON.stringify({ title }) });
  if (!res.ok) throw new Error(`Bunny create ${res.status}`);
  const { guid } = (await res.json()) as { guid: string };
  const expire = Math.floor(Date.now() / 1000) + 2 * 3600;
  const signature = createHash("sha256").update(`${lib()}${key()}${expire}${guid}`).digest("hex");
  return { guid, expire, signature, libraryId: lib() };
}

export async function markWatched(guid: string) {
  const res = await call(`/videos/${guid}`, {
    method: "POST",
    body: JSON.stringify({ metaTags: [{ property: "watched", value: new Date().toISOString() }] }),
  });
  return res.ok;
}

// Thumbnails and animated previews are served from the library's public CDN hostname.
const cdn = () => process.env.BUNNY_STREAM_CDN_HOST?.trim() || "vz-b971363f-94d.b-cdn.net";

export async function fetchAsset(guid: string, file: "preview.webp" | "thumbnail.jpg"): Promise<Buffer | null> {
  // Bunny libraries can block requests with no referrer, so try ours, then the player's.
  for (const referer of ["https://hublinkpro.com/", "https://iframe.mediadelivery.net/"]) {
    try {
      const res = await fetch(`https://${cdn()}/${guid}/${file}`, { headers: { Referer: referer }, cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      console.warn("[HLP-VIDEO] asset", file, res.status, referer);
    } catch (e) {
      console.warn("[HLP-VIDEO] asset", file, String(e));
    }
  }
  return null;
}

export async function setTitle(guid: string, title: string) {
  const res = await call(`/videos/${guid}`, { method: "POST", body: JSON.stringify({ title }) });
  if (!res.ok) throw new Error(`Bunny rename ${res.status}`);
}

export async function deleteVideo(guid: string) {
  const res = await call(`/videos/${guid}`, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`Bunny delete ${res.status}`);
}
