# Optional games: DOOM and Wolfenstein 3-D

The code that plays DOOM and Wolfenstein 3-D together is in this repository and in every build of the emulator, but
the page does not offer them unless a site turns them on. With them off (the default):

* they are in no menu and no list of the page, and their files are not known when dropped on it;
* their room codes (DOOM-4821, WOLF-4821) are plain words in the lobby, not rooms;
* neither game's files are in the repository or in a build (`web/demos` holds only Raptor's and Terminal Velocity's
  shareware).

Our own site keeps them off: its games are space and flight games, and these two are not its theme. Anybody else is
welcome to have them.

## Turning them on, on a site of your own

1. In `web/site.js`, name the games you want:

       export const EXTRA_GAMES = ["doom", "wolf"];

2. For the page to offer their shareware under "Free: fetched when picked" in its Game menu:

       scripts/fetch-shareware.sh          # both; or: scripts/fetch-shareware.sh doom

   It fetches the publishers' archives (doom19s.zip, id Software's DOOM 1.9 shareware; 1wolf14.zip, Apogee's release
   of Wolfenstein 3-D 1.4), checks each by its SHA-256 and puts it into `web/demos`. Both are redistributed unchanged
   and free of charge, as their own texts ask (Wolfenstein's VENDOR.DOC: any description names Apogee). Skip this
   step and the games are listed under "Your own files": a player drops a zip of the game's folder (or GOG's
   Wolfenstein 3-D installer) on the page.

   Three more lines of `web/site.js`, if the site is about these games: `DEFAULT_GAME = "doom"` (a plain visit starts
   with it, fetched at once), `LOBBY = "DOOM-LOBBY"` (a public lobby of the site's own on the lobby server, in
   place of the one every site shares) and `TITLE = "DOOM"` (the page's heading in place of Wing Commander).
   `scripts/site-variant.sh` makes such a site's folder from a built page without editing `web/site.js`.

3. Build and publish as usual: `scripts/build-web.sh` copies `web/site.js` and `web/demos/*.zip` into `web/dist`.
   Nothing of the emulator changes: the same `dosbox.wasm` serves a site with them and a site without.

The games then have everything the others have: a line in the Game menu and a button in the row of games beside it,
`?game=doom` and `?game=wolf` links, rooms offered in the lobby, the host's mission menu (skill and level), a
controller's buttons. A note with the archives' links is added to the page's "Free games" box.

A site with them on and a site without can share a lobby server: the site without shows the others' DOOM and WOLF
room codes as words.

## Adding another optional game

Give its registry entry (`web/gamefiles.js`) `optional: true`, its room tag a line in `OPTIONAL_TAGS`
(`web/chatfilter.js`), and name it in `web/site.js`'s comment. A free archive: an entry in `DEMOS` (`web/wc.js`), its
file fetched by `scripts/fetch-shareware.sh` and named in `.gitignore`.

## Tests

The page tests of the two games turn them on for their own pages only (they answer the pages' request for `site.js`
themselves), so they run against a default build: `scripts/web-doom.sh`, `scripts/web-wolf.sh` (docs/doom.md,
docs/wolf3d.md). `scripts/web-optional.mjs` checks the default: a page that knows neither game.
