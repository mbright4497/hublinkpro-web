// Notes, paperwork and replies for a HubLink Video. Everything lives in one private Storage bucket,
// keyed by the video's id, and is only touched with the service role on the server.
import { supabaseAdmin } from "@/lib/supabase/admin";

const BUCKET = "video-files";
export const MAX_FILES = 5;
export const MAX_BYTES = 15 * 1024 * 1024;
export const MAX_REPLIES = 10;
export const TYPES: Record<string, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export type Extras = {
  note: string; privateNote: string;
  files: { name: string }[];
  replies: { text: string; at: string }[];
};

async function bucket() {
  const db = supabaseAdmin();
  if (!db) throw new Error("no service role");
  return db.storage.from(BUCKET);
}

async function ensureBucket() {
  const db = supabaseAdmin();
  if (!db) throw new Error("no service role");
  const { data } = await db.storage.getBucket(BUCKET);
  if (data) return;
  const { error } = await db.storage.createBucket(BUCKET, { public: false, fileSizeLimit: MAX_BYTES });
  if (error && !/exist/i.test(error.message)) throw error;
}

async function readJson<T>(path: string): Promise<T | null> {
  const { data } = await (await bucket()).download(path);
  if (!data) return null;
  try { return JSON.parse(await data.text()) as T; } catch { return null; }
}

async function writeJson(path: string, value: unknown) {
  await ensureBucket();
  const { error } = await (await bucket()).upload(path, JSON.stringify(value), { contentType: "application/json", upsert: true, cacheControl: "0" });
  if (error) throw error;
}

async function list(prefix: string) {
  const { data, error } = await (await bucket()).list(prefix, { limit: 100, sortBy: { column: "name", order: "asc" } });
  if (error) return [];
  return (data ?? []).filter((o) => o.id);
}

export async function getExtras(guid: string): Promise<Extras> {
  const empty: Extras = { note: "", privateNote: "", files: [], replies: [] };
  if (!supabaseAdmin()) return empty;
  const [pub, priv, files, replies] = await Promise.all([
    readJson<{ note: string }>(`${guid}/note.json`),
    readJson<{ note: string }>(`${guid}/private.json`),
    list(`${guid}/files`),
    list(`${guid}/replies`),
  ]);
  const texts = await Promise.all(replies.map((r) => readJson<{ text: string; at: string }>(`${guid}/replies/${r.name}`)));
  return {
    note: pub?.note ?? "", privateNote: priv?.note ?? "",
    files: files.map((f) => ({ name: f.name })),
    replies: texts.filter((r): r is { text: string; at: string } => !!r),
  };
}

export const saveNote = (guid: string, kind: "note" | "private", note: string) => writeJson(`${guid}/${kind}.json`, { note });

export function cleanName(raw: string) {
  const name = raw.normalize("NFKD").replace(/[^\w .()-]/g, "").replace(/\s+/g, " ").trim().slice(-80);
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return name.includes(".") && !name.startsWith(".") && ext in TYPES ? name : null;
}

export async function uploadUrl(guid: string, name: string) {
  await ensureBucket();
  if ((await list(`${guid}/files`)).length >= MAX_FILES) return null;
  const { data, error } = await (await bucket()).createSignedUploadUrl(`${guid}/files/${name}`, { upsert: true });
  if (error) throw error;
  return data.signedUrl;
}

export async function removeFile(guid: string, name: string) {
  const { error } = await (await bucket()).remove([`${guid}/files/${name}`]);
  if (error) throw error;
}

export async function fileUrl(guid: string, name: string) {
  if (!(await list(`${guid}/files`)).some((f) => f.name === name)) return null;
  const { data } = await (await bucket()).createSignedUrl(`${guid}/files/${name}`, 300);
  return data?.signedUrl ?? null;
}

// True only the first time this file is opened.
export async function markOpened(guid: string, name: string) {
  const { error } = await (await bucket()).upload(`${guid}/opened/${name}`, "1", { contentType: "text/plain" });
  return !error;
}

export async function addReply(guid: string, text: string) {
  if ((await list(`${guid}/replies`)).length >= MAX_REPLIES) return false;
  await writeJson(`${guid}/replies/${Date.now()}-${crypto.randomUUID()}.json`, { text, at: new Date().toISOString() });
  return true;
}

// Saved = keep it. Shown = it's on the owner's public Channel page. A shown video's recipient name is
// taken off the Bunny title (the public sees that) and parked here until it comes off the page.
export type VideoState = { saved: boolean; shown: boolean; to: string };

export async function getState(guid: string): Promise<VideoState> {
  const s = supabaseAdmin() ? await readJson<Partial<VideoState>>(`${guid}/state.json`) : null;
  return { saved: !!s?.saved, shown: !!s?.shown, to: s?.to ?? "" };
}

export const setState = (guid: string, state: VideoState) => writeJson(`${guid}/state.json`, state);

export async function setOnPage(channelId: number, guid: string, on: boolean) {
  if (on) return writeJson(`shown/${channelId}/${guid}`, {});
  const { error } = await (await bucket()).remove([`shown/${channelId}/${guid}`]);
  if (error) throw error;
}

export async function onPage(channelId: number): Promise<string[]> {
  if (!supabaseAdmin()) return [];
  try { return (await list(`shown/${channelId}`)).map((o) => o.name); } catch { return []; }
}

export async function purge(guid: string) {
  const b = await bucket();
  const paths: string[] = [];
  for (const dir of [guid, `${guid}/files`, `${guid}/opened`, `${guid}/replies`])
    paths.push(...(await list(dir)).map((o) => `${dir}/${o.name}`));
  if (paths.length) {
    const { error } = await b.remove(paths);
    if (error) throw error;
  }
}
