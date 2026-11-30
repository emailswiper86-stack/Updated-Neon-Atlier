#!/usr/bin/env python3
"""
Character Face Recognition — Classic OpenCV + NumPy ONLY.

Strictly uses:
- Haar Cascades (cv2.CascadeClassifier) for face detection
- Grayscale conversion + CLAHE histogram equalization (cv2.createCLAHE)
  applied to grayscale images BEFORE both detection and recognition
- LBPH recognizer (cv2.face.LBPHFaceRecognizer_create())

No neural networks, no deep learning libraries, and no external APIs.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import cv2
import numpy as np

FACE_SIZE: Tuple[int, int] = (200, 200)


def create_clahe(clip_limit: float = 2.0, tile_grid_size: Tuple[int, int] = (8, 8)) -> cv2.CLAHE:
    """Create a CLAHE contrast normalizer tuned for anime/illustrated face contrast."""
    return cv2.createCLAHE(clipLimit=clip_limit, tileGridSize=tile_grid_size)


def preprocess_grayscale_clahe(
    image: np.ndarray,
    clahe: Optional[cv2.CLAHE] = None,
) -> np.ndarray:
    """
    Convert an image to grayscale and apply CLAHE histogram equalization.
    Applied identically before both Haar Cascade detection and LBPH recognition.
    """
    if image is None or image.size == 0:
        raise ValueError("Input image is empty.")

    if image.ndim == 2:
        gray = image
    elif image.shape[2] == 4:
        gray = cv2.cvtColor(image, cv2.COLOR_BGRA2GRAY)
    else:
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)

    equalizer = clahe if clahe is not None else create_clahe()
    return equalizer.apply(gray)


def load_haar_cascades(cascade_path: Optional[str] = None) -> List[cv2.CascadeClassifier]:
    """Load primary frontal Haar Cascade plus optional fallback cascades."""
    candidates: List[Path] = []
    if cascade_path:
        candidates.append(Path(cascade_path))

    haar_dir = Path(cv2.data.haarcascades)
    candidates.extend(
        [
            haar_dir / "haarcascade_frontalface_default.xml",
            haar_dir / "haarcascade_frontalface_alt2.xml",
            haar_dir / "haarcascade_profileface.xml",
        ]
    )

    loaded: List[cv2.CascadeClassifier] = []
    seen = set()
    for path in candidates:
        resolved = str(path)
        if resolved in seen or not path.is_file():
            continue
        seen.add(resolved)
        clf = cv2.CascadeClassifier(resolved)
        if not clf.empty():
            loaded.append(clf)

    if not loaded:
        raise RuntimeError("Could not load any OpenCV Haar Cascade classifier XML files.")
    return loaded


def detect_faces(
    image: np.ndarray,
    cascades: Optional[Sequence[cv2.CascadeClassifier]] = None,
    clahe: Optional[cv2.CLAHE] = None,
    scale_factor: float = 1.08,
    min_neighbors: int = 4,
    min_size: Tuple[int, int] = (36, 36),
) -> Tuple[np.ndarray, List[Tuple[int, int, int, int]]]:
    """
    Apply grayscale + CLAHE preprocessing and detect face bounding boxes using Haar Cascades.
    Returns (clahe_gray_image, list_of_boxes_x_y_w_h).
    """
    equalizer = clahe if clahe is not None else create_clahe()
    equalized_gray = preprocess_grayscale_clahe(image, equalizer)
    cascade_list = list(cascades) if cascades is not None else load_haar_cascades()

    h, w = equalized_gray.shape[:2]
    all_boxes: List[Tuple[int, int, int, int]] = []

    for cascade in cascade_list:
        rects = cascade.detectMultiScale(
            equalized_gray,
            scaleFactor=scale_factor,
            minNeighbors=min_neighbors,
            minSize=min_size,
            flags=cv2.CASCADE_SCALE_IMAGE,
        )
        if len(rects) > 0:
            for (x, y, bw, bh) in rects:
                all_boxes.append((int(x), int(y), int(bw), int(bh)))
            break

    # Deduplicate / sort largest faces first
    all_boxes.sort(key=lambda b: b[2] * b[3], reverse=True)
    clamped: List[Tuple[int, int, int, int]] = []
    for x, y, bw, bh in all_boxes:
        x0 = max(0, x)
        y0 = max(0, y)
        bw0 = min(w - x0, bw)
        bh0 = min(h - y0, bh)
        if bw0 > 0 and bh0 > 0:
            clamped.append((x0, y0, bw0, bh0))

    return equalized_gray, clamped


def extract_clahe_face_roi(
    equalized_gray: np.ndarray,
    box: Tuple[int, int, int, int],
    target_size: Tuple[int, int] = FACE_SIZE,
    clahe: Optional[cv2.CLAHE] = None,
) -> np.ndarray:
    """Crop the detected face region, resize uniformly, and re-apply CLAHE before LBPH."""
    x, y, w, h = box
    crop = equalized_gray[y : y + h, x : x + w]
    resized = cv2.resize(crop, target_size, interpolation=cv2.INTER_AREA)
    equalizer = clahe if clahe is not None else create_clahe()
    return equalizer.apply(resized)


def load_training_dataset(
    dataset_dir: Path,
    cascades: Sequence[cv2.CascadeClassifier],
    clahe: cv2.CLAHE,
) -> Tuple[List[np.ndarray], np.ndarray, Dict[int, str]]:
    """
    Scan dataset_dir/<character_name>/* images, detect + CLAHE-normalize each face,
    and return (faces, labels_np, label_to_name_map).
    """
    if not dataset_dir.is_dir():
        raise FileNotFoundError(f"Training dataset folder not found: {dataset_dir}")

    faces: List[np.ndarray] = []
    labels: List[int] = []
    label_map: Dict[int, str] = {}

    class_dirs = sorted([p for p in dataset_dir.iterdir() if p.is_dir()], key=lambda p: p.name.lower())
    for label_id, char_dir in enumerate(class_dirs):
        label_map[label_id] = char_dir.name
        for img_path in sorted(char_dir.iterdir()):
            if img_path.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp", ".bmp"}:
                continue
            img = cv2.imread(str(img_path), cv2.IMREAD_UNCHANGED)
            if img is None:
                continue
            eq_gray, boxes = detect_faces(img, cascades=cascades, clahe=clahe)
            if not boxes:
                # Upper-portrait fallback crop when a close-up anime crop misses Haar thresholds
                ih, iw = eq_gray.shape[:2]
                side = int(min(iw, ih) * 0.6)
                fx = max(0, (iw - side) // 2)
                fy = max(0, int(ih * 0.12))
                boxes = [(fx, fy, min(side, iw - fx), min(side, ih - fy))]
            roi = extract_clahe_face_roi(eq_gray, boxes[0], clahe=clahe)
            faces.append(roi)
            labels.append(label_id)

    if not faces:
        raise RuntimeError(f"No valid training face images found inside {dataset_dir}")

    return faces, np.array(labels, dtype=np.int32), label_map


def create_lbph_recognizer() -> "cv2.face_LBPHFaceRecognizer":
    if not hasattr(cv2, "face") or not hasattr(cv2.face, "LBPHFaceRecognizer_create"):
        raise RuntimeError(
            "cv2.face.LBPHFaceRecognizer_create() requires opencv-contrib-python."
        )
    return cv2.face.LBPHFaceRecognizer_create(radius=1, neighbors=8, grid_x=8, grid_y=8)


def train_model(dataset_dir: Path, model_out: Path, labels_out: Path) -> Dict[str, object]:
    clahe = create_clahe()
    cascades = load_haar_cascades()
    faces, labels_np, label_map = load_training_dataset(dataset_dir, cascades, clahe)

    recognizer = create_lbph_recognizer()
    recognizer.train(faces, labels_np)

    model_out.parent.mkdir(parents=True, exist_ok=True)
    recognizer.write(str(model_out))
    labels_out.write_text(json.dumps({str(k): v for k, v in label_map.items()}, indent=2), encoding="utf-8")

    return {
        "ok": True,
        "trainedSamples": len(faces),
        "characters": list(label_map.values()),
        "modelPath": str(model_out),
        "labelsPath": str(labels_out),
    }


def predict_image(
    image_path: Path,
    model_path: Path,
    labels_path: Path,
    confidence_threshold: float = 85.0,
) -> Dict[str, object]:
    img = cv2.imread(str(image_path), cv2.IMREAD_UNCHANGED)
    if img is None:
        raise FileNotFoundError(f"Unable to read image: {image_path}")

    clahe = create_clahe()
    cascades = load_haar_cascades()
    recognizer = create_lbph_recognizer()
    recognizer.read(str(model_path))

    raw_labels = json.loads(labels_path.read_text(encoding="utf-8"))
    label_map = {int(k): v for k, v in raw_labels.items()}

    eq_gray, boxes = detect_faces(img, cascades=cascades, clahe=clahe)
    ih, iw = eq_gray.shape[:2]

    predictions = []
    for (x, y, w, h) in boxes:
        roi = extract_clahe_face_roi(eq_gray, (x, y, w, h), clahe=clahe)
        label_id, distance = recognizer.predict(roi)
        character_name = label_map.get(int(label_id), "Unknown")
        recognized = float(distance) <= confidence_threshold
        predictions.append(
            {
                "character": character_name if recognized else "Unknown",
                "bestCandidate": character_name,
                "lbphDistance": round(float(distance), 3),
                "recognized": recognized,
                "box": {"x": x, "y": y, "width": w, "height": h},
                "focusPercent": {
                    "x": round(((x + w / 2.0) / max(1, iw)) * 100.0, 1),
                    "y": round(((y + h / 2.0) / max(1, ih)) * 100.0, 1),
                },
            }
        )

    return {
        "image": str(image_path),
        "facesDetected": len(boxes),
        "predictions": predictions,
    }


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Classic OpenCV+NumPy Character Face Recognition (Haar + CLAHE + LBPH)")
    sub = parser.add_subparsers(dest="command", required=True)

    p_train = sub.add_parser("train", help="Train LBPH model from dataset/<character>/* folder")
    p_train.add_argument("--dataset", required=True, type=Path)
    p_train.add_argument("--model", default=Path("lbph_model.yml"), type=Path)
    p_train.add_argument("--labels", default=Path("lbph_labels.json"), type=Path)

    p_pred = sub.add_parser("predict", help="Detect & recognize character face in an image")
    p_pred.add_argument("--image", required=True, type=Path)
    p_pred.add_argument("--model", default=Path("lbph_model.yml"), type=Path)
    p_pred.add_argument("--labels", default=Path("lbph_labels.json"), type=Path)
    p_pred.add_argument("--threshold", default=85.0, type=float)

    p_det = sub.add_parser("detect", help="Detect faces using CLAHE grayscale + Haar Cascade")
    p_det.add_argument("--image", required=True, type=Path)

    args = parser.parse_args(argv)
    if args.command == "train":
        res = train_model(args.dataset, args.model, args.labels)
        print(json.dumps(res, indent=2))
        return 0
    if args.command == "predict":
        res = predict_image(args.image, args.model, args.labels, args.threshold)
        print(json.dumps(res, indent=2))
        return 0
    if args.command == "detect":
        img = cv2.imread(str(args.image), cv2.IMREAD_UNCHANGED)
        if img is None:
            raise FileNotFoundError(f"Unable to read image: {args.image}")
        eq_gray, boxes = detect_faces(img)
        ih, iw = eq_gray.shape[:2]
        print(
            json.dumps(
                {
                    "image": str(args.image),
                    "width": iw,
                    "height": ih,
                    "boxes": [
                        {
                            "x": x,
                            "y": y,
                            "width": w,
                            "height": h,
                            "focusPercent": {
                                "x": round(((x + w / 2.0) / max(1, iw)) * 100.0, 1),
                                "y": round(((y + h / 2.0) / max(1, ih)) * 100.0, 1),
                            },
                        }
                        for (x, y, w, h) in boxes
                    ],
                },
                indent=2,
            )
        )
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
