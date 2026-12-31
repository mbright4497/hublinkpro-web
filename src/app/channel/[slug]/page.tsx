import Link from "next/link";
import { accentStyle, isPaidTier } from "@/lib/accent";
import { bgCss } from "@/lib/background";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { SOCIALS, reel } from "@/lib/media";
import { youtubeVideoEmbed, youtubeChannelEmbed } from "@/lib/youtube";
import ShareChannel from "@/components/ShareChannel";
import InstallApp from "@/components/InstallApp";
import ChannelVideos from "@/components/ChannelVideos";
import { onPage } from "@/lib/video-extras";
import { libraryId } from "@/lib/bunny";
import WorkGallery, { type WorkItem } from "@/components/WorkGallery";
import BookTime from "@/components/BookTime";
import { addDays, dayKey } from "@/lib/booking";
import { requestBooking } from "./actions";
import { showOn } from "@/lib/show";
import { shownShouts } from "@/lib/shout";
import ShoutOuts from "@/components/ShoutOuts";
import FinishedWork from "@/components/FinishedWork";
import { shownJobs } from "@/lib/job-photos";
import { homeOn } from "@/lib/video-access";
import { addPortfolioItem } from "@/app/dashboard/actions";
import { SITE_URL, jsonLd } from "@/lib/site";
import ChannelChat from "@/components/ChannelChat";
import LegalFooter from "@/components/LegalFooter";
import { chatEnabled } from "@/lib/chat";
import { answerStat } from "@/lib/sos";
import { responseBadge, fmtSeconds } from "@/lib/automation";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  const supabase = await supabaseServer();
  const { data } = await supabase
    .from("channels")
    .select("*, networks(name)")
    .eq("slug", slug)
    .maybeSingle();
  return data;
}

// Only YouTube and Vimeo are embedded; anything else becomes a plain link.
function embedUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const h = u.hostname.replace(/^www\./, "");
    if (h === "youtu.be") return `https://www.youtube.com/embed/${u.pathname.slice(1)}`;
    if (h === "youtube.com" && u.searchParams.get("v")) return `https://www.youtube.com/embed/${u.searchParams.get("v")}`;
    if (h === "youtube.com" && u.pathname.startsWith("/embed/")) return raw;
    if (h === "vimeo.com" && /^\/\d+/.test(u.pathname)) return `https://player.vimeo.com/video/${u.pathname.split("/")[1]}`;
  } catch {}
  return null;
}

// Days HubLinkPro's own calendar stays closed (holidays), as local YYYY-MM-DD.
const HLP_CLOSED_DAYS = new Set(["2026-12-24", "2026-12-25", "2027-01-01"]);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = await load((await params).slug);
  if (!c) return { title: "HubLinkPro" };
  const net = Array.isArray(c.networks) ? c.networks[0] : c.networks;
  const where = [net?.name, c.city].filter(Boolean);
  const ownChannel = c.slug === "hublinkpro";
  const heading = ownChannel
    ? "HubLinkPro — a home for local businesses in the Tri-Cities"
    : net?.name && c.city ? `${c.name} — ${net.name} in ${c.city}` : where.length ? `${c.name} — ${where.join(", ")}` : c.name;
  const description =
    c.tagline ??
    (net?.name && c.city ? `${c.name} is a local ${net.name.toLowerCase()} pro serving ${c.city}. See their work and book direct on HubLinkPro.` : undefined);
  return {
    title: `${heading} | HubLinkPro`,
    description,
    alternates: { canonical: `/channel/${c.slug}` },
    openGraph: {
      title: heading,
      url: `/channel/${c.slug}`,
      type: "website",
      description,
      images: c.hero_image_url ?? c.logo_url ? [c.hero_image_url ?? c.logo_url] : undefined,
    },
    robots: c.status === "live" ? undefined : { index: false },
    // Each live Channel installs as its own app, with its own name and icon.
    ...(c.status === "live"
      ? {
          manifest: `/channel/${c.slug}/manifest.webmanifest`,
          appleWebApp: { capable: true, title: c.name.slice(0, 30), statusBarStyle: "black-translucent" as const },
          icons: { apple: `/channel/${c.slug}/app-icon/180` },
        }
      : {}),
  };
}

export default async function ChannelPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const slug = (await params).slug;
  const c = await load(slug);
  if (!c) notFound();
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  const isOwner = !!user && user.id === c.owner_id;
  const net = Array.isArray(c.networks) ? c.networks[0] : c.networks;
  const embed = youtubeVideoEmbed(c.video_url)?.embed ?? embedUrl(c.video_url);
  // No commercial yet? Pull from their YouTube link automatically: a video plays, a channel shows its latest uploads.
  const ytLink = (c.social_links as Record<string, string> | null)?.youtube ?? null;
  const ytAuto =
    !c.video_file_url && !embed && ytLink
      ? (youtubeVideoEmbed(ytLink)?.embed ?? (await youtubeChannelEmbed(ytLink)))
      : null;
  const socials = SOCIALS.filter((sc) => (c.social_links as Record<string, string>)?.[sc.key]);
  const reels = ((c.reels as string[] | null) ?? []).map(reel);
  const { data: workData } = await (await supabaseServer())
    .from("portfolio_items")
    .select("id,title,caption,image_url,before_url,video_url")
    .eq("channel_id", c.id)
    .order("sort_order")
    .order("id");
  const work = (workData ?? []) as WorkItem[];
  const shownVideos = c.status === "live" ? await onPage(c.id) : [];
  const [shouts, jobs] = c.status === "live" ? await Promise.all([shownShouts(c.id), shownJobs(c.id)]) : [[], []];
  const shareUrl = `https://hublinkpro.com/channel/${c.slug}`;
  const isLive = c.status === "live";
  const sosAnswer = isLive && c.tier === "pro" ? (await answerStat(c.id)).medianMin : null;
  const resp = isLive ? await responseBadge(c.id) : { linkSec: null, ownerSec: null };

  // Structured data from real fields only: nothing here is invented.
  const sameAs = Object.values((c.social_links as Record<string, string> | null) ?? {}).filter(
    (v) => typeof v === "string" && /^https?:\/\//.test(v),
  );
  const schema = isLive
    ? {
        "@context": "https://schema.org",
        "@type": "LocalBusiness",
        "@id": `${SITE_URL}/channel/${c.slug}#business`,
        name: c.name,
        url: `${SITE_URL}/channel/${c.slug}`,
        ...(c.tagline ? { description: c.tagline } : {}),
        ...(c.logo_url ? { logo: c.logo_url } : {}),
        ...((c.hero_image_url ?? c.logo_url) ? { image: c.hero_image_url ?? c.logo_url } : {}),
        ...(c.phone ? { telephone: c.phone } : {}),
        ...(c.city ? { address: { "@type": "PostalAddress", addressLocality: c.city, addressRegion: "TN", addressCountry: "US" } } : {}),
        ...(c.zip_codes?.length ? { areaServed: c.zip_codes.map((z: string) => ({ "@type": "PostalCode", name: z })) } : {}),
        ...(sameAs.length ? { sameAs } : {}),
      }
    : null;

  // Native booking: open slots for the next few weeks, grouped by the business's local day.
  const bookable = isLive && c.booking_enabled === true;
  const tz: string = c.booking_timezone ?? "America/New_York";
  let slotDays: { key: string; slots: string[] }[] = [];
  if (bookable) {
    const today = dayKey(new Date(), tz);
    const { data: slotRows } = await (await supabaseServer()).rpc("open_slots", {
      p_channel_id: c.id,
      p_from: today,
      p_to: addDays(today, Math.min(Number(c.booking_window_days ?? 30), 28)),
    });
    const map = new Map<string, string[]>();
    for (const r of (slotRows ?? []) as { slot_start: string }[]) {
      const k = dayKey(r.slot_start, tz);
      map.set(k, [...(map.get(k) ?? []), r.slot_start]);
    }
    slotDays = [...map.entries()]
      .filter(([key]) => !(c.slug === "hublinkpro" && HLP_CLOSED_DAYS.has(key)))
      .map(([key, slots]) => ({ key, slots }));
  }

  const requestBlock = (
    <>
            {sp.requested ? (
              <p className="note ok">Sent. {c.name} will contact you at the number you gave.</p>
            ) : (
              <form action={requestBooking}>
                {sp.reqerror && <p className="note">Add your name and a phone number (and a valid email if you give one).</p>}
                <input type="hidden" name="slug" value={c.slug} />
                <div style={{ position: "absolute", left: "-9999px" }} aria-hidden="true">
                  <label>Leave this empty<input name="company_site" tabIndex={-1} autoComplete="off" /></label>
                </div>
                <div className="field"><label htmlFor="bk-name">Your name</label><input id="bk-name" name="name" required maxLength={120} autoComplete="name" /></div>
                <div className="field"><label htmlFor="bk-phone">Phone</label><input id="bk-phone" name="phone" type="tel" required maxLength={30} autoComplete="tel" /></div>
                <div className="field"><label htmlFor="bk-email">Email (optional)</label><input id="bk-email" name="email" type="email" maxLength={200} autoComplete="email" /></div>
                {c.services?.length > 0 && (
                  <div className="field">
                    <label htmlFor="bk-service">What do you need?</label>
                    <select id="bk-service" name="service" defaultValue="">
                      <option value="">Choose a service</option>
                      {c.services.map((s: string) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                )}
                <div className="field"><label htmlFor="bk-time">Best day or time (optional)</label><input id="bk-time" name="preferred_time" maxLength={200} placeholder="Saturday morning" /></div>
                <div className="field"><label htmlFor="bk-msg">Tell them about the job (optional)</label><textarea id="bk-msg" name="message" rows={3} maxLength={2000} /></div>
                <label className="consent">
                  <input type="checkbox" name="sms_consent" />
                  <span>I agree to receive text messages about this request from the business and from HubLinkPro on its behalf. Message frequency varies. Message and data rates may apply. Reply STOP to opt out, HELP for help. Consent is not a condition of purchase. <a href="/sms">SMS terms</a> · <a href="/privacy">Privacy</a></span>
                </label>
                <button className="btn-primary" type="submit">Send request</button>
              </form>
            )}
    </>
  );

  return (
    <>
      {schema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(schema) }} />}
      {bgCss(c.bg_color, isPaidTier(c.tier)) && <style dangerouslySetInnerHTML={{ __html: bgCss(c.bg_color, isPaidTier(c.tier))! }} />}
      <nav className="nav">
        <Link href="/" className="brand"><span className="logo">H</span><span>HubLink<span className="pro">Pro</span></span></Link>
        <Link href="/" className="navlinks" style={{ color: "var(--color-mist)" }}>← Back to discover</Link>
        <Link href="/dashboard" className="listbtn">Build your Channel</Link>
      </nav>
      <div className="page" style={{ maxWidth: 860, ...accentStyle(c.accent_color, c.tier, isPaidTier(c.tier) ? c.bg_color : null) }}>
        {c.status !== "live" && (
          <p className="note">Preview — this Channel isn&apos;t public yet ({c.status}).</p>
        )}
        {c.hero_image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.hero_image_url} alt="" className="chbanner" />
        )}
        {c.logo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.logo_url} alt={`${c.name} logo`} className={`chlogo ${c.hero_image_url ? "over" : ""}`} />
        )}
        <div className="badge">{c.slug === "hublinkpro" ? "Local business" : net?.name ?? "Local business"}{c.city ? ` · ${c.city}` : ""}</div>
        <h1>{c.name}</h1>
        {c.slug === "hublinkpro" && (
          <p style={{ fontSize: "clamp(20px, 2.4vw, 28px)", fontWeight: 700, lineHeight: 1.25, margin: "0 0 10px", maxWidth: 560 }}>
            Don&apos;t give customers a business card. Give them a Channel.
          </p>
        )}
        {c.tagline && <p className="lead">{c.tagline}</p>}
        {sosAnswer && <p style={{ fontSize: 14, fontWeight: 700, margin: "0 0 14px" }}>Emergency calls: answers in about {sosAnswer} min</p>}
        {(resp.linkSec != null || resp.ownerSec != null) && (
          <p style={{ fontSize: 14, fontWeight: 700, margin: "0 0 14px" }}>
            {resp.linkSec != null && <>⚡ Requests confirmed in about {fmtSeconds(resp.linkSec)}</>}
            {resp.linkSec != null && resp.ownerSec != null && " · "}
            {resp.ownerSec != null && <>Owner replies in about {fmtSeconds(resp.ownerSec)}</>}
          </p>
        )}

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", margin: "0 0 28px" }}>
          {c.slug === "hublinkpro" && (
            <Link href="/dashboard" className="btn-primary">Get your free Channel</Link>
          )}
          {c.status === "live" && showOn(c.slug) && (
            <Link href={`/channel/${c.slug}/show`} className="btn-primary">{homeOn(c.slug) ? "🏡 What's my home worth?" : "🎥 Show us the job"}</Link>
          )}
          {c.status === "live" && (
            <a href="#book" className={c.slug === "hublinkpro" ? "btn-ghost" : "btn-primary"}>{bookable ? "📅 Book a time" : "📅 Request a booking"}</a>
          )}
          {c.booking_url && (
            <a href={c.booking_url} target="_blank" rel="noopener noreferrer" className="btn-ghost">🗓 Their calendar</a>
          )}
          {c.phone && (
            <a href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`} className="btn-ghost">📞 {c.phone}</a>
          )}
          {c.website && (
            <a href={c.website} target="_blank" rel="noopener noreferrer" className="btn-ghost">🌐 Website</a>
          )}
          {c.status === "live" && <InstallApp name={c.name} />}
        </div>

        {isLive && isPaidTier(c.tier) && chatEnabled() && <ChannelChat slug={c.slug} name={c.name} />}

        {socials.length > 0 && (
          <div className="socialrow">
            {socials.map((sc) => (
              <a key={sc.key} href={(c.social_links as Record<string, string>)[sc.key]} target="_blank" rel="noopener noreferrer" className="btn-ghost">
                {sc.label}
              </a>
            ))}
          </div>
        )}

        {c.video_file_url ? (
          <video
            src={c.video_file_url}
            controls
            playsInline
            preload="metadata"
            poster={c.hero_image_url ?? undefined}
            className="chvideo"
          />
        ) : embed ? (
          <div style={{ position: "relative", paddingTop: "56.25%", marginBottom: 28, borderRadius: 16, overflow: "hidden", border: "1px solid var(--color-line)" }}>
            <iframe
              src={embed}
              title={`${c.name} commercial`}
              allow="encrypted-media; picture-in-picture"
              allowFullScreen
              loading="lazy"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }}
            />
          </div>
        ) : c.video_url ? (
          <p><a href={c.video_url} target="_blank" rel="noopener noreferrer" className="btn-ghost">▶ Watch our commercial</a></p>
        ) : null}

        {ytAuto && (
          <div style={{ position: "relative", paddingTop: "56.25%", marginBottom: 28, borderRadius: 16, overflow: "hidden", border: "1px solid var(--color-line)" }}>
            <iframe
              src={ytAuto}
              title={`${c.name} on YouTube`}
              allow="encrypted-media; picture-in-picture"
              allowFullScreen
              loading="lazy"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }}
            />
          </div>
        )}

        {c.slug === "hublinkpro" && (
          <section className="bookbox" aria-label="Free and Pro" style={{ marginTop: 4 }}>
            <h2 style={{ fontSize: 20, marginTop: 0 }}>Every business starts free</h2>
            <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
              <div>
                <b>Free</b>
                <div className="chips"><span>Your own Channel page</span><span>QR code</span><span>Call and Book buttons</span><span>3 photos or videos</span></div>
              </div>
              <div>
                <b>Pro</b>
                <div className="chips"><span>Unlimited photos and videos</span><span>Link, an AI assistant on your page</span><span>Emergency call answering</span><span>Verified Pro label</span></div>
              </div>
            </div>
            <p style={{ margin: "16px 0 0" }}><Link href="/dashboard" className="btn-primary">Get your free Channel</Link></p>
          </section>
        )}

        <WorkGallery items={work} name={c.name} heading={c.slug === "hublinkpro" ? "See what HubLinkPro does" : "Our work"} adder={isOwner && user ? { userId: user.id, action: addPortfolioItem } : undefined} />

        <FinishedWork items={jobs} />
        <ShoutOuts items={shouts} libraryId={libraryId()} />
        <ChannelVideos ids={shownVideos} libraryId={libraryId()} name={c.name} />

        {reels.length > 0 && (
          <>
            <h2 style={{ fontSize: 20, marginTop: 8 }}>Reels</h2>
            <div className="reels">
              {reels.map((r, i) => (
                <div key={`${r.href}-${i}`} className="reelcard">
                  {r.embed ? (
                    <div className={`reelframe ${r.tall ? "tall" : ""}`}>
                      <iframe
                        src={r.embed}
                        title={`${c.name} ${r.platform}`}
                        loading="lazy"
                        allow="encrypted-media; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  ) : null}
                  <a href={r.href} target="_blank" rel="noopener noreferrer" className="reellink">
                    Watch on {r.platform} →
                  </a>
                </div>
              ))}
            </div>
          </>
        )}

        {bookable && (
          <BookTime
            slug={c.slug}
            name={c.name}
            tz={tz}
            services={c.services ?? []}
            days={slotDays}
            selectedDay={sp.day ?? null}
            selectedSlot={sp.slot ?? null}
            booked={sp.booked ?? null}
            emailed={sp.emailed === "1"}
            error={sp.bkerror ?? null}
            intro={c.slug === "hublinkpro" ? { title: "Book a quick call with HubLinkPro", text: "Own a business? Pick a time and we'll help you set up your free Channel." } : undefined}
          />
        )}

        {c.status === "live" && !sp.booked && (
          <section id={bookable ? "request" : "book"} className="bookbox">
            {bookable ? (
              <details open={Boolean(sp.requested || sp.reqerror)}>
                <summary style={{ fontSize: 18, fontWeight: 700, cursor: "pointer" }}>Don&apos;t see a time that works? Send a request instead</summary>
                <div style={{ marginTop: 14 }}>{requestBlock}</div>
              </details>
            ) : (
              <>
                <h2 style={{ fontSize: 20, marginTop: 0 }}>Request a booking</h2>
                {requestBlock}
              </>
            )}
          </section>
        )}

        {c.description && <p style={{ color: "var(--color-mist)", lineHeight: 1.65, whiteSpace: "pre-wrap" }}>{c.description}</p>}

        {c.services?.length > 0 && (
          <>
            <h2 style={{ fontSize: 20, marginTop: 32 }}>Services</h2>
            <div className="chips">{c.services.map((s: string) => <span key={s}>{s}</span>)}</div>
          </>
        )}
        {c.zip_codes?.length > 0 && (
          <>
            <h2 style={{ fontSize: 20, marginTop: 28 }}>Serving</h2>
            <div className="chips">{c.zip_codes.map((z: string) => <span key={z}>{z}</span>)}</div>
          </>
        )}

        {isLive && (
          <section className="sharebox" aria-label="Share this Channel">
            <div>
              <h2 style={{ fontSize: 20, margin: "0 0 6px" }}>Share {c.name}</h2>
              <p style={{ color: "var(--color-mist)", margin: "0 0 14px" }}>Send this Channel to a neighbor, or save it to your contacts, or print the QR code for a truck window, yard sign, or business card.</p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <ShareChannel url={shareUrl} name={c.name} />
                <a href={`/channel/${c.slug}/vcard`} className="btn-ghost">👤 Save to contacts</a>
                <a href={`/channel/${c.slug}/qr?download=1`} className="btn-ghost">⬇ Download QR</a>
              </div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/channel/${c.slug}/qr`} alt={`QR code for ${c.name}`} width={132} height={132} className="qrimg" />
          </section>
        )}
      </div>

      <LegalFooter />

      {isLive && (
        <div className="actionbar" role="navigation" aria-label="Quick actions">
          {c.phone && (
            <a href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`} className="abtn">📞 Call</a>
          )}
          <a href="#book" className="abtn primary">📅 Book</a>
          <ShareChannel url={shareUrl} name={c.name} variant="bar" />
        </div>
      )}
    </>
  );
}
