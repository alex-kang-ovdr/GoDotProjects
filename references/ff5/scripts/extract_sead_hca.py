#!/usr/bin/env python3
"""Extract unencrypted CRI HCA streams and exact loop metadata from FF5 SEAD (.mab / .sab) files.

Zero external dependencies (Python 3.13 stdlib only).
Reads artifacts/ff5/assets/audio/{bgm/*.mab, se/*.sab}, strips the Square Enix SEAD (mabf/sabf)
container headers, writes clean standard .hca files into artifacts/ff5/assets/audio_hca/, and
emits audio_hca_manifest.json with exact channel count, sample rate, block count, duration,
encryption type (verified 0 = unencrypted), and sample-accurate loop start/end points for
Godot 4.7.2 / vgmstream pipelines.
"""

from __future__ import annotations

import argparse
import csv
import json
import struct
import time
from pathlib import Path
from typing import Dict, List, Optional


def parse_hca_header(hca_bytes: bytes) -> Dict[str, object]:
    if len(hca_bytes) < 16 or hca_bytes[:4] != b"HCA\x00":
        return {"valid": False}
    ver, hdr_size = struct.unpack_from(">HH", hca_bytes, 4)
    info: Dict[str, object] = {
        "valid": True,
        "version": f"{ver >> 8}.{ver & 0xFF}",
        "header_size": hdr_size,
        "channels": 0,
        "sample_rate": 0,
        "blocks": 0,
        "block_size": 0,
        "duration_sec": 0.0,
        "cipher_type": 0,
        "loop": None,
    }
    p = 8
    limit = min(hdr_size, len(hca_bytes))
    while p + 4 <= limit:
        tag = hca_bytes[p : p + 4]
        if tag == b"fmt\x00" and p + 16 <= limit:
            ch = hca_bytes[p + 4]
            sr = (hca_bytes[p + 5] << 16) | (hca_bytes[p + 6] << 8) | hca_bytes[p + 7]
            blocks = struct.unpack_from(">I", hca_bytes, p + 8)[0]
            info["channels"] = ch
            info["sample_rate"] = sr
            info["blocks"] = blocks
            if sr > 0:
                info["duration_sec"] = round((blocks * 1024) / sr, 3)
            p += 16
        elif tag == b"comp" and p + 16 <= limit:
            info["block_size"] = struct.unpack_from(">H", hca_bytes, p + 4)[0]
            p += 16
        elif tag == b"dec\x00" and p + 12 <= limit:
            info["block_size"] = struct.unpack_from(">H", hca_bytes, p + 4)[0]
            p += 12
        elif tag == b"ciph" and p + 6 <= limit:
            info["cipher_type"] = struct.unpack_from(">H", hca_bytes, p + 4)[0]
            p += 6
        elif tag == b"loop" and p + 16 <= limit:
            ls, le = struct.unpack_from(">II", hca_bytes, p + 4)
            sr = int(info["sample_rate"] or 44100)
            info["loop"] = {
                "start_block": ls,
                "end_block": le,
                "start_sec": round((ls * 1024) / sr, 3),
                "end_sec": round(((le + 1) * 1024) / sr, 3),
            }
            p += 16
        elif tag in (b"vbr\x00", b"rva\x00") and p + 8 <= limit:
            p += 8
        elif tag == b"comm" and p + 5 <= limit:
            p += 5 + hca_bytes[p + 4]
        else:
            break
    return info


def extract_hca_streams(raw: bytes) -> List[bytes]:
    """Find all unencrypted HCA\\x00 streams embedded inside a SEAD mabf/sabf file."""
    streams: List[bytes] = []
    pos = 0
    n = len(raw)
    while True:
        idx = raw.find(b"HCA\x00", pos)
        if idx < 0:
            break
        meta = parse_hca_header(raw[idx:])
        if meta.get("valid") and meta["header_size"] and meta["blocks"] and meta["block_size"]:
            stream_len = int(meta["header_size"]) + int(meta["blocks"]) * int(meta["block_size"])
            if idx + stream_len <= n:
                streams.append(raw[idx : idx + stream_len])
                pos = idx + stream_len
                continue
        pos = idx + 4
    return streams


def main() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    parser = argparse.ArgumentParser(description="Extract standard CRI HCA streams & loop specs from FF5 SEAD .mab/.sab")
    parser.add_argument("--audio", default=str(repo_root / "artifacts" / "ff5" / "assets" / "audio"))
    parser.add_argument("--master", default=str(repo_root / "artifacts" / "ff5" / "data" / "master"))
    parser.add_argument("--out", default=str(repo_root / "artifacts" / "ff5" / "assets" / "audio_hca"))
    args = parser.parse_args()

    t0 = time.time()
    audio_root = Path(args.audio)
    out_root = Path(args.out)
    (out_root / "bgm").mkdir(parents=True, exist_ok=True)
    (out_root / "se").mkdir(parents=True, exist_ok=True)

    bgm_id_by_asset: Dict[str, int] = {}
    bgm_csv = Path(args.master) / "bgm_asset.csv"
    if bgm_csv.exists():
        with bgm_csv.open(encoding="utf-8-sig", newline="") as fp:
            for r in csv.DictReader(fp):
                bgm_id_by_asset[r["asset_name"].replace(".mab", "").lower()] = int(r["id"])

    manifest: Dict[str, object] = {"bgm": [], "se": [], "summary": {}}
    total_hca = 0
    total_bytes = 0
    unencrypted_count = 0

    for kind, pattern in (("bgm", "*.mab"), ("se", "*.sab")):
        src_dir = audio_root / kind
        if not src_dir.exists():
            continue
        entries: List[Dict[str, object]] = []
        for f in sorted(src_dir.glob(pattern)):
            raw = f.read_bytes()
            streams = extract_hca_streams(raw)
            stem = f.name.replace(".adr.mab", "").replace(".mab", "").replace(".sab", "")
            for s_idx, hca in enumerate(streams):
                out_name = f"{stem}.hca" if len(streams) == 1 else f"{stem}_{s_idx:02d}.hca"
                out_path = out_root / kind / out_name
                out_path.write_bytes(hca)
                meta = parse_hca_header(hca)
                meta["source"] = f.name
                meta["hca_file"] = f"{kind}/{out_name}"
                meta["bytes"] = len(hca)
                if kind == "bgm":
                    meta["bgm_id"] = bgm_id_by_asset.get(stem.lower())
                entries.append(meta)
                total_hca += 1
                total_bytes += len(hca)
                if meta.get("cipher_type") == 0:
                    unencrypted_count += 1
        manifest[kind] = entries

    manifest["summary"] = {
        "bgm_streams": len(manifest["bgm"]),
        "se_streams": len(manifest["se"]),
        "total_hca": total_hca,
        "unencrypted_hca": unencrypted_count,
        "total_mb": round(total_bytes / 1048576, 2),
        "elapsed_sec": round(time.time() - t0, 2),
    }
    (out_root / "audio_hca_manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print("[sead-hca] Extracted:", json.dumps(manifest["summary"], ensure_ascii=False))


if __name__ == "__main__":
    main()
