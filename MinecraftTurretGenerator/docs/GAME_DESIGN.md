# Game design: Minecraft Style Defense Turret Generator

## Goal

This project is a fast concept generator for block-built defense turrets. A user browses a curated catalog, loads a blueprint, and sees how its palette, weapon identity, role, and silhouette translate into a Minecraft-style construction.

It is deliberately a separate project from the playable defense prototype. This project is for concept generation and catalog iteration; the other project is for placing and fighting with turrets.

## Core loop

1. Choose a catalog entry or press `R` to generate a random entry.
2. Inspect the procedural block preview.
3. Compare power, range, fire rate, tier, source inspiration, and tags.
4. Use arrow keys or `Previous` / `Next` to browse adjacent entries.
5. Use the data in `scripts/main.gd` as a seed for future build recipes, enemy counters, or actual turret scenes.

## Visual rules

- All preview art is drawn with Godot primitives at runtime.
- The preview uses chunky rectangles, pixel accents, layered bands, rivets, and a block floor.
- Every blueprint has three palette colors: main material, secondary material, and energy/accent color.
- Shapes are reusable construction grammars: orb, cannon, beam, crystal, mech, blade, fist, shrine, eye, sentry, and plant.

## Catalog data

Each entry in `TURRETS` contains:

- `name`: display name.
- `source`: fan-made inspiration label.
- `shape`: procedural silhouette grammar.
- `colors`: three hex colors used by the preview.
- `weapon`, `role`, `tier`: design metadata.
- `power`, `range`, `rate`: normalized concept stats from 0 to 100.
- `description`, `tags`: UI copy and search-ready metadata.

To add a blueprint, append one dictionary to `TURRETS`. The catalog UI, keyboard navigation, and the autotest will include it automatically, but the autotest currently expects the designed baseline of exactly 20 entries.

## IP and asset boundary

The catalog uses recognizable inspiration labels for prototyping, but the project contains no imported character art, logos, audio, ripped models, or copyrighted game assets. For a commercial release, replace the labels with original factions and rename the concepts before distribution.

