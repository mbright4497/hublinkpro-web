// Server-only: turns Bunny's preview assets into what messages and emails can show,
// a GIF of the sender moving and a still for link previews, both with a play button.
import sharp from "sharp";

function playButton(size: number) {
  return Buffer.from(
    `<svg width="${size}" height="${size}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="47" fill="rgba(0,0,0,0.55)" stroke="#fff" stroke-width="4"/><path d="M39 29 L73 50 L39 71 Z" fill="#fff"/></svg>`,
  );
}

export async function toGif(webp: Buffer, button = true): Promise<Buffer> {
  const { data, info } = await sharp(webp, { animated: true }).resize({ width: 280, withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const meta = await sharp(webp, { animated: true }).metadata();
  const pages = meta.pages ?? 1;
  const h = info.height / pages;
  const size = Math.round(Math.min(info.width, h) * 0.28);
  const icon = await sharp(playButton(size)).png().toBuffer();
  const overlays = Array.from({ length: pages }, (_, i) => ({ input: icon, left: Math.round((info.width - size) / 2), top: Math.round(i * h + (h - size) / 2) }));
  const flat = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).composite(button ? overlays : []).raw().toBuffer();
  return sharp(flat, { raw: { width: info.width, height: info.height, channels: 4, pageHeight: h } })
    .gif({ loop: 0, delay: meta.delay?.length === pages ? meta.delay : Array(pages).fill(120), effort: 3 })
    .toBuffer();
}

export async function toPoster(jpg: Buffer, button = true): Promise<Buffer> {
  const img = sharp(jpg).resize({ width: 720, height: 960, fit: "inside", withoutEnlargement: true });
  const { data, info } = await img.jpeg().toBuffer({ resolveWithObject: true });
  const size = Math.round(Math.min(info.width, info.height) * 0.25);
  return sharp(data).composite(button ? [{ input: playButton(size), gravity: "center" }] : []).jpeg({ quality: 82 }).toBuffer();
}

// The picture on the link card in a text: the sender's video in a frame, with a play button.
// No lettering on purpose (the server has no fonts); the phone prints the title under it.
export async function toCard(jpg: Buffer): Promise<Buffer> {
  const W = 1200, H = 900, pad = 44, border = 8, r = 34;
  const w = W - pad * 2, h = H - pad * 2;
  const rounded = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${r}" fill="#fff"/></svg>`);
  const still = await sharp(jpg).resize({ width: w, height: h, fit: "cover", position: "attention" }).composite([{ input: rounded, blend: "dest-in" }]).png().toBuffer();
  const frame = Buffer.from(`<svg width="${W}" height="${H}"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#c8623b"/><stop offset="1" stop-color="#f09a52"/></linearGradient></defs><rect x="${pad - border / 2}" y="${pad - border / 2}" width="${w + border}" height="${h + border}" rx="${r + border / 2}" fill="none" stroke="url(#g)" stroke-width="${border}"/><circle cx="${W / 2}" cy="${H / 2}" r="128" fill="rgba(255,255,255,0.2)"/><circle cx="${W / 2}" cy="${H / 2}" r="100" fill="url(#g)"/><path d="M${W / 2 - 32} ${H / 2 - 52} L${W / 2 + 56} ${H / 2} L${W / 2 - 32} ${H / 2 + 52} Z" fill="#fff"/></svg>`);
  return sharp({ create: { width: W, height: H, channels: 3, background: "#08101f" } })
    .composite([{ input: still, left: pad, top: pad }, { input: frame }])
    .jpeg({ quality: 84 })
    .toBuffer();
}
