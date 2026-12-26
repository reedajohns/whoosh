"""Local tracking server: webcam frames in, RF-DETR person silhouettes out. Everything stays on this computer."""
import argparse, asyncio, json, os, struct, time, webbrowser
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
import cv2
import numpy as np
from aiohttp import WSMsgType, web

import camera
from tracking import People

ROOT = Path(__file__).parent / "web"
PERSON = 1  # COCO class id used by RF-DETR
MAX_PEOPLE = 6
usb = ThreadPoolExecutor(1)  # one camera command at a time
gpu = ThreadPoolExecutor(1)  # one thread owns the model, so frames are processed in order
state = {"version": 2, "ready": False, "error": None, "device": None, "model": None, "ms": None}
predictor = None


def load_model(size):
    global predictor
    import torch, rfdetr
    base = {"nano": rfdetr.RFDETRSegNano, "small": rfdetr.RFDETRSegSmall, "medium": rfdetr.RFDETRSegMedium}[size]()
    half = torch.backends.mps.is_available() or torch.cuda.is_available()
    try:
        predictor = base.inference(dtype=torch.float16 if half else torch.float32)
        warm()
    except Exception as e:
        print(f"Fast mode unavailable ({e!r}); using standard mode.")
        predictor = base
        warm()
    state.update(ready=True, model=f"RF-DETR Seg {size.title()}", device="Apple GPU" if torch.backends.mps.is_available() else "GPU" if half else "CPU")
    print(f"Model ready: {state['model']} on {state['device']}, {state['ms']:.0f} ms per frame")


def warm():
    blank = np.zeros((360, 640, 3), np.uint8)
    for _ in range(8):
        t = time.perf_counter()
        segment(blank, 0.4)
        state["ms"] = (time.perf_counter() - t) * 1000


def clean(mask):
    """Drop stray specks and close pinholes."""
    m = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    if n <= 2:
        return m.astype(bool)
    area = st[1:, cv2.CC_STAT_AREA]
    keep = np.flatnonzero(area >= 0.04 * area.max()) + 1
    return np.isin(lab, keep)


def segment(rgb, conf, who=None):
    """Return (header dict, label map). Label 0 is background, 1..N are people, largest first."""
    h, w = rgb.shape[:2]
    # Faint sightings are kept only for people the tracker already follows.
    d = predictor.predict(rgb, threshold=conf * 0.4 if who else conf, include_source_image=False)
    labels = np.zeros((h, w), np.uint8)
    people, kept = [], []
    if d.mask is not None and len(d):
        for i in np.argsort(-d.confidence):
            if d.class_id[i] != PERSON or len(kept) >= MAX_PEOPLE:
                continue
            m = np.asarray(d.mask[i], bool)
            a = int(m.sum())
            if a < 0.004 * h * w:
                continue
            # The same person is sometimes reported twice.
            if any(np.logical_and(m, k).sum() > 0.6 * min(a, ka) for k, ka, *_ in kept):
                continue
            kept.append((m, a, float(d.confidence[i])))
        if who:
            boxes = []
            for m, _, _ in kept:
                ys, xs = np.flatnonzero(m.any(1)), np.flatnonzero(m.any(0))
                boxes.append((xs[0], ys[0], xs[-1] + 1, ys[-1] + 1))
            names = who.update(boxes, [k[2] for k in kept], [k[0] for k in kept], rgb[:, :, ::-1], time.monotonic())
            kept = [(*k, i) for k, i in zip(kept, names) if i]
        kept.sort(key=lambda k: -k[1])
        for n, (m, *_) in reversed(list(enumerate(kept, 1))):
            m = clean(m)
            labels[m] = n
        for n, (_, _, c, *i) in enumerate(kept, 1):
            ys, xs = np.nonzero(labels == n)
            if len(xs):
                people.append({"label": n, "id": i[0] if i else 0, "conf": round(c, 3), "area": round(len(xs) / (h * w), 4),
                               "box": [round(float(v), 4) for v in (xs.min() / w, ys.min() / h, (xs.max() + 1) / w, (ys.max() + 1) / h)]})
    return {"w": w, "h": h, "people": people}, labels


def handle_frame(data, conf, who):
    t = time.perf_counter()
    fid = struct.unpack_from("<I", data)[0]
    bgr = cv2.imdecode(np.frombuffer(data, np.uint8, offset=4), cv2.IMREAD_COLOR)
    if bgr is None or bgr.shape[0] > 1080 or bgr.shape[1] > 1920:
        raise ValueError("bad frame")
    head, labels = segment(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), conf, who)
    head.update(id=fid, ms=round((time.perf_counter() - t) * 1000, 1))
    h = json.dumps(head).encode()
    return struct.pack("<I", len(h)) + h + labels.tobytes()


async def ws(request):
    origin = request.headers.get("Origin", "")
    if origin.split("://")[-1] != request.host:
        raise web.HTTPForbidden()
    sock = web.WebSocketResponse(max_msg_size=4 << 20, compress=False)
    await sock.prepare(request)
    loop, who = asyncio.get_running_loop(), People(request.app["conf"])
    async for msg in sock:
        if msg.type != WSMsgType.BINARY or not state["ready"]:
            continue
        try:
            await sock.send_bytes(await loop.run_in_executor(gpu, handle_frame, msg.data, request.app["conf"], who))
        except (ConnectionResetError, asyncio.CancelledError):
            break
        except Exception as e:
            print("Frame skipped:", repr(e))
            await sock.send_str(json.dumps({"error": "frame"}))
    return sock


async def aim(request):
    """GET reads where the camera points. POST moves it."""
    move = None
    if request.method == "POST":
        if request.headers.get("Origin", "").split("://")[-1] != request.host:
            raise web.HTTPForbidden()
        move = await request.json()
    try:
        return web.json_response(await asyncio.get_running_loop().run_in_executor(usb, camera.control, request.query.get("label", ""), move))
    except OSError as e:
        return web.json_response({"error": str(e)}, status=503)


async def health(_):
    return web.json_response(state)


@web.middleware
async def guard(request, handler):
    # Only answer to this computer's own name, so other websites cannot reach the server.
    if request.host.split(":")[0] not in ("localhost", "127.0.0.1"):
        raise web.HTTPForbidden()
    r = await handler(request)
    if not isinstance(r, web.WebSocketResponse):
        r.headers["Cache-Control"] = "no-store"
    return r


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--port", type=int, default=8791)
    p.add_argument("--model", choices=["nano", "small", "medium"], default="medium")
    p.add_argument("--conf", type=float, default=0.45, help="how sure the model must be that it sees a person")
    p.add_argument("--no-model", action="store_true", help="serve the pages only (for development)")
    p.add_argument("--open", action="store_true", help="open the game in Chrome when ready")
    a = p.parse_args()
    app = web.Application(middlewares=[guard])
    app["conf"] = state["conf"] = a.conf

    async def start(app):
        async def go():
            try:
                await asyncio.get_running_loop().run_in_executor(gpu, load_model, a.model)
            except Exception as e:
                state["error"] = str(e)[:300]
                print("The model could not start:", repr(e))
        if not a.no_model:
            app["loader"] = asyncio.create_task(go())
        url = f"http://127.0.0.1:{a.port}/"
        print(f"\n  WHOOSH! is running at {url}\n  Close this window to stop.\n")
        if a.open:
            try:
                webbrowser.get("chrome").open(url)
            except webbrowser.Error:
                webbrowser.open(url)

    app.on_startup.append(start)
    app.router.add_get("/ws", ws)
    app.router.add_get("/health", health)
    app.router.add_get("/camera", aim)
    app.router.add_post("/camera", aim)
    app.router.add_get("/", lambda r: web.FileResponse(ROOT / "index.html"))
    app.router.add_static("/", ROOT)
    web.run_app(app, host="127.0.0.1", port=a.port, print=None)


if __name__ == "__main__":
    main()
