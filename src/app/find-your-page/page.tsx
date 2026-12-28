import Link from "next/link";
import { findUnclaimed } from "@/lib/claim-lookup";
import { requestClaimLink } from "./actions";

export const metadata = {
  title: "Is your business already here? | HubLinkPro",
  description: "Find the free page we may already have built for your business.",
  robots: { index: false },
};

export default async function FindYourPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const matches = q ? await findUnclaimed(q) : [];
  return (
    <>
      <nav className="nav">
        <Link href="/" className="brand"><span className="logo">H</span><span>HubLink<span className="pro">Pro</span></span></Link>
        <span />
        <Link href="/" className="signin">← Back to discover</Link>
      </nav>
      <div className="page" style={{ maxWidth: 560 }}>
        <h1>Is your business already here?</h1>
        <p className="lead">We build free pages for local pros before they ask. Type your business name or phone number to see if yours is waiting.</p>
        {sp.sent && <p className="lead" role="status">Got it. We will check it is you and send your private link. Look for an email from support@hublinkpro.com.</p>}
        {sp.error && <p className="lead" role="alert">Something was missing. Check the email and a 10 digit phone number, then try again.</p>}
        <form method="get" action="/find-your-page" style={{ marginBottom: 20 }}>
          <div className="field"><label htmlFor="fq">Business name or phone</label><input id="fq" name="q" defaultValue={q} required minLength={3} maxLength={80} /></div>
          <button className="btn-primary" type="submit">Look it up</button>
        </form>
        {q && matches.length === 0 && (
          <p className="lead">Nothing waiting under that. <Link href="/dashboard">Start your free page</Link>. It takes a couple of minutes.</p>
        )}
        {matches.map((m) => (
          <div key={m.channelId} className="autocard" style={{ marginBottom: 12 }}>
            <strong>{m.name}</strong><br />
            <span style={{ color: "var(--color-muted)", fontSize: 13 }}>{[m.category, m.city].filter(Boolean).join(" · ")}</span>
            <p style={{ margin: "10px 0" }}>We built a free page for this business. To keep it safe, we send the private link to the owner. Tell us where to reach you.</p>
            <form action={requestClaimLink}>
              <input type="hidden" name="channel_id" value={m.channelId} />
              <input type="text" name="company_site" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-9999px" }} />
              <div className="field"><label htmlFor={`e${m.channelId}`}>Your email</label><input id={`e${m.channelId}`} name="email" type="email" required /></div>
              <div className="field"><label htmlFor={`p${m.channelId}`}>The business phone number</label><input id={`p${m.channelId}`} name="phone" type="tel" required /></div>
              <button className="btn-primary" type="submit">Send me my link</button>
            </form>
          </div>
        ))}
      </div>
    </>
  );
}
