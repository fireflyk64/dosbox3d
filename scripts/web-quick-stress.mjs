// A stress test of the one-game page's Play (docs/quickplay.md section 3; the user, 2026-12-05: "we need a stress test
// for the nothing-for-2-minutes to get to the bottom of the bug": once, live, a page's Play did nothing for two minutes).
//
// Pilots come one after another (ARRIVALS of them, a new one every GAP_MS or so) and press Play; with more than LIVE
// pages open the oldest goes, in turn: its tab closed (the page says goodbye), its renderer crashed (nothing said: the
// server sees the connection drop), or frozen as a phone's tab in the background is (nothing said, the connections
// kept open but nobody answering), closed a minute later.  Two arrivals may press Play at the same moment (every
// fifth).
//
// Every other pilot presses Play while its page is still getting the game's files ("Getting Raptor..."): such a press
// was lost (Play is off for that moment), the bug this test found.  Each Play is timed: to a room (or the game started), and to flying when somebody else is there.  A Play that has
// neither a room, nor its game, nor a word on why after PLAY_LIMIT_S seconds is STUCK: its page's whole log, what it
// shows and a picture go to OUT/stuck-<n>.*, and the test fails.  Ends "QUICK STRESS OK" with a table of the times.
//
//   node web-quick-stress.mjs PAGE_URL LOBBY_URL
//   env: PLAYWRIGHT_DIR, CHROME, SHOT_DIR, ARRIVALS (12), LIVE (3), GAP_MS (25000), PLAY_LIMIT_S (60), HALL (a lobby
//   of the test's own on a public server)
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const [pageUrl, lobbyUrl] = process.argv.slice(2);
if (!pageUrl || !lobbyUrl) { console.error("usage: node web-quick-stress.mjs PAGE_URL LOBBY_URL"); process.exit(2); }
const require = createRequire(path.join(process.env.PLAYWRIGHT_DIR || process.cwd(), "package.json"));
const { chromium } = require("playwright");
const shotDir = process.env.SHOT_DIR || ".";
const ARRIVALS = Number(process.env.ARRIVALS || 12), LIVE = Number(process.env.LIVE || 3);
const GAP_MS = Number(process.env.GAP_MS || 25000), PLAY_LIMIT_S = Number(process.env.PLAY_LIMIT_S || 60);
const MAX_LOG_LINES = 20000;
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || "/usr/bin/google-chrome",
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
const t0 = Date.now();
const stamp = () => ((Date.now() - t0) / 1000).toFixed(1);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// (a step that may never answer -- a crashed or frozen page's -- is given a few seconds, then left: undefined)
const within = (promise, ms) => Promise.race([Promise.resolve(promise).catch(() => {}), sleep(ms)]);
const NAMES = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel", "India", "Juliet", "Kilo", "Lima",
  "Mike", "November", "Oscar", "Papa", "Quebec", "Romeo", "Sierra", "Tango", "Uniform", "Victor", "Whiskey", "Xray"];
const pilots = [];       // every arrival: { n, name, ctx, page, logs, playAt, roomAt, flyAt, outcome, gone }
let stuck = 0;

async function arrive(n) {
  const name = NAMES[n % NAMES.length] + (n >= NAMES.length ? String(n) : "");
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
  const page = await ctx.newPage();
  const p = { n, name, ctx, page, logs: [], openAt: Date.now(), playAt: 0, roomAt: 0, flyAt: 0, room: "", outcome: "", gone: "" };
  page.on("console", (m) => {
    const t = m.text();
    if (p.logs.length < MAX_LOG_LINES) p.logs.push(`${stamp()} ${t}`);
    if (/^quick: |PAGE ERROR|Aborted|RuntimeError/.test(t)) console.log(`${stamp()} [${name}] ${t.slice(0, 200)}`);
  });
  page.on("pageerror", (e) => { p.logs.push(`${stamp()} PAGE ERROR ${e.message}`); console.log(`${stamp()} [${name}] PAGE ERROR: ${e.message}`); });
  const u = new URL(pageUrl);
  u.searchParams.set("server", lobbyUrl);
  u.searchParams.set("env.WCNET_LOG", "1");
  u.searchParams.set("env.WCNET_KEYSCRIPT", "1:!rapgod=1");
  u.searchParams.set("env.WCNET_KEYSCRIPT_FROM", "boot");
  if (process.env.HALL) u.searchParams.set("hall", process.env.HALL);
  pilots.push(p);
  // (every other pilot presses Play while the page is still getting the game's files -- "Getting Raptor..." -- as one
  // who presses at once does: the press then must wait for them, not be lost)
  p.early = n % 2 === 1;
  await page.goto(u.toString(), { timeout: 60000 }).catch((e) => p.logs.push(`goto: ${e.message}`));
  if (p.early) {
    await page.waitForFunction(() => /^Getting/.test(document.getElementById("qState").textContent), null, { timeout: 20000, polling: 20 })
      .catch(() => { p.early = false; p.logs.push("(the files were there before a press could come while they were fetched)"); });
  }
  if (!p.early) {
    await page.waitForFunction(() => !document.getElementById("qPlay").disabled, null, { timeout: 90000 }).catch(() => {});
    await page.fill("#qCallsign", name).catch(() => {});
  }
  return p;
}

async function play(p) {
  p.playAt = Date.now();
  console.log(`${stamp()} ${p.name}: Play${p.early ? " while the game's files are fetched" : ""} (${pilots.filter((q) => !q.gone && q !== p).length} other pages open)`);
  // (early: the button pressed as a finger does, whatever state it is in -- a press on a disabled one is lost)
  if (p.early) await p.page.evaluate((name) => { document.getElementById("qCallsign").value = name; document.getElementById("qPlay").click(); }, p.name).catch((e) => p.logs.push(`click: ${e.message}`));
  else await p.page.click("#qPlay", { timeout: 10000 }).catch((e) => p.logs.push(`click: ${e.message}`));
}

// what the page shows and has: a room, its game, its word
const look = (p) => p.page.evaluate(() => ({
  q: document.getElementById("qState").textContent, err: document.getElementById("qState").dataset.state === "error",
  status: document.getElementById("status").textContent, flying: document.body.classList.contains("flying"),
  room: ((document.getElementById("qState").textContent.match(/room (\S+?)[.:)]/) || [])[1]) || "",
  hall: (document.getElementById("hallState") || {}).textContent || "", play: document.getElementById("qPlay").textContent,
  playOff: document.getElementById("qPlay").disabled,
})).catch((e) => ({ dead: String(e.message).split("\n")[0] }));

async function watch(p) {
  for (;;) {
    if (p.gone) return;
    const s = await within(look(p), 10000);     // (a frozen page answers nothing)
    if (!s) { if (p.gone) return; continue; }
    if (s.dead) return;
    const secs = (Date.now() - p.playAt) / 1000;
    const inRoom = /^(Waiting for another pilot|Flying in room|In room|\d+ pilots: starting|.* is flying: joining)/.test(s.q) || s.flying;
    if (inRoom && !p.roomAt) { p.roomAt = Date.now(); p.room = s.room; console.log(`${stamp()} ${p.name}: in room ${s.room || "?"} after ${secs.toFixed(1)} s`); }
    if (s.flying && !p.flyAt) { p.flyAt = Date.now(); console.log(`${stamp()} ${p.name}: flying after ${secs.toFixed(1)} s (${s.q})`); }
    if (!inRoom && s.err && !p.outcome) { p.outcome = `said: ${s.q}`; console.log(`${stamp()} ${p.name}: ${p.outcome}`); }
    if (!p.roomAt && !p.outcome && secs > PLAY_LIMIT_S) {
      stuck++;
      p.outcome = `STUCK ${PLAY_LIMIT_S} s: "${s.q}" | status "${s.status}" | Play "${s.play}"${s.playOff ? " (off)" : ""} | lobby "${s.hall}"`;
      console.log(`${stamp()} ${p.name}: ${p.outcome}`);
      const base = path.join(shotDir, `stuck-${p.n}`);
      fs.writeFileSync(`${base}.log`, p.logs.join("\n") + "\n");
      fs.writeFileSync(`${base}.json`, JSON.stringify(s, null, 1));
      await p.page.screenshot({ path: `${base}.png`, fullPage: true }).catch(() => {});
      // (the others' logs at that moment too: a room or a lobby that did not answer is theirs)
      for (const q of pilots) if (q !== p) fs.writeFileSync(`${base}-other-${q.n}-${q.name}.log`, q.logs.join("\n") + "\n");
    }
    if (p.flyAt && p.roomAt) return;
    // (in a room alone, waiting, is an outcome: somebody else's arrival makes it fly)
    await sleep(500);
  }
}

const MODES = ["close", "crash", "freeze"];
let departures = 0;
async function depart(p) {
  const mode = MODES[departures++ % MODES.length];
  p.gone = mode;
  console.log(`${stamp()} ${p.name}: leaves (${mode})`);
  if (mode === "close") { await within(p.ctx.close(), 10000); return; }
  const cdp = await within(p.ctx.newCDPSession(p.page), 5000);
  if (mode === "crash") {
    if (cdp) void cdp.send("Page.crash").catch(() => {});      // (never answered: the page is gone)
    await sleep(1000);
    void within(p.ctx.close(), 10000);
    return;
  }
  // (frozen: as a phone's tab in the background; closed a minute later)
  if (cdp) await within(cdp.send("Page.setWebLifecycleState", { state: "frozen" }).catch((e) => console.log(`${stamp()} (no freeze: ${e.message})`)), 5000);
  setTimeout(() => void within(p.ctx.close(), 10000), 60000);
}

const watchers = [];
for (let n = 0; n < ARRIVALS; n++) {
  const open = pilots.filter((p) => !p.gone);
  if (open.length >= LIVE) await depart(open[0]);
  // (every fifth: two at the same moment)
  const twin = n % 5 === 4 && n + 1 < ARRIVALS;
  const comers = twin ? await Promise.all([arrive(n), arrive(n + 1)]) : [await arrive(n)];
  await Promise.all(comers.map(play));
  for (const p of comers) watchers.push(watch(p));
  if (twin) n++;
  await sleep(GAP_MS * (0.6 + 0.8 * Math.random()));
}
await Promise.race([Promise.all(watchers), sleep((PLAY_LIMIT_S + 60) * 1000)]);

console.log("\n  #  pilot      to room   to flight  room         outcome / left");
for (const p of pilots) {
  const t = (at) => (at ? ((at - p.playAt) / 1000).toFixed(1).padStart(7) + " s" : "        -");
  console.log(`${String(p.n).padStart(3)}  ${p.name.padEnd(9)} ${t(p.roomAt)}  ${t(p.flyAt)}  ${(p.room || "").padEnd(11)}  ${p.early ? "pressed while fetching; " : ""}${p.outcome}${p.gone ? ` (left: ${p.gone})` : ""}`);
}
const rooms = pilots.filter((p) => p.roomAt).map((p) => (p.roomAt - p.playAt) / 1000).sort((a, b) => a - b);
if (rooms.length) console.log(`\nto a room: median ${rooms[Math.floor(rooms.length / 2)].toFixed(1)} s, slowest ${rooms[rooms.length - 1].toFixed(1)} s, ${rooms.length} of ${pilots.length}`);
for (const p of pilots) fs.writeFileSync(path.join(shotDir, `stress-${p.n}-${p.name}.log`), p.logs.join("\n") + "\n");
const errors = pilots.filter((p) => p.logs.some((l) => /PAGE ERROR/.test(l)));
if (errors.length) console.log(`page errors: ${errors.map((p) => p.name).join(", ")}`);
const slow = pilots.filter((p) => p.roomAt && (p.roomAt - p.playAt) / 1000 > 30);
if (slow.length) console.log(`slow (over 30 s to a room): ${slow.map((p) => p.name).join(", ")}`);
await within(browser.close(), 15000);
const bad = stuck + errors.length;
console.log(bad ? `QUICK STRESS FAILED (${stuck} stuck, ${errors.length} with page errors)` : "QUICK STRESS OK");
process.exit(bad ? 1 : 0);
