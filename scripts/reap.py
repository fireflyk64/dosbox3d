#!/usr/bin/env python3
"""reap.py SECONDS cmd...: run cmd in its own session as a child subreaper; kill its group after SECONDS; reap all."""
import ctypes, os, signal, sys, time
libc = ctypes.CDLL(None); libc.prctl(36, 1, 0, 0, 0)   # PR_SET_CHILD_SUBREAPER
limit = float(sys.argv[1]); cmd = sys.argv[2:]
pid = os.fork()
if pid == 0:
    os.setsid(); os.execvp(cmd[0], cmd)
start = time.time(); status = 0
while True:
    try:
        p, st = os.waitpid(-1, os.WNOHANG)
    except ChildProcessError:
        break
    if p == pid: status = os.waitstatus_to_exitcode(st)
    if p == 0:
        if time.time() - start > limit:
            try: os.killpg(pid, signal.SIGKILL)
            except ProcessLookupError: pass
        time.sleep(0.2)
    if p == pid:
        try: os.killpg(pid, signal.SIGKILL)
        except ProcessLookupError: pass
sys.exit(status)
