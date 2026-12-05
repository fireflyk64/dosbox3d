# The blog posts

The pages of the posts on fireflyk64.github.io, one folder per post as the site has them, and the scripts that
make their figures:

- `wcmulti/` -- the making of Wing Commander multiplayer (fireflyk64.github.io/wcmulti/)
- `makingtf/` -- TIE Fighter co-op (fireflyk64.github.io/makingtf/)
- `makingraptor/` -- Raptor co-op (fireflyk64.github.io/makingraptor/), with `tools/`: the captures and figures
- `makingxwing/` -- X-Wing at 640x400 (fireflyk64.github.io/makingxwing/), with `tools/`: the captures and figures
- `makingtv/` -- Terminal Velocity co-op (fireflyk64.github.io/makingtv/), with `tools/`: the captures (recorded by
  emulated time, WCLAB), the clips (MP4), the owners map, the routine map, the charts
- `makingprivateer/` -- Wing Commander: Privateer together (fireflyk64.github.io/makingprivateer/), with `tools/`: the
  captures (`capture.sh`: native runs recorded by emulated time, the game's own 320 x 200 picture and ours at the same
  instants), the clips (`clips.sh`), the diagrams and charts (`figures.py`, inline SVG put into the page between markers)
- `tools/` -- shared: `makegif.py` (comparison GIFs from per-frame pictures), `idlegate.sh` (wait for an idle machine)

Only the pages and scripts are kept here. The pictures (game frames, GIFs, renders) live only on the site, in the
Pages repository: `.gitignore` keeps them out. Put them next to a page locally to preview it.

`./publish.sh <post>` copies the post's `index.html` (and any pictures beside it) into the Pages clone
(`PAGES=`, default `~/dev/fireflyk64.github.io`), commits and pushes.
