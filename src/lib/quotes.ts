// Quotes: a business texts a customer a link with the job, the price and (if they want) a video.
// The customer taps yes, no, or asks a question. No payments and no contract.
// Stored in the private video-files bucket. Bunny titles are "quote{channel}|{id}", which /v refuses to serve.
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { GUID, createVideo, deleteVideo, getVideo } from "@/lib/bunny";
import { ownedChannels } from "@/lib/shout";

const PER_CHANNEL_DAY = 40;
const MAX_QUESTIONS = 3;
const MAX_ANSWERS = 6;

export type Quote = { id: string; channelId: number; name: string; what: string; amount: number; at: string; guid?: string };
export type Answer = { answer: "yes" | "no"; at: string };
export class QuoteLimit extends Error {}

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

export function parseAmount(v: unknown) {
  const s = String(v ?? "").replace(/[$,\s]/g, "");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}
export const money = (n: number) => "$" + n.toLocaleString("en-US", Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function createQuote(channelId: number, name: string, what: string, amount: number) {
  const day = `quotelimit/${new Date().toISOString().slice(0, 10)}/ch-${channelId}`;
  if ((await list(day)).length >= PER_CHANNEL_DAY) throw new QuoteLimit();
  const id = randomUUID();
  await write(`${day}/${id}`, 1);
  await write(`quote/${id}.json`, { id, channelId, name, what, amount, at: new Date().toISOString() } satisfies Quote);
  await write(`quotebox/${channelId}/${id}`, 1);
  return id;
}

export async function getQuote(id: string) {
  return GUID.test(id) ? read<Quote>(`quote/${id}.json`) : null;
}

export async function myQuote(id: string) {
  const [{ channels }, q] = await Promise.all([ownedChannels(), getQuote(id)]);
  return q && channels.some((c) => c.id === q.channelId) ? q : null;
}

const videoTitle = (q: Quote) => `quote${q.channelId}|${q.id}`;
export const startVideo = (q: Quote) => createVideo(videoTitle(q));

// Only attaches a video that Bunny confirms belongs to this quote and has actually arrived.
export async function finishVideo(q: Quote, guid: string) {
  const v = await getVideo(guid);
  if (!v || v.title !== videoTitle(q) || v.status < 1 || v.status >= 5) return false;
  await write(`quote/${q.id}.json`, { ...q, guid });
  if (q.guid && q.guid !== guid) await deleteVideo(q.guid).catch(() => null);
  return true;
}

export async function recordOpen(id: string) {
  if ((await list(`quoteopen/${id}`)).length >= 100) return;
  await write(`quoteopen/${id}/${Date.now()}`, 1);
}

export const getAnswer = (id: string) => read<Answer>(`quoteans/${id}.json`);

// Returns false when nothing changed, so the owner isn't emailed twice for the same tap.
export async function setAnswer(id: string, answer: Answer["answer"]) {
  if ((await getAnswer(id))?.answer === answer) return false;
  if ((await list(`quoteansn/${id}`)).length >= MAX_ANSWERS) throw new QuoteLimit();
  await write(`quoteansn/${id}/${Date.now()}`, 1);
  await write(`quoteans/${id}.json`, { answer, at: new Date().toISOString() } satisfies Answer);
  return true;
}

export async function useQuestion(id: string) {
  if ((await list(`quoteq/${id}`)).length >= MAX_QUESTIONS) throw new QuoteLimit();
  await write(`quoteq/${id}/${Date.now()}`, 1);
}

export async function channelQuotes(channelId: number) {
  const ids = await list(`quotebox/${channelId}`);
  const rows = await Promise.all(ids.map(async (id) => {
    const [q, ans, opens, asked] = await Promise.all([getQuote(id), getAnswer(id), list(`quoteopen/${id}`), list(`quoteq/${id}`)]);
    return q && { ...q, answer: ans?.answer ?? null, opens: opens.length, questions: asked.length };
  }));
  return rows.filter((r): r is NonNullable<typeof r> => !!r);
}

export async function deleteQuote(q: Quote) {
  if (q.guid) await deleteVideo(q.guid);
  const extra = (await Promise.all(["quoteopen", "quoteq", "quoteansn"].map(async (p) => (await list(`${p}/${q.id}`)).map((n) => `${p}/${q.id}/${n}`)))).flat();
  const { error } = await store().remove([`quote/${q.id}.json`, `quoteans/${q.id}.json`, `quotebox/${q.channelId}/${q.id}`, ...extra]);
  if (error) throw error;
}
