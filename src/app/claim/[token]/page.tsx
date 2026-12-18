import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { loadClaim } from "@/lib/claims";
import { SOCIALS } from "@/lib/media";
import { fmtPhone, telHref } from "@/lib/crm";
import { supabaseServer } from "@/lib/supabase/server";
import { claimPage } from "./actions";

export const dynamic = "force-dynamic";

// Private link: never indexed, never followed, no canonical.
export const metadata: Metadata = {
  title: "Your HubLinkPro page",
  robots: { index: false, follow: false, nocache: true },
};

// A numbered note that says what the part of the page right below it does.
function Tip({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start", margin: "26px 0 10px" }}>
      <span
        aria-hidden="true"
        style={{
          flex: "0 0 auto", width: 26, height: 26, borderRadius: 999, display: "grid", placeItems: "center",
          background: "var(--color-brand2)", color: "#1a0f08", fontWeight: 800, fontSize: 14,
        }}
      >
        {n}
      </span>
      <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45 }}>
        <strong>{title}</strong> <span style={{ color: "var(--color-mist)" }}>{children}</span>
      </p>
    </div>
  );
}

const ghost = { opacity: 0.45, borderStyle: "dashed" as const };

export default async function ClaimPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ e?: string }> }) {
  const { e = "" } = await searchParams;
  const claim = await loadClaim((await params).token);
  if (!claim) notFound();
  const c = claim.channel;

  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  const services = (c.services ?? []).filter(Boolean);
  const phone = c.phone ? fmtPhone(c.phone) : "";
  const shownSocials = SOCIALS.filter((s) => c.socials[s.key]);
  // Placeholders for the ones they have not got on the page yet, so the row never looks empty.
  const emptySocials = SOCIALS.filter((s) => ["facebook", "instagram", "youtube"].includes(s.key) && !c.socials[s.key]);

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "26px 18px 72px" }}>
      {claim.claimedAt ? (
        <p className="note">This page has already been claimed. If it is yours, <Link href="/login">sign in</Link> to manage it.</p>
      ) : (
        <>
          <h1 style={{ fontSize: "clamp(26px, 5vw, 36px)", margin: "0 0 8px" }}>We built a page for {c.name}</h1>
          <p className="lead" style={{ margin: "0 0 18px" }}>
            This is your own page on HubLinkPro. Neighbors in {c.city ?? "your town"} can find you, call you, and book you from it.
            It is <strong>free</strong>, and nobody can see it until you claim it.
          </p>
          <div className="chips" style={{ marginBottom: 6 }}>
            <span>1. Look it over below</span>
            <span>2. Claim it, free, no card</span>
            <span>3. Add your photos and links</span>
          </div>
        </>
      )}

      <p style={{ margin: "26px 0 0", fontSize: 13, color: "var(--color-muted)", textTransform: "uppercase", letterSpacing: ".08em" }}>
        This is what your page looks like. Tap nothing yet. Read the numbers.
      </p>

      <Tip n={1} title="Your name, front and center.">
        This is the first thing a neighbor sees, with your trade and your town, so they know you are local.
      </Tip>
      <div
        style={{
          borderRadius: 16, border: "1px solid var(--color-line)", overflow: "hidden", background: "var(--color-ink)",
        }}
      >
        <div
          style={{
            minHeight: 150, display: "flex", alignItems: "flex-end", padding: 22,
            background: c.heroImageUrl
              ? `linear-gradient(to top, rgba(0,0,0,.75), rgba(0,0,0,.05)), url(${c.heroImageUrl}) center/cover`
              : "linear-gradient(135deg, var(--color-brand), var(--color-brand2))",
          }}
        >
          <div>
            {c.category && <span className="statuspill" style={{ margin: 0, color: "#fff", opacity: 0.9 }}>{c.category}{c.city ? ` · ${c.city}` : ""}</span>}
            <h2 style={{ margin: "4px 0 0", color: "#fff", fontSize: 28 }}>{c.name}</h2>
          </div>
        </div>
        <div style={{ padding: 22, display: "grid", gap: 12 }}>
          {c.tagline && <p className="lead" style={{ margin: 0 }}>{c.tagline}</p>}
          {c.description && <p style={{ margin: 0 }}>{c.description}</p>}
          {services.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {services.map((s) => (
                <span key={s} className="statuspill" style={{ margin: 0, border: "1px solid var(--color-line)", borderRadius: 999, padding: "4px 12px" }}>{s}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {claim.rating != null && (
        <>
          <Tip n={2} title="Your Google rating.">
            This is what neighbors already see about you on Google. We looked it up for this preview.
          </Tip>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 18 }}>
            {claim.rating.toFixed(1)} ★ on Google{claim.ratingCount ? ` · ${claim.ratingCount} reviews` : ""}
          </p>
        </>
      )}

      <Tip n={claim.rating != null ? 3 : 2} title="Call and Book buttons.">
        A neighbor taps Call and your phone rings. They tap Book a time, pick a time that works, and it comes straight to you.
      </Tip>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <span className="btn-primary" style={{ cursor: "default" }}>📅 Book a time</span>
        {phone && <a href={telHref(c.phone!)} className="btn-ghost">📞 {phone}</a>}
        {c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" className="btn-ghost">🌐 Website</a>}
      </div>

      <Tip n={claim.rating != null ? 4 : 3} title="Your Facebook, Instagram and YouTube.">
        One tap from your page to wherever else you post, so neighbors can see your work and follow you.
        {shownSocials.length === 0 && " Yours will show here once you add the links."}
      </Tip>
      <div className="socialrow" style={{ margin: 0 }}>
        {shownSocials.map((s) => (
          <a key={s.key} href={c.socials[s.key]} target="_blank" rel="noopener noreferrer" className="btn-ghost">{s.label}</a>
        ))}
        {emptySocials.map((s) => (
          <span key={s.key} className="btn-ghost" style={{ ...ghost, cursor: "default" }}>+ {s.label}</span>
        ))}
      </div>

      <Tip n={claim.rating != null ? 5 : 4} title="Photos and videos of your work.">
        Show the jobs you are proud of. Free pages get 3 photos or videos, and you add them yourself from your phone.
      </Tip>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            style={{
              aspectRatio: "4 / 3", borderRadius: 12, border: "1px dashed var(--color-line)", display: "grid",
              placeItems: "center", color: "var(--color-muted)", fontSize: 13, textAlign: "center", padding: 8,
            }}
          >
            Your photo here
          </div>
        ))}
      </div>

      <Tip n={claim.rating != null ? 6 : 5} title="A QR code you can print.">
        Put it on your truck, your yard signs and your business cards. Anyone who scans it lands right on this page.
      </Tip>
      <div className="sharebox" style={{ margin: 0 }}>
        <div>
          <strong>Share your page</strong>
          <p style={{ margin: "4px 0 0", color: "var(--color-mist)", fontSize: 14 }}>
            Your own link and QR code, ready the moment you claim it.
          </p>
        </div>
      </div>

      {!claim.claimedAt && (
        <section style={{ marginTop: 36, padding: 22, borderRadius: 16, border: "1px solid var(--color-line)", background: "var(--color-ink2)" }}>
          <h2 style={{ margin: "0 0 6px", fontSize: 22 }}>Want it? Claim it.</h2>
          <p style={{ margin: "0 0 16px", color: "var(--color-mist)" }}>
            It is free, there is no card, and it takes about 30 seconds. After you claim it you can change anything on it.
          </p>
          {e && (
            <p className="note" style={{ marginBottom: 14 }}>
              {e === "has" && "You already have a page on HubLinkPro, and each login gets one. Sign in with a different email to claim this one, or reply to the message we sent and we will sort it out."}
              {e === "taken" && "Someone already claimed this page. If that was not you, reply to the message we sent and we will sort it out."}
              {e === "fail" && "Something went wrong and nothing was changed. Try once more."}
              {e === "down" && "We could not reach the database. Try again in a minute."}
            </p>
          )}
          {user ? (
            <form action={claimPage}>
              <input type="hidden" name="token" value={(await params).token} />
              <button className="btn-primary" type="submit">Claim this page</button>
              <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--color-muted)" }}>Signed in as {user.email}. Your page goes live when you press this.</p>
            </form>
          ) : (
            <>
              <Link className="btn-primary" href={`/login?claim=${(await params).token}`}>Claim this page</Link>
              <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--color-muted)" }}>You will make a free login first, then come right back here.</p>
            </>
          )}
        </section>
      )}
    </main>
  );
}
