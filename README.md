# Minecraft Defense: Turret Foundry

A self-contained Godot 4 top-down prototype for a Minecraft-inspired tower-defense building loop. The project uses procedural drawing only, so it can be opened and played without importing art assets.

## Run

Open `MinecraftDefenseGodot/project.godot` with Godot 4.7+ and press **Play**. The project is also runnable from PowerShell:

```powershell
godot --path MinecraftDefenseGodot
```

## Controls

- `1`-`4`: choose Arrow Turret, Redstone Cannon, Frost Lantern, or Cobble Barrier.
- Left click an empty grid cell: build the selected block.
- Left click a placed block: inspect it.
- Right click a placed block: sell it for a 50% material refund.
- `U`: upgrade the selected block (the panel button also works).
- `Space`: launch the next wave early; waves also auto-launch after the timer.
- `R`: restart after victory or defeat.

## Feature slice

- Four buildable Minecraft-style block blueprints with material costs.
- Three auto-targeting turret behaviors: fast arrow, heavy splash cannon, and slowing frost.
- Lane-blocking cobble barriers with enemy attack damage and visible health bars.
- Eight escalating waves, brute mobs, beacon lives, salvage rewards, upgrades, selling, and a victory state.
- Procedural pixel/block presentation rendered in GDScript; no external assets required.

