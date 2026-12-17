// Shout-outs: a business sends a customer a private link, the customer films 30 seconds,
// and nothing shows on the Channel until the owner says so. These are testimonials the
// business picked, so nothing here is ever called a review or given a score.
// Everything lives in the private video-files bucket; Bunny titles start "shout{id}|", which /v refuses to serve.
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { GUID, createVideo, deleteVideo, getVideo } from "@/lib/bunny";

const PER_CHANNEL_DAY = 30;
const MAX_STARTS = 6;
const MAX_MESSAGES = 3;

export type Invite = { token: string; channelId: number; name: string; job: string; at: string; starts: number; messages: number; guid?: string; done: boolean };
export type Shout = { guid: string; channelId: number; name: string; job: string; at: string; token: string };

const store = () => {
  const db = supabaseAdmin();
  if (!db) throw new Error("no service role");
  return db.storage.from("video-files");
};
async function write(path: string, value: unknown) {
  const { error } = await store().upload(path, JSON.stringify(value), { contentType: "application/json", upsert: true, cacheControl: "0" });
  if (error) throw error;
}
async function read<T>(path: string): Promise<T | null> {
  const { data } = await store().download(path);
  if (!data) return null;
  try { return JSON.parse(await data.text()) as T; } catch { return null; }
}
async function list(prefix: string) {
  const { data, error } = await store().list(prefix, { limit: 200, sortBy: { column: "created_at", order: "desc" } });
  if (error) throw error;
  return (data ?? []).filter((o) => o.id).map((o) => o.name);
}

export class ShoutLimit extends Error {}

export async function ownedChannels() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { user: null, channels: [] as { id: number; name: string; slug: string }[] };
  const { data } = await supabase.from("channels").select("id,name,slug").eq("owner_id", user.id).eq("status", "live").order("id");
  return { user, channels: (data ?? []) as { id: number; name: string; slug: string }[] };
}

export async function createInvite(channelId: number, name: string, job: string) {
  const day = `shoutlimit/${new Date().toISOString().slice(0, 10)}/ch-${channelId}`;
  if ((await list(day)).length >= PER_CHANNEL_DAY) throw new ShoutLimit();
  const token = randomUUID();
  await write(`shoutinv/${token}.json`, { token, channelId, name, job, at: new Date().toISOString(), starts: 0, messages: 0, done: false } satisfies Invite);
  await write(`${day}/${token}`, 1);
  return token;
}

export async function getInvite(token: string) {
  return GUID.test(token) ? read<Invite>(`shoutinv/${token}.json`) : null;
}

export async function startShout(inv: Invite) {
  if (inv.starts >= MAX_STARTS) throw new ShoutLimit();
  // An earlier try that never finished is thrown away.
  if (inv.guid) {
    await deleteVideo(inv.guid).catch(() => null);
    await store().remove([`shout/${inv.guid}.json`]);
  }
  const up = await createVideo(`shout${inv.channelId}|`);
  await write(`shoutinv/${inv.token}.json`, { ...inv, guid: up.guid, starts: inv.starts + 1 });
  return up;
}

// Returns the record the first time the video has really arrived, "again" after that, null if it isn't there.
export async function finishShout(inv: Invite, name: string) {
  if (!inv.guid) return null;
  if (inv.done) return "again" as const;
  const v = await getVideo(inv.guid);
  if (!v || v.status < 1 || v.status >= 5) return null;
  const rec: Shout = { guid: inv.guid, channelId: inv.channelId, name, job: inv.job, at: new Date().toISOString(), token: inv.token };
  await write(`shout/${inv.guid}.json`, rec);
  await write(`shoutbox/${inv.channelId}/${inv.guid}`, 1);
  await write(`shoutinv/${inv.token}.json`, { ...inv, done: true });
  return rec;
}

export async function useMessage(inv: Invite) {
  if (inv.messages >= MAX_MESSAGES) throw new ShoutLimit();
  await write(`shoutinv/${inv.token}.json`, { ...inv, messages: inv.messages + 1 });
}

export async function channelShouts(channelId: number) {
  const [all, live] = await Promise.all([list(`shoutbox/${channelId}`), list(`shoutlive/${channelId}`)]);
  const recs = (await Promise.all(all.map((g) => read<Shout>(`shout/${g}.json`)))).filter((s): s is Shout => !!s);
  return recs.map((s) => ({ ...s, shown: live.includes(s.guid) }));
}

// What the public sees: only the ones the owner approved. A storage hiccup must not take down the Channel page.
export async function shownShouts(channelId: number) {
  try {
    const live = await list(`shoutlive/${channelId}`);
    if (!live.length) return [];
    const recs = await Promise.all(live.map((g) => read<Shout>(`shout/${g}.json`)));
    return recs.filter((s): s is Shout => !!s).map(({ guid, name, job }) => ({ guid, name, job }));
  } catch (e) {
    console.error("[HLP-SHOUT] shown", String(e));
    return [];
  }
}

export async function isShown(guid: string) {
  if (!GUID.test(guid)) return false;
  const rec = await read<Shout>(`shout/${guid}.json`);
  return !!rec && (await list(`shoutlive/${rec.channelId}`)).includes(guid);
}

export async function myShout(guid: string) {
  if (!GUID.test(guid)) return null;
  const { channels } = await ownedChannels();
  const rec = await read<Shout>(`shout/${guid}.json`);
  return rec && channels.some((c) => c.id === rec.channelId) ? rec : null;
}

export async function setShown(rec: Shout, on: boolean) {
  const path = `shoutlive/${rec.channelId}/${rec.guid}`;
  if (on) return write(path, 1);
  const { error } = await store().remove([path]);
  if (error) throw error;
}

export async function deleteShout(rec: Shout) {
  await setShown(rec, false);
  await deleteVideo(rec.guid);
  const { error } = await store().remove([`shout/${rec.guid}.json`, `shoutbox/${rec.channelId}/${rec.guid}`]);
  if (error) throw error;
}
