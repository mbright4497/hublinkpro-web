// Bridge from HQ (Mike's list) to unclaimed pages. HQ and the website are separate databases,
// so HQ calls /api/bridge/unclaimed with a shared secret and gets back the private claim link.
import { timingSafeEqual } from "node:crypto";

export function bridgeAuthorized(header: string | null): boolean {
  const secret = process.env.BRIDGE_SECRET;
  if (!secret || secret.length < 24 || !header?.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

// HQ keeps the raw category from the public record (free text). Map it to one of our 12 networks.
const RULES: [RegExp, string][] = [
  [/roof|remodel|general contract|concrete|paving|asphalt|excavat|framing|builder|construction|mason|flooring|drywall/, "Construction & Trades"],
  [/paint|fenc|plumb|hvac|heating|air cond|landscap|lawn|clean|pest|electric|garage|window|gutter|handyman|pressure wash|tree/, "Home Services"],
  [/pharmac|nurse|physician|medicine|dentist|optomet|chiropract|therap|clinic|health|counsel|psycholog|social worker|medical|care/, "Medical & Wellness"],
  [/salon|barber|hair|nail|spa|fitness|gym|trainer|massage/, "Beauty & Fitness"],
  [/auto|mechanic|tire|towing|truck|car wash|transport/, "Auto & Transport"],
  [/restaurant|cafe|catering|bakery|food|pizza/, "Food & Dining"],
  [/attorney|law|accountant|cpa|notary/, "Legal & Professional"],
  [/insurance|financial|tax|mortgage/, "Financial & Insurance"],
  [/real estate|realtor|property/, "Real Estate"],
];

export function networkNameFor(category: string): string {
  const c = category.toLowerCase();
  for (const [re, name] of RULES) if (re.test(c)) return name;
  return "Home Services";
}

// The page says what the business does, using the public record's own words, tidied.
export function servicesFrom(category: string): string {
  const t = category.replace(/\s+/g, " ").trim().toLowerCase().replace(/&/g, "and");
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Local services";
}
