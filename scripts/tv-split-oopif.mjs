// Terminal Velocity split screen: are the two games' frames out of process (their own renderer, their own main thread)?
// Counts the browser's "iframe" targets (out-of-process frames) with the games from this site and from another
// (?splitorigin=, approach A of split-screen-summary.md: needs the patch described there).
//
//   node scripts/tv-split-oopif.mjs http://localhost:PORT/quick/tv/     (the other site: http://127.0.0.1:8977, edit)
import { createRequire } from "node:module";
import path from "node:path";
const require = createRequire(path.join(process.env.PLAYWRIGHT_DIR, "package.json"));
const { chromium } = require("playwright");
const b = await chromium.launch({ headless: true, executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
for (const origin of ["", "http://127.0.0.1:8977"]) {
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  await p.goto(process.argv[2] + "?split&server=http://127.0.0.1:1" + (origin ? "&splitorigin=" + encodeURIComponent(origin) : ""));
  await p.waitForFunction(() => !document.getElementById("qSplit").disabled, null, { timeout: 90000 });
  await p.click("#qSplitMore"); await p.click("#qSplitOffline");
  await new Promise((r) => setTimeout(r, 4000));
  const bc = await b.newBrowserCDPSession();
  const { targetInfos } = await bc.send("Target.getTargets");
  console.log(`${origin ? "frames from another site" : "frames from the same site"}: out-of-process frames ${targetInfos.filter((t) => t.type === "iframe").length}`);
  await ctx.close();
}
await b.close();
