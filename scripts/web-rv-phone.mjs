// RetroVega on a phone, emulated: a Pixel 7's screen and touch, and no Pointer Lock (phones have none), every input
// a tap.  From fireflyk64.github.io/dosbox/?retrovega (or any page URL): one player, Join, Fly, then the base by taps alone: the
// welcome, the bunk menu (its close box; a bunk, SAVE, SAVE: "Bunk 1"; another, SAVE, the Keys button and a name
// typed as a phone's keyboard types (input events, no key codes), Enter; the Esc button; a tap outside), the quarters'
// door, the lounge's hatch, the bar's door to the briefing, the deck, and the Fire button (retrovega/web/touch.js).  A
// screenshot of each step (SHOT_DIR/phone-NN-name.png) and the engine's log.
//   PLAYWRIGHT_DIR=... SHOT_DIR=... node scripts/web-rv-phone.mjs PAGE_URL
// LOCK=1 keeps Pointer Lock (a desktop browser's touch screen); NOFS=1 takes the Fullscreen API away (an iPhone, which
// has it for videos only: the touch controls are then a row under the picture).  Prints "PHONE OK" when every step showed.
// FLIGHT=1 also launches and checks the dedicated stick, two-finger firing, neutral release and autopilot button.
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const [pageUrl] = process.argv.slice(2);
if (!pageUrl) { console.error("usage: node web-rv-phone.mjs PAGE_URL"); process.exit(2); }
const require = createRequire(path.join(process.env.PLAYWRIGHT_DIR || process.cwd(), "package.json"));
const { chromium, devices } = require("playwright");
const shotDir = process.env.SHOT_DIR || ".";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || "/usr/bin/google-chrome",
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
let fails = 0;
const ok = (c, what) => { console.log((c ? "ok   " : "FAIL ") + what); if (!c) fails++; return c; };
const logs = [];
let rvlogNow = async () => "";
try {
  const context = await browser.newContext({ ...devices["Pixel 7"] });
  if (!process.env.LOCK)
    await context.addInitScript(() => { Element.prototype.requestPointerLock = undefined; });
  if (process.env.NOFS)
    await context.addInitScript(() => { Element.prototype.requestFullscreen = undefined; Element.prototype.webkitRequestFullscreen = undefined; });
  const page = await context.newPage();
  page.on("console", (m) => logs.push(m.text()));
  page.on("pageerror", (e) => logs.push("PAGE ERROR: " + e.message));
  let n = 0;
  const shot = async (name, full) => {
    const file = path.join(shotDir, `phone-${String(++n).padStart(2, "0")}-${name}.png`);
    if (full) await page.screenshot({ path: file });
    else await page.locator("#canvas").screenshot({ path: file });
  };
  // (/verbose: this reads the music's cues and the hooks' stubs, RV.EXE keeps them to itself otherwise; /rv's native build has them on)
  const opened = new URL(pageUrl);
  if (opened.searchParams.has("retrovega")) opened.searchParams.set("cmd", "rv /noquit /verbose");
  await page.goto(opened.toString());
  await page.waitForFunction(() => document.getElementById("sourceStatus") && document.getElementById("sourceStatus").dataset.state === "ready",
    null, { timeout: 90000 });
  ok(/[?&]retrovega/.test(page.url()), `the page offers RetroVega (${page.url()})`);
  await shot("page", true);
  ok((await page.locator("#seats").inputValue()) === "1", "a phone's room is a room of one to begin with");
  await page.locator("#seats").fill("1");
  await page.locator("#join").tap();
  await page.waitForFunction(() => !document.getElementById("lobby").hidden && !document.getElementById("fly").disabled, null, { timeout: 30000 });
  await page.locator("#fly").tap();
  const rvlog = () => page.evaluate(() => {
    try { return new TextDecoder().decode(window.DOSBox.FS.readFile("/game/RVLOG.TXT")); } catch (e) { return ""; }
  });
  rvlogNow = rvlog;
  const waitLog = async (re, ms) => {
    const until = Date.now() + ms;
    for (;;) { const t = await rvlog(); if (re.test(t) || Date.now() > until) return t; await sleep(500); }
  };
  let t = await waitLog(/input: mouse/, 120000);
  ok(/rvHello: DS is ready/.test(t), "the game started");
  await sleep(5000);
  await page.locator("#canvas").scrollIntoViewIfNeeded();
  // the picture inside the canvas: 640 x 400 shown at 1.6, letterboxed (a phone held upright has a tall canvas);
  // measured at each tap: the screenshots and the touch buttons scroll the page (measured once, a tap after the first
  // screenshot fell rows lower in the game: the bunk menu's close box was its bunk 2, and every later step was off)
  const picture = () => page.$eval("#canvas", (c) => {
    const b = c.getBoundingClientRect(), pw = Math.min(b.width, b.height * 1.6), ph = pw / 1.6;
    const vv = window.visualViewport || { offsetLeft: 0, offsetTop: 0 };
    return { x: b.x + (b.width - pw) / 2, y: b.y + (b.height - ph) / 2, w: pw, h: ph, vx: vv.offsetLeft, vy: vv.offsetTop };
  });
  const tap = async (gx, gy) => {     // a game pixel (640 x 400) as a tap on the page
    let pic = await picture();
    if (pic.y < 0 || pic.y + pic.h > page.viewportSize().height) {
      await page.locator("#canvas").scrollIntoViewIfNeeded();
      pic = await picture();
    }
    if (process.env.VVLOG) console.log(`tap ${gx},${gy}: picture at ${Math.round(pic.x)},${Math.round(pic.y)}, visual viewport offset ${pic.vx},${pic.vy}`);
    // (a touch is placed in the visual viewport, the picture measured in the layout one: a phone's visual viewport can
    // sit lower, here 35 px once the page had scrolled to the picture, and every tap fell that much lower in the game)
    await page.touchscreen.tap(pic.x - pic.vx + gx * pic.w / 640, pic.y - pic.vy + gy * pic.h / 400);
    await sleep(900);
  };
  await shot("welcome");
  await tap(320, 200);                // (the welcome message closes on a tap)
  await shot("quarters");
  await tap(118, 213);                // the bunk
  await shot("bunk-menu");
  await tap(532, 56);                 // its close box
  await shot("bunk-closed");
  await tap(118, 213);
  await tap(300, 92);                 // bunk 1
  await tap(125, 323);                // SAVE (S)
  await shot("bunk-name");
  await tap(125, 323);                // SAVE (Enter): no name typed, so "Bunk 1"
  t = await waitLog(/saved bunk 1 'Bunk 1'/, 5000);
  ok(/saved bunk 1 'Bunk 1'/.test(t), "saved to bunk 1 by taps alone");
  await shot("bunk-saved");
  ok(await page.isVisible("#touchKeys"), "the touch controls show");
  await shot("controls", true);
  await tap(300, 118);                // bunk 2
  await tap(125, 323);                // SAVE (S): the name
  await page.locator("#touchKeys").tap();
  await sleep(500);
  ok(await page.evaluate(() => document.activeElement && document.activeElement.id === "touchType"), "Keys: the keyboard's field has the focus");
  await page.keyboard.insertText("Cal Brody");   // (as a phone's keyboard: input events, no key codes)
  await sleep(1500);
  await shot("bunk-typing");
  await page.keyboard.press("Enter");
  t = await waitLog(/saved bunk 2 'Cal Brody'/, 6000);
  ok(/saved bunk 2 'Cal Brody'/.test(t), "typed a name with the Keys button: bunk 2 'Cal Brody'");
  await page.locator("#touchKeys").tap();        // (the keyboard away)
  await shot("bunk-typed");
  // (in full screen every button its own place: none on another, 2026-11-03: Target, Comm and Missile had piled up on Esc)
  const boxes = await page.evaluate(() => ["touchKeys", "touchEsc", "touchTgt", "touchComm", "touchMissile", "touchFire"]
    .map((id) => { const b = document.getElementById(id).getBoundingClientRect(); return { id, x0: b.left, y0: b.top, x1: b.right, y1: b.bottom }; }));
  const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const piled = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => overlap(a, b)).map((b) => a.id + "/" + b.id));
  ok(piled.length === 0, "the touch buttons lie apart" + (piled.length ? ": " + piled.join(", ") : ""));
  await page.locator("#touchEsc").tap();         // Esc: back to the list
  await sleep(800);
  await tap(600, 380);                // outside the panel: closed
  await shot("bunk-out");
  // (each room is known by its music's cue in the log: the roomEntered stub logs only its first call)
  await tap(593, 200);                // the quarters' door
  t = await waitLog(/cue \d+ \(LOUNGE\.MID\)/, 8000);
  ok(/LOUNGE\.MID/.test(t), "the quarters' door: the lounge");
  await sleep(1500);
  await shot("lounge");
  await tap(429, 140);                // the lounge's hatch (its top: a pilot sits over the rest)
  t = await waitLog(/cue \d+ \(BAR2?\.MID\)/, 8000);     // (Off-Watch or Dog Watch: game.c family_cue)
  ok(/BAR2?\.MID/.test(t), "the lounge's hatch: the bar");
  await sleep(1500);
  await shot("bar");
  await tap(605, 113);                // the bar's door: the briefing
  t = await waitLog(/briefingStarted/, 8000);
  ok(/briefingStarted/.test(t), "the bar's door: the briefing");
  await sleep(3000);
  await shot("briefing");
  t = await waitLog(/cue \d+ \(LAUNCH2?\.MID\)/, 150000);   // (the briefing runs its course; either launch song)
  ok(/LAUNCH2?\.MID/.test(t), "after the briefing: the deck");
  await sleep(2500);
  await shot("deck");
  // Fire: Space held while the button is (the emulator's key queue, watched)
  await page.evaluate(() => {
    const M = window.DOSBox, f = M._wc_web_key;
    window.__keys = [];
    M._wc_web_key = (k, d) => { window.__keys.push([k, d]); return f(k, d); };
  });
  await page.locator("#touchFire").tap();
  await sleep(500);
  const keys = await page.evaluate(() => window.__keys);
  ok(keys.length === 2 && keys[0][1] === 1 && keys[1][1] === 0 && keys[0][0] === keys[1][0], `Fire: a key down and up (${JSON.stringify(keys)})`);
  if (process.env.FLIGHT) {
    // (the briefing's last line holds until a click, "Click to go on" (the user, 2026-11-05: "Hold at the last line"):
    // a tap there is the deck, Kit and the ship; the ship's tap launches)
    await tap(320, 200);
    await sleep(3000);
    await shot("deck-view", true);
    await tap(478, 176);
    t = await waitLog(/flight: \S+, \d+ ships/, 180000);
    ok(/flight: \S+, \d+ ships/.test(t), "launched into flight");
    await page.waitForFunction(() => !document.getElementById("touchMovement").hidden);
    await page.locator("#touchFire").scrollIntoViewIfNeeded();
    const pad = await page.locator("#touchStick").boundingBox(), fire = await page.locator("#touchFire").boundingBox();
    let left = { x: pad.x + pad.width * .8, y: pad.y + pad.height / 2, id: 1 };
    const right = { x: fire.x + fire.width / 2, y: fire.y + fire.height / 2, id: 2 };
    const cdp = await context.newCDPSession(page);
    const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    const turn = () => page.evaluate(() => [window.DOSBox._wc_web_steer(4, 0), window.DOSBox._wc_web_steer(4, 1)]);
    await page.evaluate(() => { window.__keys.length = 0; });
    await touch("touchStart", [left]);
    await sleep(600);
    ok((await turn())[0] > 0, "the left pad turns right in the game");
    ok((await page.evaluate(() => window.__keys)).length === 0, "steering does not press Fire");
    await touch("touchStart", [left, right]);
    left = { ...left, x: pad.x + pad.width * .2 };
    await touch("touchMove", [left, right]);
    await sleep(600);
    ok((await turn())[0] < 0 && await page.locator("#touchFire").evaluate((b) => b.classList.contains("on")),
      "the pilot turns left while the second finger fires");
    await shot("flight-controls", true);
    await touch("touchEnd", [right]);
    await touch("touchEnd", []);
    await sleep(600);
    const centred = await turn(), fired = await page.evaluate(() => window.__keys);
    ok(centred[0] === 0 && centred[1] === 0, "releasing the stick centres the game's steering");
    ok(fired.length === 2 && fired[0][1] === 1 && fired[1][1] === 0, "the trigger releases independently");
    await page.evaluate(() => { window.__keys.length = 0; });
    await page.locator("#touchAuto").tap();
    ok((await page.evaluate(() => window.__keys)).length === 2, "Auto sends a key press to the game");
  }
} finally {
  // (the game's log too when a step gave up: what it made of the taps)
  try { fs.writeFileSync(path.join(shotDir, "phone-RVLOG.TXT"), await rvlogNow()); } catch (e) { /* no page */ }
  fs.writeFileSync(path.join(shotDir, "phone-console.log"), logs.join("\n") + "\n");
  await browser.close();
}
console.log(fails ? `PHONE: ${fails} failed` : "PHONE OK");
process.exit(fails ? 1 : 0);
