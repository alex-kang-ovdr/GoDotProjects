#!/usr/bin/env python3
"""
Import & bake the two user-provided concept packs into Forge-GameDev-Rai-art:
  1. Bulkhead_12Tier_Data_and_Sprites_v1_20261128.zip
     - Bakes 12 bulkhead tiers (BH_01..BH_12) into Godot tile-aligned 256x96 seg + 128x128 hub
       albedo & Scharr tangent-space normal maps inside assets/bulkhead_sprites/bulkheads/
     - Appends BH_01..BH_12 into assets/bulkhead_sprites/manifest.json (total 22 bulkheads + 10 doors)
     - Exports 6-piece autotile thumbnails + bulkhead_tiers.json into assets/bulkhead_12tier/
  2. ShipParts_AC_Full_v1.zip
     - Extracts Style A (Industrial Metal) & Style C (Crisp Stylized) 2048x2048 color + normal_gl atlases
       encoded as crisp WebP inside assets/ship_parts_ac/
     - Saves atlas_layout.json and kind_to_ac.json (55/55 exact mapping to PartCatalog kinds)
"""

import io
import json
import re
import zipfile
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ZDIR = Path(r"C:\Users\taru0\.gemini\antigravity\brain\d187cf6f-bba1-45b3-b813-69c7ddbdde4b\scratch\gdrive-concepts")
ZIP_BH12 = ZDIR / "concept1.zip"
ZIP_AC = ZDIR / "concept2.zip"
ZIP_AC_DESTROYED = ZDIR / "concept3_destroyed.zip"

BH_SPRITES_DIR = ROOT / "assets" / "bulkhead_sprites"
BH_BULKHEADS_DIR = BH_SPRITES_DIR / "bulkheads"
BH_MANIFEST_PATH = BH_SPRITES_DIR / "manifest.json"
BH12_OUT_DIR = ROOT / "assets" / "bulkhead_12tier"
AC_OUT_DIR = ROOT / "assets" / "ship_parts_ac"


def generate_normal_map(rgba_img: Image.Image, strength: float = 2.6) -> Image.Image:
    """Compute Scharr tangent-space normal map (OpenGL +Y) preserving sprite alpha."""
    arr = np.asarray(rgba_img.convert("RGBA"), dtype=np.float32) / 255.0
    rgb = arr[..., :3]
    alpha = arr[..., 3]
    lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
    # Weight height by alpha so transparent edge doesn't create harsh false bevel spikes
    h = lum * np.clip(alpha * 1.15, 0.0, 1.0)
    hp = np.pad(h, 1, mode="edge")
    # Scharr 3x3 gradient
    gx = (
        3.0 * hp[:-2, 2:] + 10.0 * hp[1:-1, 2:] + 3.0 * hp[2:, 2:]
        - 3.0 * hp[:-2, :-2] - 10.0 * hp[1:-1, :-2] - 3.0 * hp[2:, :-2]
    ) / 32.0
    gy = (
        3.0 * hp[2:, :-2] + 10.0 * hp[2:, 1:-1] + 3.0 * hp[2:, 2:]
        - 3.0 * hp[:-2, :-2] - 10.0 * hp[:-2, 1:-1] - 3.0 * hp[:-2, 2:]
    ) / 32.0

    nx = -gx * strength
    ny = -gy * strength
    nz = np.ones_like(nx)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    nx /= norm
    ny /= norm
    nz /= norm

    out = np.zeros_like(arr)
    out[..., 0] = np.clip(nx * 0.5 + 0.5, 0.0, 1.0)
    out[..., 1] = np.clip(ny * 0.5 + 0.5, 0.0, 1.0)
    out[..., 2] = np.clip(nz * 0.5 + 0.5, 0.0, 1.0)
    out[..., 3] = alpha
    return Image.fromarray(np.round(out * 255.0).astype(np.uint8), mode="RGBA")


def crop_alpha_tight(im: Image.Image, alpha_thresh: int = 16) -> Image.Image:
    arr = np.asarray(im.convert("RGBA"))
    mask = arr[..., 3] > alpha_thresh
    if not mask.any():
        return im.convert("RGBA")
    ys, xs = np.where(mask)
    return im.convert("RGBA").crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))


def fit_center(im: Image.Image, tw: int, th: int, pad: int = 4) -> Image.Image:
    im = im.convert("RGBA")
    scale = min((tw - pad * 2) / max(1, im.width), (th - pad * 2) / max(1, im.height))
    nw = max(1, int(round(im.width * scale)))
    nh = max(1, int(round(im.height * scale)))
    resized = im.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    canvas.alpha_composite(resized, ((tw - nw) // 2, (th - nh) // 2))
    return canvas


def import_bulkhead_12tier() -> int:
    BH_BULKHEADS_DIR.mkdir(parents=True, exist_ok=True)
    BH12_OUT_DIR.mkdir(parents=True, exist_ok=True)
    tiles_dir = BH12_OUT_DIR / "tiles"
    tiles_dir.mkdir(parents=True, exist_ok=True)

    manifest = json.loads(BH_MANIFEST_PATH.read_text(encoding="utf-8"))
    # Remove any previous BH_ entries to keep idempotent
    base_bhs = [b for b in manifest.get("bulkheads", []) if not str(b.get("id", "")).startswith("BH_")]

    with zipfile.ZipFile(ZIP_BH12, "r") as z:
        tiers_doc = json.loads(z.read("Bulkhead_12Tier_v1/data/bulkhead_tiers.json").decode("utf-8"))
        (BH12_OUT_DIR / "bulkhead_tiers.json").write_text(
            json.dumps(tiers_doc, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        tiers = tiers_doc["tiers"]
        tile_names = ["straight_ns", "corner_ne", "tee_nes", "cross_nesw", "end_n", "isolated"]
        new_bhs = []

        for t in tiers:
            bid = t["id"]  # BH_01 .. BH_12
            # 1) Segment sprite: rotate straight_ns 90 deg -> horizontal 256x96
            raw_straight = Image.open(
                io.BytesIO(z.read(f"Bulkhead_12Tier_v1/textures/sprites/{bid}/{bid}_straight_ns.png"))
            ).convert("RGBA")
            horiz = raw_straight.rotate(90, expand=True)
            tight_seg = crop_alpha_tight(horiz)
            # Stretch full width (256px) so adjacent tile edges connect seamlessly in 42px build grid
            seg_h = min(90, max(54, int(round(tight_seg.height * (256.0 / max(1, tight_seg.width))))))
            seg_resized = tight_seg.resize((256, seg_h), Image.Resampling.LANCZOS)
            seg_canvas = Image.new("RGBA", (256, 96), (0, 0, 0, 0))
            seg_canvas.alpha_composite(seg_resized, (0, (96 - seg_h) // 2))
            seg_norm = generate_normal_map(seg_canvas, strength=2.8)

            seg_path = BH_BULKHEADS_DIR / f"{bid}_seg.png"
            seg_n_path = BH_BULKHEADS_DIR / f"{bid}_seg_n.png"
            seg_canvas.save(seg_path)
            seg_norm.save(seg_n_path)

            # 2) Hub sprite: use isolated.png square corner/junction pillar (tight crop -> 128x128)
            raw_iso = Image.open(
                io.BytesIO(z.read(f"Bulkhead_12Tier_v1/textures/sprites/{bid}/{bid}_isolated.png"))
            ).convert("RGBA")
            hub_tight = crop_alpha_tight(raw_iso)
            hub_canvas = fit_center(hub_tight, 128, 128, pad=4)
            hub_norm = generate_normal_map(hub_canvas, strength=2.8)

            hub_path = BH_BULKHEADS_DIR / f"{bid}_hub.png"
            hub_n_path = BH_BULKHEADS_DIR / f"{bid}_hub_n.png"
            hub_canvas.save(hub_path)
            hub_norm.save(hub_n_path)

            # 3) Save 6 autotile shapes (128x128 WebP) for offline catalog 6-shape inspector
            for tn in tile_names:
                raw_t = Image.open(
                    io.BytesIO(z.read(f"Bulkhead_12Tier_v1/textures/sprites/{bid}/{bid}_{tn}.png"))
                ).convert("RGBA")
                t_128 = raw_t.resize((128, 128), Image.Resampling.LANCZOS)
                t_128.save(tiles_dir / f"{bid}_{tn}.webp", format="WEBP", quality=88, method=4)

            new_bhs.append({
                "id": bid,
                "name": f"T{t['tier']:02d} {t['name_ko']}",
                "tier": f"T{t['tier']:02d} {t['tech_band']}",
                "desc": f"{t['visual_description']} · {t['role']}",
                "pack": "bulkhead_12tier",
                "tier_num": int(t["tier"]),
                "seg_albedo": f"res://assets/bulkhead_sprites/bulkheads/{bid}_seg.png",
                "seg_normal": f"res://assets/bulkhead_sprites/bulkheads/{bid}_seg_n.png",
                "hub_albedo": f"res://assets/bulkhead_sprites/bulkheads/{bid}_hub.png",
                "hub_normal": f"res://assets/bulkhead_sprites/bulkheads/{bid}_hub_n.png",
            })

    manifest["bulkheads"] = base_bhs + new_bhs
    BH_MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return len(new_bhs)


def import_ship_parts_ac() -> int:
    AC_OUT_DIR.mkdir(parents=True, exist_ok=True)
    # Build exact 55/55 PartCatalog kind -> ShipParts_AC part_id map
    cat_gd = (ROOT / "scripts" / "part_catalog.gd").read_text(encoding="utf-8")
    by_label = {}
    for m in re.finditer(r'\{[^}]*"kind"\s*:\s*"([^"]+)"[^}]*"label"\s*:\s*"([^"]+)"[^}]*\}', cat_gd):
        by_label[m.group(2)] = m.group(1)

    with zipfile.ZipFile(ZIP_AC, "r") as z:
        parts_src = json.loads(z.read("ShipParts_AC_Full_v1/data/parts_source.json").decode("utf-8"))
        atlas_layout = json.loads(z.read("ShipParts_AC_Full_v1/manifest/atlas_layout.json").decode("utf-8"))

        kind_to_ac = {}
        for p in parts_src:
            pid = p["part_id"]
            lbl = p["display_name_ko"]
            if lbl in by_label:
                kind_to_ac[by_label[lbl]] = pid

        (AC_OUT_DIR / "kind_to_ac.json").write_text(
            json.dumps(kind_to_ac, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        (AC_OUT_DIR / "atlas_layout.json").write_text(
            json.dumps(atlas_layout, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        (AC_OUT_DIR / "parts_source.json").write_text(
            json.dumps(parts_src, ensure_ascii=False, indent=2), encoding="utf-8"
        )

        # Save optimized WebP atlases for both offline web catalog AND compact repo footprint
        # Also save lossless-ish high quality PNG or WebP (Godot 4.x supports WebP textures natively!)
        for style in ("A", "C"):
            for kind, q in (("color_00", 88), ("normal_gl_00", 92)):
                im = Image.open(
                    io.BytesIO(z.read(f"ShipParts_AC_Full_v1/atlases/{style}/{kind}.png"))
                ).convert("RGBA")
                out_name = f"{style}_{kind.replace('_00', '')}.webp"
                im.save(AC_OUT_DIR / out_name, format="WEBP", quality=q, method=4)

    return len(kind_to_ac)


def import_ship_parts_ac_destroyed() -> int:
    if not ZIP_AC_DESTROYED.exists():
        return 0
    AC_OUT_DIR.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(ZIP_AC_DESTROYED, "r") as z:
        dp_bytes = z.read("ShipParts_AC_Destroyed_v1/data/destruction_plan.json")
        dp = json.loads(dp_bytes.decode("utf-8"))
        (AC_OUT_DIR / "destruction_plan.json").write_text(
            json.dumps(dp, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        for style in ("A", "C"):
            for kind, q in (("color_00", 86), ("normal_gl_00", 90)):
                im = Image.open(
                    io.BytesIO(z.read(f"ShipParts_AC_Destroyed_v1/atlases/{style}/destroyed/{kind}.png"))
                ).convert("RGBA")
                out_name = f"{style}_destroyed_{kind.replace('_00', '')}.webp"
                im.save(AC_OUT_DIR / out_name, format="WEBP", quality=q, method=4)
    return len(dp.get("records", []))


def main() -> None:
    n_bh = import_bulkhead_12tier()
    n_ac = import_ship_parts_ac()
    n_dest = import_ship_parts_ac_destroyed()
    print(f"IMPORT_CONCEPT_PACKS_OK bulkhead_12tier={n_bh} ship_parts_ac_mapped={n_ac} destroyed_records={n_dest}")


if __name__ == "__main__":
    main()
