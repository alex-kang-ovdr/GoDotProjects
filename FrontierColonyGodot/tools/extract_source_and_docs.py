#!/usr/bin/env python3
"""Extract ALL structured & raw reference data from C:/Temp/R_world:
  - Source/RWorld/*.cs (18 files) & Source/Verse/*.cs (25 files) -> JSON index + verbatim copy
  - ModUpdating.txt -> structured JSON + verbatim copy
  - Data/Core/About/About.xml -> JSON & Preview.png -> assets/r_world/about/Preview.png
  - RWorldWin64.exe -> PE metadata + extracted Win32 icons (.ico/.png) + embedded manifest XML
  - RimWorldWin64_Data -> app.info, boot.config, ScriptingAssemblies, RuntimeInitializeOnLoads, Managed DLL catalog
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import shutil
import struct
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

RE_NAMESPACE = re.compile(r"^\s*namespace\s+([A-Za-z0-9_.]+)", re.MULTILINE)
RE_USING = re.compile(r"^\s*using\s+([A-Za-z0-9_.]+)\s*;", re.MULTILINE)
RE_TYPE_DECL = re.compile(
    r"^\s*((?:(?:public|private|protected|internal|abstract|sealed|static|partial)\s+)*)"
    r"(class|struct|enum|interface)\s+([A-Za-z_][A-Za-z0-9_<>]*)(?:\s*:\s*([^\r\n{]+))?",
    re.MULTILINE,
)
RE_ENUM_BLOCK = re.compile(
    r"\benum\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*:\s*([A-Za-z0-9_]+))?\s*\{([^}]*)\}",
    re.DOTALL,
)
RE_CONST_OR_FIELD = re.compile(
    r"^\s*((?:(?:public|private|protected|internal|static|readonly|const|new|override|volatile)\s+)+)"
    r"([A-Za-z0-9_<>\[\].,?\s]+?)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:=\s*([^;]+?))?\s*;",
    re.MULTILINE,
)
RE_METHOD_SIG = re.compile(
    r"^\s*((?:(?:public|private|protected|internal|static|virtual|override|abstract|sealed|new|extern|async)\s+)+)"
    r"([A-Za-z0-9_<>\[\].,?\s]+?)\s+([A-Za-z_][A-Za-z0-9_<>]*)\s*\(([^)]*)\)",
    re.MULTILINE,
)
RE_PROPERTY = re.compile(
    r"^\s*((?:(?:public|private|protected|internal|static|virtual|override|abstract|sealed|new)\s+)+)"
    r"([A-Za-z0-9_<>\[\].,?\s]+?)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:\{\s*(?:get|set)|=>)",
    re.MULTILINE,
)
RE_DEFOF_REF = re.compile(r"\b([A-Za-z0-9_]+DefOf)\.([A-Za-z0-9_]+)\b")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def strip_comments_preserve_lines(code: str) -> str:
    code = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"), code, flags=re.DOTALL)
    code = re.sub(r"//[^\r\n]*", "", code)
    return code


def parse_csharp_file(path: Path, source_root: Path) -> dict[str, Any]:
    raw = path.read_text(encoding="utf-8-sig", errors="replace")
    clean = strip_comments_preserve_lines(raw)
    rel = path.relative_to(source_root).as_posix()
    lines = raw.splitlines()

    namespaces = RE_NAMESPACE.findall(clean)
    usings = RE_USING.findall(clean)

    types: list[dict[str, Any]] = []
    for m in RE_TYPE_DECL.finditer(clean):
        mods = [x for x in m.group(1).split() if x]
        kind = m.group(2)
        name = m.group(3)
        bases_raw = (m.group(4) or "").strip()
        bases = [b.strip() for b in bases_raw.split(",") if b.strip()] if bases_raw else []
        line_no = clean[: m.start()].count("\n") + 1
        types.append({
            "kind": kind,
            "name": name,
            "modifiers": mods,
            "bases": bases,
            "line": line_no,
        })

    enums: list[dict[str, Any]] = []
    for m in RE_ENUM_BLOCK.finditer(clean):
        ename = m.group(1)
        underlying = m.group(2)
        body = m.group(3)
        members: list[dict[str, Any]] = []
        for entry in body.split(","):
            e = entry.strip()
            if not e:
                continue
            if "=" in e:
                k, v = e.split("=", 1)
                members.append({"name": k.strip(), "value": v.strip()})
            else:
                members.append({"name": e})
        enums.append({
            "name": ename,
            "underlyingType": underlying,
            "members": members,
            "line": clean[: m.start()].count("\n") + 1,
        })

    constants: list[dict[str, Any]] = []
    fields: list[dict[str, Any]] = []
    for m in RE_CONST_OR_FIELD.finditer(clean):
        mods = [x for x in m.group(1).split() if x]
        ftype = " ".join(m.group(2).split())
        fname = m.group(3)
        default_val = " ".join((m.group(4) or "").split()) or None
        if ftype in ("return", "yield", "throw", "using", "namespace", "class", "struct", "enum", "interface"):
            continue
        if "(" in ftype or ")" in ftype:
            continue
        line_no = clean[: m.start()].count("\n") + 1
        entry = {
            "name": fname,
            "type": ftype,
            "modifiers": mods,
            "line": line_no,
        }
        if default_val is not None:
            entry["default"] = default_val
        if "const" in mods or ("static" in mods and "readonly" in mods):
            constants.append(entry)
        else:
            fields.append(entry)

    properties: list[dict[str, Any]] = []
    for m in RE_PROPERTY.finditer(clean):
        mods = [x for x in m.group(1).split() if x]
        ptype = " ".join(m.group(2).split())
        pname = m.group(3)
        if ptype in ("class", "struct", "enum", "interface", "return"):
            continue
        properties.append({
            "name": pname,
            "type": ptype,
            "modifiers": mods,
            "line": clean[: m.start()].count("\n") + 1,
        })

    methods: list[dict[str, Any]] = []
    for m in RE_METHOD_SIG.finditer(clean):
        mods = [x for x in m.group(1).split() if x]
        rtype = " ".join(m.group(2).split())
        mname = m.group(3)
        params = " ".join(m.group(4).split())
        if rtype in ("class", "struct", "enum", "interface", "if", "for", "foreach", "while", "switch", "catch"):
            continue
        methods.append({
            "name": mname,
            "returnType": rtype,
            "params": params,
            "modifiers": mods,
            "line": clean[: m.start()].count("\n") + 1,
        })

    defof_refs: dict[str, list[str]] = {}
    for cls, member in RE_DEFOF_REF.findall(clean):
        defof_refs.setdefault(cls, [])
        if member not in defof_refs[cls]:
            defof_refs[cls].append(member)
    for k in defof_refs:
        defof_refs[k].sort()

    return {
        "file": rel,
        "bytes": path.stat().st_size,
        "lines": len(lines),
        "sha256": sha256_file(path),
        "namespaces": namespaces,
        "usings": usings,
        "types": types,
        "enums": enums,
        "constants": constants,
        "fields": fields,
        "properties": properties,
        "methods": methods,
        "defOfReferences": dict(sorted(defof_refs.items())),
    }


def parse_mod_updating(path: Path) -> dict[str, Any]:
    raw = path.read_text(encoding="utf-8-sig", errors="replace")
    lines = raw.splitlines()

    sections: list[dict[str, Any]] = []
    i = 0
    while i < len(lines):
        if (
            i + 2 < len(lines)
            and lines[i].startswith("====")
            and lines[i + 2].startswith("====")
            and "=" in lines[i + 1]
        ):
            title = lines[i + 1].strip("= ").strip()
            start_line = i + 1
            j = i + 3
            body_lines: list[str] = []
            while j < len(lines):
                if (
                    j + 2 < len(lines)
                    and lines[j].startswith("====")
                    and lines[j + 2].startswith("====")
                    and "=" in lines[j + 1]
                ):
                    break
                body_lines.append(lines[j])
                j += 1
            sections.append({
                "title": title,
                "startLine": start_line,
                "endLine": j,
                "text": "\n".join(body_lines).strip(),
            })
            i = j
        else:
            i += 1

    renames: list[dict[str, str]] = []
    for line in lines:
        for m in re.finditer(r"([A-Za-z0-9_.'\"`]+)\s*->\s*([A-Za-z0-9_.'\"`]+)", line):
            src, dst = m.group(1).strip("`'\""), m.group(2).strip("`'\"")
            if src and dst and src != dst:
                renames.append({"from": src, "to": dst, "context": line.strip()})

    about_fields: list[dict[str, Any]] = []
    for idx, line in enumerate(lines):
        m = re.match(r"^- <([A-Za-z0-9_]+)>\s*\(([^)]+)\)", line.strip())
        if m:
            about_fields.append({
                "tag": m.group(1),
                "spec": m.group(2).strip(),
                "line": idx + 1,
            })

    versioned_fields: dict[str, str] = {}
    in_ver = False
    for line in lines:
        if "Versioned About.xml fields" in line:
            in_ver = True
        elif in_ver:
            m = re.match(r"^\s+([A-Za-z0-9_]+)\s*->\s*([A-Za-z0-9_]+)\s*$", line)
            if m:
                versioned_fields[m.group(1)] = m.group(2)
            elif "The syntax is similar" in line:
                break

    return {
        "schema_version": 1,
        "source_file": str(path).replace("\\", "/"),
        "bytes": path.stat().st_size,
        "lines": len(lines),
        "sha256": sha256_file(path),
        "sections": sections,
        "aboutXmlSchema": about_fields,
        "versionedAboutFields": versioned_fields,
        "renamesAndMigrations": renames,
    }


def extract_pe_resources(data: bytes, exe_out_dir: Path, project_root: Path) -> dict[str, Any]:
    """Parse Win32 PE .rsrc section to extract RT_ICON (3), RT_GROUP_ICON (14), and RT_MANIFEST (24)."""
    extracted: dict[str, Any] = {"icons": [], "manifests": []}
    if len(data) < 64 or data[:2] != b"MZ":
        return extracted
    pe_off = struct.unpack_from("<I", data, 0x3C)[0]
    if data[pe_off : pe_off + 4] != b"PE\x00\x00":
        return extracted
    _, num_sections, _, _, _, opt_size, _ = struct.unpack_from("<HHIIIHH", data, pe_off + 4)
    opt_off = pe_off + 24
    magic = struct.unpack_from("<H", data, opt_off)[0]
    dd_off = opt_off + (112 if magic == 0x20B else 96)
    # Resource directory is DataDirectory[2]
    rsrc_rva, rsrc_size = struct.unpack_from("<II", data, dd_off + 2 * 8)
    if not rsrc_rva:
        return extracted

    sec_off = opt_off + opt_size
    sections: list[tuple[int, int, int, int]] = []
    for i in range(num_sections):
        so = sec_off + i * 40
        vsize, vaddr, raw_sz, raw_ptr = struct.unpack_from("<IIII", data, so + 8)
        sections.append((vaddr, max(vsize, raw_sz), raw_ptr, raw_sz))

    def rva_to_offset(rva: int) -> int | None:
        for vaddr, span, raw_ptr, _ in sections:
            if vaddr <= rva < vaddr + span:
                return raw_ptr + (rva - vaddr)
        return None

    rsrc_base = rva_to_offset(rsrc_rva)
    if rsrc_base is None:
        return extracted

    def read_dir(dir_off: int) -> list[tuple[int | str, bool, int]]:
        _, _, _, _, n_named, n_id = struct.unpack_from("<IIHHHH", data, dir_off)
        entries = []
        pos = dir_off + 16
        for _ in range(n_named + n_id):
            name_or_id, off_data = struct.unpack_from("<II", data, pos)
            pos += 8
            if name_or_id & 0x80000000:
                s_off = rsrc_base + (name_or_id & 0x7FFFFFFF)
                slen = struct.unpack_from("<H", data, s_off)[0]
                key: int | str = data[s_off + 2 : s_off + 2 + slen * 2].decode("utf-16le", errors="ignore")
            else:
                key = name_or_id
            is_dir = bool(off_data & 0x80000000)
            target = rsrc_base + (off_data & 0x7FFFFFFF)
            entries.append((key, is_dir, target))
        return entries

    # Collect RT_ICON (3), RT_GROUP_ICON (14), RT_MANIFEST (24)
    rt_icons: dict[int, bytes] = {}
    rt_groups: list[tuple[int | str, bytes]] = []
    rt_manifests: list[tuple[int | str, bytes]] = []

    for rtype, is_dir, toff in read_dir(rsrc_base):
        if not is_dir or rtype not in (3, 14, 24):
            continue
        for rid, is_dir2, toff2 in read_dir(toff):
            if not is_dir2:
                continue
            for _lang, is_dir3, toff3 in read_dir(toff2):
                if is_dir3:
                    continue
                d_rva, d_sz, _, _ = struct.unpack_from("<IIII", data, toff3)
                d_off = rva_to_offset(d_rva)
                if d_off is None:
                    continue
                blob = data[d_off : d_off + d_sz]
                if rtype == 3 and isinstance(rid, int):
                    rt_icons[rid] = blob
                elif rtype == 14:
                    rt_groups.append((rid, blob))
                elif rtype == 24:
                    rt_manifests.append((rid, blob))

    exe_out_dir.mkdir(parents=True, exist_ok=True)
    for idx, (rid, mbytes) in enumerate(rt_manifests):
        mpath = exe_out_dir / (f"RWorldWin64.manifest.xml" if idx == 0 else f"RWorldWin64_manifest_{rid}.xml")
        mpath.write_bytes(mbytes)
        extracted["manifests"].append({
            "id": rid,
            "file": f"res://{mpath.relative_to(project_root).as_posix()}",
            "bytes": len(mbytes),
            "xml": mbytes.decode("utf-8", errors="replace").strip(),
        })

    # Reconstruct valid .ico files from RT_GROUP_ICON + RT_ICON blobs, and decode PNG previews if PIL is available.
    try:
        from PIL import Image
    except ImportError:
        Image = None

    for gidx, (gid, gbytes) in enumerate(rt_groups):
        if len(gbytes) < 6:
            continue
        reserved, itype, count = struct.unpack_from("<HHH", gbytes, 0)
        if itype != 1 or count == 0:
            continue
        ico_entries = []
        blobs = []
        for i in range(count):
            eo = 6 + i * 14
            if eo + 14 > len(gbytes):
                break
            w, h, color_cnt, resv, planes, bit_cnt, bytes_in_res, icon_id = struct.unpack_from("<BBBBHHIH", gbytes, eo)
            iblob = rt_icons.get(icon_id)
            if not iblob:
                continue
            ico_entries.append((w, h, color_cnt, resv, planes, bit_cnt, len(iblob)))
            blobs.append(iblob)
        if not ico_entries:
            continue
        # Assemble .ico binary
        out_buf = io.BytesIO()
        out_buf.write(struct.pack("<HHH", 0, 1, len(ico_entries)))
        offset = 6 + 16 * len(ico_entries)
        for w, h, cc, resv, pl, bc, sz in ico_entries:
            out_buf.write(struct.pack("<BBBBHHII", w, h, cc, resv, pl, bc, sz, offset))
            offset += sz
        for ib in blobs:
            out_buf.write(ib)
        ico_bytes = out_buf.getvalue()
        ico_name = "RWorldWin64.ico" if gidx == 0 else f"RWorldWin64_icon_{gid}.ico"
        ico_path = exe_out_dir / ico_name
        ico_path.write_bytes(ico_bytes)
        icon_entry: dict[str, Any] = {
            "groupId": gid,
            "file": f"res://{ico_path.relative_to(project_root).as_posix()}",
            "bytes": len(ico_bytes),
            "frames": [{"width": w or 256, "height": h or 256, "bitCount": bc, "bytes": sz} for w, h, _, _, _, bc, sz in ico_entries],
        }
        if Image is not None:
            try:
                img = Image.open(io.BytesIO(ico_bytes))
                png_path = ico_path.with_suffix(".png")
                img.save(png_path, format="PNG")
                icon_entry["previewPng"] = f"res://{png_path.relative_to(project_root).as_posix()}"
                icon_entry["previewSize"] = [img.width, img.height]
            except Exception:
                pass
        extracted["icons"].append(icon_entry)

    return extracted


def parse_pe_metadata(exe_path: Path, exe_out_dir: Path, project_root: Path) -> dict[str, Any]:
    data = exe_path.read_bytes()
    info: dict[str, Any] = {
        "file": str(exe_path).replace("\\", "/"),
        "bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
    }
    if len(data) >= 64 and data[:2] == b"MZ":
        pe_off = struct.unpack_from("<I", data, 0x3C)[0]
        if pe_off + 24 <= len(data) and data[pe_off : pe_off + 4] == b"PE\x00\x00":
            machine, num_sections, timestamp, _, _, _, chars = struct.unpack_from("<HHIIIHH", data, pe_off + 4)
            machine_map = {0x8664: "x86_64 (AMD64)", 0x014C: "x86 (i386)", 0xAA64: "ARM64"}
            info["pe"] = {
                "machine": machine_map.get(machine, hex(machine)),
                "sections": num_sections,
                "timestampUtc": datetime.fromtimestamp(timestamp, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "characteristics": hex(chars),
            }
            m_ver = re.search(rb"20\d{2}\.\d+\.\d+[a-z]\d+", data)
            if m_ver:
                info["unityVersion"] = m_ver.group(0).decode("ascii")
            utf16_strings: dict[str, str] = {}
            for key in ("CompanyName", "FileDescription", "FileVersion", "ProductName", "ProductVersion", "OriginalFilename", "LegalCopyright"):
                needle = (key + "\x00").encode("utf-16le")
                pos = data.find(needle)
                if pos != -1:
                    val_start = pos + len(needle)
                    while val_start + 1 < len(data) and data[val_start : val_start + 2] == b"\x00\x00":
                        val_start += 2
                    val_end = val_start
                    while val_end + 1 < len(data) and data[val_end : val_end + 2] != b"\x00\x00" and val_end - val_start < 256:
                        val_end += 2
                    val = data[val_start:val_end].decode("utf-16le", errors="ignore").strip()
                    if val:
                        utf16_strings[key] = val
            if utf16_strings:
                info["versionInfo"] = utf16_strings
            info["embeddedResources"] = extract_pe_resources(data, exe_out_dir, project_root)
    return info


def parse_unity_data_configs(data_dir: Path) -> dict[str, Any]:
    out: dict[str, Any] = {"dataDir": str(data_dir).replace("\\", "/")}
    app_info = data_dir / "app.info"
    if app_info.is_file():
        lines = [l.strip() for l in app_info.read_text(encoding="utf-8", errors="replace").splitlines() if l.strip()]
        out["appInfo"] = {"company": lines[0] if len(lines) > 0 else "", "product": lines[1] if len(lines) > 1 else ""}
    boot_cfg = data_dir / "boot.config"
    if boot_cfg.is_file():
        kv = {}
        for line in boot_cfg.read_text(encoding="utf-8", errors="replace").splitlines():
            if "=" in line:
                k, v = line.split("=", 1)
                kv[k.strip()] = v.strip()
        out["bootConfig"] = kv
    for jf in ("ScriptingAssemblies.json", "RuntimeInitializeOnLoads.json"):
        p = data_dir / jf
        if p.is_file():
            out[jf.replace(".json", "")] = json.loads(p.read_text(encoding="utf-8-sig"))
    managed_dir = data_dir / "Managed"
    if managed_dir.is_dir():
        dlls = sorted(managed_dir.glob("*.dll"), key=lambda x: x.name)
        out["managedAssemblyCount"] = len(dlls)
        out["managedAssemblies"] = [{"name": d.name, "bytes": d.stat().st_size} for d in dlls]
        out["gameAssemblies"] = [d.name for d in dlls if not d.name.startswith(("System", "Unity", "Mono", "mscorlib", "netstandard"))]
    plugins_dir = data_dir / "Plugins"
    if plugins_dir.is_dir():
        out["nativePlugins"] = [
            {"file": f.relative_to(plugins_dir).as_posix(), "bytes": f.stat().st_size}
            for f in sorted(plugins_dir.rglob("*"))
            if f.is_file()
        ]
    return out


def parse_core_about(core_about_dir: Path, assets_out_root: Path, project_root: Path) -> dict[str, Any]:
    res: dict[str, Any] = {}
    about_xml = core_about_dir / "About.xml"
    if about_xml.is_file():
        root = ET.fromstring(about_xml.read_text(encoding="utf-8-sig"))
        for child in root:
            if len(child) > 0 and all(c.tag == "li" for c in child):
                res[child.tag] = [(c.text or "").strip() for c in child]
            else:
                res[child.tag] = (child.text or "").strip()
    preview = core_about_dir / "Preview.png"
    if preview.is_file():
        dest = assets_out_root / "about" / "Preview.png"
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(preview, dest)
        res["previewImage"] = f"res://{dest.relative_to(project_root).as_posix()}"
        res["previewBytes"] = dest.stat().st_size
    return res


def write_json(path: Path, data: Any) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    path.write_bytes(raw)
    return len(raw)


def main(argv: list[str] | None = None) -> int:
    project_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Extract RWorld/Verse C# sources, ModUpdating.txt, About, and exe resources.")
    parser.add_argument("--root", type=Path, default=Path(r"C:\Temp\R_world"))
    parser.add_argument("--output", type=Path, default=project_root / "data" / "source_reference")
    parser.add_argument("--assets-out", type=Path, default=project_root / "assets" / "r_world")
    args = parser.parse_args(argv)

    root: Path = args.root
    out: Path = args.output
    assets_out: Path = args.assets_out

    source_root = root / "Source"
    raw_src_dest = assets_out / "source_raw"
    groups: dict[str, list[dict[str, Any]]] = {}
    all_constants: list[dict[str, Any]] = []
    all_enums: list[dict[str, Any]] = []
    all_types_flat: dict[str, Any] = {}

    for group_name in ("RWorld", "Verse"):
        gdir = source_root / group_name
        entries: list[dict[str, Any]] = []
        if gdir.is_dir():
            for cs_file in sorted(gdir.rglob("*.cs")):
                parsed = parse_csharp_file(cs_file, source_root)
                # Copy verbatim C# file under assets/r_world/source_raw/
                copy_dest = raw_src_dest / parsed["file"]
                copy_dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(cs_file, copy_dest)
                parsed["rawCopy"] = f"res://{copy_dest.relative_to(project_root).as_posix()}"
                entries.append(parsed)
                for c in parsed["constants"]:
                    all_constants.append({"group": group_name, "file": parsed["file"], **c})
                for e in parsed["enums"]:
                    all_enums.append({"group": group_name, "file": parsed["file"], **e})
                for t in parsed["types"]:
                    all_types_flat[f"{group_name}.{t['name']}"] = {"group": group_name, "file": parsed["file"], **t}
        groups[group_name] = entries

    # Also preserve verbatim ModUpdating.txt and placeholder README txt files
    for txt_rel in ("ModUpdating.txt", "Data/Place official expansions here.txt", "Mods/Place mods here.txt"):
        src_p = root / txt_rel
        if src_p.is_file():
            dst_p = raw_src_dest / txt_rel
            dst_p.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src_p, dst_p)

    rworld_bytes = write_json(out / "rworld_source.json", {
        "schema_version": 1,
        "group": "RWorld",
        "file_count": len(groups["RWorld"]),
        "files": groups["RWorld"],
    })
    verse_bytes = write_json(out / "verse_source.json", {
        "schema_version": 1,
        "group": "Verse",
        "file_count": len(groups["Verse"]),
        "files": groups["Verse"],
    })
    const_bytes = write_json(out / "constants_and_types.json", {
        "schema_version": 1,
        "type_count": len(all_types_flat),
        "enum_count": len(all_enums),
        "constant_count": len(all_constants),
        "types": dict(sorted(all_types_flat.items())),
        "enums": all_enums,
        "constants": all_constants,
    })

    mod_updating_path = root / "ModUpdating.txt"
    mod_updating = parse_mod_updating(mod_updating_path)
    mod_bytes = write_json(out / "mod_updating.json", mod_updating)

    core_about = parse_core_about(root / "Data" / "Core" / "About", assets_out, project_root)
    about_bytes = write_json(out / "core_about.json", {"schema_version": 1, **core_about})

    exe_path = root / "RWorldWin64.exe"
    if not exe_path.is_file():
        exe_path = root / "RimWorldWin64.exe"
    runtime_meta = {
        "schema_version": 1,
        "executable": parse_pe_metadata(exe_path, assets_out / "exe_resources", project_root) if exe_path.is_file() else None,
        "unityData": parse_unity_data_configs(root / "RimWorldWin64_Data") if (root / "RimWorldWin64_Data").is_dir() else None,
    }
    runtime_bytes = write_json(out / "runtime_metadata.json", runtime_meta)

    exe_res = (runtime_meta.get("executable") or {}).get("embeddedResources") or {}
    manifest = {
        "schema_version": 1,
        "format": "godot-rworld-source-reference-json",
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source_root": str(root).replace("\\", "/"),
        "stats": {
            "rworld_cs_files": len(groups["RWorld"]),
            "verse_cs_files": len(groups["Verse"]),
            "total_cs_files": len(groups["RWorld"]) + len(groups["Verse"]),
            "total_types": len(all_types_flat),
            "total_enums": len(all_enums),
            "total_constants": len(all_constants),
            "mod_updating_sections": len(mod_updating["sections"]),
            "mod_updating_renames": len(mod_updating["renamesAndMigrations"]),
            "exe_icons_extracted": len(exe_res.get("icons", [])),
            "exe_manifests_extracted": len(exe_res.get("manifests", [])),
            "has_core_preview_png": bool(core_about.get("previewImage")),
        },
        "files": {
            "rworld_source": {"file": "rworld_source.json", "bytes": rworld_bytes},
            "verse_source": {"file": "verse_source.json", "bytes": verse_bytes},
            "constants_and_types": {"file": "constants_and_types.json", "bytes": const_bytes},
            "mod_updating": {"file": "mod_updating.json", "bytes": mod_bytes},
            "core_about": {"file": "core_about.json", "bytes": about_bytes},
            "runtime_metadata": {"file": "runtime_metadata.json", "bytes": runtime_bytes},
        },
    }
    write_json(out / "manifest.json", manifest)

    print(
        f"Extracted RWorld({len(groups['RWorld'])}), Verse({len(groups['Verse'])}), "
        f"{len(all_types_flat)} types, {len(all_enums)} enums, {len(all_constants)} constants, "
        f"ModUpdating, Core About+Preview, EXE icons({len(exe_res.get('icons', []))})+manifest({len(exe_res.get('manifests', []))}) -> {out}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
