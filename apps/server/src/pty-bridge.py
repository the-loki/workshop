"""Runs a command (here: `hc attach`) in a pseudo-terminal and relays it over pipes.

stdin  -> keystrokes into the terminal
stdout <- raw terminal output
fd 3   -> control lines "<cols> <rows>\\n" that resize the terminal

Usage: python3 -I pty-bridge.py <cols> <rows> <command> [args...]
"""

import errno
import fcntl
import os
import pty
import select
import signal
import struct
import sys
import termios


def main() -> None:
    cols, rows, cmd = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3:]
    pid, master = pty.fork()
    if pid == 0:
        os.execvp(cmd[0], cmd)

    def resize(c: int, r: int) -> None:
        # Setting the size on the master sends SIGWINCH to the program on the other side.
        fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", r, c, 0, 0))

    resize(cols, rows)
    inputs = [master, 0, 3]
    control = b""
    try:
        while inputs:
            ready, _, _ = select.select(inputs, [], [])
            if master in ready:
                try:
                    data = os.read(master, 65536)
                except OSError as e:
                    if e.errno == errno.EIO:
                        break
                    raise
                if not data:
                    break
                os.write(1, data)
            if 0 in ready:
                data = os.read(0, 65536)
                if not data:
                    break
                os.write(master, data)
            if 3 in ready:
                data = os.read(3, 4096)
                if not data:
                    inputs.remove(3)
                    continue
                control += data
                while b"\n" in control:
                    line, control = control.split(b"\n", 1)
                    parts = line.split()
                    if len(parts) == 2:
                        resize(max(int(parts[0]), 2), max(int(parts[1]), 2))
    finally:
        # Ending `hc attach` only detaches the viewer; the terminal and its program keep running.
        try:
            os.kill(pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        os.waitpid(pid, 0)


if __name__ == "__main__":
    main()
