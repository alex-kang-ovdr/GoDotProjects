# Palworld reference notes

The site is a small fan-made recreation using locally authored geometry. It is not the original Palworld runtime. Character identities and representative mechanics were checked against the following public references on 2026-12-06. Combat damage, range, timing, world scale, farm times and the base capture probability remain browser-prototype tuning.

- [Pocketpair — Palworld](https://pocketpair.jp/en/games-en/palworld-en/): official visual direction, public character illustrations, survival/capture/base-building overview.
- [Character-art provenance](dist/assets/pals/sources.json): precise portrait sources and the distinction between official imagery and new SVG artwork.
- [Inven — Palworld Paldeck](https://palworld.inven.co.kr/db/): the earlier six-species implementation's Korean names and work suitability. The current complete catalog uses the PalDB snapshot and original identifiers documented below.
- [Palpedia — Elements](https://palworld.wiki.gg/wiki/Elements): elemental strengths, resistances and the same-element attack bonus.
- [Palpedia — Capture Power](https://palworld.wiki.gg/wiki/Capture_Power): one catch outcome roll, two shake animations, early escape, back-throw bounce protection and status effects. Our base chance formula is simplified and is not advertised as the original formula.
- [Palpedia — Active Skills](https://palworld.wiki.gg/wiki/Active_Skills): Air Cannon, Ignis Blast, Ignis Breath, Wind Cutter, Aqua Gun and Ice Missile identities. Bubble Blast remains a skill-fruit variant, not Pengullet's default natural attack.

The existing `wool`, `fox`, `sprout`, `water`, `dragon` save IDs now represent Lamball, Foxparks, Lifmunk, Pengullet and Chillet. Cattiva uses the new `cat` ID. Existing saves remain loadable. Original-game artwork and character designs are © Pocketpair, Inc.

## Complete roster expansion

Snapshot retrieved on 2026-12-06:

- [PalDB English roster](https://paldb.cc/en/Pals) and [Korean roster](https://paldb.cc/ko/Pals): 299 entries joined by original game identifier, bilingual names, elements, work suitability and original portrait URLs.
- [PalCalc model database](https://raw.githubusercontent.com/tylercamp/palcalc/main/PalCalc.Model/db.json), database v28, MIT: original stats, Korean names, work levels and natural active-skill learnsets. Its 299 entries overlap PalDB in 298 entries. The union adds PalDB's WorldTreeDragon/Astralym and PalCalc's PlantSlime_Flower/Gumoss flower form for 300 runtime entries. The MIT notice ships with the data provenance.
- [Partner skills](https://paldb.cc/ko/Partner_Skill): Korean partner-skill names shown as reference information, not advertised as implemented partner abilities.
- [Astralym](https://paldb.cc/ko/Astralym): source fields for elements and work suitability are missing and stay explicitly unrecorded.
- [Gumoss](https://paldb.cc/ko/Gumoss): the documented flower form uses the ordinary Gumoss inventory icon; the extra 3D flower and UI badge identify the form without inventing distinct original artwork.
- [Status effects](https://palworld.wiki.gg/wiki/Status_Effects): electrify interrupts movement/actions, muddy slows movement, blind changes aiming/visibility, and poison deals periodic damage. Durations, chances and damage remain browser tuning.

The shipped provenance manifest lists the URL, size and SHA-256 for every original portrait. 299 unique files total 1,116,852 bytes; the flower form shares one of them. No external image requests are required at runtime. Geometry and motion are newly authored approximations; original skeletal meshes, materials, rigs and animation clips were not imported.
