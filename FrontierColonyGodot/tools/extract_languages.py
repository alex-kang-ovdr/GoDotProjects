#!/usr/bin/env python3
"""Extract ALL 29 Core Languages (English + 28 .tar archives) to Godot JSON + icons with zero omissions.

Handles Keyed/, Strings/, DefInjected/, WordInfo/, Backstories/, LanguageInfo.xml, About.txt,
FriendlyName.txt, LangIcon.png, and uses a lenient fallback parser for malformed community XML files.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import shutil
import sys
import tarfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

RE_XML_COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
RE_TAG_PAIR = re.compile(r"<([A-Za-z_][A-Za-z0-9_.-]*)>(.*?)</\1>", re.DOTALL)
RE_LI_ITEM = re.compile(r"<li>(.*?)</li>", re.DOTALL)


def parse_language_xml(raw_bytes: bytes) -> tuple[dict[str, Any], bool]:
    """Parse RimWorld LanguageData XML; returns (entries, recovered_via_fallback)."""
    text = raw_bytes.decode("utf-8-sig", errors="replace")
    try:
        root = ET.fromstring(text)
        result: dict[str, Any] = {}
        for child in root:
            if len(child) > 0 and all(c.tag == "li" for c in child):
                result[child.tag] = [(c.text or "").strip() for c in child]
            elif len(child) > 0:
                sub: dict[str, Any] = {}
                for gc in child:
                    sub[gc.tag] = (gc.text or "").strip()
                result[child.tag] = sub
            else:
                result[child.tag] = (child.text or "").strip()
        return result, False
    except ET.ParseError:
        # Lenient fallback for malformed community translation XMLs
        stripped = RE_XML_COMMENT.sub("", text)
        # Remove outer <LanguageData> / <BackstoryTranslations> tags if present
        stripped = re.sub(r"</?(?:LanguageData|BackstoryTranslations)\b[^>]*>", "", stripped)
        result = {}
        for m in RE_TAG_PAIR.finditer(stripped):
            key = m.group(1)
            body = m.group(2)
            lis = RE_LI_ITEM.findall(body)
            if lis:
                result[key] = [html.unescape(x.strip()) for x in lis]
            else:
                sub_pairs = RE_TAG_PAIR.findall(body)
                if sub_pairs:
                    result[key] = {k: html.unescape(v.strip()) for k, v in sub_pairs}
                else:
                    result[key] = html.unescape(body.strip())
        return result, True


def parse_strings_txt(raw_bytes: bytes) -> list[str]:
    text = raw_bytes.decode("utf-8-sig", errors="replace")
    return [line.strip() for line in text.splitlines() if line.strip() and not line.strip().startswith("//")]


def build_def_labels(def_injected: dict[str, dict[str, Any]]) -> dict[str, dict[str, dict[str, Any]]]:
    grouped: dict[str, dict[str, dict[str, Any]]] = {}
    for def_type, entries in sorted(def_injected.items()):
        by_def: dict[str, dict[str, Any]] = defaultdict(dict)
        for key, val in entries.items():
            if "." not in key:
                continue
            def_name, field_path = key.split(".", 1)
            by_def[def_name][field_path] = val
        if by_def:
            grouped[def_type] = {k: dict(sorted(v.items())) for k, v in sorted(by_def.items())}
    return grouped


def slug_from_tar(tar_path: Path) -> str:
    stem = tar_path.stem
    base = stem.split("(", 1)[0].strip()
    return re.sub(r"[^A-Za-z0-9_]+", "_", base).strip("_").lower()


def extract_from_directory(lang_dir: Path, icon_dest: Path | None = None) -> dict[str, Any]:
    keyed: dict[str, Any] = {}
    strings: dict[str, list[str]] = {}
    word_info: dict[str, list[str]] = {}
    backstories: dict[str, Any] = {}
    def_injected: dict[str, dict[str, Any]] = defaultdict(dict)
    meta: dict[str, Any] = {}
    recovered_xml = 0

    lang_info = lang_dir / "LanguageInfo.xml"
    if lang_info.is_file():
        meta["languageInfo"], fb = parse_language_xml(lang_info.read_bytes())
        recovered_xml += int(fb)
    about_txt = lang_dir / "About.txt"
    if about_txt.is_file():
        meta["about"] = about_txt.read_text(encoding="utf-8-sig", errors="replace").strip()
    friendly_txt = lang_dir / "FriendlyName.txt"
    if friendly_txt.is_file():
        meta["friendlyName"] = friendly_txt.read_text(encoding="utf-8-sig", errors="replace").strip()
    icon_src = lang_dir / "LangIcon.png"
    if icon_src.is_file() and icon_dest is not None:
        icon_dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(icon_src, icon_dest)
        meta["iconExtracted"] = True

    keyed_dir = lang_dir / "Keyed"
    if keyed_dir.is_dir():
        for f in sorted(keyed_dir.rglob("*.xml")):
            parsed, fb = parse_language_xml(f.read_bytes())
            keyed.update(parsed)
            recovered_xml += int(fb)

    strings_dir = lang_dir / "Strings"
    if strings_dir.is_dir():
        for f in sorted(strings_dir.rglob("*.txt")):
            rel = f.relative_to(strings_dir).with_suffix("").as_posix()
            strings[rel] = parse_strings_txt(f.read_bytes())

    wi_dir = lang_dir / "WordInfo"
    if wi_dir.is_dir():
        for f in sorted(wi_dir.rglob("*.txt")):
            rel = f.relative_to(wi_dir).with_suffix("").as_posix()
            word_info[rel] = parse_strings_txt(f.read_bytes())

    bs_dir = lang_dir / "Backstories"
    if bs_dir.is_dir():
        for f in sorted(bs_dir.rglob("*.xml")):
            parsed, fb = parse_language_xml(f.read_bytes())
            backstories.update(parsed)
            recovered_xml += int(fb)

    di_dir = lang_dir / "DefInjected"
    if di_dir.is_dir():
        for f in sorted(di_dir.rglob("*.xml")):
            rel_parts = f.relative_to(di_dir).parts
            if len(rel_parts) >= 2:
                def_type = rel_parts[0]
                parsed, fb = parse_language_xml(f.read_bytes())
                def_injected[def_type].update(parsed)
                recovered_xml += int(fb)

    return {
        "meta": meta,
        "keyed": dict(sorted(keyed.items())),
        "strings": dict(sorted(strings.items())),
        "word_info": dict(sorted(word_info.items())),
        "backstories": dict(sorted(backstories.items())),
        "def_injected": {k: dict(sorted(v.items())) for k, v in sorted(def_injected.items())},
        "recovered_malformed_xml": recovered_xml,
    }


def extract_from_tar(tar_path: Path, icon_dest: Path | None = None) -> dict[str, Any]:
    keyed: dict[str, Any] = {}
    strings: dict[str, list[str]] = {}
    word_info: dict[str, list[str]] = {}
    backstories: dict[str, Any] = {}
    def_injected: dict[str, dict[str, Any]] = defaultdict(dict)
    meta: dict[str, Any] = {}
    recovered_xml = 0

    with tarfile.open(tar_path, "r") as tf:
        members = sorted((m for m in tf.getmembers() if m.isfile()), key=lambda m: m.name)
        for m in members:
            name = m.name.replace("\\", "/").lstrip("./")
            parts = name.split("/")
            fobj = tf.extractfile(m)
            if fobj is None:
                continue
            raw = fobj.read()
            if name == "LanguageInfo.xml":
                meta["languageInfo"], fb = parse_language_xml(raw)
                recovered_xml += int(fb)
            elif name == "About.txt":
                meta["about"] = raw.decode("utf-8-sig", errors="replace").strip()
            elif name == "FriendlyName.txt":
                meta["friendlyName"] = raw.decode("utf-8-sig", errors="replace").strip()
            elif name == "LangIcon.png" and icon_dest is not None:
                icon_dest.parent.mkdir(parents=True, exist_ok=True)
                icon_dest.write_bytes(raw)
                meta["iconExtracted"] = True
            elif parts[0] == "Keyed" and name.lower().endswith(".xml"):
                parsed, fb = parse_language_xml(raw)
                keyed.update(parsed)
                recovered_xml += int(fb)
            elif parts[0] == "Strings" and name.lower().endswith(".txt"):
                rel = "/".join(parts[1:])
                if rel.lower().endswith(".txt"):
                    rel = rel[:-4]
                strings[rel] = parse_strings_txt(raw)
            elif parts[0] == "WordInfo" and name.lower().endswith(".txt"):
                rel = "/".join(parts[1:])
                if rel.lower().endswith(".txt"):
                    rel = rel[:-4]
                word_info[rel] = parse_strings_txt(raw)
            elif parts[0] == "Backstories" and name.lower().endswith(".xml"):
                parsed, fb = parse_language_xml(raw)
                backstories.update(parsed)
                recovered_xml += int(fb)
            elif parts[0] == "DefInjected" and len(parts) >= 3 and name.lower().endswith(".xml"):
                def_type = parts[1]
                parsed, fb = parse_language_xml(raw)
                def_injected[def_type].update(parsed)
                recovered_xml += int(fb)

    return {
        "meta": meta,
        "keyed": dict(sorted(keyed.items())),
        "strings": dict(sorted(strings.items())),
        "word_info": dict(sorted(word_info.items())),
        "backstories": dict(sorted(backstories.items())),
        "def_injected": {k: dict(sorted(v.items())) for k, v in sorted(def_injected.items())},
        "recovered_malformed_xml": recovered_xml,
    }


def write_json(path: Path, data: Any, indent: int | None = 2) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, indent=indent, separators=(",", ":") if indent is None else None)
    if indent is not None:
        text += "\n"
    raw = text.encode("utf-8")
    path.write_bytes(raw)
    return len(raw)


def save_language_bundle(
    code: str,
    extracted: dict[str, Any],
    dest_dir: Path,
    project_root: Path,
    source_path: Path,
    icon_path: Path | None,
    compact: bool = False,
) -> dict[str, Any]:
    indent = None if compact else 2
    di = extracted["def_injected"]
    labels = build_def_labels(di)
    files: dict[str, Any] = {}

    def _rel(p: Path) -> str:
        return f"res://{p.relative_to(project_root).as_posix()}"

    b_m = write_json(dest_dir / "meta.json", extracted["meta"], indent=2)
    b_k = write_json(dest_dir / "keyed.json", extracted["keyed"], indent=indent)
    b_s = write_json(dest_dir / "strings.json", extracted["strings"], indent=indent)
    b_d = write_json(dest_dir / "def_injected.json", di, indent=indent)
    files["meta"] = {"file": _rel(dest_dir / "meta.json"), "bytes": b_m}
    files["keyed"] = {"file": _rel(dest_dir / "keyed.json"), "bytes": b_k}
    files["strings"] = {"file": _rel(dest_dir / "strings.json"), "bytes": b_s}
    files["def_injected"] = {"file": _rel(dest_dir / "def_injected.json"), "bytes": b_d}
    if labels:
        b_l = write_json(dest_dir / "def_labels.json", labels, indent=indent)
        files["def_labels"] = {"file": _rel(dest_dir / "def_labels.json"), "bytes": b_l}
    if extracted["word_info"]:
        b_w = write_json(dest_dir / "word_info.json", extracted["word_info"], indent=indent)
        files["word_info"] = {"file": _rel(dest_dir / "word_info.json"), "bytes": b_w}
    if extracted["backstories"]:
        b_b = write_json(dest_dir / "backstories.json", extracted["backstories"], indent=indent)
        files["backstories"] = {"file": _rel(dest_dir / "backstories.json"), "bytes": b_b}
    if icon_path is not None and icon_path.is_file():
        files["icon"] = {"file": _rel(icon_path), "bytes": icon_path.stat().st_size}

    lang_info = extracted["meta"].get("languageInfo", {})
    return {
        "code": code,
        "friendlyNameNative": lang_info.get("friendlyNameNative") or extracted["meta"].get("friendlyName"),
        "friendlyNameEnglish": lang_info.get("friendlyNameEnglish"),
        "source": str(source_path).replace("\\", "/"),
        "keyed_count": len(extracted["keyed"]),
        "strings_banks": len(extracted["strings"]),
        "word_info_banks": len(extracted["word_info"]),
        "legacy_backstories": len(extracted["backstories"]),
        "def_injected_types": len(di),
        "def_injected_entries": sum(len(v) for v in di.values()),
        "def_label_defs": sum(len(v) for v in labels.values()),
        "recovered_malformed_xml": extracted["recovered_malformed_xml"],
        "files": files,
    }


def main(argv: list[str] | None = None) -> int:
    project_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Extract ALL 29 Core Languages to Godot JSON + flag icons.")
    parser.add_argument("--languages-dir", type=Path, default=Path(r"C:\Temp\R_world\Data\Core\Languages"))
    parser.add_argument("--output", type=Path, default=project_root / "data" / "i18n")
    parser.add_argument("--extra-output", type=Path, default=project_root / "assets" / "r_world" / "i18n_extra")
    parser.add_argument("--icons-output", type=Path, default=project_root / "assets" / "r_world" / "languages" / "icons")
    parser.add_argument("--skip-extra-languages", action="store_true")
    args = parser.parse_args(argv)

    lang_dir: Path = args.languages_dir
    out: Path = args.output
    extra_out: Path = args.extra_output
    icons_out: Path = args.icons_output
    manifest_langs: dict[str, Any] = {}
    extra_langs: dict[str, Any] = {}

    en_dir = lang_dir / "English"
    if en_dir.is_dir():
        en_icon = icons_out / "en.png"
        en_data = extract_from_directory(en_dir, icon_dest=en_icon)
        manifest_langs["en"] = save_language_bundle("en", en_data, out / "en", project_root, en_dir, en_icon, compact=False)

    for tar_path in sorted(lang_dir.glob("*.tar")):
        slug = slug_from_tar(tar_path)
        if slug == "korean":
            ko_icon = icons_out / "ko.png"
            ko_data = extract_from_tar(tar_path, icon_dest=ko_icon)
            manifest_langs["ko"] = save_language_bundle("ko", ko_data, out / "ko", project_root, tar_path, ko_icon, compact=False)
        elif not args.skip_extra_languages:
            icon_p = icons_out / f"{slug}.png"
            ex_data = extract_from_tar(tar_path, icon_dest=icon_p)
            extra_langs[slug] = save_language_bundle(slug, ex_data, extra_out / slug, project_root, tar_path, icon_p, compact=True)

    manifest = {
        "schema_version": 1,
        "format": "godot-rworld-i18n-json",
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "stats": {
            "primary_languages": len(manifest_langs),
            "extra_languages": len(extra_langs),
            "total_languages": len(manifest_langs) + len(extra_langs),
            "word_info_banks_total": sum(v["word_info_banks"] for v in manifest_langs.values()) + sum(v["word_info_banks"] for v in extra_langs.values()),
            "legacy_backstories_total": sum(v["legacy_backstories"] for v in manifest_langs.values()) + sum(v["legacy_backstories"] for v in extra_langs.values()),
            "recovered_malformed_xml": sum(v["recovered_malformed_xml"] for v in manifest_langs.values()) + sum(v["recovered_malformed_xml"] for v in extra_langs.values()),
        },
        "languages": manifest_langs,
        "extra_languages": extra_langs,
    }
    write_json(out / "manifest.json", manifest, indent=2)
    print(
        f"Extracted {len(manifest_langs)} primary + {len(extra_langs)} extra = {manifest['stats']['total_languages']} languages | "
        f"word_info_banks={manifest['stats']['word_info_banks_total']}, legacy_backstories={manifest['stats']['legacy_backstories_total']}, "
        f"recovered_malformed_xml={manifest['stats']['recovered_malformed_xml']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
