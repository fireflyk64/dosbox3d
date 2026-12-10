// The optional games (DOOM, Wolfenstein 3-D: docs/optional-games.md) turned on for one test page, the build left as
// it is: the page's request for site.js is answered here with both games named, and (with `archive`, a path) its
// request for a game's shareware under demos/ with that file, as a site that ran scripts/fetch-shareware.sh serves it.
import fs from "node:fs";
import path from "node:path";

export async function optionalGamesOn(page, archive) {
  if (process.env.SITE_AS_IS) return;   // (a site that has the games on itself: scripts/site-variant.sh)
  await page.route(/\/site\.js(\?.*)?$/, (route) => route.fulfill({ contentType: "text/javascript",
    body: 'export const EXTRA_GAMES = ["doom", "wolf"];\nexport const DEFAULT_GAME = "";\nexport const LOBBY = "";\nexport const TITLE = "";\n' }));
  if (archive) {
    await page.route(new RegExp(`/demos/${path.basename(archive).replace(/[.]/g, "\\.")}$`), (route) => route.fulfill({
      contentType: "application/zip", body: fs.readFileSync(archive) }));
  }
}
