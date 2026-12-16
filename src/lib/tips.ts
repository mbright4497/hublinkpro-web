// The tips email to everyone who signed up. Server-only.
import { SITE_URL } from "@/lib/site";
import { renderEmail } from "@/lib/email-template";
import { optoutSig } from "@/lib/nudge";

export const TIPS_LABEL = "Tips email";

export function buildTips(userId: string, hasChannel: boolean) {
  const subject = "How to get calls off your Channel";
  const paragraphs = [
    "Matt here. Thanks for jumping on HubLinkPro this early. Here's what I'd do if it was my business, and none of it takes long.",
    ...(hasChannel ? [] : ["You haven't built your Channel yet. That's first, and it's about five minutes. Then do these."]),
    "Put your face on it. Stand by your truck or in front of a job and talk into your phone for 30 seconds. Say your name, what you do and where. It doesn't need to be good. People call somebody they feel like they've already met.",
    "Load up pictures of your work. If you've got a before and after, start with that one. They're already sitting in your camera roll.",
    "Add your Facebook and whatever else you use, so people can follow you from your page.",
    "Then send your link out. Post it on your Facebook and say \"here's my new page.\" Text it to your last ten customers. Put it in your email signature. This is the one that gets you calls, and most people skip it.",
    "There's a QR code on your Channel too. Stick it on your truck or your invoices.",
    "If you get hung up on any of it, hit reply. It comes to me and I'll do it with you.",
  ];
  return {
    subject,
    ...renderEmail({
      preheader: "What I'd do if it was my business.",
      heading: subject,
      paragraphs,
      button: { label: hasChannel ? "Open my Channel" : "Build my Channel", url: `${SITE_URL}/dashboard` },
      optoutUrl: `${SITE_URL}/api/nudge/optout?u=${userId}&s=${optoutSig(userId)}`,
      footerNote: "Questions? Just reply to this email and it comes straight to me. HubLinkPro, a brand of Bright LLC · Johnson City, TN 37604.",
    }),
  };
}
