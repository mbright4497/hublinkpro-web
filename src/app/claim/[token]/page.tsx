import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { loadClaim } from "@/lib/claims";
import { supabaseServer } from "@/lib/supabase/server";
import { ADMIN_EMAIL } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

// Private link: never indexed, never followed, no canonical.
export const metadata: Metadata = {
  title: "Your HubLinkPro page",
  robots: { index: false, follow: false, nocache: true },
};

export default async function ClaimPage({ params }: { params: Promise<{ token: string }> }) {
  const claim = await loadClaim((await params).token);
  if (!claim) notFound();
  const c = claim.channel;

  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  const isAdmin = !!user && user.email === ADMIN_EMAIL;
  const services = (c.services ?? []).filter(Boolean);

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "28px 18px 64px" }}>
      {claim.claimedAt ? (
        <p className="note">This page has already been claimed. If it is yours, <Link href="/login">sign in</Link> to manage it.</p>
      ) : (
        <p className="note">
          <strong>Is this your business?</strong> We built this page for {c.name} so you can see what neighbors would find. It is free, and it is not public until you claim it.
        </p>
      )}

      <section
        style={{
          borderRadius: 16,
          border: "1px solid var(--color-line)",
          overflow: "hidden",
          background: "var(--color-ink)",
        }}
      >
        <div
          style={{
            minHeight: 170,
            display: "flex",
            alignItems: "flex-end",
            padding: 22,
            background: c.heroImageUrl
              ? `linear-gradient(to top, rgba(0,0,0,.75), rgba(0,0,0,.05)), url(${c.heroImageUrl}) center/cover`
              : "linear-gradient(135deg, var(--color-brand), var(--color-brand2))",
          }}
        >
          <div>
            {c.category && <span className="statuspill" style={{ margin: 0, color: "#fff", opacity: 0.9 }}>{c.category}{c.city ? ` · ${c.city}` : ""}</span>}
            <h1 style={{ margin: "4px 0 0", color: "#fff" }}>{c.name}</h1>
          </div>
        </div>

        <div style={{ padding: 22, display: "grid", gap: 14 }}>
          {claim.rating != null && (
            <p style={{ margin: 0, fontWeight: 700 }}>
              {claim.rating.toFixed(1)} ★ on Google{claim.ratingCount ? ` · ${claim.ratingCount} reviews` : ""}
            </p>
          )}
          {c.tagline && <p className="lead" style={{ margin: 0 }}>{c.tagline}</p>}
          {c.description && <p style={{ margin: 0 }}>{c.description}</p>}
          {services.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {services.map((s) => (
                <span key={s} className="statuspill" style={{ margin: 0, border: "1px solid var(--color-line)", borderRadius: 999, padding: "4px 12px" }}>{s}</span>
              ))}
            </div>
          )}
          {c.phone && <p style={{ margin: 0, color: "var(--color-muted)" }}>{c.phone}</p>}
        </div>
      </section>

      {!claim.claimedAt && (
        <div style={{ marginTop: 20 }}>
          <button className="btn-primary" type="button" disabled aria-disabled="true" style={{ opacity: 0.55, cursor: "not-allowed" }}>
            Claim this page
          </button>
          {isAdmin && <p className="lead" style={{ fontSize: 13, marginTop: 8 }}>Only you can see this note: the claim button turns on in step 2.</p>}
        </div>
      )}
    </main>
  );
}
