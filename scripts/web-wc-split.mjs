// Wing Commander split screen on /dosbox?split (web/wc.js openWcSplitView): two games side by side, each a frame of
// the page, offline (the two frames' own room).  The game is loaded on the page from GAME_FILE (a GOG installer or a
// zip; kept in the browser, where the frames find it), Split screen pressed; then: both games fly the mission (MISSION,
// default 4/0, Gimle 1: a fight at once), each at 640 x 400; the keyboard is shared out (A to the left game alone, J to
// the right alone, Esc to both, every key that went down came back up); the right game's mouse in flight (its right
// button a missile, its wheel the next gun or missile, its middle button the target) and the left game's mouse taken
// from it in flight; the right game silent; both pictures drawn.  Then SECONDS of flight counted against the wall
// clock: each game's flight frames in every wall second (the fewest and the mean) and its emulated time against real
// time.  Ends "WC SPLIT OK".
//
//   node web-wc-split.mjs PAGE_URL [seconds]       (PAGE_URL: the /dosbox/ page)
//   env: SPLITSITE, PLAYWRIGHT_DIR, CHROME, GAME_FILE, MISSION, SHOT_DIR, THROTTLE (Chrome's CPU slowed: 2 = half speed),
//        DOOR (Wing Commander II: GAME_FILE its installer, MISSION=1/0 DOOR=0.48,0.55)
import { createRequire } from "node:module";
import path from "node:path";

const [pageUrl, secondsArg] = process.argv.slice(2);
const gameFile = process.env.GAME_FILE;
if (!pageUrl || !gameFile) { console.error("usage: GAME_FILE=... node web-wc-split.mjs PAGE_URL [seconds]"); process.exit(2); }
const SECONDS = Number(secondsArg || 30);
// (DOOR=x,y: Wing Commander II's barracks door, as fractions of the mouse's range -- 0.48,0.55 the middle door of the
// first missions' rooms; scripts/web-wc2.mjs)
const door = process.env.DOOR ? process.env.DOOR.split(",").map(Number) : null;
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
page.on("console", (m) => { logs.push(m.text()); if (process.env.VERBOSE) console.log(`  ${m.text()}`); });
page.on("pageerror", (e) => console.log(`${stamp()} PAGE ERROR: ${e.message}`));
if (Number(process.env.THROTTLE || 1) > 1) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.THROTTLE) });
}
const u = new URL(pageUrl);
u.searchParams.set("split", "");
u.searchParams.set("lobby", "off");
u.searchParams.set("server", "http://127.0.0.1:1");    // (nothing of the test said to the public lobby)
u.searchParams.set("splitkeylog", "1");
u.searchParams.set("mission", process.env.MISSION || "4/0");
// (the briefing pressed through by the emulator's test aid; in space the key script flies -- no autopilot of its own)
u.searchParams.set("env.WCNET_AUTOKEYS", "1");
u.searchParams.set("env.WCNET_KEYSCRIPT", process.env.KEYSCRIPT || "600:!poke=00BA:00");
u.searchParams.set("callsign", "CHEAT");
// (SPLITSITE: the right pilot's frame from another site -- its own process -- e.g. http://127.0.0.1:PORT/dosbox/ for a page
// served as localhost)
if (process.env.SPLITSITE) u.searchParams.set("splitsite", process.env.SPLITSITE);
await page.goto(u.toString());
await page.setInputFiles("#gamefile", gameFile);
const kept = await (async () => { const end = Date.now() + 300000; while (Date.now() < end) { if (logs.some((l) => /kept .* in this browser/.test(l))) return true; await sleep(500); } return false; })();
check(kept, "the game loaded on the page and kept in the browser");
await page.waitForFunction(() => !document.getElementById("flySplit").hidden, null, { timeout: 60000 }).catch(() => {});
check(await page.evaluate(() => !document.getElementById("flySplit").hidden), "Split screen offered (?split, a computer)");
await page.click("#flySplit");
check(await page.evaluate(() => !!document.getElementById("splitView")), "the split view opened");

const frameOf = (n) => page.frames().find((f) => f.url().includes(`splitpilot=${n}`));
const flying = async (f) => { try { return await f.evaluate(() => !!(window.DOSBox && window.DOSBox._wc_web_in_flight && window.DOSBox._wc_web_in_flight() === 1)); } catch (e) { return false; } };
let A = null, B = null;
const flew = await (async () => {
  const end = Date.now() + 900000;
  for (let i = 0; Date.now() < end; i++) {
    A = frameOf(1); B = frameOf(2);
    const fa = A && await flying(A), fb = B && await flying(B);
    if (fa && fb) return true;
    // (Wing Commander II: each pilot's barracks, its "Fly mission" door clicked, Esc through the briefing -- as
    // scripts/web-wc2.mjs drives its pages)
    if (door) for (const [f, on] of [[A, fa], [B, fb]]) {
      if (!f || on) continue;
      await f.evaluate(([i, door]) => { const M = window.DOSBox; if (!M || !M._wc_web_pointer) return;
        if (i % 4 === 0) { M._wc_web_pointer(door[0], door[1]); setTimeout(() => M._wc_web_mouse_button(0, 1), 400); setTimeout(() => M._wc_web_mouse_button(0, 0), 700); }
        else M._wc_web_tap_escape(); }, [i, door]).catch(() => {});
    }
    await sleep(1000);
  }
  return false;
})();
check(flew, "both games in flight");
if (!flew) {
  for (const l of logs.filter((x) => /^\[P[12]\]|split screen/.test(x)).slice(-40)) console.log(`  ${l}`);
  await page.screenshot({ path: path.join(shotDir, "wc-split-fail.png") });
  await browser.close();
  console.log("WC SPLIT FAILED");
  process.exit(1);
}
console.log(`${stamp()} flying; settling 8 s`);
await sleep(8000);

// (each game's keys as they reach its emulator)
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
check(kb.join() === "comma+,comma-" && ka.length === 0, `J: the right game's roll left alone (left ${ka.join(" ")}; right ${kb.join(" ")})`);
await press("Enter");
ka = await keysOf(A); kb = await keysOf(B);
check(kb.join() === "enter+,enter-" && ka.length === 0, `Enter: the right game's missile (left ${ka.join(" ")}; right ${kb.join(" ")})`);
await press("f");
ka = await keysOf(A); kb = await keysOf(B);
check(ka.join() === "enter+,enter-" && kb.length === 0, `F: the left game's missile (left ${ka.join(" ")}; right ${kb.join(" ")})`);
await press("Space");
ka = await keysOf(A); kb = await keysOf(B);
check(ka.join() === "space+,space-" && kb.length === 0, `Space: the left game's guns (left ${ka.join(" ")}; right ${kb.join(" ")})`);
// (two held at once, one each, let go in the other order: each comes back up in its own game)
await page.keyboard.down("w"); await page.keyboard.down("i"); await sleep(300); await page.keyboard.up("w"); await page.keyboard.up("i"); await sleep(200);
ka = await keysOf(A); kb = await keysOf(B);
check(ka.join() === "up+,up-" && kb.join() === "equals+,equals-", `W and I held together (left ${ka.join(" ")}; right ${kb.join(" ")})`);
// (a key pressed while a frame has the focus is handed up to the page and shared out the same way)
await B.focus("canvas").catch(() => {});
await B.evaluate(() => document.getElementById("canvas").focus());
await sleep(100);
await page.keyboard.down("d"); await sleep(300); await page.keyboard.up("d"); await sleep(200);
ka = await keysOf(A); kb = await keysOf(B);
check(ka.join() === "right+,right-" && kb.length === 0, `D typed with the right frame focused: the left game's (left ${ka.join(" ")}; right ${kb.join(" ")})`);
await page.focus("#splitView");

// the right game's mouse, in flight
const rb = await B.evaluate(async () => {
  const fire = (type, init) => { const e = type === "wheel" ? new WheelEvent(type, { cancelable: true, bubbles: true, ...init }) : new MouseEvent(type, { cancelable: true, bubbles: true, ...init }); document.getElementById("canvas").dispatchEvent(e); return e.defaultPrevented; };
  const out = {};
  out.downTaken = fire("mousedown", { button: 2, buttons: 2 });
  await new Promise((r) => setTimeout(r, 300));
  fire("mouseup", { button: 2 });
  await new Promise((r) => setTimeout(r, 200));
  out.missile = window.__keys.splice(0).join();
  fire("wheel", { deltaY: -100 });
  await new Promise((r) => setTimeout(r, 300));
  fire("wheel", { deltaY: 100 });
  await new Promise((r) => setTimeout(r, 300));
  out.wheel = window.__keys.splice(0).join();
  fire("mousedown", { button: 1, buttons: 4 }); fire("mouseup", { button: 1 });
  await new Promise((r) => setTimeout(r, 300));
  out.middle = window.__keys.splice(0).join();
  return out;
});
check(rb.downTaken && rb.missile === "enter+,enter-", `right game: right button a missile (${rb.missile})`);
check(rb.wheel === "g+,g-,w+,w-", `right game: wheel up the next gun, down the next missile (${rb.wheel})`);
check(rb.middle === "t+,t-", `right game: middle button the next target (${rb.middle})`);
const la = await A.evaluate(() => { const e = new MouseEvent("mousemove", { cancelable: true, bubbles: true, movementX: 40 }); document.getElementById("canvas").dispatchEvent(e); return e.defaultPrevented; });
check(la, "left game: its mouse kept from the game in flight");
const vol = await B.evaluate(() => window.__wcGameLevel && window.__wcGameLevel());
check(vol && vol.level === 0, `right game silent (level ${vol && vol.level}, gain ${vol && vol.gain})`);
const sizes = await Promise.all([A, B].map((f) => f.evaluate(() => { const c = document.getElementById("canvas"); return `${c.width}x${c.height}`; })));
check(sizes.every((s) => s === "640x400"), `each picture 640 x 400 (${sizes.join(", ")})`);
await page.screenshot({ path: path.join(shotDir, "wc-split.png") });

// speed: each game's flight frames in every wall second, its emulated time against real time
async function measure(list, seconds) {
  for (const [, f] of list) await f.evaluate(() => { const M = window.DOSBox; clearInterval(window.__wallTimer); window.__wall = []; window.__wallTimer = setInterval(() => window.__wall.push([performance.now(), M._wc_web_perf(6), M._wc_web_emulated_ms ? M._wc_web_emulated_ms() : 0]), 100); });
  console.log(`${stamp()} counting ${seconds} s of flight (${list.map(([n]) => n).join(" and ")})`);
  await sleep(seconds * 1000 + 1500);
  const out = {};
  for (const [n, f] of list) {
    const w = await f.evaluate(() => window.__wall);
    const per = [];
    for (let i = 0, j = 0; i < w.length; i++) {
      while (j < w.length && w[j][0] - w[i][0] < 1000) j++;
      if (j >= w.length) break;
      if (i % 10 === 0) per.push(w[j][1] - w[i][1]);
    }
    const first = w[0], last = w[w.length - 1];
    const speed = first[2] && last[2] ? (last[2] - first[2]) / (last[0] - first[0]) : NaN;
    const mean = per.reduce((a, b) => a + b, 0) / Math.max(1, per.length);
    console.log(`${stamp()} ${n} game: frames a wall second fewest ${Math.min(...per)}, mean ${mean.toFixed(1)}, most ${Math.max(...per)}; emulated time ${(speed * 100).toFixed(0)}% of real`);
    out[n] = { mean, speed };
  }
  return out;
}
const split = await measure([["left", A], ["right", B]], SECONDS);
await page.screenshot({ path: path.join(shotDir, "wc-split-end.png") });
// (then the left game alone, the right frame emptied: the same machine at the same moment, for a fair measure of what
// the second game costs)
await page.evaluate(() => { document.getElementById("splitB").src = "about:blank"; });
await sleep(3000);
const alone = await measure([["left (alone)", A]], Math.max(10, Math.round(SECONDS / 2)));
const share = split.left.mean / Math.max(0.1, alone["left (alone)"].mean);
console.log(`${stamp()} split against alone: ${(share * 100).toFixed(0)}% of the frames, ${(split.left.speed * 100).toFixed(0)}% against ${(alone["left (alone)"].speed * 100).toFixed(0)}% of real time`);
for (const n of ["left", "right"]) check(split[n].mean >= 10, `${n} game flies (${split[n].mean.toFixed(1)} frames a second)`);

const stuck = logs.filter((l) => /split screen: .* down to/.test(l)).length - logs.filter((l) => /split screen: .* up to/.test(l)).length;
check(stuck === 0, `every key sent down came back up (${stuck} left down)`);
await browser.close();
console.log(failed ? `WC SPLIT FAILED (${failed})` : "WC SPLIT OK");
process.exit(failed ? 1 : 0);
