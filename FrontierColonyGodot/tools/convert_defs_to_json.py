#!/usr/bin/env python3
"""Extract RimWorld XML Defs from Defs.zip and convert them to Godot-ready JSON.

Outputs:
  <output>/manifest.json          Master index with counts, file paths, and conversion stats
  <output>/by_type/<DefType>.json Inheritance-resolved concrete Defs indexed by defName
  <output>/catalog/<domain>.json  Godot gameplay-focused normalized domain catalogs:
                                  buildings, resources, weapons, apparel, plants,
                                  races, recipes, research, terrains, biomes
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# RimWorld Core XML tag-case typos that map to canonical Def types.
TAG_CASE_NORMALIZATION = {
    "BackStoryDef": "BackstoryDef",
    "jobDef": "JobDef",
}

# Leaf tags whose text must always remain a String (never coerced to bool/number/vector/range).
STRING_ONLY_TAGS = frozenset({
    "defName",
    "label",
    "labelShort",
    "labelPlural",
    "labelMale",
    "labelFemale",
    "labelNoun",
    "labelNounPretty",
    "description",
    "title",
    "titleShort",
    "titleFemale",
    "titleShortFemale",
    "texPath",
    "clipPath",
    "iconPath",
    "uiIconPath",
    "graphicClass",
    "thingClass",
    "driverClass",
    "giverClass",
    "workerClass",
    "hediffClass",
    "thoughtClass",
    "reportString",
    "gerund",
    "verb",
    "baseDesc",
    "slot",
    "shaderType",
    "tab",
})

# Tags that represent empty object structs when self-closing (e.g. <ingestible />).
EMPTY_OBJECT_TAGS = frozenset({
    "ingestible",
    "skyfaller",
    "building",
    "plant",
    "race",
    "apparel",
    "stuffProps",
    "recipeMaker",
    "graphicData",
})

# Tags that represent empty lists when self-closing (e.g. <subSounds />, <weaponTags />).
EMPTY_LIST_TAGS = frozenset({
    "subSounds",
    "weaponTags",
    "blockInteractionInitiationExcept",
    "blockInteractionRecipientExcept",
    "stages",
    "comps",
    "verbs",
    "tools",
    "thingCategories",
    "researchPrerequisites",
    "recipeUsers",
})

# Attributes that are inheritance directives (not copied down verbatim to children).
INHERITANCE_META_ATTRS = frozenset({"Name", "ParentName", "Abstract"})

RE_INT = re.compile(r"^-?(?:0|[1-9]\d*)$")
RE_FLOAT = re.compile(r"^-?(?:\d+\.\d+|\d+[eE][+-]?\d+|\d+\.\d+[eE][+-]?\d+)$")
RE_VEC = re.compile(
    r"^\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)"
    r"(?:\s*,\s*(-?\d+(?:\.\d+)?))?(?:\s*,\s*(-?\d+(?:\.\d+)?))?\s*\)$"
)
RE_RANGE = re.compile(r"^(-?\d+(?:\.\d+)?)~(-?\d+(?:\.\d+)?)$")


def parse_number(token: str) -> int | float:
    if RE_INT.match(token):
        return int(token)
    val = float(token)
    return int(val) if val.is_integer() and "." not in token and "e" not in token.lower() else val


def parse_scalar(text: str, tag: str) -> Any:
    raw = text.strip()
    if tag in STRING_ONLY_TAGS:
        return raw
    low = raw.lower()
    if low == "true":
        return True
    if low == "false":
        return False
    if RE_INT.match(raw):
        return int(raw)
    if RE_FLOAT.match(raw):
        return float(raw)
    m_vec = RE_VEC.match(raw)
    if m_vec:
        return [parse_number(g) for g in m_vec.groups() if g is not None]
    m_range = RE_RANGE.match(raw)
    if m_range:
        return {
            "min": parse_number(m_range.group(1)),
            "max": parse_number(m_range.group(2)),
        }
    return raw


def strip_dlc_elements(
    el: ET.Element,
    stats: dict[str, int],
    dlc_children_log: list[dict[str, Any]] | None = None,
    owner_ctx: tuple[str, str, str] | None = None,
    path_prefix: str = "",
) -> None:
    """Recursively remove child elements gated on unavailable DLCs (MayRequire / MayRequireAnyOf)."""
    to_remove = []
    for child in list(el):
        cur_path = f"{path_prefix}/{child.tag}" if path_prefix else child.tag
        if "MayRequire" in child.attrib or "MayRequireAnyOf" in child.attrib:
            to_remove.append((child, cur_path))
        else:
            strip_dlc_elements(child, stats, dlc_children_log, owner_ctx, cur_path)
    for child, cur_path in to_remove:
        if dlc_children_log is not None and owner_ctx is not None:
            def_type, def_id, src_file = owner_ctx
            dlc_children_log.append({
                "defType": def_type,
                "owner": def_id,
                "sourceFile": src_file,
                "path": cur_path,
                "mayRequire": child.attrib.get("MayRequire"),
                "mayRequireAnyOf": child.attrib.get("MayRequireAnyOf"),
                "value": element_to_json(child, def_type=def_type),
            })
        el.remove(child)
        stats["filtered_dlc_child_nodes"] += 1


def is_list_element(el: ET.Element) -> bool:
    return len(el) > 0 and all(c.tag == "li" for c in el)


def clone_element(el: ET.Element) -> ET.Element:
    return copy.deepcopy(el)


def merge_elements(parent: ET.Element, child: ET.Element, is_root: bool = False) -> ET.Element:
    """Apply RimWorld XmlInheritance merge semantics: parent <- child."""
    # IsNull="True" nullifies the node completely.
    if child.attrib.get("IsNull", "").lower() == "true":
        res = ET.Element(child.tag, {"IsNull": "True"})
        return res

    # Inherit="False" replaces parent node completely.
    if not is_root and child.attrib.get("Inherit", "").lower() == "false":
        res = clone_element(child)
        res.attrib.pop("Inherit", None)
        return res

    # Self-closing empty override (no children, no text, no Class) clears scalar/leaf parent.
    child_text = (child.text or "").strip()
    if not is_root and len(child) == 0 and not child_text and "Class" not in child.attrib:
        res = ET.Element(child.tag)
        for k, v in child.attrib.items():
            if k not in ("Inherit",):
                res.attrib[k] = v
        return res

    # Both lists (<li> containers): append child <li> items after parent <li> items.
    if not is_root and is_list_element(parent) and is_list_element(child):
        res = clone_element(parent)
        for k, v in child.attrib.items():
            if k != "Inherit":
                res.attrib[k] = v
        for li in child:
            res.append(clone_element(li))
        return res

    # Child is a leaf with text (or empty with Class): overwrite parent.
    if not is_root and len(child) == 0:
        res = clone_element(child)
        res.attrib.pop("Inherit", None)
        return res

    # Parent is a leaf (or empty) and child is a compound element: child replaces parent.
    if not is_root and len(parent) == 0:
        res = clone_element(child)
        res.attrib.pop("Inherit", None)
        return res

    # Both have non-li child elements: deep merge by tag name.
    res = ET.Element(child.tag)
    for k, v in parent.attrib.items():
        if is_root and k in INHERITANCE_META_ATTRS:
            continue
        if k != "Inherit":
            res.attrib[k] = v
    for k, v in child.attrib.items():
        if is_root and k in INHERITANCE_META_ATTRS:
            continue
        if k != "Inherit":
            res.attrib[k] = v

    # Preserve parent children in order, merging matching tags from child.
    # For tags that appear multiple times (e.g., descriptionHyperlinks/HediffDef),
    # treat them as appendable sequences unless Inherit="False" handled above.
    parent_tag_counts = Counter(c.tag for c in parent)
    child_tag_counts = Counter(c.tag for c in child)

    child_by_tag: dict[str, list[ET.Element]] = defaultdict(list)
    for c in child:
        child_by_tag[c.tag].append(c)

    consumed_tags: set[str] = set()
    for p_child in parent:
        tag = p_child.tag
        if tag in child_by_tag:
            if parent_tag_counts[tag] == 1 and child_tag_counts[tag] == 1:
                if tag not in consumed_tags:
                    res.append(merge_elements(p_child, child_by_tag[tag][0], is_root=False))
                    consumed_tags.add(tag)
            else:
                res.append(clone_element(p_child))
        else:
            res.append(clone_element(p_child))

    for c_child in child:
        tag = c_child.tag
        if tag in consumed_tags:
            continue
        res.append(clone_element(c_child))

    return res


def element_to_json(el: ET.Element, def_type: str = "", parent_tag: str = "") -> Any:
    """Convert an inheritance-resolved XML element into Godot-friendly JSON types."""
    if el.attrib.get("IsNull", "").lower() == "true":
        return None

    cls_name = el.attrib.get("Class")
    may_req = el.attrib.get("MayRequire")
    may_req_any = el.attrib.get("MayRequireAnyOf")
    text = (el.text or "").strip()

    # Special case 1: descriptionHyperlinks -> uniform array of {defType, defName}
    if el.tag == "descriptionHyperlinks":
        links = []
        for child in el:
            entry: dict[str, Any] = {
                "defType": child.tag,
                "defName": (child.text or "").strip(),
            }
            if "MayRequire" in child.attrib:
                entry["_mayRequire"] = child.attrib["MayRequire"]
            if "MayRequireAnyOf" in child.attrib:
                entry["_mayRequireAnyOf"] = child.attrib["MayRequireAnyOf"]
            links.append(entry)
        return links

    # Special case 2: PrefabDef.things -> uniform array of {thingDef, ...props}
    if def_type == "PrefabDef" and el.tag == "things":
        items = []
        for child in el:
            val = element_to_json(child, def_type=def_type, parent_tag=el.tag)
            if isinstance(val, dict):
                entry = {"thingDef": child.tag}
                entry.update(val)
            else:
                entry = {"thingDef": child.tag, "value": val}
            items.append(entry)
        return items

    # Leaf element (no child elements)
    if len(el) == 0:
        if cls_name:
            obj: dict[str, Any] = {"_class": cls_name}
            if text:
                obj["_value"] = parse_scalar(text, el.tag)
            if may_req:
                obj["_mayRequire"] = may_req
            if may_req_any:
                obj["_mayRequireAnyOf"] = may_req_any
            return obj
        if text:
            return parse_scalar(text, el.tag)
        # Empty element without Class or text
        if el.tag == "li" or el.tag in EMPTY_OBJECT_TAGS:
            return {}
        if el.tag in EMPTY_LIST_TAGS:
            return []
        return None

    # List container (all children are <li>)
    if is_list_element(el):
        arr = [element_to_json(li, def_type=def_type, parent_tag=el.tag) for li in el]
        if cls_name:
            return {"_class": cls_name, "items": arr}
        return arr

    # Dictionary/Object container
    obj = {}
    if cls_name:
        obj["_class"] = cls_name
    if may_req:
        obj["_mayRequire"] = may_req
    if may_req_any:
        obj["_mayRequireAnyOf"] = may_req_any

    tag_counts = Counter(c.tag for c in el)
    for child in el:
        val = element_to_json(child, def_type=def_type, parent_tag=el.tag)
        if tag_counts[child.tag] > 1:
            if child.tag not in obj:
                obj[child.tag] = []
            obj[child.tag].append(val)
        else:
            obj[child.tag] = val
    return obj


def normalize_def_type(tag: str) -> str:
    return TAG_CASE_NORMALIZATION.get(tag, tag)


def find_comp(comps: Any, class_substr: str) -> dict[str, Any] | None:
    if not isinstance(comps, list):
        return None
    for comp in comps:
        if isinstance(comp, dict):
            cls = str(comp.get("_class", ""))
            if class_substr in cls:
                return comp
    return None


def build_catalogs(resolved_by_type: dict[str, dict[str, dict[str, Any]]]) -> dict[str, dict[str, Any]]:
    """Build Godot-friendly gameplay domain catalogs from resolved Defs."""
    thing_defs = resolved_by_type.get("ThingDef", {})
    recipe_defs = resolved_by_type.get("RecipeDef", {})
    research_defs = resolved_by_type.get("ResearchProjectDef", {})
    terrain_defs = resolved_by_type.get("TerrainDef", {})
    biome_defs = resolved_by_type.get("BiomeDef", {})

    buildings: dict[str, Any] = {}
    resources: dict[str, Any] = {}
    weapons: dict[str, Any] = {}
    apparel: dict[str, Any] = {}
    plants: dict[str, Any] = {}
    races: dict[str, Any] = {}
    recipes: dict[str, Any] = {}

    # Reverse-index ThingDef.recipes -> building workbenches vs pawn surgery targets.
    building_recipe_users: dict[str, set[str]] = defaultdict(set)
    pawn_recipe_targets: dict[str, set[str]] = defaultdict(set)
    for def_name, d in thing_defs.items():
        attached = d.get("recipes")
        if not isinstance(attached, list):
            continue
        cat = d.get("category")
        is_building = cat == "Building" or isinstance(d.get("building"), dict)
        is_pawn = cat == "Pawn" or isinstance(d.get("race"), dict)
        for rec_name in attached:
            if not isinstance(rec_name, str):
                continue
            if is_building:
                building_recipe_users[rec_name].add(def_name)
            elif is_pawn:
                pawn_recipe_targets[rec_name].add(def_name)

    for def_name, d in sorted(thing_defs.items()):
        cat = d.get("category")
        stat_bases = d.get("statBases") if isinstance(d.get("statBases"), dict) else {}
        comps = d.get("comps") if isinstance(d.get("comps"), list) else []

        # 1. Buildings
        if cat == "Building" or isinstance(d.get("building"), dict):
            power_comp = find_comp(comps, "CompProperties_Power")
            battery_comp = find_comp(comps, "CompProperties_Battery")
            refuel_comp = find_comp(comps, "CompProperties_Refuelable")
            heat_comp = find_comp(comps, "CompProperties_HeatPusher")
            temp_comp = find_comp(comps, "CompProperties_TempControl")

            power_info: dict[str, Any] = {}
            if power_comp:
                power_info["class"] = power_comp.get("_class")
                if "basePowerConsumption" in power_comp:
                    power_info["basePowerConsumption"] = power_comp["basePowerConsumption"]
                if "powerConsumption" in power_comp:
                    power_info["powerConsumption"] = power_comp["powerConsumption"]
                if "transmitsPower" in power_comp:
                    power_info["transmitsPower"] = power_comp["transmitsPower"]
            if battery_comp:
                power_info["storedEnergyMax"] = battery_comp.get("storedEnergyMax")
                power_info["efficiency"] = battery_comp.get("efficiency")

            entry: dict[str, Any] = {
                "defName": def_name,
                "label": d.get("label"),
                "description": d.get("description"),
                "category": cat,
                "designationCategory": d.get("designationCategory"),
                "size": d.get("size", [1, 1]),
                "passability": d.get("passability"),
                "fillPercent": d.get("fillPercent"),
                "costList": d.get("costList"),
                "costStuffCount": d.get("costStuffCount"),
                "stuffCategories": d.get("stuffCategories"),
                "workToBuild": stat_bases.get("WorkToBuild"),
                "maxHitPoints": stat_bases.get("MaxHitPoints"),
                "flammability": stat_bases.get("Flammability"),
                "beauty": stat_bases.get("Beauty"),
                "mass": stat_bases.get("Mass"),
                "researchPrerequisites": d.get("researchPrerequisites"),
                "terrainAffordanceNeeded": d.get("terrainAffordanceNeeded"),
                "canOverlapZones": d.get("canOverlapZones"),
                "rotatable": d.get("rotatable"),
                "recipes": d.get("recipes"),
                "building": d.get("building"),
            }
            if power_info:
                entry["power"] = power_info
            if refuel_comp:
                entry["refuelable"] = refuel_comp
            if heat_comp:
                entry["heatPusher"] = heat_comp
            if temp_comp:
                entry["tempControl"] = temp_comp
            if d.get("graphicData"):
                entry["graphicData"] = d.get("graphicData")
            buildings[def_name] = {k: v for k, v in entry.items() if v is not None}

        # 2. Plants
        elif cat == "Plant" or isinstance(d.get("plant"), dict):
            p = d.get("plant") if isinstance(d.get("plant"), dict) else {}
            entry = {
                "defName": def_name,
                "label": d.get("label"),
                "description": d.get("description"),
                "growDays": p.get("growDays"),
                "harvestedThingDef": p.get("harvestedThingDef"),
                "harvestYield": p.get("harvestYield"),
                "harvestWork": p.get("harvestWork"),
                "sowWork": p.get("sowWork"),
                "sowMinSkill": p.get("sowMinSkill"),
                "sowTags": p.get("sowTags"),
                "sowResearchPrerequisites": p.get("sowResearchPrerequisites"),
                "fertilityMin": p.get("fertilityMin"),
                "fertilitySensitivity": p.get("fertilitySensitivity"),
                "purpose": p.get("purpose"),
                "maxHitPoints": stat_bases.get("MaxHitPoints"),
                "nutrition": stat_bases.get("Nutrition"),
                "plant": p,
            }
            plants[def_name] = {k: v for k, v in entry.items() if v is not None}

        # 3. Races / Pawns
        elif cat == "Pawn" or isinstance(d.get("race"), dict):
            r = d.get("race") if isinstance(d.get("race"), dict) else {}
            entry = {
                "defName": def_name,
                "label": d.get("label"),
                "description": d.get("description"),
                "intelligence": r.get("intelligence"),
                "body": r.get("body"),
                "baseBodySize": r.get("baseBodySize"),
                "baseHealthScale": r.get("baseHealthScale"),
                "baseHungerRate": r.get("baseHungerRate"),
                "lifeExpectancy": r.get("lifeExpectancy"),
                "wildness": r.get("wildness"),
                "leatherDef": r.get("leatherDef"),
                "meatLabel": r.get("meatLabel"),
                "moveSpeed": stat_bases.get("MoveSpeed"),
                "marketValue": stat_bases.get("MarketValue"),
                "comfyTemperatureMin": stat_bases.get("ComfyTemperatureMin"),
                "comfyTemperatureMax": stat_bases.get("ComfyTemperatureMax"),
                "statBases": stat_bases or None,
            }
            races[def_name] = {k: v for k, v in entry.items() if v is not None}

        # 4. Apparel
        elif isinstance(d.get("apparel"), dict):
            a = d["apparel"]
            entry = {
                "defName": def_name,
                "label": d.get("label"),
                "description": d.get("description"),
                "techLevel": d.get("techLevel"),
                "thingCategories": d.get("thingCategories"),
                "costList": d.get("costList"),
                "costStuffCount": d.get("costStuffCount"),
                "stuffCategories": d.get("stuffCategories"),
                "statBases": stat_bases or None,
                "equippedStatOffsets": d.get("equippedStatOffsets"),
                "layers": a.get("layers"),
                "bodyPartGroups": a.get("bodyPartGroups"),
                "tags": a.get("tags"),
                "apparel": a,
                "recipeMaker": d.get("recipeMaker"),
            }
            apparel[def_name] = {k: v for k, v in entry.items() if v is not None}

        # 5. Weapons
        elif d.get("weaponClasses") or d.get("weaponTags") or d.get("equipmentType") == "Primary":
            entry = {
                "defName": def_name,
                "label": d.get("label"),
                "description": d.get("description"),
                "techLevel": d.get("techLevel"),
                "equipmentType": d.get("equipmentType"),
                "weaponClasses": d.get("weaponClasses"),
                "weaponTags": d.get("weaponTags"),
                "thingCategories": d.get("thingCategories"),
                "costList": d.get("costList"),
                "costStuffCount": d.get("costStuffCount"),
                "stuffCategories": d.get("stuffCategories"),
                "statBases": stat_bases or None,
                "equippedStatOffsets": d.get("equippedStatOffsets"),
                "verbs": d.get("verbs"),
                "tools": d.get("tools"),
                "recipeMaker": d.get("recipeMaker"),
            }
            weapons[def_name] = {k: v for k, v in entry.items() if v is not None}

        # 6. Resources & Items (raw materials, stuffable items, food, medicine, drugs, manufactured)
        elif cat == "Item":
            entry = {
                "defName": def_name,
                "label": d.get("label"),
                "description": d.get("description"),
                "category": cat,
                "thingCategories": d.get("thingCategories"),
                "stackLimit": d.get("stackLimit"),
                "marketValue": stat_bases.get("MarketValue"),
                "mass": stat_bases.get("Mass"),
                "maxHitPoints": stat_bases.get("MaxHitPoints"),
                "flammability": stat_bases.get("Flammability"),
                "deteriorationRate": stat_bases.get("DeteriorationRate"),
                "nutrition": stat_bases.get("Nutrition"),
                "statBases": stat_bases or None,
                "stuffProps": d.get("stuffProps"),
                "ingestible": d.get("ingestible"),
                "costList": d.get("costList"),
                "recipeMaker": d.get("recipeMaker"),
            }
            resources[def_name] = {k: v for k, v in entry.items() if v is not None}

        # Inline ThingDef.recipeMaker recipes
        rm = d.get("recipeMaker")
        if isinstance(rm, dict):
            recipe_id = f"Make_{def_name}"
            if recipe_id not in recipe_defs:
                prereqs: list[str] = []
                if isinstance(rm.get("researchPrerequisite"), str):
                    prereqs.append(rm["researchPrerequisite"])
                if isinstance(rm.get("researchPrerequisites"), list):
                    prereqs.extend(x for x in rm["researchPrerequisites"] if isinstance(x, str))
                work_amt = rm.get("workAmount")
                if work_amt is None:
                    work_amt = stat_bases.get("WorkToMake")
                rec_entry = {
                    "defName": recipe_id,
                    "sourceType": "ThingDef.recipeMaker",
                    "targetThingDef": def_name,
                    "label": d.get("label"),
                    "costList": d.get("costList"),
                    "costStuffCount": d.get("costStuffCount"),
                    "stuffCategories": d.get("stuffCategories"),
                    "products": {def_name: rm.get("productCount", 1)},
                    "recipeUsers": rm.get("recipeUsers"),
                    "workAmount": work_amt,
                    "workSpeedStat": rm.get("workSpeedStat"),
                    "workSkill": rm.get("workSkill"),
                    "skillRequirements": rm.get("skillRequirements"),
                    "researchPrerequisites": prereqs or None,
                    "unfinishedThingDef": rm.get("unfinishedThingDef"),
                }
                recipes[recipe_id] = {k: v for k, v in rec_entry.items() if v is not None}

    # Standalone RecipeDefs
    for def_name, r in sorted(recipe_defs.items()):
        prereqs = []
        if isinstance(r.get("researchPrerequisite"), str):
            prereqs.append(r["researchPrerequisite"])
        if isinstance(r.get("researchPrerequisites"), list):
            prereqs.extend(x for x in r["researchPrerequisites"] if isinstance(x, str))
        users_set: set[str] = set()
        if isinstance(r.get("recipeUsers"), list):
            users_set.update(x for x in r["recipeUsers"] if isinstance(x, str))
        users_set.update(building_recipe_users.get(def_name, ()))
        pawn_targets = sorted(pawn_recipe_targets.get(def_name, ()))
        rec_entry = {
            "defName": def_name,
            "sourceType": "RecipeDef",
            "label": r.get("label"),
            "description": r.get("description"),
            "jobString": r.get("jobString"),
            "ingredients": r.get("ingredients"),
            "fixedIngredientFilter": r.get("fixedIngredientFilter"),
            "products": r.get("products"),
            "recipeUsers": sorted(users_set) if users_set else None,
            "appliedOnPawns": pawn_targets or None,
            "workAmount": r.get("workAmount"),
            "workSpeedStat": r.get("workSpeedStat"),
            "workSkill": r.get("workSkill"),
            "skillRequirements": r.get("skillRequirements"),
            "researchPrerequisites": prereqs or None,
            "workerClass": r.get("workerClass"),
            "addsHediff": r.get("addsHediff"),
        }
        recipes[def_name] = {k: v for k, v in rec_entry.items() if v is not None}

    # Research
    research: dict[str, Any] = {}
    for def_name, r in sorted(research_defs.items()):
        entry = {
            "defName": def_name,
            "label": r.get("label"),
            "description": r.get("description"),
            "baseCost": r.get("baseCost"),
            "techLevel": r.get("techLevel"),
            "prerequisites": r.get("prerequisites"),
            "requiredResearchBuilding": r.get("requiredResearchBuilding"),
            "requiredResearchFacilities": r.get("requiredResearchFacilities"),
            "tab": r.get("tab"),
            "researchViewX": r.get("researchViewX"),
            "researchViewY": r.get("researchViewY"),
            "tags": r.get("tags"),
        }
        research[def_name] = {k: v for k, v in entry.items() if v is not None}

    # Terrains
    terrains: dict[str, Any] = {}
    for def_name, t in sorted(terrain_defs.items()):
        entry = {
            "defName": def_name,
            "label": t.get("label"),
            "description": t.get("description"),
            "texturePath": t.get("texturePath"),
            "color": t.get("color"),
            "fertility": t.get("fertility"),
            "pathCost": t.get("pathCost"),
            "passability": t.get("passability"),
            "affordances": t.get("affordances"),
            "costList": t.get("costList"),
            "statBases": t.get("statBases"),
            "researchPrerequisites": t.get("researchPrerequisites"),
            "designationCategory": t.get("designationCategory"),
            "takeFootprints": t.get("takeFootprints"),
            "avoidWander": t.get("avoidWander"),
        }
        terrains[def_name] = {k: v for k, v in entry.items() if v is not None}

    # Biomes
    biomes: dict[str, Any] = {}
    for def_name, b in sorted(biome_defs.items()):
        entry = {
            "defName": def_name,
            "label": b.get("label"),
            "description": b.get("description"),
            "workerClass": b.get("workerClass"),
            "animalDensity": b.get("animalDensity"),
            "plantDensity": b.get("plantDensity"),
            "diseaseMtbDays": b.get("diseaseMtbDays"),
            "forageability": b.get("forageability"),
            "foragedFood": b.get("foragedFood"),
            "movementDifficulty": b.get("movementDifficulty"),
            "wildPlantRegrowDays": b.get("wildPlantRegrowDays"),
            "baseWeatherCommonalities": b.get("baseWeatherCommonalities"),
            "terrainsByFertility": b.get("terrainsByFertility"),
            "wildPlants": b.get("wildPlants"),
            "wildAnimals": b.get("wildAnimals"),
            "diseases": b.get("diseases"),
        }
        biomes[def_name] = {k: v for k, v in entry.items() if v is not None}

    return {
        "buildings": buildings,
        "resources": resources,
        "weapons": weapons,
        "apparel": apparel,
        "plants": plants,
        "races": races,
        "recipes": recipes,
        "research": research,
        "terrains": terrains,
        "biomes": biomes,
    }


def write_json(path: Path, data: Any, indent: int | None) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(
        data,
        ensure_ascii=False,
        indent=indent,
        separators=(",", ":") if indent is None else None,
        sort_keys=False,
    )
    if indent is not None:
        text += "\n"
    raw = text.encode("utf-8")
    path.write_bytes(raw)
    return len(raw)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def convert_archive(
    source_zip: Path,
    output_dir: Path,
    include_dlc: bool = False,
    include_abstract: bool = False,
    compact_by_type: bool = False,
) -> dict[str, Any]:
    if not source_zip.is_file():
        raise FileNotFoundError(f"Source archive not found: {source_zip}")

    stats: dict[str, int] = {
        "xml_files": 0,
        "raw_def_nodes": 0,
        "abstract_defs": 0,
        "concrete_defs": 0,
        "filtered_dlc_defs": 0,
        "filtered_dlc_child_nodes": 0,
        "generated_def_names": 0,
    }

    raw_defs: list[tuple[str, ET.Element]] = []
    dlc_top_defs: list[tuple[str, ET.Element]] = []
    dlc_children_log: list[dict[str, Any]] = []
    named_registry: dict[str, tuple[str, ET.Element]] = {}

    with zipfile.ZipFile(source_zip, "r") as zf:
        xml_names = sorted(n for n in zf.namelist() if n.lower().endswith(".xml"))
        stats["xml_files"] = len(xml_names)
        for fn in xml_names:
            root = ET.fromstring(zf.read(fn))
            for def_el in root:
                stats["raw_def_nodes"] += 1
                if not include_dlc and ("MayRequire" in def_el.attrib or "MayRequireAnyOf" in def_el.attrib):
                    stats["filtered_dlc_defs"] += 1
                    dlc_top_defs.append((fn, clone_element(def_el)))
                    # Register named DLC abstract templates separately if needed for dlc_gated_defs resolution
                    continue
                if not include_dlc:
                    owner_id = def_el.findtext("defName") or def_el.attrib.get("Name") or f"(anon:{def_el.tag})"
                    strip_dlc_elements(def_el, stats, dlc_children_log, (normalize_def_type(def_el.tag), owner_id, fn))
                raw_defs.append((fn, def_el))
                name_attr = def_el.attrib.get("Name")
                if name_attr:
                    named_registry[name_attr] = (fn, def_el)

    # Resolve XML inheritance chains with memoization.
    resolved_named_cache: dict[str, tuple[ET.Element, list[str]]] = {}

    def resolve_element(el: ET.Element, stack: set[str] | None = None) -> tuple[ET.Element, list[str]]:
        parent_name = el.attrib.get("ParentName")
        if not parent_name:
            return clone_element(el), []
        if parent_name not in named_registry:
            raise KeyError(f"Missing ParentName '{parent_name}' referenced by {el.tag}")
        if stack is None:
            stack = set()
        if parent_name in stack:
            raise ValueError(f"Circular ParentName inheritance detected at '{parent_name}'")

        if parent_name in resolved_named_cache:
            parent_resolved, parent_chain = resolved_named_cache[parent_name]
        else:
            stack.add(parent_name)
            _, parent_el = named_registry[parent_name]
            parent_resolved, ancestor_chain = resolve_element(parent_el, stack)
            stack.remove(parent_name)
            parent_chain = ancestor_chain + [parent_name]
            resolved_named_cache[parent_name] = (parent_resolved, parent_chain)

        merged = merge_elements(parent_resolved, el, is_root=True)
        return merged, parent_chain

    resolved_by_type: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    abstract_templates: dict[str, dict[str, Any]] = {}

    for fn, def_el in raw_defs:
        def_type = normalize_def_type(def_el.tag)
        is_abstract = def_el.attrib.get("Abstract", "").lower() == "true"
        resolved_el, parent_chain = resolve_element(def_el)
        data = element_to_json(resolved_el, def_type=def_type)
        if not isinstance(data, dict):
            data = {"_value": data}

        meta: dict[str, Any] = {
            "defType": def_type,
            "sourceFile": fn,
        }
        if def_el.attrib.get("Name"):
            meta["name"] = def_el.attrib["Name"]
        if parent_chain:
            meta["parentChain"] = parent_chain
        if def_el.attrib.get("MayRequire"):
            meta["mayRequire"] = def_el.attrib["MayRequire"]
        if def_el.attrib.get("MayRequireAnyOf"):
            meta["mayRequireAnyOf"] = def_el.attrib["MayRequireAnyOf"]

        if is_abstract:
            stats["abstract_defs"] += 1
            if include_abstract:
                tpl_key = def_el.attrib.get("Name") or f"{def_type}::{fn}"
                data["_meta"] = meta
                abstract_templates[tpl_key] = data
            continue

        def_name = data.get("defName")
        if not isinstance(def_name, str) or not def_name:
            # RimWorld auto-generates SongDef defName from clipPath basename.
            clip_path = data.get("clipPath")
            if def_type == "SongDef" and isinstance(clip_path, str) and clip_path:
                def_name = clip_path.rsplit("/", 1)[-1]
                data["defName"] = def_name
                meta["generatedDefName"] = True
                stats["generated_def_names"] += 1
            else:
                raise ValueError(f"Concrete {def_type} in {fn} is missing defName")

        if def_name in resolved_by_type[def_type]:
            raise ValueError(f"Duplicate concrete defName '{def_name}' for type '{def_type}'")

        data["_meta"] = meta
        resolved_by_type[def_type][def_name] = data
        stats["concrete_defs"] += 1

    # Clear stale generated files if re-running cleanly.
    by_type_dir = output_dir / "by_type"
    catalog_dir = output_dir / "catalog"
    if by_type_dir.exists():
        for old in by_type_dir.glob("*.json"):
            old.unlink()
    if catalog_dir.exists():
        for old in catalog_dir.glob("*.json"):
            old.unlink()

    by_type_indent = None if compact_by_type else 2
    by_type_manifest: dict[str, Any] = {}
    total_bytes = 0

    for def_type in sorted(resolved_by_type.keys()):
        defs_map = dict(sorted(resolved_by_type[def_type].items()))
        rel_path = f"by_type/{def_type}.json"
        payload = {
            "schema_version": 1,
            "def_type": def_type,
            "count": len(defs_map),
            "defs": defs_map,
        }
        size_bytes = write_json(output_dir / rel_path, payload, indent=by_type_indent)
        total_bytes += size_bytes
        by_type_manifest[def_type] = {
            "file": rel_path,
            "count": len(defs_map),
            "bytes": size_bytes,
        }

    catalogs = build_catalogs(resolved_by_type)
    catalog_manifest: dict[str, Any] = {}
    for domain_name, items in catalogs.items():
        rel_path = f"catalog/{domain_name}.json"
        payload = {
            "schema_version": 1,
            "catalog": domain_name,
            "count": len(items),
            "items": items,
        }
        size_bytes = write_json(output_dir / rel_path, payload, indent=2)
        total_bytes += size_bytes
        catalog_manifest[domain_name] = {
            "file": rel_path,
            "count": len(items),
            "bytes": size_bytes,
        }

    extra_files: dict[str, Any] = {}
    if include_abstract:
        abs_path = output_dir / "abstract_templates.json"
        abs_bytes = write_json(
            abs_path,
            {
                "schema_version": 1,
                "count": len(abstract_templates),
                "templates": dict(sorted(abstract_templates.items())),
            },
            indent=by_type_indent,
        )
        total_bytes += abs_bytes
        extra_files["abstract_templates"] = {
            "file": "abstract_templates.json",
            "count": len(abstract_templates),
            "bytes": abs_bytes,
        }

    # Always preserve DLC-gated XML nodes in a dedicated file so zero XML nodes are ever dropped.
    if not include_dlc and (dlc_top_defs or dlc_children_log):
        dlc_named = dict(named_registry)
        for fn, def_el in dlc_top_defs:
            if def_el.attrib.get("Name"):
                dlc_named[def_el.attrib["Name"]] = (fn, def_el)
        dlc_top_json: list[dict[str, Any]] = []
        for fn, def_el in dlc_top_defs:
            dt = normalize_def_type(def_el.tag)
            # Resolve parent chain including DLC named bases
            chain_els = [def_el]
            cur = def_el
            pchain: list[str] = []
            seen_p: set[str] = set()
            while cur.attrib.get("ParentName"):
                pn = cur.attrib["ParentName"]
                if pn in seen_p or pn not in dlc_named:
                    break
                seen_p.add(pn)
                pchain.insert(0, pn)
                cur = dlc_named[pn][1]
                chain_els.insert(0, cur)
            merged = clone_element(chain_els[0])
            for nxt in chain_els[1:]:
                merged = merge_elements(merged, nxt, is_root=True)
            item = element_to_json(merged, def_type=dt)
            if not isinstance(item, dict):
                item = {"_value": item}
            item["_meta"] = {
                "defType": dt,
                "sourceFile": fn,
                "abstract": def_el.attrib.get("Abstract", "").lower() == "true",
                "name": def_el.attrib.get("Name"),
                "parentChain": pchain,
                "mayRequire": def_el.attrib.get("MayRequire"),
                "mayRequireAnyOf": def_el.attrib.get("MayRequireAnyOf"),
            }
            dlc_top_json.append(item)
        dlc_path = output_dir / "dlc_gated_defs.json"
        dlc_bytes = write_json(
            dlc_path,
            {
                "schema_version": 1,
                "top_level_count": len(dlc_top_json),
                "child_node_count": len(dlc_children_log),
                "top_level_defs": dlc_top_json,
                "child_nodes": dlc_children_log,
            },
            indent=2,
        )
        total_bytes += dlc_bytes
        extra_files["dlc_gated_defs"] = {
            "file": "dlc_gated_defs.json",
            "top_level_count": len(dlc_top_json),
            "child_node_count": len(dlc_children_log),
            "bytes": dlc_bytes,
        }

    manifest = {
        "schema_version": 1,
        "format": "godot-rim-defs-json",
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": {
            "archive": str(source_zip).replace("\\", "/"),
            "bytes": source_zip.stat().st_size,
            "sha256": sha256_file(source_zip),
        },
        "options": {
            "include_dlc": include_dlc,
            "include_abstract": include_abstract,
            "compact_by_type": compact_by_type,
            "inheritance_resolved": True,
        },
        "stats": {
            **stats,
            "def_types": len(by_type_manifest),
            "catalog_domains": len(catalog_manifest),
            "total_output_bytes": total_bytes,
        },
        "extras": extra_files,
        "catalogs": catalog_manifest,
        "by_type": by_type_manifest,
    }
    manifest_bytes = write_json(output_dir / "manifest.json", manifest, indent=2)
    manifest["stats"]["manifest_bytes"] = manifest_bytes
    return manifest


def main(argv: list[str] | None = None) -> int:
    default_output = Path(__file__).resolve().parent.parent / "data" / "defs"
    parser = argparse.ArgumentParser(
        description="Convert RimWorld Defs.zip XML files into Godot-ready JSON."
    )
    parser.add_argument(
        "--source",
        type=Path,
        default=Path(r"C:\Temp\R_world\Defs.zip"),
        help="Path to Defs.zip archive (default: C:/Temp/R_world/Defs.zip)",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=default_output,
        help=f"Output directory inside Godot project (default: {default_output})",
    )
    parser.add_argument(
        "--include-dlc",
        action="store_true",
        help="Keep elements gated by MayRequire / MayRequireAnyOf DLC flags",
    )
    parser.add_argument(
        "--include-abstract",
        action="store_true",
        help="Also emit abstract_templates.json",
    )
    parser.add_argument(
        "--compact",
        action="store_true",
        help="Minify by_type/*.json files for smaller size and faster Godot loading",
    )
    args = parser.parse_args(argv)

    manifest = convert_archive(
        source_zip=args.source,
        output_dir=args.output,
        include_dlc=args.include_dlc,
        include_abstract=args.include_abstract,
        compact_by_type=args.compact,
    )
    s = manifest["stats"]
    print(
        f"Converted {s['xml_files']} XML files -> {s['concrete_defs']} concrete Defs "
        f"across {s['def_types']} types + {s['catalog_domains']} gameplay catalogs"
    )
    print(
        f"Abstract templates resolved: {s['abstract_defs']} | "
        f"DLC-gated filtered: {s['filtered_dlc_defs']} defs, {s['filtered_dlc_child_nodes']} child nodes | "
        f"Generated defNames: {s['generated_def_names']}"
    )
    print(
        f"Output: {args.output} ({s['total_output_bytes'] / (1024 * 1024):.2f} MiB total)"
    )
    print("Catalog counts:", {k: v["count"] for k, v in manifest["catalogs"].items()})
    return 0


if __name__ == "__main__":
    sys.exit(main())
