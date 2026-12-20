"""Import verified Godot-MotionStudio-NM archive assets and motions into Rally On.

py -3 tools/import_nm.py [source_dir]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
from pathlib import Path

DEFAULT_SOURCE = Path(
    r"H:\내 드라이브\MotionStudio · NM EzCloth 10Chain & WebViewer · 2026-12-21"
)
ROOT = Path(__file__).resolve().parents[1]
ADDON_DIR = ROOT / "addons" / "motion_studio_nm"
LOCAL_NM_DIR = ROOT / ".local-assets" / "NM"
CLIPS_DIR = LOCAL_NM_DIR / "clips"

DEMO_FILES = (
    "ezcloth_hair.gd",
    "hair_core.gdshader",
    "hair_wisp.gdshader",
    "hair_bangs.gdshader",
    "eyelash.gdshader",
    "sb_motion.gd",
    "full_body.gd",
)

MODEL_FILES = (
    "eve.glb",
    "tachy.glb",
    "eve_web.glb",
    "tachy_web.glb",
)

MOTION_FILE = "stellarblade_fighter_motions.json"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest().lower()


def load_checksums(source: Path) -> dict[str, str]:
    sums_path = source / "SHA256SUMS.txt"
    if not sums_path.is_file():
        raise FileNotFoundError(f"Missing checksum file: {sums_path}")
    checksums: dict[str, str] = {}
    for raw_line in sums_path.read_text(encoding="utf-8-sig").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        parts = line.split(None, 1)
        if len(parts) != 2:
            continue
        digest, rel = parts[0].lower(), parts[1].strip().replace("\\", "/")
        checksums[rel] = digest
    return checksums


def verify_and_copy(source: Path, rel: str, dest: Path, checksums: dict[str, str]) -> str:
    src_path = source / rel
    if not src_path.is_file():
        raise FileNotFoundError(f"Missing source file: {src_path}")
    if rel not in checksums:
        raise KeyError(f"Missing SHA-256 entry in SHA256SUMS.txt for: {rel}")
    actual = sha256_file(src_path)
    expected = checksums[rel]
    if actual != expected:
        raise ValueError(
            f"SHA-256 mismatch for {rel}: expected {expected}, got {actual}"
        )
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src_path, dest)
    dest_hash = sha256_file(dest)
    if dest_hash != expected:
        raise ValueError(
            f"Copied file SHA-256 mismatch for {dest}: expected {expected}, got {dest_hash}"
        )
    return actual


def safe_clip_filename(key: str) -> str:
    cleaned = key.replace("/", "__")
    cleaned = re.sub(r"[^A-Za-z0-9_.-]", "_", cleaned)
    return f"{cleaned}.json"


def split_motions(motion_path: Path) -> list[dict]:
    data = json.loads(motion_path.read_text(encoding="utf-8"))
    clips_map: dict = data.get("clips", {})
    clip_order: list[str] = list(data.get("clipOrder", clips_map.keys()))
    if CLIPS_DIR.exists():
        shutil.rmtree(CLIPS_DIR)
    CLIPS_DIR.mkdir(parents=True, exist_ok=True)
    manifest_clips: list[dict] = []
    for key in clip_order:
        if key not in clips_map:
            continue
        clip = clips_map[key]
        filename = safe_clip_filename(key)
        payload = {
            "schemaVersion": data.get("schemaVersion", 1),
            "clipOrder": [key],
            "clips": {key: clip},
        }
        (CLIPS_DIR / filename).write_text(
            json.dumps(payload, separators=(",", ":")),
            encoding="utf-8",
            newline="\n",
        )
        character = str(clip.get("character", key.split("/", 1)[0]))
        name = key.split("/", 1)[1] if "/" in key else key
        manifest_clips.append(
            {
                "key": key,
                "character": character,
                "name": name,
                "duration": float(clip.get("duration", 1.0)),
                "fps": float(clip.get("fps", 30.0)),
                "loop": bool(clip.get("loop", False)),
                "file": filename,
            }
        )
    return manifest_clips


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", nargs="?", type=Path, default=DEFAULT_SOURCE)
    args = parser.parse_args()
    source: Path = args.source
    checksums = load_checksums(source)

    verified: dict[str, str] = {}
    for name in DEMO_FILES:
        rel = f"demo/{name}"
        verified[rel] = verify_and_copy(source, rel, ADDON_DIR / name, checksums)

    models_meta: dict[str, dict] = {}
    for name in MODEL_FILES:
        rel = f"models/{name}"
        dest = LOCAL_NM_DIR / name
        digest = verify_and_copy(source, rel, dest, checksums)
        verified[rel] = digest
        models_meta[name] = {
            "bytes": dest.stat().st_size,
            "sha256": digest,
        }

    motion_rel = f"motions/{MOTION_FILE}"
    motion_dest = LOCAL_NM_DIR / MOTION_FILE
    verified[motion_rel] = verify_and_copy(source, motion_rel, motion_dest, checksums)

    manifest_clips = split_motions(motion_dest)
    manifest = {
        "schemaVersion": 1,
        "source": str(source),
        "verified_sha256": verified,
        "models": models_meta,
        "clips": manifest_clips,
    }
    manifest_path = LOCAL_NM_DIR / "manifest.json"
    manifest_path.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(
        f"NM_IMPORT_OK files={len(verified)} models={len(models_meta)} "
        f"clips={len(manifest_clips)} mismatches=0"
    )


if __name__ == "__main__":
    main()
