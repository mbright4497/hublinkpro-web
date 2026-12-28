import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { saveChannel, quickStart, publishChannel, resendListingLink, signOut, setRequestStatus, addPortfolioItem, deletePortfolioItem, redeemCode, saveAvailability, cancelBooking, saveCalls, saveSos, sosArrived, sosDone, truckGoLive, truckGoOffline } from "./actions";
import { SLOT_LENGTHS, TIMEZONES, WEEKDAYS, fmtWhen } from "@/lib/booking";
import MediaField from "@/components/MediaField";
import WorkAddForm from "@/components/WorkAddForm";
import ShareChannel from "@/components/ShareChannel";
import AccentPicker from "@/components/AccentPicker";
import { isPaidTier } from "@/lib/accent";
import { ADMIN_EMAIL } from "@/lib/supabase/env";
import { canUseVideo } from "@/lib/video-access";
import BackgroundPicker from "@/components/BackgroundPicker";
import TruckLiveCard from "@/components/TruckLiveCard";
import { SOCIALS } from "@/lib/media";
import { SOS_CATEGORIES, categoryLabel } from "@/lib/sos-categories";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { answerStat } from "@/lib/sos";
import { isDue, todayIn, type Lead } from "@/lib/crm";
import DashTabs, { type DashTab } from "@/components/DashTabs";
import { channelStrength } from "@/lib/starter";
import { googleConfigured } from "@/lib/google";
import { disconnectGoogle } from "./google-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your Channel | HubLinkPro" };

const ERRORS: Record<string, string> = {
  name: "Add your business name.",
  email: "That email address doesn't look right.",
  url: "One of your links doesn't look like a web address.",
  social: "One of your social links isn't a web address for that site (for example, the Facebook box needs a facebook.com link).",
  reel: "One of your reels isn't a link from TikTok, Instagram, Facebook, YouTube, or Vimeo.",
  save: "We couldn't save that. Try again.",
  location: "We couldn't read your location. Allow location access and try again.",
  notfound: "We couldn't find that Channel.",
  publish: "Add your business name and pick what you do, then press Publish my Channel again.",
  quick: "Please fill in your business name, what you do, your city, and a phone number with area code.",
};
const STATUS_TEXT: Record<string, string> = {
  draft: "Draft — only you can see it",
  pending: "Waiting for review",
  live: "Live on HubLinkPro",
  paused: "Paused — not visible to the public",
};

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: channels }, { data: networks }] = await Promise.all([
    supabase.from("channels").select("*").eq("owner_id", user.id).order("id").limit(1),
    supabase.from("networks").select("id,name").order("display_order"),
  ]);
  const ch = channels?.[0] ?? null;
  const { data: requests } = ch
    ? await supabase
        .from("booking_requests")
        .select("id,name,phone,email,service,message,preferred_time,sms_consent,status,created_at")
        .eq("channel_id", ch.id)
        .order("created_at", { ascending: false })
        .limit(50)
    : { data: [] };
  const { data: truckRow } = ch?.is_food_truck
    ? await supabase.from("truck_locations").select("live_until,note").eq("channel_id", ch.id).maybeSingle()
    : { data: null };
  const [{ data: rules }, { data: upcoming }] = ch
    ? await Promise.all([
        supabase.from("availability_rules").select("weekday,start_time,end_time").eq("channel_id", ch.id),
        supabase
          .from("bookings")
          .select("id,name,phone,email,service,message,starts_at,sms_consent")
          .eq("channel_id", ch.id)
          .eq("status", "confirmed")
          .gte("starts_at", new Date().toISOString())
          .order("starts_at")
          .limit(50),
      ])
    : [{ data: [] }, { data: [] }];
  const { data: calls } = ch
    ? await supabase
        .from("call_logs")
        .select("id,from_number,status,duration_seconds,texted,created_at")
        .eq("channel_id", ch.id)
        .order("created_at", { ascending: false })
        .limit(25)
    : { data: [] };
  // Just the counts for the "Your leads" card; the full CRM lives at /dashboard/crm.
  const { data: leadRows } = ch
    ? await supabase.from("leads").select("status,follow_up_on").eq("channel_id", ch.id).limit(2000)
    : { data: [] };
  const leadList = (leadRows ?? []) as Pick<Lead, "status" | "follow_up_on">[];
  const leadToday = ch ? todayIn(ch.booking_timezone) : "";
  const leadNew = leadList.filter((l) => l.status === "new").length;
  const leadDue = leadList.filter((l) => isDue(l as Lead, leadToday)).length;
  const SOS_MSG: Record<string, string> = {
    saved: "Emergency settings saved.",
    arrived: "Marked as arrived.",
    done: "Job marked done.",
    pro: "Emergency jobs are a Pro feature.",
    nophone: "Add the phone to ring (in Calls below) before going on call.",
    nocats: "Pick at least one kind of emergency you take.",
    error: "Something went wrong. Try again.",
  };
  const sosDb = ch && ch.tier === "pro" ? supabaseAdmin() : null;
  const { data: sosJobs } = sosDb && ch
    ? await sosDb.from("sos_requests").select("id,category,name,phone,problem,zip,status,eta_minutes,claimed_at").eq("claimed_channel_id", ch.id).in("status", ["claimed", "arrived"]).order("claimed_at", { ascending: false })
    : { data: [] };
  const sosStat = ch && ch.tier === "pro" ? await answerStat(ch.id) : { jobs: 0, medianMin: null };
  const CALLS_MSG: Record<string, string> = {
    saved: "Call settings saved.",
    badphone: "Enter a 10-digit US phone number.",
    nonumber: "Your tracking number isn't set up yet, so text-back can't be turned on.",
    nophone: "Add the phone to ring before turning on text-back.",
    error: "Something went wrong. Try again.",
  };
  const gDb = ch && googleConfigured() ? supabaseAdmin() : null;
  const { data: gConn } = gDb && ch
    ? await gDb.from("channel_google_connections").select("google_email,last_error").eq("channel_id", ch.id).maybeSingle()
    : { data: null };
  const GOOGLE_MSG: Record<string, string> = {
    connected: "Google is connected. Booking confirmations now go out from your own email.",
    disconnected: "Google is disconnected. Confirmations go out from HubLinkPro again.",
    declined: "No problem. Nothing was connected.",
    noperm: "Google didn't get permission to send. Press Connect again and leave the box for sending email ticked.",
    off: "Connecting Google isn't turned on yet.",
    error: "Something went wrong. Try again.",
    e_state: "Something went wrong (the connect link expired or was altered). Try again.",
    e_user: "Something went wrong (you were signed out partway). Sign in and try again.",
    e_channel: "Something went wrong (that Channel isn't on this account). Try again.",
    e_token: "Something went wrong (Google wouldn't hand over the keys). Try again.",
    e_refresh: "Something went wrong (Google sent no long-term permission). Try again.",
    e_db: "Something went wrong on our side (database). Try again.",
    e_save: "Something went wrong on our side (couldn't save the connection). Try again.",
  };
  const ruleByDay = new Map((rules ?? []).map((r) => [r.weekday as number, r]));
  const CAL_MSG: Record<string, string> = {
    saved: "Calendar saved.",
    cancelled: "Booking cancelled. That time is open again.",
    invalid: "Check the settings and try again.",
    hours: "End time must be after start time.",
    nodays: "Pick at least one day to take bookings.",
    error: "Something went wrong. Try again.",
  };
  const { data: work } = ch
    ? await supabase
        .from("portfolio_items")
        .select("id,title,caption,image_url,before_url,video_url")
        .eq("channel_id", ch.id)
        .order("sort_order")
        .order("id")
    : { data: [] };
  const workLimit = ch?.tier === "pro" ? null : 3;
  const workFull = workLimit !== null && (work?.length ?? 0) >= workLimit;
  const WORK_MSG: Record<string, string> = {
    added: "Added to your Channel.",
    removed: "Removed.",
    missing: "Add a photo or a video, and a short title.",
    limit: "Free Channels can show 3 jobs. Remove one, or upgrade to show more.",
    error: "Something went wrong. Try again.",
  };
  const CODE_MSG: Record<string, string> = {
    ok: "Code accepted. Pro features are now unlocked on your Channel.",
    empty: "Type your code first.",
    invalid: "That code isn't valid or has expired. Check the spelling.",
    used_up: "That code has been fully used.",
    already: "You've already used that code.",
    already_pro: "Your Channel already has Pro.",
    no_channel: "Create your Channel first, then enter the code.",
    throttled: "Too many tries. Wait an hour and try again.",
    login: "Please sign in again.",
    error: "Something went wrong. Try again.",
  };
  const proThrough = ch?.pro_until ? new Date(ch.pro_until).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", year: "numeric" }) : null;
  const editable = !ch || ch.status !== "pending";
  const leadProgress = leadList.filter((l) => ["contacted", "quoted", "booked"].includes(l.status)).length;
  // Which tab we're on. After a save the actions send people back with a result message (?cal=saved and so on),
  // so the message tells us which tab to stay on.
  const TAB_KEYS = ["home", "schedule", "work", "look", "plan"];
  const inferred: DashTab =
    sp.cal || sp.sos || sp.calls ? "schedule" : sp.work ? "work" : sp.code ? "plan" : sp.error || sp.saved || sp.submitted ? "look" : "home";
  const tab: DashTab = !ch ? "look" : sp.tab && TAB_KEYS.includes(sp.tab) ? (sp.tab as DashTab) : inferred;
  const nextBooking = upcoming?.[0] ?? null;

  return (
    <>
      <nav className="nav">
        <Link href="/" className="brand">
          <span className="logo">H</span>
          <span>HubLink<span className="pro">Pro</span></span>
        </Link>
        <span className="navemail">{user.email}</span>
        <form action={signOut}>
          <button className="btn-ghost signout" type="submit">Sign out</button>
        </form>
      </nav>
      <div className="page">
        <h1>{ch ? "Your Channel" : "Create your Channel"}</h1>
        {(!ch || tab === "home") && (
          <p className="lead">
            Your Channel is your station on HubLinkPro: who you are, what you do, a short commercial,
            and a button that lets neighbors book you.
          </p>
        )}

        {sp.error && <p className="note">{ERRORS[sp.error] ?? "Something went wrong."}</p>}
        {sp.saved && <p className="note ok">Saved.</p>}
        {ch && ch.status === "draft" && !sp.submitted && (tab === "home" || tab === "look") && (
          <section className="publishcard">
            <h2>Your Channel isn&apos;t live yet</h2>
            <p>
              Right now only you can see it. When it looks good, press <b>Publish my Channel</b> and we&apos;ll review it.
              You can keep editing any time.
            </p>
            <ul className="pubcheck">
              {[
                ["Business name", !!ch.name?.trim()],
                ["What you do", !!ch.network_id],
                ["Logo", !!ch.logo_url],
                ["Phone number", !!ch.phone],
                ["Short tagline", !!ch.tagline],
              ].map(([label, ok]) => (
                <li key={String(label)} className={ok ? "ok" : ""}>{ok ? "✓" : "○"} {label}</li>
              ))}
            </ul>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <form action={publishChannel}>
                <button className="btn-primary" type="submit">Publish my Channel</button>
              </form>
              {tab === "home" && (
                <Link href="/dashboard?tab=look" className="btn-ghost">Add more first</Link>
              )}
            </div>
          </section>
        )}
        {sp.submitted && (
          <p className="note ok">
            {ch?.status === "live" ? <>You&apos;re live. Send your link to anybody. You can keep editing any time.</> : <>Got it. Check your email and press the confirm button. We review your page before it goes live.</>}
          </p>
        )}
        {ch?.status === "pending" && (
          <form action={resendListingLink} style={{ margin: "0 0 14px" }}>
            <button className="btn-ghost" type="submit">Send my confirm email again</button>
            {sp.sent && <p style={{ fontSize: 13, marginTop: 8 }}>Check your inbox. It can take a couple of minutes.</p>}
          </form>
        )}
        {ch && (
          <p className="statuspill">
            {STATUS_TEXT[ch.status]}
            {" · "}
            <Link href={`/channel/${ch.slug}`} style={{ color: "var(--color-brand2)" }}>
              Preview your Channel →
            </Link>
          </p>
        )}

        {ch && tab === "home" && ch.status === "live" && (
          <>
          <p style={{ margin: "0 0 14px" }}><a className="btn-primary" style={{ width: "100%", justifyContent: "center" }} href="/dashboard/quotes">💵 Send a quote</a></p>
          <p style={{ margin: "0 0 14px" }}><a className="btn-primary" style={{ width: "100%", justifyContent: "center" }} href="/dashboard/job-photos">📸 Job photos</a></p>
          <p style={{ margin: "0 0 14px" }}><a className="btn-primary" style={{ width: "100%", justifyContent: "center" }} href="/dashboard/shout-outs">📣 Get a shout-out</a></p>
          </>
        )}
        {ch && tab === "home" && (await canUseVideo(user)) && (
          <p style={{ margin: "0 0 16px", display: "flex", gap: 10, flexWrap: "wrap" }}>
            <a className="btn-primary" href="/dashboard/video">🎥 HubLink Video</a>
            <a className="btn-ghost" href="/dashboard/show">📥 Videos people sent me</a>
          </p>
        )}

        {ch && tab === "home" && sp.started && (
          <p className="note ok">Your draft is ready. Check it below, add what is missing, then press Publish.</p>
        )}
        {ch && tab === "home" && !SOCIALS.some((sc) => (ch.social_links as Record<string, string> | null)?.[sc.key]) && (
          <div className="autocard" style={{ marginBottom: 16, display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
            <div>
              <strong>Add your social media</strong><br />
              <span style={{ color: "var(--color-muted)", fontSize: 14 }}>Put your Facebook, Instagram or TikTok on your Channel so people can follow you.</span>
            </div>
            <Link href="/dashboard?tab=look#social" className="btn-primary">Add my links</Link>
          </div>
        )}
        {ch && tab === "home" && (() => {
          const st = channelStrength({ ...ch, social_links: (ch.social_links ?? {}) as Record<string, string> });
          return (
            <section className="strength" style={{ margin: "8px 0 24px" }}>
              <h2 className="dsec" style={{ borderTop: 0, paddingTop: 0, marginTop: 0 }}>Channel strength: {st.pct}%</h2>
              <div style={{ height: 8, borderRadius: 4, background: "rgba(255,255,255,.12)", overflow: "hidden", marginBottom: 12 }} role="progressbar" aria-valuenow={st.pct} aria-valuemin={0} aria-valuemax={100}>
                <div style={{ width: `${st.pct}%`, height: "100%", background: "var(--color-brand2)" }} />
              </div>
              {st.next ? (
                <p style={{ margin: "0 0 10px" }}>
                  <b>Next step:</b> {st.next.tip}{" "}
                  <Link href={st.next.key === "booking" ? "/dashboard?tab=schedule" : "/dashboard?tab=look"} style={{ color: "var(--color-brand2)" }}>Do it →</Link>
                </p>
              ) : (
                <p style={{ margin: "0 0 10px" }}>Everything is filled in. Nice work.</p>
              )}
              <ul className="pubcheck">
                {st.items.map((i) => (
                  <li key={i.key} className={i.ok ? "ok" : ""}>{i.ok ? "✓" : "○"} {i.label}</li>
                ))}
              </ul>
            </section>
          );
        })()}

        {ch && <DashTabs active={tab} leadsBadge={leadNew} scheduleBadge={upcoming?.length ?? 0} />}

        {ch && ch.status === "live" && tab === "home" && (
          <section id="share" className="sharebox" style={{ margin: "8px 0 28px" }}>
            <div>
              <h2 className="dsec" style={{ borderTop: 0, paddingTop: 0, marginTop: 0 }}>Share your Channel</h2>
              <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>
                Put this QR code on your truck, yard signs, invoices, or business cards. Scans open your Channel.
              </p>
              <p style={{ fontSize: 14, margin: "0 0 12px", wordBreak: "break-all" }}>
                hublinkpro.com/channel/{ch.slug}
              </p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <ShareChannel url={`https://hublinkpro.com/channel/${ch.slug}`} name={ch.name} />
                <a href={`/channel/${ch.slug}/vcard`} className="btn-ghost">👤 Save to contacts</a>
                <a href={`/channel/${ch.slug}/qr?download=1`} className="btn-ghost">⬇ Download QR</a>
              </div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/channel/${ch.slug}/qr`} alt={`QR code for ${ch.name}`} width={132} height={132} className="qrimg" />
          </section>
        )}

        {ch && tab === "home" && (
          <section id="leads" style={{ margin: "8px 0 28px" }}>
            <h2 className="dsec" style={{ borderTop: 0, paddingTop: 0, marginTop: 0 }}>Today</h2>
            <div className="crm-stats">
              <Link href="/dashboard/crm?show=new" className="crm-stat">
                <b style={{ color: "#60a5fa" }}>{leadNew}</b>
                <span>New leads</span>
              </Link>
              <Link href="/dashboard/crm?show=due" className={`crm-stat${leadDue ? " hot" : ""}`}>
                <b style={{ color: leadDue ? "#fb923c" : undefined }}>{leadDue}</b>
                <span>Follow-ups due</span>
              </Link>
              <Link href="/dashboard/crm?show=progress" className="crm-stat">
                <b style={{ color: "#34d399" }}>{leadProgress}</b>
                <span>In progress</span>
              </Link>
              <Link href="/dashboard?tab=schedule" className="crm-stat">
                <b>{upcoming?.length ?? 0}</b>
                <span>Upcoming bookings</span>
              </Link>
            </div>
            {nextBooking && (
              <p className="lead" style={{ fontSize: 14, margin: "0 0 10px" }}>
                Next booking: <strong>{fmtWhen(nextBooking.starts_at, ch.booking_timezone)}</strong> with {nextBooking.name}.
              </p>
            )}
            <p style={{ margin: 0 }}>
              <Link href="/dashboard/crm" style={{ color: "var(--color-brand2)", fontWeight: 800, fontSize: 14 }}>
                {leadList.length === 0 ? "Open your leads. Everyone who books, asks, or calls lands there on their own →" : "Open your leads →"}
              </Link>
            </p>
          </section>
        )}

        {ch && tab === "schedule" && gDb && (
          <section id="google" style={{ margin: "8px 0 28px" }}>
            <h2 className="dsec" style={{ borderTop: 0, paddingTop: 0 }}>Send confirmations from your own email</h2>
            {sp.google && GOOGLE_MSG[sp.google] && <p className={`note ${sp.google === "connected" || sp.google === "disconnected" ? "ok" : ""}`}>{GOOGLE_MSG[sp.google]}</p>}
            {gConn ? (
              <>
                <p className="lead" style={{ fontSize: 14 }}>
                  Connected as <strong>{gConn.google_email}</strong>. When a customer books, their confirmation is sent from this address, so replies come straight to you.
                </p>
                {gConn.last_error && <p className="note">{gConn.last_error}</p>}
                <form action={disconnectGoogle}><button className="btn-ghost" type="submit">Disconnect Google</button></form>
              </>
            ) : (
              <>
                <p className="lead" style={{ fontSize: 14 }}>
                  Connect your Google account and booking confirmations go to your customers from your own email address. HubLinkPro can only send these emails. It can&apos;t read your inbox, and you can disconnect any time.
                </p>
                <a className="btn-primary" href="/api/google/connect">Connect Google</a>
              </>
            )}
          </section>
        )}

        {ch && tab === "schedule" && (
          <section id="bookings" style={{ margin: "8px 0 28px" }}>
            <h2 className="dsec" style={{ borderTop: 0, paddingTop: 0 }}>Booking calendar</h2>
            {sp.cal && CAL_MSG[sp.cal] && <p className={`note ${sp.cal === "saved" || sp.cal === "cancelled" ? "ok" : ""}`}>{CAL_MSG[sp.cal]}</p>}
            <p className="lead" style={{ fontSize: 14 }}>
              Set your hours and neighbors can book a time right on your Channel page. Two people can never book the same slot.
            </p>
            <form action={saveAvailability}>
              <label className="consent">
                <input type="checkbox" name="booking_enabled" defaultChecked={ch.booking_enabled} />
                <span>Take bookings on my Channel page</span>
              </label>
              <div className="field">
                <label htmlFor="cal-slot">Appointment length</label>
                <select id="cal-slot" name="slot_minutes" defaultValue={ch.slot_minutes}>
                  {SLOT_LENGTHS.map((m) => <option key={m} value={m}>{m} minutes</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="cal-tz">Your time zone</label>
                <select id="cal-tz" name="booking_timezone" defaultValue={ch.booking_timezone}>
                  {TIMEZONES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="cal-notice">Earliest booking (hours from now)</label>
                <input id="cal-notice" name="booking_notice_hours" type="number" min={0} max={336} defaultValue={ch.booking_notice_hours} />
              </div>
              <div className="field">
                <label htmlFor="cal-window">How far ahead people can book (days)</label>
                <input id="cal-window" name="booking_window_days" type="number" min={1} max={90} defaultValue={ch.booking_window_days} />
              </div>
              <fieldset style={{ border: 0, padding: 0, margin: "0 0 14px" }}>
                <legend style={{ fontWeight: 600, marginBottom: 8 }}>Your hours</legend>
                {WEEKDAYS.map((name, d) => {
                  const r = ruleByDay.get(d);
                  return (
                    <div key={d} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", margin: "6px 0" }}>
                      <label style={{ width: 120, display: "flex", gap: 8, alignItems: "center" }}>
                        <input type="checkbox" name={`day_${d}`} defaultChecked={!!r} /> {name}
                      </label>
                      <input type="time" name={`start_${d}`} defaultValue={r ? String(r.start_time).slice(0, 5) : "09:00"} aria-label={`${name} start`} />
                      <span>to</span>
                      <input type="time" name={`end_${d}`} defaultValue={r ? String(r.end_time).slice(0, 5) : "17:00"} aria-label={`${name} end`} />
                    </div>
                  );
                })}
              </fieldset>
              <button className="btn-primary" type="submit">Save calendar</button>
            </form>

            <h3 style={{ fontSize: 16, margin: "24px 0 8px" }}>Upcoming bookings</h3>
            {!upcoming?.length ? (
              <p className="lead" style={{ fontSize: 14 }}>
                {ch.booking_enabled ? "Nothing booked yet." : "Turn on bookings above and times show up on your Channel page."}
              </p>
            ) : (
              upcoming.map((b) => (
                <div key={b.id} className="reqrow">
                  <strong>{fmtWhen(b.starts_at, ch.booking_timezone)}</strong> · {b.name} ·{" "}
                  <a href={`tel:${b.phone.replace(/[^0-9+]/g, "")}`} style={{ color: "var(--color-brand2)" }}>{b.phone}</a>
                  {b.email && <> · <a href={`mailto:${b.email}`} style={{ color: "var(--color-brand2)" }}>{b.email}</a></>}
                  <div className="meta">
                    {b.service ? `${b.service} · ` : ""}{b.sms_consent ? "OK to text" : "call or email only"}
                  </div>
                  {b.message && <p style={{ margin: "8px 0 0", whiteSpace: "pre-wrap" }}>{b.message}</p>}
                  <form action={cancelBooking} style={{ marginTop: 10 }}>
                    <input type="hidden" name="id" value={b.id} />
                    <button className="btn-ghost" type="submit">Cancel this booking</button>
                  </form>
                </div>
              ))
            )}
          </section>
        )}

        {ch && tab === "schedule" && (
          <section id="sos" style={{ margin: "8px 0 28px" }}>
            <h2 className="dsec" style={{ borderTop: 0, paddingTop: 0 }}>Emergency jobs (SOS)</h2>
            {sp.sos && SOS_MSG[sp.sos] && <p className={`note ${sp.sos === "saved" ? "ok" : ""}`}>{SOS_MSG[sp.sos]}</p>}
            {ch.tier !== "pro" ? (
              <p className="lead" style={{ fontSize: 14 }}>Emergency jobs come with Pro. Homeowners tap one button, we call you, and if you press 1 first, the job is yours. No bidding, no cut.</p>
            ) : (
              <>
              {!!sosJobs?.length && (
                <div style={{ marginBottom: 20 }}>
                  <h3 style={{ fontSize: 16, margin: "0 0 8px" }}>Your emergency jobs</h3>
                  {sosJobs.map((j) => (
                    <div key={j.id} className="bookbox" style={{ marginBottom: 10 }}>
                      <strong>{categoryLabel(j.category)}</strong> · {j.zip} · {j.status === "arrived" ? "on site" : `promised ${j.eta_minutes} min`}
                      <p style={{ margin: "6px 0" }}>{j.name} · <a href={`tel:${j.phone}`}>{j.phone}</a>{j.problem ? ` · ${j.problem}` : ""}</p>
                      <div style={{ display: "flex", gap: 8 }}>
                        {j.status === "claimed" && <form action={sosArrived}><input type="hidden" name="id" value={j.id} /><button className="btn-ghost" type="submit">I&apos;ve arrived</button></form>}
                        <form action={sosDone}><input type="hidden" name="id" value={j.id} /><button className="btn-primary" type="submit">Job done</button></form>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <p className="lead" style={{ fontSize: 14 }}>
                {sosStat.medianMin ? <>Homeowners see &quot;answers in about {sosStat.medianMin} min&quot; on your Channel. </> : <>After 5 emergency jobs your median answer time shows publicly ({sosStat.jobs} so far). </>}
                {ch.sos_strikes ? <>No-shows on record: {ch.sos_strikes}. Two pauses emergency calls.</> : null}
              </p>
              <form action={saveSos}>
                <label className="consent">
                  <input type="checkbox" name="on_call" defaultChecked={!!ch.on_call} />
                  <span>I&apos;m on call. Call my phone for emergencies in my area.</span>
                </label>
                {SOS_CATEGORIES.map((c) => (
                  <div key={c.slug} style={{ display: "flex", gap: 10, alignItems: "center", margin: "8px 0", flexWrap: "wrap" }}>
                    <label className="consent" style={{ margin: 0, flex: "1 1 200px" }}>
                      <input type="checkbox" name={`cat_${c.slug}`} defaultChecked={(ch.sos_categories ?? []).includes(c.slug)} />
                      <span>{c.label}</span>
                    </label>
                    <input name={`fee_${c.slug}`} placeholder="Call-out fee, e.g. $89-$149" maxLength={40} defaultValue={(ch.sos_fee_ranges as Record<string, string> | null)?.[c.slug] ?? ""} style={{ flex: "1 1 180px", background: "var(--color-ink2)", border: "1px solid var(--color-line)", borderRadius: 11, color: "#fff", padding: "10px 12px" }} />
                  </div>
                ))}
                <button className="btn-primary" type="submit" style={{ marginTop: 12 }}>Save emergency settings</button>
              </form>
              </>
            )}
          </section>
        )}

        {ch && tab === "schedule" && (
          <section id="calls" style={{ margin: "8px 0 28px" }}>
            <h2 className="dsec" style={{ borderTop: 0, paddingTop: 0 }}>Calls</h2>
            {sp.calls && CALLS_MSG[sp.calls] && <p className={`note ${sp.calls === "saved" ? "ok" : ""}`}>{CALLS_MSG[sp.calls]}</p>}
            {!ch.tracking_number ? (
              <p className="lead" style={{ fontSize: 14 }}>
                Your HubLinkPro tracking number isn&apos;t assigned yet. Once it is, calls to it ring your phone and show up here, and you can text missed callers your booking link.
              </p>
            ) : (
              <p className="lead" style={{ fontSize: 14 }}>
                Your tracking number is <strong>{String(ch.tracking_number).replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")}</strong>. Calls to it ring the phone below.
              </p>
            )}
            <form action={saveCalls}>
              <div className="field">
                <label htmlFor="calls-fwd">Ring this phone</label>
                <input id="calls-fwd" name="forward_to" type="tel" inputMode="tel" placeholder="(423) 555-0100" defaultValue={ch.forward_to ? String(ch.forward_to).replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3") : ""} />
              </div>
              <label className="consent">
                <input type="checkbox" name="missed_call_text" defaultChecked={ch.missed_call_text} />
                <span>When I miss a call, text the caller a link to book a time</span>
              </label>
              <button className="btn-primary" type="submit">Save call settings</button>
            </form>
            <h3 style={{ fontSize: 16, margin: "24px 0 8px" }}>Recent calls</h3>
            {!calls?.length ? (
              <p className="lead" style={{ fontSize: 14 }}>No calls yet.</p>
            ) : (
              calls.map((c) => (
                <div key={c.id} className="reqrow">
                  <strong>{c.from_number ?? "Private number"}</strong> ·{" "}
                  {c.status === "answered" ? "Answered" : c.status === "missed" ? "Missed" : c.status === "failed" ? "Could not connect" : "Ringing"}
                  {c.status === "answered" && c.duration_seconds ? ` (${c.duration_seconds}s)` : ""}
                  {c.texted ? " · booking link texted" : ""}
                  <div className="meta">{fmtWhen(c.created_at, ch.booking_timezone)}</div>
                </div>
              ))
            )}
          </section>
        )}

        {ch && tab === "schedule" && (
          <section id="requests" style={{ margin: "8px 0 28px" }}>
            <h2 className="dsec" style={{ borderTop: 0, paddingTop: 0 }}>Booking requests</h2>
            {!requests?.length ? (
              <p className="lead" style={{ fontSize: 14 }}>
                {ch.status === "live"
                  ? "Nothing yet. Requests from your Channel page show up here."
                  : "Once your Channel is live, requests from neighbors show up here."}
              </p>
            ) : (
              requests.map((r) => (
                <div key={r.id} className="reqrow">
                  <strong>{r.name}</strong> · <a href={`tel:${r.phone.replace(/[^0-9+]/g, "")}`} style={{ color: "var(--color-brand2)" }}>{r.phone}</a>
                  {r.email && <> · <a href={`mailto:${r.email}`} style={{ color: "var(--color-brand2)" }}>{r.email}</a></>}
                  <div className="meta">
                    {new Date(r.created_at).toLocaleString("en-US", { timeZone: "America/New_York" })}
                    {r.service ? ` · ${r.service}` : ""}{r.preferred_time ? ` · ${r.preferred_time}` : ""}
                    {r.sms_consent ? " · OK to text" : " · call or email only"}
                  </div>
                  {r.message && <p style={{ margin: "8px 0 0", whiteSpace: "pre-wrap" }}>{r.message}</p>}
                  <form action={setRequestStatus} style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center" }}>
                    <input type="hidden" name="id" value={r.id} />
                    <select name="status" defaultValue={r.status} style={{ background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: "6px 10px" }}>
                      <option value="new">New</option>
                      <option value="contacted">Contacted</option>
                      <option value="booked">Booked</option>
                      <option value="closed">Closed</option>
                    </select>
                    <button className="btn-ghost" type="submit">Update</button>
                  </form>
                </div>
              ))
            )}
          </section>
        )}

        {ch && tab === "plan" && (
          <section id="plan" style={{ margin: "8px 0 28px" }}>
            <h2 className="dsec" style={{ borderTop: 0, paddingTop: 0 }}>Your plan</h2>
            {sp.code && CODE_MSG[sp.code] && (
              <p className={`note ${sp.code === "ok" ? "ok" : ""}`}>{CODE_MSG[sp.code]}</p>
            )}
            {ch.tier === "pro" ? (
              <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>
                <span className="statuspill">Pro</span>{" "}
                {proThrough ? `Founding member. Pro features are free through ${proThrough}.` : "All Pro features are on."}
              </p>
            ) : (
              <>
                <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>Free plan. Got a founding-member code? Enter it to unlock Pro.</p>
                <form action={redeemCode} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input name="code" placeholder="Your code" autoCapitalize="characters" autoComplete="off" maxLength={40} aria-label="Founding-member code" style={{ flex: "1 1 180px", background: "var(--color-ink)", color: "#fff", border: "1px solid var(--color-line)", borderRadius: 8, padding: "10px 12px", textTransform: "uppercase" }} />
                  <button className="btn-primary" type="submit">Apply code</button>
                </form>
              </>
            )}
          </section>
        )}

        {ch?.is_food_truck && tab === "work" && (
          <section style={{ margin: "8px 0 28px" }}>
            <TruckLiveCard goLive={truckGoLive} goOffline={truckGoOffline} liveUntil={truckRow?.live_until ?? null} note={truckRow?.note ?? null} />
          </section>
        )}

        {ch && tab === "work" && (
          <section id="work" style={{ margin: "8px 0 28px" }}>
            <h2 className="dsec" style={{ borderTop: 0, paddingTop: 0 }}>Your work</h2>
            <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>
              Show neighbors jobs you&apos;ve finished. Pick video, photo, or before &amp; after, upload it, and add it.
              {workLimit !== null && ` Free Channels show up to ${workLimit} jobs (${work?.length ?? 0} used).`}
            </p>
            {sp.work && WORK_MSG[sp.work] && (
              <p className={`note ${sp.work === "added" || sp.work === "removed" ? "ok" : ""}`}>{WORK_MSG[sp.work]}</p>
            )}
            <div className="workgrid">
              {(work ?? []).map((w) => (
                <div key={w.id} className="workitem">
                  {w.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={w.image_url} alt="" />
                  ) : (
                    <video src={`${w.video_url}#t=0.1`} muted playsInline preload="metadata" />
                  )}
                  <div className="workmeta">
                    <strong>{w.title}</strong>
                    {w.video_url && <span className="statuspill">video</span>}
                    {w.before_url && <span className="statuspill">before/after</span>}
                    <form action={deletePortfolioItem}>
                      <input type="hidden" name="id" value={w.id} />
                      <button className="btn-ghost" type="submit">Remove</button>
                    </form>
                  </div>
                </div>
              ))}
              {!workFull && (
                <a href="#add-work" className="workitem nextadd">
                  <span className="plus" aria-hidden="true">＋</span>
                  <strong>Add video or photo</strong>
                  <small>Next up on your Channel</small>
                </a>
              )}
            </div>
            {workFull ? (
              <p className="lead" style={{ fontSize: 14 }}>You&apos;ve used all {workLimit} free spots. Remove one to add another.</p>
            ) : (
              <div id="add-work"><WorkAddForm action={addPortfolioItem} userId={user.id} /></div>
            )}
          </section>
        )}

        {!ch && sp.full !== "1" && (
          <form action={quickStart} className="quickstart">
            <h2 className="dsec" style={{ borderTop: 0, paddingTop: 0, marginTop: 0 }}>Build your Channel in about a minute</h2>
            <p className="lead" style={{ fontSize: 14, marginTop: 0 }}>
              Five quick answers. We set up a draft for you. Nothing goes live until you say so, and you can change everything after.
            </p>
            <div className="field">
              <label>1. Business name</label>
              <input name="name" required maxLength={100} placeholder="Your business name" />
            </div>
            <div className="field">
              <label>2. What do you do?</label>
              <select name="network_id" required defaultValue="">
                <option value="" disabled>Choose a network</option>
                {networks?.map((n) => (
                  <option key={n.id} value={n.id}>{n.name}</option>
                ))}
              </select>
              <input name="services" maxLength={300} placeholder="A few words, separated by commas (for example: Driveway paving, Sealcoating)" style={{ marginTop: 8 }} />
            </div>
            <div className="field">
              <label>3. City</label>
              <input name="city" required maxLength={60} placeholder="Johnson City" />
            </div>
            <div className="field">
              <label>4. Phone</label>
              <input name="phone" type="tel" required maxLength={30} placeholder="(423) 555-1234" />
            </div>
            <MediaField name="hero_image_url" kind="hero" userId={user.id} label="5. A photo of your work" help="Take one with your phone. A wide photo of your best job or your crew works best. You can skip it for now." />
            <button className="btn-primary" type="submit">Build my Channel</button>
            <p style={{ fontSize: 13, marginTop: 10 }}>We review it before it goes live. You can change anything afterward.</p>
            <p style={{ fontSize: 13, marginTop: 14 }}>
              <Link href="/dashboard?full=1" style={{ color: "var(--color-brand2)" }}>Prefer the full form? →</Link>
            </p>
          </form>
        )}

        {(!ch ? sp.full === "1" : tab === "look") && <form action={saveChannel}>
          {ch && <input type="hidden" name="id" value={ch.id} />}
          <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
            <h2 className="dsec">Your look</h2>
            <MediaField name="logo_url" kind="logo" userId={user.id} initial={ch?.logo_url} label="Logo" help="A square photo works best." />
            <MediaField name="hero_image_url" kind="hero" userId={user.id} initial={ch?.hero_image_url} label="Cover photo" help="A wide photo of your best work or your crew." />
            <AccentPicker initial={ch?.accent_color ?? null} paid={isPaidTier(ch?.tier)} slug={ch?.slug} />
            <BackgroundPicker initial={ch?.bg_color ?? null} paid={isPaidTier(ch?.tier)} slug={ch?.slug} />

            <h2 className="dsec">The basics</h2>
            <div className="field">
              <label>Business name</label>
              <input name="name" required maxLength={100} defaultValue={ch?.name ?? ""} placeholder="Your business name" />
            </div>
            <div className="field">
              <label>Company you work for or own (optional)</label>
              <input name="company" maxLength={120} defaultValue={(ch?.social_links as Record<string, string> | undefined)?.company ?? ""} placeholder="Your company or brokerage" />
            </div>
            <div className="field">
              <label>Network</label>
              <select name="network_id" defaultValue={ch?.network_id ?? ""}>
                <option value="">Choose a network</option>
                {networks?.map((n) => (
                  <option key={n.id} value={n.id}>{n.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Services (separate with commas)</label>
              <input name="services" defaultValue={ch?.services?.join(", ") ?? ""} placeholder="e.g. Service one, Service two" />
            </div>
            <div className="field">
              <label>One-line tagline (120 characters max)</label>
              <input name="tagline" maxLength={120} defaultValue={ch?.tagline ?? ""} />
            </div>
            <div className="field">
              <label>About your business</label>
              <textarea name="description" rows={5} maxLength={2000} defaultValue={ch?.description ?? ""} />
            </div>
            <h2 className="dsec" id="social">Your social media</h2>
            <p className="hint">Paste the link to each page you use and it shows up as a button on your Channel. Skip the ones you don&apos;t have.</p>
            {SOCIALS.map((sc) => (
              <div className="field" key={sc.key}>
                <label>{sc.label}</label>
                <input name={`social_${sc.key}`} defaultValue={(ch?.social_links as Record<string, string> | undefined)?.[sc.key] ?? ""} placeholder="https://" />
              </div>
            ))}

            <h2 className="dsec">Your commercial</h2>
            <MediaField
              name="video_file_url"
              kind="video"
              userId={user.id}
              initial={ch?.video_file_url}
              label="Record or upload a short video"
              help="30–60 seconds is perfect. Tell neighbors who you are and what you do. Up to 50 MB."
            />
            <div className="field">
              <label>Or paste a YouTube or Vimeo link</label>
              <input name="video_url" defaultValue={ch?.video_url ?? ""} placeholder="https://" />
            </div>

            <h2 className="dsec">Reels</h2>
            <div className="field">
              <label>Reels and videos from TikTok, Instagram, Facebook, or YouTube (one link per line, up to 6)</label>
              <textarea name="reels" rows={4} defaultValue={ch?.reels?.join("\n") ?? ""} placeholder="https://www.tiktok.com/@you/video/123..." />
            </div>

            <h2 className="dsec">Booking and contact</h2>
            <div className="field">
              <label>Booking link (your calendar: Google, Calendly, GoHighLevel, etc.)</label>
              <input name="booking_url" defaultValue={ch?.booking_url ?? ""} placeholder="https://" />
            </div>
            <div className="field">
              <label>Phone</label>
              <input name="phone" defaultValue={ch?.phone ?? ""} />
            </div>
            <div className="field">
              <label>Email on your contact card (optional)</label>
              <input name="contact_email" type="email" maxLength={120} defaultValue={ch?.contact_email ?? ""} placeholder="you@yourbusiness.com" />
              <p className="hint">Only added to the &quot;Save to contacts&quot; card if you fill this in. It&apos;s public to anyone who saves your card. Leave blank to keep it off.</p>
            </div>
            <div className="field">
              <label>Website</label>
              <input name="website" defaultValue={ch?.website ?? ""} placeholder="https://" />
            </div>
            <div className="field">
              <label>City</label>
              <input name="city" defaultValue={ch?.city ?? ""} />
            </div>
            <div className="field">
              <label>ZIP codes you serve (separate with commas)</label>
              <input name="zip_codes" defaultValue={ch?.zip_codes?.join(", ") ?? ""} placeholder="37601, 37604" />
            </div>
            <label className="check">
              <input type="checkbox" name="is_food_truck" defaultChecked={ch?.is_food_truck ?? false} />
              <span>I&apos;m a food truck (always free)</span>
            </label>
            <label className="check">
              <input type="checkbox" name="sms_consent" defaultChecked={ch?.sms_consent ?? false} disabled={ch?.sms_consent} />
              <span>
                I agree to receive text messages from HubLinkPro about my Channel, my leads, and my
                account. Message frequency varies. Message and data rates may apply. Reply STOP to
                opt out, HELP for help. Consent is not a condition of purchase. See our{" "}
                <Link href="/sms" style={{ textDecoration: "underline" }}>SMS terms</Link> and{" "}
                <Link href="/privacy" style={{ textDecoration: "underline" }}>privacy policy</Link>.
              </span>
            </label>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 18 }}>
              {ch && ch.status !== "draft" && (
                <button className="btn-ghost" type="submit" name="intent" value="save">Save changes</button>
              )}
              {(!ch || ch.status === "draft") && (
                <button className="btn-primary" type="submit" name="intent" value="submit">
                  Publish my Channel
                </button>
              )}
            </div>
          </fieldset>
        </form>}
      </div>
    </>
  );
}
