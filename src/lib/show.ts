// HubLink Show: a homeowner films the job and sends it to one pro for a quote.
// The video sits on Bunny under a "show{channelId}|" title, which the public /v pages refuse to serve.
// Who sent it lives in the private video-files bucket; only the Channel's owner is shown any of it.
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { GUID, createVideo, deleteVideo, getVideo } from "@/lib/bunny";
import { cleanName, purge, uploadUrl } from "@/lib/video-extras";

// Testing on our own Channel first. Add a slug here to turn it on for that pro.
const SLUGS = new Set(["hublinkpro"]);
export const showOn = (slug: string) => SLUGS.has(slug);

export const MAX_PHOTOS = 5;
const PER_PERSON_DAY = 3;
const PER_CHANNEL_DAY = 15;

export type Show = {
  guid: string; channelId: number; name: string; phone: string; town: string; note: string;
  at: string; sent: boolean; token: string;
};

const store = () => {
  const db = supabaseAdmin();
  if (!db) throw new Error("no service role");
  return db.storage.from("video-files");
};
async function write(path: string, value: unknown) {
  const { error } = await store().upload(path, JSON.stringify(value), { contentType: "application/json", upsert: true, cacheControl: "0" });
  if (error) throw error;
}
async function read(path: string): Promise<Show | null> {
  const { data } = await store().download(path);
  if (!data) return null;
  try { return JSON.parse(await data.text()) as Show; } catch { return null; }
}
async function list(prefix: string) {
  const { data, error } = await store().list(prefix, { limit: 200, sortBy: { column: "created_at", order: "desc" } });
  if (error) throw error;
  return (data ?? []).filter((o) => o.id);
}

export class ShowLimit extends Error {}

export async function startShow(channelId: number, ip: string, who: Pick<Show, "name" | "phone" | "town" | "note">, photos: string[]) {
  const day = new Date().toISOString().slice(0, 10);
  const person = `showlimit/${day}/ip-${createHash("sha256").update(ip).digest("hex").slice(0, 20)}`;
  const chan = `showlimit/${day}/ch-${channelId}`;
  const [mine, theirs] = await Promise.all([list(person).catch(() => []), list(chan).catch(() => [])]);
  if (mine.length >= PER_PERSON_DAY || theirs.length >= PER_CHANNEL_DAY) throw new ShowLimit();
  const up = await createVideo(`show${channelId}|`);
  const token = randomUUID();
  const rec: Show = { guid: up.guid, channelId, ...who, at: new Date().toISOString(), sent: false, token };
  await write(`show/${up.guid}.json`, rec);
  await Promise.all([write(`${person}/${up.guid}`, 1), write(`${chan}/${up.guid}`, 1)]);
  const uploads: (string | null)[] = [];
  for (const raw of photos.slice(0, MAX_PHOTOS)) {
    const name = cleanName(raw);
    uploads.push(name && /\.(jpe?g|png)$/i.test(name) ? await uploadUrl(up.guid, name) : null);
  }
  return { ...up, token, uploads };
}

// Marks it sent once the video has really arrived. Returns the record only the first time.
export async function finishShow(guid: string, token: string) {
  if (!GUID.test(guid)) return null;
  const rec = await read(`show/${guid}.json`);
  if (!rec || rec.token.length !== token.length || !timingSafeEqual(Buffer.from(rec.token), Buffer.from(token))) return null;
  if (rec.sent) return { rec, first: false };
  const v = await getVideo(guid);
  if (!v || v.status < 1 || v.status >= 5) return null;
  const { error } = await store().upload(`showsent/${rec.channelId}/${guid}`, "1", { contentType: "text/plain" });
  await write(`show/${guid}.json`, { ...rec, sent: true });
  return { rec, first: !error };
}

async function ownedChannel() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { user: null, ids: [] as number[] };
  const { data } = await supabase.from("channels").select("id").eq("owner_id", user.id);
  return { user, ids: (data ?? []).map((c) => c.id as number) };
}

export async function myShows() {
  const { user, ids } = await ownedChannel();
  if (!user) return { user, shows: [] as Show[] };
  const rows = (await Promise.all(ids.map((id) => list(`showsent/${id}`).catch(() => [])))).flat();
  const shows = (await Promise.all(rows.map((r) => read(`show/${r.name}.json`)))).filter((s): s is Show => !!s);
  return { user, shows };
}

export async function myShow(guid: string) {
  if (!GUID.test(guid)) return null;
  const { ids } = await ownedChannel();
  if (!ids.length) return null;
  const rec = await read(`show/${guid}.json`);
  return rec?.sent && ids.includes(rec.channelId) ? rec : null;
}

export async function deleteShow(rec: Show) {
  await deleteVideo(rec.guid);
  await purge(rec.guid);
  const { error } = await store().remove([`show/${rec.guid}.json`, `showsent/${rec.channelId}/${rec.guid}`]);
  if (error) throw error;
}
