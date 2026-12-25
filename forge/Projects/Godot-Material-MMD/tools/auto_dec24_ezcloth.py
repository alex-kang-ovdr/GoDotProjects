"""Auto-generate pmx_rig EzCloth GLBs/JSONs for the 45 Dec 24 characters via Blender 4.3.

Reuses plant_cartoon_ezcloth.process_character without modifying existing 16 character specs.
Supports parallel chunking via --only slug1,slug2,... and --out-status <json>.
Falls back cleanly from skirt+hair -> hair-only when a character has too few skirt vertices
or degenerate skirt geometry (e.g. trousers/short-skirt rigs).
"""
from __future__ import annotations

import json
import re
import struct
import sys
import traceback
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

import plant_cartoon_ezcloth as pce  # noqa: E402

DEC24_MANIFEST = Path(r"D:\Github\output\external-official-toon\dec24_manifest.json")
ASSETS_DIR = pce.ASSETS_ROOT / "assets"

SKIRT_TOKEN_RE = re.compile(
    r"(skirt|qun|dress|coat|cape|cloth|裙|摆|スカート|^q\d*_|^xb_|^bn_.*qun|^bn_.*skirt)",
    re.IGNORECASE,
)


def extract_skirt_prefixes(pmx_path: Path) -> list[str]:
    b = pmx_path.read_bytes()
    gcnt = b[8]
    g = list(b[9 : 9 + gcnt])
    pos = 9 + gcnt
    enc = "utf-16-le" if g[0] == 0 else "utf-8"
    add_uv, v_sz, t_sz, m_sz, b_sz = g[1], g[2], g[3], g[4], g[5]

    def rstr() -> str:
        nonlocal pos
        n = struct.unpack_from("<i", b, pos)[0]
        pos += 4
        s = b[pos : pos + n].decode(enc, errors="replace")
        pos += n
        return s

    def ridx(sz: int, signed: bool = True) -> int:
        nonlocal pos
        fmt = {1: ("<b" if signed else "<B"), 2: ("<h" if signed else "<H"), 4: "<i"}[sz]
        v = struct.unpack_from(fmt, b, pos)[0]
        pos += sz
        return v

    rstr(); rstr(); rstr(); rstr()
    vcnt = struct.unpack_from("<i", b, pos)[0]
    pos += 4
    for _ in range(vcnt):
        pos += 32 + 16 * add_uv
        wt = b[pos]
        pos += 1
        if wt == 0:
            pos += b_sz
        elif wt == 1:
            pos += b_sz * 2 + 4
        elif wt in (2, 4):
            pos += b_sz * 4 + 16
        elif wt == 3:
            pos += b_sz * 2 + 40
        pos += 4
    fcnt = struct.unpack_from("<i", b, pos)[0]
    pos += 4 + fcnt * v_sz
    tcnt = struct.unpack_from("<i", b, pos)[0]
    pos += 4
    for _ in range(tcnt):
        rstr()
    mcnt = struct.unpack_from("<i", b, pos)[0]
    pos += 4
    for _ in range(mcnt):
        rstr(); rstr()
        pos += 16 + 12 + 4 + 12 + 1 + 16 + 4 + t_sz + t_sz + 1
        stf = b[pos]
        pos += 1 + (1 if stf == 1 else t_sz)
        rstr()
        pos += 4
    bcnt = struct.unpack_from("<i", b, pos)[0]
    pos += 4
    prefixes: set[str] = set()
    for _ in range(bcnt):
        bn = rstr()
        rstr()
        pos += 12
        ridx(b_sz, True)
        pos += 4
        flags = struct.unpack_from("<H", b, pos)[0]
        pos += 2
        if flags & 0x0001:
            pos += b_sz
        else:
            pos += 12
        if flags & 0x0100 or flags & 0x0200:
            pos += b_sz + 4
        if flags & 0x0400:
            pos += 12
        if flags & 0x0800:
            pos += 24
        if flags & 0x2000:
            pos += 4
        if flags & 0x0020:
            pos += b_sz + 8
            lk = struct.unpack_from("<i", b, pos)[0]
            pos += 4
            for _ in range(lk):
                pos += b_sz
                lim = b[pos]
                pos += 1
                if lim:
                    pos += 24
        if SKIRT_TOKEN_RE.search(bn):
            m = re.match(r"^([A-Za-z\u3040-\u9fff]+[_\-]?)", bn)
            if m:
                prefixes.add(m.group(1))
    return sorted(prefixes)[:24]


def build_auto_spec(rec: dict, include_skirt: bool = True) -> dict:
    slug = rec["slug"]
    pmx_path = Path(rec["pmx_path"])
    m = json.loads((ASSETS_DIR / slug / "manifest.json").read_text(encoding="utf-8"))
    mats = m.get("materials", [])

    hair_mats = tuple(x["name"] for x in mats if x.get("role") == "hair")
    if not hair_mats:
        hair_mats = tuple(x["name"] for x in mats if re.search(r"hair|发|髪|bang", x.get("orig_name", ""), re.I))
    face_mats = tuple(x["name"] for x in mats if x.get("is_face"))
    skin_mats = tuple(x["name"] for x in mats if x.get("is_skin") or x.get("is_face"))
    garment_mats = tuple(
        x["name"] for x in mats
        if x.get("role") == "opaque" and not x.get("is_skin") and not x.get("is_face")
    )
    decal_eye_mats = tuple(
        x["name"] for x in mats
        if x.get("role") in ("eye", "decal", "hair")
    )
    prefixes = extract_skirt_prefixes(pmx_path) if include_skirt else []
    has_skirt = bool(include_skirt and garment_mats and prefixes)
    body_mats = tuple(dict.fromkeys(skin_mats + face_mats + garment_mats))
    return {
        "mode": "pmx_rig",
        "pmx_path": str(pmx_path),
        "body_bone_map": {cn: cn for cn in pce.CANONICAL_BODY_BONES},
        "has_skirt": has_skirt,
        "hair_style": "standard",
        "hair_mats": hair_mats,
        "skirt_mats": garment_mats if has_skirt else (),
        "face_mats": face_mats,
        "body_mats": body_mats or tuple(x["name"] for x in mats),
        "exclude_mats_collider": decal_eye_mats,
        "exclude_body_vg_sub": tuple(prefixes) if prefixes else (),
        "hair_dangling_mode": "pmx_physics",
        "skirt_dangling_mode": "pmx_physics",
        "pmx_skirt_bone_prefixes": tuple(prefixes) if has_skirt else (),
        "skirt_boundary_rings": 1,
        "skirt_z_cap_offset": 0.06,
    }


def run_one(rec: dict) -> dict:
    slug = rec["slug"]
    # Try skirt+hair first, then fall back to hair-only if skirt SimMesh fails.
    for allow_skirt in (True, False):
        try:
            spec = build_auto_spec(rec, include_skirt=allow_skirt)
            if not spec["hair_mats"]:
                return {"slug": slug, "ok": False, "has_skirt": False, "error": "no hair_mats detected"}
            pce.CHAR_SPECS[slug] = spec
            pce.process_character(slug)
            meta = json.loads((ASSETS_DIR / slug / f"{slug}_ezcloth.json").read_text(encoding="utf-8"))
            return {
                "slug": slug,
                "ok": True,
                "has_skirt": "skirt" in meta.get("parts", {}),
                "totalBones": meta.get("totalPlantedBones", 0),
                "pmxAlignErrMm": meta.get("pmxAlignErrMm", 0),
                "colliders": meta.get("colliderCounts", {}).get("total", 0),
            }
        except Exception as exc:
            if allow_skirt:
                print(f"  [{slug}] skirt+hair failed ({exc}); retrying hair-only...")
                continue
            return {"slug": slug, "ok": False, "has_skirt": False, "error": f"{exc}"}
    return {"slug": slug, "ok": False, "has_skirt": False, "error": "unknown"}


def main() -> int:
    argv = sys.argv
    rest = argv[argv.index("--") + 1 :] if "--" in argv else []
    only = set()
    if "--only" in rest:
        only = {s.strip() for s in rest[rest.index("--only") + 1].split(",") if s.strip()}
    out_status = None
    if "--out-status" in rest:
        out_status = Path(rest[rest.index("--out-status") + 1])

    dm = json.loads(DEC24_MANIFEST.read_text(encoding="utf-8"))
    results = []
    for rec in dm["characters"]:
        if only and rec["slug"] not in only:
            continue
        res = run_one(rec)
        results.append(res)
        print(f"RESULT {res}")

    if out_status is not None:
        out_status.parent.mkdir(parents=True, exist_ok=True)
        out_status.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")

    ok_cnt = sum(1 for r in results if r["ok"])
    print(f"AUTO_DEC24_EZCLOTH_DONE ok={ok_cnt}/{len(results)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
