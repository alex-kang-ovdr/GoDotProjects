# Minecraft Style Defense Turret Generator

This is a separate Godot 4 project for generating block-built defense turret concepts. It contains 20 popular anime/game-inspired blueprints, each represented as original procedural Minecraft-style geometry and a color palette. No external art assets are included.

## Run

Open `MinecraftTurretGenerator/project.godot` in Godot 4.7+ and press **Play**, or run:

```powershell
godot --path MinecraftTurretGenerator
```

Windows launchers are included:

- `MinecraftTurretGenerator\Run-Game.bat`: launch the project normally.
- `MinecraftTurretGenerator\Run-Autotest-Silent.bat`: run the headless smoke test and write `Saved\autotest.log`.
- `MinecraftTurretGenerator\Run-Manual-Test.bat`: print the manual checklist, then launch the game.

## Generator controls

- Click a catalog tile to load one of the 20 blueprint concepts.
- Click **GENERATE RANDOM** or press `R` to choose another design.
- Use **Previous / Next**, the left/right arrow keys, or `1`-`9` for quick selection.

## Catalog

The catalog includes fan-made, procedural concepts inspired by Naruto, One Piece, Dragon Ball, Sailor Moon, Gundam, Evangelion, Attack on Titan, My Hero Academia, Bleach, Jujutsu Kaisen, Pokémon, The Legend of Zelda, Metroid, Halo, Portal, Team Fortress 2, Terraria, Plants vs. Zombies, Bloons, and Borderlands.

The project is intentionally asset-free: names, palettes, stats, and descriptions are data, while every preview shape is drawn with Godot primitives. That makes it easy to replace the inspiration labels with original IP, add more entries, or connect the catalog to a real tower-defense build system later.

See [project documentation](MinecraftTurretGenerator/docs/README.md) and [references](MinecraftTurretGenerator/References/README.md) for the design notes, test plan, and inspiration map.
