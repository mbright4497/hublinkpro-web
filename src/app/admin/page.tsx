import { emailConfirmed } from "@/lib/autopublish";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { testTips, sendTips } from "./tips-actions";
import { sendFeature } from "./feature-actions";
import { featureLabel, FEATURE_EMAILS, type FeatureKey } from "@/lib/feature-email";
import { emailSetup, setChannelStatus, markMessageRead, saveNote, createCode, emailCode, setCodeActive, assignTrackingNumber, setMarketLaunched, assignChannelMarket, makeUnclaimed } from "./actions";
import { listUnclaimed } from "@/lib/claims";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin | HubLinkPro", robots: { index: false } };

type Signup = {
  user_id: string; email: string; signed_up_at: string; last_sign_in_at: string | null;
  channel_id: number | null; slug: string | null; name: string | null; status: string | null;
  tier: string | null; city: string | null; network_name: string | null; phone: string | null;
  sms_consent: boolean | null; has_video: boolean | null; has_logo: boolean | null;
  service_count: number | null; channel_created_at: string | null; note: string;
  pro_until: string | null; comp_code: string | null;
};
const FILTERS = [
  { key: "all", label: "All" },
  { key: "pending", label: "Needs review" },
  { key: "incomplete", label: "Incomplete" },
  { key: "live", label: "Live" },
  { key: "paused", label: "Paused" },
] as const;
const fmt = (d: string | null) =>
  d ? new Date(d).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" }) : "—";
function bucket(s: Signup) {
  if (!s.channel_id) return "incomplete"; // signed up, no Channel started
  if (s.status === "draft") return "incomplete";
  return s.status ?? "incomplete";
}
function missing(s: Signup) {
  if (!s.channel_id) return ["Channel not started"];
  const m: string[] = [];
  if (!s.name) m.push("name");
  if (!s.network_name) m.push("Network");
  if (!s.phone) m.push("phone");
  if (!s.service_count) m.push("services");
  if (!s.has_logo) m.push("logo");
  if (!s.has_video) m.push("video");
  return m;
}

export default async function Admin({ searchParams }: { searchParams: Promise<{ mailed?: string; why?: string; f?: string; q?: string; code?: string; c?: string; trk?: string; mkt?: string; view?: string; tips?: string; feature?: string; unc?: string }> }) {
  const { mailed = "", why = "", f = "all", q = "", code: codeMsg = "", c: newCode = "", trk = "", mkt = "", view = "", tips = "", feature = "", unc = "" } = await searchParams;
  // HQ opens one section at a time (?view=signups). No view = the whole admin page, as before.
  const show = (k: string) => !view || view === k;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?mode=signin&next=${encodeURIComponent(`/admin${f && f !== "all" ? `?f=${f}` : ""}`)}`);
  if (user.email !== ADMIN_EMAIL) notFound();

  const { data: signupData } = await supabase.rpc("admin_signups");
  const signups = (signupData ?? []) as Signup[];
  // For pages waiting on approval, show whether the owner pressed the confirm button in their email.
  const confirmed = new Set<string>();
  const adminDb = supabaseAdmin();
  if (adminDb) {
    await Promise.all(signups.filter((s) => s.status === "pending").map(async (s) => {
      const { data } = await adminDb.auth.admin.getUserById(s.user_id);
      if (data.user && emailConfirmed(data.user)) confirmed.add(s.user_id);
    }));
  }
  const counts: Record<string, number> = { all: signups.length };
  for (const s of signups) counts[bucket(s)] = (counts[bucket(s)] ?? 0) + 1;
  const needle = q.trim().toLowerCase();
  const shown = signups.filter((s) => {
    if (f !== "all" && bucket(s) !== f) return false;
    if (!needle) return true;
    return [s.email, s.name, s.city, s.network_name, s.phone].some((v) => (v ?? "").toLowerCase().includes(needle));
  });

  const { data: messages } = await supabase
    .from("contact_messages")
    .select("id,name,email,message,source_path,read,created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  const [{ data: uncNetworks }, unclaimed] = await Promise.all([supabase.from("networks").select("id,name").order("display_order"), listUnclaimed()]);
  const { data: codes } = await supabase.from("promo_codes").select("id,code,label,months,max_uses,uses,expires_at,active").order("id", { ascending: false });
  const { data: tracked } = await supabase.from("channels").select("slug,name,tracking_number,forward_to,missed_call_text").not("tracking_number", "is", null).order("name");
  const [{ data: markets }, { data: mkChannels }, { data: waitlist }] = await Promise.all([
    supabase.from("markets").select("slug,name,launched").order("display_order"),
    supabase.from("channels").select("market_id,markets(slug)"),
    supabase.from("market_waitlist").select("market_slug,city,zip,created_at").order("created_at", { ascending: false }).limit(500),
  ]);
  const MKT_MSG: Record<string, string> = {
    saved: "Channel moved.", invalid: "Enter a Channel slug and pick a market.", noslug: "No Channel has that slug.", error: "Couldn't save. Try again.",
  };
  const TRK_MSG: Record<string, string> = {
    saved: "Tracking number saved.", invalid: "Enter a Channel slug and a 10-digit US number.",
    taken: "That number is already assigned to another Channel.", noslug: "No Channel has that slug.", error: "Couldn't save. Try again.",
  };
  // Email delivery check: last 12 logged emails, with live status from Resend (delivered / bounced / ...).
  const adb = supabaseAdmin();
  const { data: sentRows } = adb
    ? await adb.from("message_log").select("to_addr,subject,label,ok,resend_id,created_at").eq("medium", "email").order("created_at", { ascending: false }).limit(12)
    : { data: null };
  const rkey = process.env.RESEND_API_KEY;
  const sent = await Promise.all((sentRows ?? []).map(async (r) => {
    let status = r.ok ? "sent (status unavailable)" : "FAILED to send";
    if (r.ok && r.resend_id && rkey) {
      try {
        const res = await fetch(`https://api.resend.com/emails/${r.resend_id}`, { headers: { Authorization: `Bearer ${rkey}` }, cache: "no-store", signal: AbortSignal.timeout(4000) });
        if (res.ok) status = ((await res.json()) as { last_event?: string }).last_event ?? status;
        else status = `sent (Resend lookup ${res.status})`;
      } catch { /* leave default */ }
    }
    return { ...r, status };
  }));
  // When each hand-sent email went to the member, so a sent one shows as sent instead of a live button.
  const featureKeys = Object.keys(FEATURE_EMAILS) as FeatureKey[];
  const { data: featRows } = adb
    ? await adb.from("message_log").select("label,created_at").eq("medium", "email").eq("ok", true).in("label", featureKeys.map(featureLabel))
    : { data: null };
  const featSent = new Map((featRows ?? []).map((r) => [r.label as string, r.created_at as string]));
  const featList = ([["cory", "Cory: HubLink Video", "Cory"], ["chrystal", "Chrystal: HubLink Video", "Chrystal"], ["company", "Chrystal: add her company", "Chrystal"], ["shoutCory", "Cory: Shout-outs", "Cory"], ["shoutChrystal", "Chrystal: Shout-outs", "Chrystal"]] as const).map(([who, title, name]) => ({ who, title, name, at: featSent.get(featureLabel(who)) }));
  const unread = (messages ?? []).filter((m) => !m.read).length;
  return (
    <>
      {!view && <nav className="nav">
        <Link href="/" className="brand"><span className="logo">H</span><span>HubLink<span className="pro">Pro</span></span></Link>
        <span style={{ color: "var(--color-muted)" }}>Admin · {signups.length} signups · <Link href="/admin/blog">Blog</Link></span>
        <span />
      </nav>}
      <div className="page" style={{ maxWidth: 900 }}>
        {view === "signups" && mailed === "sent" && <p className="note ok">Email sent.</p>}
        {view === "signups" && (mailed === "failed" || mailed === "invalid") && <p className="note">The email didn&apos;t send.{why ? ` Reason: ${why}` : ""}</p>}
        <section hidden={!show("email")}>
        <h1>Emails to Cory and Chrystal</h1>
        <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>To Cory and Chrystal, from support@. Send yourself the test first. Each one only goes once.</p>
        {feature && <p className="note ok">{feature}</p>}
        {featList.every((e) => e.at) && <p className="lead" style={{ fontSize: 15 }}>Nothing waiting on you. They&apos;ve all been sent.</p>}
        {featList.filter((e) => !e.at).map(({ who, title, name }) => (
          <form key={who} action={sendFeature} className="autocard" style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
            <input type="hidden" name="who" value={who} />
            <strong style={{ minWidth: 190 }}>{title}</strong>
            <button className="btn-ghost" type="submit" name="mode" value="test">Send test to me</button>
            <label style={{ fontSize: 13 }}><input type="checkbox" name="sure" /> I read the test</label>
            <button className="btn-primary" type="submit" name="mode" value="real" >Send to {name}</button>
          </form>
        ))}
        {featList.some((e) => e.at) && <>
          <h2 style={{ fontSize: 18, marginTop: 24 }}>Already sent</h2>
          {featList.filter((e) => e.at).map(({ who, title, at }) => (
            <div key={who} className="autocard" style={{ marginBottom: 8, padding: "12px 16px" }}>
              <strong>{title}</strong>
              <br /><span style={{ color: "#4ade80", fontSize: 14 }}>&#10003; Sent {new Date(at!).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
            </div>
          ))}
        </>}
        <h1 style={{ marginTop: 28 }}>Tips email</h1>
        <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>&ldquo;How to get calls off your Channel,&rdquo; from support@. Goes once to everybody who signed up and confirmed their email, except people who opted out.</p>
        {tips && <p className="note ok">{tips}</p>}
        <div className="autocard" style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", marginBottom: 28 }}>
          <form action={testTips}><button className="btn-ghost" type="submit">Send test to me</button></form>
          <form action={sendTips} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <label style={{ fontSize: 13 }}><input type="checkbox" name="sure" /> I read the test</label>
            <button className="btn-primary" type="submit">Send to everybody</button>
          </form>
        </div>
        <h1>Email delivery</h1>
        <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>Last 12 emails the site sent. &ldquo;delivered&rdquo; means the inbox provider accepted it. &ldquo;bounced&rdquo; or &ldquo;FAILED&rdquo; means it did not arrive.</p>
        {sent.length === 0 && <p className="lead" style={{ fontSize: 14 }}>No emails logged yet.</p>}
        {sent.map((m, i) => (
          <div key={i} className="autocard" style={{ marginBottom: 8, display: "flex", gap: 12, justifyContent: "space-between", flexWrap: "wrap" }}>
            <div>
              <strong>{m.label}</strong> → {m.to_addr}<br />
              <span style={{ color: "var(--color-muted)", fontSize: 13 }}>{m.subject} · {new Date(m.created_at).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
            </div>
            <span className="statuspill">{m.status}</span>
          </div>
        ))}

        </section>
        <section hidden={!show("signups")}>
        <h1 style={{ marginTop: 32 }}>Recently added</h1>
        <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>Newest signups first. &ldquo;New&rdquo; means in the last 3 days.</p>
        {[...signups].sort((a, b) => +new Date(b.signed_up_at) - +new Date(a.signed_up_at)).slice(0, 8).map((s) => (
          <div key={s.user_id} className="autocard" style={{ marginBottom: 8, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between" }}>
            <div>
              <strong>{s.name ?? s.email}</strong>
              {Date.now() - +new Date(s.signed_up_at) < 3 * 86400000 && <span className="statuspill" style={{ marginLeft: 8 }}>new</span>}
              <span className="statuspill" style={{ marginLeft: 6 }}>{s.channel_id ? s.status : "no channel"}</span>
              <br /><span style={{ color: "var(--color-muted)", fontSize: 13 }}>{s.email}{s.phone ? ` · ${s.phone}` : ""} · {s.network_name ?? "No Network"} · signed up {fmt(s.signed_up_at)}</span>
            </div>
            {s.channel_id && <Link href={`/admin/channel/${s.channel_id}`} className="btn-ghost">Activity</Link>}
          </div>
        ))}
        {signups.length === 0 && <p className="lead" style={{ fontSize: 14 }}>No signups yet.</p>}

        </section>
        <section hidden={!show("codes")}>
        <h1 style={{ marginTop: 32 }}>Founding codes</h1>
        <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>Give a friend a code. They enter it on their dashboard and get Pro free for the months you set. It returns to Free on its own when the time is up.</p>
        {mailed === "sent" && <p className="note ok">Email sent from support@hublinkpro.com. Check Email delivery below.</p>}
        {mailed === "failed" && <p className="note">The email didn&apos;t send.{why ? ` Reason: ${why}` : ""} Check Email delivery below.</p>}
        {mailed === "invalid" && <p className="note">Enter a valid email, and the code must be on.</p>}
        {codeMsg === "made" && <p className="note ok">Code created: <strong>{newCode}</strong></p>}
        {codeMsg === "dup" && <p className="note">That code already exists. Pick another.</p>}
        {codeMsg === "short" && <p className="note">Codes need at least 4 characters.</p>}
        {codeMsg === "error" && <p className="note">Couldn&apos;t create the code. Try again.</p>}
        <form action={createCode} className="autocard" style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", marginBottom: 12 }}>
          <div className="field"><label htmlFor="c-label">Who it&apos;s for</label><input id="c-label" name="label" maxLength={120} placeholder="Name or business" /></div>
          <div className="field"><label htmlFor="c-code">Code (blank = random)</label><input id="c-code" name="code" maxLength={40} placeholder="FOUNDER" style={{ textTransform: "uppercase" }} /></div>
          <div className="field"><label htmlFor="c-months">Free months</label><input id="c-months" name="months" type="number" min={1} max={60} defaultValue={12} /></div>
          <div className="field"><label htmlFor="c-max">Max uses</label><input id="c-max" name="max_uses" type="number" min={1} max={1000} defaultValue={10} /></div>
          <div className="field"><label htmlFor="c-exp">Code expires (optional)</label><input id="c-exp" name="expires" type="date" /></div>
          <div style={{ display: "flex", alignItems: "end", marginBottom: 14 }}><button className="btn-primary" type="submit">Create code</button></div>
        </form>
        {(codes ?? []).map((cd) => (
          <div key={cd.id} className="autocard" style={{ marginBottom: 8, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", opacity: cd.active ? 1 : 0.55 }}>
            <div>
              <strong style={{ letterSpacing: 1 }}>{cd.code}</strong>
              <span className="statuspill" style={{ marginLeft: 8 }}>{cd.uses}/{cd.max_uses} used</span>
              {!cd.active && <span className="statuspill" style={{ marginLeft: 6 }}>off</span>}
              <br /><span style={{ color: "var(--color-muted)", fontSize: 13 }}>{cd.label || "No label"} · {cd.months} months{cd.expires_at ? ` · code expires ${fmt(cd.expires_at)}` : ""}</span>
            </div>
            <form action={emailCode} style={{ display: "flex", gap: 6 }}>
              <input type="hidden" name="id" value={cd.id} />
              <input name="to" type="email" required placeholder="Email this code to…" style={{ background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: "8px 10px", minWidth: 180 }} />
              <button className="btn-ghost" type="submit">Email</button>
            </form>
            <form action={setCodeActive}>
              <input type="hidden" name="id" value={cd.id} />
              <input type="hidden" name="active" value={cd.active ? "0" : "1"} />
              <button className="btn-ghost" type="submit">{cd.active ? "Turn off" : "Turn on"}</button>
            </form>
          </div>
        ))}
        {!(codes ?? []).length && <p className="lead" style={{ fontSize: 14 }}>No codes yet.</p>}

        </section>
        <section hidden={!show("unclaimed")}>
        <h1 style={{ marginTop: 32 }}>Unclaimed pages</h1>
        <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>A page built before the owner asks. It stays private and is only visible at its own claim link. Make one for yourself first to see how it looks.</p>
        {unc === "made" && <p className="note ok">Page made. Open its private link below.</p>}
        {unc === "error" && <p className="note">Couldn&apos;t make the page.{why ? ` ${why}` : ""}</p>}
        <form action={makeUnclaimed} className="autocard" style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", marginBottom: 12 }}>
          <div className="field"><label htmlFor="u-name">Business name</label><input id="u-name" name="name" maxLength={100} required /></div>
          <div className="field"><label htmlFor="u-net">Category</label><select id="u-net" name="network_id" required defaultValue="">{[<option key="" value="" disabled>Pick one</option>, ...(uncNetworks ?? []).map((n) => <option key={n.id} value={n.id}>{n.name}</option>)]}</select></div>
          <div className="field"><label htmlFor="u-city">City</label><input id="u-city" name="city" maxLength={60} required /></div>
          <div className="field"><label htmlFor="u-phone">Phone</label><input id="u-phone" name="phone" maxLength={30} required /></div>
          <div className="field"><label htmlFor="u-svc">Services (commas)</label><input id="u-svc" name="services" /></div>
          <div className="field"><label htmlFor="u-rating">Google rating (optional)</label><input id="u-rating" name="rating" type="number" step="0.1" min={1} max={5} /></div>
          <div className="field"><label htmlFor="u-count">Number of reviews (optional)</label><input id="u-count" name="rating_count" type="number" min={1} /></div>
          <div className="field"><label htmlFor="u-web">Website (https, optional)</label><input id="u-web" name="website" type="url" /></div>
          <div className="field"><label htmlFor="u-fb">Facebook link (optional)</label><input id="u-fb" name="facebook" type="url" /></div>
          <div className="field"><label htmlFor="u-ig">Instagram link (optional)</label><input id="u-ig" name="instagram" type="url" /></div>
          <div className="field"><label htmlFor="u-yt">YouTube link (optional)</label><input id="u-yt" name="youtube" type="url" /></div>
          <div style={{ display: "flex", alignItems: "end", marginBottom: 14 }}><button className="btn-primary" type="submit">Make page</button></div>
        </form>
        {unclaimed.map((u) => (
          <div key={u.id} className="autocard" style={{ marginBottom: 8, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between" }}>
            <div><strong>{u.name}</strong><span className="statuspill" style={{ marginLeft: 8 }}>{u.claimedAt ? "claimed" : "waiting"}</span><br /><span style={{ color: "var(--color-muted)", fontSize: 13 }}>{u.city ?? ""} · {u.source ?? "unknown"} · {fmt(u.createdAt)}</span></div>
            <span style={{ display: "flex", gap: 8 }}><a className="btn-ghost" href={`/claim/${u.token}`} target="_blank" rel="noopener noreferrer">Open private link</a> {!u.claimedAt && <a className="btn-ghost" href={`/claim/${u.token}/qr`} target="_blank" rel="noopener noreferrer">QR for walk-in</a>}</span>
          </div>
        ))}
        {!unclaimed.length && <p className="lead" style={{ fontSize: 14 }}>None yet.</p>}
        </section>
        <section hidden={!show("markets")}>
        <h1 id="markets" style={{ marginTop: 32 }}>Markets</h1>
        <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>Each market is a metro area with its own homepage. Visitors are sent to the launched market they are in. Turn a market on only when it has Channels.</p>
        {mkt && MKT_MSG[mkt] && <p className={`note ${mkt === "saved" ? "ok" : ""}`}>{MKT_MSG[mkt]}</p>}
        {(markets ?? []).map((mk) => {
          const n = (mkChannels ?? []).filter((c) => {
            const e = c.markets as { slug: string } | { slug: string }[] | null;
            return (Array.isArray(e) ? e[0]?.slug : e?.slug) === mk.slug;
          }).length;
          const w = (waitlist ?? []).filter((x) => x.market_slug === mk.slug).length;
          return (
            <div key={mk.slug} className="autocard" style={{ marginBottom: 8, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between" }}>
              <div>
                <strong>{mk.name}</strong> <span style={{ color: "var(--color-muted)", fontSize: 13 }}>/{mk.slug}</span>
                <span className="statuspill" style={{ marginLeft: 8 }}>{mk.launched ? "launched" : "not launched"}</span><br />
                <span style={{ fontSize: 13 }}>{n} Channel{n === 1 ? "" : "s"} · {w} on the waitlist</span>
              </div>
              <form action={setMarketLaunched}>
                <input type="hidden" name="slug" value={mk.slug} />
                <input type="hidden" name="launched" value={mk.launched ? "0" : "1"} />
                <button className="btn-ghost" type="submit">{mk.launched ? "Turn off" : "Launch"}</button>
              </form>
            </div>
          );
        })}
        <form action={assignChannelMarket} className="autocard" style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", margin: "12px 0" }}>
          <div className="field"><label htmlFor="m-slug">Move a Channel (slug)</label><input id="m-slug" name="slug" maxLength={80} /></div>
          <div className="field"><label htmlFor="m-mkt">To market</label>
            <select id="m-mkt" name="market">{(markets ?? []).map((mk) => <option key={mk.slug} value={mk.slug}>{mk.name}</option>)}</select>
          </div>
          <div style={{ display: "flex", alignItems: "end", marginBottom: 14 }}><button className="btn-primary" type="submit">Move</button></div>
        </form>
        {(waitlist ?? []).length > 0 && (
          <p className="lead" style={{ fontSize: 13 }}>
            Waitlist by ZIP: {Object.entries((waitlist ?? []).reduce<Record<string, number>>((acc, x) => { const k = x.zip ?? "no zip"; acc[k] = (acc[k] ?? 0) + 1; return acc; }, {})).map(([z, c]) => `${z} (${c})`).join(" · ")}
          </p>
        )}

        </section>
        <section hidden={!show("tracking")}>
        <h1 id="tracking" style={{ marginTop: 32 }}>Tracking numbers</h1>
        <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>Assign a Twilio number you bought to a Channel by its slug. Leave the number blank to remove it. The owner sets which phone it rings.</p>
        {trk && TRK_MSG[trk] && <p className={`note ${trk === "saved" ? "ok" : ""}`}>{TRK_MSG[trk]}</p>}
        <form action={assignTrackingNumber} className="autocard" style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", marginBottom: 12 }}>
          <div className="field"><label htmlFor="t-slug">Channel slug</label><input id="t-slug" name="slug" maxLength={80} /></div>
          <div className="field"><label htmlFor="t-num">Twilio number</label><input id="t-num" name="number" type="tel" placeholder="(423) 555-0100" /></div>
          <div style={{ display: "flex", alignItems: "end", marginBottom: 14 }}><button className="btn-primary" type="submit">Save number</button></div>
        </form>
        {(tracked ?? []).map((t) => (
          <div key={t.slug} className="autocard" style={{ marginBottom: 8 }}>
            <strong>{t.name}</strong> <span style={{ color: "var(--color-muted)", fontSize: 13 }}>/{t.slug}</span><br />
            <span style={{ fontSize: 13 }}>{t.tracking_number} → {t.forward_to ?? "no phone set"}{t.missed_call_text ? " · text-back on" : ""}</span>
          </div>
        ))}
        {!(tracked ?? []).length && <p className="lead" style={{ fontSize: 14 }}>No tracking numbers assigned yet.</p>}

        </section>
        <section hidden={!show("signups")}>
        <h1 style={{ marginTop: 32 }}>Signups</h1>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0" }}>
          {FILTERS.map((x) => (
            <Link
              key={x.key}
              href={`/admin?${view ? `view=${view}&` : ""}f=${x.key}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              className={f === x.key ? "btn-primary" : "btn-ghost"}
            >
              {x.label} ({counts[x.key] ?? 0})
            </Link>
          ))}
        </div>
        <form method="get" style={{ marginBottom: 16 }}>
          <input type="hidden" name="f" value={f} />
          {view && <input type="hidden" name="view" value={view} />}
          <input
            name="q"
            defaultValue={q}
            placeholder="Search email, business, city, Network, phone"
            style={{ width: "100%", background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: "10px 12px" }}
          />
        </form>
        {shown.length === 0 && <p className="lead">No signups match.</p>}
        {shown.map((s) => {
          const miss = missing(s);
          return (
            <div key={s.user_id} className="autocard" style={{ marginBottom: 14 }}>
              <h3>
                {s.name ?? s.email}
                <span className="statuspill" style={{ marginLeft: 8 }}>{s.channel_id ? (s.status === "draft" ? "draft" : s.status) : "no channel"}</span>
                {s.tier === "pro" && <span className="statuspill" style={{ marginLeft: 6 }}>pro</span>}
                {s.comp_code && <span className="statuspill" style={{ marginLeft: 6 }}>{s.comp_code} · through {fmt(s.pro_until)}</span>}
              </h3>
              <p>
                <a href={`mailto:${s.email}`}>{s.email}</a>{s.phone ? <> · <a href={`tel:${s.phone}`}>{s.phone}</a></> : null}
                <br />{s.network_name ?? "No Network"} · {s.city ?? "no city"} · SMS consent: {s.sms_consent ? "yes" : "no"}
                {s.status === "pending" && <><br /><b>{confirmed.has(s.user_id) ? "Email confirmed" : "Email NOT confirmed"}</b></>}
                <br />Signed up {fmt(s.signed_up_at)} · Last sign-in {fmt(s.last_sign_in_at)}
                {miss.length > 0 && <><br />Missing: {miss.join(", ")}</>}
              </p>
              <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
                {s.slug && <Link href={`/channel/${s.slug}`} className="btn-ghost">Preview</Link>}
                {s.channel_id && <Link href={`/admin/channel/${s.channel_id}`} className="btn-ghost">Activity</Link>}
                {s.channel_id && (
                  <form action={emailSetup} style={{ display: "flex", gap: 6 }}>
                    <input type="hidden" name="id" value={s.channel_id} />
                    <input name="first_name" placeholder="First name" aria-label="First name" style={{ width: 120 }} />
                    <button className="btn-ghost" type="submit">Email: you&apos;re set up</button>
                  </form>
                )}
                {s.channel_id && s.status !== "live" && (
                  <form action={setChannelStatus}>
                    <input type="hidden" name="id" value={s.channel_id} />
                    <input type="hidden" name="status" value="live" />
                    <button className="btn-primary" type="submit">Approve &amp; publish</button>
                  </form>
                )}
                {s.channel_id && s.status === "live" && (
                  <form action={setChannelStatus}>
                    <input type="hidden" name="id" value={s.channel_id} />
                    <input type="hidden" name="status" value="paused" />
                    <button className="btn-ghost" type="submit">Pause</button>
                  </form>
                )}
                {s.channel_id && s.status !== "paused" && s.status !== "live" && (
                  <form action={setChannelStatus}>
                    <input type="hidden" name="id" value={s.channel_id} />
                    <input type="hidden" name="status" value="paused" />
                    <button className="btn-ghost" type="submit">Reject / pause</button>
                  </form>
                )}
              </div>
              <form action={saveNote} style={{ marginTop: 12, display: "flex", gap: 8 }}>
                <input type="hidden" name="user_id" value={s.user_id} />
                <input
                  name="note"
                  defaultValue={s.note}
                  maxLength={2000}
                  placeholder="Private note (only you see this)"
                  style={{ flex: 1, background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: "8px 10px" }}
                />
                <button className="btn-ghost" type="submit">Save note</button>
              </form>
            </div>
          );
        })}

        </section>
        <section hidden={!show("inbox")}>
        <h1 style={{ marginTop: 40 }}>Inbox{unread > 0 ? ` (${unread} new)` : ""}</h1>
        {(messages ?? []).length === 0 && <p className="lead">No messages yet.</p>}
        {(messages ?? []).map((m) => (
          <div key={m.id} className="autocard" style={{ marginBottom: 14, opacity: m.read ? 0.6 : 1 }}>
            <h3>{m.name} {!m.read && <span className="statuspill" style={{ marginLeft: 8 }}>new</span>}</h3>
            <p style={{ whiteSpace: "pre-wrap" }}>{m.message}</p>
            <p>
              <a href={`mailto:${m.email}`}>{m.email}</a> · {new Date(m.created_at).toLocaleString("en-US", { timeZone: "America/New_York" })}
            </p>
            {!m.read && (
              <form action={markMessageRead} style={{ marginTop: 10 }}>
                <input type="hidden" name="id" value={m.id} />
                <button className="btn-ghost" type="submit">Mark read</button>
              </form>
            )}
          </div>
        ))}

        </section>
      </div>
    </>
  );
}
