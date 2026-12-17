// Google connection for a Channel: the owner presses Connect Google, we keep an encrypted
// refresh token, and booking confirmations can then go out from the owner's own Gmail.
//
// Scope is gmail.send ONLY. It can send mail and cannot read, list or delete anything.
// Everything here is raw fetch (no SDK) and fails soft: if anything is missing or wrong the
// caller falls back to the normal Resend sender, so a customer never misses a confirmation.
//
// Needs these in Vercel (all server-side):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET  from the HubLinkPro Google Cloud project
//   GOOGLE_TOKEN_KEY                        32 random bytes, base64 (encrypts refresh tokens)
//   GOOGLE_STATE_SECRET                     any long random string (signs the connect link)
// Without them the Connect button is hidden and nothing changes.
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { SITE_URL } from "@/lib/site";

export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/gmail.send", "openid", "email"];
export const REDIRECT_URI = `${SITE_URL}/api/google/callback`;

export function googleConfigured(): boolean {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_TOKEN_KEY && process.env.GOOGLE_STATE_SECRET);
}

const b64u = (b: Buffer) => b.toString("base64url");

// Signed, short-lived "state" so the callback knows which Channel and which signed-in owner started it.
export function signState(channelId: number, userId: string): string {
  const payload = b64u(Buffer.from(JSON.stringify({ c: channelId, u: userId, t: Date.now() })));
  const sig = createHmac("sha256", process.env.GOOGLE_STATE_SECRET!).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function readState(state: string): { channelId: number; userId: string } | null {
  const [payload, sig] = state.split(".");
  if (!payload || !sig || !process.env.GOOGLE_STATE_SECRET) return null;
  const want = createHmac("sha256", process.env.GOOGLE_STATE_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString()) as { c: number; u: string; t: number };
    if (Date.now() - d.t > 10 * 60 * 1000) return null; // links older than 10 minutes are dead
    return { channelId: d.c, userId: d.u };
  } catch {
    return null;
  }
}

export function authUrl(state: string): string {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent", // always hands back a refresh token
    include_granted_scopes: "false",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

// AES-256-GCM. Stored as iv.tag.ciphertext (base64url).
function key(): Buffer {
  return Buffer.from(process.env.GOOGLE_TOKEN_KEY!, "base64");
}
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [b64u(iv), b64u(c.getAuthTag()), b64u(enc)].join(".");
}
export function decrypt(blob: string): string {
  const [iv, tag, enc] = blob.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

export async function exchangeCode(code: string): Promise<{ refresh_token?: string; access_token?: string; id_token?: string; scope?: string } | null> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: REDIRECT_URI, grant_type: "authorization_code" }),
  });
  return res.ok ? await res.json() : null;
}

async function accessToken(refresh: string): Promise<string | null> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ refresh_token: refresh, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, grant_type: "refresh_token" }),
  });
  if (!res.ok) return null;
  return ((await res.json()) as { access_token?: string }).access_token ?? null;
}

// Email address Google says the owner signed in with (from the id_token we just received).
export function emailFromIdToken(idToken: string | undefined): string | null {
  try {
    const p = JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString()) as { email?: string };
    return p.email ?? null;
  } catch {
    return null;
  }
}

const hdr = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const mimeWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);

export type GmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  ics?: string; // optional "add to calendar" file
};

function buildMime(from: string, fromName: string, m: GmailMessage): string {
  const mixed = `m_${randomBytes(8).toString("hex")}`;
  const alt = `a_${randomBytes(8).toString("hex")}`;
  const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n");
  const lines = [
    `From: ${mimeWord(hdr(fromName))} <${hdr(from)}>`,
    `To: ${hdr(m.to)}`,
    ...(m.replyTo ? [`Reply-To: ${hdr(m.replyTo)}`] : []),
    `Subject: ${mimeWord(hdr(m.subject))}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${mixed}"`,
    "",
    `--${mixed}`,
    `Content-Type: multipart/alternative; boundary="${alt}"`,
    "",
    `--${alt}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64(m.text),
    `--${alt}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64(m.html),
    `--${alt}--`,
  ];
  if (m.ics) {
    lines.push(`--${mixed}`, 'Content-Type: text/calendar; charset="UTF-8"; method=PUBLISH; name="appointment.ics"', 'Content-Disposition: attachment; filename="appointment.ics"', "Content-Transfer-Encoding: base64", "", b64(m.ics));
  }
  lines.push(`--${mixed}--`, "");
  return lines.join("\r\n");
}

// Try to send through this Channel's connected Gmail. Returns true only if Gmail accepted it.
// Any problem (not connected, switched off, expired permission, Google hiccup) returns false so
// the caller sends the normal way instead. A dead permission is noted so the dashboard can say so.
export async function sendViaChannelGmail(channelId: number, fromName: string, m: GmailMessage): Promise<boolean> {
  if (!googleConfigured()) return false;
  const db = supabaseAdmin();
  if (!db) return false;
  try {
    const { data: conn } = await db.from("channel_google_connections").select("google_email,refresh_token_enc,enabled").eq("channel_id", channelId).maybeSingle();
    if (!conn || !conn.enabled) return false;
    const token = await accessToken(decrypt(conn.refresh_token_enc));
    if (!token) {
      await db.from("channel_google_connections").update({ last_error: "Google no longer allows sending. Reconnect to turn it back on.", updated_at: new Date().toISOString() }).eq("channel_id", channelId);
      return false;
    }
    const raw = Buffer.from(buildMime(conn.google_email, fromName, m)).toString("base64url");
    const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw }),
    });
    if (!res.ok) {
      console.error("[HLP-GMAIL] send failed", res.status, (await res.text()).slice(0, 200));
      await db.from("channel_google_connections").update({ last_error: `Gmail said no (${res.status}). We sent it the normal way instead.`, updated_at: new Date().toISOString() }).eq("channel_id", channelId);
      return false;
    }
    await db.from("channel_google_connections").update({ last_error: null }).eq("channel_id", channelId);
    return true;
  } catch (e) {
    console.error("[HLP-GMAIL] error", String(e).slice(0, 200));
    return false;
  }
}

// A tiny "add to calendar" file for one appointment.
export function appointmentIcs(opts: { uid: string; startIso: string; minutes: number; title: string; description?: string }): string {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const start = new Date(opts.startIso);
  const end = new Date(start.getTime() + opts.minutes * 60000);
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HubLinkPro//Booking//EN", "BEGIN:VEVENT", `UID:${opts.uid}@hublinkpro.com`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(start)}`, `DTEND:${f(end)}`, `SUMMARY:${esc(opts.title)}`, ...(opts.description ? [`DESCRIPTION:${esc(opts.description)}`] : []), "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}
