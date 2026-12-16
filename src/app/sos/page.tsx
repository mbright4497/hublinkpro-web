import Link from "next/link";
import SosForm from "@/components/SosForm";
import { SMS_AUTOMATIONS_ENABLED } from "@/lib/twilio";

export const metadata = {
  title: "Home emergency? Get a pro now | HubLinkPro",
  description: "Burst pipe, storm damage, no heat. The first on-call local pro to accept your job is on the way.",
};

export default function Sos() {
  return (
    <>
      <nav className="nav">
        <Link href="/" className="brand"><span className="logo">H</span><span>HubLink<span className="pro">Pro</span></span></Link>
        <span />
        <Link href="/" className="signin">← Back</Link>
      </nav>
      <div className="page" style={{ maxWidth: 560 }}>
        <h1>Emergency? We&apos;ll find a pro now.</h1>
        <p className="lead">Tell us what&apos;s wrong. We call the on-call pros near you. The first one to say yes is on the way, and you see who and when.</p>
        <SosForm showSmsConsent={SMS_AUTOMATIONS_ENABLED} />
        <Link href="/show?urgent=1" className="showcard" style={{ margin: "20px 0 0" }}>
          <span className="showicon" aria-hidden="true">🎥</span>
          <span><b>Not sure what&apos;s wrong? Show us.</b><small>Film it on your phone and we&apos;ll send it to a local pro.</small></span>
          <span className="showgo" aria-hidden="true">›</span>
        </Link>
      </div>
    </>
  );
}
