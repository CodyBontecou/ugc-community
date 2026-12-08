// Seed images for scripts/seed-local.ts: company logos, creator profile photos and headers, and portfolio thumbnails.
// Every image is drawn here from SVG (no stock photos, no real people), so the seed can be re-run anywhere.
// File names are derived from a fixed name, so a re-seed overwrites the same R2 objects instead of piling up new ones.
import { createHash } from "node:crypto";
import sharp from "sharp";

export type SeedImage = { key: string; file: string; bytes: Buffer; contentType: string };

const fileName = (name: string, ext: "png" | "jpg") => `${createHash("md5").update(`ugc-seed:${name}`).digest("hex")}.${ext}`;
const esc = (text: string) => text.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** Stable pseudo-random numbers per name, so the same seed draws the same picture. */
function rng(name: string) {
  let state = createHash("md5").update(name).digest().readUInt32LE(0) || 1;
  return () => ((state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const FONT = "Helvetica Neue, Helvetica, Arial, sans-serif";

async function render(svg: string, ext: "png" | "jpg") {
  const image = sharp(Buffer.from(svg));
  return ext === "png" ? image.png({ compressionLevel: 9 }).toBuffer() : image.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
}

async function image(prefix: string, name: string, ext: "png" | "jpg", svg: string): Promise<SeedImage> {
  const file = fileName(`${prefix}/${name}`, ext);
  return { key: `${prefix}/${file}`, file, bytes: await render(svg, ext), contentType: ext === "png" ? "image/png" : "image/jpeg" };
}

/** A square brand mark: a colored tile with a simple shape and the company's initials. */
export function logo(company: string, color: string, ink = "#FFFFFF") {
  const random = rng(company);
  const initials = company.replace(/^the\s+/i, "").split(/[\s-]+/).filter(Boolean).slice(0, 2).map(word => word[0]!.toUpperCase()).join("");
  const shape = Math.floor(random() * 3);
  const mark = shape === 0 ? `<circle cx="256" cy="256" r="150" fill="${ink}" opacity="0.16"/>`
    : shape === 1 ? `<rect x="116" y="116" width="280" height="280" rx="64" fill="${ink}" opacity="0.16" transform="rotate(12 256 256)"/>`
    : `<path d="M256 96 L416 384 H96 Z" fill="${ink}" opacity="0.16"/>`;
  return image("company-logos", company, "png", `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
    <rect width="512" height="512" fill="${color}"/>${mark}
    <text x="256" y="${initials.length > 1 ? 300 : 310}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="${initials.length > 1 ? 150 : 190}" fill="${ink}" letter-spacing="-4">${esc(initials)}</text>
  </svg>`);
}

/** A profile photo: an illustrated head-and-shoulders figure on a soft two-tone background. Not a real person. */
export function photo(person: string, background: [string, string], skin: string, hair: string, shirt: string) {
  return image("profile-media", `photo/${person}`, "jpg", `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${background[0]}"/><stop offset="1" stop-color="${background[1]}"/></linearGradient></defs>
    <rect width="480" height="480" fill="url(#bg)"/>
    <path d="M60 480 C70 370 150 330 240 330 C330 330 410 370 420 480 Z" fill="${shirt}"/>
    <rect x="210" y="270" width="60" height="80" rx="24" fill="${skin}"/>
    <ellipse cx="240" cy="205" rx="92" ry="104" fill="${hair}"/>
    <ellipse cx="240" cy="222" rx="74" ry="86" fill="${skin}"/>
    <path d="M160 200 C165 130 215 110 245 112 C290 114 322 140 324 196 C300 160 260 150 215 158 C190 162 172 178 160 200 Z" fill="${hair}"/>
    <circle cx="214" cy="228" r="6" fill="#2B2420"/><circle cx="266" cy="228" r="6" fill="#2B2420"/>
    <path d="M222 266 Q240 280 258 266" stroke="#2B2420" stroke-width="5" fill="none" stroke-linecap="round"/>
  </svg>`);
}

/** A profile header (3:1): layered hills and soft circles in the creator's colors. */
export function header(person: string, colors: [string, string, string]) {
  const random = rng(`header/${person}`);
  const circles = Array.from({ length: 6 }, () =>
    `<circle cx="${Math.round(random() * 1500)}" cy="${Math.round(random() * 300)}" r="${Math.round(40 + random() * 120)}" fill="#FFFFFF" opacity="${(0.06 + random() * 0.12).toFixed(2)}"/>`).join("");
  const hill = (y: number, amp: number, color: string) => {
    const points = Array.from({ length: 7 }, (_, i) => `${i * 250},${Math.round(y + (random() - 0.5) * amp)}`);
    return `<path d="M0,500 L${points.join(" L")} L1500,500 Z" fill="${color}"/>`;
  };
  return image("profile-media", `header/${person}`, "jpg", `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="500">
    <defs><linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[1]}"/></linearGradient></defs>
    <rect width="1500" height="500" fill="url(#sky)"/>${circles}
    ${hill(330, 120, colors[1])}${hill(400, 90, colors[2])}
  </svg>`);
}

/** A video thumbnail: a product on a backdrop with a caption bar, vertical (9:16) or wide (16:9). */
export function thumbnail(name: string, caption: string, backdrop: [string, string], product: string, vertical = true) {
  const [w, h] = vertical ? [540, 960] : [960, 540];
  const random = rng(`thumb/${name}`);
  const cx = w / 2, cy = h * (vertical ? 0.45 : 0.42), s = vertical ? 1 : 0.7;
  const kind = Math.floor(random() * 3);
  const item = kind === 0 // bottle
    ? `<rect x="${cx - 60 * s}" y="${cy - 110 * s}" width="${120 * s}" height="${240 * s}" rx="${28 * s}" fill="${product}"/><rect x="${cx - 26 * s}" y="${cy - 160 * s}" width="${52 * s}" height="${56 * s}" rx="${8 * s}" fill="#1F1F1F"/><rect x="${cx - 44 * s}" y="${cy - 20 * s}" width="${88 * s}" height="${70 * s}" rx="${6 * s}" fill="#FFFFFF" opacity="0.85"/>`
    : kind === 1 // phone
    ? `<rect x="${cx - 80 * s}" y="${cy - 160 * s}" width="${160 * s}" height="${320 * s}" rx="${26 * s}" fill="#1A1A1A"/><rect x="${cx - 70 * s}" y="${cy - 146 * s}" width="${140 * s}" height="${292 * s}" rx="${18 * s}" fill="${product}"/><rect x="${cx - 50 * s}" y="${cy - 100 * s}" width="${100 * s}" height="${14 * s}" rx="${7 * s}" fill="#FFFFFF" opacity="0.8"/><rect x="${cx - 50 * s}" y="${cy - 72 * s}" width="${70 * s}" height="${14 * s}" rx="${7 * s}" fill="#FFFFFF" opacity="0.6"/>`
    : // cup
    `<path d="M${cx - 90 * s} ${cy - 80 * s} H${cx + 90 * s} L${cx + 70 * s} ${cy + 120 * s} H${cx - 70 * s} Z" fill="${product}"/><path d="M${cx + 86 * s} ${cy - 40 * s} C${cx + 150 * s} ${cy - 40 * s} ${cx + 150 * s} ${cy + 50 * s} ${cx + 78 * s} ${cy + 50 * s}" stroke="${product}" stroke-width="${18 * s}" fill="none"/><ellipse cx="${cx}" cy="${cy + 130 * s}" rx="${130 * s}" ry="${18 * s}" fill="#000000" opacity="0.12"/>`;
  return image("portfolio-media", name, "jpg", `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${backdrop[0]}"/><stop offset="1" stop-color="${backdrop[1]}"/></linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#bg)"/>
    <rect y="${h * 0.68}" width="${w}" height="${h * 0.32}" fill="#000000" opacity="0.08"/>
    ${item}
    <rect x="${w * 0.08}" y="${h * 0.8}" width="${w * 0.84}" height="${vertical ? 86 : 70}" rx="14" fill="#FFFFFF" opacity="0.92"/>
    <text x="${w / 2}" y="${h * 0.8 + (vertical ? 54 : 46)}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="${vertical ? 34 : 30}" fill="#161616">${esc(caption)}</text>
  </svg>`);
}
