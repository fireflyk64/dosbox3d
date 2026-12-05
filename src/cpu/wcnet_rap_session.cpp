/*
 *  Raptor's session (wcnet_rap.h, docs/raptor.md).
 *
 *  A room of the lobby is an open one (docs/raptor.md section 11; the user, 2026-12-05: "drop-in-drop-out multiplayer
 *  ... If someone even the host leaves the others connected can still play"): every pilot linked to every other (its
 *  seat the room's), nobody's game the room's; a pilot comes and goes as it likes.  A TCP room (the native rigs) is a
 *  star as it was: seat 0 listens, the guests open a stream to it, it relays.
 *
 *  Each pilot sends its state (RapState) every frame of a wave, else ten times a second: where it is (the hangar, a
 *  wave and its frame), its ship and its shots.
 *
 *  The waves: nobody waits for anybody.  A pilot whose sector is chosen at the ship computer joins the wave another
 *  pilot flies (its run, its sector, wave and difficulty), the farthest one's; with none flying, it starts a run of its
 *  own, at the farthest wave any pilot here has come to ("the progress ... equal to the farthest someone is").  A
 *  pilot behind the farthest of its run (come in late, or a slow machine) is fast-forwarded: its frames neither drawn
 *  nor waited for, its ship unhurt, until it is level (wcnet_rap.cpp).  Two runs of the same wave become one: the
 *  farthest's.  Each pilot's damage to the enemies (by their index in the wave's script) and to the ground is told and
 *  taken off the same enemy or tile everywhere, kept for the wave for an enemy not here yet; a pilot coming into a run
 *  is sent every hit of it so far by the run's lowest seat.  The money is only the killer's.
 *
 *  A pilot blown up (RapDead): by the room's rule, the word of its lowest seat present (WCRAPOUT, the page's "Shot
 *  down" choice; the user, 2026-12-05: "a room toggle if one ship out is everyone or just one.  It defaults to just the
 *  person who crashed is out"), only that pilot is out -- the others fly on, and it joins them again at its next launch,
 *  caught up -- or everybody in its run is blown up with it (all).
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <string>
#include <vector>
#include <algorithm>
#include <map>
#include <math.h>
#include "wcnet_rap.h"
#include "wcnet_transport.h"
#include "wcnet_lobby.h"
#include "wcnet_log.h"
#include "wc_net.h"
#include "net_config.h"
#include "pic.h"
#include "dos_inc.h"

extern std::string incoming_text;   // the line the emulator draws over the picture (sdlmain.cpp)

namespace wc {

namespace {

enum {
    kMaxSeats = 4,
    kHelloWaitMs = 20000,
    kPollMs = 10,
    kLinkEveryMs = 500,             // (an open room) links to the room's pilots tried this often
    kStateEveryMs = 100,            // out of a wave
    kStaleMs = 1500,                // a report older than this: the pilot not counted (its run, drawing)
    kMaxShots = 40,
    kBehindFrames = 12,             // this far behind the run's farthest: fast-forwarded ...
    kLevelFrames = 2,               // ... until this near
    kMergeFrames = 90,              // two runs of one wave become one while the farther is at most this far in
    kMaxRunHits = 8192,             // the run's hits kept (enemies by index, the map's spots), for a newcomer
};
const double kFrameMs = 1000.0 * 3 / 70;    // (a frame: 3 of FRAME_COUNT's 70 a second: 23.3 frames a second)

struct Peer {
    Connection conn;
    int player;
    std::string callsign;
    bool hello, helloSent;
    Peer() : player(-1), hello(false), helloSent(false) {}
};

struct Remote {
    bool known;
    std::string callsign;
    double at;
    Bit32u run, frame;
    int game, plrdiff;
    Bit32u diff;
    bool inWave, drawn;
    int allOut;                     // its hello's all_out (-1: not said)
    int x, y, shield, bank;
    Bit32u pic;
    std::vector<Bit32u> shots;
    Remote() : known(false), at(-1e9), run(0), frame(0), game(-1), plrdiff(0), diff(0), inWave(false), drawn(false),
               allOut(-1), x(0), y(0), shield(0), bank(3), pic(0) {}
};

struct RapNet {
    bool host;                      // a TCP star's hub
    bool mesh;                      // an open room of the lobby: everybody linked to everybody
    bool allOut;                    // our word on the room's rule (WCRAPOUT=all): one shot down, everybody out
    int self, seats;
    std::string callsign;
    Listener *listener;
    std::vector<Peer *> peers;
    Remote remotes[kMaxSeats];
    double linkedAt;
    RapNet() : host(false), mesh(false), allOut(false), self(-1), seats(2), listener(NULL), linkedAt(-1e9) {}
    ~RapNet() {
        for (size_t i = 0; i < peers.size(); i++) delete peers[i];
        delete listener;
    }
};

RapNet *g_net = NULL;
double g_nextTryMs = 0, g_pollAt = 0, g_stateAt = -1e9, g_noticeAt = -1;
bool g_tried = false;
Bit32u g_runSerial = 0;         // our runs
// the wave flown together
Bit32u g_run = 0;
bool g_inWave = false;
Bit32u g_lastFrameSent = 0xFFFFFFFFu;
std::vector<Bit32u> g_hitsOut;  // (index, damage) pairs not yet sent
std::map<Bit32u, Bit32u> g_runHits;     // the run's hits, everybody's, by the enemy's index or the map's spot (|kTileFlag)
bool g_deadIn = false;          // another pilot blown up: ours at the next frame
bool g_deadOut = false;         // ours blown up (told)
bool g_catching = false;        // fast-forwarded: behind the run's farthest
bool g_wasIn[kMaxSeats];        // each seat in our run at our last look (a newcomer to it is sent the run's hits)
unsigned g_drawn = 0;

void notice(const std::string &text) {
    incoming_text = text;
    g_noticeAt = PIC_FullIndex();
    wclog(1, "Raptor: %s", text.c_str());
}

bool configured() {
    const char *off = getenv("WCNET");
    if (off && off[0] == '0') return false;
    if (getenv("WCSOLO") && getenv("WCSOLO")[0] == '1') return false;
    return getenv("WCROOM") || getenv("WCHOST") || getenv("WCPORT");
}

// WCRAPOUT: "all" (one pilot shot down blows up everybody in its run), else only that pilot is out (the default)
bool all_out_from_env() {
    const char *env = getenv("WCRAPOUT");
    return env && !strcmp(env, "all");
}

std::string own_callsign() {
    const char *env = getenv("WCCALLSIGN");
    return env && env[0] ? env : "Pilot";
}

void send_hello(Peer *p) {
    if (p->helloSent) return;
    p->helloSent = true;
    NetworkMessage msg;
    RapHello *h = msg.mutable_rap_hello();
    h->set_callsign(g_net->callsign);
    h->set_player((Bit32u)g_net->self);
    h->set_seats((Bit32u)g_net->seats);
    h->set_mesh(true);
    h->set_all_out(g_net->allOut);
    p->conn.send(msg);
}

bool start() {
    net_config.reset_from_env();
    RapNet *n = new RapNet();
    n->callsign = own_callsign();
    n->allOut = all_out_from_env();
    n->seats = net_config.lobby_players > 0 ? std::min((int)kMaxSeats, net_config.lobby_players) : 2;
    std::string where;
    bool client;
    if (net_config.use_lobby()) {
#ifdef C_LOBBYLINK
        if (!g_lobby) g_lobby = LobbyHub::join(net_config);
        if (!g_lobby) {
            delete n;
            return false;
        }
        if (g_lobby->max_players() > 0) n->seats = std::min((int)kMaxSeats, g_lobby->max_players());
        where = "room " + g_lobby->code();
        n->mesh = g_lobby->self_id() >= 0 && g_lobby->self_id() < kMaxSeats;
        if (!n->mesh) {
            wclog(0, "Raptor: our seat %d in %s is past the %d this game keeps", g_lobby->self_id(), where.c_str(), (int)kMaxSeats);
            delete n;
            return false;
        }
        client = false;
#else
        delete n;
        return false;
#endif
    } else {
#ifdef __EMSCRIPTEN__
        wclog(0, "Raptor: the browser build has no TCP transport: set WCROOM (a room code) to play");
        delete n;
        return false;
#endif
        client = net_config.host && net_config.host[0];
        where = client ? std::string(net_config.host) + ":" + net_config.portstr : std::string("port ") + net_config.portstr;
    }
    if (client) {
        Stream *s = tcp_connect(net_config.host, net_config.portstr);
        if (!s) {
            wclog(0, "Raptor: could not reach the host at %s", where.c_str());
            delete n;
            return false;
        }
        Peer *p = new Peer();
        p->conn.adopt(s);
        p->player = 0;
        n->peers.push_back(p);
        NetworkMessage msg;
        msg.mutable_rap_hello()->set_callsign(n->callsign);
        msg.mutable_rap_hello()->set_all_out(n->allOut);
        p->conn.send(msg);
    } else {
        Listener *l = NULL;
#ifdef C_LOBBYLINK
        if (g_lobby) l = g_lobby->make_listener();
        else
#endif
            l = tcp_listen(net_config.portstr);
        if (!l) {
            wclog(0, "Raptor: could not listen on %s", where.c_str());
            delete n;
            return false;
        }
        n->listener = l;
#ifdef C_LOBBYLINK
        if (n->mesh) n->self = g_lobby->self_id();
        else
#endif
        {
            n->host = true;
            n->self = 0;
        }
    }
    g_net = n;
    wclog(1, "Raptor: %s at %s, %d seats, callsign %s, shot down: %s", n->mesh ? "OPEN ROOM" : n->host ? "HOST" : "GUEST", where.c_str(),
          n->seats, n->callsign.c_str(), n->allOut ? "everybody out" : "only that pilot out");
    if (n->mesh) {
        char line[96];
        snprintf(line, sizeof(line), "In %s as pilot %d of %d: fly with whoever is here", where.c_str(), n->self + 1, n->seats);
        notice(line);
    } else if (n->host) {
        notice("Room open: the others fly your waves with you");
    }
    return true;
}

int free_player() {
    for (int p = 1; p < g_net->seats; p++) {
        bool taken = false;
        for (size_t i = 0; i < g_net->peers.size() && !taken; i++) taken = g_net->peers[i]->player == p;
        if (!taken) return p;
    }
    return -1;
}

// (a TCP star's hub) a guest's message to the other guests; an open room relays nothing: everybody hears everybody
template <class Send> void relay(Peer *from, Send send) {
    if (!g_net->host) return;
    for (size_t i = 0; i < g_net->peers.size(); i++) {
        Peer *to = g_net->peers[i];
        if (to != from && to->hello && to->conn.is_open()) send(to);
    }
}

void send_all(NetworkMessage &msg, bool bestEffort) {
    for (size_t i = 0; i < g_net->peers.size(); i++) {
        Peer *to = g_net->peers[i];
        if (!to->hello || !to->conn.is_open()) continue;
        if (bestEffort) to->conn.send_best_effort(msg); else to->conn.send(msg);
    }
}

// whose a message is: the link's (an open room, a star's hub), else the one the hub's relay says
bool direct() { return g_net->host || g_net->mesh; }
int seat_of(const Peer *p, bool has, Bit32u player) { return direct() ? p->player : has ? (int)player : 0; }

bool fresh(const Remote &r) { return r.known && PIC_FullIndex() - r.at < kStaleMs; }
// a pilot's frame of its wave now, by its last word
double frame_now(const Remote &r) { return r.frame + std::min(PIC_FullIndex() - r.at, 500.0) / kFrameMs; }

void take_state(const RapState &st, int seat) {
    if (seat < 0 || seat >= kMaxSeats || seat == g_net->self) return;
    Remote &r = g_net->remotes[seat];
    const bool wasIn = r.inWave && r.run && PIC_FullIndex() - r.at < kStaleMs;
    r.known = true;
    r.at = PIC_FullIndex();
    r.run = st.run();
    r.frame = st.frame();
    r.game = st.game();
    r.diff = st.diff();
    r.plrdiff = st.plrdiff();
    r.inWave = st.in_wave();
    r.drawn = st.drawn();
    r.x = st.x();
    r.y = st.y();
    r.pic = st.pic();
    r.bank = st.has_bank() ? (int)st.bank() : 3;
    r.shield = st.shield();
    r.shots.assign(st.shot().begin(), st.shot().end());
    if (!direct() && st.has_callsign()) r.callsign = wc_shown_text(st.callsign(), kWcCallsignMost);
    if (r.inWave && r.run && !wasIn) wclog(1, "Raptor: %s flies run %08x (sector %d wave %d) at frame %u", r.callsign.c_str(), r.run, r.game >> 4, r.game & 15, r.frame);
}

void keep_hits(const std::vector<std::pair<int, int> > &hits) {
    for (size_t i = 0; i < hits.size(); i++) {
        std::map<Bit32u, Bit32u>::iterator it = g_runHits.find((Bit32u)hits[i].first);
        if (it != g_runHits.end()) it->second += (Bit32u)hits[i].second;
        else if (g_runHits.size() < kMaxRunHits) g_runHits[(Bit32u)hits[i].first] = (Bit32u)hits[i].second;
    }
}

void handle(Peer *p, NetworkMessage &msg) {
    if (msg.has_rap_hello()) {
        const RapHello &h = msg.rap_hello();
        // (another player's bytes, of any length: kept, shown and logged as a callsign's printable characters)
        const std::string callsign = wc_shown_text(h.callsign(), kWcCallsignMost);
        if (g_net->mesh) {
            if (p->hello) return;
            p->hello = true;
            p->callsign = callsign;
            g_net->remotes[p->player] = Remote();
            g_net->remotes[p->player].callsign = callsign;
            g_net->remotes[p->player].allOut = h.has_all_out() ? (int)h.all_out() : -1;
            send_hello(p);
            notice(callsign + " is in the room as pilot " + std::to_string(p->player + 1));
        } else if (g_net->host) {
            if (p->hello) return;
            const int player = free_player();
            if (player < 0) {
                wclog(1, "Raptor: %s came in with no seat left: turned away", callsign.c_str());
                p->conn.close();
                return;
            }
            p->player = player;
            p->callsign = callsign;
            p->hello = true;
            g_net->remotes[player] = Remote();
            g_net->remotes[player].callsign = callsign;
            g_net->remotes[player].allOut = h.has_all_out() ? (int)h.all_out() : -1;
            NetworkMessage reply;
            reply.mutable_rap_hello()->set_callsign(g_net->callsign);
            reply.mutable_rap_hello()->set_all_out(g_net->allOut);
            reply.mutable_rap_hello()->set_player((Bit32u)player);
            reply.mutable_rap_hello()->set_seats((Bit32u)g_net->seats);
            p->conn.send(reply);
            char line[160];
            snprintf(line, sizeof(line), "%s joined as pilot %d of %d", p->callsign.c_str(), player + 1, g_net->seats);
            notice(line);
        } else {
            // (the hub's word for our seat: one of the seats kept here, as an index must be)
            if (h.has_player() && (h.player() < 1 || h.player() >= (Bit32u)kMaxSeats)) {
                wclog(1, "Raptor: the host gave us seat %u, past the %d we keep: left", (unsigned)h.player(), (int)kMaxSeats);
                p->conn.close();
                return;
            }
            p->callsign = callsign;
            p->hello = true;
            g_net->self = h.has_player() ? (int)h.player() : 1;
            if (h.has_seats() && h.seats() >= 2) g_net->seats = (int)std::min((Bit32u)kMaxSeats, h.seats());
            g_net->remotes[0].callsign = callsign;
            g_net->remotes[0].allOut = h.has_all_out() ? (int)h.all_out() : -1;
            char line[160];
            snprintf(line, sizeof(line), "In %s's room as pilot %d of %d", p->callsign.c_str(), g_net->self + 1, g_net->seats);
            notice(line);
        }
    } else if (msg.has_rap_state()) {
        if (!p->hello) return;
        // (a pilot tells kMaxShots shots, three values each and a few more; every one is drawn each frame, and relayed)
        if (msg.rap_state().shot_size() > 4 * kMaxShots) return;
        const int seat = seat_of(p, msg.rap_state().has_player(), msg.rap_state().player());
        if (direct() && seat >= 0 && seat < kMaxSeats) g_net->remotes[seat].callsign = p->callsign;
        take_state(msg.rap_state(), seat);
        if (g_net->host) {
            NetworkMessage out;
            *out.mutable_rap_state() = msg.rap_state();
            out.mutable_rap_state()->set_player((Bit32u)seat);
            // (a guest knows the other guests' names by the hub's relays, those out of a wave: ten a second)
            if (!msg.rap_state().in_wave()) out.mutable_rap_state()->set_callsign(p->callsign);
            else out.mutable_rap_state()->clear_callsign();
            relay(p, [&](Peer *to) { to->conn.send_best_effort(out); });
        }
    } else if (msg.has_rap_hits()) {
        if (!p->hello) return;
        const RapHits &h = msg.rap_hits();
        // (a catch-up is a newcomer's alone: the others have every hit of it)
        const bool ours = !h.catchup() || (int)h.catchup() == g_net->self + 1;
        if (ours && h.run() && h.run() == g_run && g_inWave) {
            std::vector<std::pair<int, int> > hits;
            for (int i = 0; i + 1 < h.hit_size() && i < 2 * kMaxRunHits; i += 2) hits.push_back(std::make_pair((int)h.hit(i), (int)h.hit(i + 1)));
            rap_take_hits(hits);
            keep_hits(hits);
            if (h.catchup()) wclog(1, "Raptor: the run's %d hits so far taken (a catch-up)", (int)hits.size());
        }
        if (g_net->host) {
            NetworkMessage out;
            *out.mutable_rap_hits() = h;
            out.mutable_rap_hits()->set_player((Bit32u)p->player);
            relay(p, [&](Peer *to) { to->conn.send(out); });
        }
    } else if (msg.has_rap_dead()) {
        if (!p->hello) return;
        const RapDead &d = msg.rap_dead();
        const int seat = seat_of(p, d.has_player(), d.player());
        const std::string who = seat >= 0 && seat < kMaxSeats && !g_net->remotes[seat].callsign.empty() ? g_net->remotes[seat].callsign : std::string("A pilot");
        if (d.run() && d.run() == g_run && g_inWave && !g_deadIn && !g_deadOut) {
            if (d.all()) {
                g_deadIn = true;
                notice(who + " was shot down: the wave is over for everybody (this room's rule)");
            } else {
                notice(who + " was shot down: the others fly on, and " + who + " comes back in at the next launch");
            }
        }
        if (g_net->host) {
            NetworkMessage out;
            *out.mutable_rap_dead() = d;
            out.mutable_rap_dead()->set_player((Bit32u)seat);
            relay(p, [&](Peer *to) { to->conn.send(out); });
        }
    }
}

// (an open room) a link to every pilot in the room whose channel is up and who has none from us yet (a pilot that says
// something first is taken by the listener instead), as Privateer's open rooms do (wcnet_priv_session.cpp)
void link_mesh() {
#ifdef C_LOBBYLINK
    if (!g_lobby) return;
    for (int s = 0; s < g_net->seats && s < kMaxSeats; s++) {
        if (s == g_net->self) continue;
        bool have = false;
        for (size_t i = 0; i < g_net->peers.size() && !have; i++) have = g_net->peers[i]->player == s && g_net->peers[i]->conn.is_open();
        if (have || !g_lobby->peer_up(s)) continue;
        Stream *st = g_lobby->open_peer(s, 0);
        if (!st) continue;
        Peer *p = new Peer();
        p->player = s;
        p->conn.adopt(st);
        g_net->peers.push_back(p);
        wclog(1, "Raptor: linked with pilot %d", s + 1);
        send_hello(p);
    }
#endif
}

void poll_peers() {
    if ((g_net->host || g_net->mesh) && g_net->listener) {
        for (int n = 0; n < 4; n++) {
            Stream *s = g_net->listener->accept(false);
            if (!s) break;
            Peer *p = new Peer();
            if (g_net->mesh) p->player = s->room_seat();
            p->conn.adopt(s);
            g_net->peers.push_back(p);
            wclog(1, "Raptor: a %s at %s", g_net->mesh ? "pilot" : "guest", s->describe().c_str());
            if (g_net->mesh) {
                bool twice = false;     // (a link of this seat's already: ours to it)
                for (size_t i = 0; i + 1 < g_net->peers.size() && !twice; i++) twice = g_net->peers[i]->player == p->player && g_net->peers[i]->conn.is_open();
                if (p->player < 0 || p->player >= kMaxSeats || p->player == g_net->self || twice) p->conn.close();
                else send_hello(p);
            }
        }
    }
    const double now = PIC_FullIndex();
    if (g_net->mesh && now - g_net->linkedAt >= kLinkEveryMs) {
        g_net->linkedAt = now;
        link_mesh();
    }
    for (size_t i = 0; i < g_net->peers.size(); i++) {
        Peer *p = g_net->peers[i];
        NetworkMessage msg;
        for (int n = 0; n < 64; n++) {
            RecvStatus st = p->conn.poll(CAT_GAME, msg);
            if (!st.ok()) {
                if (st.failed()) p->conn.close();
                break;
            }
            handle(p, msg);
        }
        for (int n = 0; n < 64 && p->conn.is_open(); n++) {
            RecvStatus st = p->conn.poll_best_effort(msg);
            if (!st.ok()) break;
            handle(p, msg);
        }
    }
    for (size_t i = 0; i < g_net->peers.size();) {
        Peer *p = g_net->peers[i];
        if (p->conn.is_open()) {
            i++;
            continue;
        }
        if (p->hello) {
            notice(p->callsign + (direct() ? " left the room" : " (the host) is gone: the room is closed"));
            if (p->player >= 0 && p->player < kMaxSeats) g_net->remotes[p->player] = Remote();
        }
        delete p;
        g_net->peers.erase(g_net->peers.begin() + i);
    }
}

// The room's rule for a pilot shot down: the word of its lowest seat present (ours, if no lower seat is here)
bool room_all_out() {
    int low = g_net->self < 0 ? 0 : g_net->self;
    bool all = g_net->allOut;
    for (size_t i = 0; i < g_net->peers.size(); i++) {
        const Peer *p = g_net->peers[i];
        const int s = direct() ? p->player : 0;
        if (!p->hello || !p->conn.is_open() || s < 0 || s >= kMaxSeats || s >= low) continue;
        if (g_net->remotes[s].allOut < 0) continue;
        low = s;
        all = g_net->remotes[s].allOut > 0;
    }
    return all;
}

// the pilots with us in the room (said hello)
int others() {
    if (!g_net) return 0;
    int n = 0;
    for (size_t i = 0; i < g_net->peers.size(); i++) n += g_net->peers[i]->hello && g_net->peers[i]->conn.is_open();
    return direct() ? n : (n ? std::max(1, n) : 0);
}

void send_state(double now) {
    RapLocal l;
    rap_local(&l);
    NetworkMessage msg;
    RapState *st = msg.mutable_rap_state();
    st->set_player((Bit32u)(g_net->self < 0 ? 0 : g_net->self));
    st->set_launch(0);
    st->set_game(l.game >= 0 ? l.game * 16 + l.wave : -1);
    st->set_diff(l.diff);
    st->set_plrdiff(l.plrdiff);
    st->set_run(g_run);
    st->set_in_wave(l.inWave);
    st->set_frame(l.frame);
    st->set_x(l.x);
    st->set_y(l.y);
    st->set_pic(l.pic);
    st->set_bank((Bit32u)l.bank);
    st->set_drawn(l.drawn);
    st->set_shield(l.shield);
    if (l.inWave && g_run) {
        std::vector<Bit32u> shots;
        rap_shots(shots, kMaxShots);
        for (size_t i = 0; i < shots.size(); i++) st->add_shot(shots[i]);
    }
    send_all(msg, true);
    g_stateAt = now;
}

// Can this game fly a sector?  The shareware has Bravo only (FILE0001.GLB); Tango is the registered game's
// FILE0002.GLB, the Outer Regions its FILE0003.GLB and FILE0004.GLB.  (A sector without its files would end the program
// at its load.)
bool have_sector(int sector) {
    return sector <= 0 || (sector == 1 ? DOS_FileExists("FILE0002.GLB") : DOS_FileExists("FILE0003.GLB") && DOS_FileExists("FILE0004.GLB"));
}

// The farthest pilot flying a wave we can fly (its run's): its seat, or -1
int farthest_flying() {
    int best = -1;
    double bestFrame = -1;
    for (int s = 0; s < kMaxSeats; s++) {
        if (s == g_net->self) continue;
        const Remote &r = g_net->remotes[s];
        if (!fresh(r) || !r.inWave || !r.run || r.game < 0 || !have_sector(r.game >> 4)) continue;
        const double f = frame_now(r);
        if (best < 0 || f > bestFrame || (f == bestFrame && r.run < g_net->remotes[best].run)) {
            best = s;
            bestFrame = f;
        }
    }
    return best;
}

std::string name_of(int seat) {
    const std::string &n = g_net->remotes[seat].callsign;
    return n.empty() ? "pilot " + std::to_string(seat + 1) : n;
}

// a run taken (ours from now): its hits so far come from the run's lowest seat
void take_run(Bit32u run) {
    if (run != g_run) g_runHits.clear();
    g_run = run;
    for (int s = 0; s < kMaxSeats; s++) g_wasIn[s] = false;
}

// In a wave: two runs of the same wave become the farthest's (two pilots launched at once); a pilot come into our run
// is sent its hits so far by the run's lowest seat (ourselves, if no lower seat of the run is here)
void run_think() {
    RapLocal l;
    rap_local(&l);
    if (!g_inWave || !g_run || !l.inWave) return;
    const int ours = l.game * 16 + l.wave;
    for (int s = 0; s < kMaxSeats; s++) {
        if (s == g_net->self) continue;
        const Remote &r = g_net->remotes[s];
        if (!fresh(r) || !r.inWave || !r.run || r.run == g_run || r.game != ours) continue;
        const double f = frame_now(r);
        const bool theirs = f > l.frame + kLevelFrames || (fabs(f - l.frame) <= kLevelFrames && r.run < g_run);
        if (theirs && f < kMergeFrames + l.frame) {
            wclog(1, "Raptor: %s flies this wave too (run %08x, frame %.0f; ours %08x at %u): one run, theirs", name_of(s).c_str(), r.run, f, g_run, l.frame);
            take_run(r.run);
            break;
        }
    }
    // newcomers to our run
    for (int s = 0; s < kMaxSeats; s++) {
        if (s == g_net->self) continue;
        const Remote &r = g_net->remotes[s];
        const bool in = fresh(r) && r.inWave && r.run == g_run;
        if (in && !g_wasIn[s]) {
            int low = g_net->self;
            for (int t = 0; t < kMaxSeats; t++) {
                if (t == s || t == g_net->self) continue;
                const Remote &o = g_net->remotes[t];
                if (fresh(o) && o.inWave && o.run == g_run && t < low) low = t;
            }
            if (low == g_net->self && !g_runHits.empty()) {
                NetworkMessage msg;
                RapHits *h = msg.mutable_rap_hits();
                h->set_player((Bit32u)g_net->self);
                h->set_run(g_run);
                h->set_catchup((Bit32u)s + 1);
                for (std::map<Bit32u, Bit32u>::const_iterator it = g_runHits.begin(); it != g_runHits.end(); ++it) {
                    h->add_hit(it->first);
                    h->add_hit(it->second);
                }
                send_all(msg, false);
                wclog(1, "Raptor: %s came into our run: its %d hits so far sent", name_of(s).c_str(), (int)g_runHits.size());
            }
        }
        g_wasIn[s] = in;
    }
}

}  // namespace

void rap_session_tick() {
    const double now = PIC_FullIndex();
    if (!g_net) {
        if (g_tried && now < g_nextTryMs) return;
        g_tried = true;
        g_nextTryMs = now + 10000;
        if (!configured() || !start()) return;
    }
    if (now - g_pollAt >= kPollMs) {
        g_pollAt = now;
        poll_peers();
        if (!direct() && g_net->peers.empty()) {
            rap_session_shutdown();     // (a TCP star's hub gone: tried again later, as at the start)
            return;
        }
        run_think();
    }
    // our state: every frame of a wave, else ten times a second
    RapLocal l;
    rap_local(&l);
    if ((l.inWave && l.frame != g_lastFrameSent) || now - g_stateAt >= kStateEveryMs) {
        g_lastFrameSent = l.frame;
        send_state(now);
    }
    if (!g_hitsOut.empty()) {
        NetworkMessage msg;
        RapHits *h = msg.mutable_rap_hits();
        h->set_player((Bit32u)(g_net->self < 0 ? 0 : g_net->self));
        h->set_run(g_run);
        for (size_t i = 0; i < g_hitsOut.size(); i++) h->add_hit(g_hitsOut[i]);
        g_hitsOut.clear();
        send_all(msg, false);
    }
    if (g_deadIn && g_inWave) rap_blow_up();
    if (g_noticeAt > 0 && now - g_noticeAt > 6000) {
        incoming_text.clear();
        g_noticeAt = -1;
    }
}

void rap_session_shutdown() {
    if (!g_net) return;
    wclog(1, "Raptor: session closed");
    delete g_net;
    g_net = NULL;
    g_tried = false;
    g_inWave = g_catching = false;
    g_run = 0;
}

bool rap_session_active() { return others() > 0; }

// The sector chosen at the ship computer: the wave flown is the farthest pilot's that flies one (its run), else one of
// our own at the farthest wave anybody here has come to in this sector.  Nobody is waited for: never held.
bool rap_session_launch_arrive() {
    if (!g_net) {
        g_run = 0;
        return false;
    }
    const int far = farthest_flying();
    if (far >= 0) {
        const Remote &r = g_net->remotes[far];
        take_run(r.run);
        rap_set_wave(r.game >> 4, r.game & 15, r.diff, r.plrdiff);
        char line[160];
        snprintf(line, sizeof(line), "Joining %s's wave (sector %d, wave %d): catching up", name_of(far).c_str(), (r.game >> 4) + 1, (r.game & 15) + 1);
        notice(line);
        return false;
    }
    RapLocal l;
    rap_local(&l);
    int wave = l.wave, from = -1;
    for (int s = 0; s < kMaxSeats; s++) {
        if (s == g_net->self) continue;
        const Remote &r = g_net->remotes[s];
        if (fresh(r) && r.game >= 0 && (r.game >> 4) == l.game && (r.game & 15) > wave) {
            wave = r.game & 15;
            from = s;
        }
    }
    if (from >= 0) {
        rap_set_wave(l.game, wave, l.diff, l.plrdiff);
        notice(name_of(from) + " has come farther: flying wave " + std::to_string(wave + 1));
    }
    take_run(((Bit32u)(g_net->self + 1) << 24) | (++g_runSerial & 0xFFFFFF));
    wclog(1, "Raptor: our own run %08x: sector %d wave %d", g_run, l.game, wave);
    return false;
}

bool rap_session_launch_go() { return true; }      // (never held: rap_session_launch_arrive)

void rap_session_wave_start() {
    g_inWave = true;
    g_deadIn = g_deadOut = false;
    g_catching = false;
    g_hitsOut.clear();
    if (g_run) wclog(1, "Raptor: the wave begins (run %08x)", g_run);
}

void rap_session_wave_end() {
    g_inWave = false;
    g_deadIn = false;
    g_catching = false;
    if (g_run) wclog(1, "Raptor: our wave is over (run %08x)", g_run);
    g_run = 0;
    g_runHits.clear();
    if (g_net) send_state(PIC_FullIndex());
}

Bit32u rap_session_run() { return g_net ? g_run : 0; }

int rap_session_seat() { return g_net && g_net->self > 0 ? g_net->self : 0; }

bool rap_session_hold_frame(Bit32u) { return false; }     // (nobody waits for anybody: the laggard catches up)

// Fast-forwarded (its frames neither drawn nor waited for, its ship unhurt): behind the farthest pilot of our run by
// kBehindFrames, until within kLevelFrames
bool rap_session_catching(Bit32u frame) {
    if (!g_net || !g_run || !g_inWave) return g_catching = false;
    double far = -1;
    int who = -1;
    for (int s = 0; s < kMaxSeats; s++) {
        if (s == g_net->self) continue;
        const Remote &r = g_net->remotes[s];
        if (!fresh(r) || !r.inWave || r.run != g_run) continue;
        const double f = frame_now(r);
        if (f > far) {
            far = f;
            who = s;
        }
    }
    const double behind = far - frame;
    const bool was = g_catching;
    g_catching = who >= 0 && (was ? behind > kLevelFrames : behind > kBehindFrames);
    if (g_catching && !was) {
        wclog(1, "Raptor: %.0f frames behind %s: fast-forwarding", behind, name_of(who).c_str());
        incoming_text = "Catching up with " + name_of(who) + "...";
        g_noticeAt = PIC_FullIndex();
    } else if (!g_catching && was) {
        wclog(1, "Raptor: level with the others at frame %u", frame);
        incoming_text.clear();
    }
    return g_catching;
}

void rap_session_damage(int index, int damage) {
    if (g_hitsOut.size() < 1024) {
        g_hitsOut.push_back((Bit32u)index);
        g_hitsOut.push_back((Bit32u)damage);
    }
    std::vector<std::pair<int, int> > one(1, std::make_pair(index, damage));
    keep_hits(one);
}

void rap_session_dead() {
    if (!g_net || !g_run) return;
    NetworkMessage msg;
    msg.mutable_rap_dead()->set_player((Bit32u)(g_net->self < 0 ? 0 : g_net->self));
    msg.mutable_rap_dead()->set_run(g_run);
    const bool all = room_all_out();
    msg.mutable_rap_dead()->set_all(all);
    send_all(msg, false);
    g_deadOut = true;
    wclog(1, "Raptor: our ship blown up: %s (run %08x)", all ? "the wave is over for everybody (the room's rule)" : "the others fly on", g_run);
    if (!all && others() > 0) notice("Shot down: the others fly on; you join them again at your next launch");
}

void rap_session_draw() {
    if (!g_net || !g_run) return;
    for (int s = 0; s < kMaxSeats; s++) {
        if (s == g_net->self) continue;
        const Remote &r = g_net->remotes[s];
        if (!fresh(r) || r.run != g_run || !r.inWave) continue;
        rap_draw_shots(r.shots, r.x, r.y);
        if (r.drawn) {
            rap_draw_flames(r.bank, r.x, r.y);
            rap_draw_ship(r.pic, r.x, r.y, s);
            g_drawn++;
        }
    }
}

void rap_session_shadows() {
    if (!g_net || !g_run) return;
    for (int s = 0; s < kMaxSeats; s++) {
        if (s == g_net->self) continue;
        const Remote &r = g_net->remotes[s];
        if (fresh(r) && r.run == g_run && r.inWave && r.drawn) rap_add_shadow(r.pic, r.x, r.y);
    }
}

unsigned rap_session_drawn() {
    const unsigned n = g_drawn;
    g_drawn = 0;
    return n;
}

}  // namespace wc
