/*
 *  Terminal Velocity split screen (WCTVSPLIT=1): two pilots at one machine, one level, the screen in two.
 *  The user's design, 2026-12-08: the game has no split screen of its own (net play only); this one is built into the
 *  game: one world, two ships, each frame drawn for one pilot into its half of the screen.
 *
 *  (experiment 1: the view window alternated between the screen's halves each frame)
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <vector>
#include "wcnet_tv.h"
#include "wcnet_tv_sig.h"
#include "wcnet_log.h"
#include "wc_net.h"
#include "mem.h"
#include "pic.h"

namespace wc {

namespace {
int g_on = -1;
unsigned g_n = 0;
Bit32u code(Bit32u image) { return tv_fn(TV_FN_FIRE) - 0x19080 + image; }
Bit32u data(Bit32u image) { return tv_data(tvsig::D_PLAYER_POS) - 0x7CA78 + image; }

// -- WCTVSPLIT_DIFF=1: which data each step of the frame writes (the level loop's calls, image addresses) ------------
const Bit32u kSteps[] = { 0x2d0d7, 0x2d0dc, 0x2d0e1, 0x2d0e6, 0x2d0eb, 0x2d0f0, 0x2d0f5, 0x2d0fa, 0x2d0ff, 0x2d10d, 0x2d112,
                          0x2d120, 0x2d125, 0x2d133, 0x2d167, 0x2d1b3, 0x2d1b8, 0x2d1bd, 0x2d1d9, 0x2d1de, 0x2d1e3, 0x2d1e8,
                          0x2d7bf, 0x2d7c4, 0x2d7c9 };
const int kNSteps = sizeof(kSteps) / sizeof(kSteps[0]);
const Bit32u kDataLo = 0x60000, kDataHi = 0x117EE0;
int g_diff = -1;
std::vector<Bit8u> g_snap;
std::vector<std::vector<Bit32u> > g_changed;   // per step: per data dword, frames it changed in
int g_lastStep = -1;
unsigned g_diffFrames = 0;
void diff_at(int step) {
    const Bit32u lo = data(kDataLo), n = kDataHi - kDataLo;
    if ((Bit64u)lo + n > (Bit64u)MEM_TotalPages() * 4096) return;
    const Bit8u *m = MemBase + lo;
    if (g_snap.size() != n) { g_snap.assign(m, m + n); g_changed.assign(kNSteps, std::vector<Bit32u>(n / 4, 0)); g_lastStep = step; return; }
    if (g_lastStep >= 0) {
        std::vector<Bit32u> &c = g_changed[g_lastStep];
        const Bit32u *a = (const Bit32u *)m, *b = (const Bit32u *)g_snap.data();
        for (Bit32u i = 0; i < n / 4; i++) if (a[i] != b[i]) c[i]++;
    }
    memcpy(g_snap.data(), m, n);
    g_lastStep = step;
    if (step == 0 && ++g_diffFrames % 600 == 0) {
        const char *dir = getenv("WCNET_DUMP_DIR");
        const std::string path = std::string(dir && dir[0] ? dir : ".") + "/split-diff.txt";
        FILE *f = fopen(path.c_str(), "w");
        if (!f) return;
        fprintf(f, "frames %u\n", g_diffFrames);
        for (int k = 0; k < kNSteps; k++) {
            fprintf(f, "step %d at %05x:", k, (unsigned)kSteps[k]);
            for (Bit32u i = 0; i < n / 4; i++) if (g_changed[k][i]) fprintf(f, " %x:%u", (unsigned)(kDataLo + i * 4), (unsigned)g_changed[k][i]);
            fprintf(f, "\n");
        }
        fclose(f);
        wclog(1, "Terminal Velocity split: the frame's writes, %u frames, in %s", g_diffFrames, path.c_str());
    }
}

// -- two pilots --------------------------------------------------------------------------------------------------
// Each frame is one pilot's: its state put in the game's own places at the frame's top (the other's kept here), its
// view drawn into its half (the game's screen made 640 x half: the frame buffer's row pointers and start moved to
// the half), its keys in the key table.  The world runs every frame at the frame's own time; the pilot's own steps
// (the input and flight call, the weapons call) are given the time since that pilot's last frame (two frames').
struct Range { Bit32u lo, hi; };
const Range kPilotState[] = {
    { 0x64EA0, 0x64EC0 },   // the spin rates (the ship's own axes) and their neighbours
    { 0x7CA78, 0x7CAB8 },   // place, angles, the fixed-point attitude
    { 0x7CEC0, 0x7CF0C },   // the shield, the spin, the velocity, the ship's model...
    { 0x81C28, 0x81C40 },
    { 0x81C90, 0x81CDC },   // the float attitude (the flight's own), the keys' ramps, the death's state
    { 0xA7980, 0xA7A48 },   // the weapons: ammunition and level a slot (8 bytes), the afterburner's fuel
    { 0xAD8B4, 0xAD8E8 },   // the weapon chosen, the one before the afterburner, the fire timer
};
const int kNRanges = sizeof(kPilotState) / sizeof(kPilotState[0]);
const Bit32u kKeyTable = 0x7CDB8, kKeyCount = 0x100;

struct Pilot {
    std::vector<Bit8u> state;       // the ranges' bytes, one after another
    Bit8u keys[kKeyCount];          // its keys (pilot 2's from the page; pilot 1's as the keyboard left them)
};
Pilot g_pilot[2];
int g_live = -1;                    // whose state is in the game's places (-1: the split not begun)
Bit8u g_keysWritten[kKeyCount];     // the key table as we wrote it at the frame's top
Bit32u g_rows[480];
Bit32s g_fullH = 0;
Bit32u g_level = 0xFFFFFFFF;
Bit32s g_dtPrev[2] = { 0, 0 };      // the last frame's time, at the input call and at the weapons call

void save_state(Pilot &p) {
    p.state.clear();
    for (int r = 0; r < kNRanges; r++)
        for (Bit32u a = kPilotState[r].lo; a < kPilotState[r].hi; a++) p.state.push_back(MemBase[data(a)]);
}
void load_state(const Pilot &p) {
    size_t i = 0;
    for (int r = 0; r < kNRanges; r++)
        for (Bit32u a = kPilotState[r].lo; a < kPilotState[r].hi; a++) MemBase[data(a)] = p.state[i++];
}

// The screen's half for pilot `who`: the frame buffer's rows from the half's first.
void use_half(int who) {
    const Bit32u rowsAt = data(0x81CE8), startAt = data(0x7CF44);
    const int off = who ? g_fullH / 2 : 0;
    for (int y = 0; y < g_fullH / 2; y++) tv_w32(rowsAt + (Bit32u)y * 4, g_rows[y + off]);
    tv_w32(startAt, g_rows[off]);
}

void begin_split() {
    const Bit32u hAt = data(0x64D38);
    const Bit32s w = (Bit32s)tv_r32(data(0x64D34));
    g_fullH = (Bit32s)tv_r32(hAt);
    if (w <= 0 || g_fullH <= 0 || g_fullH > 480) { g_fullH = 0; return; }
    for (int y = 0; y < g_fullH; y++) g_rows[y] = tv_r32(data(0x81CE8) + (Bit32u)y * 4);
    tv_w32(hAt, (Bit32u)(g_fullH / 2));
    tv_queue_call(TV_AT_FRAME, code(0x14920), { 0, 0, (Bit32u)(w - 1), (Bit32u)(g_fullH / 2 - 1) }, {}, nullptr, 0);
    // pilot 2: pilot 1 as it starts, 30 units to its side
    save_state(g_pilot[0]);
    memcpy(g_pilot[0].keys, MemBase + data(kKeyTable), kKeyCount);
    g_pilot[1] = g_pilot[0];
    memset(g_pilot[1].keys, 0, kKeyCount);
    load_state(g_pilot[1]);
    tv_w32(data(0x7CA78), tv_r32(data(0x7CA78)) + 30 * 65536);
    save_state(g_pilot[1]);
    load_state(g_pilot[0]);
    g_live = 0;
    g_dtPrev[0] = g_dtPrev[1] = 0;
    wclog(1, "Terminal Velocity split: two pilots, the screen %dx%d made two of %dx%d", w, g_fullH, w, g_fullH / 2);
}


// the pilot's own steps, given two frames' time: [0] the input and flight call, [1] the weapons call
const Bit32u kPilotCalls[2][2] = { { 0x2D7BF, 0x2D7C4 }, { 0x2D0E6, 0x2D0EB } };
Bit32s g_dtSaved[2] = { 0, 0 };
bool split_hook(Bit32u eip) {
    if (g_live < 0) return false;
    for (int c = 0; c < 2; c++) {
        if (eip == code(kPilotCalls[c][0])) {
            const Bit32u at = data(0x7CF24);
            const Bit32s dt = (Bit32s)tv_r32(at);
            g_dtSaved[c] = dt;
            tv_w32(at, (Bit32u)(dt + (g_dtPrev[c] ? g_dtPrev[c] : dt)));
            g_dtPrev[c] = dt;
            return true;
        }
        if (eip == code(kPilotCalls[c][1])) {
            tv_w32(data(0x7CF24), (Bit32u)g_dtSaved[c]);
            return true;
        }
    }
    return false;
}

}  // namespace

bool tv_split_on() {
    if (g_on < 0) { const char *e = getenv("WCTVSPLIT"); g_on = e && e[0] == '1'; }
    return g_on == 1;
}

void tv_split_places(std::vector<Bit32u> &out) {
    if (g_diff < 0) { const char *e = getenv("WCTVSPLIT_DIFF"); g_diff = e && e[0] == '1'; }
    if (g_diff == 1) for (int k = 0; k < kNSteps; k++) out.push_back(code(kSteps[k]));
    if (tv_split_on()) for (int c = 0; c < 2; c++) for (int e = 0; e < 2; e++) out.push_back(code(kPilotCalls[c][e]));
}

bool tv_split_hook(Bit32u eip) {
    if (tv_split_on() && split_hook(eip)) return true;
    if (g_diff != 1) return false;
    for (int k = 0; k < kNSteps; k++) if (eip == code(kSteps[k])) { diff_at(k); return k != 0; }
    return false;
}

void tv_split_frame() {
    if (!tv_split_on()) return;
    const Bit32u level = (Bit32u)tv_level();
    if (g_live < 0 || level != g_level) {
        g_level = level;
        begin_split();
        return;
    }
    // the pilot whose frame ends: its state kept, its keys as the keyboard (pilot 1) or we (pilot 2) left them
    const int was = g_live, now = 1 - was;
    Pilot &a = g_pilot[was];
    save_state(a);
    Bit8u *keys = MemBase + data(kKeyTable);
    if (was == 0) {
        memcpy(a.keys, keys, kKeyCount);
    } else {
        // pilot 2's frame: what the keyboard changed meanwhile is pilot 1's
        for (Bit32u k = 0; k < kKeyCount; k++) if (keys[k] != g_keysWritten[k]) g_pilot[0].keys[k] = keys[k];
    }
    Pilot &b = g_pilot[now];
    load_state(b);
    memcpy(keys, b.keys, kKeyCount);
    memcpy(g_keysWritten, keys, kKeyCount);
    g_live = now;
    use_half(now);
}

int tv_split_live() { return g_live; }

void tv_split_key(int scan, bool down) {
    if (scan >= 0 && scan < (int)kKeyCount) g_pilot[1].keys[scan] = down ? 1 : 0;
}

}  // namespace wc
