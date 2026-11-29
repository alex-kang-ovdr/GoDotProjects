#!/usr/bin/env python3
"""Extract all FF5 Pixel Remaster structured game data from APK into artifacts/ff5/data/.

Extracts:
  - 92 Master CSV tables (master/*.csv)
  - 12-language localization messages (message/*.txt + common_message/*.txt)
  - 397 Monster AI JSON scripts (monster_ai/*.json)
  - Script VM master spec (vm/common_master.json + sandbox JSONs)
  - Battle & Map event scripts (battle_script/*.json, map_script/*.json, common_battle_script/*.json)
  - All 237 map bundles' Tiled JSONs & map-local scripts (maps/<relpath>)
  - Addressables catalog.json, settings.json, revision.dat, AssetsPath.json
"""

from __future__ import annotations

import argparse
import json
import os
import time
import zipfile
from pathlib import Path
from typing import Dict, List

from unityfs_core import (
    DEFAULT_APK_PATH,
    decompress_unityfs,
    parse_serialized_file,
    parse_text_asset,
)


def sanitize_relpath(container_path: str, fallback_dir: str, asset_name: str, default_ext: str) -> str:
    if container_path:
        p = container_path.replace("\\", "/")
        for prefix in (
            "Assets/GameAssets/Serial/Data/Master/",
            "Assets/GameAssets/Serial/Data/Message/",
            "Assets/GameAssets/Serial/Res/Battle/MonsterAI/",
            "Assets/GameAssets/Serial/Res/Battle/BattleScript/",
            "Assets/GameAssets/Serial/Res/Map/",
            "Assets/GameAssets/Common/Data/",
            "Assets/GameAssets/",
            "assets/",
        ):
            if p.lower().startswith(prefix.lower()):
                p = p[len(prefix) :]
                break
        p = p.lstrip("/")
        return p
    safe = "".join(c if c.isalnum() or c in "._-" else "_" for c in asset_name)
    if not safe.endswith(default_ext):
        safe += default_ext
    return f"{fallback_dir}/{safe}" if fallback_dir else safe


def extract_bundle_text_assets(
    z: zipfile.ZipFile,
    bundle_entry: str,
    out_dir: Path,
    default_ext: str = ".json",
    preserve_container_subpath: bool = False,
) -> Dict[str, int]:
    st, nodes = decompress_unityfs(z.read(bundle_entry))
    cab = st[nodes[0].offset : nodes[0].offset + nodes[0].size]
    sf = parse_serialized_file(cab)
    count = 0
    total_bytes = 0
    used_paths: Dict[str, int] = {}
    for obj in sf.objects:
        if obj.class_id != 49:  # TextAsset
            continue
        name, raw = parse_text_asset(cab, obj)
        cpath = sf.container.get(obj.path_id, "")
        if preserve_container_subpath and cpath:
            rel = sanitize_relpath(cpath, "", name, default_ext)
        else:
            ext = Path(cpath).suffix if cpath else default_ext
            if not ext:
                ext = default_ext
            safe = "".join(c if c.isalnum() or c in "._-" else "_" for c in name)
            rel = safe if safe.endswith(ext) else safe + ext
        if rel in used_paths:
            used_paths[rel] += 1
            stem, suf = os.path.splitext(rel)
            rel = f"{stem}_{used_paths[rel]}{suf}"
        else:
            used_paths[rel] = 0
        target = out_dir / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
        count += 1
        total_bytes += len(raw)
    return {"files": count, "bytes": total_bytes}


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract FF5 Pixel Remaster data from APK")
    parser.add_argument("--apk", default=DEFAULT_APK_PATH, help="Path to FF5 Pixel Remaster APK")
    parser.add_argument(
        "--out",
        default=str(Path(__file__).resolve().parents[3] / "artifacts" / "ff5" / "data"),
        help="Output directory (default: <worktree>/artifacts/ff5/data)",
    )
    parser.add_argument("--skip-maps", action="store_true", help="Skip 237 map bundles")
    args = parser.parse_args()

    t0 = time.time()
    out_root = Path(args.out)
    out_root.mkdir(parents=True, exist_ok=True)
    manifest: Dict[str, object] = {"apk": args.apk, "out": str(out_root), "sections": {}}

    with zipfile.ZipFile(args.apk) as z:
        names = z.namelist()

        # 1. Direct APK metadata files
        meta_dir = out_root / "meta"
        meta_dir.mkdir(parents=True, exist_ok=True)
        meta_count = 0
        meta_bytes = 0
        for entry in ("assets/aa/catalog.json", "assets/aa/settings.json", "assets/aa/link.xml", "assets/revision.dat"):
            if entry in names:
                raw = z.read(entry)
                (meta_dir / Path(entry).name).write_bytes(raw)
                meta_count += 1
                meta_bytes += len(raw)
        manifest["sections"]["meta"] = {"files": meta_count, "bytes": meta_bytes}

        # 2. Targeted core data bundles
        targets: List[tuple[str, str, str, bool]] = [
            ("master_assets_all_", "master", ".csv", False),
            ("message_assets_all_", "message", ".txt", False),
            ("common_message_assets_all_", "common_message", ".txt", False),
            ("monster_ai_assets_all_", "monster_ai", ".json", False),
            ("battle_script_assets_all_", "battle_script", ".json", False),
            ("common_battle_script_assets_all_", "common_battle_script", ".json", False),
            ("map_script_assets_all_", "map_script", ".json", False),
            ("script_editor_common_assets_all_", "vm", ".json", True),
            ("battleextradata_assets_all_", "battle_extra", ".json", False),
        ]
        for prefix, sub, ext, preserve in targets:
            bn = next((n for n in names if f"/{prefix}" in n and n.endswith(".bundle")), None)
            if not bn:
                manifest["sections"][sub] = {"files": 0, "bytes": 0, "missing": True}
                continue
            stats = extract_bundle_text_assets(z, bn, out_root / sub, ext, preserve)
            stats["bundle"] = bn
            manifest["sections"][sub] = stats
            print(f"[data] {sub:22s}: {stats['files']:5d} files ({stats['bytes']/1024/1024:6.2f} MB)")

        # 3. All map_* bundles (Tiled JSONs, collision, attribute, hidden_passage, encount_grid, transportation, local scripts)
        if not args.skip_maps:
            map_bundles = sorted(n for n in names if n.startswith("assets/assetpack/map_") and n.endswith(".bundle"))
            m_files = 0
            m_bytes = 0
            m_bundles_with_data = 0
            maps_dir = out_root / "maps"
            for bn in map_bundles:
                # skip map_ui / map_far / map_near pure-texture bundles if they have no TextAssets
                if any(bn.startswith(f"assets/assetpack/{p}") for p in ("map_ui_", "map_far_", "map_near_")):
                    continue
                stats = extract_bundle_text_assets(z, bn, maps_dir, ".json", preserve_container_subpath=True)
                if stats["files"] > 0:
                    m_bundles_with_data += 1
                    m_files += stats["files"]
                    m_bytes += stats["bytes"]
            manifest["sections"]["maps"] = {
                "bundles_processed": m_bundles_with_data,
                "files": m_files,
                "bytes": m_bytes,
            }
            print(f"[data] {'maps':22s}: {m_files:5d} files from {m_bundles_with_data} bundles ({m_bytes/1024/1024:6.2f} MB)")

    manifest["elapsed_sec"] = round(time.time() - t0, 2)
    (out_root / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[data] Done in {manifest['elapsed_sec']}s -> {out_root}")


if __name__ == "__main__":
    main()
