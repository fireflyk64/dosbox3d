// What this site offers besides the games every copy of the page has.
//
// EXTRA_GAMES: the optional games of the registry (web/gamefiles.js: an entry with `optional: true`) this site turns
// on.  A game not named here does not exist for the page: it is in no menu and no list, its files are not known when
// dropped, its room codes are plain words in the lobby.  The optional games:
//
//   "doom"   DOOM played together, up to four (docs/doom.md)
//   "wolf"   Wolfenstein 3-D played together, up to four (docs/wolf3d.md)
//
// To have them on a site of your own (docs/optional-games.md):
//
//   export const EXTRA_GAMES = ["doom", "wolf"];
//
// and, for the page to offer their shareware under "Free: fetched when picked", `scripts/fetch-shareware.sh` (it puts
// the publishers' archives, checked, into web/demos; the build copies them).  Without the archives the games still
// play from a player's own files.
export const EXTRA_GAMES = [];
