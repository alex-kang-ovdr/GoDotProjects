#!/usr/bin/env python3
"""
Batch extractor for Heroes of the Storm Logic, Data, UI, L10N, and Assets.
Outputs to <repo>/artifacts/hos-extracted/ (gitignored) by default.

Usage:
  py extract_all.py --logic --data --asset-manifest --assets-core
  py extract_all.py --assets-all
  py extract_all.py --assets-filter "assets/units/heroes/hero_guldan/.*\\.m3$" --limit 50
"""

import argparse
import concurrent.futures
import json
import os
import re
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from casc_extract import CASCStorage, MNDXRoot, decode_blte

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_OUT = REPO_ROOT / "artifacts" / "hos-extracted"
ASSET_EXTS = {".m3", ".m3a", ".dds", ".ogg", ".wav", ".ttf", ".otf", ".stormcutscene"}


def safe_dest(out_root: Path, bucket: str, rel_path: str) -> Path:
    clean = rel_path.replace("\\", "/").lstrip("/")
    if os.name == "nt":
        s = f"{out_root}\\{bucket}\\{clean.replace('/', '\\')}"
        if len(s) >= 240 and not s.startswith("\\\\?\\"):
            return Path("\\\\?\\" + s)
        return Path(s)
    return out_root / bucket / clean


def safe_write(out_root: Path, bucket: str, rel_path: str, data: bytes) -> Path:
    dest = safe_dest(out_root, bucket, rel_path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    return dest


def run_assets_all(casc: CASCStorage, root: MNDXRoot, out_root: Path, workers: int) -> dict:
    """
    Fast sequential-read + multi-threaded BLTE decode/write extractor for all unique local assets.
    Deduplicates by CKey (saving ~1.36 GB / 30k duplicate writes) and records aliases in asset_aliases.json.
    Resumable: skips files already present on disk with non-zero size matching expected size.
    """
    t_scan = time.time()
    print("[assets-all] Scanning MNDX root and resolving local CKey -> archive offsets...", flush=True)
    jobs: list[tuple[int, int, int, str, int, str]] = []  # (arch_idx, arch_off, enc_sz, path, exp_sz, ext)
    ckey_to_canonical: dict[bytes, str] = {}
    aliases: dict[str, str] = {}
    skipped_existing = 0
    skipped_existing_bytes = 0
    ext_counts: Counter[str] = Counter()
    ext_bytes: Counter[str] = Counter()

    for path, ck, sz, fl in root.iter_entries():
        low = path.lower()
        ext = os.path.splitext(low)[1]
        if ext not in ASSET_EXTS:
            continue
        if ck in ckey_to_canonical:
            canon = ckey_to_canonical[ck]
            if low != canon.lower():
                aliases[path] = canon
            continue
        ek = casc.ckey_to_ekey(ck)
        if ek is None:
            continue
        loc = casc.idx.get(ek[:9])
        if loc is None:
            continue
        arch_idx, arch_off, enc_sz = loc
        ckey_to_canonical[ck] = path
        ext_counts[ext] += 1
        ext_bytes[ext] += sz

        dest = safe_dest(out_root, "assets", path)
        if dest.exists() and dest.stat().st_size == sz and sz > 0:
            skipped_existing += 1
            skipped_existing_bytes += sz
            continue
        jobs.append((arch_idx, arch_off, enc_sz, path, sz, ext))

    print(
        f"[assets-all] Scan done in {time.time()-t_scan:.1f}s: "
        f"{len(ckey_to_canonical):,} unique local assets ({sum(ext_bytes.values())/1024**3:.2f} GB), "
        f"{len(aliases):,} aliases, {skipped_existing:,} already on disk, {len(jobs):,} to extract.",
        flush=True,
    )

    # Save alias map
    (out_root / "asset_aliases.json").write_text(
        json.dumps(aliases, ensure_ascii=False), encoding="utf-8"
    )

    # Sort jobs by (archive_idx, archive_off) for sequential disk reads
    jobs.sort(key=lambda x: (x[0], x[1]))

    # Pre-create all needed directories once to avoid race conditions
    t_dir = time.time()
    parent_dirs = {safe_dest(out_root, "assets", j[3]).parent for j in jobs}
    for d in parent_dirs:
        d.mkdir(parents=True, exist_ok=True)
    print(f"[assets-all] Prepared {len(parent_dirs):,} directories in {time.time()-t_dir:.1f}s.", flush=True)

    # Extract in sequential read batches -> parallel BLTE decode & write
    t_ext = time.time()
    extracted_files = 0
    extracted_bytes = 0
    errors: list[dict] = []
    batch_size = 512

    def decode_and_write(item: tuple[bytes, Path, str]) -> tuple[int, str | None]:
        raw_chunk, dest_path, rel_p = item
        try:
            decoded = decode_blte(raw_chunk[30:])
            dest_path.write_bytes(decoded)
            return len(decoded), None
        except Exception as exc:
            return 0, f"{rel_p}: {exc}"

    total_jobs = len(jobs)
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        for start in range(0, total_jobs, batch_size):
            batch = jobs[start : start + batch_size]
            read_items: list[tuple[bytes, Path, str]] = []
            for arch_idx, arch_off, enc_sz, path, sz, ext in batch:
                f = casc._get_data_file(arch_idx)
                f.seek(arch_off)
                raw = f.read(enc_sz)
                read_items.append((raw, safe_dest(out_root, "assets", path), path))

            for written_len, err in pool.map(decode_and_write, read_items):
                if err is not None:
                    if len(errors) < 200:
                        errors.append({"error": err})
                else:
                    extracted_files += 1
                    extracted_bytes += written_len

            done = min(start + batch_size, total_jobs)
            if done % 5120 == 0 or done == total_jobs:
                dt = max(time.time() - t_ext, 0.001)
                mb = extracted_bytes / (1024 * 1024)
                speed = mb / dt
                pct = (done / total_jobs * 100.0) if total_jobs else 100.0
                rem_files = total_jobs - done
                eta = (dt / max(done, 1)) * rem_files
                print(
                    f"[assets-all] {done:>7,}/{total_jobs:,} ({pct:5.1f}%) | "
                    f"{mb/1024:6.2f} GB | {speed:6.1f} MB/s | errors={len(errors)} | ETA {eta:5.0f}s",
                    flush=True,
                )

    result = {
        "unique_local_assets": len(ckey_to_canonical),
        "aliases": len(aliases),
        "skipped_existing_files": skipped_existing,
        "skipped_existing_bytes": skipped_existing_bytes,
        "newly_extracted_files": extracted_files,
        "newly_extracted_bytes": extracted_bytes,
        "total_bytes_on_disk": skipped_existing_bytes + extracted_bytes,
        "error_count": len(errors),
        "sample_errors": errors[:20],
        "by_ext_files": dict(ext_counts),
        "by_ext_bytes": dict(ext_bytes),
        "elapsed_extract_sec": round(time.time() - t_ext, 2),
    }
    (out_root / "assets_all_summary.json").write_text(
        json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--logic", action="store_true", help="Extract all .galaxy scripts")
    ap.add_argument("--data", action="store_true", help="Extract all GameData/*.xml, .StormLayout, koKR *.txt")
    ap.add_argument("--asset-manifest", action="store_true", help="Build deduplicated local asset manifest JSON")
    ap.add_argument("--assets-core", action="store_true", help="Extract curated core UI icons + base hero/minion/structure .m3 models")
    ap.add_argument("--assets-all", action="store_true", help="Extract ALL unique local assets (.m3/.m3a/.dds/.ogg/.wav/.ttf/.otf/.stormcutscene)")
    ap.add_argument("--workers", type=int, default=8, help="Worker threads for --assets-all BLTE decode/write")
    ap.add_argument("--assets-filter", default=None, help="Regex to extract matching local assets")
    ap.add_argument("--limit", type=int, default=0, help="Max files for --assets-filter (0=unlimited)")
    args = ap.parse_args()

    t0 = time.time()
    casc = CASCStorage()
    casc.load_encoding()
    root = MNDXRoot(casc.read_root_raw())

    args.out = args.out.resolve()
    args.out.mkdir(parents=True, exist_ok=True)
    summary: dict = {
        "build": casc.build_info["Version"],
        "build_key": casc.build_info["Build Key"],
        "out_dir": str(args.out),
        "extracted": defaultdict(lambda: {"files": 0, "bytes": 0, "missing": 0}),
    }

    if args.assets_all:
        res = run_assets_all(casc, root, args.out, workers=args.workers)
        summary["assets_all"] = res

    if args.logic or args.data or args.asset_manifest or args.assets_core or args.assets_filter:
        asset_stats = defaultdict(lambda: {"entries": 0, "unique_local_ckeys": 0, "local_bytes": 0})
        seen_asset_ckeys: dict[str, set[bytes]] = defaultdict(set)
        manifest_samples: dict[str, list[dict]] = defaultdict(list)
        core_extracted = {"ui_icons": 0, "models_core": 0, "bytes": 0}
        filter_rx = re.compile(args.assets_filter, re.IGNORECASE) if args.assets_filter else None
        filter_cnt = 0

        def try_read(ck: bytes) -> bytes | None:
            ek = casc.ckey_to_ekey(ck)
            if ek is None or ek[:9] not in casc.idx:
                return None
            try:
                return casc.read_by_ekey(ek)
            except Exception:
                return None

        def is_local(ck: bytes) -> bool:
            ek = casc.ckey_to_ekey(ck)
            return ek is not None and (ek[:9] in casc.idx)

        written_paths: set[str] = set()

        for path, ck, sz, fl in root.iter_entries():
            low = path.lower()

            if args.logic and low.endswith(".galaxy"):
                if low not in written_paths:
                    data = try_read(ck)
                    if data is not None:
                        safe_write(args.out, "logic", path, data)
                        written_paths.add(low)
                        summary["extracted"]["logic"]["files"] += 1
                        summary["extracted"]["logic"]["bytes"] += len(data)
                    else:
                        summary["extracted"]["logic"]["missing"] += 1
                continue

            if args.data:
                bucket = None
                if "/gamedata/" in low and low.endswith(".xml"):
                    bucket = "data"
                elif low.endswith(".stormlayout"):
                    bucket = "ui"
                elif "kokr.stormdata" in low and low.endswith(".txt"):
                    bucket = "l10n"
                if bucket is not None:
                    if low not in written_paths:
                        data = try_read(ck)
                        if data is not None:
                            safe_write(args.out, bucket, path, data)
                            written_paths.add(low)
                            summary["extracted"][bucket]["files"] += 1
                            summary["extracted"][bucket]["bytes"] += len(data)
                        else:
                            summary["extracted"][bucket]["missing"] += 1
                    continue

            ext = Path(low).suffix
            if ext in (".m3", ".m3a", ".dds", ".ogg", ".wav"):
                if ext == ".m3":
                    acat = "model_m3"
                elif ext == ".m3a":
                    acat = "anim_m3a"
                elif ext == ".dds":
                    acat = "texture_ui_dds" if ("storm_ui_" in low or "ui_targetportrait" in low or "/icons/" in low) else "texture_world_dds"
                else:
                    acat = "audio_ogg_wav"

                if args.asset_manifest:
                    asset_stats[acat]["entries"] += 1
                    if ck not in seen_asset_ckeys[acat] and is_local(ck):
                        seen_asset_ckeys[acat].add(ck)
                        asset_stats[acat]["unique_local_ckeys"] += 1
                        asset_stats[acat]["local_bytes"] += sz
                        if len(manifest_samples[acat]) < 25:
                            manifest_samples[acat].append({"path": path, "size": sz})

                if args.assets_core and low not in written_paths:
                    want_core = False
                    core_key = None
                    if ext == ".dds" and "storm_ui_icon_" in low and core_extracted["ui_icons"] < 300:
                        want_core = True
                        core_key = "ui_icons"
                    elif ext == ".m3" and (
                        ("minion" in low or "tower" in low or "fort" in low or "keep" in low or "core" in low or "regenglobe" in low)
                        and "base.stormassets/assets/" in low
                        and core_extracted["models_core"] < 120
                    ):
                        want_core = True
                        core_key = "models_core"
                    if want_core:
                        data = try_read(ck)
                        if data is not None:
                            safe_write(args.out, "assets", path, data)
                            written_paths.add(low)
                            core_extracted[core_key] += 1
                            core_extracted["bytes"] += len(data)
                            summary["extracted"]["assets_core"]["files"] += 1
                            summary["extracted"]["assets_core"]["bytes"] += len(data)

                if filter_rx is not None and filter_rx.search(path) and low not in written_paths:
                    if args.limit == 0 or filter_cnt < args.limit:
                        data = try_read(ck)
                        if data is not None:
                            safe_write(args.out, "assets", path, data)
                            written_paths.add(low)
                            filter_cnt += 1
                            summary["extracted"]["assets_filter"]["files"] += 1
                            summary["extracted"]["assets_filter"]["bytes"] += len(data)

        if args.asset_manifest:
            summary["asset_manifest"] = {
                "stats": {k: dict(v) for k, v in asset_stats.items()},
                "samples": dict(manifest_samples),
            }
            (args.out / "asset_manifest.json").write_text(
                json.dumps(summary["asset_manifest"], indent=2, ensure_ascii=False), encoding="utf-8"
            )
        if args.assets_core:
            summary["assets_core_breakdown"] = core_extracted

    casc.close()
    elapsed = round(time.time() - t0, 2)
    summary["elapsed_sec"] = elapsed
    summary["extracted"] = dict(summary["extracted"])

    (args.out / "extraction_summary.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"All requested operations completed in {elapsed}s -> {args.out}", flush=True)


if __name__ == "__main__":
    main()
