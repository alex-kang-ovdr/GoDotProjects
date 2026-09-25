# Project structure

```text
MinecraftTurretGenerator/
├── project.godot
├── Run-Game.bat
├── Run-Autotest-Silent.bat
├── Run-Manual-Test.bat
├── scenes/
│   └── main.tscn
├── scripts/
│   └── main.gd
├── tests/
│   └── autotest.gd
├── docs/
│   ├── README.md
│   ├── GAME_DESIGN.md
│   ├── MANUAL_TEST.md
│   ├── AUTOTEST.md
│   └── PROJECT_STRUCTURE.md
└── References/
    ├── README.md
    └── TURRET_INSPIRATION.md
```

`main.gd` owns the catalog, procedural drawing, UI, and input because the generator is intentionally small and asset-free. If the catalog grows, move the data into JSON or `.tres` resources without changing the preview grammar.

