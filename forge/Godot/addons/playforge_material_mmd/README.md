# PlayForge Material · MMD (`playforge_material_mmd`)

Standalone Godot 4.7.2 addon for Cartoon / MMD character rendering parity between **Blender 4.3 EEVEE Next**, **(drop-in) Marmoset Toolbag**, and **Godot 4.7.2**.

## Migrated Foundations
- **`runtime/mmd_studio.gd` (`MmdMaterialStudio`)**: Migrated from `UnrealMaterial` (`studio.gd`) with `PRESET_BLENDER_TOON_PARITY` (`BG_COLOR`, `TONE_MAPPER_LINEAR`, exact Blender `KeySun` basis) plus `UE4 Studio`, `Dramatic Rim`, and `Neutral Lab` presets and debug views (`0=Final Lit`, `1=Albedo`, `2=Lighting`, `3=Detail`).
- **`runtime/mmd_material_binder.gd` (`MmdMaterialBinder`)**: Patterned on `UnrealMaterialBinder` with manifest loading, original material preservation/rollback, and live shader style switching.
- **`shaders/mmd_anime_4tone.gdshader` & `shaders/mmd_vrm_mtoon.gdshader`**: Migrated from `playforge_material_fortlab` (`ml_anime_shading`, `ml_vrm_mtoon`) and extended with `albedo_tex` + `debug_view_mode`.
- **`shaders/npr_common.gdshaderinc`**: Synced from `Godot-Refactoring-Rendering/playforge/rendering/_shared_src/npr_common.gdshaderinc`.

## Shaders
- `mmd_toon.gdshader`: Analytical Blender EEVEE Next `ShaderToRGB` toon parity (opaque, double-sided normal flip).
- `mmd_toon_alpha.gdshader`: Same equation with smooth alpha blending for eyelashes/blush/highlights/lenses, plus optional `clip_tex` scissor cutout mode.
- `mmd_outline.gdshader`: Inverted-hull outline matching Blender `SOLIDIFY` / `bmesh` offset and linear ink color.
- `mmd_anime_4tone.gdshader`: 4-tone cel ramp + anisotropic hair/cloth highlight.
- `mmd_vrm_mtoon.gdshader`: MToon shade shift/toony + procedural spherical MatCap + rim.

## Verification
```sh
godot --headless --path forge/Godot --script res://tests/mmd_material/test_mmd_studio.gd
godot --headless --path forge/Godot --script res://tests/mmd_material/test_mmd_binder.gd
```


## HM hair in MMD Studio

Open the Godot-Material-MMD project, select Kiana HoF, Blender Toon Parity and the Face camera. The first hair option automatically shows **Hair · HM** when a mapped surface is bound. Off restores the standard shading. Ellipsoid and UV Bitangent select the older gloss methods. Auto leaves unmapped characters unchanged.

The bundled linear map matches only the Kiana HoF manifest entry `Mat_24_Mat_24`. For another model, set `role` to `hair` and `hair_hm_map` to a manifest-relative PNG on its opaque hair material. Use the model's own UVs, with R for the highlight pattern and G for growth. The binder also accepts the corresponding texture via the external texture dictionary. Use linear, uncompressed data without mipmaps.

Use `hair_gloss_enabled = true` and `hair_gloss_mode = 2` in the binder, or `hair_gloss=1&hg_mode=2` for the live renderer. Missing maps in explicit mode 2 use the ellipsoid fallback. Strength 0.65 corresponds to HM intensity 0.48. Shift −0.10 corresponds to UV displacement 0.002. HM reserves brightness headroom on the mapped cel layer and keeps the existing ink and face passes. The 4×4 sampling interval contracts to 0.16 in the mid shot and returns to 0.43 at distance.

Run `--script res://tools/check_hm_hair.gd -- <output-directory>` in the MMD project with the local MMD asset catalog installed. The test uses 13 camera positions, checks the isolated band and switches models. The original shader is by Weytant. Keep [the author's notice](README_by_Weytant.txt) with shared copies.
