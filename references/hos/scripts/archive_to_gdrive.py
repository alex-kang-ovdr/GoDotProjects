#!/usr/bin/env python3
"""
Packages extracted Heroes of the Storm logic/data/ui/l10n/assets into categorized ZIP bundles,
uploads each bundle to Google Drive via `gdrive mutate upload`, deletes the local temp ZIP to
conserve disk space, and uploads a checksummed README_ARCHIVE_INDEX.md.

Resumable: checks existing files in the target Google Drive folder and skips already-uploaded bundles.
"""

import argparse
import concurrent.futures
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_SRC = REPO_ROOT / "artifacts" / "hos-extracted"
DEFAULT_TMP = REPO_ROOT / "artifacts" / "hos-upload-tmp"
BUILD_TAG = "HoS_2.57.1.98785"


def win_path(p: Path) -> str:
    s = str(p)
    if os.name == "nt" and len(s) >= 240 and not s.startswith("\\\\?\\"):
        return "\\\\?\\" + s
    return s


def walk_files(root_dir: Path) -> list[tuple[Path, str, int]]:
    """Returns sorted list of (full_path, arc_rel_path, size) supporting Windows long paths."""
    results: list[tuple[Path, str, int]] = []
    root_str = str(root_dir.resolve())
    walk_root = ("\\\\?\\" + root_str) if (os.name == "nt" and not root_str.startswith("\\\\?\\")) else root_str
    prefix_len = len(walk_root.rstrip("\\/")) + 1
    for dirpath, _, filenames in os.walk(walk_root):
        for fn in filenames:
            fp = os.path.join(dirpath, fn)
            rel = fp[prefix_len:].replace("\\", "/")
            try:
                sz = os.path.getsize(fp)
            except OSError:
                sz = 0
            results.append((Path(fp), rel, sz))
    results.sort(key=lambda x: x[1])
    return results


def gdrive_list_existing(folder_id: str) -> dict[str, dict]:
    proc = subprocess.run(
        ["gdrive", "readonly", "ls", folder_id, "--json"],
        capture_output=True,
        text=True,
        check=True,
        shell=(os.name == "nt"),
    )
    out = proc.stdout.strip()
    if not out:
        return {}
    data = json.loads(out)
    items = data if isinstance(data, list) else data.get("files", [])
    return {it["name"]: it for it in items if "name" in it}


def gdrive_upload(local_path: Path, folder_id: str, mime_type: str | None = None) -> str:
    cmd = ["gdrive", "mutate", "upload", str(local_path), "--parent", folder_id]
    if mime_type:
        cmd.extend(["--mime-type", mime_type])
    t0 = time.time()
    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        shell=(os.name == "nt"),
    )
    dt = time.time() - t0
    if proc.returncode != 0:
        raise RuntimeError(f"gdrive upload failed ({proc.returncode}): {proc.stdout}\n{proc.stderr}")
    out = (proc.stdout + "\n" + proc.stderr).strip()
    mb = local_path.stat().st_size / (1024 * 1024)
    print(f"  [UPLOADED] {local_path.name} ({mb:.1f} MB) in {dt:.1f}s ({mb/max(dt,0.1):.1f} MB/s) -> {out}", flush=True)
    return out


def build_zip_and_sha256(
    zip_path: Path,
    entries: list[tuple[Path, str, int]],
    compression: int,
    compresslevel: int | None,
) -> tuple[int, int, str]:
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    raw_bytes = 0
    kwargs = {"compression": compression, "allowZip64": True}
    if compression == zipfile.ZIP_DEFLATED and compresslevel is not None:
        kwargs["compresslevel"] = compresslevel

    def read_one(item: tuple[Path, str, int]) -> tuple[str, bytes, int]:
        fp, arcname, sz = item
        with open(str(fp), "rb") as f:
            data = f.read()
        return arcname, data, len(data)

    batch_size = 256
    done = 0
    total = len(entries)
    with zipfile.ZipFile(zip_path, "w", **kwargs) as zf, concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        for start in range(0, total, batch_size):
            batch = entries[start : start + batch_size]
            for arcname, data, dlen in pool.map(read_one, batch):
                raw_bytes += dlen
                zf.writestr(arcname, data)
                done += 1
            if done % 2560 == 0 or done == total:
                dt = max(time.time() - t0, 0.1)
                print(
                    f"    packing {zip_path.name}: {done:,}/{total:,} ({done/max(total,1)*100:.1f}%) | "
                    f"{raw_bytes/1024**2:.1f} MB | {raw_bytes/1024**2/dt:.1f} MB/s",
                    flush=True,
                )

    # Compute SHA-256
    h = hashlib.sha256()
    with open(zip_path, "rb") as f:
        while chunk := f.read(4 * 1024 * 1024):
            h.update(chunk)
    zip_bytes = zip_path.stat().st_size
    dt = time.time() - t0
    print(
        f"  [PACKED]   {zip_path.name}: {len(entries):,} files | raw {raw_bytes/1024**2:.1f} MB -> zip {zip_bytes/1024**2:.1f} MB in {dt:.1f}s",
        flush=True,
    )
    return raw_bytes, zip_bytes, h.hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--folder-id", required=True, help="Target Google Drive folder ID")
    ap.add_argument("--src", type=Path, default=DEFAULT_SRC)
    ap.add_argument("--tmp", type=Path, default=DEFAULT_TMP)
    ap.add_argument("--chunk-gb", type=float, default=2.5, help="Max uncompressed GB per world texture chunk")
    args = ap.parse_args()

    t_all = time.time()
    args.tmp.mkdir(parents=True, exist_ok=True)

    existing = gdrive_list_existing(args.folder_id)
    print(f"[init] Target Drive folder {args.folder_id} currently has {len(existing)} files.", flush=True)

    # Load previous progress ledger if any
    ledger_path = args.src / "gdrive_upload_ledger.json"
    ledger: dict[str, dict] = {}
    if ledger_path.exists():
        ledger = json.loads(ledger_path.read_text(encoding="utf-8"))

    print("[scan] Indexing extracted directories...", flush=True)
    logic_files = [(fp, f"logic/{rel}", sz) for fp, rel, sz in walk_files(args.src / "logic")]
    data_files = [(fp, f"data/{rel}", sz) for fp, rel, sz in walk_files(args.src / "data")]
    ui_files = [(fp, f"ui/{rel}", sz) for fp, rel, sz in walk_files(args.src / "ui")]
    l10n_files = [(fp, f"l10n/{rel}", sz) for fp, rel, sz in walk_files(args.src / "l10n")]

    meta_files: list[tuple[Path, str, int]] = []
    for fn in ["asset_manifest.json", "asset_aliases.json", "assets_all_summary.json", "extraction_summary.json"]:
        p = args.src / fn
        if p.exists():
            meta_files.append((p, f"metadata/{fn}", p.stat().st_size))
    # Include reference analysis docs & scripts snapshot too
    ref_dir = REPO_ROOT / "references" / "hos"
    for p in sorted(ref_dir.rglob("*")):
        if p.is_file():
            rel = p.relative_to(ref_dir).as_posix()
            meta_files.append((p, f"references_hos/{rel}", p.stat().st_size))

    print("[scan] Indexing extracted binary assets...", flush=True)
    all_assets = walk_files(args.src / "assets")
    models_m3: list[tuple[Path, str, int]] = []
    anim_cut_font: list[tuple[Path, str, int]] = []
    audio_ogg: list[tuple[Path, str, int]] = []
    audio_wav: list[tuple[Path, str, int]] = []
    tex_ui_dds: list[tuple[Path, str, int]] = []
    tex_world_dds: list[tuple[Path, str, int]] = []

    for fp, rel, sz in all_assets:
        low = rel.lower()
        ext = os.path.splitext(low)[1]
        arc = f"assets/{rel}"
        if ext == ".m3":
            models_m3.append((fp, arc, sz))
        elif ext in (".m3a", ".stormcutscene", ".ttf", ".otf"):
            anim_cut_font.append((fp, arc, sz))
        elif ext == ".ogg":
            audio_ogg.append((fp, arc, sz))
        elif ext == ".wav":
            audio_wav.append((fp, arc, sz))
        elif ext == ".dds":
            if "storm_ui_" in low or "ui_targetportrait" in low or "/icons/" in low:
                tex_ui_dds.append((fp, arc, sz))
            else:
                tex_world_dds.append((fp, arc, sz))

    # Build ordered bundle plan: (filename, entries, compression, compresslevel, description)
    plan: list[tuple[str, list[tuple[Path, str, int]], int, int | None, str]] = [
        (f"{BUILD_TAG}_00_metadata_and_docs.zip", meta_files, zipfile.ZIP_DEFLATED, 6, "매니페스트·별칭 JSON·추출기·분석 문서"),
        (f"{BUILD_TAG}_01_logic_galaxy.zip", logic_files, zipfile.ZIP_DEFLATED, 6, "Galaxy 트리거 스크립트 전체 (.galaxy)"),
        (f"{BUILD_TAG}_02_data_gamedata_xml.zip", data_files, zipfile.ZIP_DEFLATED, 6, "GameData XML 카탈로그 전체"),
        (f"{BUILD_TAG}_03_ui_l10n_koKR.zip", ui_files + l10n_files, zipfile.ZIP_DEFLATED, 6, "UI 레이아웃(.StormLayout) + 한국어 로컬라이징(koKR)"),
        (f"{BUILD_TAG}_04_assets_models_m3.zip", models_m3, zipfile.ZIP_DEFLATED, 1, "3D 모델 전체 (.m3)"),
        (f"{BUILD_TAG}_05_assets_anim_cutscene_fonts.zip", anim_cut_font, zipfile.ZIP_DEFLATED, 1, "애니메이션(.m3a)·컷신(.stormcutscene)·폰트(.ttf/.otf)"),
        (f"{BUILD_TAG}_06_assets_audio_ogg.zip", audio_ogg, zipfile.ZIP_STORED, None, "오디오/음성 전체 (.ogg, 무재압축)"),
        (f"{BUILD_TAG}_07_assets_audio_wav.zip", audio_wav, zipfile.ZIP_DEFLATED, 1, "효과음/음성 전체 (.wav)"),
        (f"{BUILD_TAG}_08_assets_textures_ui_dds.zip", tex_ui_dds, zipfile.ZIP_DEFLATED, 1, "UI/영웅 아이콘 텍스처 전체 (.dds)"),
    ]

    # Chunk world DDS textures into ~chunk_gb uncompressed parts
    chunk_limit = int(args.chunk_gb * 1024 * 1024 * 1024)
    part_idx = 1
    cur_chunk: list[tuple[Path, str, int]] = []
    cur_bytes = 0
    for item in tex_world_dds:
        if cur_chunk and cur_bytes + item[2] > chunk_limit:
            plan.append(
                (
                    f"{BUILD_TAG}_09_assets_textures_world_dds_part{part_idx:02d}.zip",
                    cur_chunk,
                    zipfile.ZIP_DEFLATED,
                    1,
                    f"월드/캐릭터 텍스처 (.dds) 파트 {part_idx:02d}",
                )
            )
            part_idx += 1
            cur_chunk = []
            cur_bytes = 0
        cur_chunk.append(item)
        cur_bytes += item[2]
    if cur_chunk:
        plan.append(
            (
                f"{BUILD_TAG}_09_assets_textures_world_dds_part{part_idx:02d}.zip",
                cur_chunk,
                zipfile.ZIP_DEFLATED,
                1,
                f"월드/캐릭터 텍스처 (.dds) 파트 {part_idx:02d}",
            )
        )

    print(f"[plan] Prepared {len(plan)} bundles to package and upload:", flush=True)
    for name, entries, _, _, desc in plan:
        raw_mb = sum(x[2] for x in entries) / (1024 * 1024)
        status = "SKIP(already on Drive)" if name in existing else "PENDING"
        print(f"  - {name:56s} {len(entries):>7,} files  {raw_mb:>8.1f} MB  [{status}]", flush=True)

    for idx, (name, entries, comp, level, desc) in enumerate(plan, 1):
        print(f"\n[{idx}/{len(plan)}] {name} ({desc})", flush=True)
        if name in existing:
            print(f"  [SKIP] Already on Google Drive (ID: {existing[name].get('id')})", flush=True)
            if name not in ledger:
                ledger[name] = {
                    "files": len(entries),
                    "raw_bytes": sum(x[2] for x in entries),
                    "zip_bytes": existing[name].get("size", 0),
                    "drive_id": existing[name].get("id", ""),
                    "description": desc,
                }
            continue

        zip_path = args.tmp / name
        raw_b, zip_b, sha256 = build_zip_and_sha256(zip_path, entries, comp, level)
        upload_out = gdrive_upload(zip_path, args.folder_id, mime_type="application/zip")

        # Immediately remove temp zip to keep disk space safe
        try:
            zip_path.unlink()
        except OSError:
            pass

        ledger[name] = {
            "files": len(entries),
            "raw_bytes": raw_b,
            "zip_bytes": zip_b,
            "sha256": sha256,
            "upload_output": upload_out,
            "description": desc,
        }
        ledger_path.write_text(json.dumps(ledger, indent=2, ensure_ascii=False), encoding="utf-8")

    # Refresh folder listing to get exact Drive File IDs for README_ARCHIVE_INDEX.md
    final_existing = gdrive_list_existing(args.folder_id)
    lines = [
        f"# Heroes of the Storm (`{BUILD_TAG}`) 추출 아카이브 인덱스",
        "",
        f"- 원본 클라이언트: `Heroes of the Storm 2.57.1.98785` (`B98785`, `kr` / `koKR`)",
        f"- Google Drive 폴더 ID: `{args.folder_id}`",
        f"- 총 번들 수: **{len(plan)}개**",
        f"- 총 원본 파일 수: **{sum(len(x[1]) for x in plan):,}개** (중복 CKey 별칭 30,772건은 `00_metadata_and_docs.zip` 내 `asset_aliases.json` 보관)",
        "",
        "## 번들 목록",
        "",
        "| 번들 파일명 | 내용 | 파일 수 | 원본 용량 | ZIP 용량 | SHA-256 (앞 12자) | Drive ID |",
        "|---|---|---:|---:|---:|---|---|",
    ]
    tot_files = 0
    tot_raw = 0
    tot_zip = 0
    for name, entries, _, _, desc in plan:
        info = ledger.get(name, {})
        drv = final_existing.get(name, {})
        fcnt = info.get("files", len(entries))
        rb = info.get("raw_bytes", sum(x[2] for x in entries))
        zb = info.get("zip_bytes", int(drv.get("size", 0) or 0))
        sha = (info.get("sha256") or "-")[:12]
        did = drv.get("id", info.get("drive_id", "-"))
        tot_files += fcnt
        tot_raw += rb
        tot_zip += zb
        lines.append(
            f"| `{name}` | {desc} | {fcnt:,} | {rb/1024**2:.1f} MB | {zb/1024**2:.1f} MB | `{sha}` | `{did}` |"
        )
    lines.append(
        f"| **합계** | | **{tot_files:,}** | **{tot_raw/1024**3:.2f} GB** | **{tot_zip/1024**3:.2f} GB** | | |"
    )
    lines.extend(
        [
            "",
            "## 복원 방법",
            "모든 `.zip` 파일을 동일한 루트 폴더(예: `artifacts/hos-extracted/`)에 압축 해제하면 `logic/`, `data/`, `ui/`, `l10n/`, `assets/`, `metadata/` 원본 디렉터리 트리가 그대로 복원됩니다.",
        ]
    )

    readme_path = args.tmp / "README_ARCHIVE_INDEX.md"
    readme_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    if "README_ARCHIVE_INDEX.md" in final_existing:
        subprocess.run(
            ["gdrive", "mutate", "update", final_existing["README_ARCHIVE_INDEX.md"]["id"], str(readme_path)],
            check=True,
            shell=(os.name == "nt"),
        )
        print("[UPDATED] README_ARCHIVE_INDEX.md on Google Drive", flush=True)
    else:
        gdrive_upload(readme_path, args.folder_id, mime_type="text/markdown")

    shutil.rmtree(args.tmp, ignore_errors=True)
    print(f"\n[DONE] All {len(plan)} bundles + README_ARCHIVE_INDEX.md archived in {time.time()-t_all:.1f}s!", flush=True)


if __name__ == "__main__":
    main()
