// Browser-only. Flips the v3 rail cards (components/showcase/rail.tsx) to the next items of the pool every 10 seconds,
// one card after another down each column, like TrustMRR's sponsor sidebars. Installed by lib/public-site/browser.ts on
// the Worker's pages and by components/showcase/rail-script.tsx in the Next app.
type Item = { href: string; name: string; initial: string; line: string; tag: string; eyebrow: string; swatch: { solid: string; tint: string; tintDark: string; edge: string; edgeDark: string } };

export const RAIL_INTERVAL = 10_000;
const STAGGER = 90;

/** Which pool item a card shows at a given turn: each turn moves every card on by the number of cards. */
export const railItemIndex = (slot: number, turn: number, cards: number, pool: number) => (slot + turn * cards) % pool;

function fill(face: HTMLAnchorElement, item: Item, doc: Document) {
  face.href = item.href;
  for (const [key, value] of Object.entries({ "--tint": item.swatch.tint, "--tint-dark": item.swatch.tintDark, "--edge": item.swatch.edge, "--edge-dark": item.swatch.edgeDark })) face.style.setProperty(key, value);
  const front = face.dataset.railFace === "front";
  face.replaceChildren();
  const add = (tag: string, cls: string, text: string, attr?: string) => {
    const el = doc.createElement(tag); el.className = cls; el.textContent = text; if (attr) el.setAttribute(attr, ""); face.append(el); return el;
  };
  if (item.eyebrow) add("span", "font-mono text-[10px] uppercase tracking-[0.08em] text-warm-gray-600", item.eyebrow, "data-rail-eyebrow");
  const initial = add("span", "grid size-9 shrink-0 place-items-center rounded-[9px] text-[15px] font-bold text-white", item.initial, "data-rail-initial");
  initial.setAttribute("aria-hidden", "true"); initial.style.background = item.swatch.solid;
  add("strong", "line-clamp-1 text-[15px] font-semibold tracking-[-0.01em]", item.name, "data-rail-name");
  add("span", "line-clamp-2 text-[12.5px] leading-[1.4] text-warm-gray-600", item.line, "data-rail-line");
  add("span", "mt-0.5 rounded-full bg-surface px-2 py-0.5 font-mono text-[11.5px] font-semibold", item.tag, "data-rail-tag");
  if (front) { face.removeAttribute("aria-hidden"); face.removeAttribute("tabindex"); } else { face.setAttribute("aria-hidden", "true"); face.tabIndex = -1; }
}

let timer: ReturnType<typeof setInterval> | undefined;
export function installRails(doc: Document = document, win: Window = window) {
  const data = doc.getElementById("rail-pool");
  const cards = [...doc.querySelectorAll<HTMLElement>("[data-rail-card]")];
  if (!data || !cards.length || timer) return;
  let pool: Item[];
  try { pool = JSON.parse(data.textContent || "[]"); } catch { return; }
  if (pool.length <= 1 || win.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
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
    if (paused || hovered || doc.hidden || !cards[0].offsetParent) return;
    turn++;
    cards.forEach((card, i) => {
      const slot = Number(card.dataset.railCard);
      const inner = card.querySelector<HTMLElement>("[data-rail-inner]");
      const faces = card.querySelectorAll<HTMLAnchorElement>("[data-rail-face]");
      if (!inner || faces.length !== 2) return;
      // Odd turns show the back face, even turns the front: fill the face that is about to turn into view.
      const showing = faces[turn % 2 ? 1 : 0], hiding = faces[turn % 2 ? 0 : 1];
      showing.dataset.railFace = "front"; hiding.dataset.railFace = "back";
      fill(showing, pool[railItemIndex(slot, turn, cards.length, pool.length)], doc);
      hiding.setAttribute("aria-hidden", "true"); hiding.tabIndex = -1;
      setTimeout(() => { inner.style.transform = `rotateY(${turn * 180}deg)`; }, i * STAGGER);
    });
  }, RAIL_INTERVAL);
}
