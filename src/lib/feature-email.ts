// The "you have HubLink Video now" email to our first two members. Server-only. Sent by hand from Admin > Email.
import { SITE_URL } from "@/lib/site";
import { renderEmail } from "@/lib/email-template";

const steps = "How to send one:\n1. Log in at hublinkpro.com/dashboard on your phone\n2. Tap HubLink Video\n3. Put in their name, then hit record\n4. Watch it back. If you don't like it, do it over\n5. Tap Use it, give it a few minutes to process, then Text it";

export const FEATURE_EMAILS = {
  cory: {
    name: "Cory",
    slug: "cory-smith-meade-tractor-of-johnson-city-be3d",
    subject: "Cory, you can text a customer your face now",
    preheader: "It's already on your account.",
    paragraphs: [
      "Hey Cory,",
      "We just turned something on for you called HubLink Video. If you've ever seen BombBomb, it does that job, and it's already on your HubLinkPro account. You don't need another app or another bill for it right now.",
      "Say a guy came in looking at a tractor and went home to think about it. Walk out to that tractor and record 30 seconds. \"Hey Jim, this is the one we talked about.\" Text it to him and we'll email you when he watches it.",
      steps,
      "It works the other way too. There's a Show us the job button on your Channel now. A customer can film the part that broke or the field they need to cut and send it to you, so you know what you're walking into before you call them back. We'll email you when one comes in, and they're all under Videos people sent me.",
      "Your Channel: hublinkpro.com/channel/cory-smith-meade-tractor-of-johnson-city-be3d",
      "Try one today. If anything acts funny, reply to this and tell me.",
    ],
  },
  chrystal: {
    name: "Chrystal",
    slug: "chrystal-r-crispin-realtor-qyj4",
    subject: "Chrystal, sellers can film their house and send it to you",
    preheader: "Two new things on your account.",
    paragraphs: [
      "Hey Chrystal,",
      "We just turned two things on for you.",
      "The first is a What's my home worth? button under your profile. A seller taps it and films a quick walkthrough of their house on their phone. They show the kitchen, anything they've updated and anything that needs work. Two minutes is plenty. Then they put in the address, it comes to you, and you send them back a free home value report (CMA).",
      "So you've seen the kitchen before you ever pull comps. We email you when one comes in, and they're all under Videos people sent me.",
      "The second is HubLink Video, which works the other direction. If you've ever used BombBomb, it does that job. Run your CMA, record a minute explaining the number and text it to them. We'll email you when they watch it. It's already on your account and you don't need another app or another bill for it right now.",
      steps,
      "Your Channel is at hublinkpro.com/channel/chrystal-r-crispin-realtor-qyj4. Put that link in front of anybody who's thinking about selling.",
      "If anything acts funny, reply to this and tell me.",
    ],
  },
  company: {
    name: "Chrystal",
    slug: "chrystal-r-crispin-realtor-qyj4",
    subject: "Chrystal, add your company to your home value page",
    preheader: "Takes about a minute.",
    paragraphs: [
      "Hey Chrystal,",
      "When a seller taps What's my home worth? on your profile, we can show them your company and your number right at the top. You just have to put it in. It takes about a minute.",
      "1. Tap the orange button below and log in\n2. Find the box that says Company you work for or own\n3. Type your company or brokerage name the way you want people to see it\n4. Scroll down to Phone and make sure your number is right\n5. Hit Save changes",
      "To see how it looks, open your page and tap What's my home worth?\nhublinkpro.com/channel/chrystal-r-crispin-realtor-qyj4",
      "If you get stuck, reply to this and I'll help.",
    ],
  },
} as const;

export type FeatureKey = keyof typeof FEATURE_EMAILS;
export const featureLabel = (k: FeatureKey) => k === "company" ? "Company name email (Chrystal)" : `Video feature email (${FEATURE_EMAILS[k].name})`;

export function buildFeatureEmail(k: FeatureKey) {
  const e = FEATURE_EMAILS[k];
  return {
    subject: e.subject,
    ...renderEmail({
      preheader: e.preheader,
      heading: e.subject,
      paragraphs: [...e.paragraphs],
      button: k === "company" ? { label: "Add my company", url: `${SITE_URL}/dashboard?tab=look` } : { label: "Open HubLink Video", url: `${SITE_URL}/dashboard/video` },
    }),
  };
}
