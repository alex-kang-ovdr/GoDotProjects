import json
import math
import os
from collections import deque
from PIL import Image, ImageFilter

BASE = r"D:\Github\GoDotProjects-worktrees\Forge-GameDev-Rai-art\forge\Templates\captain-forever\assets"
SRC_B = os.path.join(BASE, "art_concepts", "bulkheads")
SRC_D = os.path.join(BASE, "art_concepts", "doors")
OUT_DIR = os.path.join(BASE, "bulkhead_sprites")
os.makedirs(os.path.join(OUT_DIR, "bulkheads"), exist_ok=True)
os.makedirs(os.path.join(OUT_DIR, "doors"), exist_ok=True)

BULKHEAD_META = [
    ("B01", "B01_riveted_steel.jpg", "리벳 강철 플레이트", "Lv.1 기본", "웨더링 건메탈 + 3D 리벳 플랜지"),
    ("B02", "B02_corrugated_slate.jpg", "슬레이트 블루 주름철판", "Lv.2 보강", "청회색 골판 코어 + 가로 볼트띠"),
    ("B03", "B03_tungsten_gold.jpg", "텅스텐 골드 중장갑", "Lv.3 중장갑", "이중 건메탈 + 텅스텐 골드 볼트"),
    ("B04", "B04_hazard_stripe.jpg", "산업 안전 사선 경계", "위험구역", "주철 프레임 + 옐로우/블랙 경계선"),
    ("B05", "B05_thermal_ceramic.jpg", "방열 세라믹 방화벽", "방화/방열", "내열 세라믹 타일 + 코퍼 열팽창 조인트"),
    ("B06", "B06_biohazard_hermetic.jpg", "방독 기밀 컴포지트", "가스 차단", "올리브 티타늄 + 에메랄드 기밀 개스킷"),
    ("B07", "B07_conduit_power.jpg", "에너지 도관 내장 격벽", "배관 연동", "아노다이징 프레임 + 시안 플라즈마 도관"),
    ("B08", "B08_salvage_scrap.jpg", "스크랩 패치워크 고철", "스크랩/초기", "고철 철판 + 녹슨 구리 패치 + 아크 용접"),
    ("B09", "B09_cleanroom_medbay.jpg", "클린룸 의료 합금", "의무실/함교", "화이트 세라믹 패널 + 민트 LED 라인"),
    ("B10", "B10_crystal_weave.jpg", "크세노 크리스탈 방벽", "하이엔드", "옵시디언 합금 + 발광 빙청 크리스탈"),
]

DOOR_META = [
    ("D01", "D01_hydraulic_fire_door.jpg", "표준 유압 슬라이딩 방화문", "Lv.1 기본", "리벳 문틀 + 코랄레드 셔터 + 잠금 LED"),
    ("D02", "D02_reinforced_blast.jpg", "중장갑 더블락 방화문", "Lv.2 강화", "오렌지 톱니 셔터 + 가로 데드볼트 바"),
    ("D03", "D03_superalloy_vault.jpg", "초합금 금고형 볼트 도어", "Lv.3 최상급", "텅스텐 골드 문틀 + 육각 금고 기어"),
    ("D04", "D04_hermetic_airlock.jpg", "에어록 기밀 감압 해치", "기밀/에어록", "경계 사선 문틀 + 고무 씰 + 압력계"),
    ("D05", "D05_bio_quarantine.jpg", "바이오실 방역 격리문", "생화학 방역", "올리브 문틀·노즐 + 에메랄드 관측 슬릿"),
    ("D06", "D06_plasma_forcefield.jpg", "플라즈마 에너지 역장 게이트", "아군/역장", "구리 코일 이미터 + 시안 허니콤 역장"),
    ("D07", "D07_cargo_shutter.jpg", "산업용 주름철판 롤링 셔터", "화물/엔진", "청회색 골판 셔터 + 체인 기어박스"),
    ("D08", "D08_salvage_scrap_hatch.jpg", "스크랩 수동 레버 해치", "스크랩/초기", "녹슨 철판·구리 패치 + 톱니 레버"),
    ("D09", "D09_medbay_cleanroom.jpg", "클린룸 의료 자동 슬라이드", "의무실/코어", "화이트 세라믹 + 민트 유리 + 의료 십자"),
    ("D10", "D10_iris_chevron_gate.jpg", "톱니 아이리스 조리개 게이트", "코어 방어", "다중 쉐브론 블레이드 + 골드 락 링"),
]


def compute_fg_mask(im_rgb: Image.Image) -> Image.Image:
    """Detect solid sprite foreground against dark navy blueprint grid using adaptive bg color + morphological grid-line removal."""
    w, h = im_rgb.size
    px = im_rgb.load()
    # Sample background color from inner-margin border pixels (skipping 0..16 border frame)
    rs, gs, bs = [], [], []
    for x in range(30, w - 30, 8):
        for y in (18, 28, h - 19, h - 29):
            r, g, b = px[x, y]
            if r < 60 and g < 80 and b < 110:
                rs.append(r); gs.append(g); bs.append(b)
    bg_r = sorted(rs)[len(rs) // 2] if rs else 12
    bg_g = sorted(gs)[len(gs) // 2] if gs else 21
    bg_b = sorted(bs)[len(bs) // 2] if bs else 34

    def is_bg_or_grid(r: int, g: int, b: int) -> bool:
        dr = r - bg_r
        dg = g - bg_g
        db = b - bg_b
        if dr * dr + dg * dg + db * db <= 28 * 28:
            return True
        # Dark navy blueprint grid lines (slightly lighter blue-gray than bg, low red)
        if r < 50 and g < 72 and b < 104 and (b - r) >= 8:
            return True
        if r < 22 and g < 32 and b < 46:
            return True
        return False

    # Step 1: initial mask (255 = potential foreground, 0 = bg/grid)
    raw = Image.new("L", (w, h), 0)
    rpx = raw.load()
    # Zero out outer 14px margin so thin decorative outer frame lines are excluded
    margin = 14
    for y in range(margin, h - margin):
        for x in range(margin, w - margin):
            r, g, b = px[x, y]
            if not is_bg_or_grid(r, g, b):
                rpx[x, y] = 255

    # Step 2: Morphological close (fills dark recessed seams inside sprites) then open (kills 1-3px grid lines!)
    # First kill 1-3px thin grid lines with MinFilter(5) -> MaxFilter(5)
    opened = raw.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))
    # Then close internal dark seams/gaps inside metal plates: MaxFilter(9) -> MinFilter(9)
    closed = opened.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))

    # Step 3: Flood-fill outside background on the closed mask so enclosed dark interiors (like door crevices) stay solid,
    # while exterior grid background becomes 0!
    cpx = closed.load()
    ext = bytearray(w * h)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if cpx[x, y] < 128 and not ext[idx]:
                ext[idx] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if cpx[x, y] < 128 and not ext[idx]:
                ext[idx] = 1
                q.append((x, y))
    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not ext[idx] and cpx[nx, ny] < 128:
                    ext[idx] = 1
                    q.append((nx, ny))

    mask = Image.new("L", (w, h), 255)
    mpx = mask.load()
    for y in range(h):
        off = y * w
        for x in range(w):
            if ext[off + x]:
                mpx[x, y] = 0
    return mask


def find_components(mask: Image.Image, min_area: int = 8000):
    w, h = mask.size
    mpx = mask.load()
    vis = bytearray(w * h)
    comps = []
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            idx = y * w + x
            if mpx[x, y] > 128 and not vis[idx]:
                q = deque([(x, y)])
                vis[idx] = 1
                x0 = x1 = x
                y0 = y1 = y
                area = 0
                while q:
                    cx, cy = q.popleft()
                    area += 1
                    if cx < x0: x0 = cx
                    if cx > x1: x1 = cx
                    if cy < y0: y0 = cy
                    if cy > y1: y1 = cy
                    for nx, ny in ((cx - 2, cy), (cx + 2, cy), (cx, cy - 2), (cx, cy + 2)):
                        if 0 <= nx < w and 0 <= ny < h:
                            nidx = ny * w + nx
                            if mpx[nx, ny] > 128 and not vis[nidx]:
                                vis[nidx] = 1
                                q.append((nx, ny))
                est_area = area * 4
                if est_area >= min_area:
                    comps.append((x0, y0, min(w, x1 + 2), min(h, y1 + 2), est_area))
    return comps


def make_rgba_crop(im_rgb: Image.Image, mask: Image.Image, box, target_size, pad_frac: float = 0.0) -> Image.Image:
    x0, y0, x1, y1 = box
    crop_rgb = im_rgb.crop((x0, y0, x1, y1))
    crop_a = mask.crop((x0, y0, x1, y1))
    # Smooth outer rim alpha by 1px for crisp anti-aliased edges
    crop_a = crop_a.filter(ImageFilter.GaussianBlur(radius=0.8))
    rgba = crop_rgb.convert("RGBA")
    rgba.putalpha(crop_a)
    if target_size is not None:
        rgba = rgba.resize(target_size, Image.Resampling.LANCZOS)
    return rgba


def generate_normal_map(rgba: Image.Image, strength: float = 3.2) -> Image.Image:
    """Multi-scale Scharr height-to-tangent-space normal map with bevel edge elevation."""
    w, h = rgba.size
    gray_f = rgba.convert("L")
    alpha = rgba.getchannel("A")
    # Build height field: combine fine surface luminance + blurred macro bevel + alpha distance bevel
    blur1 = gray_f.filter(ImageFilter.GaussianBlur(radius=1.2))
    blur3 = gray_f.filter(ImageFilter.GaussianBlur(radius=3.5))
    edge_bevel = alpha.filter(ImageFilter.GaussianBlur(radius=4.5))

    p0 = gray_f.load()
    p1 = blur1.load()
    p3 = blur3.load()
    pa = edge_bevel.load()
    pa_raw = alpha.load()

    H = [[0.0] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            # High-frequency rivets/ribs + mid-frequency panel bevel + silhouette chamfer
            hv = (0.48 * p0[x, y] + 0.30 * p1[x, y] + 0.14 * p3[x, y] + 0.28 * pa[x, y]) / 255.0
            H[y][x] = hv

    out = Image.new("RGB", (w, h), (128, 128, 255))
    opx = out.load()
    for y in range(h):
        ym = max(0, y - 1)
        yp = min(h - 1, y + 1)
        for x in range(w):
            if pa_raw[x, y] < 8:
                opx[x, y] = (128, 128, 255)
                continue
            xm = max(0, x - 1)
            xp = min(w - 1, x + 1)
            # Scharr 3x3 gradient operator
            gx = (
                3.0 * H[ym][xp] + 10.0 * H[y][xp] + 3.0 * H[yp][xp]
                - 3.0 * H[ym][xm] - 10.0 * H[y][xm] - 3.0 * H[yp][xm]
            ) / 16.0
            gy = (
                3.0 * H[yp][xm] + 10.0 * H[yp][x] + 3.0 * H[yp][xp]
                - 3.0 * H[ym][xm] - 10.0 * H[ym][x] - 3.0 * H[ym][xp]
            ) / 16.0
            nx = -gx * strength
            ny = -gy * strength
            nz = 1.0
            inv = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            nx *= inv
            ny *= inv
            nz *= inv
            opx[x, y] = (
                max(0, min(255, int(round((nx * 0.5 + 0.5) * 255.0)))),
                max(0, min(255, int(round((ny * 0.5 + 0.5) * 255.0)))),
                max(0, min(255, int(round((nz * 0.5 + 0.5) * 255.0)))),
            )
    return out


def bake_bulkheads():
    entries = []
    for code, fname, title, tier, desc in BULKHEAD_META:
        im = Image.open(os.path.join(SRC_B, fname)).convert("RGB")
        w, h = im.size
        mask = compute_fg_mask(im)
        comps = find_components(mask, min_area=10000)
        # Straight beam is typically the wide horizontal component in the upper half (except B05 left-vertical & B08 left-horizontal)
        best_seg = None
        best_score = -1.0
        for c in comps:
            x0, y0, x1, y1, area = c
            bw = max(1, x1 - x0)
            bh = max(1, y1 - y0)
            aspect = max(bw / bh, bh / bw)
            cy = (y0 + y1) * 0.5 / h
            cx = (x0 + x1) * 0.5 / w
            score = aspect * 2.0 + (1.0 - cy) * 4.5 + (area / 120000.0)
            if code in ("B01", "B10"):
                # Strongly enforce selecting the upper-half straight beam component
                if cy < 0.48:
                    score += 20.0
            elif code == "B05":
                score = (1.0 - cx) * 6.0 + aspect * 1.5
            elif code == "B08":
                score = (1.0 - cx) * 6.0
            if score > best_score:
                best_score = score
                best_seg = c

        # Special clean tight crop for B01 & B10 if upper-half straight beam was merged/split
        if code in ("B01", "B10") and (best_seg is None or (best_seg[1] + best_seg[3]) * 0.5 > h * 0.48):
            top_bb = mask.crop((0, 0, w, int(h * 0.46))).getbbox()
            if top_bb:
                best_seg = (top_bb[0], top_bb[1], top_bb[2], top_bb[3], (top_bb[2] - top_bb[0]) * (top_bb[3] - top_bb[1]))

        x0, y0, x1, y1, _ = best_seg
        bw = x1 - x0
        bh = y1 - y0
        seg_rgba = make_rgba_crop(im, mask, (x0, y0, x1, y1), None)
        if bh > bw * 1.2:
            # Rotate vertical straight beam (e.g. B05) to horizontal!
            seg_rgba = seg_rgba.rotate(90, expand=True)
        # Resize to exact Build-Mode tile-aligned ratio: 256px wide (= 1.0 * CELL * 6.1 HiDPI) x 76px tall (~0.30 * CELL)
        seg_final = seg_rgba.resize((256, 76), Image.Resampling.LANCZOS)
        seg_normal = generate_normal_map(seg_final, strength=3.6)

        # Extract corner hub from the second largest component (L-corner or T-junction center square)
        other_comps = [c for c in comps if c != best_seg]
        if other_comps:
            # Pick the most square-ish / largest junction piece (usually T or + or L)
            other_comps.sort(key=lambda c: c[4], reverse=True)
            hx0, hy0, hx1, hy1, _ = other_comps[0]
            # For a 4-way cross or T, the hub center is near the middle; for L, pick the dense corner
            sub = make_rgba_crop(im, mask, (hx0, hy0, hx1, hy1), (192, 192))
            # Scan 4 candidate square patches (center, top-left, top-right, bottom-left, bottom-right) and pick highest alpha fill
            best_patch = None
            best_fill = -1
            patch_sz = 76
            candidates = [
                (58, 58),  # center (T / +)
                (58, 8),   # top-center (T)
                (8, 8),    # top-left (L)
                (192 - patch_sz - 8, 8),  # top-right (L)
                (8, 192 - patch_sz - 8),  # bottom-left (L)
            ]
            sub_a = sub.getchannel("A")
            for px0, py0 in candidates:
                pa_crop = sub_a.crop((px0, py0, px0 + patch_sz, py0 + patch_sz))
                fill = sum(pa_crop.get_flattened_data()) if hasattr(pa_crop, "get_flattened_data") else sum(pa_crop.getdata())
                if fill > best_fill:
                    best_fill = fill
                    best_patch = sub.crop((px0, py0, px0 + patch_sz, py0 + patch_sz))
            if code == "B10":
                # B10 bottom-right T-junction has a crisp diamond crystal hub at its top-center
                br_mask = mask.crop((w // 2, h // 2, w, h))
                br_bb = br_mask.getbbox()
                if br_bb:
                    t_sub = make_rgba_crop(im, mask, (w // 2 + br_bb[0], h // 2 + br_bb[1], w // 2 + br_bb[2], h // 2 + br_bb[3]), (192, 192))
                    hub_final = t_sub.crop((54, 4, 138, 88)).resize((88, 88), Image.Resampling.LANCZOS)
                else:
                    hub_final = seg_final.crop((90, 0, 166, 76)).resize((88, 88), Image.Resampling.LANCZOS)
            else:
                hub_final = best_patch.resize((88, 88), Image.Resampling.LANCZOS)
        else:
            # Fallback: center square of straight beam
            hub_final = seg_final.crop((90, 0, 166, 76)).resize((88, 88), Image.Resampling.LANCZOS)
        hub_normal = generate_normal_map(hub_final, strength=3.6)

        p_seg_a = f"bulkheads/{code}_seg_albedo.png"
        p_seg_n = f"bulkheads/{code}_seg_normal.png"
        p_hub_a = f"bulkheads/{code}_hub_albedo.png"
        p_hub_n = f"bulkheads/{code}_hub_normal.png"
        seg_final.save(os.path.join(OUT_DIR, p_seg_a))
        seg_normal.save(os.path.join(OUT_DIR, p_seg_n))
        hub_final.save(os.path.join(OUT_DIR, p_hub_a))
        hub_normal.save(os.path.join(OUT_DIR, p_hub_n))
        entries.append({
            "id": code,
            "name": title,
            "tier": tier,
            "desc": desc,
            "seg_albedo": "res://assets/bulkhead_sprites/" + p_seg_a,
            "seg_normal": "res://assets/bulkhead_sprites/" + p_seg_n,
            "hub_albedo": "res://assets/bulkhead_sprites/" + p_hub_a,
            "hub_normal": "res://assets/bulkhead_sprites/" + p_hub_n,
        })
        print(f"BAKED BULKHEAD {code}: seg=({x0},{y0})-({x1},{y1}) comps={len(comps)}")
    return entries


def bake_doors():
    entries = []
    for code, fname, title, tier, desc in DOOR_META:
        im = Image.open(os.path.join(SRC_D, fname)).convert("RGB")
        w, h = im.size
        mask = compute_fg_mask(im)
        # For open doors, keep the interior doorway gap transparent while keeping both jambs & floor rail opaque!
        # Use raw non-floodfilled opened mask for doors so the open doorway interior stays transparent!
        raw_door = Image.new("L", (w, h), 0)
        dpx = im.load()
        rdpx = raw_door.load()
        for yy in range(14, h - 14):
            for xx in range(14, w - 14):
                r, g, b = dpx[xx, yy]
                if not ((r < 48 and g < 68 and b < 98 and (b - r) >= 6) or (r < 22 and g < 32 and b < 46)):
                    rdpx[xx, yy] = 255
        door_mask = raw_door.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(3))
        mid_y = h // 2
        top_mask = door_mask.crop((0, 0, w, mid_y))
        bot_mask = door_mask.crop((0, mid_y, w, h))
        tb = top_mask.getbbox() or (0, 0, w, mid_y)
        bb = bot_mask.getbbox() or (0, 0, w, h - mid_y)
        # Use shared horizontal span (min x0, max x1) so open and closed door jambs align PIXEL-PERFECTLY!
        sx0 = min(tb[0], bb[0])
        sx1 = max(tb[2], bb[2])
        closed_rgba = make_rgba_crop(im, mask, (sx0, tb[1], sx1, tb[3]), (256, 100))
        open_rgba = make_rgba_crop(im, door_mask, (sx0, mid_y + bb[1], sx1, mid_y + bb[3]), (256, 100))
        closed_norm = generate_normal_map(closed_rgba, strength=3.6)
        open_norm = generate_normal_map(open_rgba, strength=3.6)

        p_ca = f"doors/{code}_closed_albedo.png"
        p_cn = f"doors/{code}_closed_normal.png"
        p_oa = f"doors/{code}_open_albedo.png"
        p_on = f"doors/{code}_open_normal.png"
        closed_rgba.save(os.path.join(OUT_DIR, p_ca))
        closed_norm.save(os.path.join(OUT_DIR, p_cn))
        open_rgba.save(os.path.join(OUT_DIR, p_oa))
        open_norm.save(os.path.join(OUT_DIR, p_on))
        entries.append({
            "id": code,
            "name": title,
            "tier": tier,
            "desc": desc,
            "closed_albedo": "res://assets/bulkhead_sprites/" + p_ca,
            "closed_normal": "res://assets/bulkhead_sprites/" + p_cn,
            "open_albedo": "res://assets/bulkhead_sprites/" + p_oa,
            "open_normal": "res://assets/bulkhead_sprites/" + p_on,
        })
        print(f"BAKED DOOR {code}: x=[{sx0},{sx1}] closed_y=[{tb[1]},{tb[3]}] open_y=[{mid_y+bb[1]},{mid_y+bb[3]}]")
    return entries


def main():
    b_entries = bake_bulkheads()
    d_entries = bake_doors()
    manifest = {
        "cell_px": 42.0,
        "bulkhead_thickness_ratio": 0.296,
        "door_thickness_ratio": 0.39,
        "bulkheads": b_entries,
        "doors": d_entries,
    }
    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"MANIFEST_OK bulkheads={len(b_entries)} doors={len(d_entries)}")


if __name__ == "__main__":
    main()
