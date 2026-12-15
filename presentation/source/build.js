// WikiRun final presentation (v3, social layer). Build: NODE_PATH=<dir with pptxgenjs> node build.js out.pptx
// Assets are read from ./assets (regenerate with prepare_assets.js; list in assets_list.txt). apply_theme.js comes
// from the pptx skill; if it is not available the deck is still written, only with Office's stock theme colours.
const pptxgen = require("pptxgenjs");
const path = require("path");
const fs = require("fs");

const OUT = process.argv[2] || "wikirun_final_presentation.pptx";
const IMG = path.join(__dirname, "assets");
const APPLY_THEME =
  process.env.APPLY_THEME_JS ||
  "/Users/marcofernandez/.claude/skills/synced/ddb71154-11f6-4e04-9159-0f5a78987d17_372196a4-bfbc-4d68-bfec-91e8f06bd820/pptx/scripts/apply_theme.js";

// Dark dashboard palette of the v3 site: near-black page, charcoal cards, teal accent, flame orange for streaks.
// The deck is dark, so the "light" scheme slots hold the text colours and the "dark" ones the surfaces.
const THEME = {
  name: "WikiRun Dark",
  headFontFace: "Cambria",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "141414", lt1: "F4F4F5", dk2: "1E1E1E", lt2: "A1A1AA",
    accent1: "2DD4BF", accent2: "F59E0B", accent3: "333336", accent4: "27272A",
    accent5: "A78BFA", accent6: "60A5FA", hlink: "2DD4BF", folHlink: "A78BFA",
  },
};
const HEX = THEME.colors;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.author = "WikiRun";
pres.title = "WikiRun - Final presentation";
const C = pres.SchemeColor;
const TXT = C.background1, MUTED = C.background2, BG = C.text1, SURF = C.text2;
const BORDER = C.accent3, SURF2 = C.accent4, TEAL = C.accent1, FLAME = C.accent2, VIOLET = C.accent5;
const W = 13.333;
const MX = 0.65;
const MONO = "Courier New";
const SHOT = 1440 / 900;

// ---------- layouts ----------
pres.defineSlideMaster({
  title: "content_layout",
  background: { color: HEX.dk1 },
  objects: [
    { rect: { x: MX - 0.02, y: 6.96, w: 0.34, h: 0.34, fill: { color: "F4F4F5" } } },
    { image: { x: MX, y: 6.98, w: 0.3, h: 0.3, path: path.join(IMG, "wikirun_logo.png"), altText: "WikiRun logo" } },
    { text: { text: "WikiRun · Final submission · Advanced Development for the Web of Data", options: { x: MX + 0.42, y: 6.98, w: 8, h: 0.3, fontSize: 10, color: MUTED, margin: 0, valign: "middle" } } },
    {
      placeholder: {
        options: { name: "title", type: "title", x: MX, y: 0.4, w: W - 2 * MX, h: 0.75, fontFace: "Cambria", fontSize: 34, color: TXT, valign: "bottom", align: "left", margin: 0 },
        text: "",
      },
    },
  ],
  slideNumber: { x: W - MX - 0.6, y: 6.98, w: 0.6, h: 0.3, fontSize: 10, color: MUTED, align: "right" },
});
pres.defineSlideMaster({ title: "title_layout", background: { color: HEX.dk1 }, objects: [] });

// ---------- helpers ----------
const tb = (s, text, o) => s.addText(text, Object.assign({ isTextBox: true, margin: 0, color: TXT, fontSize: 14, valign: "top" }, o));
const card = (s, o) =>
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, Object.assign({ rectRadius: 0.1, fill: { color: SURF }, line: { color: BORDER, width: 0.75 } }, o));
const shadow = () => ({ type: "outer", color: "000000", opacity: 0.45, blur: 10, offset: 4, angle: 90 });
const bullets = (s, items, o) =>
  s.addText(
    items.map((t, i) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: i < items.length - 1 } })),
    Object.assign({ isTextBox: true, margin: 0, fontSize: 14, color: TXT, paraSpaceAfter: 5, valign: "top" }, o)
  );
const kicker = (s, text, x, y, w, color) => tb(s, text, { x, y, w, h: 0.3, fontSize: 12, bold: true, color: color || TEAL, charSpacing: 1 });

// screenshot inside a rounded card with a caption below
function shot(s, file, x, y, w, caption, alt) {
  const pad = 0.07, h = w / SHOT, cap = caption ? 0.36 : 0;
  card(s, { x, y, w: w + 2 * pad, h: h + 2 * pad + cap, shadow: shadow() });
  s.addImage({ path: path.join(IMG, file), x: x + pad, y: y + pad, w, h, altText: alt || caption });
  if (caption) tb(s, caption, { x: x + pad + 0.05, y: y + pad + h, w: w - 0.1, h: cap, fontSize: 12, color: MUTED, valign: "middle" });
  return y + h + 2 * pad + cap;
}

function medal_row(s, names, x, y, size, gap) {
  names.forEach((n, i) => {
    const xx = x + i * (size + gap);
    const flag = n.startsWith("flag_");
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: xx - 0.05, y: y - 0.05, w: size + 0.1, h: size + 0.1, rectRadius: 0.05, fill: { color: SURF2 }, line: { color: BORDER, width: 0.5 } });
    if (flag) s.addImage({ path: path.join(IMG, n + ".png"), x: xx, y: y + size * 0.125, w: size, h: size * 0.75, altText: n.replace(/_/g, " ") });
    else s.addImage({ path: path.join(IMG, "medal_" + n + ".png"), x: xx, y, w: size, h: size, altText: n.replace(/_/g, " ") + " medal" });
  });
}

// ======================================================================
// Title
// ======================================================================
pres.addSection({ title: "Title" });
{
  const s = pres.addSlide({ masterName: "title_layout", sectionTitle: "Title" });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: MX, y: 0.62, w: 1.4, h: 1.4, rectRadius: 0.12, fill: { color: "F4F4F5" }, line: { type: "none" } });
  s.addImage({ path: path.join(IMG, "wikirun_logo.png"), x: MX + 0.075, y: 0.695, w: 1.25, h: 1.25, altText: "WikiRun logo: a stopwatch over an open book" });
  tb(s, "WikiRun", { x: MX + 1.7, y: 0.78, w: 4.5, h: 0.85, fontFace: "Cambria", fontSize: 54, valign: "middle" });
  tb(s, "From WikiRun, the free race", { x: MX + 1.75, y: 1.6, w: 4.5, h: 0.35, fontSize: 14, italic: true, color: MUTED });

  tb(s, "A social daily race through the real Wikipedia", { x: MX, y: 2.45, w: 5.4, h: 1.05, fontFace: "Cambria", fontSize: 28 });
  tb(s, "Reach the target article by clicking links inside the real article, in a 2005-style game window. Around it: profiles, medals, streaks, missions and friends.", {
    x: MX, y: 3.6, w: 5.3, h: 1.2, fontSize: 16, color: MUTED,
  });
  kicker(s, "MEDALS", MX, 4.95, 3);
  medal_row(s, ["flag_es", "flag_es_ce", "verified", "level_adept", "streak_flame_30", "achievement_first_win_gold", "achievement_three_clicks_silver", "achievement_globetrotter_gold"], MX + 0.05, 5.35, 0.42, 0.2);
  tb(s, "Personal Project – Final Submission\nAdvanced Development for the Web of Data · 2026–27", { x: MX, y: 6.25, w: 6, h: 0.65, fontSize: 13, color: MUTED });
  tb(s, "Flags: flag-icons (MIT); Ceuta flag by Ulaidh, Wikimedia Commons, CC BY-SA 4.0", { x: 6.42, y: 6.95, w: 6.2, h: 0.28, fontSize: 10, color: MUTED, align: "right" });

  shot(s, "01_home.jpg", 6.35, 1.5, 6.2, "Home: today's race, your streak and missions, today's finishers, friends' activity",
    "WikiRun home page in dark theme: today's race Pac-Man to Rembrandt, streak card, missions, today's finishers and friends activity");

  s.addNotes(
    "WikiRun, final submission. WikiRun is a race through the real English Wikipedia: you see the whole article and you have five minutes to reach the target by clicking links inside the text. This is version three. Version one was a Wikidata relationship puzzle; user feedback turned it into a full-article race in version two; and in version three the race became social: a modern dark site with public profiles, medals such as your country flag and, for Spain, your autonomous community, daily streaks, missions and friends, while the game itself stays retro inside a 2005-style browser window. The five slides follow the course structure."
  );
}

// ======================================================================
// 1 Main objective
// ======================================================================
pres.addSection({ title: "Objective" });
{
  const s = pres.addSlide({ masterName: "content_layout", sectionTitle: "Objective" });
  s.addText("1 · Main objective", { placeholder: "title" });

  const rows = [
    ["Problem", "Wikipedia is the web's largest connected text, but we rarely notice how its articles link to each other."],
    ["Users", "Students and trivia fans who want a short daily ritual and to compare themselves with friends."],
    ["Purpose", "One shared daily race with a fair ranking, unlimited practice with AI hints, and a reason to come back tomorrow."],
    ["Rules", "Links in the article body only. No back, no search, 300 s. Score = 1000 − 50 × clicks − seconds."],
    ["Social loop", "Streaks, XP and levels, 21 achievements, daily missions, medals and follows on public profiles."],
  ];
  rows.forEach(([label, text], i) => {
    const y = 1.5 + i * 1.02;
    tb(s, label, { x: MX, y, w: 1.65, h: 0.9, bold: true, fontSize: 16, color: TEAL });
    tb(s, text, { x: MX + 1.75, y, w: 5.45, h: 0.9, fontSize: 16 });
  });

  // right card: today's route and what it earned
  const rx = 8.2, rw = W - MX - rx;
  card(s, { x: rx, y: 1.5, w: rw, h: 5.15 });
  kicker(s, "TODAY'S RACE · 2 DECEMBER 2026", rx + 0.3, 1.7, rw - 0.6);
  const nodes = [["Pac-Man", "start"], ["Germany", "click 1"], ["Netherlands", "click 2"], ["Rembrandt", "click 3 · target"]];
  let y = 2.15;
  nodes.forEach(([name, via], i) => {
    const target = i === nodes.length - 1;
    if (i > 0) s.addShape(pres.shapes.LINE, { x: rx + 0.55, y: y - 0.25, w: 0, h: 0.25, line: { color: MUTED, width: 1, endArrowType: "triangle" } });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: rx + 0.3, y, w: 2.5, h: 0.46, rectRadius: 0.08, fill: { color: SURF2 }, line: { color: target ? TEAL : BORDER, width: target ? 1.25 : 0.75 } });
    tb(s, name, { x: rx + 0.45, y, w: 2.3, h: 0.46, fontSize: 15, bold: target, valign: "middle" });
    tb(s, via, { x: rx + 2.95, y, w: rw - 3.1, h: 0.46, fontSize: 12, color: MUTED, valign: "middle" });
    y += 0.71;
  });
  tb(s, [
    { text: "845 pts", options: { bold: true, color: TEAL } },
    { text: "  3 clicks · 5 s · +1634 XP · level 5", options: { color: MUTED } },
  ], { x: rx + 0.3, y: 5.0, w: rw - 0.6, h: 0.35, fontSize: 14 });
  medal_row(s, ["flag_es", "flag_es_ce", "verified", "streak_flame_3", "achievement_first_win_gold", "achievement_early_bird_bronze"], rx + 0.35, 5.6, 0.4, 0.16);
  tb(s, "marco's medals · Ceuta flag: Ulaidh, Wikimedia Commons, CC BY-SA 4.0", { x: rx + 0.3, y: 6.15, w: rw - 0.6, h: 0.3, fontSize: 12, color: MUTED });

  s.addNotes(
    "The problem: Wikipedia is the biggest web of connected text we have, but we rarely see how its articles connect. Target users are students and casual trivia players who enjoy a short daily ritual and like to compare results with friends. The purpose: everyone gets the same start and target each UTC day, one ranked attempt per account and a fair leaderboard; practice mode gives unlimited unranked races with AI hints; and the social layer gives a reason to come back tomorrow. Rules: only links in the article body, no back button, no search, five minutes; score is 1000 minus 50 per click minus seconds. On the right is today's real race, Pac-Man, Germany, Netherlands, Rembrandt: 3 clicks, 5 seconds, 845 points. That first daily also unlocked 8 achievements at once, so it gave 1634 XP; the medal row shows the Spanish flag, Ceuta, the verified badge, a streak flame and achievement medals."
  );
}

// ======================================================================
// 2 Functionality, APIs and data model
// ======================================================================
pres.addSection({ title: "Functionality" });
{
  const s = pres.addSlide({ masterName: "content_layout", sectionTitle: "Functionality" });
  s.addText("2 · Functionality, APIs and data model", { placeholder: "title" });

  const gap = 0.3, top = 1.45, ch = 4.35;
  const ws = [3.45, 4.45, W - 2 * MX - 2 * gap - 3.45 - 4.45];
  const xs = [MX, MX + ws[0] + gap, MX + ws[0] + ws[1] + 2 * gap];
  xs.forEach((x, i) => card(s, { x, y: top, w: ws[i], h: ch }));
  let cw = ws[0];
  const pad = 0.25;

  kicker(s, "IMPLEMENTED", xs[0] + pad, top + 0.2, cw - 2 * pad);
  bullets(s, [
    "Full-article daily race, one ranked attempt",
    "Practice races with DeepSeek hints",
    "Registration with country + Spanish region",
    "Profiles: avatar, banner, bio, accent",
    "Medals, streaks, XP and levels",
    "21 achievements, 3 daily + 1 weekly mission",
    "Follows, friends, feed, player directory",
    "Leaderboards: today, streaks, XP, wins",
  ], { x: xs[0] + pad, y: top + 0.6, w: cw - 2 * pad, h: ch - 0.75, paraSpaceAfter: 4 });

  cw = ws[1];
  kicker(s, "PUBLIC REST API · /api", xs[1] + pad, top + 0.2, cw - 2 * pad);
  const api = [
    ["game", "auth/register · login · me"],
    ["", "challenges/today · leaderboard"],
    ["", "attempts · {id}/article · /moves"],
    ["", "{id}/abandon · /hint · /result"],
    ["social", "profiles/{nickname}[/…]"],
    ["", "me/profile · avatar · banner"],
    ["", "me/missions/{id}/claim · rewards"],
    ["", "follows/{nickname} · feed"],
    ["", "players · leaderboards/*"],
    ["", "achievements · medals · geo/*"],
  ];
  api.forEach(([grp, p], i) => {
    const y = top + 0.62 + i * 0.3 + (i >= 4 ? 0.12 : 0);
    if (grp) tb(s, grp, { x: xs[1] + pad, y, w: 0.65, h: 0.28, fontSize: 12, bold: true, color: grp === "game" ? FLAME : VIOLET });
    tb(s, p, { x: xs[1] + pad + 0.7, y, w: cw - 2 * pad - 0.7, h: 0.28, fontFace: MONO, fontSize: 11 });
  });
  tb(s, "snake_case JSON · Bearer JWT · Swagger at /api/docs · avatars served from /media/{file}", { x: xs[1] + pad, y: top + ch - 0.62, w: cw - 2 * pad, h: 0.5, fontSize: 12, color: MUTED });

  cw = ws[2];
  kicker(s, "DATA STORES · POSTGRESQL 16", xs[2] + pad, top + 0.2, cw - 2 * pad);
  const dbs = [
    ["game_db", "app_user (+country, region) · challenge · attempt (+hints_used) · move · outbox_event"],
    ["knowledge_db", "article_revision · article_pin · redirect · candidate · verified_pair"],
    ["social_db", "profile · follow · user_stats · daily_completion · user_achievement · user_mission_progress · activity · processed_event"],
  ];
  const hs = [1.05, 0.85, 1.45];
  let y = top + 0.62;
  dbs.forEach(([name, body], i) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: xs[2] + pad, y, w: cw - 2 * pad, h: hs[i], rectRadius: 0.06, fill: { color: SURF2 }, line: { color: BORDER, width: 0.5 } });
    tb(s, name, { x: xs[2] + pad + 0.15, y: y + 0.08, w: cw - 2 * pad - 0.3, h: 0.28, fontSize: 13, bold: true, fontFace: MONO, color: TEAL });
    tb(s, body, { x: xs[2] + pad + 0.15, y: y + 0.36, w: cw - 2 * pad - 0.3, h: hs[i] - 0.4, fontSize: 12, color: TXT });
    y += hs[i] + 0.12;
  });

  // external sources band
  const by = 6.0;
  card(s, { x: MX, y: by, w: W - 2 * MX, h: 0.72, fill: { color: SURF2 } });
  tb(s, [
    { text: "Wikipedia  ", options: { bold: true, color: TEAL } },
    { text: "Parsoid HTML, links, backlinks     " },
    { text: "Wikidata  ", options: { bold: true, color: TEAL } },
    { text: "SPARQL topic pool (764 topics)     " },
    { text: "DeepSeek  ", options: { bold: true, color: TEAL } },
    { text: "deepseek-flash practice hints" },
  ], { x: MX + 0.3, y: by, w: W - 2 * MX - 0.6, h: 0.72, fontSize: 14, valign: "middle" });

  s.addNotes(
    "Implemented: the race shows the whole Wikipedia article and only body links count; daily and practice modes, with DeepSeek hints in practice. Registration now asks where you are from: an ISO country code, and for Spain one of the 17 autonomous communities or the two autonomous cities, validated on the server. Profiles can be customised with an avatar, a banner, bio and accent colour, and show medals, streaks, XP and level, 21 achievements and daily and weekly missions. There are follows, friends as mutual follows, an activity feed, a player directory and four leaderboards. The public API is one gateway: the game routes go to game_service and the social routes to social_service, all snake_case JSON with JWT, documented in Swagger. Each service owns its PostgreSQL database: game_db with users, attempts and the outbox; knowledge_db caching Wikipedia; and the new social_db with profiles, follows, materialised stats, achievements, mission progress, the activity feed and the processed_event table for idempotency. External data: Wikipedia's REST and Action APIs, Wikidata SPARQL for the topic pool, and DeepSeek for hints."
  );
}

// ======================================================================
// 3 Architecture and technologies
// ======================================================================
pres.addSection({ title: "Architecture" });
{
  const s = pres.addSlide({ masterName: "content_layout", sectionTitle: "Architecture" });
  s.addText("3 · Architecture and technologies", { placeholder: "title" });

  const node = (x, y, w, h, title, sub, o = {}) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: o.fill || SURF }, line: { color: o.line || BORDER, width: o.lw || 1, dashType: o.dash || "solid" } });
    tb(s, [
      { text: title, options: { bold: true, breakLine: true, fontSize: 14, color: o.title_color || TXT } },
      { text: sub, options: { fontSize: 11, color: MUTED } },
    ], { x: x + 0.08, y, w: w - 0.16, h, align: "center", valign: "middle" });
  };
  const arrow = (x, y, w, h, o = {}) =>
    s.addShape(pres.shapes.LINE, { x, y, w, h, flipV: !!o.flipV, flipH: !!o.flipH, line: { color: o.color || MUTED, width: 1.25, endArrowType: "triangle", dashType: o.dash || "solid" } });
  const lbl = (t, x, y, w, align = "center", color) => tb(s, t, { x, y, w, h: 0.26, fontSize: 10, color: color || MUTED, align });

  // private network zone
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 4.5, y: 1.3, w: 7.25, h: 4.35, rectRadius: 0.12, fill: { color: "181818" }, line: { color: BORDER, width: 0.75, dashType: "dash" } });
  lbl("Docker Compose · private network", 4.65, 1.36, 3.0, "left");

  node(MX, 1.55, 3.35, 1.0, "External sources", "Wikipedia REST + Action API · Wikidata SPARQL\nDeepSeek deepseek-flash (hints)", { dash: "dash", fill: BG });
  node(MX, 3.0, 1.35, 1.0, "Browser", "dark React site");
  node(2.3, 3.0, 1.7, 1.0, "web_client", "nginx :8080\nsite + retro iframe");
  node(4.7, 3.0, 1.85, 1.0, "gateway", "NestJS :3000\nJWT · limits · Swagger", { line: TEAL, lw: 1.5 });
  node(6.95, 1.75, 2.3, 1.0, "knowledge_service", "FastAPI :8000\narticles · BFS · hints");
  node(6.95, 3.0, 2.3, 1.0, "game_service", "NestJS + TypeORM :3001\nattempts · scoring · outbox");
  node(6.95, 4.45, 2.3, 1.0, "social_service", "FastAPI :8100\nprofiles · medals · streaks", { line: VIOLET, lw: 1.5 });
  node(9.75, 1.85, 1.75, 0.8, "knowledge_db", "PostgreSQL 16", { fill: SURF2 });
  node(9.75, 3.1, 1.75, 0.8, "game_db", "PostgreSQL 16", { fill: SURF2 });
  node(9.75, 4.45, 1.75, 1.0, "social_db", "PostgreSQL 16\n+ media volume", { fill: SURF2 });

  arrow(2.0, 3.5, 0.3, 0);
  arrow(4.0, 3.5, 0.7, 0);
  lbl("/api", 4.0, 3.22, 0.7);
  lbl("/media", 4.0, 3.55, 0.7);
  arrow(6.55, 3.5, 0.4, 0);
  arrow(6.55, 3.85, 0.4, 0.95);
  arrow(8.1, 2.75, 0, 0.25, { flipV: true });
  arrow(8.1, 4.0, 0, 0.45, { color: VIOLET });
  lbl("outbox events", 8.18, 4.08, 1.45, "left", VIOLET);
  arrow(9.25, 2.25, 0.5, 0);
  arrow(9.25, 3.5, 0.5, 0);
  arrow(9.25, 4.95, 0.5, 0);
  arrow(4.0, 2.05, 2.95, 0, { flipH: true, dash: "dash" });
  lbl("cached, rate-limited", 4.6, 1.78, 2.1);

  const notes = [
    ["2 languages", "TypeScript (2× NestJS, React), Python (2× FastAPI)"],
    ["Auth", "bcrypt + JWT HS256, checked at the gateway"],
    ["Events", "transactional outbox, retries, idempotent consumer"],
    ["Deploy", "one compose up: 6 containers with healthchecks"],
    ["Intelligent", "DeepSeek hints grounded on the article's real links"],
  ];
  const nw = (W - 2 * MX - 4 * 0.2) / 5;
  notes.forEach(([t, b], i) => {
    const x = MX + i * (nw + 0.2);
    card(s, { x, y: 5.88, w: nw, h: 0.92, fill: { color: SURF2 } });
    tb(s, [
      { text: t, options: { bold: true, color: TEAL, breakLine: true } },
      { text: b, options: { color: TXT } },
    ], { x: x + 0.15, y: 5.88, w: nw - 0.3, h: 0.92, fontSize: 12, valign: "middle" });
  });

  s.addNotes(
    "Five microservices in two languages, plus PostgreSQL, all started by one docker compose up. The browser loads the React site from nginx; the race itself is a second Vite entry, the original MonoBook game, in a same-origin iframe that talks to the site by postMessage. nginx proxies /api and /media to the NestJS gateway, the only public API: CORS, helmet, rate limiting, JWT check and Swagger. Game routes go to the NestJS game_service, social routes to the new FastAPI social_service, with the user id header set only after the token is verified. game_service calls knowledge_service, the only component that talks to Wikipedia, Wikidata and DeepSeek, and it caches everything. The key new piece is the event flow: game_service never calls social_service inside a request. It writes a domain event into an outbox table in the same transaction as the game state, and a dispatcher delivers it with retries; social_service applies each event once. The intelligent element is the DeepSeek hint, grounded on the real links of the current article with a heuristic fallback."
  );
}

// ======================================================================
// 4 Advanced aspects and lessons learned
// ======================================================================
pres.addSection({ title: "Advanced aspects" });
{
  const s = pres.addSlide({ masterName: "content_layout", sectionTitle: "Advanced aspects" });
  s.addText("4 · Advanced aspects and lessons learned", { placeholder: "title" });

  const cards = [
    ["Revision pinning", "The first fetch of a title on a UTC date pins its revision: everyone races on the same HTML that day."],
    ["Sanitising Wikipedia HTML", "lxml + nh3 allowlist on the server, a second pass in the client, strict CSP. 34 hostile payloads neutralised."],
    ["Bidirectional BFS", "Over links and backlinks between Wikidata topics; each step is re-checked in the rendered article."],
    ["Outbox, exactly-once effect", "Event written in the game transaction; processed_event in the social one, so a re-delivery is a no-op."],
    ["Streak math", "Consecutive UTC dates with a finished daily, reset lazily on read. Level = ⌊√(XP / 100)⌋ + 1."],
    ["Upload hardening", "Magic bytes + full Pillow decode, 3 MB cap, WebP re-encode, centre crop, EXIF stripped, random names."],
  ];
  const gx = 0.3, cw = (W - 2 * MX - 2 * gx) / 3, ch = 1.38, gy = 0.2, y0 = 1.45;
  cards.forEach(([t, b], i) => {
    const x = MX + (i % 3) * (cw + gx), y = y0 + Math.floor(i / 3) * (ch + gy);
    card(s, { x, y, w: cw, h: ch });
    tb(s, t, { x: x + 0.22, y: y + 0.14, w: cw - 0.44, h: 0.34, fontSize: 16, bold: true, color: i >= 3 ? VIOLET : TEAL });
    tb(s, b, { x: x + 0.22, y: y + 0.52, w: cw - 0.44, h: ch - 0.6, fontSize: 14 });
  });

  const ly = y0 + 2 * ch + gy + 0.3;
  tb(s, "Two pivots after user feedback", { x: MX, y: ly, w: 8, h: 0.4, fontFace: "Cambria", fontSize: 20 });
  const steps = [
    ["v1", "Relationship table", "A Wikidata puzzle answered from a table of links. Users: “it must be exactly like Wikipedia”."],
    ["v2", "Full articles", "Real rendered articles, links in the text, MonoBook 2005 skin. Lesson: build what users picture."],
    ["v3", "Social site + retro game", "Modern profiles, medals and streaks around the untouched retro game window."],
  ];
  const sw = (W - 2 * MX - 2 * 0.55) / 3, sy = ly + 0.5, sh = 1.3;
  steps.forEach(([v, t, b], i) => {
    const x = MX + i * (sw + 0.55);
    card(s, { x, y: sy, w: sw, h: sh, fill: { color: SURF2 } });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 0.2, y: sy + 0.17, w: 0.5, h: 0.3, rectRadius: 0.08, fill: { color: i === 2 ? TEAL : BORDER }, line: { type: "none" } });
    tb(s, v, { x: x + 0.2, y: sy + 0.17, w: 0.5, h: 0.3, fontSize: 12, bold: true, align: "center", valign: "middle", color: i === 2 ? BG : TXT });
    tb(s, t, { x: x + 0.82, y: sy + 0.14, w: sw - 1.0, h: 0.36, fontSize: 15, bold: true, valign: "middle" });
    tb(s, b, { x: x + 0.2, y: sy + 0.56, w: sw - 0.4, h: sh - 0.62, fontSize: 13, color: MUTED });
    if (i < 2) s.addShape(pres.shapes.LINE, { x: x + sw + 0.1, y: sy + sh / 2, w: 0.35, h: 0, line: { color: MUTED, width: 1.25, endArrowType: "triangle" } });
  });

  s.addNotes(
    "Advanced aspects. Fairness: Wikipedia changes constantly, so the first time any player opens a title on a UTC date its revision is pinned. Safety: Wikipedia HTML is sanitised with lxml and the nh3 allowlist on the server and again in the browser, under a strict CSP; the review threw 34 hostile payloads at it. Challenges come from a bidirectional BFS over links and backlinks, and every step is re-checked against the rendered article. New in v3: the outbox. The event is committed with the game state, and social_service records the event id in processed_event in the same transaction as its effects, so retries can deliver twice but the effect happens once; the e2e drill stops social_service mid-race and proves it. Streaks are consecutive UTC dates with a finished daily; the stored value is reset lazily when read, and a streak is at risk when the last completion was yesterday. Uploads are checked by magic bytes and a full decode with Pillow, capped at 3 MB, re-encoded to WebP, cropped, EXIF stripped and given random names. Lessons: two pivots after listening to users. The relationship table became full articles, and the request for a social, modern site became a React dashboard that keeps the retro game intact inside a 2005 browser window."
  );
}

// ======================================================================
// 5 Demo and conclusions
// ======================================================================
pres.addSection({ title: "Demo" });
{
  const s = pres.addSlide({ masterName: "content_layout", sectionTitle: "Demo" });
  s.addText("5 · Demo and conclusions", { placeholder: "title" });

  const sw = 3.3, gxs = 0.25;
  const x1 = MX, x2 = MX + sw + 0.14 + gxs, y1 = 1.4;
  const y2 = shot(s, "02_register_country.jpg", x1, y1, sw, "1 · Register: Spain → Ceuta", "Registration form with country combobox set to Spain and region Ceuta, medal preview") + 0.18;
  shot(s, "03_game_retro_window.jpg", x2, y1, sw, "2 · Race in the retro window", "Daily race: the MonoBook-style Germany article inside a 2005 browser window in the modern site");
  shot(s, "04_result_xp.jpg", x1, y2, sw, "3 · Result: 845 pts, XP, achievements", "Race result with score 845, route comparison, XP gained and achievements unlocked");
  shot(s, "05_profile.jpg", x2, y2, sw, "4 · Profile: medals, streak, heatmap", "Public profile with banner, avatar, verified badge, medals row, level and streak cards, heatmap");

  const cx = 8.15, cwid = W - MX - cx;
  const block = (y, title, items, h, color) => {
    kicker(s, title, cx, y, cwid, color);
    bullets(s, items, { x: cx, y: y + 0.36, w: cwid, h, paraSpaceAfter: 3 });
  };
  block(1.4, "IMPLEMENTED", [
    "Full-article race in a retro window",
    "Profiles, medals, streaks, missions",
    "e2e 170/170, incl. outage + outbox drills",
    "438 unit tests across the 5 services",
    "6 healthy containers, one command",
  ], 1.95, TEAL);
  block(3.7, "LIMITATIONS", [
    "Wikimedia throttle: new articles can 503",
    "Local single-host deploy, no HTTPS yet",
    "Media on one volume, no moderation",
  ], 1.2, FLAME);
  block(5.25, "FUTURE WORK", [
    "Live duels and streak reminders",
    "Other languages, cloud + HTTPS + CI",
  ], 0.85, VIOLET);

  s.addNotes(
    "Demo. I register as marco, choose Spain in the country combobox, which searches English and Spanish names, and then Ceuta in the autonomous community select; the form previews the medals. The daily race opens in the retro window: the real Pac-Man article in the MonoBook skin. I click Germany, then the Netherlands, then Rembrandt. The modern shell shows the result: 845 points, my route against the short route, the XP gained and the achievements unlocked, with toasts. My profile shows the banner and avatar I uploaded, the verified badge, the medal row with Spain and Ceuta, level, streak and the heatmap of daily completions. Conclusions: the daily and practice race plus the full social layer work end to end; the end-to-end script passes 170 of 170 checks, including a Wikipedia outage drill and an outbox drill, with 438 unit tests across the five services. Limitations: Wikimedia's throttle on uncached articles, it runs on a single host without HTTPS yet, and uploads live on one volume without moderation. Future work: live duels, streak reminders, more languages and a cloud deployment. Article text comes from Wikipedia under CC BY-SA 4.0, and the licensed region flags are credited on the Credits page. Thank you."
  );
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  if (fs.existsSync(APPLY_THEME)) {
    const { applyTheme } = require(APPLY_THEME);
    await applyTheme(OUT, THEME);
  } else {
    console.warn("apply_theme.js not found; theme colours not applied (set APPLY_THEME_JS)");
  }
  console.log("wrote", OUT);
})();
