// The optional games (DOOM, Wolfenstein 3-D: docs/optional-games.md) on the page as it is built, and turned on:
//   - the default page: neither game named anywhere in it (the Game menu, the row of games, the page's text), its
//     ?game=doom link picks nothing, DOOM's shareware dropped is not a game it knows, DOOM-4821 is no room code
//   - a page of a site that names both in site.js (answered here: scripts/web-optional-on.mjs): both in the menu and
//     the row, greyed (no archive under demos/: the player's own files); with the archive there, DOOM is free and
//     picking it fetches it; the "Free games" note names both
// Each check printed with OK or FAIL; ends "OPTIONAL OK".
//
//   node scripts/web-optional.mjs PAGE_URL [LOBBY_URL]
//   env: PLAYWRIGHT_DIR, CHROME, DOOM_ZIP (doom19s.zip: default ~/dev/doom-dl/doom19s.zip; without it the two checks
//        that need it are skipped)
import { createRequire } from "node:module";
import { optionalGamesOn } from "./web-optional-on.mjs";
import path from "node:path";
import fs from "node:fs";

const [pageUrl, lobbyUrl] = process.argv.slice(2);
if (!pageUrl) {
  console.error("usage: node web-optional.mjs PAGE_URL [LOBBY_URL]");
  process.exit(2);
}
const require = createRequire(path.join(process.env.PLAYWRIGHT_DIR || process.cwd(), "package.json"));
const { chromium } = require("playwright");
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const t0 = Date.now();
const stamp = () => ((Date.now() - t0) / 1000).toFixed(1);
let failed = 0;
const check = (ok, what) => { console.log(`${stamp()} ${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
let zip = process.env.DOOM_ZIP || path.join(process.env.HOME || "", "dev/doom-dl/doom19s.zip");
if (!fs.existsSync(zip)) zip = null;

async function open(who, on, archive, params = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => check(false, `[${who}] page error: ${e.message}`));
  if (on) await optionalGamesOn(page, archive);
  const u = new URL(pageUrl);
  if (lobbyUrl) u.searchParams.set("server", lobbyUrl);
  u.searchParams.set("hall", "OPTIONAL-" + process.pid);    // (a lobby of the test's own)
  u.searchParams.set("advertise", "off");
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  await page.goto(u.toString());
  await page.waitForFunction(() => document.querySelectorAll("#program option").length > 0, null, { timeout: 60000 }).catch(() => {});
  return page;
}
const menu = (page) => page.$$eval("#program option", (os) => os.map((o) => ({ id: o.value, title: o.textContent, off: o.disabled, group: o.parentElement.label || "" })));
const NAMES = /doom|wolfenstein/i;

// -- the page as it is built
{
  const page = await open("default", false, null);
  const m = await menu(page);
  check(m.length > 3 && !m.some((o) => o.id === "doom" || o.id === "wolf" || NAMES.test(o.title)), `the Game menu has neither (${m.length} games)`);
  check(!NAMES.test(await page.$eval("#gameList", (el) => el.textContent)), "the row of games has neither");
  const text = await page.evaluate(() => document.body.textContent + " " + Array.from(document.querySelectorAll("[title]")).map((e) => e.title).join(" "));
  const hit = /(.{0,30})(doom(?!sday)|wolfenstein)(.{0,30})/i.exec(text);    // (Doomsday is a Wing Commander pilot)
  check(!hit, `the page's text and tooltips name neither${hit ? `: "${hit[0]}"` : ""}`);
  check(!(await page.$("#extraGames")), "no note of them under Free games");
  await page.close();
  const linked = await open("default link", false, null, { game: "doom" });
  check(await linked.inputValue("#program") !== "doom", `?game=doom picks nothing of the kind (${await linked.inputValue("#program")})`);
  if (zip) {
    await linked.setInputFiles("#gamefile", zip);
    await linked.waitForFunction(() => ["error", "ready"].includes(document.getElementById("sourceStatus").dataset.state)
      && !/Reading|Unpacking/.test(document.getElementById("sourceStatus").textContent), null, { timeout: 60000 }).catch(() => {});
    const st = await linked.$eval("#sourceStatus", (el) => el.dataset.state + ": " + el.textContent);
    check(await linked.inputValue("#program") !== "doom" && !/^ready.*DOOM/i.test(st), `DOOM's shareware dropped is not a game it knows (${st.slice(0, 90)})`);
  }
  const tags = await linked.evaluate(async () => {
    const f = await import(new URL("chatfilter.js", document.baseURI).href);
    return { tags: f.GAME_TAGS, doom: f.roomTag("DOOM-4821"), tv: f.roomTag("TV-4821") };
  });
  check(!tags.tags.includes("DOOM") && !tags.tags.includes("WOLF") && tags.doom !== "DOOM" && tags.tv === "TV", `DOOM-4821 is no room code (its tag: ${JSON.stringify(tags.doom)})`);
  await linked.close();
}

// -- a site that names both, no archives under demos/
{
  const page = await open("on", true, null);
  const m = await menu(page);
  const doom = m.find((o) => o.id === "doom"), wolf = m.find((o) => o.id === "wolf");
  check(!!doom && !!wolf && doom.title === "DOOM" && wolf.title === "Wolfenstein 3-D", "turned on: both in the Game menu");
  const row = await page.$eval("#gameList", (el) => el.textContent);
  check(/DOOM/.test(row) && /Wolfenstein/.test(row), "turned on: both in the row of games");
  check(/DOOM/.test(await page.$eval("#extraGames", (el) => el.textContent).catch(() => "")), "turned on: the note under Free games");
  const tags = await page.evaluate(async () => (await import(new URL("chatfilter.js", document.baseURI).href)).roomTag("DOOM-4821"));
  check(tags === "DOOM", "turned on: DOOM-4821 is a DOOM room's code");
  await page.close();
}

// -- ... and with DOOM's archive there: picked, fetched, the game's
if (zip) {
  const page = await open("on, archive", true, zip);
  await page.selectOption("#program", "doom");
  const ok = await page.waitForFunction(() => document.getElementById("sourceStatus").dataset.state === "ready"
    && document.getElementById("program").value === "doom", null, { timeout: 120000 }).then(() => true, () => false);
  check(ok, `turned on, the archive under demos/: DOOM picked in the menu is fetched (${(await page.$eval("#sourceStatus", (el) => el.textContent)).slice(0, 80)})`);
  await page.close();
}

await browser.close();
console.log(failed ? `OPTIONAL FAILED (${failed})` : "OPTIONAL OK");
process.exit(failed ? 1 : 0);
