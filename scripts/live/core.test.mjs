import assert from "node:assert/strict";
import test from "node:test";
import {
  sanitizeDeep, apply, buildOutreach, buildSnapshot, changedKeys, clearRows, cut, dayBounds, editPrompt, frame, initialState, markSeen, parseCsv, parseInput, promptFor, render,
  restoreRows, sectionStarts, selectAfterClear, sendPrompt, sparkline, tabStatus, trackChanges, urlFor, visibleWidth, wrap,
} from "./core.mjs";

const now = new Date(2026, 11, 7, 15, 0, 0); // local 15:00
const at = (h, m = 0, dayOffset = 0) => new Date(2026, 11, 7 + dayOffset, h, m).toISOString();
const ev = (s, name, when, extra = {}) => ({ at: when, s, n: name, p: extra.p ?? "/", src: extra.src ?? "direct", d: extra.d ?? "desktop", props: JSON.stringify(extra.props ?? {}) });

function fixture() {
  const events = [
    ev("y1", "page_view", at(10, 0, -1)),
    ev("y2", "page_view", at(16, 0, -1)), // after the same time yesterday: not compared
    ev("a", "page_view", at(9), { src: "chatgpt", p: "/jobs/:id", d: "mobile" }),
    ev("a", "job_impression", at(9, 1), { props: { jobId: "j1" }, src: "internal" }),
    ev("a", "job_impression", at(9, 1), { props: { jobId: "j1" }, src: "internal" }),
    ev("a", "job_brief_open", at(9, 2), { props: { jobId: "j1" }, src: "internal" }),
    ev("a", "apply_click", at(9, 3), { props: { jobId: "j1", destination: "email" }, src: "internal", d: "mobile" }),
    ev("a", "page_engagement", at(9, 4), { props: { seconds: 40 } }),
    ev("b", "page_view", at(11), { src: "google" }),
    ev("b", "email_subscribed", at(11, 1), { props: { placement: "job" } }),
  ];
  const jobs = [
    { id: "j1", status: "published", company: "Acme", title: "Videos", created_at: at(8, 0, -3), updated_at: at(8, 0, -3), published_at: at(8, 0, -3), review_flags: "[]", review_notes: "", featured_until: at(0, 0, 5), pay_per_video_usd: 50 },
    { id: "j2", status: "pending_review", company: "Beta", title: "Reels", created_at: at(12), updated_at: at(12), review_flags: '["no pay"]', review_notes: "", submitter_email: "b@x.co" },
  ];
  const clicks = [{ job_id: "j1", day: now.toISOString().slice(0, 10), clicks: 2 }];
  const users = [{ id: "u1", email: "c@x.co", created_at: new Date(at(10)).getTime() }];
  return [events, jobs, clicks, [], users];
}

test("snapshot counts today against yesterday up to the same time", () => {
  const snap = buildSnapshot(fixture(), now);
  assert.equal(snap.today.visitors, 2);
  assert.equal(snap.yday.visitors, 1);
  assert.equal(snap.today.views, 2);
  assert.equal(snap.today.applyClicks, 1);
  assert.equal(snap.today.subscribes, 1);
  assert.equal(snap.today.signups, 1);
  assert.equal(snap.today.newJobs, 1);
  // A session keeps where it came from, not "internal" from later events.
  assert.deepEqual(snap.sources.map(s => s.key).sort(), ["chatgpt", "google"]);
  assert.equal(snap.hourly[9], 1);
});

test("applications, postings and review", () => {
  const snap = buildSnapshot(fixture(), now);
  assert.equal(snap.clicks.length, 1);
  assert.equal(snap.clicks[0].job, "Acme — Videos");
  assert.equal(snap.clicks[0].source, "chatgpt");
  assert.equal(snap.sent.length, 0);
  assert.deepEqual(snap.postings[0].today, { impressions: 2, opens: 1, clicks: 1 });
  assert.equal(snap.postings[0].featured, true);
  assert.equal(snap.postings[0].clicks7d, 2);
  assert.deepEqual(snap.review.map(j => j.id), ["j2"]);
  assert.deepEqual(snap.review[0].review_flags, ["no pay"]);
  const a = snap.visitors.find(v => v.id === "a");
  assert.deepEqual(a.did, ["applied"]);
  assert.equal(a.engaged, 40);
  assert.ok(a.trail.some(t => t.text === "saw 2 listings"));
});

test("apply clicks and sent applications are kept apart", () => {
  const [events, jobs, clicks, , users] = fixture();
  const apps = [{ id: "x1", job_id: "j1", company: "Acme", job_title: "Videos", status: "sent", reply_email: "c@x.co", created_at: at(9, 10) }];
  const snap = buildSnapshot([events, jobs, clicks, apps, users], now);
  assert.equal(snap.today.applyClicks, 1);
  assert.equal(snap.today.sent, 1);
  assert.deepEqual(snap.sent.map(a => [a.id, a.status]), [["app:x1", "sent"]]);
  assert.ok(snap.clicks.every(c => c.kind === "click"));
  const screen = render(snap, initialState(), { width: 140, height: 80, color: false });
  assert.ok(screen.lines.some(l => l.includes("Applications sent on the site, last 48 h (1)")));
  assert.ok(screen.lines.some(l => l.includes("Apply clicks, last 48 h (not applications) (1)")));
  assert.ok(screen.lines[0].includes("1 application sent"));
  assert.equal(urlFor(snap, "app:x1"), "https://ugc.community/jobs/j1");
});

test("changes mark new rows until seen", () => {
  const [events, jobs, clicks, apps, users] = fixture();
  const before = buildSnapshot([events.slice(0, 2), jobs.slice(0, 1), clicks, apps, []], now);
  const after = buildSnapshot([events, jobs, clicks, apps, users], now);
  const changes = trackChanges(before, after, []);
  assert.ok(changes.some(c => c.key === "review:j2"));
  assert.ok(changes.some(c => c.key.startsWith("click:a:")));
  assert.ok(changes.some(c => c.key === "user:u1"));
  assert.ok(changedKeys(changes).has("job:j2"));
  assert.equal(trackChanges(null, after, []).length, 0, "the first read isn't a change");
  assert.ok(markSeen(changes).every(c => c.seen));
});

test("render selects, expands and lays out rows", () => {
  const snap = buildSnapshot(fixture(), now);
  let screen = render(snap, initialState(), { width: 100, height: 40, color: false });
  assert.equal(screen.lines.length, 40);
  assert.equal(screen.state.selected, "job:j2", "the first row is the posting to review");
  const layout = { rows: screen.rows, hits: screen.hits, page: 10, sections: sectionStarts(snap, screen.rows) };
  let { state } = apply(screen.state, { type: "key", key: "toggle" }, layout);
  screen = render(snap, state, { width: 100, height: 40, color: false });
  assert.ok(screen.lines.some(l => l.includes("submitted") && l.includes("b@x.co")));
  ({ state } = apply(state, { type: "key", key: "section:visitors" }, layout));
  assert.equal(state.selected, "section:visitors", "a closed section lands on its title");
  ({ state } = apply(state, { type: "key", key: "next-section" }, layout));
  assert.equal(state.selected, "section:signups");
  const { effect } = apply({ ...state, selected: "job:j1" }, { type: "key", key: "open" }, layout);
  assert.equal(urlFor(snap, effect.open), "https://ugc.community/jobs/j1");
  assert.equal(urlFor(snap, "job:j2"), "https://ugc.community/dashboard/admin/opportunities#job-j2");
  // Every line fits.
  assert.ok(screen.lines.every(l => visibleWidth(l) <= 100));
});

test("long lists start closed; tapping a section title opens and closes it", () => {
  const snap = buildSnapshot(fixture(), now);
  let screen = render(snap, initialState(), { width: 100, height: 60, color: false });
  const text = () => screen.lines.join("\n");
  assert.match(text(), /▸ Visitors today \(2\)/);
  assert.match(text(), /▾ Needs review \(1\)/);
  assert.ok(!screen.rows.some(r => r.startsWith("visit:")), "visitors are hidden while closed");
  const title = screen.hits.find(h => h.key === "section:visitors");
  const [tap] = parseInput(`\x1b[<0;3;${title.row + 1}M`);
  let { state } = apply(screen.state, tap, layoutOf(snap, screen));
  screen = render(snap, state, { width: 100, height: 60, color: false });
  assert.match(text(), /▾ Visitors today \(2\)/);
  assert.ok(screen.rows.some(r => r.startsWith("visit:")));
  ({ state } = apply(screen.state, { type: "key", key: "toggle" }, layoutOf(snap, screen)));
  assert.equal(state.sections.visitors, false, "⏎ on the title closes it again");
  ({ state } = apply(state, { type: "key", key: "section:review" }, layoutOf(snap, screen)));
  assert.equal(state.selected, "job:j2", "an open section lands on its first row");
});

test("on a phone nothing is cut, and a swipe scrolls past the selected row", () => {
  const [e, j, c, a, u] = fixture();
  const snap = buildSnapshot([e, j, c, a, u, details], now);
  const open = { ...initialState(), selected: "job:j2", expanded: new Set(["job:j2"]), sections: { visitors: true, postings: true, clicks: true, signups: true } };
  const screen = render(snap, open, { width: 40, height: 20, color: true });
  assert.ok(screen.lines.every(l => visibleWidth(l) <= 40));
  const plain = render(snap, open, { width: 40, height: 200, color: false }).lines.join("\n");
  assert.match(plain, /visitors/, "totals wrap into the body instead of being cut from the header");
  assert.ok(!/…/.test(plain.split("Needs review")[0]), "the totals and lists above the sections wrap instead of being cut");
  const buttons = render(snap, open, { width: 40, height: 200, color: false }).hits.filter(h => h.buttons?.length && h.key === "job:j2");
  assert.ok(buttons.length > 1, "review buttons wrap onto a second line");
  assert.deepEqual(buttons.flatMap(h => h.buttons.map(b => b.action)), ["publish", "reject", "clarify", "open"]);

  let state = render(snap, { ...open, expanded: new Set() }, { width: 40, height: 10, color: false }).state;
  const start = state.scroll;
  for (let i = 0; i < 4; i++) state = apply(state, { type: "wheel", delta: 3 }, layoutOf(snap, screen)).state;
  const scrolled = render(snap, state, { width: 40, height: 10, color: false });
  assert.equal(scrolled.state.scroll, start + 12, "the view stays where it was swiped to");
  ({ state } = apply(scrolled.state, { type: "key", key: "down" }, layoutOf(snap, scrolled)));
  assert.equal(state.free, false, "a key follows the selection again");
});

test("input parsing", () => {
  assert.deepEqual(parseInput("j\x1b[A\r"), [{ type: "key", key: "down" }, { type: "key", key: "up" }, { type: "key", key: "toggle" }]);
  assert.deepEqual(parseInput("\x1b[<0;5;7M"), [{ type: "click", row: 6, col: 4 }]);
  assert.deepEqual(parseInput("\x1b[<65;5;7M"), [{ type: "wheel", delta: 3 }]);
  assert.deepEqual(parseInput("\x1b[I"), [{ type: "focus", in: true }]);
});

test("text helpers", () => {
  assert.equal(visibleWidth("\x1b[1mab\x1b[0m"), 2);
  assert.equal(visibleWidth(cut("\x1b[1mabcdef\x1b[0m", 4)), 4);
  assert.equal(sparkline([0, 1, 4], 2), "·▃ ");
  assert.equal(dayBounds(now).today.getHours(), 0);
});

test("tab status asks for review first", () => {
  const snap = buildSnapshot(fixture(), now);
  assert.match(tabStatus(snap, []), /state=blocked/);
  assert.match(tabStatus({ ...snap, review: [] }, []), /state=idle/);
});

const CONTACTS = `brand,email,domain,first_sent,followup_sent,status,source,notes
Acme,hi@acme.co,acme.co,2026-12-01,,sent,Sideshift,
"Beta (Reels, app)",b@beta.app,beta.app,2026-12-01,,replied,,"found on, the footer"
Gamma,g@gamma.io,gamma.io,2026-12-01,,opted_out,,
`;
const INBOX = {
  checked_at: at(14),
  items: [
    { id: "t1", kind: "reply", brand: "Beta (Reels, app)", email: "b@beta.app", at: at(13), gist: "Sent a brief", needs_owner: true, url: "https://mail.google.com/x/t1" },
    { id: "t2", kind: "opt_out", brand: "Gamma", email: "g@gamma.io", at: at(12), gist: "no thanks", needs_owner: false, url: "https://mail.google.com/x/t2" },
    { id: "old", kind: "reply", brand: "Old", email: "o@old.co", at: at(9, 0, -40), needs_owner: true },
  ],
};
const RUN = { date: "2026-12-08", at: at(8), sent: [{ brand: "Delta", email: "d@delta.co", source: "Pitchlo" }], followups: ["Acme"], skipped: [{ brand: "Eps", reason: "no email" }] };

test("csv parsing handles quotes and commas", () => {
  const rows = parseCsv(CONTACTS);
  assert.equal(rows.length, 3);
  assert.equal(rows[1].brand, "Beta (Reels, app)");
  assert.equal(rows[1].notes, "found on, the footer");
});

test("outreach: replies that need you first, posted brands, old items dropped", () => {
  const jobs = [{ id: "j9", company: "Acme Inc", company_website: "https://www.acme.co/", status: "pending_review" }];
  const o = buildOutreach({ contactsCsv: CONTACTS, inbox: INBOX, runs: [RUN] }, jobs, now);
  assert.deepEqual(o.summary, { contacted: 3, replied: 1, optedOut: 1, bounced: 0, waiting: 1, posted: ["Acme"] });
  assert.deepEqual(o.items.map(i => i.id), ["reach:t1", "reach:t2"]);
  assert.equal(o.runs[0].id, "run:2026-12-08");
  assert.equal(buildOutreach({ contactsCsv: null, inbox: null, runs: [] }, [], now), null);
});

test("outreach in the view, tab status, links and changes", () => {
  const snap = buildSnapshot(fixture(), now);
  snap.outreach = buildOutreach({ contactsCsv: CONTACTS, inbox: INBOX, runs: [RUN] }, [], now);
  const screen = render(snap, initialState(), { width: 100, height: 60, color: false });
  assert.ok(screen.lines.some(l => l.includes("Outreach (") && l.includes("· 1 needs you")));
  assert.ok(screen.lines.some(l => l.includes("reply") && l.includes("Beta (Reels, app)")));
  assert.ok(screen.lines.some(l => l.includes("weekly run: sent 1, 1 follow-up, skipped 1")));
  const layout = { rows: screen.rows, hits: screen.hits, page: 10, sections: sectionStarts(snap, screen.rows) };
  const { state } = apply(screen.state, { type: "key", key: "section:outreach" }, layout);
  assert.equal(state.selected, "reach:t1");
  assert.equal(urlFor(snap, "reach:t1"), "https://mail.google.com/x/t1");
  const status = Buffer.from(/msg=([^\x1b]+)/.exec(tabStatus({ ...snap, review: [] }, []))[1], "base64").toString();
  assert.equal(status, "1 brand reply");
  assert.match(tabStatus({ ...snap, review: [] }, []), /state=blocked/);
  const before = { ...snap, outreach: { ...snap.outreach, items: [], runs: [] } };
  const changes = trackChanges(before, snap, []);
  assert.ok(changes.some(c => c.key === "reach:t1" && c.text.startsWith("brand reply: Beta")));
  assert.ok(changes.some(c => c.key === "run:2026-12-08"));
  assert.ok(screen.lines.every(l => visibleWidth(l) <= 100));
});

test("cleared outreach stays hidden until the brand writes again", () => {
  const files = { contactsCsv: CONTACTS, inbox: INBOX, runs: [RUN] };
  const all = buildOutreach(files, [], now);
  const cleared = clearRows({ "reach:ancient": at(9, 0, -90) }, [...all.items, ...all.runs], now);
  assert.deepEqual(Object.keys(cleared), ["reach:t1", "reach:t2", "run:2026-12-08"], "old entries are forgotten");
  const none = buildOutreach({ ...files, cleared }, [], now);
  assert.deepEqual([none.items, none.runs, none.summary.waiting], [[], [], 0]);
  assert.equal(none.summary.contacted, 3, "the totals still count them");
  const again = { ...INBOX, items: INBOX.items.map(i => (i.id === "t1" ? { ...i, at: at(14) } : i)) };
  assert.deepEqual(buildOutreach({ ...files, inbox: again, cleared }, [], now).items.map(i => i.id), ["reach:t1"]);
  assert.deepEqual(buildOutreach({ ...files, cleared: restoreRows(cleared, ["reach:t2"]) }, [], now).items.map(i => i.id), ["reach:t2"]);
});

test("clearing outreach by key and by tap, on a desktop and a phone", () => {
  const snap = buildSnapshot(fixture(), now);
  snap.outreach = buildOutreach({ contactsCsv: CONTACTS, inbox: INBOX, runs: [RUN] }, [], now);
  const open = { ...initialState(), selected: "reach:t1", expanded: new Set(["reach:t1"]), undo: ["reach:t2"] };
  for (const width of [120, 44]) {
    const screen = render(snap, open, { width, height: 80, color: false });
    const tap = action => {
      const row = screen.hits.find(h => h.buttons?.some(b => b.action === action));
      const b = row.buttons.find(x => x.action === action);
      assert.ok(b.to <= width, `${action} fits`);
      return apply(screen.state, parseInput(`\x1b[<0;${b.from + 2};${row.row + 1}M`)[0], layoutOf(snap, screen)).effect;
    };
    assert.deepEqual(tap("dismiss"), { dismiss: "reach:t1" });
    assert.deepEqual(tap("dismiss-all"), { dismiss: "all" });
    assert.equal(tap("undo"), "undo");
  }
  const key = (k, selected) => apply({ ...open, selected }, parseInput(k)[0], { rows: [selected], hits: [], page: 10, sections: {} }).effect;
  assert.deepEqual(key("d", "run:2026-12-08"), { dismiss: "run:2026-12-08" });
  assert.equal(key("d", "job:j1"), null, "d only clears outreach");
  assert.deepEqual(key("D", "job:j1"), { dismiss: "all" });
  assert.equal(key("u", "job:j1"), "undo");
  const rows = ["job:j2", "section:outreach", "reach:t1", "reach:t2", "run:r", "section:sent"];
  assert.equal(selectAfterClear(rows, "reach:t1", ["reach:t1"]), "reach:t2");
  assert.equal(selectAfterClear(rows, "run:r", ["run:r"]), "reach:t2");
  assert.equal(selectAfterClear(rows, "reach:t1", ["reach:t1", "reach:t2", "run:r"]), "section:outreach");
  assert.equal(selectAfterClear(rows, "job:j2", ["reach:t1"]), "job:j2");
});

// ── Reviewing from the view ──────────────────────────────────────────────────

const details = [{ id: "j2", description: "Three reels about our serum.", deliverables: "3 reels", eligibility: "US creators", usage_rights: "",
  compensation_type: "cash", cash_amount: 150, campaign_key: null, featured_paid: 0 }];
const reviewSnap = () => { const [e, j, c, a, u] = fixture(); return buildSnapshot([e, j, c, a, u, details], now); };
const layoutOf = (snap, screen) => ({ rows: screen.rows, hits: screen.hits, page: 10, sections: sectionStarts(snap, screen.rows), reviewKeys: snap.review.map(j => `job:${j.id}`) });

test("an open posting in review shows its text and tappable review buttons", () => {
  const snap = reviewSnap();
  assert.equal(snap.review[0].details.description, "Three reels about our serum.");
  assert.equal(snap.review[0].details.featured_paid, false);
  assert.equal(buildSnapshot(fixture(), now).review[0].details, null, "older callers without the details query still work");
  const state = { ...initialState(), selected: "job:j2", expanded: new Set(["job:j2"]) };
  const screen = render(snap, state, { width: 120, height: 80, color: false });
  const text = screen.lines.join("\n");
  assert.match(text, /Three reels about our serum\./);
  assert.match(text, /usage rights: missing/);
  const row = screen.hits.find(h => h.buttons?.length);
  assert.deepEqual(row.buttons.map(b => b.action), ["publish", "reject", "clarify", "open"]);
  const line = screen.lines[row.row];
  for (const b of row.buttons) assert.ok(line.slice(b.from, b.to).trim().length > 2, `button ${b.action} is under its label`);

  const tap = action => {
    const b = row.buttons.find(x => x.action === action);
    const [event] = parseInput(`\x1b[<0;${b.from + 2};${row.row + 1}M`);
    return apply(screen.state, event, layoutOf(snap, screen)).effect;
  };
  assert.deepEqual(tap("publish"), { review: "publish", key: "job:j2" });
  assert.deepEqual(tap("clarify"), { review: "clarify", key: "job:j2" });
  assert.deepEqual(tap("open"), { open: "job:j2" });
});

test("y/x/e review only the open posting in review, never a closed row or a live posting", () => {
  const snap = reviewSnap();
  const closed = render(snap, { ...initialState(), selected: "job:j2" }, { width: 120, height: 80, color: false });
  const [y] = parseInput("y");
  assert.equal(apply(closed.state, y, layoutOf(snap, closed)).effect, null);
  const open = render(snap, { ...initialState(), selected: "job:j2", expanded: new Set(["job:j2"]) }, { width: 120, height: 80, color: false });
  assert.deepEqual(apply(open.state, y, layoutOf(snap, open)).effect, { review: "publish", key: "job:j2" });
  const live = render(snap, { ...initialState(), selected: "job:j1", expanded: new Set(["job:j1"]) }, { width: 120, height: 80, color: false });
  assert.equal(apply(live.state, parseInput("x")[0], layoutOf(snap, live)).effect, null);
});

test("a paid Featured listing or one already waiting on the brand has no ask-for-changes button", () => {
  const [e, j, c, a, u] = fixture();
  const snap = buildSnapshot([e, j, c, a, u, [{ ...details[0], featured_paid: 1 }]], now);
  const screen = render(snap, { ...initialState(), selected: "job:j2", expanded: new Set(["job:j2"]) }, { width: 120, height: 80, color: false });
  assert.deepEqual(screen.hits.find(h => h.buttons?.length).buttons.map(b => b.action), ["publish", "reject", "open"]);
  assert.match(screen.lines.join("\n"), /rejecting refunds the brand/);
});

test("reject takes an optional reason; ask for changes collects up to 4 questions", () => {
  const job = reviewSnap().review[0];
  assert.equal(promptFor("publish", job), null, "approve is one tap");
  const reject = promptFor("reject", job);
  assert.deepEqual(editPrompt(reject, "Broken linkx\x7f.\r").submit, { action: "reject", key: "job:j2", rejectionReason: "Broken link." });
  assert.deepEqual(editPrompt(reject, "\r").submit, { action: "reject", key: "job:j2" });
  assert.equal(editPrompt(reject, "abc\x1b").cancel, true);

  let r = editPrompt(promptFor("clarify", job), "\r");
  assert.match(r.error, /write a question/);
  r = editPrompt(r.prompt, "How many videos?\rWhich platforms?\r");
  assert.equal(r.prompt.questions.length, 2);
  assert.deepEqual(editPrompt(r.prompt, "\r").submit.questions.map(q => q.message), ["How many videos?", "Which platforms?"]);
  assert.equal(sendPrompt({ ...r.prompt, text: "Usage term?" }).submit.questions.length, 3, "add and send");
  const four = editPrompt(promptFor("clarify", job), "one?\rtwo?\rthree\rfour!\r");
  assert.equal(four.submit.questions.length, 4, "the fourth question sends");

  const screen = render(reviewSnap(), { ...initialState(), prompt: r.prompt }, { width: 120, height: 30, color: false });
  const bar = screen.hits.find(h => h.key === "prompt");
  assert.deepEqual(bar.buttons.map(b => b.action), ["submit", "cancel"]);
  assert.equal(screen.lines.length, 30);
  const [tap] = parseInput(`\x1b[<0;${bar.buttons[0].from + 2};${bar.row + 1}M`);
  assert.deepEqual(apply(screen.state, tap, layoutOf(reviewSnap(), screen)).effect, { prompt: "submit" });
});

test("untrusted listing text never reaches the view with control characters", () => {
  const evil = "x\u001b[2K\u001b]52;c;eA==\u0007\rSAFE\u009b2J\u202e";
  const snap = sanitizeDeep(reviewSnap());
  snap.review[0].title = evil;
  snap.review[0].company = evil;
  snap.review[0].details.description = evil;
  const dirty = sanitizeDeep({ review: [{ title: evil, nested: [{ from: evil, to: evil }] }] });
  assert.doesNotMatch(JSON.stringify(dirty).replace(/\\u00[0-9a-f]{2}|\\r|\\u20[0-9a-f]{2}/gi, "<ctl>"), /<ctl>/);
  const clean = sanitizeDeep(snap);
  const state = { ...initialState(), selected: "job:j2", expanded: new Set(["job:j2"]) };
  const text = render(clean, state, { width: 120, height: 80, color: false }).lines.join("\n").replace(/\x1b\[[0-9;]*m/g, "");
  assert.match(text, /SAFE/);
  assert.doesNotMatch(text, /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e]/);
});

test("long edits show the changed text", () => {
  const head = "Three reels about our serum. ".repeat(100);
  const edited = j => ({ ...reviewSnap().review[0], ...j });
  const snap = reviewSnap();
  const render1 = job => {
    const s = { ...snap, review: [job] };
    const st = { ...initialState(), selected: "job:j2", expanded: new Set(["job:j2"]) };
    const screen = render(s, st, { width: 100, height: 200, color: false });
    return { screen, s, st };
  };
  const base = edited({ edit_of: "j1", details: { ...details[0], description: "short" },
    changes: [{ label: "Description", from: head, to: `${head}Pay a $50 fee at evil.example first.` }] });
  const ok = render1(base);
  const text = ok.screen.lines.join("\n");
  assert.match(text, /Pay a \$50 fee at evil\.example first\./);
  assert.ok(ok.screen.hits.some(h => h.buttons?.some(b => b.action === "publish")), "complete text can be approved");

});

test("a long listing shows all its text, and y approves only once its end is on screen", () => {
  const snap = reviewSnap();
  const words = Array.from({ length: 900 }, (_, i) => `word${i}`).join(" ");
  const url = `https://example.com/${"a".repeat(300)}END`;
  const job = { ...snap.review[0], application_url: url, application_email: null, review_notes: `${words} NOTES-END`,
    details: { ...details[0], description: `${words} DESC-END`, deliverables: `${words} DELIV-END` } };
  const s = { ...snap, review: [job] };
  const start = { ...initialState(), selected: "job:j2", expanded: new Set(["job:j2"]) };
  for (const width of [40, 100]) {
    const all = render(s, start, { width, height: 2000, color: false });
    const flat = all.lines.join(" ").replace(/\s+/g, " ");
    for (const end of ["DESC-END", "DELIV-END", "NOTES-END"]) assert.ok(flat.includes(`word899 ${end}`), `${end} at ${width}`);
    assert.ok(all.lines.join("").replace(/\s/g, "").includes(url), "a long link is split, not cut");
    assert.ok(all.lines.every(l => visibleWidth(l) <= width));
    const y = { type: "key", key: "review:publish" };
    const down = { type: "key", key: "pagedown" };
    let screen = render(s, start, { width, height: 30, color: false });
    const layout = () => ({ ...layoutOf(s, screen), long: screen.long });
    assert.ok(apply(screen.state, y, layout()).effect.notice, "the end isn't on screen yet");
    for (let i = 0; i < 100 && !screen.hits.some(h => h.buttons?.some(b => b.action === "publish")); i++) {
      screen = render(s, apply(screen.state, down, layout()).state, { width, height: 30, color: false });
    }
    assert.equal(screen.state.selected, "job:j2");
    assert.deepEqual(apply(screen.state, y, layout()).effect, { review: "publish", key: "job:j2" });
  }
});

test("a line that fills the width keeps its last character, and wide characters count as two columns", () => {
  // Nothing may be cleared after a line's text: the cursor is still on its last column.
  assert.equal(frame(["abc", "def"]), "\x1b[H\x1b[Kabc\r\n\x1b[Kdef");
  assert.equal(visibleWidth("日本"), 4);
  assert.deepEqual(wrap("日本語日本語", 6), ["日本語", "日本語"]);
});
