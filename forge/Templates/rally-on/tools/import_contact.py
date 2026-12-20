"""Build the Godot state table from an extracted RallyOn and Contact66 handoff.

py -3 tools/import_contact.py <RallyOn source directory> <Contact66 directory>
"""
import argparse
import base64
import json
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
FPS = 60  # Contact66 sampling rate. The review page plays at half speed.
RIGS = ("GrayChan", "Kano", "ODA")


def data_file(path):
    # Only read the first JSON object. Never evaluate the review page scripts.
    raw = path.read_text(encoding="utf-8-sig").split("=", 1)[1].lstrip()
    return json.JSONDecoder().raw_decode(raw)[0]


def convert(folder, tracks, rotations):
    st = json.loads((folder / "graph.st.json").read_text(encoding="utf-8-sig"))
    bt = json.loads((folder / "graph.bt.json").read_text(encoding="utf-8-sig"))
    names = {uid: st["states"][uid]["name"] for uid in st["stateOrder"]}
    if len(names) != 66 or set(names.values()) != set(tracks) or len(tracks) != 66:
        raise ValueError(f"{folder.name}: state/track mismatch")
    states = {}
    for uid, name in names.items():
        node = st["states"][uid]
        count = len(tracks[name]["xyz"])
        # Each frame contains 15 three-by-three int16 rotation matrices.
        if count < 2 or len(base64.b64decode(rotations[name], validate=True)) != count * 270:
            raise ValueError(f"{folder.name}/{name}: invalid rotation frames")
        states[name] = dict(frames=count, duration=(count - 1) / FPS,
                            loop=node["loop"], rate=node["rate"], blend_in=node["blendIn"],
                            start_time=node["startTime"], after=0, to="")
    for uid in st["transitionOrder"]:
        edge = st["transitions"][uid]
        state = states[names[edge["from"]]]
        if state["to"] or edge["condition"] or not edge["expected"]:
            raise ValueError(f"{folder.name}: unsupported transition {uid}")
        state.update(after=edge["after"], to=names[edge["to"]])

    events = {}
    showcase = []
    condition = ""
    for uid in bt["preorder"]:
        node = bt["nodes"][uid]
        if node["type"] == "Sequence":
            condition = ""
        elif node["type"] == "Condition":
            condition = node["condition"]
        elif node["type"] == "PlayState" and node["depth"] == 2:
            name = names[node["state"]]
            if condition == "Showcase":
                showcase.append(dict(state=name, seconds=node["seconds"]))
            elif condition.startswith("Play") and condition not in events:
                events[condition] = name
            else:
                raise ValueError(f"{folder.name}: unexpected condition {condition}")
    if set(events.values()) != set(states):
        raise ValueError(f"{folder.name}: missing play events")
    return dict(initial=names[st["initial"]], events=events, states=states, showcase=showcase)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("contact", type=Path)
    args = parser.parse_args()
    tracks = data_file(args.contact / "tracks.js")
    rotations = data_file(args.contact / "rotation.js")
    meshes = data_file(args.contact / "mesh.js")
    characters = {}
    for rig in RIGS:
        if not meshes[rig]["verts"] or not meshes[rig]["indices"]:
            raise ValueError(f"{rig}: missing mesh")
        folder = args.source / "MotionGraphs" / ("RallyOn_" + rig)
        characters[rig] = convert(folder, tracks[rig], rotations[rig]["frames"])
    assets = ROOT / ".local-assets" / "Contact66"
    assets.mkdir(parents=True, exist_ok=True)
    for filename in ("mesh.js", "tracks.js", "rotation.js"):
        shutil.copyfile(args.contact / filename, assets / filename)
    table = dict(fps=FPS, characters=characters)
    (ROOT / "Maps" / "Contact66.json").write_text(
        json.dumps(table, indent=2) + "\n", encoding="utf-8", newline="\n")
    print("Contact66: 3 rigs, 198 states and play events verified")


if __name__ == "__main__":
    main()
