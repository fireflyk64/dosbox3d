// Terminal Velocity split screen on its one-game page (/tv?split; web/wc.js openSplitView): two games side by side,
// one a pilot, each a frame of the page.  Play split screen (online: pilot 1 hosts a room of the lobby server, pilot 2
// joins it by its code) or, OFFLINE=1, its arrow's "Play split screen offline" (the two frames' own room over a
// MessageChannel: no server).  Then: both games fly the first level and each hears the other; the keyboard is shared
// out -- A (the right pilot's left) turns the right game and not the left, the left arrow the left game and not the
// right; every key held comes back up (none stuck); two mock pads, the second the right pilot's (P2=keys).  Both
// pictures drawn.  SECOND=1 (online): a third page presses Play, joins the pair's room and hears both.  Ends
// "TV SPLIT OK".
//
//   node web-tv-split.mjs PAGE_URL LOBBY_URL [seconds]
//   env: PLAYWRIGHT_DIR, CHROME, SHOT_DIR, OFFLINE, SECOND, P2 (mouse | keys: the default), HALL (the test's own lobby),
//        SPLITSITE (the right pilot's frame from another site's web/splitframe/: its own process, the game sent over;
//        "self": both from the page's site, whatever web/site.js says)
import { createRequire } from "node:module";
import path from "node:path";

const [pageUrl, lobbyUrl] = process.argv.slice(2);
if (!pageUrl || !lobbyUrl) { console.error("usage: node web-tv-split.mjs PAGE_URL LOBBY_URL [seconds]"); process.exit(2); }
const require = createRequire(path.join(process.env.PLAYWRIGHT_DIR || process.cwd(), "package.json"));
const { chromium } = require("playwright");
const shotDir = process.env.SHOT_DIR || ".";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || "/usr/bin/google-chrome",
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
const t0 = Date.now();
const stamp = () => ((Date.now() - t0) / 1000).toFixed(1);
let failed = 0;
const check = (ok, what) => { console.log(`${stamp()} ${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
// (once both fly, a wait is the games' time too: on a loaded machine a game second is several real ones, and a key held
// 1.5 s would be a moment to the game -- so each wait lasts until both games' own clocks (their every-second lines)
// have gone on by as much, 12 times the wait at most)
let gameClock = null, slow = 1;
const sleep = async (ms) => {
  const from = gameClock ? gameClock() : null, end = Date.now() + ms * 12;
  const w0 = Date.now();
  // (a short wait -- a key's tap -- by the last long wait's measure)
  await new Promise((r) => setTimeout(r, ms < 1000 ? ms * slow : ms));
  if (!from || ms < 1000) return;
  while (Date.now() < end && gameClock().some((t, i) => t - from[i] < ms / 1000)) await new Promise((r) => setTimeout(r, 250));
  if (ms >= 3000) slow = Math.max(1, (Date.now() - w0) / ms);
};
const until = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(500); } return fn(); };

const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
const page = await ctx.newPage();
await page.addInitScript(() => {
  const mk = (i) => ({ id: `Mock Pad ${i} (STANDARD GAMEPAD)`, index: i, connected: true, mapping: "standard", timestamp: 0,
                       axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) });
  // (a frame of the page's site shares the page's pads; a frame of another site has its own, set beside them: setPads)
  let top = null;
  try { top = window.top !== window && window.top.__pads ? window.top.__pads : null; } catch (e) { top = null; }
  window.__pads = top || [mk(0), mk(1)];
  navigator.getGamepads = () => window.__pads;
  // (each picture the emulator puts on its canvas, timed: the frames as the screen shows them)
  window.__puts = [];
  for (const C of [window.CanvasRenderingContext2D, window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue;
    for (const fn of ["putImageData", "drawImage", "texImage2D", "texSubImage2D"]) {
      const o = C.prototype[fn];
      if (!o) continue;
      C.prototype[fn] = function (...a) { if (this.canvas && this.canvas.id === "canvas") window.__puts.push(performance.now()); return o.apply(this, a); };
    }
  }
});
const logs = [];
page.on("console", (m) => {
  const t = m.text();
  logs.push(t);
  if (/split screen|flies level|quick: |could not|Aborted|RuntimeError|controller|next weapon/.test(t)) console.log(`${stamp()} ${t.slice(0, 200)}`);
});
page.on("pageerror", (e) => { console.log(`${stamp()} PAGE ERROR: ${e.message}`); logs.push("PAGE ERROR " + e.message); });
const u = new URL(pageUrl);
u.searchParams.set("split", "1");
u.searchParams.set("server", lobbyUrl);
u.searchParams.set("env.WCNET_LOG", "2");
u.searchParams.set("splitkeylog", "1");
if (process.env.HALL) u.searchParams.set("hall", process.env.HALL);
if (process.env.SPLITSITE) u.searchParams.set("splitsite", process.env.SPLITSITE);
await page.goto(u.toString());
await page.waitForFunction(() => document.getElementById("qSplit") && !document.getElementById("qSplit").disabled, null, { timeout: 90000 }).catch(() => {});
check(!!(await page.$("#qSplit")) && await page.isVisible("#qSplit"), "Play split screen is offered (?split)");
await page.selectOption("#qP2", process.env.P2 || "keys");
await page.fill("#qCallsign", "Duo");
if (process.env.OFFLINE) { await page.click("#qSplitMore"); await page.click("#qSplitOffline"); }
else await page.click("#qSplit");
const said = (who, re) => logs.some((l) => l.startsWith(`[${who}] `) && re.test(l));
check(await until(() => said("P1", /Duo 2 flies level 0/) && said("P2", /Duo flies level 0/), 150000), "both games fly the first level, each hearing the other");
if (process.env.SPLITSITE) {
  const want = process.env.SPLITSITE === "self" ? u.origin : new URL(process.env.SPLITSITE).origin;
  const fb = await (await page.$("#splitB")).contentFrame();
  const origin = await fb.evaluate(() => location.origin).catch((e) => String(e));
  check(origin === want, `the right pilot's game from ${want} (${origin})`);
  if (want !== u.origin) check(logs.some((l) => /split screen: Terminal Velocity's \d+ files/.test(l)) && said("P2", /files from the parent page/),
                               "its game sent over from the page");
}
// (offline: run with LOBBY_URL a server that is not there -- the games must not need it)
check(process.env.OFFLINE ? said("P1", /room TV-SPLIT of the two games/) && said("P2", /room TV-SPLIT of the two games/)
                         : said("P1", /lobby: joined room/) && said("P2", /lobby: joined room/),
      process.env.OFFLINE ? "offline: the two games' own room" : "online: both in the lobby's room");
// (a level's first seconds are the game's -- its GET READY: the ship flies itself -- and a game that joined the other's
// level is placed with it: steering is the pilots' some seconds in)
{
  const at = (who) => { const l = logs.filter((x) => x.startsWith(`[${who}] `) && /Terminal Velocity: [0-9.]+s: \d+ frames, flying/.test(x)).pop(); return l ? Number(l.match(/Velocity: ([0-9.]+)s/)[1]) : 0; };
  const a = [at("P1"), at("P2")], w0 = Date.now();
  gameClock = () => [at("P1"), at("P2")];
  await sleep(10000);
  console.log(`${stamp()} 10 game seconds took ${((Date.now() - w0) / 1000).toFixed(0)} s (the games' clocks went on ${(at("P1") - a[0]).toFixed(0)} and ${(at("P2") - a[1]).toFixed(0)} s)`);
}
// (2026-12-09, the user: each game at Low detail and fewer cycles, the music in the first game only, the view the right
// 512 columns of the game's 640 -- the left of the status bar off the frame -- and no chat hint or key)
check(said("P1", /low detail \(Shadows 486, Debris Off\)/) && said("P2", /low detail \(Shadows 486, Debris Off\).*no music/) && !said("P1", /no music/),
      "both games at Low detail, the music in the left game only");
check(said("P1", /narrow view \(columns 128\.\.639\) on/) && said("P2", /narrow view \(columns 128\.\.639\) on/), "both games draw the narrow view");
for (const [who, id] of [["P1", "splitA"], ["P2", "splitB"]]) {
  const f = page.frames().find((x) => new RegExp(`splitpilot=${who[1]}`).test(x.url()));
  const r = f ? await f.evaluate(() => {
    const c = document.getElementById("canvas").getBoundingClientRect();
    return { v: window.DOSBox._wc_web_tv_narrow(), narrow: document.body.classList.contains("splitnarrow"), left: c.left, right: c.right, top: c.top, bottom: c.bottom,
             w: innerWidth, h: innerHeight, cw: document.getElementById("canvas").width };
  }) : null;
  const u = r ? (r.right - r.left) / 640 : 0;
  console.log(`${stamp()} ${who}'s picture: ${JSON.stringify(r)}`);
  // (columns 128..639 fill the frame's width or height, column 128 at the shown picture's left edge)
  check(!!r && r.v === 128639 && r.narrow && Math.abs((r.left + 128 * u) - (r.w - 512 * u) / 2) < 1.5 && (Math.abs(512 * u - r.w) < 1.5 || Math.abs(r.bottom - r.top - r.h) < 1.5),
        `${who}: the frame shows columns 128..639 only, as large as they fit`);
}
{
  const m0 = logs.length;
  await page.locator("#splitView").focus().catch(() => {});
  await page.keyboard.down("Digit0"); await sleep(150); await page.keyboard.up("Digit0");
  await sleep(500);
  check(!logs.slice(m0).some((l) => /split screen: 0 down/.test(l)), "0 (the chat's key) goes to neither game");
}
// each game's heading (its every-second line: "player at x y z ang a b c")
const heading = (who) => {
  const l = logs.filter((x) => x.startsWith(`[${who}] `) && /Terminal Velocity: [0-9.]+s: \d+ frames, flying/.test(x)).pop() || "";
  const m = l.match(/ ang (-?\d+) (-?\d+) (-?\d+)/);
  return m ? Number(m[3]) : null;
};
// (where the page sent keys: its log, ?splitkeylog -- "split screen: <key> down to the left|right game")
const sentTo = (side, from) => logs.slice(from).some((l) => new RegExp(`split screen: \\S+ down to the ${side} game`).test(l));
const turn = (a, b) => { const d = Math.abs((((b - a) % 65536) + 65536) % 65536); return Math.min(d, 65536 - d) * 360 / 65536; };
await page.locator("#splitView").focus().catch(() => {});
await sleep(8000);     // (the joined game's placing, well past)
let h1 = heading("P1"), h2 = heading("P2");
let mark = logs.length;
await page.keyboard.down("KeyA");
await sleep(1500);
await page.keyboard.up("KeyA");
await sleep(2500);
let d1 = turn(h1, heading("P1")), d2 = turn(h2, heading("P2"));
// (a ship let go of a hard turn stays banked a while, and turns while it levels: settled before the next)
const settle = () => sleep(12000);
console.log(`${stamp()} A held: left game turned ${d1.toFixed(0)} degrees, right ${d2.toFixed(0)}`);
// (the other game: no key sent it -- a ship in a live level turns on its own too, hit or bounced off a hill)
check(d2 > 10 && !sentTo("left", mark), "A (the right pilot's left) turns the right game, and goes to it only");
await settle();
h1 = heading("P1"); h2 = heading("P2");
mark = logs.length;
await page.keyboard.down("ArrowLeft");
await sleep(1500);
await page.keyboard.up("ArrowLeft");
await sleep(2500);
d1 = turn(h1, heading("P1")); d2 = turn(h2, heading("P2"));
console.log(`${stamp()} the left arrow held: left game turned ${d1.toFixed(0)} degrees, right ${d2.toFixed(0)}`);
check(d1 > 10 && !sentTo("right", mark), "the left arrow turns the left game, and goes to it only");
// (let go: no key left down -- every key the page sent down came back up in the game it went to; and, settled,
// neither ship turns on: logged, a ship in a live level can turn on its own)
await settle();
h1 = heading("P1"); h2 = heading("P2");
await sleep(3000);
d1 = turn(h1, heading("P1")); d2 = turn(h2, heading("P2"));
console.log(`${stamp()} settled: the left game turned ${d1.toFixed(0)} degrees in 3 s, the right ${d2.toFixed(0)}`);
// the right pilot's pad (the second): its stick left turns the right game only
if ((process.env.P2 || "keys") === "keys") {
  await settle();
  h1 = heading("P1"); h2 = heading("P2");
  const setPads = async (x) => { for (const f of page.frames()) await f.evaluate((v) => { if (window.__pads) window.__pads[1].axes[0] = v; }, x).catch(() => {}); };
  await setPads(-1);
  await sleep(2500);
  await setPads(0);
  await sleep(2500);
  d1 = turn(h1, heading("P1")); d2 = turn(h2, heading("P2"));
  console.log(`${stamp()} the second pad's stick left: left game ${d1.toFixed(0)} degrees, right ${d2.toFixed(0)}`);
  check(d2 > 10 && said("P2", /controller: Mock Pad 1 .*split screen/) && said("P1", /controller: Mock Pad 0 .*split screen/),
      "the second controller turns the right game (pad 1 the right game's, pad 0 the left's)");
}
// fire: left Ctrl the right pilot's, Enter the left pilot's (Space the left's by default); each game's own shots, from
// its session's every-5-s line ("shots made M sent S": S its own so far)
const sent = (who) => { const l = logs.filter((x) => x.startsWith(`[${who}] `) && / sent (\d+), drawn/.test(x)).pop(); return l ? Number(l.match(/ sent (\d+), drawn/)[1]) : 0; };
for (const [key, who, other] of [["ControlLeft", "P2", "P1"], ["Enter", "P1", "P2"]]) {
  const s0 = { P1: sent("P1"), P2: sent("P2") };
  await page.keyboard.down(key); await sleep(3000); await page.keyboard.up(key); await sleep(6000);
  const got = sent(who) - s0[who], stray = sent(other) - s0[other];
  console.log(`${stamp()} ${key} held 3 s: ${who} sent ${got} shots, ${other} ${stray}`);
  check(got > 5 && stray === 0, `${key} fires the ${who === "P1" ? "left" : "right"} game only`);
}
// P: both games paused (neither turns nor flies on), P again: both go on
{
  const at = (who) => { const l = logs.filter((x) => x.startsWith(`[${who}] `) && /Terminal Velocity: [0-9.]+s: \d+ frames, flying.* player at /.test(x)).pop() || ""; return (l.match(/player at (-?\d+) (-?\d+) (-?\d+)/) || []).slice(1).join(","); };
  // (held a moment, as a hand does: the game looks at its key table once a frame)
  const pressP = async () => { await page.keyboard.down("KeyP"); await sleep(150); await page.keyboard.up("KeyP"); };
  await pressP(); await sleep(2500);
  const a1 = at("P1"), b1 = at("P2");
  await sleep(3000);
  const paused = at("P1") === a1 && at("P2") === b1;
  await pressP(); await sleep(3000);
  const going = at("P1") !== a1 && at("P2") !== b1;
  check(paused && going, `P pauses both games (${paused ? "both held" : "not both held"}) and P again lets both go on (${going ? "both moving" : "not both moving"})`);
}
// the right pilot on the mouse: its cursor right of the middle turns the right game only, the middle again stops it
if (process.env.P2 === "mouse") {
  const box = await (await page.$("#splitB")).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await settle();
  h1 = heading("P1"); h2 = heading("P2");
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 5 });
  await sleep(2500);
  d1 = turn(h1, heading("P1")); d2 = turn(h2, heading("P2"));
  console.log(`${stamp()} the cursor right of the middle: left game ${d1.toFixed(0)} degrees, right ${d2.toFixed(0)}`);
  check(d2 > 10, "the right pilot flies towards its cursor");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
  await settle();
  h2 = heading("P2"); await sleep(3000); d2 = turn(h2, heading("P2"));
  check(d2 < 8, `the cursor at the middle: the right game flies straight (${d2.toFixed(0)} degrees)`);
}
{
  const down = new Map();
  for (const l of logs) {
    const m = l.match(/split screen: (\S+) (down|up) to the (left|right) game/);
    if (m) down.set(m[1] + "@" + m[3], (down.get(m[1] + "@" + m[3]) || 0) + (m[2] === "down" ? 1 : -1));
  }
  const left = [...down].filter(([, n]) => n !== 0).map(([k]) => k);
  check(down.size > 0 && !left.length, `every key the page sent down came back up in its game${left.length ? ` (still down: ${left.join(", ")})` : ""}`);
}
await page.screenshot({ path: path.join(shotDir, "split-view.png") });
// each game's frames a second (its every-second lines: emulated seconds) over its last 20, the fewest, and how much of
// real time each game's emulator kept up with (the page's speed line, when it says one)
for (const who of ["P1", "P2"]) {
  const f = logs.filter((x) => x.startsWith(`[${who}] `) && /Terminal Velocity: [0-9.]+s: \d+ frames, flying/.test(x)).slice(-20)
    .map((x) => Number(x.match(/: (\d+) frames/)[1]));
  const avg = f.reduce((a, b) => a + b, 0) / Math.max(1, f.length);
  console.log(`${stamp()} ${who}: ${avg.toFixed(1)} frames a second over ${f.length} s, the fewest ${Math.min(...f)}`);
}
// the pictures as shown, over 15 s of wall clock, in each game's frame: a second's count, the fewest, the longest gap
for (const [who, sel] of [["P1", "#splitA"], ["P2", "#splitB"]]) {
  const fr = await (await page.$(sel)).contentFrame();
  const r = await fr.evaluate(async () => {
    const t0 = performance.now(); window.__puts.length = 0;
    await new Promise((res) => setTimeout(res, 15000));
    const p = window.__puts.slice(), secs = [];
    for (let s = 0; s < 15; s++) secs.push(p.filter((t) => t >= t0 + s * 1000 && t < t0 + (s + 1) * 1000).length);
    let gap = 0; for (let i = 1; i < p.length; i++) gap = Math.max(gap, p[i] - p[i - 1]);
    const speed = window.DOSBox && window.DOSBox._wc_web_perf ? window.DOSBox._wc_web_perf(1) : -1;
    return { avg: p.length / 15, fewest: Math.min(...secs), gap, speed };
  }).catch((e) => ({ error: String(e) }));
  console.log(`${stamp()} ${who} pictures shown: ${r.error || `${r.avg.toFixed(1)} a second, the fewest in a second ${r.fewest}, the longest gap ${r.gap.toFixed(0)} ms, emulator at ${Math.round(100 * r.speed)}% of real time`}`);
}
check(!logs.some((l) => /PAGE ERROR|Aborted|RuntimeError/.test(l)), "no page errors");
if (process.env.SECOND && !process.env.OFFLINE) {
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p2 = await ctx2.newPage();
  const logs2 = [];
  p2.on("console", (m) => { const t = m.text(); logs2.push(t); if (/quick: |flies level|could not|Aborted|RuntimeError/.test(t)) console.log(`${stamp()} [third] ${t.slice(0, 200)}`); });
  const u2 = new URL(pageUrl);
  u2.searchParams.set("server", lobbyUrl);
  u2.searchParams.set("env.WCNET_LOG", "2");
  if (process.env.HALL) u2.searchParams.set("hall", process.env.HALL);
  await p2.goto(u2.toString());
  await p2.waitForFunction(() => !document.getElementById("qPlay").disabled, null, { timeout: 90000 }).catch(() => {});
  await p2.fill("#qCallsign", "Solo");
  await p2.click("#qPlay");
  check(await until(() => logs2.some((l) => /Duo flies level/.test(l)) && logs2.some((l) => /Duo 2 flies level/.test(l)), 120000),
        "a third page joins the pair's room and hears both pilots");
  check(await until(() => said("P1", /Solo flies level/) && said("P2", /Solo flies level/), 240000), "and both games hear it");
}
await browser.close();
if (process.env.LOGFILE) (await import("node:fs")).writeFileSync(process.env.LOGFILE, logs.join("\n"));     // (every line the page said)
console.log(failed ? `TV SPLIT FAILED (${failed})` : "TV SPLIT OK");
process.exit(failed ? 1 : 0);
