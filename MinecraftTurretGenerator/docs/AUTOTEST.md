# Autotest guide

## Run

From this project directory:

```powershell
.\Run-Autotest-Silent.bat
```

The batch file launches Godot with `--headless`, redirects engine output to `Saved/autotest.log`, and prints only the pass marker on success. On failure it prints the full log and returns a non-zero exit code.

## Checks

`tests/autotest.gd` verifies:

- exactly 20 catalog entries exist;
- every entry has a unique name;
- every entry has a source label, shape, and three-color palette;
- the main scene loads;
- the fallback font initializes;
- the first blueprint is selected on startup.

This is a data and boot smoke test, not a replacement for the visual checklist. Run the manual test after changing draw code, window layout, or input behavior.

