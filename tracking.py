"""Who is who. Roboflow's BoT-SORT tracker follows each person, and clothing colours keep names right when people cross or step out."""
import itertools

import cv2
import numpy as np
import supervision as sv
from trackers import BoTSORTTracker

ids = itertools.count(1)  # shared by every connection, so an old number is never handed to someone else


def look(hsv, mask, box):
    """Colour fingerprint of the clothes: chest and legs separately, without the head."""
    x0, y0, x1, y1 = (int(v) for v in box)
    h, out = y1 - y0, []
    for a, b in ((0.18, 0.52), (0.52, 0.92)):
        ya, yb = y0 + int(h * a), y0 + int(h * b)
        px = hsv[ya:yb, x0:x1][mask[ya:yb, x0:x1]]
        if len(px) < 40:
            return None
        hue, sat, val = px[:, 0].astype(int), px[:, 1].astype(int), px[:, 2].astype(int)
        grey = sat < 60
        bins = np.where(grey, 24 + val // 52, (hue // 15) % 12 + 12 * (val > 128))
        # Vivid pixels say more than dull ones.
        c = np.bincount(bins, minlength=29)[:29] / len(px)
        c = c + 0.15 * (np.roll(c, 1) + np.roll(c, -1))
        out.append(c / c.sum())
    return np.sqrt(np.stack(out))


def alike(a, b):
    return 0.0 if a is None or b is None else float((a * b).sum(1).mean())


def iou(a, b):
    w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    if w <= 0 or h <= 0:
        return 0.0
    area = lambda r: (r[2] - r[0]) * (r[3] - r[1])
    return w * h / (area(a) + area(b) - w * h)


class Person:
    def __init__(self):
        self.id, self.look, self.clear, self.seen, self.box = next(ids), None, 0, 0.0, None


class People:
    def __init__(self, conf):
        self.conf = conf
        self.tracker = BoTSORTTracker(lost_track_buffer=45, frame_rate=30, track_activation_threshold=0.6, high_conf_det_threshold=0.6,
                                      minimum_consecutive_frames=2, minimum_iou_threshold_first_assoc=0.1, enable_cmc=False)
        self.who, self.known, self.met, self.doubt, self.last = {}, {}, {}, {}, None

    def update(self, boxes, confs, masks, bgr, t):
        """One id per box. 0 means the box is not a confirmed person yet."""
        n = len(boxes)
        t = max(t, (self.last or 0) + 1e-3)
        self.last = t
        # 0.6 is the tracker's own line between sure and unsure, so our line is scaled onto it.
        d = sv.Detections(xyxy=np.array(boxes, float).reshape(-1, 4), confidence=np.clip(np.array(confs, float) / self.conf * 0.6, 0.11, 1), data={"i": np.arange(n)})
        r = self.tracker.update(d, timestamp=t)
        tids = [-1] * n
        for i, tid in zip(r.data.get("i", []), r.tracker_id if r.tracker_id is not None else []):
            tids[int(i)] = int(tid)
        hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV) if n else None
        looks = [look(hsv, m, b) for m, b in zip(masks, boxes)]
        out = [self.who.get(tid) if tid >= 0 else None for tid in tids]
        for i, tid in enumerate(tids):
            if tid >= 0 and out[i] is None:
                out[i] = self.who[tid] = self.returning(boxes[i], looks[i], t, out) or Person()
        self.untangle(tids, out, boxes, looks, t)
        for i, p in enumerate(out):
            if p is None:
                continue
            p.seen, p.box = t, boxes[i]
            self.known[p.id] = p
            alone = all(j == i or iou(boxes[i], boxes[j]) < 0.03 for j in range(n))
            if looks[i] is not None and alone and confs[i] >= self.conf:
                p.look = looks[i] if p.look is None else p.look * 0.95 + looks[i] * 0.05
                p.clear += 1
        self.who = {k: p for k, p in self.who.items() if t - p.seen < 90}
        self.known = {k: p for k, p in self.known.items() if t - p.seen < 90}
        return [p.id if p else 0 for p in out]

    def returning(self, box, lk, t, here):
        """Someone we already know who left the picture or was hidden, or None."""
        best, score = None, 0.0
        tall = box[3] - box[1]
        for p in self.known.values():
            if p in here or p.box is None:
                continue
            gone, was = t - p.seen, p.box[3] - p.box[1]
            s = alike(lk, p.look)
            near = abs(box[0] + box[2] - p.box[0] - p.box[2]) / 2 < 0.8 * was
            if not 0.5 < tall / was < 2 or s < (0.8 if gone < 1.5 and near else 0.9):
                continue
            s += 0.1 * near
            if s > score:
                best, score = p, s
        return best

    def untangle(self, tids, out, boxes, looks, t):
        """Two people who just crossed may have traded places. Their clothes settle it, even while they still overlap."""
        n, now = len(out), {}
        near = lambda p, i: p.box is not None and iou(p.box, boxes[i]) > 0
        for i in range(n):
            a = out[i]
            if a is None or a.clear < 8 or looks[i] is None:
                continue
            fit = alike(looks[i], a.look)
            for j in range(i + 1, n):
                b = out[j]
                if b is None or b.clear < 8 or looks[j] is None:
                    continue
                key = (min(a.id, b.id), max(a.id, b.id))
                if iou(boxes[i], boxes[j]) > 0:
                    self.met[key] = t
                if t - self.met.get(key, -99) < 4 and alike(looks[i], b.look) + alike(looks[j], a.look) > fit + alike(looks[j], b.look) + 0.12:
                    now[key] = self.doubt.get(key, 0) + 1
                    if now[key] >= 2:
                        out[i], out[j] = b, a
                        self.who[tids[i]], self.who[tids[j]] = b, a
                        now[key] = 0
                        break
            # Someone hidden a moment ago may be the one who is really standing here.
            for q in list(self.known.values()):
                if q in out or q.clear < 8 or t - q.seen > 3 or not near(q, i) or out[i] is not a:
                    continue
                key = (a.id, -q.id)
                if alike(looks[i], q.look) > fit + 0.08:
                    now[key] = self.doubt.get(key, 0) + 1
                    if now[key] >= 2:
                        out[i] = self.who[tids[i]] = q
        self.doubt = now
        self.met = {k: v for k, v in self.met.items() if t - v < 5}
