// Terminal Velocity split screen: the speed of one game alone against the split view's two (offline), with Chrome's
// CPU slowed RATE times (CDP Emulation.setCPUThrottlingRate): each game's frames a wall second and its emulated time
// against real time (split-screen-summary.md, "Measurements").
//
//   RATE=1|2|3 MODE=one|split node scripts/tv-split-perf.mjs http://localhost:PORT/quick/tv/ LOBBY_URL
//   (MODE=one needs a lobby server: the quick page's Play; MODE=split runs offline.  Under scripts/reap.py; an idle machine)
import { createRequire } from "node:module";
import path from "node:path";
const require = createRequire(path.join(process.env.PLAYWRIGHT_DIR, "package.json"));
const { chromium } = require("playwright");
const RATE = Number(process.env.RATE || 3), MODE = process.env.MODE || "split";
const b = await chromium.launch({ headless: true, executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const cdp = await p.context().newCDPSession(p);
const logs = []; p.on("console", (m) => logs.push([Date.now(), m.text()]));
if (MODE === "split") {
  await p.goto(process.argv[2] + "?split&server=http://127.0.0.1:1&env.WCNET_LOG=2");
  await p.waitForFunction(() => !document.getElementById("qSplit").disabled, null, { timeout: 90000 });
  await p.selectOption("#qP2", "keys");
  await p.click("#qSplitMore"); await p.click("#qSplitOffline");
} else {
  // (one game: a room of one, through the main page's own solo path -- /dosbox/?game=tv would need the files; the quick
  // page's Play needs a lobby: the split view's offline room with one frame is not possible, so ?env.WCSOLO)
  await p.goto(process.argv[2] + "?server=" + encodeURIComponent(process.argv[3]) + "&env.WCNET_LOG=2");
  await p.waitForFunction(() => !document.getElementById("qPlay").disabled, null, { timeout: 90000 });
  await p.click("#qPlay");
  await p.waitForFunction(() => !document.getElementById("qNow").hidden, null, { timeout: 60000 });
  await p.click("#qNow");
}
const flying = (tag) => logs.some(([, l]) => (tag ? l.startsWith(tag) : true) && /Terminal Velocity: [0-9.]+s: \d+ frames, flying/.test(l));
const end = Date.now() + 200000;
while (Date.now() < end && !(MODE === "split" ? flying("[P1]") && flying("[P2]") : flying(""))) await new Promise((r) => setTimeout(r, 500));
await new Promise((r) => setTimeout(r, 5000));
await cdp.send("Emulation.setCPUThrottlingRate", { rate: RATE });
const t0 = Date.now();
await new Promise((r) => setTimeout(r, 25000));
const frames = (tag) => logs.filter(([t, l]) => t > t0 + 5000 && (tag ? l.startsWith(tag) : !/^\[P/.test(l)) && /Terminal Velocity: [0-9.]+s: \d+ frames, flying/.test(l))
  .map(([t, l]) => [t, Number(l.match(/: (\d+) frames/)[1]), Number(l.match(/Terminal Velocity: ([0-9.]+)s:/)[1])]);
for (const tag of MODE === "split" ? ["[P1]", "[P2]"] : [""]) {
  const f = frames(tag);
  if (f.length < 2) { console.log(`${tag || "alone"}: no lines`); continue; }
  const wall = (f[f.length - 1][0] - f[0][0]) / 1000, emu = f[f.length - 1][2] - f[0][2];
  const fr = f.slice(1).reduce((a, x) => a + x[1], 0);
  console.log(`${MODE} CPU/${RATE} ${tag || "alone"}: ${(fr / wall).toFixed(1)} frames a wall second, emulated time ${(100 * emu / wall).toFixed(0)}% of real time`);
}
await b.close();
