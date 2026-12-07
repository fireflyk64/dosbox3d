// TIE Fighter's CD found the way the page finds it (web/gamefiles.js: expandCdImages, identifyGame, gatherDisc and
// the registry's tfDisc) in the layouts a copy comes in: GOG's (game.gog at the top), Steam's collectors_cd folder
// (the same with the image named game.fil), the disc's own files and the installed game's in one folder (the folder
// is the CD), that folder one level down in the zip, with a DOSBOX folder in it, and the disc's files in a folder of
// their own.
//
//   node scripts/web-tf-layouts.mjs GOG_TF_FOLDER STEAM_LIKE_FOLDER
//
// (STEAM_LIKE_FOLDER: the disc's files with TIE.CD, CDROM.CFG and INSTALL.CFG beside them.)  Ends "TF LAYOUTS OK".
import fs from "node:fs";
import path from "node:path";
import { identifyGame, expandCdImages, gameById } from "../web/gamefiles.js";

const [gogDir, steamDir] = process.argv.slice(2);
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
const tf = gameById("tf");
const walk = (d, rel = "", out = []) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(path.join(d, e.name), r, out); else out.push({ path: r, data: new Uint8Array(fs.readFileSync(path.join(d, e.name))) });
  }
  return out;
};
const find = (files) => {
  const id = identifyGame(expandCdImages(files));
  const disc = id.game && id.game.disc ? id.game.disc(id.files) : null;
  return { id, disc };
};
const ofDisc = (r) => (r.disc && r.disc.image ? `image ${r.disc.image}` : r.disc ? `folder "${r.disc.folder}"` : "none");
const under = (files, pre) => files.map((f) => ({ path: `${pre}/${f.path}`, data: f.data }));

const gog = walk(gogDir).filter((f) => !/^(__support|__redist|app|commonappdata|DOSBOX)\//i.test(f.path));
let r = find(gog);
check(r.id.game === tf && r.id.root === "" && r.disc && r.disc.image === "game.gog", `GOG's layout: the CD ${ofDisc(r)}`);

// Steam's collectors_cd: GOG's files, the disc's image named game.fil
r = find(under(gog.map((f) => (f.path === "game.gog" ? { path: "game.fil", data: f.data } : f)), "collectors_cd"));
check(r.id.game === tf && r.id.root === "collectors_cd" && r.disc && r.disc.image === "game.fil", `Steam's collectors_cd with game.fil: the CD ${ofDisc(r)}`);

const steam = walk(steamDir);
r = find(steam);
check(r.id.game === tf && r.id.root === "" && r.disc && r.disc.folder === "", `Steam's collectors_cd at the zip's top: the CD ${ofDisc(r)}`);
r = find(under(steam, "collectors_cd"));
check(r.id.game === tf && r.id.root === "collectors_cd" && r.disc && r.disc.folder === "", `collectors_cd/ in the zip: the game at ${r.id.root}, the CD ${ofDisc(r)}`);
const dosbox = [{ path: "DOSBOX/DOSBox.exe", data: new Uint8Array(4096) }, { path: "DOSBOX/README.txt", data: new Uint8Array(10) }, { path: "dosbox_tiecd.conf", data: new Uint8Array(10) }];
r = find(under(steam.concat(dosbox), "collectors_cd"));
check(r.id.game === tf && r.disc && r.disc.folder === "", `with Steam's DOSBOX folder: the CD ${ofDisc(r)}`);

// the disc's files in a folder of their own beside an installed game (GOG's hard-disk files, no image)
const hd = gog.filter((f) => f.path !== "game.gog");
const cd = steam.filter((f) => !/^(TIE\.CD|CDROM\.CFG|INSTALL\.CFG|TIECD\.TXT)$/i.test(f.path));
r = find(under(hd, "TIE").concat(under(cd, "TIECD")));
check(r.id.game === tf && r.id.root === "TIE" && r.disc && r.disc.folder && r.id.gathered.length, `a CD folder beside the game: the CD ${ofDisc(r)} (${r.id.gathered.join("; ")})`);

// the voices' folders only (VOICE\ without its three loose .BAT files)
r = find(steam.filter((f) => !/^VOICE\/[^/]+$/i.test(f.path)));
check(r.id.game === tf && r.disc && r.disc.folder === "", `VOICE with folders only: the CD ${ofDisc(r)}`);

// no disc at all: none found (the game asks for it)
r = find(hd);
check(r.id.game === tf && !r.disc, `the installed game alone: the CD ${ofDisc(r)}`);

console.log(failed ? `TF LAYOUTS FAILED (${failed})` : "TF LAYOUTS OK");
process.exit(failed ? 1 : 0);
