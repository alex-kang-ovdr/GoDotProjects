# Manual test checklist

Run `Run-Manual-Test.bat`. The launcher prints this checklist and then starts the Godot game.

## Startup

- [ ] The project opens without a missing-scene error.
- [ ] The header reads `MINECRAFT STYLE // DEFENSE TURRET GENERATOR`.
- [ ] The left preview shows a block-built turret on a grass grid.
- [ ] The right side shows weapon, role, three stat bars, tags, and a 20-entry catalog.

## Catalog interaction

- [ ] Click at least three catalog tiles; the name, source, palette, stats, description, and preview all change.
- [ ] Click `GENERATE RANDOM`; a different blueprint loads and the status message updates.
- [ ] Click `PREVIOUS` and `NEXT`; selection wraps from entry 1 to entry 20 and back.
- [ ] Press `LEFT` and `RIGHT`; selection changes without requiring a mouse click.
- [ ] Press `1` through `9`; the corresponding quick-select entries load.
- [ ] Move the pointer over catalog tiles; the hovered tile highlights.

## Visual sanity

- [ ] Preview shapes render with no missing or stretched pieces.
- [ ] Animated orb/eye cores visibly pulse while the game is open.
- [ ] Text remains inside the panel at the default 1280x720 window size.
- [ ] Close the game normally and confirm no crash dialog appears.

## Acceptance result

Pass if all startup, catalog, and visual sanity checks succeed. Record any failure with the selected blueprint name and a screenshot before changing the data table.

