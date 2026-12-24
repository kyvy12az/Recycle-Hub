"""DaNang Recycle Hub • Waste10 V2 Plus.
Đặt best.pt hoặc V2_best.pt cạnh main.py. Chạy uvicorn main:app --port 8000.
AI_LIVE_MODE=fast để giảm chi phí camera. Mặc định dùng balanced.
"""
import hashlib
import math
import os
import time
from dataclasses import dataclass, replace
from io import BytesIO
from pathlib import Path
from threading import Lock

import numpy as np
import torch
from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from PIL.Image import open as open_image
from starlette.concurrency import run_in_threadpool
from ultralytics import YOLO

app = FastAPI(title="DaNang Recycle AI - Waste10 V2 Plus")
V2_SHA = "4cbe082df2f897919ac5a52e94afa74c34c180d837cff9ce9c48244c1a4678ee"
LABELS = "Electronics biological cardboard clothes glass metal paper plastic shoes trash".split()
ROOT = Path(__file__).resolve().parent
IMG_SIZE = int(os.getenv("AI_IMG_SIZE", "640"))
CONF = float(os.getenv("AI_CONF", "0.40"))
LIVE_MODE = os.getenv("AI_LIVE_MODE", "balanced").strip().lower()
MAX_BYTES = 3 * 1024 * 1024
DEVICE = 0 if torch.cuda.is_available() else "cpu"
if not 0.1 <= CONF <= 1 or not 160 <= IMG_SIZE <= 1280 or IMG_SIZE % 32:
    raise ValueError("AI_CONF phải từ 0.1 đến 1, AI_IMG_SIZE là bội 32 từ 160 đến 1280.")
if LIVE_MODE not in ("fast", "balanced"):
    raise ValueError("AI_LIVE_MODE phải là fast hoặc balanced.")
if DEVICE == "cpu":
    torch.set_num_threads(max(1, min(4, os.cpu_count() or 1)))


def find_weights():
    # Chỉ dùng đúng V2 đã kiểm thử, kể cả khi Windows thêm (1) vào tên tải.
    files = [ROOT / "V2_best.pt", ROOT / "best.pt"]
    files += sorted(p for p in ROOT.iterdir() if p.suffix.lower() == ".pt" and p not in files)
    issues = []
    for path in files:
        if not path.is_file():
            continue
        try:
            size = path.stat().st_size
            if size != 5462149:
                issues.append(f"{path.name} ({size} bytes, cần 5462149)")
                continue
            if hashlib.sha256(path.read_bytes()).hexdigest() == V2_SHA:
                print(f"Waste10 V2 Plus | {path.name} | {LIVE_MODE} | {DEVICE}")
                return path
            issues.append(f"{path.name} (sai SHA-256)")
        except OSError as exc:
            issues.append(f"{path.name} ({exc})")
    reason = ", ".join(issues) or "không thấy file .pt"
    raise RuntimeError(
        f"Không tìm thấy đúng model V2 trong {ROOT} ({reason}). "
        "Giải nén V2_best.pt vào cùng thư mục với main.py."
    )


weights = find_weights()
model = YOLO(str(weights))
if model.names != dict(enumerate(LABELS)):
    raise RuntimeError("Thứ tự 10 lớp không khớp Waste10 V2.")
model_lock = Lock()


@dataclass(frozen=True)
class Box:
    xyxy: tuple[float, float, float, float]
    cls: int
    score: float

    @property
    def edge(self):
        x, y, u, v = self.xyxy
        return max(u - x, v - y)


def iou(a, b):
    x, y, u, v = a.xyxy
    l, t, r, d = b.xyxy
    intersection = max(0, min(u, r) - max(x, l)) * max(0, min(v, d) - max(y, t))
    return intersection / ((u-x)*(v-y) + (r-l)*(d-t) - intersection + 1e-9)


def unique(candidate, boxes):
    return all(iou(candidate, other) < 0.4 for other in boxes)


def unpack(result, left=0, top=0):
    return [
        Box((x + left, y + top, u + left, v + top), int(cls), score)
        for x, y, u, v, score, cls in result.boxes.data.cpu().tolist()
    ]


def infer(source, size, threshold, *, rect=True):
    return model.predict(
        source, imgsz=size, conf=threshold, device=DEVICE,
        rect=rect, augment=False, verbose=False, save=False,
    )


def recheck(image, base, proposals):
    """V2 Plus kiểm tra lại tối đa hai vùng bằng cùng model, theo tọa độ ảnh gốc."""
    h, w = image.shape[:2]
    limit = 0.35 * max(h, w)
    jobs = sorted((b.edge, i) for i, b in enumerate(base) if 32 <= b.edge <= limit)[:2]
    low = []
    for b in proposals:
        if len(jobs) + len(low) >= 2:
            break
        if 32 <= b.edge <= limit and unique(b, base + low):
            low.append(b)

    # Với box chính dưới 96 px, giữ nhãn cũ. Box yếu vẫn cần crop xác nhận.
    if not low and all(size < 96 for size, _ in jobs):
        return base
    jobs.extend((b.edge, len(base) + i) for i, b in enumerate(low))
    boxes = base + low
    crops, offsets = [], []
    for size, i in sorted(jobs):
        x, y, u, v = boxes[i].xyxy
        side = math.ceil(size * 1.4)
        left = max(0, min(w - side, round((x + u - side) / 2)))
        top = max(0, min(h - side, round((y + v - side) / 2)))
        crops.append(image[top:top+side, left:left+side].copy())
        offsets.append((i, left, top))

    output = base.copy()
    for result, (i, left, top) in zip(infer(crops, 416, CONF, rect=False), offsets):
        original = boxes[i]
        matches = [
            b for b in unpack(result, left, top)
            if b.score >= max(0.80, CONF) and iou(b, original) >= 0.60
        ]
        if not matches:
            continue
        best = max(matches, key=lambda b: b.score)
        if i < len(base):
            if original.edge >= 96 and best.cls != original.cls:
                output[i] = replace(best, xyxy=original.xyxy)
        elif unique(best, output):
            output.append(best)
    return output


def detect_bgr(image, mode):
    longest = max(image.shape[:2])
    balanced = mode == "balanced"
    review = balanced and 1.5 * longest < 1280
    raw = unpack(infer(image, IMG_SIZE, 0.10 if review else CONF)[0])
    base = [b for b in raw if b.score >= CONF]
    if balanced and not review:
        # Cảnh xa hoặc trống trên ảnh đủ độ phân giải, thử thêm một lượt 1280.
        distant = not base or (
            min(b.edge for b in base) <= 0.15 * longest
            and max(b.edge for b in base) <= 0.40 * longest
        )
        if distant:
            large = unpack(infer(image, 1280, CONF)[0])
            if large:
                return large
    return recheck(image, base, [b for b in raw if b.score < CONF] if review else [])


with model_lock, torch.inference_mode():
    infer(np.zeros((IMG_SIZE, IMG_SIZE, 3), dtype=np.uint8), IMG_SIZE, CONF)


@app.get("/health")
def health():
    return {
        "status": "ok", "device": str(DEVICE), "imgsz": IMG_SIZE,
        "classes": model.names, "model": weights.name, "sha256": V2_SHA,
        "live_mode": LIVE_MODE, "image_mode": "balanced",
        "confidence": CONF, "crop_size": 416,
    }


@app.post("/detect")
def detect(file: UploadFile = File(...)):
    started = time.perf_counter()

    raw = file.file.read(MAX_BYTES + 1)

    if not raw or len(raw) > MAX_BYTES:
        raise HTTPException(413, "Image empty or too large")

    try:
        with open_image(BytesIO(raw)) as original:
            if original.width * original.height > 16_000_000:
                raise HTTPException(
                    413, "Image dimensions too large"
                )

            img = ImageOps.exif_transpose(original).convert("RGB")

    except Image.DecompressionBombError as exc:
        raise HTTPException(413, "Image dimensions too large") from exc
    except (UnidentifiedImageError, OSError, ValueError, ImportError) as exc:
        raise HTTPException(400, "Invalid or unsupported image") from exc

    return predict_image(img, started)


@app.post("/detect-frame")
async def detect_frame(
    request: Request,
    width: int = Query(ge=1, le=512),
    height: int = Query(ge=1, le=512),
    frame_id: str | None = Query(default=None, max_length=80),
):
    started = time.perf_counter()
    expected = width * height * 4
    pixels = bytearray()
    async for chunk in request.stream():
        if len(pixels) + len(chunk) > expected:
            raise HTTPException(413, "Frame exceeds its declared dimensions")
        pixels.extend(chunk)
    if len(pixels) != expected:
        raise HTTPException(400, "Incomplete RGBA frame")

    img = Image.frombytes("RGBA", (width, height), bytes(pixels))
    img = img.transpose(Image.Transpose.FLIP_TOP_BOTTOM).convert("RGB")
    result = await run_in_threadpool(predict_image, img, started, LIVE_MODE)
    if frame_id is not None:
        result["frame_id"] = frame_id
    return result


def predict_image(img, started, mode="balanced"):
    width, height = img.size
    # PIL trả RGB, Ultralytics nhận mảng numpy theo thứ tự BGR.
    image = np.ascontiguousarray(np.asarray(img)[:, :, ::-1])
    decoded = time.perf_counter()
    with model_lock, torch.inference_mode():
        boxes = detect_bgr(image, mode)
    predicted = time.perf_counter()
    detections = []
    for box in boxes:
        x1, y1, x2, y2 = box.xyxy
        cls = box.cls
        detections.append({
            "class_id": cls,
            "label": str(model.names[cls]),
            "confidence": round(box.score, 4),
            "box": {
                "x1": max(0.0, min(1.0, x1 / width)),
                "y1": max(0.0, min(1.0, y1 / height)),
                "x2": max(0.0, min(1.0, x2 / width)),
                "y2": max(0.0, min(1.0, y2 / height)),
            },
        })

    return {
        "detections": detections,
        "count": len(detections),
        "image_width": width,
        "image_height": height,
        "decode_ms": round(
            (decoded - started) * 1000, 1
        ),
        "inference_ms": round(
            (predicted - decoded) * 1000, 1
        ),
        "server_ms": round(
            (time.perf_counter() - started) * 1000, 1
        ),
    }


