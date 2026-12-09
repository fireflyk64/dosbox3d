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
#include "regs.h"
#include "cpu.h"
#include "keyboard.h"
#include <string>
#include <algorithm>
#include <math.h>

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
    { 0x64C7C, 0x64C80 },   // the camera (2 while dead)
    { 0x64C88, 0x64C8C },   // the controls: joystickActive (0 keyboard or mouse, 1 gamepad, 2 joystick, 3 joystick and throttle...)
    { 0x64C94, 0x64C98 },   // the throttle (0..0xFFFF: the speed set)
    { 0x64CD0, 0x64CD4 },   // the view (0 cockpit and HUD, 1, 2 chase)
    { 0x64D10, 0x64D14 },   // the time since the ship died (the level ends 5 s after)
    { 0x64DD4, 0x64DDC },   // autoLevel, mouseControl (1: the mouse steers)
    { 0x64CE8, 0x64CF4 },   // the look's offsets (the keypad)
    { 0x64EA0, 0x64EC0 },   // the spin rates (the ship's own axes) and their neighbours
    { 0x7CA78, 0x7CAB8 },   // place, angles, the fixed-point attitude
    { 0x7CE3C, 0x7CE40 },   // the throttle's least
    { 0x7CEC0, 0x7CF0C },   // the shield, the spin, the velocity, the ship's model...
    { 0x81C28, 0x81C40 },
    { 0x81C90, 0x81CDC },   // the float attitude (the flight's own), the keys' ramps, the death's state
    { 0xA7980, 0xA7A48 },   // the weapons: ammunition and level a slot (8 bytes), the afterburner's fuel
    { 0xAD8B4, 0xAD8E8 },   // the weapon chosen, the one before the afterburner, the fire timer
};
const int kNRanges = sizeof(kPilotState) / sizeof(kPilotState[0]);
const Bit32u kKeyTable = 0x7CDB8, kKeyCount = 0x80;     // (a byte a scan code; past it, other globals)

struct Pilot {
    std::vector<Bit8u> state;       // the ranges' bytes, one after another
    Bit8u keys[kKeyCount];          // its keys (pilot 2's from the page; pilot 1's as the keyboard left them)
};
Pilot g_pilot[2];
int g_live = -1;                    // whose state is in the game's places (-1: the split not begun)
Bit8u g_keysWritten[kKeyCount];
int g_pulse = 0;
int g_speedPulses = 0;
int g_pulsedKey = -1, g_pulsedPrev = 0;   // the speed key pressed for this frame of pilot 2's, and what it was before             // pilot 2's speed keys to press, a frame each (+ faster, - slower: the middle drag)
bool g_middle = false, g_middleMoved = false;
float g_middleDrag = 0;
Bit8u g_p1Real[kKeyCount], g_p1Event[kKeyCount];   // the real keyboard (pilot 1's): its keys, and which changed since                    // a key pilot 2 presses for one of its frames (its next weapon's number)     // the key table as we wrote it at the frame's top
Bit32u g_rows[480];
Bit32s g_fullH = 0, g_fullW = 0;
bool g_side = true;                // side by side (each pilot 320 x 240, its rows all its own: the user's pick, 2026-12-08), or one over the other (WCTVSPLIT_SIDE=0)
Bit32u g_level = 0xFFFFFFFF;
int g_levelFrames = 0;
std::vector<Bit8u> g_owner;        // each object's pilot (0xFF: not yet given)
unsigned g_skipped = 0, g_owned[2] = { 0, 0 };
int g_offR = 0, g_offU = 15;     // where pilot 2 starts: units to pilot 1's right and above it (WCTVSPLIT_OFF=r,u)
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

// A dword of a pilot's kept state, by its image address (0 when it is not kept)
Bit32u state_r32(const Pilot &p, Bit32u image) {
    size_t off = 0;
    for (int r = 0; r < kNRanges; r++) {
        if (image >= kPilotState[r].lo && image + 4 <= kPilotState[r].hi) {
            off += image - kPilotState[r].lo;
            return off + 4 <= p.state.size() ? (Bit32u)p.state[off] | (Bit32u)p.state[off + 1] << 8 | (Bit32u)p.state[off + 2] << 16 |
                                               (Bit32u)p.state[off + 3] << 24 : 0;
        }
        off += kPilotState[r].hi - kPilotState[r].lo;
    }
    return 0;
}

double speed_of(const Pilot &p) {
    double d = 0;
    for (Bit32u k = 0; k < 3; k++) { const double v = (Bit32s)state_r32(p, 0x7CF00 + 4 * k) / 65536.0; d += v * v; }
    return sqrt(d);
}

// The screen's half for pilot `who`: the frame buffer's rows from the half's first.
void use_half(int who) {
    const Bit32u rowsAt = data(0x81CE8), startAt = data(0x7CF44);
    if (g_side) {
        const Bit32u off = who ? (Bit32u)(g_fullW / 2) : 0;
        for (int y = 0; y < g_fullH; y++) tv_w32(rowsAt + (Bit32u)y * 4, g_rows[y] + off);
        tv_w32(startAt, g_rows[0] + off);
        tv_w32(data(0x64D34), (Bit32u)(g_fullW / 2));
        return;
    }
    const int off = who ? g_fullH / 2 : 0;
    for (int y = 0; y < g_fullH / 2; y++) tv_w32(rowsAt + (Bit32u)y * 4, g_rows[y + off]);
    tv_w32(startAt, g_rows[off]);
}

// The level loop left (the level done, a death of both, a quit): the whole screen again, pilot 1's state the game's.
const Bit32u kLoopExits[] = { 0x2D915, 0x2D9DD };
void end_split(const char *why) {
    if (g_live < 0) return;
    if (g_live == 1) {
        save_state(g_pilot[1]);
        load_state(g_pilot[0]);
        memcpy(MemBase + data(kKeyTable), g_pilot[0].keys, kKeyCount);
    }
    for (int y = 0; y < g_fullH; y++) tv_w32(data(0x81CE8) + (Bit32u)y * 4, g_rows[y]);
    tv_w32(data(0x7CF44), g_rows[0]);
    tv_w32(data(0x64D34), (Bit32u)g_fullW);
    tv_w32(data(0x64D38), (Bit32u)g_fullH);
    // (the view: as 0x156B0 sets it, from the whole screen)
    tv_queue_call(TV_AT_FRAME, code(0x14920), { 0, 0, (Bit32u)(g_fullW - 1), (Bit32u)(g_fullH - 1) }, {}, nullptr, 0);
    g_live = -1;
    g_levelFrames = 0;
    wclog(1, "Terminal Velocity split: the level loop left (%s): the whole screen again", why);
}

// A pilot dead while the other flies: some 4 s of its wreck, then it flies again beside the other (its place,
// attitude and speed, 15 units above), its shield full.  Both dead: the game's own end (5 s, Retry Mission).
void respawn_if_dead(int who) {
    const Bit32s shield = (Bit32s)tv_r32(data(0x7CED8)), since = (Bit32s)tv_r32(data(0x64D10));
    const Pilot &o = g_pilot[1 - who];
    if (shield > 0 || since < 0x40000 || (Bit32s)state_r32(o, 0x7CED8) <= 0) return;
    for (Bit32u a = 0x7CA78; a < 0x7CAB8; a += 4) tv_w32(data(a), state_r32(o, a));
    for (Bit32u a = 0x81C90; a < 0x81CBC; a += 4) tv_w32(data(a), state_r32(o, a));
    for (Bit32u a = 0x7CF00; a < 0x7CF0C; a += 4) tv_w32(data(a), state_r32(o, a));
    for (Bit32u a = 0x7CEEC; a < 0x7CEF8; a += 4) tv_w32(data(a), 0);
    for (int k = 0; k < 3; k++) {
        const Bit32s up = (Bit32s)tv_r32(data(0x7CA94) + 4 * (Bit32u)(3 * k + 1));
        tv_w32(data(0x7CA78) + 4 * (Bit32u)k, tv_r32(data(0x7CA78) + 4 * (Bit32u)k) + (Bit32u)(up * 15));
    }
    tv_w32(data(0x7CED8), 0xFFFF);
    tv_w32(data(0x64D10), 0);
    tv_w32(data(0x81CD0), 0);
    tv_w32(data(0x64C7C), 0);
    wclog(1, "Terminal Velocity split: pilot %d flies again beside pilot %d", who + 1, 2 - who);
}

// The pilot `from` (whose frame just ended) went into a tunnel or out of one: the world is the tunnel's (or the
// outdoors') for both, so the other comes along -- its place, attitude and speed the other's, 8 units behind it.
int g_space = -1;
void bring_along(int from) {
    Pilot &to = g_pilot[1 - from];
    const Pilot &f = g_pilot[from];
    // (written through the game's places and kept again: the other pilot's state is loaded for a moment)
    save_state(g_pilot[from]);
    load_state(to);
    for (Bit32u a = 0x7CA78; a < 0x7CAB8; a += 4) tv_w32(data(a), state_r32(f, a));
    for (Bit32u a = 0x81C90; a < 0x81CBC; a += 4) tv_w32(data(a), state_r32(f, a));
    for (Bit32u a = 0x7CF00; a < 0x7CF0C; a += 4) tv_w32(data(a), state_r32(f, a));
    for (int k = 0; k < 3; k++) {
        const Bit32s fwd = (Bit32s)tv_r32(data(0x7CA94) + 4 * (Bit32u)(3 * k + 2));
        tv_w32(data(0x7CA78) + 4 * (Bit32u)k, tv_r32(data(0x7CA78) + 4 * (Bit32u)k) - (Bit32u)(fwd * 8));
    }
    save_state(to);
    load_state(f);
    wclog(1, "Terminal Velocity split: pilot %d went %s: pilot %d brought along", from + 1, tv_space() ? "into a tunnel" : "outdoors", 2 - from);
}

void begin_split() {
    const Bit32u hAt = data(0x64D38);
    const Bit32s w = (Bit32s)tv_r32(data(0x64D34));
    g_fullH = (Bit32s)tv_r32(hAt);
    if (w <= 0 || g_fullH <= 0 || g_fullH > 480) { g_fullH = 0; return; }
    for (int y = 0; y < g_fullH; y++) g_rows[y] = tv_r32(data(0x81CE8) + (Bit32u)y * 4);
    g_fullW = w;
    { const char *e = getenv("WCTVSPLIT_SIDE"); g_side = !(e && e[0] == '0'); }     // (side by side unless WCTVSPLIT_SIDE=0: the user's pick)
    if (g_side) {
        tv_w32(data(0x64D34), (Bit32u)(w / 2));
        tv_queue_call(TV_AT_FRAME, code(0x14920), { 0, 0, (Bit32u)(w / 2 - 1), (Bit32u)(g_fullH - 1) }, {}, nullptr, 0);
    } else {
        tv_w32(hAt, (Bit32u)(g_fullH / 2));
        tv_queue_call(TV_AT_FRAME, code(0x14920), { 0, 0, (Bit32u)(w - 1), (Bit32u)(g_fullH / 2 - 1) }, {}, nullptr, 0);
    }
    // pilot 2: pilot 1 as it starts, 30 units to its side
    if (const char *e = getenv("WCTVSPLIT_OFF")) sscanf(e, "%d,%d", &g_offR, &g_offU);
    save_state(g_pilot[0]);
    memcpy(g_pilot[0].keys, MemBase + data(kKeyTable), kKeyCount);
    g_pilot[1] = g_pilot[0];
    memset(g_pilot[1].keys, 0, kKeyCount);
    load_state(g_pilot[1]);
    // pilot 2's controls: WCTVSPLIT_P2=mouse (the default), keys, joy (the game port's stick)
    {
        const char *e = getenv("WCTVSPLIT_P2");
        const std::string how = e ? e : "mouse";
        tv_w32(data(0x64C88), how == "joy" ? 2 : 0);
        tv_w32(data(0x64DD8), how == "mouse" ? 1 : 0);
    }
    // (to pilot 1's right: the fixed-point attitude's first column, 1.0 = 0x10000)
    for (int k = 0; k < 3; k++) {
        const Bit32s right = (Bit32s)tv_r32(data(0x7CA94) + 4 * (Bit32u)(3 * k));
        const Bit32s up = (Bit32s)tv_r32(data(0x7CA94) + 4 * (Bit32u)(3 * k + 1));
        tv_w32(data(0x7CA78) + 4 * (Bit32u)k, tv_r32(data(0x7CA78) + 4 * (Bit32u)k) + (Bit32u)(right * g_offR + up * g_offU));
    }
    save_state(g_pilot[1]);
    load_state(g_pilot[0]);
    g_live = 0;
    g_space = tv_space();
    g_owner.clear();
    g_dtPrev[0] = g_dtPrev[1] = 0;
    wclog(1, "Terminal Velocity split: two pilots, the screen %dx%d made two of %dx%d", w, g_fullH, g_side ? w / 2 : w, g_side ? g_fullH : g_fullH / 2);
}


// the pilot's own steps, given two frames' time: [0] the input and flight call, [1] the weapons call
const Bit32u kPilotCalls[2][2] = { { 0x2D7BF, 0x2D7C4 }, { 0x2D0E6, 0x2D0EB } };
Bit32s g_dtSaved[2] = { 0, 0 };
Bit32s g_dtPilot = 0;              // this frame's two frames' time (the weapons call's), for the objects' updates
Bit32s g_dtObj = 0;                // the frame's own time, while an object's update runs with the pilot's
const Bit32u kObjUpdateBack = 0x24281;   // the objects' loop, back from an object's update (0x28630)
const Bit32u kBlit = 0x1F19C;     // the frame buffer put on the screen (by its width: from [0x7CF44], the whole screen)
// The HUD's panel picture at 320 wide (0x2FA40): its runs (the table at 0xE2DF8, [0x6828C] start/end pairs, offsets
// in a 320-wide picture at 0xDDDF8) copied to the same offsets of the frame -- as if its rows were 320 bytes apart.
// Side by side the half's rows are the 640-wide buffer's: each run is put through the row pointers instead.
const Bit32u kPanel320 = 0x2FA40;
void panel_320() {
    const Bit32s n = (Bit32s)tv_r32(data(0x6828C));
    const Bit32u pic = data(0xDDDF8), runs = data(0xE2DF8), rowsAt = data(0x81CE8);
    for (Bit32s i = 0; i < n && i < 4096; i++) {
        Bit32u a = tv_r32(runs + 8 * (Bit32u)i);
        const Bit32u b = tv_r32(runs + 8 * (Bit32u)i + 4);
        while (a < b && a < 320u * (Bit32u)g_fullH) {
            const Bit32u y = a / 320, x = a % 320, len = std::min(b - a, 320 - x);
            const Bit32u row = tv_r32(rowsAt + y * 4);
            if (row && (Bit64u)row + x + len <= (Bit64u)MEM_TotalPages() * 4096) memcpy(MemBase + row + x, MemBase + pic + a, len);
            a += len;
        }
    }
}

// A character of the HUD's font (0x14A90: (char, x, y), back with its width + 1): 8 rows of `width` bytes at
// 0x65F04 + char * 64 - 0x800 (its width the byte before), each non-zero byte through the colour table 0x93508, from
// the row pointer of y on -- its rows then stepped by the screen's width.  Side by side that width is 320 and the
// buffer's rows are 640 bytes apart: every other row of the character fell in the other half (each half's text a
// mix of its own and the other's).  Here each of its 8 rows on its own row, as the game's 320 x 200 screen has it.
const Bit32u kGlyph = 0x14A90;
Bit32u glyph(Bit32s ch, Bit32s x, Bit32s y) {
    const Bit32s w = (Bit32s)tv_r32(data(0x64D34)), h = (Bit32s)tv_r32(data(0x64D38));
    if (x < 0 || y < 0 || x > w - 8 || y > h - 8) return 0;
    const Bit32u at = data(0x65F04) + (Bit32u)(ch * 64 - 0x800);
    const Bit32u width = MemBase[at], colours = data(0x93508);
    for (Bit32u r = 0; r < 8; r++) {
        const Bit32u row = tv_r32(data(0x81CE8) + 4 * (Bit32u)(y + (Bit32s)r));
        if (!row) continue;
        for (Bit32u c = 0; c < width; c++) {
            const Bit8u v = MemBase[at + 1 + r * width + c];
            if (v) MemBase[row + (Bit32u)x + c] = MemBase[colours + v];
        }
    }
    return width + 1;
}

std::vector<Bit32u> g_skipCalls;   // (WCTVSPLIT_SKIP=hex,hex: calls of the frame stepped over, image addresses: a probe)
bool split_hook(Bit32u eip) {
    if (g_live < 0) return false;
    for (size_t i = 0; i < g_skipCalls.size(); i++) if (eip == code(g_skipCalls[i])) { reg_eip = eip + 5; return true; }
    if (g_side && eip == code(kGlyph)) {
        const Bit32u sp = SegPhys(ss) + reg_esp;
        reg_eax = glyph((Bit32s)mem_readd(sp + 4), (Bit32s)mem_readd(sp + 8), (Bit32s)mem_readd(sp + 12));
        reg_eip = mem_readd(sp);
        reg_esp += 4;
        return true;
    }
    if (g_side && eip == code(kPanel320)) {
        panel_320();
        reg_eip = mem_readd(SegPhys(ss) + reg_esp);     // (its ret)
        reg_esp += 4;
        return true;
    }
    if (eip == code(kBlit)) {
        tv_w32(data(0x7CF44), g_rows[0]);   // (the whole buffer, both halves; the pilot's half again at its input call)
        if (g_side) tv_w32(data(0x64D34), (Bit32u)g_fullW);
        return true;
    }
    if (eip == code(kPilotCalls[0][0])) use_half(g_live);
    for (int k = 0; k < 2; k++) if (eip == code(kLoopExits[k])) { end_split(k ? "a restore or a quit" : "the level's end"); return false; }
    if (eip == code(kObjUpdateBack)) {
        if (g_dtObj) tv_w32(data(0x7CF24), (Bit32u)g_dtObj);
        g_dtObj = 0;
        return true;
    }
    for (int c = 0; c < 2; c++) {
        if (eip == code(kPilotCalls[c][0])) {
            const Bit32u at = data(0x7CF24);
            const Bit32s dt = (Bit32s)tv_r32(at);
            g_dtSaved[c] = dt;
            tv_w32(at, (Bit32u)(dt + (g_dtPrev[c] ? g_dtPrev[c] : dt)));
            if (c == 1) g_dtPilot = (Bit32s)tv_r32(at);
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

// -- The narrow view (WCTVNARROW=1): a split screen's two whole games side by side, each 512 columns of its 640 ------
// The user, 2026-12-09: "could we narrow the screens a bit...so they were 512 wide instead of 640? that could help them
// fit side by side", and of the HUD, one strip 640 wide: "the left of the status bar is unimportant--it can be
// cropped", "sect dist and nav are 3 kinda useless things--just crop 'em".  So the right 512 columns: the game's own
// view call (0x14920: x1, y1, x2, y2) asked for the whole 640-wide screen gets columns 128..639 instead, the HUD draws
// as it always does, and the page shows those columns only while a level is flown (wc_web_tv_narrow).
const Bit32u kViewSet = 0x14920, kViewSetRet = 0x14A31;
const int kNarrowL = 128, kNarrowR = 639;
int g_narrow = -1;
bool g_narrowed = false;
Bit32u g_viewWAt = 0, g_viewScaleAt = 0;     // the view's width and horizontal scale: where the view call's own code has them
bool narrow_on() {
    if (g_narrow < 0) { const char *e = getenv("WCTVNARROW"); g_narrow = e && e[0] == '1'; }
    return g_narrow == 1;
}
// The picture's scale stays the whole screen's: the view call makes the horizontal one half the view's width (always
// 90 degrees across: 512 columns would show the 640's picture squeezed thin), so back from it the 640-wide view's
// own ((640 / 2 - 1) << 16 at 0x7CF30) is put there -- the narrow view is the wide one with its sides cut off.
bool narrow_hook(Bit32u eip) {
    if (eip == code(kViewSetRet)) {
        if (g_narrowed) tv_w32(g_viewScaleAt, (Bit32u)(319 << 16));
        g_narrowed = false;
        return false;
    }
    const Bit32u sp = SegPhys(ss) + reg_esp;
    g_narrowed = false;
    if (tv_r32(g_viewWAt) == 640 && (Bit32s)mem_readd(sp + 4) <= 0 && (Bit32s)mem_readd(sp + 12) >= 639) {
        mem_writed(sp + 4, (Bit32u)kNarrowL);
        mem_writed(sp + 12, (Bit32u)kNarrowR);
        g_narrowed = !getenv("WCTVNARROW_SQUEEZE");
    }
    return false;
}

bool tv_split_on() {
    if (g_on < 0) { const char *e = getenv("WCTVSPLIT"); g_on = e && e[0] == '1'; }
    return g_on == 1;
}

// The narrow view's place, only where this program has the view call as the shareware has it (its first bytes, its
// ret, the instructions that read the view's width and write its scale); the two addresses are those instructions'
// own (the registered game's data lies elsewhere).
bool narrow_fits() {
    static const Bit8u view[] = { 0x53, 0x56, 0x57, 0x55, 0x8B, 0x6C, 0x24, 0x14 };
    const Bit64u top = (Bit64u)MEM_TotalPages() * 4096;
    if ((Bit64u)code(kViewSetRet) + 64 > top) return false;
    if (memcmp(MemBase + code(kViewSet), view, sizeof(view)) || MemBase[code(kViewSetRet)] != 0xC3) return false;
    if (MemBase[code(0x14940)] != 0xA1 || MemBase[code(0x14989)] != 0x89 || MemBase[code(0x14989) + 1] != 0x15) return false;
    g_viewWAt = host_readd(MemBase + code(0x14940) + 1);
    g_viewScaleAt = host_readd(MemBase + code(0x14989) + 2);
    return (Bit64u)g_viewWAt + 4 <= top && (Bit64u)g_viewScaleAt + 4 <= top && g_viewWAt > 0x1000 && g_viewScaleAt > 0x1000;
}
bool g_narrowLive = false;
// (the page's question: columns first * 1000 + last while the narrow view is in force, else 0)
int tv_narrow_view() { return g_narrowLive && tv_in_flight() && tv_r32(g_viewWAt) == 640 ? kNarrowL * 1000 + kNarrowR : 0; }

void tv_split_places(std::vector<Bit32u> &out) {
    if (narrow_on()) {
        g_narrowLive = narrow_fits();
        wclog(1, "Terminal Velocity: the narrow view (columns %d..%d) %s", kNarrowL, kNarrowR, g_narrowLive ? "on" : "not for this program: the whole picture");
        if (g_narrowLive) { out.push_back(code(kViewSet)); out.push_back(code(kViewSetRet)); }
    }
    if (g_diff < 0) { const char *e = getenv("WCTVSPLIT_DIFF"); g_diff = e && e[0] == '1'; }
    if (g_diff == 1) for (int k = 0; k < kNSteps; k++) out.push_back(code(kSteps[k]));
    if (tv_split_on()) {
        for (int c = 0; c < 2; c++) for (int e = 0; e < 2; e++) out.push_back(code(kPilotCalls[c][e]));
        out.push_back(code(kBlit));
        out.push_back(code(kObjUpdateBack));
        out.push_back(code(kPanel320));
        out.push_back(code(kGlyph));
        for (int k = 0; k < 2; k++) out.push_back(code(kLoopExits[k]));
        g_skipCalls.clear();
        if (const char *e = getenv("WCTVSPLIT_SKIP")) for (const char *c = e; *c;) {
            char *end;
            const unsigned long v = strtoul(c, &end, 16);
            if (end == c) break;
            g_skipCalls.push_back((Bit32u)v);
            out.push_back(code((Bit32u)v));
            c = *end ? end + 1 : end;
        }
    }
}

bool tv_split_hook(Bit32u eip) {
    if (g_narrowLive && (eip == code(kViewSet) || eip == code(kViewSetRet))) return narrow_hook(eip);
    if (tv_split_on() && split_hook(eip)) return true;
    if (g_diff != 1) return false;
    for (int k = 0; k < kNSteps; k++) if (eip == code(kSteps[k])) { diff_at(k); return k != 0; }
    return false;
}

void tv_split_frame() {
    if (!tv_split_on()) return;
    const Bit32u level = (Bit32u)tv_level();
    if (level != g_level) {
        g_level = level;
        g_live = -1;
        g_levelFrames = 0;
    }
    if (g_live < 0) {
        // (a second into the level: its start has placed the ship by then)
        if (++g_levelFrames == 60) begin_split();
        return;
    }
    // the pilot whose frame ends: its state kept, its keys as the keyboard (pilot 1) or we (pilot 2) left them
    const int was = g_live, now = 1 - was;
    Pilot &a = g_pilot[was];
    save_state(a);
    if (tv_space() != g_space) {
        if (g_space >= 0) bring_along(was);
        g_space = tv_space();
    }
    Bit8u *keys = MemBase + data(kKeyTable);
    if (was == 0) {
        memcpy(a.keys, keys, kKeyCount);
    } else {
        // pilot 2's frame: what the real keyboard sent meanwhile is pilot 1's; the rest of the table pilot 2's as its
        // frame left it (the game writes its mouse buttons' keys there, fire and afterburner, at the frame's end, and
        // reads them at the next one's start; it clears a key it has taken)
        for (Bit32u k = 0; k < kKeyCount; k++) {
            if (g_p1Event[k]) { g_pilot[0].keys[k] = g_p1Real[k]; a.keys[k] = g_keysWritten[k]; }
            else a.keys[k] = keys[k];
        }
        if (g_pulsedKey >= 0) { a.keys[g_pulsedKey] = (Bit8u)g_pulsedPrev; g_pulsedKey = -1; }     // (a frame's press, let go)
    }
    memset(g_p1Event, 0, sizeof(g_p1Event));
    Pilot &b = g_pilot[now];
    load_state(b);
    respawn_if_dead(now);
    memcpy(keys, b.keys, kKeyCount);
    if (now == 1 && g_pulse) { keys[g_pulse] = 1; g_pulse = 0; }
    if (now == 1 && g_speedPulses) {
        if (g_n % 8 == 0) wclog(2, "Terminal Velocity split: pilot 2's speed key, %d more", g_speedPulses);
        g_pulsedKey = g_speedPulses > 0 ? 0x1E : 0x2C;
        g_pulsedPrev = b.keys[g_pulsedKey];
        keys[g_pulsedKey] = 1;
        g_speedPulses += g_speedPulses > 0 ? -1 : 1;
    }
    memcpy(g_keysWritten, keys, kKeyCount);
    g_live = now;
    use_half(now);
    if (++g_n % 120 == 1)
        wclog(1, "Terminal Velocity split: frame %u, pilot %d, screen h %u, start %08x, pilot 1 at %d %d %d, pilot 2 at %d %d %d", g_n, now,
              (unsigned)tv_r32(data(0x64D38)), (unsigned)tv_r32(data(0x7CF44)), (int)state_r32(g_pilot[0], 0x7CA78),
              (int)state_r32(g_pilot[0], 0x7CA7C), (int)state_r32(g_pilot[0], 0x7CA80), (int)state_r32(g_pilot[1], 0x7CA78),
              (int)state_r32(g_pilot[1], 0x7CA7C), (int)state_r32(g_pilot[1], 0x7CA80));
    if (g_n % 120 == 1)
        wclog(1, "Terminal Velocity split: headings %d %d, fuel %d %d, speeds %.0f %.0f, weapons %d %d",
              (int)(Bit16u)state_r32(g_pilot[0], 0x7CA8C), (int)(Bit16u)state_r32(g_pilot[1], 0x7CA8C),
              (int)state_r32(g_pilot[0], 0xA7A34), (int)state_r32(g_pilot[1], 0xA7A34), speed_of(g_pilot[0]), speed_of(g_pilot[1]),
              (int)state_r32(g_pilot[0], 0xAD8E4), (int)state_r32(g_pilot[1], 0xAD8E4));
    if (g_n % 600 == 1) {
        wclog(1, "Terminal Velocity split: objects' updates made for pilot 1 %u, pilot 2 %u, skipped %u", g_owned[0], g_owned[1], g_skipped);
        g_owned[0] = g_owned[1] = g_skipped = 0;
    }
}

int tv_split_live() { return g_live; }

bool tv_split_ship(int who, TvShip *out) {
    memset(out, 0, sizeof(*out));
    if (g_live < 0 || who < 0 || who > 1) return false;
    const auto r = [who](Bit32u image) { return (Bit32s)(who == g_live ? tv_r32(data(image)) : state_r32(g_pilot[who], image)); };
    for (Bit32u k = 0; k < 3; k++) {
        out->pos[k] = r(0x7CA78 + 4 * k);
        out->ang[k] = r(0x7CA84 + 4 * k);
        out->vel[k] = r(0x7CF00 + 4 * k);
        out->spin[k] = r(0x7CEEC + 4 * k);
    }
    out->shield = r(0x7CED8);
    out->fuel = r(0xA7A34);
    return tv_in_flight();
}

// A level about to be flown (the level function's entry): the split begun again in it.
void tv_split_level() {
    if (g_live >= 0) end_split("a new level");
    g_level = 0xFFFFFFFF;
}

// !tvsplitfuel=<n>: both pilots' afterburner fuel (a rig's)
void tv_split_fuel(int n) {
    if (g_live < 0) return;
    tv_w32(data(0xA7A34), (Bit32u)n);
    Pilot &p = g_pilot[1 - g_live];
    size_t off = 0;
    for (int r = 0; r < kNRanges; r++) {
        if (0xA7A34 >= kPilotState[r].lo && 0xA7A34 < kPilotState[r].hi) { off += 0xA7A34 - kPilotState[r].lo; break; }
        off += kPilotState[r].hi - kPilotState[r].lo;
    }
    for (int i = 0; i < 4; i++) p.state[off + (size_t)i] = (Bit8u)((Bit32u)n >> (8 * i));
}

// !tvsplitdie=<1|2>: a pilot's shield gone (a rig's)
void tv_split_kill(int pilot) {
    if (g_live < 0 || pilot < 1 || pilot > 2) return;
    if (g_live == pilot - 1) tv_w32(data(0x7CED8), 0);
    else {
        Pilot &p = g_pilot[pilot - 1];
        size_t off = 0;
        for (int r = 0; r < kNRanges; r++) {
            if (0x7CED8 >= kPilotState[r].lo && 0x7CED8 < kPilotState[r].hi) { off += 0x7CED8 - kPilotState[r].lo; break; }
            off += kPilotState[r].hi - kPilotState[r].lo;
        }
        for (int i = 0; i < 4; i++) p.state[off + (size_t)i] = 0;
    }
}

// The keyboard at one machine, two pilots (the user's layout, 2026-12-08): pilot 2 (the right half) W A S D to steer,
// Q E to roll, Shift to fire, Tab the afterburner, T G speed up and down, R the next weapon; pilot 1 the game's own keys
// (the arrows, Home PgUp, Space, Alt, the numbers), Y a second afterburner key, = and - its speed (A, its own speed key,
// is pilot 2's now).  Pilot 2's keys never reach the game's keyboard: they are its own key table's.
namespace {
void p1_key(int scan, bool down) {
    g_pilot[0].keys[scan] = down ? 1 : 0;
    if (g_live == 0) MemBase[data(kKeyTable) + (Bit32u)scan] = down ? 1 : 0;
}
// the next weapon with ammunition after the pilot's (slots 1-7, the number keys 1-7: scan codes 2-8)
void p2_next_weapon() {
    const Pilot &p = g_pilot[1];
    const int cur = (int)(g_live == 1 ? tv_r32(data(0xAD8E4)) : state_r32(p, 0xAD8E4));
    for (int k = 1; k <= 7; k++) {
        const int slot = (cur >= 1 && cur <= 7 ? cur - 1 + k : k - 1) % 7 + 1;
        const Bit32s ammo = (Bit32s)(g_live == 1 ? tv_r32(data(0xA7984) + 8 * (Bit32u)slot) : state_r32(p, 0xA7984 + 8 * (Bit32u)slot));
        if (ammo != 0 && slot != cur) { g_pulse = slot + 1; return; }
    }
}
}  // namespace

// Pilot 2 on the mouse (the user's layout): the game's own buttons (left fires, right the afterburner: VOX.INI's
// mouseLeftButton 0 and mouseRightButton 1, its actions' table 0x81C28), and the middle one ours: a click the next
// weapon, held and dragged up or down the speed (a press of its speed key for each 6 counts of the drag, up faster).
namespace {
bool p2_on_mouse() {
    return g_live >= 0 && (g_live == 1 ? tv_r32(data(0x64DD8)) : state_r32(g_pilot[1], 0x64DD8)) != 0;
}
}  // namespace

bool tv_split_mouse_button(int button, bool pressed) {
    if (g_live >= 0) wclog(2, "Terminal Velocity split: mouse button %d %s (pilot 2 %son the mouse)", button, pressed ? "down" : "up", p2_on_mouse() ? "" : "not ");
    if (button != 2 || !p2_on_mouse() || !tv_in_flight()) return false;
    if (pressed) {
        g_middle = true;
        g_middleMoved = false;
        g_middleDrag = 0;
    } else if (g_middle) {
        g_middle = false;
        if (!g_middleMoved) p2_next_weapon();
    }
    return true;
}

bool tv_split_mouse_motion(float xrel, float yrel) {
    (void)xrel;
    if (!g_middle || !p2_on_mouse()) return false;
    g_middleDrag += yrel;
    while (g_middleDrag <= -6) { g_middleDrag += 6; g_speedPulses = std::min(g_speedPulses + 1, 60); g_middleMoved = true; }
    while (g_middleDrag >= 6) { g_middleDrag -= 6; g_speedPulses = std::max(g_speedPulses - 1, -60); g_middleMoved = true; }
    return true;        // (the drag is not the ship's steering)
}

void tv_split_key_scan(int scan, bool pressed) {
    if (scan < 0 || scan >= (int)kKeyCount) return;
    g_p1Real[scan] = pressed ? 1 : 0;
    g_p1Event[scan] = 1;
}

bool tv_split_key_filter(int kbd, bool pressed) {
    if (g_live < 0 || !tv_in_flight()) return false;
    int p2 = -1;
    switch (kbd) {
    case KBD_w: p2 = 0x48; break;
    case KBD_s: p2 = 0x50; break;
    case KBD_a: p2 = 0x4B; break;
    case KBD_d: p2 = 0x4D; break;
    case KBD_q: p2 = 0x47; break;
    case KBD_e: p2 = 0x49; break;
    case KBD_leftshift: p2 = 0x39; break;
    case KBD_tab: p2 = 0x38; break;
    case KBD_t: p2 = 0x1E; break;
    case KBD_g: p2 = 0x2C; break;
    case KBD_r: if (pressed) p2_next_weapon(); return true;
    case KBD_y: p1_key(0x38, pressed); return true;
    case KBD_equals: p1_key(0x1E, pressed); return true;
    case KBD_minus: p1_key(0x2C, pressed); return true;
    default: return false;
    }
    tv_split_key(p2, pressed);
    return true;
}

// The objects' owners: each object's update (its AI, its mover) is made in the frames of the pilot nearest it, given
// two frames' time; in the other pilot's frames it is skipped (as a puppet's is in a net game).  An object changes
// hands when the other pilot is a fifth nearer.
namespace {
// a pilot's place (the live pilot's from the game's own places, the other's kept)
Bit32s pilot_pos(int who, int k) {
    return (Bit32s)(who == g_live ? tv_r32(data(0x7CA78) + 4 * (Bit32u)k) : state_r32(g_pilot[who], 0x7CA78 + 4 * (Bit32u)k));
}
double dist2_to(const Bit32s at[3], int who) {
    double d = 0;
    for (int k = 0; k < 3; k++) {
        const double v = ((double)at[k] - (double)pilot_pos(who, k)) / 65536.0;
        d += v * v;
    }
    return d;
}
}  // namespace

bool tv_split_update(int i) {
    if (g_live < 0 || i < 0) return false;
    if ((size_t)i >= g_owner.size()) g_owner.resize((size_t)i + 1, 0xFF);
    const Bit32u o = tv_object_addr(i);
    if (!o) return false;
    Bit32s at[3];
    for (int k = 0; k < 3; k++) at[k] = (Bit32s)tv_r32(o + 4 * (Bit32u)k);
    const double d[2] = { dist2_to(at, 0), dist2_to(at, 1) };
    Bit8u &w = g_owner[(size_t)i];
    if (w > 1) w = d[1] < d[0] ? 1 : 0;
    else if (d[1 - w] < 0.64 * d[w]) w = (Bit8u)(1 - w);
    if (w != g_live) { g_skipped++; return true; }
    g_owned[g_live]++;
    if (g_dtPilot) {
        g_dtObj = (Bit32s)tv_r32(data(0x7CF24));
        tv_w32(data(0x7CF24), (Bit32u)g_dtPilot);
    }
    return false;
}

// At the place where the game's net mode draws its other players: the other pilot's ship, where it is (its model,
// place and angles as its frame left them).
void tv_split_draw() {
    if (g_live < 0) return;
    const Pilot &o = g_pilot[1 - g_live];
    if (o.state.empty() || (Bit32s)state_r32(o, 0x7CED8) <= 0) return;
    const Bit32u model = state_r32(o, 0x7CEC4);
    if (!model) return;
    std::vector<Bit32u> scratch(6);
    for (int k = 0; k < 6; k++) scratch[k] = state_r32(o, 0x7CA78 + 4 * (Bit32u)k);
    tv_queue_call(TV_AT_DRAW, tv_fn(TV_FN_DRAW_MODEL), { TV_SCRATCH, model, 0x10000 }, scratch, nullptr, 0);
}

void tv_split_key(int scan, bool down) {
    if (scan < 0 || scan >= (int)kKeyCount) return;
    g_pilot[1].keys[scan] = down ? 1 : 0;
    if (g_live == 1) { MemBase[data(kKeyTable) + (Bit32u)scan] = down ? 1 : 0; g_keysWritten[scan] = down ? 1 : 0; }
}

}  // namespace wc
