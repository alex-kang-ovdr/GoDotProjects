#!/usr/bin/env python3
"""Pure-Python FF5 Pixel Remaster VFX Audio & Battle BGM Extractor/Decoder.

Zero external dependencies (Python 3.13 stdlib only).
1. Extracts ALL 536/536 SE `.sab` files from all 11 UnityFS audio bundles in the
   FF5 Pixel Remaster APK matching `se_asset.csv` (100% coverage), strips the SEAD
   `sabf` wrapper to raw CRI HCA v2.0, and decodes all 536 SEs in parallel to
   44.1 kHz PCM16 WAV via `hca_decoder.py`.
2. Decrypts (via `libsead.so` `__sead_dkey_table__`) and decodes the 6 iconic FF5
   Battle BGM tracks (`Battle 1`, `Victory Fanfare`, `Battle 2`, `Battle at the
   Big Bridge`, `The Decisive Battle`, `The Final Battle`) to 44.1 kHz stereo
   PCM16 WAV while preserving sample-exact HCA `loop` start/end points.
3. Reads exact Unity `EffectPrefab` MonoBehaviour `usageType`, `delayViewTime`,
   and `delaySeTime` fields from all 339 `ef_*.bundle` VFX bundles and joins them
   with `battle_effect_asset.csv` (`se_asset_id`, `se_asset_id_2`,
   `critical_se_asset_id`) to produce `artifacts/ff5/vfx/vfx_audio_manifest.json`.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import time
import zipfile
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import extract_vfx as ev
import hca_decoder as hd
import unityfs_core as ufs

DEFAULT_APK = Path(r"d:\games\FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk")
DEFAULT_ROOT = Path(r"D:\Github\GoDotProjects-worktrees\Forge-Games-FF5")

# The 11 UnityFS APK bundle prefixes containing all 536 se_asset.csv entries
SE_BUNDLE_PREFIXES = (
    "ff5_battle_effect_assets_all_",
    "ff0_battle_effect_assets_all_",
    "ff5_se_assets_all_",
    "ff0_field_assets_all_",
    "ff4_battle_effect_assets_all_",
    "ff0_resident_assets_all_",
    "ff0_system_assets_all_",
    "ff4_se_assets_all_",
    "ff1_battle_effect_assets_all_",
    "ff6_battle_effect_assets_all_",
    "ff3_battle_effect_assets_all_",
)

# 21 Iconic FF5 Battle + Boss + Field/Event + Game Over BGM tracks (matching sound_player_list.csv & bgm_asset.csv)
BATTLE_BGMS = [
    ("normal", "SWAV_BGM_FF5_07", "배틀 1 (Battle 1)", "일반 전투 테마"),
    ("victory", "SWAV_BGM_FF5_08", "승리의 팡파르 (Victory Fanfare)", "전투 승리 팡파르"),
    ("gameover", "SWAV_BGM_FF5_09", "레퀴엠 (Requiem)", "전멸 · 게임 오버 테마"),
    ("boss", "SWAV_BGM_FF5_19", "배틀 2 (Battle 2)", "보스전 테마"),
    ("bridge", "SWAV_BGM_FF5_37", "빅 브리지의 사투 (Battle at the Big Bridge)", "길가메시 전용 테마"),
    ("evil_exdeath", "SWAV_BGM_FF5_34", "사악한 자 엑스데스 (The Evil Lord Exdeath)", "엑스데스 등장 · 대치 테마"),
    ("exdeath", "SWAV_BGM_FF5_50", "결전 (The Decisive Battle)", "엑스데스 결전 테마"),
    ("final", "SWAV_BGM_FF5_51", "마지막 싸움 (The Final Battle)", "네오 엑스데스 · 오메가 · 신룡 테마"),
    ("void", "SWAV_BGM_FF5_48", "무의 서곡 (Prelude to the Void)", "차원의 틈 · 무의 세계 보스전"),
    ("crisis", "SWAV_BGM_FF5_18", "위기일발 (Close Call)", "긴급 보스 · 탈출 전투 테마"),
    ("opening", "SWAV_BGM_FF5_02", "오프닝 테마 (Opening Theme)", "FF5 서막 오프닝"),
    ("main_theme", "SWAV_BGM_FF5_01", "메인 테마 (Main Theme of FF5)", "필드 대표 메인 테마"),
    ("four_hearts", "SWAV_BGM_FF5_03", "4개의 마음 (Four Hearts)", "제1세계 필드 테마"),
    ("dawn_warriors", "SWAV_BGM_FF5_36", "새벽의 전사들 (The Dawn Warriors)", "갈라프 · 새벽의 4전사 테마"),
    ("hiryu", "SWAV_BGM_FF5_20", "비룡의 테마 (Spreading Grand Wings)", "비룡 비행 테마"),
    ("airship", "SWAV_BGM_FF5_33", "비공정 (The Airship)", "비공정 비행 테마"),
    ("library", "SWAV_BGM_FF5_25", "고대 도서관 (Library of Ancients)", "고대 도서관 테마"),
    ("mambo", "SWAV_BGM_FF5_30", "맘보 데 초코보 (Mambo de Chocobo)", "초코보 경쾌 테마"),
    ("exdeath_castle", "SWAV_BGM_FF5_35", "엑스데스 성 (Exdeath's Castle)", "엑스데스 성 던전 테마"),
    ("dear_friends", "SWAV_BGM_FF5_53", "친애하는 친구여 (Dear Friends)", "FF5 대표 서정 테마"),
    ("prelude", "SWAV_BGM_FF5_56", "프렐류드 (The Prelude)", "시리즈 대표 프렐류드"),
]

# Curated Resident/System/Battle UI SE IDs from se_asset.csv
# Phase 15 FIX: Replaced silent placeholder IDs 935..939 (`w_magic`/`b_magic`/`bl_magic`/`s_magic`, peak=0.0)
# with the REAL audible chanting SEs verified in `battle_effect_asset.csv` (`201`, `202`, `292`, `293`, `453`, `560`, `578`)!
UI_BATTLE_SE_IDS = {
    "cursor": 2,          # SWAV_ff0_se001_choice.sab
    "confirm": 3,         # SWAV_ff0_se003_decision.sab
    "cancel": 902,        # SWAV_ff0_se004_chancel.sab
    "encount": 13,        # SWAV_ff0_se022_encount.sab (Phase 18: authentic encount_effect.csv battle transition SE!)
    "atb_ready": 14,      # SWAV_ff0_se046_atbfull.sab
    "enemy_dead": 15,     # SWAV_ff0_se038_dead02.sab
    "boss_dead": 16,      # SWAV_ff0_se039_boss_dead.sab
    "escape": 17,         # SWAV_ff0_se037_escape.sab
    "crit_beat": 30,      # SWAV_ff0_se050_critical_beat.sab
    "crit_sword": 31,     # SWAV_ff0_se051_critical_sword.sab
    "crit_enemy": 32,     # SWAV_ff0_se052_critical_enemy.sab
    "miss": 33,           # SWAV_ff0_se047_miss.sab
    "guard": 34,          # SWAV_ff0_se048_guard.sab
    "avoid": 35,          # SWAV_ff0_se049_avoid.sab
    "reflect": 264,       # SWAV_ff0_se165_reflect.sab
    "summon_chime": 292,  # SWAV_ff5_se006_summon.sab (REAL audible 2.69s summon cast!)
    "cast_white": 201,    # SWAV_ff0_se001_white.sab (REAL audible 1.51s white magic cast!)
    "cast_black": 202,    # SWAV_ff0_se003_black.sab (REAL audible 1.46s black magic cast!)
    "cast_time": 578,     # SWAV_ff5_se_617_acttimespace.sab (REAL audible 1.40s time magic cast!)
    "cast_blue": 293,     # SWAV_ff5_se007_blue.sab (REAL audible 2.41s blue magic cast!)
    "cast_summon": 292,   # SWAV_ff5_se006_summon.sab
    "cast_spellblade": 453, # SWAV_ff5_se179_spellblade.sab (REAL audible 1.87s spellblade cast!)
    "cast_song": 560,     # SWAV_ff4_se010_sing.sab (REAL audible 1.95s bard song cast!)
    "cast_dance": 560,    # SWAV_ff4_se010_sing.sab
    "hit_slash": 457,     # SWAV_ff0_se444_hitslashlwhite.sab
    "hit_punch": 476,     # SWAV_ff0_se476_hitpunch.sab
}


def _decode_one_hca_job(job: Tuple[str, str, str, float]) -> Dict[str, Any]:
    """Worker function for ProcessPoolExecutor: decode one .hca file to zero-clip PCM16 WAV with SEAD volume."""
    key, hca_path_str, wav_path_str, sead_gain = job
    hca_path = Path(hca_path_str)
    wav_path = Path(wav_path_str)
    t0 = time.time()
    hca_bytes = hca_path.read_bytes()
    hdr, pcm, stats = hd.decode_hca(hca_bytes, trim=True)
    use_gain = sead_gain if 0.05 <= sead_gain <= 2.0 else 1.0
    oc, osr, ofr, eff_gain = hd.write_wav_pcm16(
        wav_path, pcm, hdr.sample_rate, gain=use_gain, prevent_clip=True
    )
    wf_peaks = hd.compute_waveform_peaks(pcm, bars=48)
    raw_peak = float(stats["peak"])
    final_peak = round(raw_peak * eff_gain, 4)
    return {
        "key": key,
        "wav_name": wav_path.name,
        "wav_bytes": wav_path.stat().st_size,
        "channels": oc,
        "sample_rate": osr,
        "samples": ofr,
        "duration_sec": round(ofr / float(osr), 4) if osr else 0.0,
        "has_loop": hdr.has_loop,
        "loop_start_sample": hdr.loop_start_sample if hdr.has_loop else None,
        "loop_end_sample": hdr.loop_end_sample if hdr.has_loop else None,
        "loop_start_sec": round(hdr.loop_start_sec, 4) if hdr.loop_start_sec is not None else None,
        "loop_end_sec": round(hdr.loop_end_sec, 4) if hdr.loop_end_sec is not None else None,
        "frames": stats["frames"],
        "crc_ok": stats["crc_ok"],
        "bit_overruns": stats["bit_overruns"],
        "trailing_nz": stats["trailing_nz"],
        "sead_dkey_offset": stats["sead_dkey_offset"],
        "sead_vol": round(sead_gain, 4),
        "applied_gain": eff_gain,
        "raw_peak": raw_peak,
        "peak": final_peak,
        "rms": round(float(stats["rms"]) * eff_gain, 4),
        "is_silent": raw_peak < 1e-4,
        "waveform": wf_peaks,
        "boundary_ratio": stats["boundary_ratio"],
        "elapsed_sec": round(time.time() - t0, 3),
    }


def extract_all_se_from_apk(
    apk_path: Path,
    se_rows: List[Dict[str, str]],
    sab_out_dir: Path,
    hca_out_dir: Path,
) -> Tuple[Dict[int, Dict[str, Any]], List[Tuple[str, str, str]]]:
    """Extract all 536 .sab files across the 11 APK bundles and strip to raw .hca."""
    # Map normalized asset_name -> list of se_rows (in case multiple ids share an asset)
    by_asset: Dict[str, List[Dict[str, str]]] = {}
    for r in se_rows:
        an = r["asset_name"].strip()
        by_asset.setdefault(an.lower(), []).append(r)

    sab_out_dir.mkdir(parents=True, exist_ok=True)
    hca_out_dir.mkdir(parents=True, exist_ok=True)

    extracted_assets: Dict[str, Dict[str, Any]] = {}
    with zipfile.ZipFile(apk_path, "r") as zf:
        all_names = zf.namelist()
        bundle_names = [
            n for n in all_names
            if n.endswith(".bundle") and any(p in n.lower() for p in SE_BUNDLE_PREFIXES)
        ]
        print(f"[audio] Scanning {len(bundle_names)} SE UnityFS bundles in {apk_path.name}...")
        for bn in sorted(bundle_names):
            bshort = Path(bn).name.split("_assets_all_")[0]
            st, nodes = ufs.decompress_unityfs(zf.read(bn))
            cab = st[nodes[0].offset : nodes[0].offset + nodes[0].size]
            sf = ufs.parse_serialized_file(cab)
            b_hits = 0
            for o in sf.objects:
                if o.class_id != 49:  # TextAsset
                    continue
                nm, raw = ufs.parse_text_asset(cab, o)
                cpath = sf.container.get(o.path_id, "")
                fname = Path(cpath).name if cpath else nm
                if fname.lower().endswith(".bytes"):
                    fname = fname[:-6]
                if not fname.lower().endswith(".sab"):
                    fname = f"{fname}.sab"
                key_l = fname.lower()
                if key_l not in by_asset:
                    continue
                if key_l in extracted_assets:
                    continue
                # Save .sab & read exact Square Enix SEAD sabf volume (`snd + 0x6C`)
                grp_dir = sab_out_dir / bshort
                grp_dir.mkdir(parents=True, exist_ok=True)
                sab_p = grp_dir / fname
                sab_p.write_bytes(raw)
                sead_meta = hd.extract_sead_metadata(raw)
                # Extract raw CRI HCA stream from SEAD sabf container
                hca_bytes = hd.extract_hca_from_sead(raw)
                stem = Path(fname).stem
                hca_p = hca_out_dir / f"{stem}.hca"
                hca_p.write_bytes(hca_bytes)
                extracted_assets[key_l] = {
                    "asset_name": fname,
                    "stem": stem,
                    "bundle_group": bshort,
                    "sab_bytes": len(raw),
                    "hca_bytes": len(hca_bytes),
                    "hca_path": str(hca_p),
                    "sead_vol": sead_meta["sead_vol"] if sead_meta["sead_vol"] is not None else 1.0,
                }
                b_hits += 1
            print(f"  - {bshort}: {b_hits} SEs extracted")

    missing = [r["asset_name"] for r in se_rows if r["asset_name"].strip().lower() not in extracted_assets]
    if missing:
        raise RuntimeError(f"Missing {len(missing)} SE assets from APK: {missing[:10]}")

    se_meta_by_id: Dict[int, Dict[str, Any]] = {}
    unique_jobs: Dict[str, Tuple[str, str, str, float]] = {}
    for r in se_rows:
        sid = int(r["id"])
        an = r["asset_name"].strip()
        ea = extracted_assets[an.lower()]
        se_meta_by_id[sid] = {
            "id": sid,
            "se_name": r["se_name"].strip(),
            "asset_name": an,
            "stem": ea["stem"],
            "resident": int(r.get("resident") or 0),
            "bundle_group": ea["bundle_group"],
            "sab_bytes": ea["sab_bytes"],
            "hca_bytes": ea["hca_bytes"],
            "sead_vol": ea["sead_vol"],
        }
        unique_jobs[ea["stem"]] = (ea["stem"], ea["hca_path"], "", float(ea["sead_vol"]))

    print(f"[audio] Matched {len(se_meta_by_id)}/{len(se_rows)} se_asset.csv rows ({len(unique_jobs)} unique HCA streams).")
    return se_meta_by_id, list(unique_jobs.values())


def extract_vfx_se_timings(
    apk_path: Path,
    bea_rows: List[Dict[str, str]],
) -> Dict[str, Dict[str, Any]]:
    """Read Unity EffectPrefab MonoBehaviour `usageType`/`delayViewTime`/`delaySeTime` from all 339 ef_*.bundle."""
    unique_ans = sorted({r["asset_name"].strip() for r in bea_rows if r.get("asset_name")})
    timings: Dict[str, Dict[str, Any]] = {}
    t0 = time.time()
    with zipfile.ZipFile(apk_path, "r") as zf:
        by_an: Dict[str, str] = {}
        for n in zf.namelist():
            if not n.endswith(".bundle"):
                continue
            low = Path(n).name.lower()
            if "_assets_all_" in low and low.startswith("ef_"):
                an = low.split("_assets_all_")[0]
                by_an[an] = n
        for an in unique_ans:
            bn = by_an.get(an.lower())
            if not bn:
                continue
            st, nodes = ufs.decompress_unityfs(zf.read(bn))
            cab = st[nodes[0].offset : nodes[0].offset + nodes[0].size]
            parsed, _, _ = ev.parse_serialized_with_typetree(cab, want_cids={114})
            phases: List[Dict[str, Any]] = []
            seen_sig = set()
            for _pid, (_cid, _nc, val) in parsed.items():
                if not isinstance(val, dict):
                    continue
                if "delaySeTime" in val and "usageType" in val:
                    ut = int(val.get("usageType", 0))
                    dv = round(float(val.get("delayViewTime", 0.0)), 4)
                    ds = round(float(val.get("delaySeTime", 0.0)), 4)
                    sig = (ut, dv, ds)
                    if sig not in seen_sig:
                        seen_sig.add(sig)
                        phases.append({
                            "usage_type": ut,
                            "delay_view_time": dv,
                            "delay_se_time": ds,
                        })
            phases.sort(key=lambda x: (x["usage_type"], x["delay_view_time"], x["delay_se_time"]))
            timings[an] = {"phases": phases}
    print(f"[audio] Parsed EffectPrefab SE timing MonoBehaviours for {len(timings)}/{len(unique_ans)} VFX in {time.time() - t0:.2f}s")
    return timings


def build_vfx_cue_schedule(
    bea_rows: List[Dict[str, str]],
    se_meta_by_id: Dict[int, Dict[str, Any]],
    vfx_timings: Dict[str, Dict[str, Any]],
    vfx_effects_dir: Path,
) -> Dict[str, Dict[str, Any]]:
    """Build exact per-VFX audio cue schedules combining CSV SE IDs + Unity delaySeTime/delayViewTime."""
    # Group battle_effect_asset.csv rows by asset_name (some share asset_name across rows)
    by_an: Dict[str, List[Dict[str, str]]] = {}
    for r in bea_rows:
        an = r["asset_name"].strip()
        by_an.setdefault(an, []).append(r)

    out: Dict[str, Dict[str, Any]] = {}
    for an, rows in sorted(by_an.items()):
        # Prefer the row with the most SE IDs specified (some hit variants have 0 on duplicate rows)
        best = max(
            rows,
            key=lambda r: (
                1 if int(r.get("se_asset_id") or 0) > 0 else 0,
                1 if int(r.get("se_asset_id_2") or 0) > 0 else 0,
                1 if int(r.get("critical_se_asset_id") or 0) > 0 else 0,
            ),
        )
        se1_id = int(best.get("se_asset_id") or 0)
        se2_id = int(best.get("se_asset_id_2") or 0)
        crit_id = int(best.get("critical_se_asset_id") or 0)

        phases = vfx_timings.get(an, {}).get("phases", [])
        # Determine exact delay for SE1 and SE2 from Unity EffectPrefab phases:
        # usageType 1 = main/target effect, usageType 3 = launch/caster phase,
        # usageType 4 = secondary/impact phase, usageType 2 = follow-up/return phase
        se1_delay = 0.0
        se2_delay = None
        p_primary = [p for p in phases if p["usage_type"] in (1, 3)]
        p_secondary = [p for p in phases if p["usage_type"] in (4, 2)]
        if p_primary:
            se1_delay = round(min(p["delay_se_time"] for p in p_primary), 3)
        elif phases:
            se1_delay = round(min(p["delay_se_time"] for p in phases), 3)

        if se2_id > 0:
            if p_secondary:
                # Secondary SE plays when secondary phase arrives (delayViewTime + delaySeTime)
                cand = [p["delay_view_time"] + p["delay_se_time"] for p in p_secondary]
                nz = [c for c in cand if c > 0.001]
                se2_delay = round(min(nz) if nz else 0.0, 3)
            # Also check VFX JSON duration / screen_fx Curve play time if se2_delay == 0
            if not se2_delay or se2_delay <= 0.001:
                vfx_json_p = vfx_effects_dir / f"{an}.json"
                curve_t = 0.0
                if vfx_json_p.exists():
                    vd = json.loads(vfx_json_p.read_text(encoding="utf-8"))
                    for fx in vd.get("screen_fx", []):
                        if fx.get("type_name") in ("Curve", "MoveCharaV2", "DamageColor"):
                            ct = float(fx.get("delay", 0.0)) + (float(fx.get("play", 0.0)) if fx.get("type_name") == "Curve" else 0.0)
                            if ct > 0.05:
                                curve_t = ct
                                break
                if curve_t > 0.05:
                    se2_delay = round(curve_t, 3)
                else:
                    # Fallback: start SE2 cleanly right after SE1 finishes (or 0.35s)
                    s1_dur = se_meta_by_id.get(se1_id, {}).get("duration_sec", 0.4)
                    se2_delay = round(min(max(0.25, s1_dur * 0.65), 1.4), 3)

        cues: List[Dict[str, Any]] = []
        if se1_id > 0 and se1_id in se_meta_by_id:
            sm1 = se_meta_by_id[se1_id]
            cues.append({
                "stage": 1,
                "delay": se1_delay,
                "se_id": se1_id,
                "wav": sm1["wav_name"],
                "duration": sm1["duration_sec"],
            })
        if se2_id > 0 and se2_id in se_meta_by_id:
            sm2 = se_meta_by_id[se2_id]
            cues.append({
                "stage": 2,
                "delay": se2_delay if se2_delay is not None else 0.35,
                "se_id": se2_id,
                "wav": sm2["wav_name"],
                "duration": sm2["duration_sec"],
            })

        crit_meta = None
        if crit_id > 0 and crit_id in se_meta_by_id:
            smc = se_meta_by_id[crit_id]
            crit_meta = {
                "se_id": crit_id,
                "wav": smc["wav_name"],
                "duration": smc["duration_sec"],
            }

        out[an] = {
            "asset_name": an,
            "csv_ids": [int(r["id"]) for r in rows],
            "se_asset_id": se1_id,
            "se_asset_id_2": se2_id,
            "critical_se_asset_id": crit_id,
            "cues": cues,
            "critical_se": crit_meta,
            "unity_phases": phases,
        }
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description="Extract & decode all 536 FF5 SEs + 6 Battle BGMs + VFX audio manifest")
    ap.add_argument("--apk", type=Path, default=DEFAULT_APK)
    ap.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    ap.add_argument("--workers", type=int, default=min(8, max(2, os.cpu_count() or 4)))
    args = ap.parse_args()

    t_start = time.time()
    artifacts = args.root / "artifacts" / "ff5"
    master_dir = artifacts / "data" / "master"
    se_rows = list(csv.DictReader((master_dir / "se_asset.csv").open(encoding="utf-8-sig")))
    bea_rows = list(csv.DictReader((master_dir / "battle_effect_asset.csv").open(encoding="utf-8-sig")))

    sab_out = artifacts / "assets" / "audio" / "se_all"
    hca_se_out = artifacts / "assets" / "audio_hca" / "se_all"
    wav_se_out = artifacts / "assets" / "audio_wav" / "se"
    hca_bgm_dir = artifacts / "assets" / "audio_hca" / "bgm"
    wav_bgm_out = artifacts / "assets" / "audio_wav" / "bgm"
    vfx_dir = artifacts / "vfx"
    wav_se_out.mkdir(parents=True, exist_ok=True)
    wav_bgm_out.mkdir(parents=True, exist_ok=True)

    # 1. Extract all 536 SEs from APK -> .sab + .hca
    se_meta_by_id, raw_se_jobs = extract_all_se_from_apk(args.apk, se_rows, sab_out, hca_se_out)
    se_jobs = [(stem, hca_p, str(wav_se_out / f"{stem}.wav"), gain) for stem, hca_p, _, gain in raw_se_jobs]

    # 2. Decode all 536 SEs in parallel with exact SEAD sabf mixing gain + zero-clipping headroom!
    print(f"[audio] Decoding {len(se_jobs)} SE CRI HCA v2.0 streams -> zero-clip 44.1kHz PCM16 WAV ({args.workers} workers)...")
    t_se = time.time()
    se_decoded: Dict[str, Dict[str, Any]] = {}
    with ProcessPoolExecutor(max_workers=args.workers) as ex:
        futs = [ex.submit(_decode_one_hca_job, j) for j in se_jobs]
        done = 0
        for f in as_completed(futs):
            res = f.result()
            se_decoded[res["key"]] = res
            done += 1
            if done % 100 == 0 or done == len(se_jobs):
                print(f"  SE progress: {done}/{len(se_jobs)} ({time.time() - t_se:.1f}s)")

    # Merge decoded stats into se_meta_by_id
    se_crc_ok = se_frames = se_overruns = se_trailing = se_clipped = se_silent = 0
    max_b_ratio = 0.0
    for sid, meta in se_meta_by_id.items():
        dec = se_decoded[meta["stem"]]
        meta.update({
            "wav_name": dec["wav_name"],
            "wav_bytes": dec["wav_bytes"],
            "channels": dec["channels"],
            "sample_rate": dec["sample_rate"],
            "samples": dec["samples"],
            "duration_sec": dec["duration_sec"],
            "has_loop": dec["has_loop"],
            "frames": dec["frames"],
            "crc_ok": dec["crc_ok"],
            "bit_overruns": dec["bit_overruns"],
            "trailing_nz": dec["trailing_nz"],
            "sead_vol": dec["sead_vol"],
            "applied_gain": dec["applied_gain"],
            "raw_peak": dec["raw_peak"],
            "peak": dec["peak"],
            "rms": dec["rms"],
            "is_silent": dec["is_silent"],
            "waveform": dec["waveform"],
            "boundary_ratio": dec["boundary_ratio"],
        })
    for dec in se_decoded.values():
        se_crc_ok += int(dec["crc_ok"])
        se_frames += int(dec["frames"])
        se_overruns += int(dec["bit_overruns"])
        se_trailing += int(dec["trailing_nz"])
        if float(dec["peak"]) > 1.0:
            se_clipped += 1
        if dec["is_silent"]:
            se_silent += 1
        if float(dec["boundary_ratio"]) > max_b_ratio:
            max_b_ratio = float(dec["boundary_ratio"])
    print(
        f"[audio] Decoded {len(se_decoded)}/536 SEs in {time.time() - t_se:.2f}s | "
        f"frames CRC OK={se_crc_ok}/{se_frames}, bit_overruns={se_overruns}, "
        f"clipped={se_clipped}, silent_dummies={se_silent}, max_boundary_ratio={max_b_ratio:.3f}"
    )

    # 3. Decode the 21 iconic FF5 Battle + Boss + Field/Event + Game Over BGM tracks in parallel (preserving exact mabf mtrl volume)!
    mab_bgm_dir = artifacts / "assets" / "audio" / "bgm"
    bgm_jobs: List[Tuple[str, str, str, float]] = []
    bgm_mabf_vols: Dict[str, float] = {}
    for theme_key, stem, title, desc in BATTLE_BGMS:
        hp = hca_bgm_dir / f"{stem}.hca"
        mp = mab_bgm_dir / f"{stem}.adr.mab"
        if not hp.exists() and mp.exists():
            raw_m = mp.read_bytes()
            h_off = raw_m.find(b"HCA\x00")
            if h_off >= 0:
                hp.parent.mkdir(parents=True, exist_ok=True)
                hp.write_bytes(raw_m[h_off:])
        if not hp.exists():
            raise FileNotFoundError(f"Missing BGM HCA: {hp}")
        mvol = 0.60
        if mp.exists():
            mm = hd.extract_sead_metadata(mp.read_bytes())
            if mm["sead_vol"] is not None:
                mvol = mm["sead_vol"]
        bgm_mabf_vols[theme_key] = mvol
        # Keep BGM WAV at clean full dynamic range (gain=1.0 + anti-clip) and pass exact mabf_vol to Web Audio GainNode!
        bgm_jobs.append((theme_key, str(hp), str(wav_bgm_out / f"{stem}.wav"), 1.0))

    print(f"[audio] Decrypting (SEAD dkey) & decoding {len(bgm_jobs)} iconic FF5 BGM tracks in parallel...")
    t_bgm = time.time()
    bgm_decoded: Dict[str, Dict[str, Any]] = {}
    with ProcessPoolExecutor(max_workers=min(args.workers, len(bgm_jobs))) as ex:
        futs = [ex.submit(_decode_one_hca_job, j) for j in bgm_jobs]
        for f in as_completed(futs):
            res = f.result()
            bgm_decoded[res["key"]] = res
            print(
                f"  BGM [{res['key']:14s}] {res['wav_name']}: {res['duration_sec']:.2f}s, "
                f"loop={res['loop_start_sec']}s..{res['loop_end_sec']}s, "
                f"dkey={res['sead_dkey_offset']}, mabf_vol={bgm_mabf_vols[res['key']]}, "
                f"crc={res['crc_ok']}/{res['frames']}, overruns={res['bit_overruns']}, b_ratio={res['boundary_ratio']} ({res['elapsed_sec']}s)"
            )
    print(f"[audio] Decoded all {len(bgm_decoded)} BGM tracks in {time.time() - t_bgm:.2f}s!")

    bgm_manifest: Dict[str, Dict[str, Any]] = {}
    for theme_key, stem, title, desc in BATTLE_BGMS:
        bd = bgm_decoded[theme_key]
        bgm_manifest[theme_key] = {
            "theme": theme_key,
            "stem": stem,
            "title": title,
            "desc": desc,
            "wav_name": bd["wav_name"],
            "wav_bytes": bd["wav_bytes"],
            "channels": bd["channels"],
            "sample_rate": bd["sample_rate"],
            "samples": bd["samples"],
            "duration_sec": bd["duration_sec"],
            "has_loop": bd["has_loop"],
            "loop_start_sample": bd["loop_start_sample"],
            "loop_end_sample": bd["loop_end_sample"],
            "loop_start_sec": bd["loop_start_sec"],
            "loop_end_sec": bd["loop_end_sec"],
            "sead_dkey_offset": bd["sead_dkey_offset"],
            "mabf_vol": bgm_mabf_vols[theme_key],
            "frames": bd["frames"],
            "crc_ok": bd["crc_ok"],
            "bit_overruns": bd["bit_overruns"],
            "peak": bd["peak"],
            "rms": bd["rms"],
            "waveform": bd["waveform"],
            "boundary_ratio": bd["boundary_ratio"],
        }

    # 4. Extract Unity EffectPrefab SE timing metadata & build VFX audio schedule!
    vfx_timings = extract_vfx_se_timings(args.apk, bea_rows)
    vfx_cues = build_vfx_cue_schedule(bea_rows, se_meta_by_id, vfx_timings, vfx_dir / "effects")

    ui_se_manifest = {}
    for uk, sid in UI_BATTLE_SE_IDS.items():
        if sid in se_meta_by_id:
            sm = se_meta_by_id[sid]
            ui_se_manifest[uk] = {
                "se_id": sid,
                "wav": sm["wav_name"],
                "asset_name": sm["asset_name"],
                "duration": sm["duration_sec"],
            }

    manifest = {
        "meta": {
            "source_apk": args.apk.name,
            "decoder": "hca_decoder.py (CRI HCA v2.0 + SEAD __sead_dkey_table__ pure-Python)",
            "total_se_rows": len(se_meta_by_id),
            "unique_se_wavs": len(se_decoded),
            "se_frames_total": se_frames,
            "se_frames_crc_ok": se_crc_ok,
            "se_bit_overruns": se_overruns,
            "se_trailing_nz": se_trailing,
            "se_clipped_count": se_clipped,
            "se_silent_dummy_count": se_silent,
            "battle_bgm_count": len(bgm_manifest),
            "vfx_mapped_count": len(vfx_cues),
            "vfx_with_se1": sum(1 for v in vfx_cues.values() if v["se_asset_id"] > 0),
            "vfx_with_se2": sum(1 for v in vfx_cues.values() if v["se_asset_id_2"] > 0),
            "vfx_with_crit": sum(1 for v in vfx_cues.values() if v["critical_se_asset_id"] > 0),
            "total_elapsed_sec": round(time.time() - t_start, 2),
        },
        "ui_battle_se": ui_se_manifest,
        "battle_bgms": bgm_manifest,
        "se_by_id": {str(k): v for k, v in sorted(se_meta_by_id.items())},
        "vfx_audio": vfx_cues,
    }
    out_manifest = vfx_dir / "vfx_audio_manifest.json"
    out_manifest.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n[audio] Wrote {out_manifest} in {time.time() - t_start:.2f}s total!")
    print("[audio] Summary:", json.dumps(manifest["meta"], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
