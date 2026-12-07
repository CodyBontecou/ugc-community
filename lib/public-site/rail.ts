// Browser-only. Flips the v3 rail cards (components/showcase/rail.tsx) to the next items of the pool every 10 seconds,
// one card after another down each column, like TrustMRR's sponsor sidebars. Installed by lib/public-site/browser.ts on
// the Worker's pages and by components/showcase/rail-script.tsx in the Next app.
import { RAIL_LOGO, RAIL_MARK, railFaceClass, railSlots, STRIP_PX_PER_SECOND, type RailItem as Item, type RailPool } from "../job-board/rail-plan";

/** The narrow-screen strips scroll one copy per cycle: time it from the copy's real width so the speed is fixed. */
export function timeStrips(doc: Document = document) {
  for (const strip of doc.querySelectorAll<HTMLElement>("[data-rail-strip]")) {
    const copy = strip.scrollWidth / 2;
    if (copy > 0) strip.style.animationDuration = `${(copy / STRIP_PX_PER_SECOND).toFixed(1)}s`;
  }
}

export const RAIL_INTERVAL = 10_000;
const STAGGER = 90;

function fill(face: HTMLAnchorElement, item: Item, doc: Document) {
  face.href = item.href;
  for (const [key, value] of Object.entries({ "--tint": item.swatch.tint, "--tint-dark": item.swatch.tintDark, "--edge": item.swatch.edge, "--edge-dark": item.swatch.edgeDark })) face.style.setProperty(key, value);
  const front = face.dataset.railFace === "front";
  face.replaceChildren();
  const add = (tag: string, cls: string, text: string, attr?: string) => {
    const el = doc.createElement(tag); el.className = cls; el.textContent = text; if (attr) el.setAttribute(attr, ""); face.append(el); return el;
  };
  // A face's own rotation never changes (the card turns), only which one is labelled front.
  const turned = face.className.includes("[transform:rotateY(180deg)]");
  face.className = `${railFaceClass(item)} ${turned ? "[transform:rotateY(180deg)]" : ""}`;
  if (!item.featured) for (const key of ["--tint", "--tint-dark", "--edge", "--edge-dark"]) face.style.removeProperty(key);
  if (item.featured) {
    // Same mark as the server render (components/showcase/rail.tsx): the logo on white, else the initial on its color.
    const mark = add("span", item.logo ? RAIL_LOGO : RAIL_MARK, item.logo ? "" : item.initial, "data-rail-initial");
    mark.setAttribute("aria-hidden", "true");
    if (item.logo && /^\/company-logos\/[a-f0-9]{32}\.(png|jpg|webp)$/.test(item.logo)) {
      const img = doc.createElement("img");
      img.src = item.logo; img.alt = ""; img.width = 24; img.height = 24; img.decoding = "async"; img.className = "size-full object-contain";
      mark.append(img);
    } else mark.style.background = item.swatch.solid;
    add("strong", "line-clamp-1 text-[14px] font-bold", item.name, "data-rail-name");
    add("span", "line-clamp-2 text-[12px] leading-[1.45] text-warm-gray-600", item.line, "data-rail-line");
  } else {
    const plus = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    plus.setAttribute("width", "16"); plus.setAttribute("height", "16"); plus.setAttribute("viewBox", "0 0 24 24"); plus.setAttribute("fill", "none");
    plus.setAttribute("stroke", "currentColor"); plus.setAttribute("stroke-width", "2"); plus.setAttribute("stroke-linecap", "round"); plus.setAttribute("aria-hidden", "true");
    const path = doc.createElementNS("http://www.w3.org/2000/svg", "path"); path.setAttribute("d", "M12 5v14M5 12h14"); plus.append(path); face.append(plus);
    add("span", "text-[13px] font-medium text-warm-gray-700", item.name, "data-rail-name");
  }
  if (front) { face.removeAttribute("aria-hidden"); face.removeAttribute("tabindex"); } else { face.setAttribute("aria-hidden", "true"); face.tabIndex = -1; }
}

let timer: ReturnType<typeof setInterval> | undefined;
export function installRails(doc: Document = document, win: Window = window) {
  // Strips are display:none on wide screens (scrollWidth 0): time them when they show, and again once fonts load.
  timeStrips(doc);
  doc.fonts?.ready.then(() => timeStrips(doc)).catch(() => {});
  win.matchMedia?.("(max-width: 1023.98px)").addEventListener?.("change", () => timeStrips(doc));
  const data = doc.getElementById("rail-pool");
  const cards = [...doc.querySelectorAll<HTMLElement>("[data-rail-card]")];
  if (!data || !cards.length || timer) return;
  let pool: Pick<RailPool, "featured" | "ctas">;
  try { pool = JSON.parse(data.textContent || "{}"); } catch { return; }
  if (!Array.isArray(pool.featured) || !Array.isArray(pool.ctas) || win.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  // Paid cards keep their slot (up to nine); only cards whose item changes flip.
  let current = railSlots(pool, 0);
  const toggle = doc.querySelector<HTMLButtonElement>("[data-rail-toggle]");
  let turn = 0, paused = false, hovered = false;
  const rails = cards.map(card => card.closest("aside")).filter((el, i, all): el is HTMLElement => Boolean(el) && all.indexOf(el) === i);
  rails.forEach(rail => {
    rail.addEventListener("pointerenter", () => { hovered = true; });
    rail.addEventListener("pointerleave", () => { hovered = false; });
    rail.addEventListener("focusin", () => { hovered = true; });
    rail.addEventListener("focusout", () => { hovered = false; });
  });
  toggle?.addEventListener("click", () => {
    paused = !paused;
    toggle.setAttribute("aria-pressed", String(paused));
    toggle.textContent = paused ? "Resume rotation" : "Pause rotation";
  });
  timer = setInterval(() => {
    // Only flip what someone can see: not in a background tab, not while they point at or tab through the rail.
    // The rails are position: fixed, so check for layout boxes rather than offsetParent (null for fixed elements).
    if (paused || hovered || doc.hidden || !cards[0].getClientRects().length) return;
    const next = railSlots(pool, turn + 1);
    if (next.every((item, slot) => item === current[slot])) return;
    turn++;
    let order = 0;
    cards.forEach(card => {
      const slot = Number(card.dataset.railCard), item = next[slot];
      if (!item || item === current[slot]) return;
      const i = order++;
      const inner = card.querySelector<HTMLElement>("[data-rail-inner]");
      const faces = card.querySelectorAll<HTMLAnchorElement>("[data-rail-face]");
      if (!inner || faces.length !== 2) return;
      // Each card counts its own flips: fill the face that is about to turn into view.
      const flips = Number(card.dataset.railFlips || 0) + 1;
      card.dataset.railFlips = String(flips);
      const showing = faces[flips % 2 ? 1 : 0], hiding = faces[flips % 2 ? 0 : 1];
      showing.dataset.railFace = "front"; hiding.dataset.railFace = "back";
      fill(showing, item, doc);
      hiding.setAttribute("aria-hidden", "true"); hiding.tabIndex = -1;
      setTimeout(() => { inner.style.transform = `rotateY(${flips * 180}deg)`; }, i * STAGGER);
    });
    current = next;
  }, RAIL_INTERVAL);
}
