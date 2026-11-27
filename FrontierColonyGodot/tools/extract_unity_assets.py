#!/usr/bin/env python3
"""Extract 100% of Unity 2022 assets & metadata from RimWorldWin64_Data for Godot.

Requires: UnityPy, Pillow (and ffmpeg on PATH for --audio-format ogg).

Outputs:
  <assets_out>/textures/...            Decoded Texture2D assets as PNG (3,504)
  <assets_out>/sprites/...             Decoded Sprite assets as PNG (2)
  <assets_out>/audio/...               Decoded AudioClip assets as OGG Vorbis / WAV (2,437)
  <assets_out>/fonts/...               Embedded TTF/OTF font files (3)
  <assets_out>/text/...                Embedded TextAsset files (16, BOM-aware .xml/.json/.txt)
  <assets_out>/meshes/...              Exported Mesh files (.obj, 13)
  <assets_out>/shaders/...             Exported ShaderLab files (.shader, 218)
  <manifest_out>/unity_assets_manifest.json    Full index + 12,744-object accounting
  <manifest_out>/defs_asset_links.json         Defs texPath/clipPath -> res:// mapping
  <manifest_out>/materials_and_shaders.json    Full Material properties + Shader metadata
  <manifest_out>/monoscripts_index.json        All 6,341 MonoScript assembly/namespace/class entries
  <manifest_out>/unity_settings_and_scenes.json PlayerSettings/Input/Audio/Physics/Scenes/MonoBehaviours
  <text_json_out>/*.json                       Parsed TextAssets (player_created_bios, pawn_names, charsets)
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import math
import os
import re
import shutil
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import UnityPy

INVALID_PATH_CHARS = re.compile(r'[<>:"|?*\x00-\x1f]')

GDIGNORE_TEXT = (
    "# Prevent Godot Editor from auto-importing 5,900+ extracted binary assets on startup.\n"
    "# DefsDatabase loads these PNG/OGG/TTF/OBJ files directly via Image.load_from_file()\n"
    "# and AudioStreamOggVorbis.load_from_file(). Delete this file if you want Godot to\n"
    "# generate .import resources for them in the FileSystem dock.\n"
)

SETTINGS_AND_SCENE_TYPES = frozenset({
    "PlayerSettings",
    "InputManager",
    "TagManager",
    "AudioManager",
    "GraphicsSettings",
    "TimeManager",
    "PhysicsManager",
    "BuildSettings",
    "DelayedCallManager",
    "MonoManager",
    "ScriptMapper",
    "GameObject",
    "Transform",
    "Camera",
    "AudioListener",
    "RenderSettings",
    "LightmapSettings",
    "NavMeshSettings",
    "PreloadData",
})


def sanitize_rel_path(raw: str) -> Path:
    parts = [p for p in raw.replace("\\", "/").split("/") if p and p not in (".", "..")]
    clean_parts = []
    for p in parts:
        c = INVALID_PATH_CHARS.sub("_", p).strip(" .")
        clean_parts.append(c or "_")
    return Path(*clean_parts) if clean_parts else Path("unnamed")


def unique_path(target: Path, used: set[str]) -> Path:
    key = str(target).lower()
    if key not in used:
        used.add(key)
        return target
    stem = target.stem
    suffix = target.suffix
    parent = target.parent
    idx = 2
    while True:
        cand = parent / f"{stem}__{idx}{suffix}"
        ckey = str(cand).lower()
        if ckey not in used:
            used.add(ckey)
            return cand
        idx += 1


def sanitize_json_numbers(obj: Any) -> Any:
    if isinstance(obj, float):
        if math.isnan(obj):
            return None
        if math.isinf(obj):
            return "Infinity" if obj > 0 else "-Infinity"
        return obj
    if isinstance(obj, dict):
        return {k: sanitize_json_numbers(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [sanitize_json_numbers(x) for x in obj]
    return obj


def write_json(path: Path, data: Any, indent: int | None = 2) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(
        sanitize_json_numbers(data),
        ensure_ascii=False,
        allow_nan=False,
        indent=indent,
        separators=(",", ":") if indent is None else None,
    )
    if indent is not None:
        text += "\n"
    raw = text.encode("utf-8")
    path.write_bytes(raw)
    return len(raw)


def to_json_safe(obj: Any, depth: int = 0) -> Any:
    if depth > 12:
        return str(obj)
    if obj is None or isinstance(obj, (bool, int, float, str)):
        return obj
    if isinstance(obj, (bytes, bytearray, memoryview)):
        return {"_bytes_len": len(obj)}
    if isinstance(obj, dict):
        return {str(k): to_json_safe(v, depth + 1) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, set)):
        if len(obj) > 2000:
            return {"_list_len": len(obj), "_sample": [to_json_safe(x, depth + 1) for x in list(obj)[:20]]}
        return [to_json_safe(x, depth + 1) for x in obj]
    if hasattr(obj, "__dict__"):
        return {str(k): to_json_safe(v, depth + 1) for k, v in vars(obj).items() if not str(k).startswith("_")}
    return str(obj)


def encode_wav_to_ogg(wav_bytes: bytes, dest: Path, ffmpeg_exe: str, quality: str = "5") -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    proc = subprocess.run(
        [
            ffmpeg_exe,
            "-y",
            "-loglevel",
            "error",
            "-f",
            "wav",
            "-i",
            "pipe:0",
            "-c:a",
            "libvorbis",
            "-q:a",
            quality,
            str(dest),
        ],
        input=wav_bytes,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0 or not dest.is_file() or dest.stat().st_size == 0:
        raise RuntimeError(proc.stderr.decode("utf-8", errors="replace").strip() or f"ffmpeg exit {proc.returncode}")
    return dest.stat().st_size


def save_png(img: Any, dest: Path) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, format="PNG", optimize=False)
    return dest.stat().st_size


def xml_elem_to_simple_json(el: ET.Element) -> Any:
    if len(el) == 0:
        return (el.text or "").strip()
    if all(c.tag == "li" for c in el):
        return [xml_elem_to_simple_json(c) for c in el]
    out: dict[str, Any] = {}
    counts = Counter(c.tag for c in el)
    for c in el:
        val = xml_elem_to_simple_json(c)
        if counts[c.tag] > 1:
            out.setdefault(c.tag, []).append(val)
        else:
            out[c.tag] = val
    return out


def parse_text_assets_to_json(text_meta: list[dict[str, Any]], project_root: Path, out_dir: Path) -> dict[str, Any]:
    """Convert extracted Unity TextAssets (XML bios, name banks, charsets, perf JSON) into Godot JSON."""
    bios_by_source: dict[str, list[dict[str, Any]]] = {}
    pawn_names: dict[str, list[str]] = {}
    char_sets: dict[str, str] = {}
    perf_configs: dict[str, Any] = {}
    other_texts: dict[str, str] = {}

    for entry in text_meta:
        p = project_root / entry["file"].replace("res://", "")
        if not p.is_file():
            continue
        raw_text = p.read_text(encoding="utf-8-sig", errors="replace")
        rm = (entry.get("resourcePath") or entry.get("name") or p.stem).lower()

        if p.suffix.lower() == ".xml" and "backstories/" in rm:
            try:
                root = ET.fromstring(raw_text)
                bios = [xml_elem_to_simple_json(child) for child in root if child.tag == "PawnBio"]
                bios_by_source[p.stem] = bios
            except ET.ParseError:
                other_texts[rm] = raw_text
        elif rm.startswith("text/names/"):
            key = p.stem
            lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip() and not ln.strip().startswith("//")]
            pawn_names[key] = lines
        elif "characters" in rm:
            char_sets[p.stem] = raw_text.strip()
        elif p.suffix.lower() == ".json":
            try:
                perf_configs[p.stem] = json.loads(raw_text)
            except json.JSONDecodeError:
                other_texts[rm] = raw_text
        else:
            other_texts[rm] = raw_text

    total_bios = sum(len(v) for v in bios_by_source.values())
    b_bios = write_json(
        out_dir / "player_created_bios.json",
        {
            "schema_version": 1,
            "total_bios": total_bios,
            "sources": {k: len(v) for k, v in sorted(bios_by_source.items())},
            "bios": dict(sorted(bios_by_source.items())),
        },
        indent=None,
    )
    b_names = write_json(
        out_dir / "pawn_names.json",
        {
            "schema_version": 1,
            "banks": {k: len(v) for k, v in sorted(pawn_names.items())},
            "names": dict(sorted(pawn_names.items())),
        },
        indent=2,
    )
    b_chars = write_json(
        out_dir / "character_sets.json",
        {"schema_version": 1, "sets": dict(sorted(char_sets.items()))},
        indent=2,
    )
    b_perf = write_json(
        out_dir / "performance_and_misc.json",
        {"schema_version": 1, "performance": dict(sorted(perf_configs.items())), "other": dict(sorted(other_texts.items()))},
        indent=2,
    )

    manifest = {
        "schema_version": 1,
        "format": "godot-rworld-unity-text-assets-json",
        "stats": {
            "source_text_assets": len(text_meta),
            "player_created_bios": total_bios,
            "pawn_name_banks": len(pawn_names),
            "total_pawn_names": sum(len(v) for v in pawn_names.values()),
            "character_sets": len(char_sets),
        },
        "files": {
            "player_created_bios": {"file": "player_created_bios.json", "bytes": b_bios},
            "pawn_names": {"file": "pawn_names.json", "bytes": b_names},
            "character_sets": {"file": "character_sets.json", "bytes": b_chars},
            "performance_and_misc": {"file": "performance_and_misc.json", "bytes": b_perf},
        },
    }
    write_json(out_dir / "manifest.json", manifest, indent=2)
    return manifest


def collect_defs_paths(defs_dir: Path) -> tuple[set[str], set[str]]:
    tex_paths: set[str] = set()
    clip_paths: set[str] = set()
    by_type = defs_dir / "by_type"
    if not by_type.is_dir():
        return tex_paths, clip_paths

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            for k, v in node.items():
                if isinstance(v, str) and v:
                    if k in ("texPath", "texturePath", "uiIconPath", "iconPath", "maskPath", "pollutionOverlayTexturePath"):
                        tex_paths.add(v)
                    elif k == "clipPath":
                        clip_paths.add(v)
                else:
                    walk(v)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    for jf in sorted(by_type.glob("*.json")):
        try:
            data = json.loads(jf.read_text(encoding="utf-8"))
            walk(data.get("defs"))
        except Exception:
            continue
    return tex_paths, clip_paths


def build_defs_asset_links(
    tex_paths: set[str],
    clip_paths: set[str],
    tex_by_rm: dict[str, str],
    aud_by_rm: dict[str, str],
) -> dict[str, Any]:
    tex_exact: dict[str, str] = {}
    tex_by_dir: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for rm_key, res_path in tex_by_rm.items():
        norm = rm_key.lower()
        if norm.startswith("textures/"):
            norm = norm[len("textures/") :]
        tex_exact[norm] = res_path
        parent = norm.rsplit("/", 1)[0] if "/" in norm else ""
        tex_by_dir[parent].append((norm, res_path))

    aud_exact: dict[str, str] = {}
    aud_by_dir: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for rm_key, res_path in aud_by_rm.items():
        norm = rm_key.lower()
        if norm.startswith("sounds/"):
            norm = norm[len("sounds/") :]
        aud_exact[norm] = res_path
        parent = norm.rsplit("/", 1)[0] if "/" in norm else ""
        aud_by_dir[parent].append((norm, res_path))

    tex_links: dict[str, Any] = {}
    tex_unmatched: list[str] = []
    for tp in sorted(tex_paths):
        low = tp.strip("/").lower()
        if low in tex_exact:
            tex_links[tp] = [tex_exact[low]]
            continue
        matches: list[str] = []
        if low in tex_by_dir:
            matches = [rp for _, rp in sorted(tex_by_dir[low])]
        else:
            parent = low.rsplit("/", 1)[0] if "/" in low else ""
            prefix = low + "_"
            for k, rp in sorted(tex_by_dir.get(parent, [])):
                if k.startswith(prefix):
                    matches.append(rp)
        if matches:
            tex_links[tp] = matches
        else:
            tex_unmatched.append(tp)

    aud_links: dict[str, Any] = {}
    aud_unmatched: list[str] = []
    for cp in sorted(clip_paths):
        low = cp.strip("/").lower()
        if low in aud_exact:
            aud_links[cp] = [aud_exact[low]]
            continue
        matches = []
        if low in aud_by_dir:
            matches = [rp for _, rp in sorted(aud_by_dir[low])]
        else:
            parent = low.rsplit("/", 1)[0] if "/" in low else ""
            prefix = low + "_"
            for k, rp in sorted(aud_by_dir.get(parent, [])):
                if k.startswith(prefix):
                    matches.append(rp)
        if matches:
            aud_links[cp] = matches
        else:
            aud_unmatched.append(cp)

    return {
        "textures": {
            "referenced_paths": len(tex_paths),
            "matched_paths": len(tex_links),
            "unmatched_paths": tex_unmatched,
            "links": tex_links,
        },
        "audio": {
            "referenced_paths": len(clip_paths),
            "matched_paths": len(aud_links),
            "unmatched_paths": aud_unmatched,
            "links": aud_links,
        },
    }


def main(argv: list[str] | None = None) -> int:
    project_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Extract 100% of Unity assets & metadata from RimWorldWin64_Data.")
    parser.add_argument("--data-dir", type=Path, default=Path(r"C:\Temp\R_world\RimWorldWin64_Data"))
    parser.add_argument("--assets-out", type=Path, default=project_root / "assets" / "r_world")
    parser.add_argument("--manifest-out", type=Path, default=project_root / "data" / "assets_manifest")
    parser.add_argument("--text-json-out", type=Path, default=project_root / "data" / "unity_text_assets")
    parser.add_argument("--defs-dir", type=Path, default=project_root / "data" / "defs")
    parser.add_argument("--audio-format", choices=("ogg", "wav"), default="ogg")
    parser.add_argument("--ogg-quality", default="5")
    parser.add_argument("--reuse-media", action="store_true", help="Reuse already-extracted non-empty PNG/OGG files instead of re-encoding")
    parser.add_argument("--workers", type=int, default=min(12, max(4, (os.cpu_count() or 4))))
    args = parser.parse_args(argv)

    t0 = time.perf_counter()
    data_dir: Path = args.data_dir
    assets_out: Path = args.assets_out
    manifest_out: Path = args.manifest_out
    audio_format: str = args.audio_format
    ffmpeg_exe = shutil.which("ffmpeg")
    if audio_format == "ogg" and not ffmpeg_exe:
        print("Warning: ffmpeg not found on PATH; falling back to WAV audio output.", file=sys.stderr)
        audio_format = "wav"

    print(f"Loading Unity assets from {data_dir} (reuse_media={args.reuse_media})...", flush=True)
    env = UnityPy.load(str(data_dir))

    rm_map: dict[tuple[str, int], str] = {}
    for obj in env.objects:
        if obj.type.name == "ResourceManager":
            d = obj.read()
            for k, pptr in (getattr(d, "m_Container", None) or []):
                try:
                    target = pptr.deref()
                    if target is not None:
                        rm_map[(target.assets_file.name, target.path_id)] = k
                except Exception:
                    pass
    print(f"Resolved {len(rm_map)} ResourceManager entries.", flush=True)

    # Clean only Unity-owned subdirectories cleanly; always preserve .gdignore & non-Unity folders
    assets_out.mkdir(parents=True, exist_ok=True)
    (assets_out / ".gdignore").write_text(GDIGNORE_TEXT, encoding="utf-8")
    clean_dirs = ["text", "shaders", "fonts", "sprites", "meshes"]
    if not args.reuse_media:
        clean_dirs.extend(["textures", "audio"])
    for sub in clean_dirs:
        p = assets_out / sub
        if p.exists():
            shutil.rmtree(p)

    used_paths: set[str] = set()
    textures_meta: dict[str, Any] = {}
    placeholder_textures: list[dict[str, Any]] = []
    tex_by_rm: dict[str, str] = {}
    sprites_meta: dict[str, Any] = {}
    audio_meta: dict[str, Any] = {}
    aud_by_rm: dict[str, str] = {}
    fonts_meta: list[dict[str, Any]] = []
    system_fonts_meta: list[dict[str, Any]] = []
    text_meta: list[dict[str, Any]] = []
    meshes_meta: list[dict[str, Any]] = []
    materials_meta: list[dict[str, Any]] = []
    shaders_meta: list[dict[str, Any]] = []
    monoscripts_meta: list[dict[str, Any]] = []
    monobehaviours_meta: list[dict[str, Any]] = []
    settings_and_scenes: list[dict[str, Any]] = []

    object_type_counts = Counter()
    stats = Counter()
    errors: list[str] = []

    def to_res_path(p: Path) -> str:
        rel = p.relative_to(project_root).as_posix()
        return f"res://{rel}"

    tex_futures: list[tuple[concurrent.futures.Future[int] | None, Path, str, dict[str, Any], str | None]] = []
    audio_futures: list[tuple[concurrent.futures.Future[int] | None, Path, str, dict[str, Any], str | None]] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        for obj in env.objects:
            t = obj.type.name
            object_type_counts[t] += 1
            key = (obj.assets_file.name, obj.path_id)
            rm_path = rm_map.get(key)

            if t == "Texture2D":
                try:
                    d = obj.read()
                    w = int(getattr(d, "m_Width", 0) or 0)
                    h = int(getattr(d, "m_Height", 0) or 0)
                    if w <= 0 or h <= 0:
                        stats["placeholder_textures"] += 1
                        placeholder_textures.append({
                            "name": d.m_Name,
                            "sourceAsset": obj.assets_file.name,
                            "pathId": obj.path_id,
                            "width": w,
                            "height": h,
                            "reason": "0x0 runtime dynamic font atlas placeholder",
                        })
                        continue
                    if rm_path:
                        rel_str = rm_path[len("textures/") :] if rm_path.lower().startswith("textures/") else rm_path
                        dest = unique_path(assets_out / "textures" / sanitize_rel_path(rel_str).with_suffix(".png"), used_paths)
                    else:
                        sub = sanitize_rel_path(obj.assets_file.name)
                        name = sanitize_rel_path(d.m_Name or f"tex_{obj.path_id}")
                        dest = unique_path((assets_out / "textures" / "_unmapped" / sub / name).with_suffix(".png"), used_paths)
                    res_p = to_res_path(dest)
                    meta_key = rm_path or f"_unmapped/{obj.assets_file.name}/{d.m_Name or obj.path_id}"
                    entry = {
                        "name": d.m_Name,
                        "resourcePath": rm_path,
                        "file": res_p,
                        "width": w,
                        "height": h,
                        "format": str(getattr(d, "m_TextureFormat", "")),
                        "sourceAsset": obj.assets_file.name,
                    }
                    if args.reuse_media and dest.is_file() and dest.stat().st_size > 0:
                        tex_futures.append((None, dest, meta_key, entry, rm_path))
                    else:
                        img = d.image
                        fut = pool.submit(save_png, img, dest)
                        tex_futures.append((fut, dest, meta_key, entry, rm_path))
                except Exception as e:
                    stats["texture_errors"] += 1
                    errors.append(f"Texture2D {rm_path or obj.path_id}: {e}")

            elif t == "Sprite":
                try:
                    d = obj.read()
                    img = d.image
                    name = sanitize_rel_path(rm_path or d.m_Name or f"sprite_{obj.path_id}")
                    dest = unique_path((assets_out / "sprites" / name).with_suffix(".png"), used_paths)
                    size_b = save_png(img, dest)
                    sprites_meta[d.m_Name or str(obj.path_id)] = {
                        "name": d.m_Name,
                        "resourcePath": rm_path,
                        "file": to_res_path(dest),
                        "width": img.width,
                        "height": img.height,
                        "bytes": size_b,
                    }
                    stats["extracted_sprites"] += 1
                except Exception as e:
                    stats["sprite_errors"] += 1
                    errors.append(f"Sprite {rm_path or obj.path_id}: {e}")

            elif t == "AudioClip":
                try:
                    d = obj.read()
                    ext = ".ogg" if audio_format == "ogg" else ".wav"
                    if rm_path:
                        rel_str = rm_path[len("sounds/") :] if rm_path.lower().startswith("sounds/") else rm_path
                        base_rel = sanitize_rel_path(rel_str)
                    else:
                        base_rel = Path("_unmapped") / sanitize_rel_path(d.m_Name or f"audio_{obj.path_id}")
                    single_dest = (assets_out / "audio" / base_rel).with_suffix(ext)

                    if args.reuse_media and single_dest.is_file() and single_dest.stat().st_size > 0:
                        dest = unique_path(single_dest, used_paths)
                        entry = {
                            "name": d.m_Name,
                            "resourcePath": rm_path,
                            "file": to_res_path(dest),
                            "format": audio_format,
                            "durationSec": round(float(getattr(d, "m_Length", 0.0) or 0.0), 3),
                            "channels": int(getattr(d, "m_Channels", 0) or 0),
                            "frequency": int(getattr(d, "m_Frequency", 0) or 0),
                        }
                        audio_futures.append((None, dest, rm_path or d.m_Name, entry, rm_path))
                    else:
                        samples = d.samples
                        if not samples:
                            stats["skipped_empty_audio"] += 1
                            continue
                        sample_items = list(samples.items())
                        for idx, (_samp_name, wav_bytes) in enumerate(sample_items):
                            cur_rel = base_rel if len(sample_items) == 1 else base_rel.with_name(f"{base_rel.name}_{idx}")
                            dest = unique_path((assets_out / "audio" / cur_rel).with_suffix(ext), used_paths)
                            meta_key = rm_path if len(sample_items) == 1 and rm_path else f"{rm_path or d.m_Name}#{idx}"
                            entry = {
                                "name": d.m_Name,
                                "resourcePath": rm_path,
                                "file": to_res_path(dest),
                                "format": audio_format,
                                "durationSec": round(float(getattr(d, "m_Length", 0.0) or 0.0), 3),
                                "channels": int(getattr(d, "m_Channels", 0) or 0),
                                "frequency": int(getattr(d, "m_Frequency", 0) or 0),
                            }
                            if audio_format == "ogg":
                                fut = pool.submit(encode_wav_to_ogg, wav_bytes, dest, ffmpeg_exe, args.ogg_quality)
                            else:
                                def _write_wav(b: bytes, p: Path) -> int:
                                    p.parent.mkdir(parents=True, exist_ok=True)
                                    p.write_bytes(b)
                                    return len(b)
                                fut = pool.submit(_write_wav, wav_bytes, dest)
                            audio_futures.append((fut, dest, meta_key, entry, rm_path if idx == 0 else None))
                except Exception as e:
                    stats["audio_errors"] += 1
                    errors.append(f"AudioClip {rm_path or obj.path_id}: {e}")

            elif t == "Font":
                try:
                    d = obj.read()
                    raw_font = bytes(getattr(d, "m_FontData", b"") or b"")
                    if raw_font:
                        ext = ".otf" if raw_font[:4] == b"OTTO" else ".ttf"
                        name = sanitize_rel_path(d.m_Name or f"font_{obj.path_id}")
                        dest = unique_path((assets_out / "fonts" / name).with_suffix(ext), used_paths)
                        dest.parent.mkdir(parents=True, exist_ok=True)
                        dest.write_bytes(raw_font)
                        fonts_meta.append({
                            "name": d.m_Name,
                            "resourcePath": rm_path,
                            "file": to_res_path(dest),
                            "bytes": len(raw_font),
                        })
                        stats["extracted_fonts"] += 1
                    else:
                        system_fonts_meta.append({
                            "name": d.m_Name,
                            "resourcePath": rm_path,
                            "sourceAsset": obj.assets_file.name,
                            "fontNames": list(getattr(d, "m_FontNames", []) or []),
                            "fontSize": getattr(d, "m_FontSize", None),
                        })
                except Exception as e:
                    errors.append(f"Font {obj.path_id}: {e}")

            elif t == "TextAsset":
                try:
                    d = obj.read()
                    script = getattr(d, "m_Script", "")
                    raw_bytes = script if isinstance(script, bytes) else str(script).encode("utf-8")
                    rel = sanitize_rel_path(rm_path or d.m_Name or f"text_{obj.path_id}")
                    # Strip UTF-8 BOM before sniffing format so BOM-prefixed XML gets .xml
                    no_bom = raw_bytes[3:] if raw_bytes.startswith(b"\xef\xbb\xbf") else raw_bytes
                    stripped = no_bom.lstrip()[:32]
                    ext = ".xml" if stripped.startswith(b"<") else (".json" if stripped.startswith((b"{", b"[")) else ".txt")
                    dest = unique_path((assets_out / "text" / rel).with_suffix(ext), used_paths)
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_bytes(raw_bytes)
                    text_meta.append({
                        "name": d.m_Name,
                        "resourcePath": rm_path,
                        "file": to_res_path(dest),
                        "bytes": len(raw_bytes),
                    })
                    stats["extracted_text_assets"] += 1
                except Exception as e:
                    errors.append(f"TextAsset {obj.path_id}: {e}")

            elif t == "Mesh":
                try:
                    d = obj.read()
                    obj_text = d.export()
                    if obj_text:
                        name = sanitize_rel_path(rm_path or d.m_Name or f"mesh_{obj.path_id}")
                        dest = unique_path((assets_out / "meshes" / name).with_suffix(".obj"), used_paths)
                        dest.parent.mkdir(parents=True, exist_ok=True)
                        raw_b = obj_text.encode("utf-8")
                        dest.write_bytes(raw_b)
                        meshes_meta.append({
                            "name": d.m_Name,
                            "resourcePath": rm_path,
                            "file": to_res_path(dest),
                            "bytes": len(raw_b),
                        })
                        stats["extracted_meshes"] += 1
                except Exception as e:
                    errors.append(f"Mesh {obj.path_id}: {e}")

            elif t == "Material":
                try:
                    d = obj.read()
                    shader_name = None
                    sh_pptr = getattr(d, "m_Shader", None)
                    if sh_pptr and getattr(sh_pptr, "path_id", 0):
                        try:
                            sh_obj = sh_pptr.deref().read()
                            shader_name = getattr(sh_obj, "m_Name", None) or getattr(getattr(sh_obj, "m_ParsedForm", None), "m_Name", None)
                        except Exception:
                            pass
                    tex_props = {}
                    floats_props = {}
                    colors_props = {}
                    saved_props = getattr(d, "m_SavedProperties", None)
                    if saved_props:
                        for k, v in (getattr(saved_props, "m_TexEnvs", None) or []):
                            tex_pptr = getattr(v, "m_Texture", None)
                            t_entry: dict[str, Any] = {}
                            if tex_pptr and getattr(tex_pptr, "path_id", 0):
                                try:
                                    t_obj = tex_pptr.deref()
                                    t_entry["texture"] = rm_map.get((t_obj.assets_file.name, t_obj.path_id), getattr(t_obj.read(), "m_Name", ""))
                                except Exception:
                                    pass
                            scale = getattr(v, "m_Scale", None)
                            offset = getattr(v, "m_Offset", None)
                            if scale is not None:
                                t_entry["scale"] = [getattr(scale, "x", 1), getattr(scale, "y", 1)]
                            if offset is not None:
                                t_entry["offset"] = [getattr(offset, "x", 0), getattr(offset, "y", 0)]
                            tex_props[k] = t_entry
                        for k, v in (getattr(saved_props, "m_Floats", None) or []):
                            floats_props[k] = float(v)
                        for k, v in (getattr(saved_props, "m_Colors", None) or []):
                            colors_props[k] = [getattr(v, "r", 0), getattr(v, "g", 0), getattr(v, "b", 0), getattr(v, "a", 1)]
                    materials_meta.append({
                        "name": d.m_Name,
                        "resourcePath": rm_path,
                        "shader": shader_name,
                        "renderQueue": getattr(d, "m_CustomRenderQueue", None),
                        "shaderKeywords": getattr(d, "m_ShaderKeywords", None),
                        "textures": tex_props,
                        "floats": floats_props,
                        "colors": colors_props,
                    })
                except Exception as e:
                    errors.append(f"Material {obj.path_id}: {e}")

            elif t in ("Shader", "ComputeShader"):
                try:
                    d = obj.read()
                    sname = getattr(d, "m_Name", "")
                    if not sname:
                        parsed_form = getattr(d, "m_ParsedForm", None)
                        if parsed_form:
                            sname = getattr(parsed_form, "m_Name", "")
                    sh_entry: dict[str, Any] = {
                        "type": t,
                        "name": sname,
                        "resourcePath": rm_path,
                        "sourceAsset": obj.assets_file.name,
                        "pathId": obj.path_id,
                    }
                    if t == "Shader":
                        try:
                            exp_txt = d.export()
                            if exp_txt:
                                rel_sh = sanitize_rel_path(sname or rm_path or f"shader_{obj.path_id}")
                                dest = unique_path((assets_out / "shaders" / rel_sh).with_suffix(".shader"), used_paths)
                                dest.parent.mkdir(parents=True, exist_ok=True)
                                raw_b = exp_txt.encode("utf-8")
                                dest.write_bytes(raw_b)
                                sh_entry["file"] = to_res_path(dest)
                                sh_entry["bytes"] = len(raw_b)
                                stats["extracted_shaders"] += 1
                        except Exception:
                            pass
                    shaders_meta.append(sh_entry)
                except Exception as e:
                    errors.append(f"{t} {obj.path_id}: {e}")

            elif t == "MonoScript":
                try:
                    d = obj.read()
                    monoscripts_meta.append({
                        "assembly": getattr(d, "m_AssemblyName", ""),
                        "namespace": getattr(d, "m_Namespace", ""),
                        "className": getattr(d, "m_ClassName", ""),
                    })
                except Exception:
                    pass

            elif t == "MonoBehaviour":
                try:
                    d = obj.read(check_read=False)
                    script_ref = None
                    sp = getattr(d, "m_Script", None)
                    if sp and getattr(sp, "path_id", 0):
                        try:
                            ms = sp.deref().read()
                            script_ref = f"{getattr(ms, 'm_Namespace', '')}.{getattr(ms, 'm_ClassName', '')}".strip(".")
                        except Exception:
                            pass
                    tree = None
                    try:
                        tree = to_json_safe(obj.read_typetree(check_read=False))
                    except Exception:
                        pass
                    monobehaviours_meta.append({
                        "sourceAsset": obj.assets_file.name,
                        "pathId": obj.path_id,
                        "name": getattr(d, "m_Name", ""),
                        "resourcePath": rm_path,
                        "script": script_ref,
                        "byteSize": obj.byte_size,
                        "data": tree,
                    })
                except Exception as e:
                    errors.append(f"MonoBehaviour {obj.path_id}: {e}")

            elif t in SETTINGS_AND_SCENE_TYPES:
                try:
                    tree = to_json_safe(obj.read_typetree(check_read=False))
                    settings_and_scenes.append({
                        "type": t,
                        "sourceAsset": obj.assets_file.name,
                        "pathId": obj.path_id,
                        "data": tree,
                    })
                except Exception as e:
                    errors.append(f"{t} {obj.path_id}: {e}")

        print(
            f"Processing {len(tex_futures)} textures and {len(audio_futures)} audio clips...",
            flush=True,
        )

        tex_bytes_total = 0
        for fut, dest, meta_key, entry, rm_path in tex_futures:
            try:
                sz = fut.result() if fut is not None else dest.stat().st_size
                entry["bytes"] = sz
                tex_bytes_total += sz
                textures_meta[meta_key] = entry
                if rm_path:
                    tex_by_rm[rm_path] = entry["file"]
                stats["extracted_textures"] += 1
            except Exception as e:
                stats["texture_errors"] += 1
                errors.append(f"Texture2D save {meta_key}: {e}")

        aud_bytes_total = 0
        for fut, dest, meta_key, entry, rm_path in audio_futures:
            try:
                sz = fut.result() if fut is not None else dest.stat().st_size
                entry["bytes"] = sz
                aud_bytes_total += sz
                audio_meta[meta_key] = entry
                if rm_path:
                    aud_by_rm[rm_path] = entry["file"]
                stats["extracted_audio"] += 1
            except Exception as e:
                stats["audio_errors"] += 1
                errors.append(f"AudioClip encode {meta_key}: {e}")

    # Convert TextAssets to structured JSON under data/unity_text_assets/
    text_json_manifest = parse_text_assets_to_json(text_meta, project_root, args.text_json_out)

    # Cross-reference Defs texPath / clipPath -> extracted res:// paths
    defs_tex_paths, defs_clip_paths = collect_defs_paths(args.defs_dir)
    defs_links = build_defs_asset_links(defs_tex_paths, defs_clip_paths, tex_by_rm, aud_by_rm)

    # Write JSON manifests under data/assets_manifest/
    mat_bytes = write_json(
        manifest_out / "materials_and_shaders.json",
        {
            "schema_version": 1,
            "material_count": len(materials_meta),
            "shader_count": len(shaders_meta),
            "exported_shader_files": stats["extracted_shaders"],
            "materials": sorted(materials_meta, key=lambda x: (x["name"] or "", x["resourcePath"] or "")),
            "shaders": sorted(shaders_meta, key=lambda x: (x["type"], x["name"] or "", x["resourcePath"] or "")),
        },
        indent=2,
    )
    ms_by_asm: dict[str, dict[str, list[str]]] = defaultdict(lambda: defaultdict(list))
    for ms in monoscripts_meta:
        asm = ms["assembly"] or "(unknown)"
        ns = ms["namespace"] or "(global)"
        cls = ms["className"]
        if cls:
            ms_by_asm[asm][ns].append(cls)
    ms_clean = {
        asm: {ns: sorted(set(classes)) for ns, classes in sorted(ns_map.items())}
        for asm, ns_map in sorted(ms_by_asm.items())
    }
    ms_bytes = write_json(
        manifest_out / "monoscripts_index.json",
        {
            "schema_version": 1,
            "total_scripts": len(monoscripts_meta),
            "assemblies": ms_clean,
        },
        indent=2,
    )
    settings_bytes = write_json(
        manifest_out / "unity_settings_and_scenes.json",
        {
            "schema_version": 1,
            "settings_and_scenes_count": len(settings_and_scenes),
            "monobehaviours_count": len(monobehaviours_meta),
            "settings_and_scenes": settings_and_scenes,
            "monobehaviours": monobehaviours_meta,
        },
        indent=2,
    )
    links_bytes = write_json(
        manifest_out / "defs_asset_links.json",
        {
            "schema_version": 1,
            **defs_links,
        },
        indent=2,
    )

    shader_bytes_total = sum(x.get("bytes", 0) for x in shaders_meta)
    total_asset_bytes = (
        tex_bytes_total
        + aud_bytes_total
        + shader_bytes_total
        + sum(x["bytes"] for x in sprites_meta.values())
        + sum(x["bytes"] for x in fonts_meta)
        + sum(x["bytes"] for x in text_meta)
        + sum(x["bytes"] for x in meshes_meta)
    )
    master = {
        "schema_version": 1,
        "format": "godot-rworld-unity-assets-manifest",
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source_data_dir": str(data_dir).replace("\\", "/"),
        "assets_root": to_res_path(assets_out),
        "audio_format": audio_format,
        "unity_object_counts": dict(sorted(object_type_counts.items())),
        "stats": {
            "total_unity_objects": sum(object_type_counts.values()),
            "extracted_textures": stats["extracted_textures"],
            "placeholder_textures": stats["placeholder_textures"],
            "texture_errors": stats["texture_errors"],
            "texture_bytes": tex_bytes_total,
            "extracted_sprites": stats["extracted_sprites"],
            "extracted_audio": stats["extracted_audio"],
            "audio_errors": stats["audio_errors"],
            "audio_bytes": aud_bytes_total,
            "extracted_fonts": stats["extracted_fonts"],
            "system_fonts": len(system_fonts_meta),
            "extracted_text_assets": stats["extracted_text_assets"],
            "extracted_meshes": stats["extracted_meshes"],
            "extracted_shaders": stats["extracted_shaders"],
            "materials": len(materials_meta),
            "shaders": len(shaders_meta),
            "monoscripts": len(monoscripts_meta),
            "monobehaviours": len(monobehaviours_meta),
            "settings_and_scenes": len(settings_and_scenes),
            "defs_tex_paths_matched": f"{defs_links['textures']['matched_paths']}/{defs_links['textures']['referenced_paths']}",
            "defs_clip_paths_matched": f"{defs_links['audio']['matched_paths']}/{defs_links['audio']['referenced_paths']}",
            "total_extracted_asset_bytes": total_asset_bytes,
            "elapsed_sec": round(time.perf_counter() - t0, 2),
        },
        "manifests": {
            "defs_asset_links": {"file": "defs_asset_links.json", "bytes": links_bytes},
            "materials_and_shaders": {"file": "materials_and_shaders.json", "bytes": mat_bytes},
            "monoscripts_index": {"file": "monoscripts_index.json", "bytes": ms_bytes},
            "unity_settings_and_scenes": {"file": "unity_settings_and_scenes.json", "bytes": settings_bytes},
            "unity_text_assets": text_json_manifest["stats"],
        },
        "textures": dict(sorted(textures_meta.items())),
        "placeholder_textures": placeholder_textures,
        "sprites": dict(sorted(sprites_meta.items())),
        "audio": dict(sorted(audio_meta.items())),
        "fonts": sorted(fonts_meta, key=lambda x: x["name"] or ""),
        "system_fonts": system_fonts_meta,
        "text_assets": sorted(text_meta, key=lambda x: x["file"]),
        "meshes": sorted(meshes_meta, key=lambda x: x["file"]),
        "errors": errors[:50],
    }
    write_json(manifest_out / "unity_assets_manifest.json", master, indent=2)

    elapsed = time.perf_counter() - t0
    print(
        f"Done in {elapsed:.1f}s! UnityObjects={sum(object_type_counts.values())} | "
        f"Textures={stats['extracted_textures']}+{stats['placeholder_textures']}placeholder | "
        f"Audio={stats['extracted_audio']} | Sprites={stats['extracted_sprites']} | "
        f"Fonts={stats['extracted_fonts']}+{len(system_fonts_meta)}sys | "
        f"TextAssets={stats['extracted_text_assets']} (bios={text_json_manifest['stats']['player_created_bios']}, names={text_json_manifest['stats']['total_pawn_names']}) | "
        f"Meshes={stats['extracted_meshes']} | Shaders={stats['extracted_shaders']}/{len(shaders_meta)} | "
        f"Settings+Scenes={len(settings_and_scenes)} | MonoBehaviours={len(monobehaviours_meta)} | Errors={len(errors)}",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
