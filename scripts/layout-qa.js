// Browser layout check: paste into a page on the dev server and call the function with (paths, widths).
// Loads each path in an iframe at each width; reports sideways scroll, overlapping siblings, text leaving cards, and content under the fixed rails.
(async (paths, widths) => {
  const results = [];
  const vis = el => { const r = el.getBoundingClientRect(); const cs = el.ownerDocument.defaultView.getComputedStyle(el); return r.width > 1 && r.height > 1 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[inert],[aria-hidden=true],dialog:not([open]),.sr-only') ? r : null; };
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
  const name = el => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
  for (const path of paths) for (const w of widths) {
    const f = document.createElement('iframe');
    f.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:900px;border:0;visibility:hidden`;
    f.src = path; document.body.appendChild(f);
    await new Promise(r => f.onload = r); await new Promise(r => setTimeout(r, 900));
    const d = f.contentDocument, win = f.contentWindow, issues = [];
    if (d.documentElement.scrollWidth > win.innerWidth + 1) issues.push(`page scrolls sideways: ${d.documentElement.scrollWidth} > ${win.innerWidth}`);
    // Siblings inside grids/flex rows must not overlap.
    for (const parent of d.querySelectorAll('ul,ol,dl,div,nav,section,header,p,span,a')) {
      const cs = win.getComputedStyle(parent); if (!/grid|flex/.test(cs.display)) continue;
      const kids = [...parent.children].map(k => [k, vis(k)]).filter(([k, r]) => r && win.getComputedStyle(k).position !== 'absolute' && win.getComputedStyle(k).position !== 'fixed');
      for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) if (hit(kids[i][1], kids[j][1])) issues.push(`overlap: ${name(kids[i][0])} × ${name(kids[j][0])}`);
    }
    // Text must not spill out of its card (unless it is deliberately clipped).
    for (const card of d.querySelectorAll('[class*="rounded"][class*="border"]')) {
      const cr = vis(card); if (!cr || card.closest('aside')) continue;
      for (const t of card.querySelectorAll('span,strong,dd,dt,p,h2,h3,a,button,select,input')) {
        const r = vis(t); if (!r || t.children.length > 2) continue;
        let clipped = false; for (let a = t.parentElement; a && a !== card; a = a.parentElement) if (win.getComputedStyle(a).overflow !== 'visible') { clipped = true; break; }
        if (!clipped && (r.right > cr.right + 2 || r.left < cr.left - 2)) issues.push(`spills out of card: ${name(t)} in ${name(card)}`);
      }
    }
    // Buttons and links must hold their own text: a fixed height or no side padding lets a wrapped label spill out or touch the edge.
    for (const el of d.querySelectorAll('a,button,summary,label,[role=button]')) {
      const r = vis(el); if (!r || !el.textContent.trim()) continue;
      const cs = win.getComputedStyle(el);
      if (cs.overflow !== 'visible' || el.closest('aside.fixed')) continue;
      // Only text a visitor can see: skip screen-reader text, form fields and anything a child clips on purpose (truncate, line-clamp).
      if (el.querySelector('input,select,textarea')) continue;
      const tr = { top: Infinity, left: Infinity, bottom: -Infinity, right: -Infinity };
      const walker = d.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim()) continue;
        let hidden = false; for (let a = n.parentElement; a && a !== el; a = a.parentElement) { const s = win.getComputedStyle(a); if (s.overflow !== 'visible' || s.position === 'absolute' || a.matches('.sr-only,[aria-hidden=true]')) { hidden = true; break; } }
        if (hidden) continue;
        const range = d.createRange(); range.selectNodeContents(n);
        for (const q of range.getClientRects()) if (q.width > 0) { tr.top = Math.min(tr.top, q.top); tr.left = Math.min(tr.left, q.left); tr.bottom = Math.max(tr.bottom, q.bottom); tr.right = Math.max(tr.right, q.right); }
      }
      if (tr.top === Infinity) continue;
      tr.height = tr.bottom - tr.top;
      if (tr.top < r.top - 2 || tr.bottom > r.bottom + 2 || tr.left < r.left - 2 || tr.right > r.right + 2) { issues.push(`text leaves its box: ${name(el)} (${Math.round(tr.height)}px text in ${Math.round(r.height)}px box)`); continue; }
      // A filled or bordered box needs room between its text and its edge.
      const boxed = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(cs.borderLeftWidth) > 0;
      if (boxed && parseFloat(cs.paddingLeft) < 4 && tr.left - r.left < 4 && r.width > 48) issues.push(`text touches its edge: ${name(el)}`);
    }
    // Center content must not run under the fixed rails.
    const rails = [...d.querySelectorAll('aside.fixed')].map(vis).filter(Boolean);
    if (rails.length) for (const el of d.querySelectorAll('main *')) { if (el.closest('aside,dialog')) continue; const r = vis(el); if (r && el.children.length === 0 && rails.some(x => hit(x, r))) { issues.push(`under rail: ${name(el)}`); break; } }
    results.push({ path, w, issues: [...new Set(issues)].slice(0, 8), more: Math.max(0, new Set(issues).size - 8) });
    f.remove();
  }
  return results.filter(r => r.issues.length);
})
