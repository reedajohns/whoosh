"""Aim and zoom for USB cameras, using the standard camera controls every such camera shares."""
import ctypes
import re
import struct
import time
from pathlib import Path

ZOOM, PANTILT = 0x0B, 0x0D
SET, CUR, MIN, MAX, RES = 0x01, 0x81, 0x82, 0x83, 0x84
_lib, _goal = None, {}


def lib():
    global _lib
    if _lib is None:
        _lib = ctypes.CDLL(str(Path(__file__).parent / "usb.dylib"))
        _lib.usb_open.restype = ctypes.c_void_p
    return _lib


class Motor:
    """One camera, open for a single request."""

    def __init__(self, vid, pid):
        self.dev = None
        for i in range(64):
            ok, v, p = ctypes.c_int(), ctypes.c_uint16(), ctypes.c_uint16()
            d = lib().usb_open(i, ctypes.byref(ok), ctypes.byref(v), ctypes.byref(p))
            if not d:
                break
            if not ok.value:
                continue
            if (v.value, p.value) == (vid, pid):
                self.dev = ctypes.c_void_p(d)
                break
            lib().usb_close(ctypes.c_void_p(d))
        self.unit = self.dev and self.find_lens()

    def find_lens(self):
        """Interface and id of the part of the camera that zooms and turns."""
        buf = (ctypes.c_uint8 * 8192)()
        n = lib().usb_config(self.dev, buf, 8192)
        c, o, face = bytes(buf[:n]), 0, None
        while o + 1 < n and c[o]:
            d = c[o:o + c[o]]
            if d[1] == 4:
                face = d[2] if (d[5], d[6]) == (14, 1) else None
            elif d[1] == 0x24 and face is not None and d[2] == 2 and d[4:6] == b"\x01\x02":
                return d[3] << 8 | face
            o += c[o]
        return None

    def get(self, what, request, fmt):
        a = (ctypes.c_uint8 * struct.calcsize(fmt))()
        if self.unit is None or lib().usb_control(self.dev, 0xA1, request, what << 8, self.unit, a, len(a)):
            return None
        return struct.unpack(fmt, bytes(a))

    def set(self, what, fmt, *values):
        raw = struct.pack(fmt, *values)
        if lib().usb_control(self.dev, 0x21, SET, what << 8, self.unit, (ctypes.c_uint8 * len(raw))(*raw), len(raw)):
            raise OSError("the camera refused to move")

    def close(self):
        if self.dev:
            lib().usb_close(self.dev)

    def state(self):
        out = {}
        for what, fmt, names in ((ZOOM, "<H", ("zoom",)), (PANTILT, "<ii", ("pan", "tilt"))):
            now, lo, hi, step = (self.get(what, r, fmt) for r in (CUR, MIN, MAX, RES))
            if now and lo and hi:
                for i, k in enumerate(names):
                    if hi[i] > lo[i]:
                        out[k] = {"min": lo[i], "max": hi[i], "step": max(1, step[i] if step else 1), "value": now[i]}
        return out


def which(label):
    """Chrome adds the USB numbers to a camera's name, for example "OBSBOT Tail Air (3564:fef6)"."""
    m = re.search(r"\(([0-9a-f]{4}):([0-9a-f]{4})\)", label or "", re.I)
    return (int(m[1], 16), int(m[2], 16)) if m else None


def control(label, move=None):
    """Read where the camera points, after moving it when `move` has pan, tilt or zoom."""
    key = which(label)
    if not key:
        return {}
    m = Motor(*key)
    try:
        s = m.state() if m.unit is not None else {}
        if move and s:
            # While the motor is still turning, count from where it was sent.
            goal, at = _goal.get(key, ({}, 0))
            goal = goal if time.monotonic() - at < 3 else {}
            to = {k: goal.get(k, s[k]["value"]) for k in s}
            for k in s:
                if isinstance(move.get(k), (int, float)):
                    to[k] = int(max(s[k]["min"], min(s[k]["max"], move[k])))
            if "zoom" in s and "zoom" in move:
                m.set(ZOOM, "<H", to["zoom"])
            if "pan" in s and "tilt" in s and ("pan" in move or "tilt" in move):
                m.set(PANTILT, "<ii", to["pan"], to["tilt"])
            _goal[key] = (to, time.monotonic())
            for k in s:
                s[k]["value"] = to[k]
        return s
    finally:
        m.close()
