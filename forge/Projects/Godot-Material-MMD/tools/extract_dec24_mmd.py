"""Encoding-safe extraction and PMX texture audit for all 41 Dec 24 MMD archives.

Extracts strictly outside Git into D:\\Github\\output\\external-official-toon\\dec24_extracted\\.
Uses Python zipfile with cp437 -> gb18030 decoding for .zip archives so UTF-16LE PMX texture
paths match extracted filenames on Korean Windows. Uses 7-Zip for .rar/.7z and nested RARs.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, r"D:\Github\output\honkai-swimsuit-toon")
import render_toon as rt  # noqa: E402

DL_DIR = Path(r"C:\Users\taru0\Downloads")
OUT_BASE = Path(r"D:\Github\output\external-official-toon")
EXT_DIR = OUT_BASE / "dec24_extracted"
MANIFEST_PATH = OUT_BASE / "dec24_manifest.json"
SZ7 = r"C:\Program Files\7-Zip\7z.exe"

# 45 character entries covering all 41 Dec 24 archives (mmd_models_2.7z shares Chitose with stellasora_pack2.7z).
CHARACTER_ENTRIES = [
    # --- WuWa (19 new; existing camellya re-tagged to wuwa_mmd) ---
    {"slug": "carlotta", "display_name": "Carlotta (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1735297082311.zip", "archive_key": "1735297082311", "pmx_hint": "柯莱塔.pmx"},
    {"slug": "brant", "display_name": "Brant (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1739169395944.zip", "archive_key": "1739169395944", "pmx_hint": "布兰特"},
    {"slug": "phoebe", "display_name": "Phoebe (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1739169439684.zip", "archive_key": "1739169439684", "pmx_hint": "菲比"},
    {"slug": "cantarella", "display_name": "Cantarella (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1742887197777.zip", "archive_key": "1742887197777", "pmx_hint": "坎特蕾拉"},
    {"slug": "phrolova", "display_name": "Phrolova (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1753264896483.zip", "archive_key": "1753264896483", "pmx_exact_stem": "弗洛洛"},
    {"slug": "augusta", "display_name": "Augusta (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1756200518094.zip", "archive_key": "1756200518094", "pmx_hint": "奥古斯塔"},
    {"slug": "iuno", "display_name": "Iuno (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1756200523753.zip", "archive_key": "1756200523753", "pmx_hint": "尤诺"},
    {"slug": "qiuyuan", "display_name": "Qiuyuan (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1759061408868.zip", "archive_key": "1759061408868", "pmx_hint": "仇远"},
    {"slug": "chisa", "display_name": "Chisa (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1763543792135.zip", "archive_key": "1763543792135", "pmx_hint": "千咲"},
    {"slug": "buling", "display_name": "Buling (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1763543797206.zip", "archive_key": "1763543797206", "pmx_hint": "卜灵"},
    {"slug": "aemeath", "display_name": "Aemeath (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1770113721734.zip", "archive_key": "1770113721734", "pmx_hint": "爱弥斯"},
    {"slug": "luuk", "display_name": "Luuk (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1770113983487.zip", "archive_key": "1770113983487", "pmx_hint": "陆赫斯"},
    {"slug": "sigrika", "display_name": "Sigrika (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "1773814315131.zip", "archive_key": "1773814315131", "pmx_hint": "西格莉卡"},
    {"slug": "yangyang_xuanling", "display_name": "Yangyang Xuanling (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "鸣潮_秧秧玄翎.rar", "archive_key": "yangyang_xuanling"},
    {"slug": "suisui", "display_name": "Suisui (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "鸣潮_穗穗.rar", "archive_key": "suisui"},
    {"slug": "dania_red", "display_name": "Dania Red (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "cm.7z", "archive_key": "cm_nested", "nested_match": "红色", "nested_dir": "dania_red"},
    {"slug": "dania_blue", "display_name": "Dania Blue (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "cm.7z", "archive_key": "cm_nested", "nested_match": "蓝色", "nested_dir": "dania_blue"},
    {"slug": "feixue", "display_name": "Feixue (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "ff.zip", "archive_key": "ff", "pmx_hint": "绯雪_edit.pmx", "pmx_exclude": "二阶段"},
    {"slug": "feixue_p2", "display_name": "Feixue Phase 2 (WuWa)", "collection": "wuwa_mmd", "game": "Wuthering Waves", "source": "Downloads 2026-12-24", "archive": "ff.zip", "archive_key": "ff", "pmx_hint": "绯雪_二阶段_edit.pmx"},
    # --- NTE (17 new; existing nanally re-tagged to nte_mmd) ---
    {"slug": "nte_zero_f", "display_name": "Zero Female (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "5OFOmfliwS.zip", "archive_key": "5OFOmfliwS", "pmx_hint": "女"},
    {"slug": "nte_zero_m", "display_name": "Zero Male (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】男 异能者·零.zip", "archive_key": "nte_zero_m", "pmx_hint": "男"},
    {"slug": "hania", "display_name": "Hania (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "tOQft3E4JH.zip", "archive_key": "tOQft3E4JH", "pmx_hint": "哈尼娅"},
    {"slug": "requiem", "display_name": "Requiem (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "vjT4u4BcId.zip", "archive_key": "vjT4u4BcId", "pmx_hint": "安魂曲"},
    {"slug": "jiuyuan", "display_name": "Jiuyuan (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】九原.zip", "archive_key": "jiuyuan", "pmx_hint": "九原"},
    {"slug": "hathor", "display_name": "Hathor (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】哈索尔.zip", "archive_key": "hathor", "pmx_hint": "哈索尔"},
    {"slug": "nanally_cn", "display_name": "Nanally CN (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】娜娜莉.zip", "archive_key": "nanally_cn", "pmx_hint": "娜娜莉"},
    {"slug": "xiaozhi", "display_name": "Xiaozhi (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】小吱.zip", "archive_key": "xiaozhi", "pmx_hint": "小吱"},
    {"slug": "sagiri", "display_name": "Sagiri (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】早雾.zip", "archive_key": "sagiri", "pmx_hint": "早雾"},
    {"slug": "akane_rin", "display_name": "Akane Rin (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】明音凛.zip", "archive_key": "akane_rin", "pmx_hint": "明音凛"},
    {"slug": "fadia", "display_name": "Fadia (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】法帝娅.zip", "archive_key": "fadia", "pmx_hint": "法帝娅"},
    {"slug": "xun", "display_name": "Xun (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】浔.zip", "archive_key": "xun", "pmx_hint": "浔"},
    {"slug": "baizang", "display_name": "Baizang (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】白藏.zip", "archive_key": "baizang", "pmx_hint": "白藏"},
    {"slug": "yi", "display_name": "Yi (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】翳.zip", "archive_key": "yi", "pmx_hint": "翳"},
    {"slug": "mint", "display_name": "Mint (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】薄荷.zip", "archive_key": "mint", "pmx_hint": "薄荷"},
    {"slug": "daffodil", "display_name": "Daffodil (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】达芙蒂尔.zip", "archive_key": "daffodil", "pmx_hint": "达芙蒂尔"},
    {"slug": "adler", "display_name": "Adler (NTE)", "collection": "nte_mmd", "game": "Neverness to Everness", "source": "Downloads 2026-12-24", "archive": "【异环】阿德勒.zip", "archive_key": "adler", "pmx_hint": "阿德勒"},
    # --- miHoYo / Aplaybox Extra (7 new) ---
    {"slug": "nicole", "display_name": "Nicole (Genshin)", "collection": "mihoyo_extra", "game": "Genshin Impact", "source": "Downloads 2026-12-24", "archive": "ThwtCmc335.zip", "archive_key": "ThwtCmc335", "pmx_hint": "尼可.pmx"},
    {"slug": "varka", "display_name": "Varka (Genshin)", "collection": "mihoyo_extra", "game": "Genshin Impact", "source": "Downloads 2026-12-24", "archive": "aV7IYUtHoD.zip", "archive_key": "aV7IYUtHoD", "pmx_hint": "法尔伽.pmx"},
    {"slug": "danika", "display_name": "Danika (Genshin)", "collection": "mihoyo_extra", "game": "Genshin Impact", "source": "Downloads 2026-12-24", "archive": "dAApxUrCpJ.zip", "archive_key": "dAApxUrCpJ", "pmx_hint": "达妮卡.pmx"},
    {"slug": "anastasia", "display_name": "Anastasia (miHoYo)", "collection": "mihoyo_extra", "game": "miHoYo Official MMD", "source": "Downloads 2026-12-24", "archive": "zpapvz7LZx.zip", "archive_key": "zpapvz7LZx", "pmx_exact_stem": "安娜丝塔夏"},
    {"slug": "anastasia_f2", "display_name": "Anastasia Form 2 (miHoYo)", "collection": "mihoyo_extra", "game": "miHoYo Official MMD", "source": "Downloads 2026-12-24", "archive": "zpapvz7LZx.zip", "archive_key": "zpapvz7LZx", "pmx_hint": "安娜丝塔夏_形态2.pmx"},
    {"slug": "astra_yao", "display_name": "Astra Yao (ZZZ)", "collection": "mihoyo_extra", "game": "Zenless Zone Zero", "source": "Downloads 2026-12-24", "archive": "星穹铁道-耀嘉音.zip", "archive_key": "astra_yao", "pmx_hint": "耀嘉音"},
    {"slug": "ellen_shark", "display_name": "Ellen Maid (ZZZ)", "collection": "mihoyo_extra", "game": "Zenless Zone Zero", "source": "Downloads 2026-12-24", "archive": "星穹铁道-艾莲.zip", "archive_key": "ellen_shark", "pmx_hint": "艾莲"},
    # --- Stella Sora & External (2 new; chitose/avywenna/tololo stay in external_mmd) ---
    {"slug": "caramel", "display_name": "Caramel (Stella Sora)", "collection": "external_mmd", "game": "Stella Sora", "source": "Downloads 2026-12-24", "archive": "mmd_models_2.7z", "archive_key": "mmd_models_2", "pmx_hint": "Caramel.pmx"},
    {"slug": "otoha", "display_name": "Otoha (Stella Sora)", "collection": "external_mmd", "game": "Stella Sora", "source": "Downloads 2026-12-24", "archive": "mmd_models_2.7z", "archive_key": "mmd_models_2", "pmx_hint": "Otoha.pmx"},
]


def decode_zip_name(zi: zipfile.ZipInfo) -> str:
    if zi.flag_bits & 0x800:
        return zi.filename
    try:
        raw = zi.filename.encode("cp437")
    except UnicodeEncodeError:
        return zi.filename
    for enc in ("gb18030", "utf-8", "shift_jis", "cp949"):
        try:
            return raw.decode(enc)
        except Exception:
            pass
    return zi.filename


def safe_rel_parts(raw_name: str) -> list[str] | None:
    norm = raw_name.replace("\\", "/").lstrip("/")
    if not norm or ":" in norm:
        return None
    parts = [p for p in norm.split("/") if p and p != "."]
    if not parts or any(p == ".." for p in parts):
        return None
    return parts


def extract_zip_gbk(zip_path: Path, dest_dir: Path) -> int:
    marker = dest_dir / ".extracted_ok"
    if marker.is_file():
        return 0
    if dest_dir.exists():
        shutil.rmtree(dest_dir, ignore_errors=True)
    dest_dir.mkdir(parents=True, exist_ok=True)
    count = 0
    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            for zi in zf.infolist():
                name = decode_zip_name(zi)
                parts = safe_rel_parts(name)
                if not parts:
                    continue
                target = dest_dir.joinpath(*parts)
                try:
                    target.resolve().relative_to(dest_dir.resolve())
                except ValueError:
                    continue
                if zi.is_dir() or name.endswith("/"):
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                with zf.open(zi, "r") as src, open(target, "wb") as dst:
                    shutil.copyfileobj(src, dst)
                count += 1
    except NotImplementedError:
        shutil.rmtree(dest_dir, ignore_errors=True)
        dest_dir.mkdir(parents=True, exist_ok=True)
        rc = subprocess.run(
            [SZ7, "x", "-mcp=936", "-y", f"-o{dest_dir}", str(zip_path)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if rc.returncode != 0:
            raise RuntimeError(f"7z (-mcp=936) failed ({rc.returncode}) for {zip_path}: {rc.stdout}\n{rc.stderr}")
        count = sum(1 for p in dest_dir.rglob("*") if p.is_file())
        print(f"  [ZIP-7Z-MCP936] {zip_path.name} -> {count} files")
    marker.write_text(f"files={count}\n", encoding="utf-8")
    return count


def extract_7z(arc_path: Path, dest_dir: Path) -> None:
    marker = dest_dir / ".extracted_ok"
    if marker.is_file():
        return
    dest_dir.mkdir(parents=True, exist_ok=True)
    rc = subprocess.run(
        [SZ7, "x", "-y", f"-o{dest_dir}", str(arc_path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if rc.returncode != 0:
        raise RuntimeError(f"7z failed ({rc.returncode}) for {arc_path}: {rc.stdout}\n{rc.stderr}")
    marker.write_text("7z_ok=1\n", encoding="utf-8")


def find_pmx(search_root: Path, entry: dict) -> Path:
    pmxs = sorted(search_root.rglob("*.pmx"))
    if not pmxs:
        raise FileNotFoundError(f"No .pmx in {search_root} for {entry['slug']}")
    exact_stem = entry.get("pmx_exact_stem")
    if exact_stem:
        hits = [p for p in pmxs if p.stem == exact_stem]
        if hits:
            return hits[0]
    hint = entry.get("pmx_hint")
    excl = entry.get("pmx_exclude")
    if hint:
        hits = [p for p in pmxs if hint in str(p) and (not excl or excl not in str(p))]
        if hits:
            hits.sort(key=lambda p: -p.stat().st_size)
            return hits[0]
    # Fallback: largest pmx
    pmxs.sort(key=lambda p: -p.stat().st_size)
    return pmxs[0]


def main() -> int:
    EXT_DIR.mkdir(parents=True, exist_ok=True)
    extracted_archives: set[str] = set()

    # 1. Extract every unique archive cleanly
    for entry in CHARACTER_ENTRIES:
        arc_name = entry["archive"]
        key = entry["archive_key"]
        if key in extracted_archives:
            continue
        arc_path = DL_DIR / arc_name
        if not arc_path.is_file():
            raise FileNotFoundError(f"Missing archive: {arc_path}")
        dest = EXT_DIR / key
        if arc_name.lower().endswith(".zip"):
            cnt = extract_zip_gbk(arc_path, dest)
            print(f"[ZIP-GBK] {arc_name} -> {dest.name} (new_files={cnt})")
        else:
            extract_7z(arc_path, dest)
            print(f"[7Z/RAR]  {arc_name} -> {dest.name}")
        extracted_archives.add(key)

    # 2. Extract nested RARs inside cm.7z
    cm_root = EXT_DIR / "cm_nested"
    nested_rars = sorted(cm_root.rglob("*.rar"))
    print(f"[CM-NESTED] found {len(nested_rars)} nested RARs")
    for nr in nested_rars:
        print(f"  nested: {nr.name} ({nr.stat().st_size // 1024}KB)")

    manifest_items = []
    missing_total = 0
    errors = []

    for entry in CHARACTER_ENTRIES:
        slug = entry["slug"]
        try:
            if entry.get("nested_match"):
                match_txt = entry["nested_match"]
                hits = [p for p in nested_rars if match_txt in p.name]
                if not hits:
                    raise FileNotFoundError(f"No nested RAR matching {match_txt} in {cm_root}")
                ndest = EXT_DIR / entry["nested_dir"]
                extract_7z(hits[0], ndest)
                search_root = ndest
            else:
                search_root = EXT_DIR / entry["archive_key"]

            pmx_path = find_pmx(search_root, entry)
            pmx = rt.parse_pmx(pmx_path)
            miss_tex = []
            for raw_t, rp, status in pmx["resolved_textures"]:
                if raw_t and (rp is None or status != "ok"):
                    # ignore empty or pure toon/spa fallback if not found? still report!
                    miss_tex.append({"raw": raw_t, "status": status})
            ok_tex = len([1 for raw_t, rp, status in pmx["resolved_textures"] if raw_t and rp is not None and status == "ok"])
            n_verts = len(pmx["verts"])
            n_tris = len(pmx["tris"])
            n_mats = len(pmx["materials"])
            if miss_tex:
                missing_total += len(miss_tex)
            print(
                f"  OK {slug:18s} | {pmx_path.name:28s} | v={n_verts:6d} t={n_tris:6d} m={n_mats:2d} "
                f"| tex_ok={ok_tex:2d} miss={len(miss_tex):2d}"
                + (f" -> {[x['raw'] for x in miss_tex[:4]]}" if miss_tex else "")
            )
            manifest_items.append({
                "slug": slug,
                "display_name": entry["display_name"],
                "collection": entry["collection"],
                "game": entry["game"],
                "source": entry["source"],
                "archive": entry["archive"],
                "pmx_path": str(pmx_path),
                "verts": n_verts,
                "tris": n_tris,
                "materials": n_mats,
                "tex_ok": ok_tex,
                "tex_missing": miss_tex,
            })
        except Exception as exc:
            print(f"  ERR {slug}: {exc}")
            errors.append({"slug": slug, "error": str(exc)})

    MANIFEST_PATH.write_text(
        json.dumps({"count": len(manifest_items), "errors": errors, "characters": manifest_items}, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"\nEXTRACT_DEC24_DONE count={len(manifest_items)}/{len(CHARACTER_ENTRIES)} missing_tex_refs={missing_total} errors={len(errors)} -> {MANIFEST_PATH}")
    return 0 if not errors else 1


if __name__ == "__main__":
    raise SystemExit(main())
