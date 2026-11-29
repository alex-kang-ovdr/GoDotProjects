#!/usr/bin/env python3
"""
Don't Starve Together Authentic Multi-Frame KAnim Clip Extractor (BILD v6 + ANIM v4).
- Extracts 4-frame horizontal spritesheet strips with unified bounding-box anchoring
  (zero foot jitter!) for characters (idle/run/atk), Abigail (ghost_abigail), campfire
  (campfire base + roaring campfire_fire), cooking pot, foliage sway, and all 10
  creatures & bosses (idle/walk/atk).
- Preserves 100% backward-compatible `sprites` dict in `data/dst_kanim_sprites_extracted.txt`
  while adding `clips` for real-time Godot 4.7.2 KAnim playback.
"""

from __future__ import annotations

import base64
import io
import json
from pathlib import Path
from PIL import Image

import extract_dst_assets as base

TEMPLATE_DIR = Path(__file__).resolve().parent.parent
DATA_OUT = TEMPLATE_DIR / "data"
FILES_OUT = TEMPLATE_DIR / "extracted_assets"


def png_b64_compact(im: Image.Image, quantize_colors: int = 128) -> str:
    buf = io.BytesIO()
    if quantize_colors > 0:
        q = im.quantize(colors=quantize_colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        q.save(buf, format="PNG", optimize=True)
    else:
        im.save(buf, format="PNG", optimize=True)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def merge_anims(*anim_zips: dict) -> dict:
    merged = {}
    for az in anim_zips:
        if az and az.get("anims"):
            for k, v in az["anims"].items():
                if k not in merged:
                    merged[k] = v
    return merged


def gather_frame_parts(frame: dict, build_sources: list, skip_names: tuple = ("shadow", "fx_glow", "swap_")):
    elems = frame.get("elems", [])
    parts = []
    min_x, min_y = 1e9, 1e9
    max_x, max_y = -1e9, -1e9
    for el in reversed(elems):
        sh = el["sym"]
        fnum = el["frame"]
        matched_sym = None
        matched_atlases = None
        for bsrc in build_sources:
            bild = bsrc.get("bild")
            if bild and sh in bild["symbols"]:
                matched_sym = bild["symbols"][sh]
                matched_atlases = bsrc.get("atlases", [])
                break
        if not matched_sym:
            continue
        sname = matched_sym["name"].lower()
        if any(bad in sname for bad in skip_names):
            continue
        sfr = base.find_bild_frame(matched_sym["frames"], fnum)
        if not sfr or sfr["pw"] <= 1.0 or sfr["ph"] <= 1.0:
            continue
        aidx = sfr["atlas_idx"]
        if aidx >= len(matched_atlases) or matched_atlases[aidx] is None:
            continue
        atlas = matched_atlases[aidx]
        aw, ah = atlas.size
        cx0 = max(0, int(round(sfr["u0"] * aw)))
        cx1 = min(aw, int(round(sfr["u1"] * aw)))
        cy0 = max(0, int(round((1.0 - sfr["v1"]) * ah)))
        cy1 = min(ah, int(round((1.0 - sfr["v0"]) * ah)))
        if cx1 - cx0 < 2 or cy1 - cy0 < 2:
            continue
        ma, mb, mc, md, mtx, mty = el["mat"]
        x0 = sfr["px"] - sfr["pw"] * 0.5
        x1 = sfr["px"] + sfr["pw"] * 0.5
        y0 = sfr["py"] - sfr["ph"] * 0.5
        y1 = sfr["py"] + sfr["ph"] * 0.5
        for lx, ly in [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]:
            wx = ma * lx + mc * ly + mtx
            wy = mb * lx + md * ly + mty
            min_x = min(min_x, wx); max_x = max(max_x, wx)
            min_y = min(min_y, wy); max_y = max(max_y, wy)
        parts.append((atlas.crop((cx0, cy0, cx1, cy1)), (x0, y0, x1, y1), (ma, mb, mc, md, mtx, mty)))
    return parts, (min_x, min_y, max_x, max_y)


def render_parts_with_bbox(parts: list, bbox: tuple, out_size: int) -> Image.Image:
    import numpy as np
    min_x, min_y, max_x, max_y = bbox
    bw = max(1.0, max_x - min_x)
    bh = max(1.0, max_y - min_y)
    pad = 4
    scale = (out_size - pad * 2) / max(bw, bh)
    w_out = max(16, int(round(bw * scale)) + pad * 2)
    h_out = max(16, int(round(bh * scale)) + pad * 2)
    canvas = Image.new("RGBA", (out_size, out_size), (0, 0, 0, 0))
    ox = (out_size - w_out) * 0.5 + pad - min_x * scale
    # Anchor bottom of bbox consistently near bottom of canvas
    oy = (out_size - pad) - max_y * scale

    for crop_im, (x0, y0, x1, y1), (ma, mb, mc, md, mtx, mty) in parts:
        cw, ch = crop_im.size
        sx_scale = (x1 - x0) / float(cw)
        sy_scale = (y1 - y0) / float(ch)
        A = np.array([
            [scale * ma * sx_scale, scale * mc * sy_scale, scale * (ma * x0 + mc * y0 + mtx) + ox],
            [scale * mb * sx_scale, scale * md * sy_scale, scale * (mb * x0 + md * y0 + mty) + oy],
            [0.0, 0.0, 1.0],
        ], dtype=np.float64)
        det = A[0, 0] * A[1, 1] - A[0, 1] * A[1, 0]
        if abs(det) < 1e-6:
            continue
        invA = np.linalg.inv(A)
        coeffs = (invA[0, 0], invA[0, 1], invA[0, 2], invA[1, 0], invA[1, 1], invA[1, 2])
        warped = crop_im.transform((out_size, out_size), Image.Transform.AFFINE, coeffs, resample=Image.Resampling.BILINEAR)
        canvas = Image.alpha_composite(canvas, warped)
    return canvas


def composite_strip(clip: dict, build_sources: list, cell_size: int = 96, num_frames: int = 4, overlay_clip: tuple | None = None, skip_names: tuple = ("shadow", "fx_glow", "swap_")) -> Image.Image | None:
    if not clip or not clip.get("frames"):
        return None
    frames = clip["frames"]
    n_src = len(frames)
    indices = [min(n_src - 1, int(round(i * (n_src - 1) / max(1, num_frames - 1)))) if num_frames > 1 and n_src >= num_frames else (i % n_src) for i in range(num_frames)]
    if n_src > num_frames:
        # Evenly sample across loop without duplicating start==end
        indices = [int((i * n_src) / num_frames) % n_src for i in range(num_frames)]

    all_frame_parts = []
    umin_x, umin_y = 1e9, 1e9
    umax_x, umax_y = -1e9, -1e9

    ov_clip, ov_bsrcs, ov_y_off, ov_scale = overlay_clip if overlay_clip else (None, None, 0.0, 1.0)

    for slot_i, idx in enumerate(indices):
        parts, (x0, y0, x1, y1) = gather_frame_parts(frames[idx], build_sources, skip_names=skip_names)
        if ov_clip and ov_clip.get("frames"):
            ov_n = len(ov_clip["frames"])
            ov_idx = int((slot_i * ov_n) / num_frames) % ov_n
            ov_f = ov_clip["frames"][ov_idx]
            ov_parts, _ = gather_frame_parts(ov_f, ov_bsrcs, skip_names=("dropshadow",))
            for crop_im, (lx0, ly0, lx1, ly1), (ma, mb, mc, md, mtx, mty) in ov_parts:
                s_ma, s_mb, s_mc, s_md = ma * ov_scale, mb * ov_scale, mc * ov_scale, md * ov_scale
                s_tx, s_ty = mtx * ov_scale, mty * ov_scale + ov_y_off
                for lx, ly in [(lx0, ly0), (lx1, ly0), (lx1, ly1), (lx0, ly1)]:
                    wx = s_ma * lx + s_mc * ly + s_tx
                    wy = s_mb * lx + s_md * ly + s_ty
                    x0 = min(x0, wx); x1 = max(x1, wx)
                    y0 = min(y0, wy); y1 = max(y1, wy)
                parts.append((crop_im, (lx0, ly0, lx1, ly1), (s_ma, s_mb, s_mc, s_md, s_tx, s_ty)))
        if parts:
            umin_x = min(umin_x, x0); umin_y = min(umin_y, y0)
            umax_x = max(umax_x, x1); umax_y = max(umax_y, y1)
        all_frame_parts.append(parts)

    if umax_x <= umin_x or umax_y <= umin_y:
        return None

    strip = Image.new("RGBA", (cell_size * num_frames, cell_size), (0, 0, 0, 0))
    ubbox = (umin_x, umin_y, umax_x, umax_y)
    for i, parts in enumerate(all_frame_parts):
        if not parts:
            continue
        cell = render_parts_with_bbox(parts, ubbox, cell_size)
        strip.paste(cell, (i * cell_size, 0))
    return strip


def main() -> None:
    dst_root = base.DST_ROOT_DEFAULT
    anim_dir = dst_root / "data" / "anim"
    dyn_zip_path = dst_root / "data" / "databundles" / "anim_dynamic.zip"
    import zipfile as _zf
    dyn_zf = _zf.ZipFile(dyn_zip_path) if dyn_zip_path.exists() else None
    version = (dst_root / "version.txt").read_text(encoding="utf-8").strip()

    zip_cache = {}
    def get_zip(zname: str) -> dict:
        if zname not in zip_cache:
            res = base.load_anim_zip(anim_dir, zname)
            if not res and dyn_zf is not None:
                dkey = f"anim/dynamic/{zname}"
                if dkey in dyn_zf.namelist():
                    out = {"bild": None, "anims": None, "atlases": []}
                    with _zf.ZipFile(io.BytesIO(dyn_zf.read(dkey))) as nz:
                        nl = set(nz.namelist())
                        if "build.bin" in nl:
                            out["bild"] = base.parse_bild_v6(nz.read("build.bin"))
                            for aname in out["bild"].get("atlases", []):
                                out["atlases"].append(base.decode_ktex(nz.read(aname), flip_y=True) if aname in nl else None)
                        if "anim.bin" in nl:
                            out["anims"] = base.parse_anim_v4(nz.read("anim.bin"))
                    res = out
            zip_cache[zname] = res
        return zip_cache[zname]

    player_anims = merge_anims(
        get_zip("player_basic.zip"),
        get_zip("player_attacks.zip"),
        get_zip("player_actions.zip"),
        get_zip("player_idles.zip"),
    )
    abigail_anims = merge_anims(get_zip("ghost_abigail.zip"), get_zip("ghost_abigail_commands.zip"))
    ghost_anims = merge_anims(get_zip("player_ghost_withhat.zip"), get_zip("ghost_build.zip"))
    deerclops_anims = merge_anims(get_zip("deerclops_basic.zip"), get_zip("deerclops_actions.zip"), get_zip("deerclops_mutated_actions.zip"))
    bearger_anims = merge_anims(get_zip("bearger_basic.zip"), get_zip("bearger_actions.zip"))
    dragonfly_anims = merge_anims(get_zip("dragonfly_basic.zip"), get_zip("dragonfly_actions.zip"))
    moose_anims = merge_anims(get_zip("goosemoose_basic.zip"), get_zip("goosemoose_actions.zip"))
    stalker_anims = merge_anims(get_zip("stalker_atrium.zip"), get_zip("stalker_basic.zip"), get_zip("stalker_action.zip"))
    alter_anims = merge_anims(get_zip("alterguardian_phase3.zip"))
    spider_anims = merge_anims(get_zip("ds_spider_basic.zip"))
    hound_anims = merge_anims(get_zip("hound_basic.zip"))
    beefalo_anims = merge_anims(get_zip("beefalo_basic.zip"), get_zip("beefalo_actions.zip"), get_zip("beefalo_actions_domestic.zip"))
    pig_anims = merge_anims(get_zip("ds_pig_basic.zip"), get_zip("ds_pig_actions.zip"))
    werepig_anims = merge_anims(get_zip("werepig_basic.zip"), get_zip("ds_pig_basic.zip"))
    chester_anims = merge_anims(get_zip("chester.zip"))
    tallbird_anims = merge_anims(get_zip("ds_tallbird_basic.zip"))
    koalefant_anims = merge_anims(get_zip("koalefant_basic.zip"), get_zip("koalefant_actions.zip"))
    krampus_anims = merge_anims(get_zip("krampus_basic.zip"))
    walrus_anims = merge_anims(get_zip("walrus_basic.zip"), get_zip("walrus_actions.zip"), get_zip("walrus_attacks.zip"))
    werebeaver_anims = merge_anims(get_zip("werebeaver_basic.zip"))
    knight_anims = merge_anims(get_zip("knight.zip"))
    frog_anims = merge_anims(get_zip("frog.zip"))
    tentacle_anims = merge_anims(get_zip("tentacle.zip"))
    beequeen_anims = merge_anims(get_zip("bee_queen_basic.zip"), get_zip("bee_queen_actions.zip"))
    klaus_anims = merge_anims(get_zip("klaus_basic.zip"), get_zip("klaus_actions.zip"))
    antlion_anims = merge_anims(get_zip("antlion_basic.zip"), get_zip("antlion_action.zip"))
    toadstool_anims = merge_anims(get_zip("toadstool_basic.zip"), get_zip("toadstool_actions.zip"))
    malbatross_anims = merge_anims(get_zip("malbatross_basic.zip"), get_zip("malbatross_actions.zip"))
    glommer_anims = merge_anims(get_zip("glommer.zip"))
    merm_anims = merge_anims(get_zip("ds_pig_basic.zip"), get_zip("ds_pig_actions.zip"), get_zip("merm_actions.zip"))

    # Load existing single-frame bundle so we preserve every static fallback
    existing_path = DATA_OUT / "dst_kanim_sprites_extracted.txt"
    existing_doc = json.loads(existing_path.read_text(encoding="utf-8")) if existing_path.exists() else {"sprites": {}}
    sprites = dict(existing_doc.get("sprites", {}))
    clips_out = {}

    def add_clip(entity: str, state: str, bfiles: list, anim_dict: dict | None, prefs: list, cell_sz: int = 96, nframes: int = 4, fps: float = 8.0, overlay=None, update_static: bool = False, skip_names: tuple = ("shadow", "fx_glow", "swap_")):
        bsrcs = [get_zip(bf) for bf in bfiles if get_zip(bf)]
        ad = anim_dict
        if not ad:
            merged = {}
            for bs in bsrcs:
                if bs.get("anims"):
                    merged.update(bs["anims"])
            ad = merged
        clip = base.pick_clip(ad, prefs)
        strip = composite_strip(clip, bsrcs, cell_size=cell_sz, num_frames=nframes, overlay_clip=overlay, skip_names=skip_names)
        if strip is None:
            print(f"  [WARN] {entity}__{state}: failed")
            return
        ckey = f"{entity}__{state}"
        base.save_png(strip, FILES_OUT / "kanim_sprites" / f"{ckey}_strip.png")
        clips_out[ckey] = {
            "entity": entity,
            "state": state,
            "src_clip": clip["name"] if clip else "",
            "frames": nframes,
            "fps": fps,
            "cell_w": cell_sz,
            "cell_h": cell_sz,
            "w": strip.width,
            "h": strip.height,
            "png_b64": png_b64_compact(strip, 128),
        }
        if update_static or entity not in sprites:
            first_cell = strip.crop((0, 0, cell_sz, cell_sz))
            base.save_png(first_cell, FILES_OUT / "kanim_sprites" / f"{entity}.png")
            sprites[entity] = {
                "w": cell_sz,
                "h": cell_sz,
                "clip": clip["name"] if clip else state,
                "png_b64": png_b64_compact(first_cell, 128),
            }
        print(f"  [OK] {ckey}: {strip.width}x{strip.height} ({nframes}f @ {fps}fps) <- {clip['name'] if clip else '?'}")

    # 1. 12 Playable Characters (idle / run / atk) + Woodie Werebeaver form
    for ch in ["wilson", "willow", "wolfgang", "wendy", "wathgrithr", "wx78", "woodie", "waxwell", "wickerbottom", "webber", "winona", "wes"]:
        add_clip(ch, "idle", [f"{ch}.zip"], player_anims, ["idle_loop", "idle"], 96, 4, 6.5, update_static=True)
        add_clip(ch, "run", [f"{ch}.zip"], player_anims, ["run_loop", "walk_loop"], 96, 4, 10.0)
        add_clip(ch, "atk", [f"{ch}.zip"], player_anims, ["atk", "punch", "chop_loop"], 96, 4, 11.0)
    add_clip("werebeaver", "idle", ["werebeaver_build.zip"], werebeaver_anims, ["idle_loop", "idle"], 100, 4, 7.0, update_static=True)
    add_clip("werebeaver", "run", ["werebeaver_build.zip"], werebeaver_anims, ["run_loop", "walk_loop"], 100, 4, 10.0)
    add_clip("werebeaver", "atk", ["werebeaver_build.zip"], werebeaver_anims, ["atk", "gnaw_loop", "run_loop"], 100, 4, 11.0)

    # 2. Authentic Abigail (ghost_abigail_build + ghost_abigail) & Player Ghost
    add_clip("abigail", "idle", ["ghost_abigail_build.zip", "ghost_abigail.zip"], abigail_anims, ["idle", "appear"], 96, 4, 7.0, update_static=True)
    add_clip("ghost", "idle", ["ghost_wilson_build.zip", "ghost_build.zip"], ghost_anims, ["idle", "appear"], 96, 4, 7.0, update_static=True)

    # 3. Authentic Composite Campfire (stone/wood ring from campfire.zip + roaring flames from campfire_fire.zip!)
    cf_fire_zip = get_zip("campfire_fire.zip")
    cf_fire_clip = base.pick_clip(cf_fire_zip.get("anims", {}), ["level3", "level4", "level2"])
    add_clip(
        "campfire", "idle", ["campfire.zip"], None, ["idle", "full"],
        96, 4, 9.5,
        overlay=(cf_fire_clip, [cf_fire_zip], -24.0, 0.85),
        update_static=True,
    )
    add_clip("cookpot", "idle", ["cook_pot.zip"], None, ["cooking_loop", "idle_empty", "idle"], 96, 4, 6.0)
    add_clip("researchlab2", "idle", ["researchlab2.zip"], None, ["proximity_loop", "idle"], 112, 4, 7.5, update_static=True)
    add_clip("meatrack", "idle", ["meat_rack.zip"], None, ["drying_loop", "idle_empty", "idle"], 104, 4, 5.5, update_static=True)
    add_clip("icebox", "idle", ["ice_box.zip"], None, ["closed", "idle"], 96, 4, 5.0, update_static=True)
    add_clip("pigking", "idle", ["pig_king.zip"], None, ["idle", "happy", "cointoss"], 128, 4, 6.5, update_static=True)
    add_clip("spiderden", "idle", ["spider_cocoon.zip"], None, ["cocoon_large", "cocoon_medium", "cocoon_small", "idle"], 112, 4, 5.5, update_static=True)
    add_clip("researchlab4", "idle", ["researchlab4.zip"], None, ["proximity_loop", "idle"], 108, 4, 7.0, update_static=True)
    add_clip("researchlab3", "idle", ["researchlab3.zip"], None, ["proximity_loop", "idle"], 112, 4, 7.5, update_static=True)
    add_clip("beebox", "idle", ["bee_box.zip"], None, ["bees_loop", "honey2", "idle"], 104, 4, 6.5, update_static=True)
    add_clip("birdcage", "idle", ["bird_cage.zip", "crow_build.zip"], None, ["idle_bird", "peck", "idle_empty"], 108, 4, 6.0, update_static=True)
    add_clip("tent", "idle", ["tent.zip"], None, ["sleep_loop", "idle"], 112, 4, 5.5, update_static=True)
    add_clip("resurrectionstone", "idle", ["resurrection_stone.zip"], None, ["idle_activate", "idle_off"], 112, 4, 6.0, update_static=True)
    add_clip("beehive", "idle", ["beehive.zip"], None, ["cocoon_small", "idle"], 96, 4, 5.0, update_static=True)
    add_clip("chester", "idle", ["chester_build.zip", "chester.zip"], chester_anims, ["idle_loop", "idle_loop_open", "closed"], 88, 4, 6.5, update_static=True)
    add_clip("chester", "run", ["chester_build.zip", "chester.zip"], chester_anims, ["open", "idle_loop_open", "idle_loop"], 88, 4, 9.5)
    add_clip("firesuppressor", "idle", ["firefighter.zip"], None, ["idle_on_loop", "idle_off", "turn_on"], 108, 4, 7.5, update_static=True)
    add_clip("eyeturret", "idle", ["eyeball_turret.zip"], None, ["idle_loop", "idle"], 112, 4, 6.5, update_static=True)
    add_clip("eyeturret", "atk", ["eyeball_turret.zip"], None, ["atk", "idle_loop"], 112, 4, 10.0)
    add_clip("pighouse", "idle", ["pig_house.zip"], None, ["lit", "idle"], 116, 4, 5.0, update_static=True)
    add_clip("mermhouse", "idle", ["merm_house.zip"], None, ["idle"], 112, 4, 5.0, update_static=True)
    add_clip("saltbox", "idle", ["saltbox.zip"], None, ["closed", "open"], 100, 4, 5.0, update_static=True)
    add_clip("statueglommer", "idle", ["glommer_statue.zip"], None, ["full", "med"], 112, 4, 5.0, update_static=True)
    add_clip("glommer", "idle", ["glommer.zip"], glommer_anims, ["idle_loop", "walk_loop"], 92, 4, 7.5, update_static=True)
    add_clip("glommer", "run", ["glommer.zip"], glommer_anims, ["walk_loop", "idle_loop"], 92, 4, 9.0)

    # 4. Swaying World Foliage
    add_clip("evergreen", "idle", ["evergreen_new.zip"], get_zip("evergreen_tall_old.zip").get("anims"), ["sway1_loop_tall", "idle_tall"], 112, 4, 4.5)
    add_clip("berrybush", "idle", ["berrybush.zip"], None, ["idle", "berries"], 96, 4, 4.5)
    add_clip("grass_tuft", "idle", ["grass1.zip", "grass.zip"], None, ["idle", "sway"], 80, 4, 5.0)
    add_clip("sapling", "idle", ["sapling.zip"], None, ["sway", "idle"], 80, 4, 5.0)

    # 5. Creatures & Giant/Endgame Bosses (idle / walk / atk)
    creatures_spec = [
        ("spider", ["spider_build.zip"], spider_anims, 88),
        ("hound", ["hound_build.zip", "hound.zip"], hound_anims, 96),
        ("beefalo", ["beefalo_build.zip"], beefalo_anims, 112),
        ("pigman", ["pig_build.zip"], pig_anims, 96),
        ("werepig", ["werepig_build.zip", "pig_build.zip"], werepig_anims, 104),
        ("tallbird", ["ds_tallbird_basic.zip"], tallbird_anims, 108),
        ("koalefant", ["koalefant_summer_build.zip"], koalefant_anims, 116),
        ("walrus", ["walrus_build.zip"], walrus_anims, 104),
        ("krampus", ["krampus_build.zip"], krampus_anims, 104),
        ("frog", ["frog.zip"], frog_anims, 84),
        ("knight", ["knight_build.zip"], knight_anims, 104),
        ("tentacle", ["tentacle.zip"], tentacle_anims, 112),
        ("merm", ["merm_build.zip"], merm_anims, 96),
        ("beequeen", ["bee_queen_build.zip"], beequeen_anims, 128),
        ("klaus", ["klaus_build.zip"], klaus_anims, 128),
        ("antlion", ["antlion_build.zip"], antlion_anims, 124),
        ("toadstool", ["toadstool_build.zip"], toadstool_anims, 128),
        ("malbatross", ["malbatross_build.zip"], malbatross_anims, 128),
        ("crawlinghorror", ["shadow_insanity1_basic.zip"], None, 96),
        ("terrorbeak", ["shadow_insanity2_basic.zip"], None, 96),
        ("deerclops", ["deerclops_build.zip"], deerclops_anims, 128),
        ("mutated_deerclops", ["deerclops_mutated.zip", "deerclops_build.zip"], deerclops_anims, 128),
        ("bearger", ["bearger_build.zip"], bearger_anims, 128),
        ("dragonfly", ["dragonfly_build.zip"], dragonfly_anims, 128),
        ("moose", ["goosemoose_build.zip"], moose_anims, 128),
        ("fuelweaver", ["stalker_atrium_build.zip"], stalker_anims, 128),
        ("celestial_champion", ["alterguardian_phase3.zip"], alter_anims, 128),
    ]
    for ckey, bfiles, canims, csz in creatures_spec:
        sk = ("dropshadow", "fx_glow", "swap_") if ckey in ("crawlinghorror", "terrorbeak") else ("shadow", "fx_glow", "swap_")
        add_clip(ckey, "idle", bfiles, canims, ["idle_loop", "idle"], csz, 4, 6.5, skip_names=sk, update_static=(ckey in ("crawlinghorror", "terrorbeak")))
        add_clip(ckey, "run", bfiles, canims, ["walk_loop", "run_loop", "walk", "lookaround", "idle_loop", "idle"], csz, 4, 8.5, skip_names=sk)
        add_clip(ckey, "atk", bfiles, canims, ["atk", "attack", "stab", "attack_doubleclaw", "attack_basic", "gore", "pound", "swipe", "taunt", "walk_loop", "idle"], csz, 4, 10.0, skip_names=sk)

    out_bundle = {
        "source_version": version,
        "sprite_count": len(sprites),
        "clip_count": len(clips_out),
        "sprites": sprites,
        "clips": clips_out,
    }
    existing_path.write_text(json.dumps(out_bundle, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"\nSaved {len(sprites)} static sprites + {len(clips_out)} animated 4-frame KAnim clips -> {existing_path} ({existing_path.stat().st_size:,} bytes)")

    # Also merge additional v1.7.0 inventory/crafting icons from images.zip into dst_textures_extracted.txt
    tex_path = DATA_OUT / "dst_textures_extracted.txt"
    if tex_path.exists():
        import zipfile, xml.etree.ElementTree as ET
        tex_doc = json.loads(tex_path.read_text(encoding="utf-8"))
        portraits = tex_doc.setdefault("portraits", {})
        for stale_p in ("wortox", "wormwood", "wanda"):
            portraits.pop(stale_p, None)
        bp_dir = dst_root / "data" / "bigportraits"
        bp_zf = zipfile.ZipFile(dst_root / "data" / "databundles" / "bigportraits.zip") if (dst_root / "data" / "databundles" / "bigportraits.zip").exists() else None
        added_bp = 0
        for pc in ["woodie", "waxwell", "wickerbottom", "webber", "winona", "wes"]:
            if pc in portraits:
                continue
            raw_bp = None
            if (bp_dir / f"{pc}.tex").exists():
                raw_bp = (bp_dir / f"{pc}.tex").read_bytes()
            elif (bp_dir / f"{pc}_none.tex").exists():
                raw_bp = (bp_dir / f"{pc}_none.tex").read_bytes()
            elif bp_zf is not None:
                for cand_n in (f"bigportraits/{pc}.tex", f"bigportraits/{pc}_none.tex"):
                    if cand_n in bp_zf.namelist():
                        raw_bp = bp_zf.read(cand_n)
                        break
            if raw_bp is None:
                # Fallback: render crisp portrait from KAnim idle frame 0
                if pc in sprites:
                    portraits[pc] = dict(sprites[pc])
                    added_bp += 1
                continue
            im = base.decode_ktex(raw_bp, flip_y=True)
            bbox = im.getbbox()
            if bbox:
                im = im.crop(bbox)
            im.thumbnail((96, 96), Image.Resampling.LANCZOS)
            base.save_png(im, FILES_OUT / "portraits" / f"{pc}.png")
            portraits[pc] = {"w": im.width, "h": im.height, "png_b64": base.pil_to_png_b64(im)}
            added_bp += 1

        icons = tex_doc.setdefault("icons", {})
        extra_icons = {
            "researchlab2": ["researchlab2.tex"],
            "meatrack": ["meatrack.tex"],
            "icebox": ["icebox.tex"],
            "heatrock": ["heat_rock3.tex", "heat_rock.tex", "heat_rock4.tex"],
            "hambat": ["hambat.tex"],
            "meat_dried": ["meat_dried.tex"],
            "monstermeat_dried": ["monstermeat_dried.tex"],
            "beefalohat": ["beefalohat.tex"],
            "minerhat": ["minerhat.tex"],
            "silk": ["silk.tex"],
            "beefalowool": ["beefalowool.tex"],
            "trinket_4": ["trinket_4.tex"],
            "researchlab3": ["researchlab3.tex"],
            "researchlab4": ["researchlab4.tex"],
            "beebox": ["beebox.tex"],
            "birdcage": ["birdcage.tex"],
            "tent": ["tent.tex"],
            "cane": ["cane.tex"],
            "icestaff": ["icestaff.tex"],
            "firestaff": ["firestaff.tex"],
            "goldenaxe": ["goldenaxe.tex"],
            "goldenpickaxe": ["goldenpickaxe.tex"],
            "oceanfishingrod": ["oceanfishingrod.tex"],
            "honeycomb": ["honeycomb.tex"],
            "tallbirdegg": ["tallbirdegg.tex"],
            "krampus_sack": ["krampus_sack.tex"],
            "bluegem": ["bluegem.tex"],
            "redgem": ["redgem.tex"],
            "purplegem": ["purplegem.tex"],
            "eyebrellahat": ["eyebrellahat.tex"],
            "walrushat": ["walrushat.tex"],
            "chester_eyebone": ["chester_eyebone.tex", "chester_eyebone_closed.tex"],
            "firesuppressor": ["firesuppressor.tex"],
            "eyeturret": ["eyeturret_item.tex"],
            "pighouse": ["pighouse.tex"],
            "panflute": ["panflute.tex"],
            "amulet": ["amulet.tex"],
            "gears": ["gears.tex"],
            "froglegs": ["froglegs.tex"],
            "wortox_soul": ["skull_wortox.tex"],
            "pocketwatch_heal": ["pocketwatch_heal.tex"],
            "book_tentacles": ["book_tentacles.tex"],
            "livinglog": ["livinglog.tex"],
            "saltbox": ["saltbox.tex"],
            "saltrock": ["saltrock.tex"],
            "hivehat": ["hivehat.tex"],
            "royal_jelly": ["royal_jelly.tex"],
            "jellybean": ["jellybean.tex"],
            "deserthat": ["deserthat.tex"],
            "townportaltalisman": ["townportaltalisman.tex"],
            "glommerflower": ["glommerflower.tex"],
            "glommerwings": ["glommerwings.tex"],
            "orangestaff": ["orangestaff.tex"],
            "yellowamulet": ["yellowamulet.tex"],
            "mermhat": ["mermhat.tex"],
        }
        added_ic = 0
        with zipfile.ZipFile(dst_root / "data" / "databundles" / "images.zip") as iz:
            for idx in ("1", "2", "3", ""):
                xname = f"images/inventoryimages{idx}.xml"
                tname = f"images/inventoryimages{idx}.tex"
                if xname not in iz.namelist():
                    continue
                tex_bytes = iz.read(tname) if tname in iz.namelist() else None
                if tex_bytes is None:
                    continue
                root_el = ET.fromstring(iz.read(xname))
                found_map = {}
                for el in root_el.findall(".//Element"):
                    ename = el.attrib.get("name", "")
                    for ik, cands in extra_icons.items():
                        if ik not in icons and ename in cands and ik not in found_map:
                            found_map[ik] = el.attrib
                if found_map:
                    atlas_im = base.decode_ktex(tex_bytes, flip_y=True)
                    aw, ah = atlas_im.size
                    for ik, attr in found_map.items():
                        u1, u2 = float(attr["u1"]), float(attr["u2"])
                        v1, v2 = float(attr["v1"]), float(attr["v2"])
                        cx0, cx1 = int(round(u1 * aw)), int(round(u2 * aw))
                        cy0, cy1 = int(round((1.0 - v2) * ah)), int(round((1.0 - v1) * ah))
                        ic_im = atlas_im.crop((cx0, cy0, cx1, cy1)).resize((48, 48), Image.Resampling.LANCZOS)
                        base.save_png(ic_im, FILES_OUT / "icons" / f"{ik}.png")
                        icons[ik] = {"size": 48, "atlas": f"inventoryimages{idx}", "png_b64": base.pil_to_png_b64(ic_im)}
                        added_ic += 1
        if added_ic > 0 or added_bp > 0:
            tex_path.write_text(json.dumps(tex_doc, ensure_ascii=False), encoding="utf-8")
            print(f"Merged +{added_bp} portraits (total={len(portraits)}) and +{added_ic} icons (total={len(icons)}) -> {tex_path}")


if __name__ == "__main__":
    main()
