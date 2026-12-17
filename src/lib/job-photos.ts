// Job photos: a business posts a before and after, texts the customer the link, and it only
// shows on the Channel once the owner puts it there. Stored in the private video-files bucket.
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { GUID } from "@/lib/bunny";
import { ownedChannels } from "@/lib/shout";

const PER_CHANNEL_DAY = 40;
export const MAX_BYTES = 2_100_000;

export type Job = { id: string; channelId: number; title: string; before: boolean; at: string };
export class JobLimit extends Error {}
export class BadPhoto extends Error {}

const store = () => {
  const db = supabaseAdmin();
  if (!db) throw new Error("no service role");
  return db.storage.from("video-files");
};
async function put(path: string, body: string | Uint8Array, contentType: string) {
  const { error } = await store().upload(path, body, { contentType, upsert: true, cacheControl: "0" });
  if (error) throw error;
}
async function read(id: string): Promise<Job | null> {
  const { data } = await store().download(`jobphoto/${id}.json`);
  if (!data) return null;
  try { return JSON.parse(await data.text()) as Job; } catch { return null; }
}
async function list(prefix: string) {
  const { data, error } = await store().list(prefix, { limit: 200, sortBy: { column: "created_at", order: "desc" } });
  if (error) throw error;
  return (data ?? []).filter((o) => o.id).map((o) => o.name);
}

// The phone re-draws each photo before upload, which drops the GPS location. Refuse anything that still carries it.
async function jpeg(f: File) {
  if (f.size > MAX_BYTES) throw new BadPhoto();
  const b = new Uint8Array(await f.arrayBuffer());
  if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) throw new BadPhoto();
  if (Buffer.from(b.subarray(0, 65536)).includes("Exif\0\0")) throw new BadPhoto();
  return b;
}

export async function createJob(channelId: number, title: string, after: File, before: File | null) {
  const day = `joblimit/${new Date().toISOString().slice(0, 10)}/ch-${channelId}`;
  if ((await list(day)).length >= PER_CHANNEL_DAY) throw new JobLimit();
  const [a, b] = await Promise.all([jpeg(after), before ? jpeg(before) : null]);
  const id = randomUUID();
  await put(`${day}/${id}`, "1", "application/json");
  await put(`jobphoto/${id}/after.jpg`, a, "image/jpeg");
  if (b) await put(`jobphoto/${id}/before.jpg`, b, "image/jpeg");
  await put(`jobphoto/${id}.json`, JSON.stringify({ id, channelId, title, before: !!b, at: new Date().toISOString() } satisfies Job), "application/json");
  await put(`jobbox/${channelId}/${id}`, "1", "application/json");
  return id;
}

export async function getJob(id: string) {
  return GUID.test(id) ? read(id) : null;
}

export async function jobImage(id: string, which: "before" | "after") {
  if (!(await getJob(id))) return null;
  const { data } = await store().download(`jobphoto/${id}/${which}.jpg`);
  return data;
}

export async function channelJobs(channelId: number) {
  const [all, live] = await Promise.all([list(`jobbox/${channelId}`), list(`joblive/${channelId}`)]);
  const recs = (await Promise.all(all.map(read))).filter((j): j is Job => !!j);
  return recs.map((j) => ({ ...j, shown: live.includes(j.id) }));
}

// What the Channel page shows. A storage hiccup must not take down the page.
export async function shownJobs(channelId: number) {
  try {
    const live = await list(`joblive/${channelId}`);
    return (await Promise.all(live.map(read))).filter((j): j is Job => !!j);
  } catch (e) {
    console.error("[HLP-JOB] shown", String(e));
    return [];
  }
}

export async function myJob(id: string) {
  const [{ channels }, job] = await Promise.all([ownedChannels(), getJob(id)]);
  return job && channels.some((c) => c.id === job.channelId) ? job : null;
}

export async function setJobShown(job: Job, on: boolean) {
  const path = `joblive/${job.channelId}/${job.id}`;
  if (on) return put(path, "1", "application/json");
  const { error } = await store().remove([path]);
  if (error) throw error;
}

export async function deleteJob(job: Job) {
  await setJobShown(job, false);
  const { error } = await store().remove([`jobphoto/${job.id}.json`, `jobphoto/${job.id}/after.jpg`, `jobphoto/${job.id}/before.jpg`, `jobbox/${job.channelId}/${job.id}`]);
  if (error) throw error;
}
