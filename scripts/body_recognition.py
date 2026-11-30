#!/usr/bin/env python3
"""
Body / Attire Recognition — Classic OpenCV + NumPy ONLY.

Strictly uses:
- HOG Descriptor person detector (cv2.HOGDescriptor + cv2.HOGDescriptor_getDefaultPeopleDetector())
- Top 20% bounding-box cropping so head/face is excluded before body comparison
- HSV Color Histograms (cv2.calcHist + cv2.normalize + cv2.compareHist)

No AI, neural networks, or deep learning libraries.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import cv2
import numpy as np


def create_hog_person_detector() -> cv2.HOGDescriptor:
    """Create standard OpenCV HOG people detector with default linear SVM weights."""
    hog = cv2.HOGDescriptor()
    hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
    return hog


def detect_body_boxes(
    image: np.ndarray,
    hog: Optional[cv2.HOGDescriptor] = None,
    win_stride: Tuple[int, int] = (4, 4),
    padding: Tuple[int, int] = (8, 8),
    scale: float = 1.05,
    hit_threshold: float = 0.0,
) -> List[Tuple[int, int, int, int]]:
    """
    Detect person/body bounding boxes using HOG descriptors.
    Falls back to the full image frame only when explicit HOG detections are empty
    so portrait close-up character sheets can still compute torso histograms.
    """
    if image is None or image.size == 0:
        raise ValueError("Input image is empty.")

    ih, iw = image.shape[:2]
    detector = hog if hog is not None else create_hog_person_detector()

    bgr = cv2.cvtColor(image, cv2.COLOR_BGRA2BGR) if image.ndim == 3 and image.shape[2] == 4 else image
    # HOG default window expects >= 64x128 resolution
    scale_up = 1.0
    if iw < 128 or ih < 256:
        scale_up = max(128.0 / max(1, iw), 256.0 / max(1, ih))
        work = cv2.resize(bgr, (int(iw * scale_up), int(ih * scale_up)), interpolation=cv2.INTER_CUBIC)
    else:
        work = bgr

    rects, weights = detector.detectMultiScale(
        work,
        hitThreshold=hit_threshold,
        winStride=win_stride,
        padding=padding,
        scale=scale,
    )

    boxes: List[Tuple[int, int, int, int]] = []
    if len(rects) > 0:
        order = np.argsort(np.ravel(weights))[::-1]
        for idx in order:
            x, y, w, h = rects[idx]
            rx = max(0, int(round(x / scale_up)))
            ry = max(0, int(round(y / scale_up)))
            rw = min(iw - rx, max(1, int(round(w / scale_up))))
            rh = min(ih - ry, max(1, int(round(h / scale_up))))
            if rw > 0 and rh > 0:
                boxes.append((rx, ry, rw, rh))

    if not boxes:
        boxes.append((0, 0, iw, ih))

    return boxes


def crop_body_excluding_top_head(
    image: np.ndarray,
    box: Tuple[int, int, int, int],
    exclude_top_ratio: float = 0.20,
) -> Tuple[np.ndarray, Tuple[int, int, int, int]]:
    """
    Crop out the top 20% of the detected bounding box so the head/face region
    is strictly excluded before comparing bodies/outfits.
    """
    x, y, w, h = box
    ih, iw = image.shape[:2]
    x0 = max(0, min(iw - 1, int(x)))
    y0 = max(0, min(ih - 1, int(y)))
    bw = max(1, min(iw - x0, int(w)))
    bh = max(1, min(ih - y0, int(h)))

    head_cut = int(round(bh * exclude_top_ratio))
    body_y = min(y0 + bh - 1, y0 + head_cut)
    body_h = max(1, bh - (body_y - y0))

    roi = image[body_y : body_y + body_h, x0 : x0 + bw]
    return roi, (x0, body_y, bw, body_h)


def compute_hsv_body_histogram(
    body_roi: np.ndarray,
    h_bins: int = 30,
    s_bins: int = 32,
    v_bins: int = 8,
) -> np.ndarray:
    """
    Compute an L1-normalized HSV color histogram from a face-excluded body ROI.
    Uses 2D Hue-Saturation weighted + Value histogram flattened as NumPy float32 vector.
    """
    if body_roi is None or body_roi.size == 0:
        raise ValueError("Body ROI is empty.")

    bgr = (
        cv2.cvtColor(body_roi, cv2.COLOR_BGRA2BGR)
        if body_roi.ndim == 3 and body_roi.shape[2] == 4
        else cv2.cvtColor(body_roi, cv2.COLOR_GRAY2BGR)
        if body_roi.ndim == 2
        else body_roi
    )
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)

    # Mask near-transparent or pitch-black studio edge pixels slightly
    mask = cv2.inRange(hsv, np.array([0, 10, 15], dtype=np.uint8), np.array([180, 255, 250], dtype=np.uint8))
    if int(np.count_nonzero(mask)) < 16:
        mask = None

    hist_hs = cv2.calcHist([hsv], [0, 1], mask, [h_bins, s_bins], [0, 180, 0, 256])
    cv2.normalize(hist_hs, hist_hs, alpha=1.0, norm_type=cv2.NORM_L1)

    hist_v = cv2.calcHist([hsv], [2], mask, [v_bins], [0, 256])
    cv2.normalize(hist_v, hist_v, alpha=1.0, norm_type=cv2.NORM_L1)

    combined = np.concatenate([hist_hs.flatten() * 0.85, hist_v.flatten() * 0.15]).astype(np.float32)
    norm = float(np.sum(combined))
    if norm > 0:
        combined /= norm
    return combined


def extract_body_signature(image: np.ndarray, hog: Optional[cv2.HOGDescriptor] = None) -> Dict[str, object]:
    """Run HOG detection -> crop top 20% -> compute normalized HSV body histogram."""
    ih, iw = image.shape[:2]
    boxes = detect_body_boxes(image, hog=hog)
    primary_box = boxes[0]
    body_roi, torso_box = crop_body_excluding_top_head(image, primary_box, exclude_top_ratio=0.20)
    hist = compute_hsv_body_histogram(body_roi)
    bx, by, bw, bh = torso_box

    return {
        "box": {"x": bx, "y": by, "width": bw, "height": bh},
        "fullHogBox": {
            "x": primary_box[0],
            "y": primary_box[1],
            "width": primary_box[2],
            "height": primary_box[3],
        },
        "attireFocusPercent": {
            "x": round(((bx + bw / 2.0) / max(1, iw)) * 100.0, 1),
            "y": round(((by + bh * 0.45) / max(1, ih)) * 100.0, 1),
        },
        "histogram": hist,
    }


def compare_body_histograms(hist_a: np.ndarray, hist_b: np.ndarray) -> float:
    """
    Return similarity score in [0.0, 1.0] blending cv2.HISTCMP_INTERSECT and inverse Bhattacharyya distance.
    """
    a = np.asarray(hist_a, dtype=np.float32)
    b = np.asarray(hist_b, dtype=np.float32)
    intersect = float(cv2.compareHist(a, b, cv2.HISTCMP_INTERSECT))
    bhatt = float(cv2.compareHist(a, b, cv2.HISTCMP_BHATTACHARYYA))
    return round(0.55 * max(0.0, min(1.0, intersect)) + 0.45 * max(0.0, 1.0 - bhatt), 4)


def match_against_gallery(query_path: Path, gallery_dir: Path) -> Dict[str, object]:
    hog = create_hog_person_detector()
    q_img = cv2.imread(str(query_path), cv2.IMREAD_UNCHANGED)
    if q_img is None:
        raise FileNotFoundError(f"Unable to read query image: {query_path}")

    q_sig = extract_body_signature(q_img, hog=hog)
    q_hist = q_sig["histogram"]

    matches: List[Dict[str, object]] = []
    for path in sorted(gallery_dir.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp", ".bmp"}:
            continue
        if path.resolve() == query_path.resolve():
            continue
        img = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
        if img is None:
            continue
        sig = extract_body_signature(img, hog=hog)
        score = compare_body_histograms(q_hist, sig["histogram"])
        matches.append(
            {
                "file": str(path),
                "similarity": score,
                "torsoBox": sig["box"],
            }
        )

    matches.sort(key=lambda m: float(m["similarity"]), reverse=True)
    return {
        "query": str(query_path),
        "torsoBox": q_sig["box"],
        "attireFocusPercent": q_sig["attireFocusPercent"],
        "matches": matches[:10],
    }


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Classic OpenCV+NumPy Body Recognition (HOG + Top-20% Head Crop + HSV Histograms)"
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_ext = sub.add_parser("extract", help="Detect body via HOG, crop top 20%, emit HSV focus info")
    p_ext.add_argument("--image", required=True, type=Path)

    p_cmp = sub.add_parser("compare", help="Compare two images by face-excluded HSV body histograms")
    p_cmp.add_argument("--image-a", required=True, type=Path)
    p_cmp.add_argument("--image-b", required=True, type=Path)

    p_match = sub.add_parser("match", help="Rank matching outfits in a folder against query image")
    p_match.add_argument("--query", required=True, type=Path)
    p_match.add_argument("--gallery", required=True, type=Path)

    args = parser.parse_args(argv)
    if args.command == "extract":
        img = cv2.imread(str(args.image), cv2.IMREAD_UNCHANGED)
        if img is None:
            raise FileNotFoundError(f"Unable to read image: {args.image}")
        sig = extract_body_signature(img)
        print(
            json.dumps(
                {
                    "image": str(args.image),
                    "fullHogBox": sig["fullHogBox"],
                    "torsoBox": sig["box"],
                    "attireFocusPercent": sig["attireFocusPercent"],
                },
                indent=2,
            )
        )
        return 0

    if args.command == "compare":
        img_a = cv2.imread(str(args.image_a), cv2.IMREAD_UNCHANGED)
        img_b = cv2.imread(str(args.image_b), cv2.IMREAD_UNCHANGED)
        if img_a is None or img_b is None:
            raise FileNotFoundError("Could not read one or both comparison images.")
        hog = create_hog_person_detector()
        sig_a = extract_body_signature(img_a, hog=hog)
        sig_b = extract_body_signature(img_b, hog=hog)
        score = compare_body_histograms(sig_a["histogram"], sig_b["histogram"])
        print(
            json.dumps(
                {
                    "similarity": score,
                    "torsoBoxA": sig_a["box"],
                    "torsoBoxB": sig_b["box"],
                },
                indent=2,
            )
        )
        return 0

    if args.command == "match":
        print(json.dumps(match_against_gallery(args.query, args.gallery), indent=2))
        return 0

    return 1


if __name__ == "__main__":
    sys.exit(main())
