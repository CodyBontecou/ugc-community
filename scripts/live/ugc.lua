-- ugc.community in Rex: the live analytics + postings + applications view in a tab, and postings from the palette.
-- Modeled on isobot's runner/rex/isobot.lua.
--
-- Load it from ~/.config/rex/init.lua (it runs from the live checkout, so merged changes arrive with `git pull`):
--
--   dofile(os.getenv("HOME") .. "/dev/ugc-community/scripts/live/ugc.lua")
--
-- then `rex config reload`. Set UGC_ROOT before the dofile to use another checkout.
--
-- Actions (command palette or `rex do <name>`):
--   ugc_live      ugc: Live          Opens the "ugc live" tab (`scripts/live/main.mjs --watch`), or shows it if it's open
--   ugc_postings  ugc: Postings…     Pick a posting to review, a live posting or a recent apply click, then open it on
--                                    the site or in admin
--
-- Reading comes from `scripts/live/main.mjs --json`, which only SELECTs from prod D1. In the live tab, an open posting
-- under "Needs review" has ✓ Approve / ✗ Reject / ? Ask for changes buttons (tap or click them; see main.mjs).

local HOME = os.getenv("HOME")
local ROOT = rawget(_G, "UGC_ROOT") or (HOME .. "/dev/ugc-community")
local MAIN = ROOT .. "/scripts/live/main.mjs"
local TAB = "ugc live"
local SITE = "https://ugc.community"
local PATH = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

local function exists(file)
  local f = io.open(file, "r")
  if f then f:close() return true end
  return false
end

local NODE = "node"
for _, candidate in ipairs({ "/opt/homebrew/bin/node", "/usr/local/bin/node" }) do
  if exists(candidate) then NODE = candidate break end
end

local function snapshot()
  local r, err = rex.exec({ NODE, MAIN, "--json" }, { cwd = ROOT, timeout = 60, env = { PATH = PATH, HOME = HOME } })
  if r == nil then error("ugc: couldn't run scripts/live/main.mjs: " .. tostring(err), 0) end
  if r.timed_out then error("ugc: reading D1 took too long", 0) end
  if not r.ok then error("ugc: " .. ((r.stderr or ""):gsub("%s+$", "")), 0) end
  local data = rex.json.decode(r.stdout or "")
  if type(data) ~= "table" then error("ugc: the snapshot wasn't JSON", 0) end
  return data
end

-- ── The live tab ─────────────────────────────────────────────────────────────

local function find_tab()
  local list = rex.call("session.list", {})
  for _, s in ipairs((list and list.sessions) or {}) do
    local view = rex.call("session.view", { session_id = s.session_id })
    for _, w in ipairs((view and view.windows) or {}) do
      if w.label == TAB then return s.session_id, w.window_id end
    end
  end
  return nil
end

local function session_named(label)
  local list = rex.call("session.list", {})
  for _, s in ipairs((list and list.sessions) or {}) do
    if s.label == label then return s.session_id end
  end
  return nil
end

local function show(ctx, session_id, window_id)
  rex.call("session.focus_window", { session_id = session_id, window_id = window_id })
  if ctx.client_id then rex.client.queue("session.select", { session_id = session_id, window_id = window_id }) end
end

rex.action{
  name = "ugc_live",
  title = "ugc: Live",
  description = "ugc.community today: visitors, sources, apply clicks, postings to review (approve, reject, ask for changes), brand outreach replies and live postings, updating",
  category = "ugc",
  keywords = "analytics traffic applications postings jobs review approve reject outreach replies live dashboard",
  run = function(ctx)
    local sid, wid = find_tab()
    if sid then
      show(ctx, sid, wid)
      return { session_id = sid, window_id = wid }
    end
    sid = session_named("ugc-community") or ctx.session_id
    if not sid then error("ugc: no session to open the live view in", 0) end
    local res, err = rex.call("session.new_window", {
      session_id = sid,
      window_label = TAB,
      layout = { block = {
        flavor = "com.superlogical.terminal.shell",
        label = TAB,
        options = { cwd = ROOT, command = { NODE, MAIN, "--watch" } },
      } },
    })
    if not res then error("ugc: couldn't open the live tab: " .. tostring(err), 0) end
    show(ctx, sid, res.window_id)
    return { session_id = sid, window_id = res.window_id }
  end,
}

-- ── Postings and applications from the palette ───────────────────────────────

-- Opens a link in the Rex app that ran the action (the device you're on); from the CLI, on this Mac.
local function open_url(ctx, url)
  if ctx.client_id then
    rex.client.queue("client.url.open", { url = url })
    return
  end
  local r = rex.exec({ "/usr/bin/open", url }, { timeout = 10 })
  if not r or not r.ok then error("ugc: couldn't open " .. url, 0) end
end

local function clock(iso)
  return iso and iso:sub(12, 16) or ""
end

local function items_of(data)
  local items, byId = {}, {}
  for _, j in ipairs(data.review or {}) do
    local id = "review:" .. j.id
    items[#items + 1] = { id = id, title = j.company .. " — " .. j.title, subtitle = "submitted by " .. tostring(j.submitter_email),
      detail = (j.status == "needs_changes" and "needs changes" or "to review"), icon = "tag" }
    byId[id] = { job = j.id, review = true, title = items[#items].title }
  end
  local function add_apps(list, limit, subtitle, detail)
    local n = 0
    for _, a in ipairs(list or {}) do
      if n >= limit then break end
      n = n + 1
      local id = "app:" .. a.id
      items[#items + 1] = { id = id, title = a.job, subtitle = subtitle(a), detail = detail .. " " .. clock(a.at) .. "Z", icon = "person" }
      byId[id] = { job = a.jobId, title = items[#items].title }
    end
  end
  -- Sent applications first; apply clicks are only clicks (an email one opens the on-site apply page, sign-in first).
  add_apps(data.sent, 15, function(a) return "sent on the site · " .. tostring(a.status) end, "sent")
  add_apps(data.clicks, 15, function(a) return "apply click → " .. a.destination .. " · " .. tostring(a.source) .. " · " .. tostring(a.device) end, "click")
  for _, p in ipairs(data.postings or {}) do
    local id = "post:" .. p.id
    local t = p.today or {}
    items[#items + 1] = { id = id, title = (p.featured and "★ " or "") .. p.company .. " — " .. p.title,
      subtitle = string.format("today: %d seen · %d opened · %d apply clicks · %d in 7 days", t.impressions or 0, t.opens or 0, t.clicks or 0, p.clicks7d or 0),
      detail = "live", icon = "globe" }
    byId[id] = { job = p.id, title = items[#items].title }
  end
  return items, byId
end

rex.action{
  name = "ugc_postings",
  title = "ugc: Postings…",
  description = "Pick a posting to review, a sent application, an apply click or a live posting, and open it on ugc.community or in admin",
  category = "ugc",
  keywords = "jobs review applications apply admin listing",
  run = function(ctx)
    local data = snapshot()
    local items, byId = items_of(data)
    local t = data.today or {}
    local picked = rex.ui.pick{
      title = string.format("ugc today: %d visitors · %d applications sent · %d apply clicks · %d sign-ups · %d to review",
        t.visitors or 0, t.sent or 0, t.applyClicks or 0, t.signups or 0, #(data.review or {})),
      placeholder = "Filter by company or title",
      items = items,
    }
    if picked == nil then return nil end
    local it = byId[picked]
    if not it or not it.job then error("ugc: nothing to open for that row", 0) end
    local listing = SITE .. "/jobs/" .. it.job
    local admin = SITE .. "/dashboard/admin/opportunities#job-" .. it.job
    local choices = it.review
      and { { id = admin, title = "Open the review page", icon = "tag" }, { id = listing, title = "Open the listing page", icon = "globe" } }
      or { { id = listing, title = "Open the listing", icon = "globe" }, { id = admin, title = "Open it in admin", icon = "tag" } }
    local url = rex.ui.pick{ title = it.title, items = choices }
    if url == nil then return nil end
    open_url(ctx, url)
    return { result = "opened " .. url }
  end,
}
