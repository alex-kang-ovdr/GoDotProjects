# PlayForge Custom Fork Web Export Template Release SCons Profile (nothreads, SIMD128)
# Used for games/forge-*/Web/index.wasm (19 PlayForge web games).
# Keeps all gameplay modules (jolt_physics, playforge_core, gltf, enet, websocket, webrtc, etc.)
# while enforcing global XR/VR & CameraServer disable invariants from tools/engine/engine-ssot.json.
#
# Usage (from godot-engine with emsdk 4.0.11+ activated):
#   scons platform=web target=template_release arch=wasm32 profile=<path>/web_template_release.py -j20

platform = "web"
target = "template_release"
arch = "wasm32"
threads = "no"
wasm_simd = "yes"
optimize = "size_extra"
lto = "none"
debug_symbols = "no"
use_assertions = "no"
dlink_enabled = "no"
use_closure_compiler = "no"

# Global Engine SSOT Invariants (tools/engine/engine-ssot.json)
openxr = "no"
module_playforge_core_enabled = "yes"
module_openxr_enabled = "no"
module_webxr_enabled = "no"
module_mobile_vr_enabled = "no"
module_camera_enabled = "no"
