"""Batch export all 45 Dec 24 extracted PMX models to clean GLBs via Blender 4.3.

Supports parallel chunking via --only slug1,slug2,... and --out-fragment <path>,
plus --merge <frag1,frag2,...> to merge fragments cleanly into shot_spec.json and
characters_manifest.json (re-tagging camellya->wuwa_mmd and nanally->nte_mmd).
"""
from __future__ import annotations

import json
import math
import re
import sys
from pathlib import Path

import bpy

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
sys.path.insert(0, r"D:\Github\output\honkai-swimsuit-toon")
sys.path.insert(0, r"D:\Github\output\mihoyo-official-toon")

import export_cartoon_glbs as ecg  # noqa: E402
import import_external_mmd as ext  # noqa: E402
import render_toon as rt  # noqa: E402
import render_mihoyo as rm  # noqa: E402

DEC24_MANIFEST = Path(r"D:\Github\output\external-official-toon\dec24_manifest.json")

AUTO_SKIP_RE = re.compile(
    r"^(表情|表情材质|表情材质-目|目影|发影|颜影|脸影|黑脸|腮红|脸红|泪|汗|阴影|"
    r"eyeshadow|emotion\d*|blush|tear|sweat|face_?shadow|shock|angry|shy|effect|"
    r"facial|biaoq|emo\d+|cheek|星目)$",
    re.IGNORECASE,
)
FACE_EXT_RE = re.compile(r"(^面$|^脸$|^颜$|^顔$|^顏$|脸部|面部|face|head_?skin)", re.IGNORECASE)
SPEC_SHELL_NAME_RE = re.compile(
    r"(髮\+|前发\+|后发\+|hair_?bangs\+|hair_?back\+|mi_hair\+|mi_bangs\+|体s$|袜s$)",
    re.IGNORECASE,
)
SPEC_TEX_RE = re.compile(
    r"(^sp$|_hi$|^bangs\d*_hi$|^hair\d*_hi$|_dhi|hi\s*light|dhilingh|体_?s$)",
    re.IGNORECASE,
)
EYE_OVERLAY_ALPHA_RE = re.compile(
    r"(目光\d*|eye[ _]?hi\d*|mi_eyehi\d*|mi_eye\s*hi|eye\+|eye\d*\+hi|hi\+|hi\d+|face\+|肌_?2|肌1_2|声痕|^heng$)",
    re.IGNORECASE,
)


def tex_alpha_stats(img):
    """Return (frac_low, max_alpha) where frac_low = fraction of pixels with alpha < 0.10."""
    if img is None or getattr(img, "channels", 0) < 4:
        return (0.0, 1.0)
    try:
        import numpy as np
        w, h = img.size[0], img.size[1]
        if w <= 0 or h <= 0:
            return (0.0, 1.0)
        buf = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(buf)
        alphas = buf[3::4]
        return (float(np.mean(alphas < 0.10)), float(np.max(alphas)))
    except Exception:
        return (0.0, 1.0)


def should_use_alpha_dec24(orig_name: str, img, diffuse_alpha: float):
    """Return (use_alpha, force_blend) overriding opaque regex for sparse eye/decal overlays."""
    if diffuse_alpha < 0.99:
        return (True, False)
    if EYE_OVERLAY_ALPHA_RE.search(orig_name):
        frac_low, max_a = tex_alpha_stats(img)
        if frac_low >= 0.05 and max_a > 0.02:
            return (True, True)
    return (ext.should_use_alpha_ext(orig_name, img, diffuse_alpha), False)
PER_CHAR_SKIP = {
    "nanally_cn": ["表情材质", "表情材质-目", "表情"],
    "chitose": ["表情", "目影", "发影"],
    "caramel": ["表情", "目影", "发影"],
    "otoha": ["表情", "目影", "发影"],
    "xiaozhi": ["表情", "目影", "发影", "脸影"],
}


def make_lighting_and_defaults():
    key_rot = [52.0, 0.0, -32.0]
    fill_rot = [65.0, 0.0, 145.0]
    lighting = {
        "key_energy": 3.0,
        "key_color": [1.0, 0.98, 0.95],
        "key_rot_deg": key_rot,
        "key_dir_godot": ecg.sun_dir_to_light_godot(key_rot),
        "fill_energy": 0.65,
        "fill_color": [0.82, 0.88, 1.0],
        "fill_rot_deg": fill_rot,
        "fill_dir_godot": ecg.sun_dir_to_light_godot(fill_rot),
        "world_ambient_color": ecg.WORLD_AMBIENT_RGB,
        "world_ambient_strength": ecg.WORLD_AMBIENT_STRENGTH,
        "world_ambient_linear": ecg.WORLD_AMBIENT_LINEAR,
    }
    shader_defaults = {
        "ramp_lo": 0.44,
        "ramp_hi": 0.49,
        "shadow_tint_skin": [0.91, 0.78, 0.75],
        "shadow_tint_other": [0.74, 0.71, 0.82],
        "rim_blend": 0.35,
        "rim_lo": 0.77,
        "rim_hi": 0.91,
        "rim_strength": 0.14,
        "outline_width_m": 0.0020,
        "outline_color": [0.09, 0.06, 0.08],
        "double_sided_default": False,
    }
    return lighting, shader_defaults


def export_one_dec24(rec: dict, out_root: Path, lighting: dict, shader_defaults: dict) -> dict:
    slug = rec["slug"]
    pmx_path = Path(rec["pmx_path"])
    skip_set = {s.strip().lower() for s in (PER_CHAR_SKIP.get(slug, []) + rec.get("skip_mats", []))}
    asset_dir = out_root / "assets" / slug
    asset_dir.mkdir(parents=True, exist_ok=True)
    print(f"\n=== DEC24 {slug} ({rec['collection']} / {rec['game']}): {pmx_path.name} ===")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    pmx = rt.parse_pmx(pmx_path)
    img_cache = {}
    created = []
    mat_entries = []
    mat_roles = {}

    for mi, m in enumerate(pmx["materials"]):
        orig_name = (m["name_jp"] or m["name_en"] or f"mat_{mi}").strip()
        en_name = (m["name_en"] or "").strip()
        if m["tri_count"] <= 0:
            continue
        if m["diffuse"][3] <= 0.01:
            print(f"  SKIP zero-alpha mat: M{mi:02d} {orig_name}")
            continue
        if orig_name.lower() in skip_set or en_name.lower() in skip_set:
            print(f"  SKIP configured overlay: M{mi:02d} {orig_name}")
            continue
        if AUTO_SKIP_RE.match(orig_name) or (en_name and AUTO_SKIP_RE.match(en_name)):
            print(f"  SKIP auto overlay: M{mi:02d} {orig_name}")
            continue

        ti = m["tex_idx"]
        img = None
        rp = None
        missing_tex = False
        if 0 <= ti < len(pmx["resolved_textures"]):
            _raw_t, rp, _status = pmx["resolved_textures"][ti]
            if rp is None and _raw_t:
                fixed_rel = _raw_t.replace("..png", ".png").replace("..tga", ".tga").replace("\\", "/")
                cand = pmx_path.parent / fixed_rel
                if cand.is_file():
                    rp = cand
                    print(f"  FIXED typo tex ref: {_raw_t} -> {cand.name}")
            if rp is not None and rp.stem.lower().startswith("spa"):
                print(f"  SKIP sphere-map overlay: M{mi:02d} {orig_name} ({rp.name})")
                continue
            if rp is not None:
                rp_use = ext.prepare_texture(slug, rp)
                try:
                    img = rt.load_image_cached(rp_use, img_cache)
                    try:
                        img.colorspace_settings.name = "sRGB"
                    except Exception:
                        pass
                except Exception as exc:
                    print(f"  WARN image load failed M{mi:02d} {orig_name} ({rp_use}): {exc}")
                    missing_tex = True
            else:
                missing_tex = True

        # Skip textureless / missing-texture eye overlays (e.g. sigrika Eye_+, anastasia 星目)
        if (img is None or missing_tex) and (
            ext.EYE_RE.search(orig_name)
            or "eye" in orig_name.lower()
            or "星目" in orig_name
            or "目光" in orig_name
        ):
            print(f"  SKIP missing/textureless eye overlay: M{mi:02d} {orig_name}")
            continue

        # Skip duplicate additive specular/highlight shells (e.g. Genshin 髮+ / WuWa Hair_Bangs+ / 体s / 袜s)
        if img is not None and (
            SPEC_SHELL_NAME_RE.search(orig_name)
            or (
                int(m.get("sphere_mode", 0)) == 2
                and (orig_name.endswith("+") or (rp is not None and SPEC_TEX_RE.search(rp.stem.lower())))
            )
        ):
            frac_low, _max_a = tex_alpha_stats(img)
            if frac_low >= 0.70:
                print(f"  SKIP additive specular shell: M{mi:02d} {orig_name} (frac_low={frac_low:.2f})")
                continue

        # Skip textureless semi-transparent eye/face shadow cards (e.g. avywenna 目影/发影 variants)
        if float(m["diffuse"][3]) < 0.99 and img is None and (ext.EYE_RE.search(orig_name) or FACE_EXT_RE.search(orig_name) or "影" in orig_name or "shadow" in orig_name.lower()):
            print(f"  SKIP textureless shadow card: M{mi:02d} {orig_name} alpha={m['diffuse'][3]:.2f}")
            continue

        sub_tris = pmx["tris"][m["tri_start"] : m["tri_start"] + m["tri_count"]]
        vmap = {}
        l_verts, l_norms, l_uvs, l_tris = [], [], [], []
        for t in sub_tris:
            lt = []
            for vi in t:
                if vi not in vmap:
                    vmap[vi] = len(l_verts)
                    l_verts.append(pmx["verts"][vi])
                    l_norms.append(pmx["norms"][vi])
                    l_uvs.append(pmx["uvs"][vi])
                lt.append(vmap[vi])
            l_tris.append(tuple(lt))
        if not l_tris:
            continue

        ascii_mat = ecg.sanitize_mat_name(mi, orig_name)
        obj_name = f"{slug}_{mi:02d}"
        me = bpy.data.meshes.new(obj_name)
        me.from_pydata(l_verts, [], l_tris)
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        uv_layer = me.uv_layers.new(name="UVMap")
        loop_uvs = []
        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                loop_uvs.extend(l_uvs[vi])
        uv_layer.data.foreach_set("uv", loop_uvs)
        try:
            me.normals_split_custom_set_from_vertices(l_norms)
        except Exception:
            pass
        me.update()

        obj = bpy.data.objects.new(obj_name, me)
        scene.collection.objects.link(obj)
        created.append(obj)

        used_alpha, force_blend = should_use_alpha_dec24(orig_name, img, float(m["diffuse"][3]))
        is_cutout = (not force_blend) and used_alpha and float(m["diffuse"][3]) >= 0.99 and ecg.image_is_binary_cutout(img)
        double_sided = bool(m["double_sided"])
        is_skin = bool(ext.SKIN_EXACT_RE.search(orig_name)) or bool(FACE_EXT_RE.search(orig_name))
        is_face = bool(FACE_EXT_RE.search(orig_name)) or (bool(en_name) and bool(FACE_EXT_RE.search(en_name)))
        is_eye = bool(ext.EYE_RE.search(orig_name))
        has_outline = (
            (not used_alpha)
            and bool(m["has_edge"])
            and float(m["edge_size"]) > 0.0
            and not bool(rm.OUTLINE_SKIP_RE.search(orig_name))
            and not bool(ext.OUTLINE_SKIP_EXTRA_RE.search(orig_name))
        )
        mat_roles[obj_name] = {"is_face": is_face, "is_eye": is_eye, "orig_name": orig_name}

        mat = ecg.make_clean_principled(
            ascii_mat,
            img,
            fallback_rgb=m["diffuse"][:3],
            diffuse_alpha=float(m["diffuse"][3]),
            use_alpha=used_alpha,
            double_sided=double_sided,
            missing_tex=missing_tex,
            is_cutout=is_cutout,
        )
        me.materials.append(mat)
        mat_entries.append({
            "name": ascii_mat,
            "orig_name": orig_name,
            "role": ext.classify_role(orig_name, is_skin, used_alpha),
            "is_skin": is_skin,
            "is_face": is_face,
            "use_alpha": used_alpha,
            "alpha_mode": "scissor" if is_cutout else ("blend" if used_alpha else "opaque"),
            "alpha_scissor": 0.5 if is_cutout else 0.0,
            "double_sided": double_sided,
            "has_outline": has_outline,
            "outline_width_m": shader_defaults["outline_width_m"] if has_outline else 0.0,
            "outline_color": shader_defaults["outline_color"],
            "shadow_tint": shader_defaults["shadow_tint_skin"] if is_skin else shader_defaults["shadow_tint_other"],
            "shadow_tex": None,
            "emissive_tex": None,
            "clip_tex": None,
            "diffuse_alpha": round(float(m["diffuse"][3]), 4),
        })

    if not created:
        raise RuntimeError(f"No meshes exported for {slug}")

    rt.normalize_root_framing(created)
    root_empty = bpy.data.objects.get("NormRoot")
    if ext.verify_front_facing(created, mat_roles) and root_empty is not None:
        print("  ROTATING 180° around Z to face -Y (Godot +Z)")
        root_empty.rotation_euler = (0.0, 0.0, math.pi)
        bpy.context.view_layer.update()
        bmin_r, bmax_r = rt.compute_world_bbox(created)
        root_empty.location = (
            root_empty.location.x - 0.5 * (bmin_r.x + bmax_r.x),
            root_empty.location.y - 0.5 * (bmin_r.y + bmax_r.y),
            root_empty.location.z - bmin_r.z,
        )
        bpy.context.view_layer.update()

    bmin, bmax = rt.compute_world_bbox(created)
    face_objs = [o for o in created if mat_roles.get(o.name, {}).get("is_face") or mat_roles.get(o.name, {}).get("is_eye")]
    if face_objs:
        fmin, fmax = rt.compute_world_bbox(face_objs)
        fc_z = 0.5 * (fmin.z + fmax.z)
        h_tot = max(1e-4, bmax.z - bmin.z)
        auto_z_off = (bmax.z - fc_z) / h_tot
    else:
        auto_z_off = 0.12

    try:
        bpy.ops.file.pack_all()
    except Exception:
        pass

    dst_glb = asset_dir / f"{slug}.glb"
    bpy.ops.object.select_all(action="DESELECT")
    if root_empty:
        root_empty.select_set(True)
    for o in created:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(dst_glb),
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=False,
        export_morph=False,
    )

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(dst_glb))
    g_meshes = ecg.compute_real_meshes(bpy.context.scene)
    gmin, gmax = rt.compute_world_bbox(g_meshes)
    gverts, gtris = ecg.mesh_stats(g_meshes)
    bdiff = max(abs(gmin[i] - bmin[i]) for i in range(3)) + max(abs(gmax[i] - bmax[i]) for i in range(3))
    glb_bytes = dst_glb.stat().st_size
    print(f"  reimport h={gmax.z - gmin.z:.4f} verts={gverts} tris={gtris} glb_mb={glb_bytes/1048576:.2f} bdiff={bdiff:.5f}")
    if bdiff >= 0.002:
        raise RuntimeError(f"bbox diff too large for {slug}: {bdiff}")

    manifest = {
        "slug": slug,
        "display_name": rec["display_name"],
        "collection": rec["collection"],
        "game": rec["game"],
        "source": rec["source"],
        "lighting": lighting,
        "shader_defaults": shader_defaults,
        "materials": mat_entries,
    }
    (asset_dir / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

    face_z_mult = max(0.08, min(0.28, auto_z_off))
    shots = ecg.build_shots_from_bbox(bmin, bmax, 0.62, face_z_mult, 0.95, 1.70, 0.54)
    if face_objs:
        f_h = max(0.18, fmax.z - fmin.z)
        H = max(0.1, bmax.z - bmin.z)
        fx = 0.5 * (fmin.x + fmax.x)
        fy = 0.5 * (fmin.y + fmax.y)
        fz = 0.5 * (fmin.z + fmax.z)
        dist = max(f_h * 2.8, H * 0.42)
        fpos = (fx + dist * 0.06, fmin.y - dist, fz)
        ftgt = (fx, fy, fz)
        shots["face"] = {
            "width": 900,
            "height": 900,
            "lens_mm": 85.0,
            "fov_v_deg": ecg.blender_auto_fov_v_deg(85.0, 900, 900),
            "cam_pos": ecg.b2g_pos(fpos),
            "cam_target": ecg.b2g_pos(ftgt),
            "blender_pos": [round(x, 5) for x in fpos],
            "blender_target": [round(x, 5) for x in ftgt],
        }

    return {
        "slug": slug,
        "display_name": rec["display_name"],
        "collection": rec["collection"],
        "game": rec["game"],
        "source": rec["source"],
        "glb_rel": f"assets/{slug}/{slug}.glb",
        "manifest_rel": f"assets/{slug}/manifest.json",
        "glb_bytes": glb_bytes,
        "verts": gverts,
        "tris": gtris,
        "material_count": len(mat_entries),
        "height_m": round(float(gmax.z - gmin.z), 4),
        "blend_glb_bbox_diff_m": round(float(bdiff), 5),
        "bmin_godot": ecg.b2g_pos(bmin),
        "bmax_godot": ecg.b2g_pos(bmax),
        "lighting": lighting,
        "shader_defaults": shader_defaults,
        "shots": shots,
    }


def merge_fragments(out_root: Path, frag_paths: list[str]) -> None:
    spec_path = out_root / "shot_spec.json"
    spec = json.loads(spec_path.read_text(encoding="utf-8"))

    retag = {"camellya": "wuwa_mmd", "nanally": "nte_mmd"}
    for c in spec["characters"]:
        if c["slug"] in retag:
            c["collection"] = retag[c["slug"]]
            mp = out_root / "assets" / c["slug"] / "manifest.json"
            if mp.is_file():
                m = json.loads(mp.read_text(encoding="utf-8"))
                m["collection"] = retag[c["slug"]]
                mp.write_text(json.dumps(m, indent=2, ensure_ascii=False), encoding="utf-8")

    new_entries = []
    for fp in frag_paths:
        p = Path(fp)
        if p.is_file():
            new_entries.extend(json.loads(p.read_text(encoding="utf-8")))

    by_slug = {e["slug"]: e for e in new_entries}
    updated = []
    seen = set()
    for c in spec["characters"]:
        if c["slug"] in by_slug:
            updated.append(by_slug[c["slug"]])
            seen.add(c["slug"])
        else:
            updated.append(c)
    for e in new_entries:
        if e["slug"] not in seen:
            updated.append(e)
            seen.add(e["slug"])

    spec["characters"] = updated
    spec["character_count"] = len(updated)
    spec_path.write_text(json.dumps(spec, indent=2, ensure_ascii=False), encoding="utf-8")

    repo_manifest = SCRIPT_DIR.parent / "data" / "characters_manifest.json"
    repo_manifest.write_text(json.dumps(spec, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"MERGED_DEC24 total_chars={len(updated)} new_or_updated={len(new_entries)} -> {spec_path}")


def main():
    argv = sys.argv
    idx = argv.index("--")
    rest = argv[idx + 1:]
    out_root = Path(rest[0])

    if "--merge" in rest:
        mi = rest.index("--merge")
        frags = [s.strip() for s in rest[mi + 1].split(",") if s.strip()]
        merge_fragments(out_root, frags)
        return

    only = set()
    if "--only" in rest:
        oi = rest.index("--only")
        only = {s.strip() for s in rest[oi + 1].split(",") if s.strip()}
    out_frag = None
    if "--out-fragment" in rest:
        fi = rest.index("--out-fragment")
        out_frag = Path(rest[fi + 1])

    dm = json.loads(DEC24_MANIFEST.read_text(encoding="utf-8"))
    lighting, shader_defaults = make_lighting_and_defaults()
    exported = []
    errors = []
    for rec in dm["characters"]:
        if only and rec["slug"] not in only:
            continue
        try:
            exported.append(export_one_dec24(rec, out_root, lighting, shader_defaults))
        except Exception as exc:
            print(f"  ERROR exporting {rec['slug']}: {exc}")
            errors.append({"slug": rec["slug"], "error": str(exc)})

    if out_frag is not None:
        out_frag.parent.mkdir(parents=True, exist_ok=True)
        out_frag.write_text(json.dumps(exported, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"FRAGMENT_SAVED {out_frag} ok={len(exported)} err={len(errors)}")
    else:
        tmp = out_root / "_dec24_single_frag.json"
        tmp.write_text(json.dumps(exported, indent=2, ensure_ascii=False), encoding="utf-8")
        merge_fragments(out_root, [str(tmp)])

    if errors:
        print("ERRORS:", errors)
        sys.exit(1)


if __name__ == "__main__":
    main()
