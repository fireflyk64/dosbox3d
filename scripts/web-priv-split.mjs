// Privateer split screen on /dosbox?split (web/wc.js openWcSplitView): two games side by side, each a frame of the
// page, offline (the two frames' own room).  MODE=open (Privateer's open room: each pilot its own ship, both load SAVE
// and launch) or MODE=crew (its crewed program: the left pilot loads SAVE -- a ship with a turret -- and flies, the
// right pilot registers a new pilot and launches into the turret, as scripts/web-priv-crew.mjs's guest).  The page
// keeps the installer (GAME_FILE) and the saved game; Split screen pressed; both games fly; the keyboard shared out
// (A to the left game, J to the right as the keypad's 7, right Alt + O to the right game as Alt+O); then SECONDS of
// flight against the wall clock: each game's emulated time against real time (the game draws at most 28.6 frames a
// second of its own time), and the left game alone after the right frame is emptied.  Ends "PRIV SPLIT OK".
//
//   GAME_FILE=<Privateer's GOG installer> SAVE=OXFORD01.SAV node web-priv-split.mjs PAGE_URL [seconds]
//   env: SPLITSITE, PLAYWRIGHT_DIR, CHROME, MODE (open | crew), SHOT_DIR, THROTTLE, FIRE (1: both hold their guns in flight),
//        PEACE (1, the crew's default: the nav's ships put away)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const [pageUrl, secondsArg] = process.argv.slice(2);
const gameFile = process.env.GAME_FILE, saveFile = process.env.SAVE;
if (!pageUrl || !gameFile || !saveFile) { console.error("usage: GAME_FILE=... SAVE=... node web-priv-split.mjs PAGE_URL [seconds]"); process.exit(2); }
const SECONDS = Number(secondsArg || 30);
const MODE = process.env.MODE === "crew" ? "crew" : "open";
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

const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
const page = await ctx.newPage();
const logs = [];
page.on("console", (m) => { const t = m.text(); logs.push(t); if (process.env.VERBOSE || /crew: (we are|aboard)|reports error|PRCD\.EXE (loaded|ended)|split screen/.test(t)) console.log(`  ${stamp()} ${t.slice(0, 200)}`); });
page.on("pageerror", (e) => console.log(`${stamp()} PAGE ERROR: ${e.message}`));
if (Number(process.env.THROTTLE || 1) > 1) await (await ctx.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.THROTTLE) });
// (the saved game, in the page's storage: a frame of the same site sees it, one of another site is given it)
const saveName = path.basename(saveFile).toUpperCase();
await page.addInitScript(([n, b64]) => { if (window.top !== window) return; try { localStorage.setItem(`wcsave:priv:${n}`, JSON.stringify({ when: Date.now(), b64 })); } catch (e) { /* full */ } },
  [saveName, fs.readFileSync(saveFile).toString("base64")]);

// the key scripts (web-priv-crew.mjs's): the title's LOAD, the save, LOAD, the pad's ship at 50 s; a new pilot and the
// pad at 90 s (the crew's gunner)
const fire = process.env.FIRE === "1" ? ",70:+space" : "";
// (the crew's: the nav's ships put away every 5 s -- web-priv-crew.mjs's way -- so the measure is of a flight, not of
// a death and the title screen; PEACE=0 leaves them)
let peace = "";
if ((process.env.PEACE ?? (process.env.MODE === "crew" ? "1" : "0")) === "1") for (let t = 58; t < 600; t += 5) peace += `,${t}:!privpeace`;
const loads = "4:esc,7:!mouse=0.38:0.94,7.5:!button=0:1,7.8:!button=0:0,10:!mouse=0.31:0.405,10.5:!button=0:1,10.8:!button=0:0,12:!mouse=0.31:0.345,12.5:!button=0:1,12.8:!button=0:0,"
  + "15:!mouse=0.85:0.345,15.5:!button=0:1,15.8:!button=0:0,50:!mouse=0.60:0.72,50.5:!button=0:1,50.8:!button=0:0,57:backspace" + fire + peace;
const gunner = "4:esc,8:!mouse=0.14:0.94,8.3:!button=0:1,8.6:!button=0:0,10:j,10.3:o,10.6:e,11:enter,11.5:a,11.8:c,12.1:e,12.5:enter,89:!mouse=0.45:0.6,90:!button=0:1,90.3:!button=0:0";
const u = new URL(pageUrl);
for (const [k, v] of Object.entries({ split: "", lobby: "off", server: "http://127.0.0.1:1", splitkeylog: "1", callsign: "PILOT",
  "env.WCNET_KEYSCRIPT_FROM": "boot", "env.WCNET_LOG": "2", "p1.env.WCNET_KEYSCRIPT": loads, "p2.env.WCNET_KEYSCRIPT": MODE === "crew" ? gunner : loads })) u.searchParams.set(k, v);
// (SPLITSITE: the right pilot's frame from another site -- its own process -- e.g. http://127.0.0.1:PORT/dosbox/ for a page
// served as localhost)
if (process.env.SPLITSITE) u.searchParams.set("splitsite", process.env.SPLITSITE);
await page.goto(u.toString());
await page.setInputFiles("#gamefile", gameFile);
const kept = await (async () => { const end = Date.now() + 600000; while (Date.now() < end) { if (logs.some((l) => /kept .* in this browser/.test(l))) return true; await sleep(500); } return false; })();
check(kept, "the game loaded on the page and kept in the browser");
await page.selectOption("#program", MODE === "crew" ? "privcrew" : "priv");
await page.waitForFunction(() => !document.getElementById("flySplit").hidden, null, { timeout: 60000 }).catch(() => {});
check(await page.evaluate(() => !document.getElementById("flySplit").hidden), `Split screen offered for ${MODE === "crew" ? "the crewed ship" : "Privateer"}`);
await page.click("#flySplit");
const frameOf = (n) => page.frames().find((f) => f.url().includes(`splitpilot=${n}`));
const flying = async (f) => { try { return await f.evaluate(() => !!(window.DOSBox && window.DOSBox._wc_web_in_flight && window.DOSBox._wc_web_in_flight() === 1)); } catch (e) { return false; } };
let A = null, B = null;
const flew = await (async () => {
  const end = Date.now() + 900000;
  while (Date.now() < end) {
    A = frameOf(1); B = frameOf(2);
    if (A && B && await flying(A) && await flying(B)) return true;
    await sleep(1000);
  }
  return false;
})();
check(flew, "both games in flight");
if (MODE === "crew") check(logs.some((l) => /crew: aboard the pilot's ship .*in our turret/.test(l)), "the right game is aboard the left pilot's ship, in its turret");
if (!flew) {
  await page.screenshot({ path: path.join(shotDir, "priv-split-fail.png") });
  await browser.close();
  console.log("PRIV SPLIT FAILED");
  process.exit(1);
}
await sleep(6000);
for (const f of [A, B]) {
  await f.evaluate(async () => {
    const { KEY } = await import("./gamepad.js");
    window.__keyName = Object.fromEntries(Object.entries(KEY).map(([k, v]) => [v, k]));
    const M = window.DOSBox, o = M._wc_web_key;
    window.__keys = [];
    M._wc_web_key = (k, p) => { window.__keys.push(`${window.__keyName[k] || k}${p ? "+" : "-"}`); return o.call(M, k, p); };
  });
}
const keysOf = (f) => f.evaluate(() => window.__keys.splice(0));
await page.focus("#splitView");
const press = async (k, ms = 300) => { await page.keyboard.down(k); await sleep(ms); await page.keyboard.up(k); await sleep(200); };
await press("a");
let ka = await keysOf(A), kb = await keysOf(B);
check(ka.join() === "left+,left-" && kb.length === 0, `A: the left game's left arrow alone (left ${ka.join(" ")}; right ${kb.join(" ")})`);
await press("j");
ka = await keysOf(A); kb = await keysOf(B);
check(kb.join() === "kp7+,kp7-" && ka.length === 0, `J: the right game's roll left, the keypad's 7 (left ${ka.join(" ")}; right ${kb.join(" ")})`);
const sizes = await Promise.all([A, B].map((f) => f.evaluate(() => { const c = document.getElementById("canvas"); return `${c.width}x${c.height}`; })));
check(sizes.every((s) => s === "640x400"), `each picture 640 x 400 (${sizes.join(", ")})`);
await page.screenshot({ path: path.join(shotDir, `priv-split-${MODE}.png`) });

async function measure(list, seconds) {
  for (const [, f] of list) await f.evaluate(() => { const M = window.DOSBox; clearInterval(window.__wallTimer); window.__wall = []; window.__wallTimer = setInterval(() => window.__wall.push([performance.now(), M._wc_web_emulated_ms(), M._wc_web_in_flight()]), 100); });
  console.log(`${stamp()} counting ${seconds} s (${list.map(([n]) => n).join(" and ")})`);
  await sleep(seconds * 1000 + 1500);
  const out = {};
  for (const [n, f] of list) {
    const w = await f.evaluate(() => window.__wall);
    const per = [];
    for (let i = 0; i + 10 < w.length; i += 10) per.push((w[i + 10][1] - w[i][1]) / (w[i + 10][0] - w[i][0]));
    const speed = (w[w.length - 1][1] - w[0][1]) / (w[w.length - 1][0] - w[0][0]);
    const flying = w.filter((x) => x[2]).length / w.length;
    console.log(`${stamp()} ${n} game: emulated time ${(speed * 100).toFixed(0)}% of real (slowest second ${(Math.min(...per) * 100).toFixed(0)}%), in flight ${(flying * 100).toFixed(0)}% of the time; ~${Math.min(28.6, 28.6 * speed).toFixed(1)} frames a second`);
    out[n] = { speed, slowest: Math.min(...per) };
  }
  return out;
}
const split = await measure([["left", A], ["right", B]], SECONDS);
await page.screenshot({ path: path.join(shotDir, `priv-split-${MODE}-end.png`) });
// (right Alt + O, after the measure: it leaves the right game on its options screen)
await page.keyboard.down("AltRight"); await page.keyboard.down("o"); await sleep(200); await page.keyboard.up("o"); await page.keyboard.up("AltRight"); await sleep(300);
ka = await keysOf(A); kb = await keysOf(B);
check(kb.join() === "leftalt+,o+,o-,leftalt-" && ka.length === 0, `right Alt + O: Alt+O to the right game (left ${ka.join(" ")}; right ${kb.join(" ")})`);
await sleep(1500);
await press("Backspace");
kb = await keysOf(B);
check(kb.join() === "esc+,esc-", `Backspace: the right game's Esc (right ${kb.join(" ")})`);
await page.screenshot({ path: path.join(shotDir, `priv-split-${MODE}-options.png`) });
await page.evaluate(() => { document.getElementById("splitB").src = "about:blank"; });
await sleep(3000);
const alone = await measure([["left (alone)", A]], Math.max(10, Math.round(SECONDS / 2)));
console.log(`${stamp()} split against alone: ${(split.left.speed * 100).toFixed(0)}% against ${(alone["left (alone)"].speed * 100).toFixed(0)}% of real time`);
const errs = logs.filter((l) => /reports error|PRCD\.EXE ended/.test(l));
check(errs.length === 0, `no error of the game's (${errs.slice(0, 2).join(" | ").slice(0, 160)})`);
await browser.close();
console.log(failed ? `PRIV SPLIT FAILED (${failed})` : "PRIV SPLIT OK");
process.exit(failed ? 1 : 0);
