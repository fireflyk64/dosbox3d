// Terminal Velocity split screen on its one-game page (/tv, scripts/make-quick-pages.py; src/cpu/wcnet_tv_split.cpp):
// one browser page, Play split screen pressed, the right pilot on "W A S D or a 2nd controller".  Two mock standard pads:
// the first flies the left pilot (the page's choice, picked up by its first button press), the second the right
// (web/wc.js tvSplitPad).  The right pilot's pad holds
// its stick left for 3 s: the right pilot turns, the left flies on straight.  Both halves drawn.  Ends "TV SPLIT OK".
//
// Play split screen is online by default (a room as Play finds or makes one, flown at once when nobody is there);
// OFFLINE=1 takes the button's arrow, "Play split screen offline" (a room of one).  SECOND=1: then a second page presses
// Play, joins the split page's room and flies with it, and must hear and draw both of its pilots.
//
//   node web-tv-split.mjs PAGE_URL LOBBY_URL [seconds]
//   env: PLAYWRIGHT_DIR, CHROME, SHOT_DIR, OFFLINE, SECOND, HALL (a lobby of the test's own: the live site)
import { createRequire } from "node:module";
import path from "node:path";

const [pageUrl, lobbyUrl, secondsArg = "60"] = process.argv.slice(2);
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
await page.addInitScript(() => {
  const mk = (i) => ({ id: `Mock Pad ${i} (STANDARD GAMEPAD)`, index: i, connected: true, mapping: "standard", timestamp: 0,
                       axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) });
  window.__pads = [mk(0), mk(1)];
  navigator.getGamepads = () => window.__pads;
});
const logs = [];
page.on("console", (m) => {
  const t = m.text();
  logs.push(t);
  if (/quick|split|about to be flown|could not|Aborted|RuntimeError|failed|controller/.test(t) && !/split: frame/.test(t)) console.log(`${stamp()} ${t.slice(0, 200)}`);
});
page.on("pageerror", (e) => { console.log(`${stamp()} PAGE ERROR: ${e.message}`); logs.push("PAGE ERROR " + e.message); });
const u = new URL(pageUrl);
u.searchParams.set("server", lobbyUrl);
u.searchParams.set("env.WCNET_LOG", "2");
if (process.env.HALL) u.searchParams.set("hall", process.env.HALL);
await page.goto(u.toString());
await page.waitForFunction(() => document.getElementById("qSplit") && !document.getElementById("qSplit").disabled, null, { timeout: 90000 }).catch(() => {});
check(!!(await page.$("#qSplit")) && !(await page.$eval("#qSplit", (b) => b.disabled)), "Play split screen is offered");
await page.selectOption("#qP2", "keys");
await page.fill("#qCallsign", "Duo");
if (process.env.OFFLINE) {
  await page.click("#qSplitMore");
  await page.click("#qSplitOffline");
} else await page.click("#qSplit");
const began = Date.now();
while (Date.now() - began < 120000 && !logs.some((l) => /split: two pilots/.test(l))) await sleep(500);
check(logs.some((l) => /split: two pilots/.test(l)), "the game is split for two pilots");
await sleep(3000);
// the place of each pilot, from the layer's every-other-second line
const places = () => {
  const l = logs.filter((x) => /split: headings/.test(x)).pop() || "";
  const m = l.match(/headings (-?\d+) (-?\d+)/);
  return m ? m.slice(1).map(Number) : null;
};
const before = places();
await page.locator("#screen").screenshot({ path: path.join(shotDir, "split-before.png") }).catch(() => {});
await page.evaluate(() => { window.__pads[1].axes[0] = -1; });
await sleep(3000);
await page.evaluate(() => { window.__pads[1].axes[0] = 0; });
await sleep(6000);
const after = places();
await page.locator("#screen").screenshot({ path: path.join(shotDir, "split-after.png") }).catch(() => {});
console.log(`${stamp()} places before ${before} after ${after}`);
if (before && after) {
  // (each pilot's heading, 0x10000 a turn: the right pilot turned, the left flew on)
  const turn = (a, b) => { const d = Math.abs(((b - a) % 65536 + 65536) % 65536); return Math.min(d, 65536 - d) * 360 / 65536; };
  const d1 = turn(before[0], after[0]), d2 = turn(before[1], after[1]);
  check(d2 > 20 && d2 > 2 * d1, `the right pilot turned on its own pad (${d2.toFixed(0)} degrees), the left flew on (${d1.toFixed(0)})`);
} else check(false, "the pilots' headings logged");
// both halves drawn: the picture's left and right halves differ and neither is blank
// (from the picture's screenshot, decoded in the page)
const png = await page.locator("canvas").first().screenshot().catch(() => null);
const halves = png ? await page.evaluate(async (b64) => {
  const img = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob());
  const g = document.createElement("canvas"); g.width = img.width; g.height = img.height;
  const x = g.getContext("2d"); x.drawImage(img, 0, 0);
  const sum = (x0) => { const d = x.getImageData(x0, 0, img.width / 2, img.height).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 16) { s += d[i] + d[i + 1] + d[i + 2]; n++; } return s / n; };
  return [sum(0), sum(img.width / 2)];
}, png.toString("base64")).catch(() => null) : null;
console.log(`${stamp()} halves' brightness ${halves}`);
check(!!halves && halves[0] > 10 && halves[1] > 10, "both halves drawn");
check(!logs.some((l) => /PAGE ERROR|Aborted|RuntimeError/.test(l)), "no page errors");
check(process.env.OFFLINE ? logs.some((l) => /split screen offline, a room of one/.test(l)) : logs.some((l) => /split screen in room/.test(l)),
      process.env.OFFLINE ? "offline: a room of one" : "online: a room others can join");
if (process.env.SECOND && !process.env.OFFLINE) {
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p2 = await ctx2.newPage();
  const logs2 = [];
  p2.on("console", (m) => { const t = m.text(); logs2.push(t); if (/quick|flies level|could not|Aborted|RuntimeError/.test(t)) console.log(`${stamp()} [second] ${t.slice(0, 200)}`); });
  p2.on("pageerror", (e) => logs2.push("PAGE ERROR " + e.message));
  await p2.goto(u.toString());
  await p2.waitForFunction(() => !document.getElementById("qPlay").disabled, null, { timeout: 90000 }).catch(() => {});
  await p2.fill("#qCallsign", "Solo");
  await p2.click("#qPlay");
  const b2 = Date.now();
  while (Date.now() - b2 < 150000 && !logs2.some((l) => /a split screen's second pilot/.test(l))) await sleep(1000);
  check(logs2.some((l) => /Duo flies level/.test(l)), "second page: the split page's first pilot flies with it");
  check(logs2.some((l) => /Duo 2 flies level .*second pilot/.test(l)), "second page: and its second pilot");
  await sleep(30000);
  // (its report of the room: each 5 s, the ships it drew so far -- two of the split page's a frame)
  const drawn = logs2.filter((l) => /seat \d+ Duo: flying/.test(l)).map((l) => Number((l.match(/drawn (\d+)/) || [0, 0])[1]));
  const frames = logs2.filter((l) => /Terminal Velocity: [0-9.]+s: \d+ frames, flying/.test(l)).slice(-5).map((l) => Number(l.match(/: (\d+) frames/)[1]));
  const per = drawn.length >= 2 ? (drawn[drawn.length - 1] - drawn[drawn.length - 2]) / Math.max(1, frames.reduce((a, b) => a + b, 0)) : 0;
  console.log(`${stamp()} second page: ships drawn a frame ${per.toFixed(2)} (drawn ${drawn.slice(-3)}, frames ${frames})`);
  check(per > 1.5, "second page draws both of the split page's ships");
  await p2.locator("canvas").first().screenshot({ path: path.join(shotDir, "split-second.png") }).catch(() => {});
  check(!logs2.some((l) => /PAGE ERROR|Aborted|RuntimeError/.test(l)), "second page: no page errors");
}
await browser.close();
console.log(failed ? `TV SPLIT FAILED (${failed})` : "TV SPLIT OK");
process.exit(failed ? 1 : 0);
