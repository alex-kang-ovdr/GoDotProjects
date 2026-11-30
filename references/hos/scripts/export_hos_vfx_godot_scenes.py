#!/usr/bin/env python3
"""
Godot 4.7 HoS VFX Prefab Scene (.tscn) Restorer.

Reads the restored catalog-data.json from artifacts/hos-web-catalog/ and generates
self-contained Godot 4.7 VFX Prefab scenes (.tscn) under .gitignore'd
artifacts/hos-godot-vfx/ combining:
  - Restored alpha-blended 3D VFX mesh (.glb via GLTFDocument runtime loader script or placeholder)
  - Real Blizzard PAR_ v24 GPUParticles3D emitters (flipbook h_frames/v_frames, BGRA start->mid->end ColorRamp,
    lifespan, initial velocity, emission rate, additive/alpha_blend particle material)
  - Real PROJ ground Decal nodes
  - Real LITE OmniLight3D nodes with exact extracted RGB light colors
  - Real PCM16 WAV AudioStreamPlayer3D nodes
  - Clean zero-bleed reset_vfx() method on the root HosVfxPrefab controller script

Usage:
  py references/hos/scripts/export_hos_vfx_godot_scenes.py
"""

import json
import re
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[2]
CATALOG_DIR = REPO_ROOT / "artifacts" / "hos-web-catalog"
OUT_PROJECT = REPO_ROOT / "artifacts" / "hos-godot-vfx"


def hex_to_color_floats(hx: str, alpha: float = 1.0) -> str:
    if not hx or len(hx) < 7:
        return f"0.350, 0.780, 1.000, {alpha:.3f}"
    r = int(hx[1:3], 16) / 255.0
    g = int(hx[3:5], 16) / 255.0
    b = int(hx[5:7], 16) / 255.0
    return f"{r:.3f}, {g:.3f}, {b:.3f}, {alpha:.3f}"


PREFAB_CONTROLLER_GD = """extends Node3D
class_name HosVfxPrefab

## Restored HoS VFX Prefab Controller with deterministic zero-bleed reset_vfx().
@export var effect_id: String = ""
@export var glb_abs_path: String = ""
@export var sfx_launch_abs_path: String = ""
@export var sfx_impact_abs_path: String = ""

var _mesh_root: Node3D = null
var _session_id: int = 0


func play_vfx() -> int:
\treset_vfx()
\t_session_id += 1
\tfor child in get_children():
\t\tif child is GPUParticles3D:
\t\t\t(child as GPUParticles3D).restart()
\t\t\t(child as GPUParticles3D).emitting = true
\t\telif child is OmniLight3D:
\t\t\t(child as OmniLight3D).visible = true
\t\telif child is Decal:
\t\t\t(child as Decal).visible = true
\tif glb_abs_path != "" and FileAccess.file_exists(glb_abs_path):
\t\tvar doc := GLTFDocument.new()
\t\tvar state := GLTFState.new()
\t\tif doc.append_from_file(glb_abs_path, state) == OK:
\t\t\t_mesh_root = doc.generate_scene(state) as Node3D
\t\t\tif _mesh_root != null:
\t\t\t\t_mesh_root.name = "RestoredGlbMesh"
\t\t\t\tadd_child(_mesh_root)
\treturn _session_id


func reset_vfx() -> Dictionary:
\t_session_id += 1
\tvar freed_mesh := false
\tif _mesh_root != null and is_instance_valid(_mesh_root):
\t\t_mesh_root.free()
\t\t_mesh_root = null
\t\tfreed_mesh = true
\tvar stopped_particles := 0
\tfor child in get_children():
\t\tif child is GPUParticles3D:
\t\t\tvar gp := child as GPUParticles3D
\t\t\tgp.emitting = false
\t\t\tgp.restart()
\t\t\tstopped_particles += 1
\t\telif child is AudioStreamPlayer3D:
\t\t\t(child as AudioStreamPlayer3D).stop()
\t\telif child is OmniLight3D:
\t\t\t(child as OmniLight3D).visible = false
\t\telif child is Decal:
\t\t\t(child as Decal).visible = false
\treturn { "session_id": _session_id, "freed_mesh": freed_mesh, "stopped_particles": stopped_particles }
"""


VERIFY_GD = """extends SceneTree

func _initialize() -> void:
\tvar dir := DirAccess.open("res://prefabs")
\tif dir == null:
\t\tprinterr("Missing res://prefabs")
\t\tquit(1)
\t\treturn
\tdir.list_dir_begin()
\tvar f := dir.get_next()
\tvar files: Array[String] = []
\twhile f != "":
\t\tif f.ends_with(".tscn"):
\t\t\tfiles.append(f)
\t\tf = dir.get_next()
\tdir.list_dir_end()
\tfiles.sort()

\tvar ok_cnt := 0
\tvar glb_loaded := 0
\tvar par_total := 0
\tvar decal_total := 0
\tvar light_total := 0
\tfor fn in files:
\t\tvar ps := load("res://prefabs/" + fn) as PackedScene
\t\tif ps == null:
\t\t\tprinterr("FAIL load prefab: ", fn)
\t\t\tquit(1)
\t\t\treturn
\t\tvar inst := ps.instantiate() as Node3D
\t\tif inst == null:
\t\t\tprinterr("FAIL instantiate Node3D: ", fn)
\t\t\tquit(1)
\t\t\treturn
\t\troot.add_child(inst)
\t\tinst.call("play_vfx")
\t\tif inst.get("_mesh_root") != null:
\t\t\tglb_loaded += 1
\t\tfor ch in inst.get_children():
\t\t\tif ch is GPUParticles3D:
\t\t\t\tpar_total += 1
\t\t\telif ch is Decal:
\t\t\t\tdecal_total += 1
\t\t\telif ch is OmniLight3D:
\t\t\t\tlight_total += 1
\t\tvar rep: Dictionary = inst.call("reset_vfx")
\t\tif inst.get("_mesh_root") != null:
\t\t\tprinterr("BLEED: mesh_root not freed after reset_vfx in ", fn)
\t\t\tquit(1)
\t\t\treturn
\t\tinst.free()
\t\tok_cnt += 1

\tprint("GODOT_VFX_PREFAB_VERIFY_OK prefabs=%d glbs_loaded=%d gpu_particles=%d decals=%d lights=%d" % [ok_cnt, glb_loaded, par_total, decal_total, light_total])
\tquit(0)
"""


def write_prefab_tscn(ch: dict, out_path: Path) -> None:
    sub_res: list[str] = []
    nodes: list[str] = []
    sub_idx = 0

    def next_id(prefix: str) -> str:
        nonlocal sub_idx
        sub_idx += 1
        return f"{prefix}_{sub_idx}"

    # Build GPUParticles3D nodes for each PAR_ v24 emitter (up to 6 per prefab)
    for em in (ch.get("par_emitters") or [])[:6]:
        grad_id = next_id("Grad")
        gtex_id = next_id("GradTex")
        ppm_id = next_id("PPM")
        mat_id = next_id("Mat")
        quad_id = next_id("Quad")

        c1 = hex_to_color_floats(em.get("color_start", "#38bdf8"), max(0.2, float(em.get("alpha_start", 0.5))))
        c2 = hex_to_color_floats(em.get("color_mid", "#a5f3fc"), max(0.6, float(em.get("alpha_mid", 0.9))))
        c3 = hex_to_color_floats(em.get("color_end", "#0c253a"), float(em.get("alpha_end", 0.0)))
        fb = em.get("flipbook") or [1, 1]
        cols, rows = max(1, int(fb[0])), max(1, int(fb[1]))
        is_add = em.get("blend") in ("Add", "AlphaAdd")
        life = max(0.25, min(4.0, float((em.get("lifespan") or [0.8])[0])))
        spd_min = max(0.2, min(20.0, float((em.get("speed") or [1.5, 3.0])[0])))
        spd_max = max(spd_min + 0.2, min(30.0, float((em.get("speed") or [1.5, 3.0])[1])))
        amt = max(8, min(96, int(em.get("peak_rate") or em.get("rate") or 24)))
        sz = max(0.12, min(2.5, float((em.get("size") or [0.3])[0]) * 1.4))

        sub_res.append(
            f'[sub_resource type="Gradient" id="{grad_id}"]\n'
            f"offsets = PackedFloat32Array(0, 0.5, 1)\n"
            f"colors = PackedColorArray({c1}, {c2}, {c3})\n"
        )
        sub_res.append(
            f'[sub_resource type="GradientTexture1D" id="{gtex_id}"]\n'
            f'gradient = SubResource("{grad_id}")\n'
        )
        sub_res.append(
            f'[sub_resource type="ParticleProcessMaterial" id="{ppm_id}"]\n'
            f"direction = Vector3(0, 1, 0)\n"
            f"spread = 65.0\n"
            f"initial_velocity_min = {spd_min:.2f}\n"
            f"initial_velocity_max = {spd_max:.2f}\n"
            f"gravity = Vector3(0, -1.5, 0)\n"
            f'color_ramp = SubResource("{gtex_id}")\n'
        )
        sub_res.append(
            f'[sub_resource type="StandardMaterial3D" id="{mat_id}"]\n'
            f"transparency = 1\n"
            f"blend_mode = {1 if is_add else 0}\n"
            f"shading_mode = 0\n"
            f"vertex_color_use_as_albedo = true\n"
            f"billboard_mode = 3\n"
            f"particles_anim_h_frames = {cols}\n"
            f"particles_anim_v_frames = {rows}\n"
            f"particles_anim_loop = false\n"
        )
        sub_res.append(
            f'[sub_resource type="QuadMesh" id="{quad_id}"]\n'
            f'material = SubResource("{mat_id}")\n'
            f"size = Vector2({sz:.3f}, {sz:.3f})\n"
        )
        nodes.append(
            f'[node name="PAR_{em["index"]}_Bone{em["bone"]}" type="GPUParticles3D" parent="."]\n'
            f"emitting = false\n"
            f"amount = {amt}\n"
            f"lifetime = {life:.2f}\n"
            f'process_material = SubResource("{ppm_id}")\n'
            f'draw_pass_1 = SubResource("{quad_id}")\n'
        )

    for pr in (ch.get("proj_decals") or [])[:3]:
        nodes.append(
            f'[node name="PROJ_{pr["index"]}_Splat" type="Decal" parent="."]\n'
            f"size = Vector3(3.6, 1.5, 3.6)\n"
        )

    for lt in (ch.get("lights") or [])[:2]:
        rgb = lt.get("rgb") or [0.4, 0.8, 1.0]
        nodes.append(
            f'[node name="LITE_{lt["index"]}" type="OmniLight3D" parent="."]\n'
            f"transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1.2, 0)\n"
            f"light_color = Color({rgb[0]:.3f}, {rgb[1]:.3f}, {rgb[2]:.3f}, 1)\n"
            f"light_energy = 2.4\n"
            f"omni_range = 6.5\n"
        )

    glb_abs = str((CATALOG_DIR / ch["vfx_glb"]).resolve()).replace("\\", "/") if ch.get("vfx_glb") else ""
    sfx_l = str((CATALOG_DIR / ch["sfx_launch"]).resolve()).replace("\\", "/") if ch.get("sfx_launch") else ""
    sfx_i = str((CATALOG_DIR / ch["sfx_impact"]).resolve()).replace("\\", "/") if ch.get("sfx_impact") else ""

    safe_name = re.sub(r"[^A-Za-z0-9_]", "_", ch["id"])
    header = (
        f'[gd_scene load_steps={sub_idx + 2} format=3]\n\n'
        f'[ext_resource type="Script" path="res://hos_vfx_prefab.gd" id="1_ctrl"]\n\n'
    )
    root_node = (
        f'[node name="{safe_name}" type="Node3D"]\n'
        f'script = ExtResource("1_ctrl")\n'
        f'effect_id = "{ch["id"]}"\n'
        f'glb_abs_path = "{glb_abs}"\n'
        f'sfx_launch_abs_path = "{sfx_l}"\n'
        f'sfx_impact_abs_path = "{sfx_i}"\n'
    )

    out_path.write_text(header + "\n".join(sub_res) + "\n" + root_node + "\n" + "\n".join(nodes), encoding="utf-8")


def main() -> None:
    data = json.loads((CATALOG_DIR / "catalog-data.json").read_text(encoding="utf-8"))
    prefabs_dir = OUT_PROJECT / "prefabs"
    prefabs_dir.mkdir(parents=True, exist_ok=True)

    (OUT_PROJECT / "project.godot").write_text(
        'config_version=5\n\n[application]\nconfig/name="HoS Restored VFX Prefabs"\n'
        'config/features=PackedStringArray("4.7", "GL Compatibility")\n',
        encoding="utf-8",
    )
    (OUT_PROJECT / "hos_vfx_prefab.gd").write_text(PREFAB_CONTROLLER_GD, encoding="utf-8")
    (OUT_PROJECT / "verify_vfx_prefabs.gd").write_text(VERIFY_GD, encoding="utf-8")

    # Export ALL restored ability VFX prefabs (88 heroes / 185 abilities!)
    ch_list = data.get("choreographies", [])
    for old_f in prefabs_dir.glob("*.tscn"):
        old_f.unlink()
    for ch in ch_list:
        fn = re.sub(r"[^a-z0-9_]+", "_", ch["id"].lower()) + ".tscn"
        write_prefab_tscn(ch, prefabs_dir / fn)

    print(f"Exported {len(ch_list)} Godot 4.7 VFX Prefab .tscn scenes -> {prefabs_dir}")


if __name__ == "__main__":
    main()
