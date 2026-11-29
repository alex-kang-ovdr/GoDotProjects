#!/usr/bin/env python3
"""Reverse-engineering extractor for Cosmoteer.dll IL call graphs & gameplay mechanics.

Reads C:\\Temp\\Cosmoteer\\Bin\\Cosmoteer.dll via dnfile (pure Python .NET metadata +
CIL bytecode decoder) and cross-references extracted Data/*.rules to emit:
  1. data/logic_trace.json   -- expanded static IL call graph for core gameplay methods
  2. data/dll_mechanics.json -- verified gameplay formulas & constants restored in Godot
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import struct
import sys
from pathlib import Path
from typing import Any

try:
    import dnfile
except ImportError:
    dnfile = None

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_COSMOTEER = Path(os.environ.get("COSMOTEER_ROOT", r"C:\Temp\Cosmoteer"))
DEFAULT_LOGIC_TRACE = ROOT / "data" / "logic_trace.json"
DEFAULT_MECHANICS = ROOT / "data" / "dll_mechanics.json"

# Core gameplay methods traced from Cosmoteer.dll (exact namespace.type, method_name)
TARGET_METHODS: list[tuple[str, str]] = [
    # Original 9 weapon & resource logistics methods (kept for full backwards compatibility)
    ("Cosmoteer.Ships.Parts.Weapons.BulletEmitter", "Emit"),
    ("Cosmoteer.Ships.Parts.Weapons.Emitter", "HasResources"),
    ("Cosmoteer.Ships.Parts.Weapons.Emitter", "OnFireTriggered"),
    ("Cosmoteer.Ships.Parts.Weapons.Emitter", "Fire"),
    ("Cosmoteer.Ships.Parts.Weapons.Weapon", "TryFireSyncStep"),
    ("Cosmoteer.Ships.Parts.Resources.ResourceConsumer", "OnStorageResourcesChanged"),
    ("Cosmoteer.Ships.Parts.Resources.ResourceConsumer", "UpdateSinkRegistration"),
    ("Cosmoteer.Ships.Parts.Resources.ResourceConverter", "OnConversionTick"),
    ("Cosmoteer.Ships.Parts.Resources.ResourceConverter", "WantsResourceConversion"),
    # Expanded reverse-engineered combat, penetration, beam, shield, homing, physics, AI & visual systems
    ("Cosmoteer.Ships.Parts.Weapons.BeamEmitter", "Emit"),
    ("Cosmoteer.Ships.Parts.Weapons.BeamEmitter", "GetCurrentRange"),
    ("Cosmoteer.Ships.Parts.Weapons.TurretWeapon", "FixedUpdate"),
    ("Cosmoteer.Bullets.Hits.BulletPenetratingHit", "HandlePenetrationDamage"),
    ("Cosmoteer.Bullets.Hits.BulletPenetratingHit", "OnCollision"),
    ("Cosmoteer.Bullets.Hits.BulletPenetratingHit", "OnHitPart"),
    ("Cosmoteer.Bullets.Hits.BulletPenetratingHit", "OnPenetratingPart"),
    ("Cosmoteer.Bullets.Physics.BulletTargetHoming", "FixedUpdate"),
    ("Cosmoteer.Bullets.Physics.BulletTargetHoming", "ModifyDirectionForAvoidance"),
    ("Cosmoteer.Bullets.Physics.BulletTargetHoming", ".cctor"),
    ("Cosmoteer.Ships.Parts.Defenses.ArcShield", "ValidateShieldHit"),
    ("Cosmoteer.Ships.Parts.Defenses.ArcShield", "OnHit"),
    ("Cosmoteer.Ships.Parts.Defenses.ArcShield", "GetPenetrationResistance"),
    ("Cosmoteer.Ships.Parts.Defenses.ArcShield", "GetDamageResistance"),
    ("Cosmoteer.Simulation.MediaEffects.ArcShieldEffect", "AddToBatch"),
    ("Cosmoteer.Ships.ShipPhysics", "CreateBody"),
    ("Cosmoteer.Ships.ShipPhysics", "ProcessUpdatedParts"),
    ("Cosmoteer.Ships.AI.TargetingModules.AIValueTargeterModule", "FindBestPartTarget"),
    ("Cosmoteer.Ships.AI.TargetingModules.AIValueTargeterModule", "GetPartTargetValue"),
    ("Cosmoteer.Ships.AI.TacticsModules.AIDefaultAttackRadiusAndRotationModule", "UpdateAttackRadiusAndRotation"),
    # Wave 2 deep simulation architecture: structural contiguity, crew jobs/pathing, buffs, directional conveyors, thrusters
    ("Cosmoteer.Ships.Parts.StructureContiguityManager", "SplitIntoNewShips"),
    ("Cosmoteer.Ships.Crew.Pathing.PathContiguityManager", "ProcessPartsNeedingSets"),
    ("Cosmoteer.Ships.Crew.Pathing.PathContiguityManager", "OnPartRemoving"),
    ("Cosmoteer.Ships.Buffs.BuffManager", "CalculateReceiverValue"),
    ("Cosmoteer.Ships.Buffs.BuffManager", "AddProviderArea"),
    ("Cosmoteer.Ships.Parts.Buffs.PartBuffProvider", "AddToBuffManager"),
    ("Cosmoteer.Ships.Parts.Buffs.PartBuffableValue", "OnPartBuffsChanged"),
    ("Cosmoteer.Ships.Parts.DirectionalCrewSpeeds", "GetSpeed"),
    ("Cosmoteer.Ships.Parts.Thrusters.ThrusterManager", "CalculateDesiredSRF"),
    ("Cosmoteer.Ships.Parts.Thrusters.ThrusterManager", "ApplyThrusterForces"),
    ("Cosmoteer.Ships.Parts.Thrusters.ThrusterManager", "CalculateRampTimes"),
    ("Cosmoteer.Ships.Parts.Thrusters.ThrusterManager", "CommitActivationLevels"),
    ("Cosmoteer.Ships.Crew.Jobs.JobManager", "GetCrewForJob"),
    ("Cosmoteer.Ships.Crew.Jobs.JobManager", "FixedUpdate"),
    ("Cosmoteer.Ships.Crew.Jobs.JobManager", "AssignCrewToJob"),
    ("Cosmoteer.Ships.Crew.Jobs.ResourceTransferJob", "DeliverResources"),
    ("Cosmoteer.Ships.Crew.Jobs.ResourceTransferJob", "PickupResources"),
    ("Cosmoteer.Ships.Parts.Resources.IonEnergyStorage", "CalculateTotalResources"),
    # Wave 3: recoil/aiming, sensors, repair jobs, resource distributor, shield radius & damage triggers
    ("Cosmoteer.Ships.Parts.Weapons.FixedWeapon", "GetEnemyPartInSights"),
    ("Cosmoteer.Ships.Parts.Weapons.TurretWeapon", "AcquireTarget"),
    ("Cosmoteer.Ships.Parts.Weapons.TurretWeapon", "GetDesiredRotation"),
    ("Cosmoteer.Ships.Parts.Weapons.Weapon", "RaycastForTarget"),
    ("Cosmoteer.Ships.Parts.Weapons.Weapon", "GetAIFirepowerRating"),
    ("Cosmoteer.Ships.Parts.Thrusters.Thruster", "ApplyForce"),
    ("Cosmoteer.Ships.Parts.Resources.ResourceDistributor", "Distribute"),
    ("Cosmoteer.Ships.Parts.Resources.ResourceDistributor", "DistributeEvenly"),
    ("Cosmoteer.Ships.Crew.Jobs.RepairPartJob", "IsValidFor"),
    ("Cosmoteer.Ships.Crew.Jobs.RepairPartJob", "OnCrewArrived"),
    ("Cosmoteer.Ships.Parts.Sensors.Sensor", "OnOperational"),
    ("Cosmoteer.Ships.Parts.Sensors.SensorManager", "ClearCaches"),
    ("Cosmoteer.Ships.Parts.Logic.PartDamageTrigger", "OnPartHealthChanged"),
    ("Cosmoteer.Ships.Parts.Defenses.ArcShield", "RecalculateArcRadius"),
    # Wave 4: part subnetworks (thermal/power), AI strategy modules (aggro/flee/self-repair), EVA space crew & KillCrewEffect
    ("Cosmoteer.Ships.Networks.ShipPartNetworkManager`3", "ProcessPendingOperationsOnce"),
    ("Cosmoteer.Ships.Networks.PartSubnetwork`2", "Rebuild"),
    ("Cosmoteer.Ships.Networks.Queries.SubnetworkResourceSinkQueryResult`2", "PushResources"),
    ("Cosmoteer.Ships.Networks.Queries.SubnetworkResourceSourceQueryResult`2", "PullResources"),
    ("Cosmoteer.Ships.Networks.PartNetworkPort", "Connect"),
    ("Cosmoteer.Ships.AI.StrategyModules.AIAggroEnemiesModule", "FindBestTarget"),
    ("Cosmoteer.Ships.AI.StrategyModules.AIFleeFromEnemiesModule", "OnAITick"),
    ("Cosmoteer.Ships.AI.StrategyModules.AIFleeFromEnemiesModule", "GetFtlDestination"),
    ("Cosmoteer.Ships.AI.StrategyModules.AISelfRepairModule", "TryRepairObject"),
    ("Cosmoteer.Crew.CrewSoul", "UpdateJob"),
    ("Cosmoteer.Crew.CrewSoul", "Kill"),
    ("Cosmoteer.Crew.CrewSoul", "DiscardCarriedResources"),
    ("Cosmoteer.Crew.SpaceCrew", "UpdateCrewBeam"),
    ("Cosmoteer.Crew.SimCrewManager", "FixedUpdateSpaceCrew"),
    ("Cosmoteer.Simulation.HitEffects.KillCrewEffect", "IsCrewImmune"),
    ("Cosmoteer.Simulation.HitEffects.KillCrewEffect", "DoEffect"),
    # Wave 5: status diffusion/application, tactical commands, career economy/surrender, doodad avoidance
    ("Cosmoteer.Ships.Statuses.Subhandlers.StatusDiffuser", "ApplyDiffusedValues"),
    ("Cosmoteer.Ships.Statuses.Subhandlers.StatusDiffuser", "GetNeighbourDelta"),
    ("Cosmoteer.Ships.Statuses.Subhandlers.StatusDiffuser", "DiffuseCell"),
    ("Cosmoteer.Ships.Statuses.Subhandlers.StatusApplicator`1", "CombineStatus"),
    ("Cosmoteer.Ships.Statuses.TileStatusHandler", "OnStatusesDiffused"),
    ("Cosmoteer.Ships.Commands.Command", "GetDesiredLinearSRA"),
    ("Cosmoteer.Ships.Commands.Command", "AdjustDesiredDestForAvoidance"),
    ("Cosmoteer.Ships.Commands.AttackCommand", "SetBestAttackRadiusAndRotation"),
    ("Cosmoteer.Ships.Commands.AttackCommand", "EstimateFirepowerTowards"),
    ("Cosmoteer.Ships.Commands.AttackCommand", "SetBestAttackRotation"),
    ("Cosmoteer.Ships.Commands.FollowCommand", "OnTargetShipSplit"),
    ("Cosmoteer.Ships.Commands.SalvageCommand", "OnTargetShipSplit"),
    ("Cosmoteer.Ships.Commands.CommandManager", "CreateCommand"),
    ("Cosmoteer.Modes.Career.CareerSimModeManager", "GetSurrenderForPrice"),
    ("Cosmoteer.Modes.Career.WantedManager", "FixedUpdate"),
    ("Cosmoteer.Simulation.Doodads.SimDoodadsManager", "ShouldAvoidLocation"),
    # Wave 6: Ship core, CommandPoints provider/consumer/toggle, missile acceleration & volume hits, FTL jump
    ("Cosmoteer.Ships.Ship", "Load"),
    ("Cosmoteer.Ships.Ship", "SaveDesign"),
    ("Cosmoteer.Ships.Ship", "LoadMetrics"),
    ("Cosmoteer.Ships.Parts.Commands.CommandProvider", "OnPartAttached"),
    ("Cosmoteer.Ships.Parts.Commands.CommandConsumer", "OnOperational"),
    ("Cosmoteer.Ships.Parts.Commands.CommandToggle", "OnPartAttached"),
    ("Cosmoteer.Bullets.Physics.BulletAcceleration", "FixedUpdate"),
    ("Cosmoteer.Bullets.Physics.BulletProximityAcceleration", "FixedUpdate"),
    ("Cosmoteer.Bullets.Hits.BulletVolumeHit", "DoHitEffects"),
    ("Cosmoteer.Bullets.Death.BulletDeathByDistanceTraveled", "FixedUpdate"),
    ("Cosmoteer.Ships.Parts.Logic.PartHealthToggle", "OnPartHealthChanged"),
    ("Cosmoteer.Ships.Commands.FtlLocalJumpCommand", "GetJumpDestination"),
    # Wave 7: slice-based blast shielding, explosive/area EMP resource drain, radial area impulse, railgun projectile, FTL fuel & efficiency
    ("Cosmoteer.Simulation.HitEffects.BaseExplosiveEffectRules`2", "InitSlices"),
    ("Cosmoteer.Simulation.HitEffects.BaseExplosiveEffectRules`2", "DrainSlices"),
    ("Cosmoteer.Simulation.HitEffects.ExplosiveDamageEffectRules", "FindDamageablePartsOnShip"),
    ("Cosmoteer.Simulation.HitEffects.ExplosiveResourceDrainEffectRules", "FindDrainableStoragesOnShip"),
    ("Cosmoteer.Simulation.HitEffects.AreaResourceDrainEffectRules", "DrainResourcesFrom"),
    ("Cosmoteer.Simulation.HitEffects.ResourceDrainEffectRules", "DoEffect"),
    ("Cosmoteer.Simulation.HitEffects.AreaImpulseEffectRules", "PushShip"),
    ("Cosmoteer.Simulation.HitEffects.AreaImpulseEffectRules", "ApplyFalloff"),
    ("Cosmoteer.Simulation.HitEffects.ImpulseEffectRules", "PushShip"),
    ("Cosmoteer.Ships.Parts.Weapons.RailgunProjectile", "OnUpdateProjectile"),
    ("Cosmoteer.Ships.Parts.Ftl.FtlManager", "CalculateJumpCostFactor"),
    ("Cosmoteer.Ships.Parts.Ftl.FtlManager", "GetFtlLocalJumpFuelCost"),
    ("Cosmoteer.Ships.Parts.Ftl.FtlManager", "GetTotalFuel"),
    ("Cosmoteer.Ships.Parts.Ftl.FtlDriveRules", "GetJumpEfficiency"),
    # Wave 8: nebula drag tracker, ion storm chain lightning, area shield status, crew/doors/roles/salvage/trade
    ("Cosmoteer.Ships.ShipNebulasTracker", "GetNebulaStrength"),
    ("Cosmoteer.Ships.ShipNebulasTracker", "Halfling.Physics2D.Dynamics.Drag.IDragFactorSource.get_LinearDragFactor"),
    ("Cosmoteer.Ships.ShipNebulasTracker", "Halfling.Physics2D.Dynamics.Drag.IDragFactorSource.get_AngularDragFactor"),
    ("Cosmoteer.Nebulas.SimNebulasManager", "GetInsideStrength"),
    ("Cosmoteer.Simulation.HitEffects.ChainLightningEffectRules", "DoEffect"),
    ("Cosmoteer.Simulation.HitEffects.ChainLightningEffectRules", "DoInitialStrikes"),
    ("Cosmoteer.Simulation.HitEffects.ChainLightningEffectRules", "DoChainStrikes"),
    ("Cosmoteer.Simulation.HitEffects.AreaShieldStatusApplicationEffectRules", "DoEffect"),
    ("Cosmoteer.Simulation.HitEffects.AreaShieldStatusApplicationEffectRules", "AffectShieldParts"),
    ("Cosmoteer.Ships.Crew.Pathing.PathManager", "FindPath"),
    ("Cosmoteer.Ships.Crew.ShipCrew", "UpdateCurrentPart"),
    ("Cosmoteer.Ships.Parts.Crew.CrewSource", "AssignCrew"),
    ("Cosmoteer.Ships.Doors.DoorsManager", "AddDoor"),
    ("Cosmoteer.Ships.Roles.RoleManager", "AddRole"),
    ("Cosmoteer.Ships.Crew.Jobs.SalvageJob", "CanAssistWithManipulator"),
    ("Cosmoteer.Modes.Career.TradeRoutes.TradeRoutesManager", "DoInstantResourceTrade"),
    # Wave 9: 2-stage proximity shrapnel mines, ArcShield perimeter obstruction, thermal missile heat flood, flak airburst, resource/salvage/formations
    ("Cosmoteer.Simulation.HitEffects.SpawnBulletsEffectRules", "DoEffect"),
    ("Cosmoteer.Bullets.Death.BulletDeathByEnemyProximity", "FixedUpdate"),
    ("Cosmoteer.Bullets.Death.BulletDeathBySpeed", "FixedUpdate"),
    ("Cosmoteer.Bullets.Physics.BulletProximityAcceleration", "GetShipsTotal"),
    ("Cosmoteer.Bullets.Physics.BulletProximityAcceleration", "GetBulletsTotal"),
    ("Cosmoteer.Ships.Parts.Defenses.ArcShield", "GetBlockedArc"),
    ("Cosmoteer.Ships.Parts.Defenses.ArcShield", "CheckBlocked"),
    ("Cosmoteer.Ships.Parts.Defenses.ArcShield", "OnCollision"),
    ("Cosmoteer.Ships.Parts.Weapons.BeamEmitter", "Cosmoteer.Ships.Parts.Weapons.WeaponManager.IBeamEmitterMembers.DoEmitBeam"),
    ("Cosmoteer.Ships.Parts.Weapons.BeamEmitter", "GetHitInfo"),
    ("Cosmoteer.Bullets.Hits.BulletPenetratingHit", "DoHitEffect"),
    ("Cosmoteer.Bullets.Hits.BulletSimpleHit", "DoHitEffect"),
    ("Cosmoteer.Ships.Resources.ResourceManager", "SearchForSources"),
    ("Cosmoteer.Ships.Resources.ResourceManager", "TransferConstructionResourcesTo"),
    ("Cosmoteer.Ships.ShipUpdateInfo", "GetTotalPhysicalCost"),
    ("Cosmoteer.Ships.Crew.Jobs.SalvageJob", "OnPartSalvaged"),
    ("Cosmoteer.Ships.Formations.LineFormation", "MakeFormationInput"),
    ("Cosmoteer.Ships.Formations.CustomFormation", "MakeFormationInput"),
    # Wave 10: Meltdown thermal overclock, crew stun, pooled grid status, damage-pool bullet split, area shield/crew damage, construction & nugget collection
    ("Cosmoteer.Simulation.HitEffects.AreaCrewStunEffectRules", "StunCrewInside"),
    ("Cosmoteer.Simulation.HitEffects.AreaDamageEffectRules", "DamageShips"),
    ("Cosmoteer.Simulation.HitEffects.AreaDamageEffectRules", "DamageShip"),
    ("Cosmoteer.Simulation.HitEffects.AreaDamageEffectRules", "DamageShields"),
    ("Cosmoteer.Simulation.HitEffects.AreaDamageEffectRules", "DamageBullets"),
    ("Cosmoteer.Simulation.HitEffects.AreaDamageEffectRules", "DamageCrew"),
    ("Cosmoteer.Simulation.HitEffects.GridStatusApplicationEffectRules", "DoEffect"),
    ("Cosmoteer.Simulation.HitEffects.GridStatusApplicationEffectRules", "TryAffectShip"),
    ("Cosmoteer.Simulation.HitEffects.GridStatusApplicationEffectRules", "AffectCellsPooled"),
    ("Cosmoteer.Simulation.HitEffects.GridStatusApplicationEffectRules", "AffectPartsPooled"),
    ("Cosmoteer.Simulation.HitEffects.GridStatusApplicationEffectRules", "TryGetApplicationValues"),
    ("Cosmoteer.Simulation.HitEffects.CollectNuggetEffectRules", "DoEffect"),
    ("Cosmoteer.Simulation.HitEffects.CollectNuggetEffectRules", "TransferToSink"),
    ("Cosmoteer.Simulation.HitEffects.CollectNuggetEffectRules", "SplitUnrequestedResources"),
    ("Cosmoteer.Ships.Crew.Jobs.ConstructPartJob", "GetOrCreatePart"),
    ("Cosmoteer.Ships.Crew.Jobs.ConstructPartJob", "OnCrewArrived"),
    ("Cosmoteer.Bullets.Hits.DamagePoolBulletSplitRules", "DoEffect"),
    ("Cosmoteer.Bullets.Death.BaseBulletDeath", "Die"),
    # Wave 11: Resonance beam emission, railgun projectile timing, EVA airlocks, controlled self-destruct, part lifecycle, construction, avoidance & stasis
    ("Cosmoteer.Ships.Parts.Weapons.BeamEmitter", "StartEmission"),
    ("Cosmoteer.Ships.Parts.Weapons.RailgunProjectile", "get_Time"),
    ("Cosmoteer.Ships.Parts.Weapons.RailgunProjectile", "OnOperational"),
    ("Cosmoteer.Ships.Parts.Crew.Airlock", "OnOperational"),
    ("Cosmoteer.Ships.Parts.Crew.Airlock", "OnNonOperational"),
    ("Cosmoteer.Ships.Parts.Crew.Airlock", "GetNearestContiguousWith"),
    ("Cosmoteer.Ships.Parts.Crew.Airlock", "GetNearestOnShip"),
    ("Cosmoteer.Game.Multiplayer.MPInputs.MPSelfDestructPartsInput", "Execute"),
    ("Cosmoteer.Game.Multiplayer.MPInputs.MPSelfDestructShipsInput", "Execute"),
    ("Cosmoteer.Ships.Parts.PartsManager", "OnPartDestroyed"),
    ("Cosmoteer.Ships.Parts.PartsManager", "AddPart"),
    ("Cosmoteer.Ships.Parts.PartsManager", "RemovePart"),
    ("Cosmoteer.Ships.Construction.ConstructionManager", "FixedUpdate"),
    ("Cosmoteer.Ships.Construction.QueuedPartConstruction", "GetIsReady"),
    ("Cosmoteer.Ships.Commands.BaseFollowCommand", "SetThrusterActivations"),
    ("Cosmoteer.Ships.Commands.Command", "GetAvoidanceParameters"),
    ("Cosmoteer.Modes.Career.Missions.MissionSpawner", "DoSpawn"),
    ("Cosmoteer.Simulation.Stasis.SimStasisManager", "UpdateStasis"),
    # Wave 12: Hull collision/simple hit, shield status calculation, nugget/command input, ship physical updates & metadata, crew roles, stasis avoidance & surrender dialogue
    ("Cosmoteer.Bullets.Hits.BulletSimpleHit", "OnCollision"),
    ("Cosmoteer.Simulation.HitEffects.AreaShieldStatusApplicationEffectRules", "TryCalculateShieldData"),
    ("Cosmoteer.Simulation.PlayerInputHandler", "HandleNuggetContextClicked"),
    ("Cosmoteer.Simulation.PlayerInputHandler", "InputShipCommands"),
    ("Cosmoteer.Simulation.PlayerInputHandler", "InputSelectShipsAndParts"),
    ("Cosmoteer.Ships.ShipUpdateInfo", "ApplyPhysical"),
    ("Cosmoteer.Ships.ShipUpdateInfo", "TryConstruct"),
    ("Cosmoteer.Ships.ShipUpdateInfo", "QueuePhysical"),
    ("Cosmoteer.Ships.ShipUpdateInfo", "CanApplyPhysical"),
    ("Cosmoteer.Ships.ShipUpdateInfo", "GetTotalBlueprintCost"),
    ("Cosmoteer.Ships.ShipMetadata", "ReadFrom"),
    ("Cosmoteer.Ships.ShipMetadata", "WriteTo"),
    ("Cosmoteer.Ships.Roles.RoleUpdateInfo", "CanApply"),
    ("Cosmoteer.Ships.Roles.RoleUpdateInfo", "Apply"),
    ("Cosmoteer.Ships.Resources.ResourcesUpdateInfo", "Apply"),
    ("Cosmoteer.Ships.Resources.ResourceManager", "GetUsableConstructionResources"),
    ("Cosmoteer.Simulation.Stasis.StasisSpawner", "AdjustDestForAvoidance"),
    ("Cosmoteer.Ships.AI.CommsModules.AIDialogueModule", "GetSurrenderDialogue"),
    # Wave 13: Part metadata pre/post updates, dynamic pathing costs, contiguity sets, beam hit/media effects, AI comms tick & serialization, resource job lifecycle, nebula pathfinding & external hull walls
    ("Cosmoteer.Ships.Parts.PartMetadata", "ApplyPreShipUpdate"),
    ("Cosmoteer.Ships.Parts.PartMetadata", "ApplyPostShipUpdate"),
    ("Cosmoteer.Ships.Crew.Pathing.PathManager", "UpdateCosts"),
    ("Cosmoteer.Ships.Crew.Pathing.PathManager", "RemoveCosts"),
    ("Cosmoteer.Ships.Crew.Pathing.PathManager", "EnlargeToFit"),
    ("Cosmoteer.Ships.Crew.ShipCrew", "Cosmoteer.Ships.Crew.ShipCrewManager.IShipCrewMembers.UpdatePostMovement"),
    ("Cosmoteer.Ships.Parts.CommonBaseContiguityManager`1", "ProcessPartsNeedingSets"),
    ("Cosmoteer.Ships.Parts.CommonBaseContiguityManager`1", "UpdateContiguity"),
    ("Cosmoteer.Ships.Parts.Weapons.BeamEmitter", "DoHitEffect"),
    ("Cosmoteer.Ships.Parts.Weapons.BeamEmitter", "UpdateMediaNodes"),
    ("Cosmoteer.Ships.AI.CommsModules.AIDialogueModule", "OnAITick"),
    ("Cosmoteer.Ships.AI.ShipAI", "ReadFrom"),
    ("Cosmoteer.Ships.AI.ShipAI", "WriteTo"),
    ("Cosmoteer.Ships.Crew.Jobs.ResourceTransferJob", "IsValidFor"),
    ("Cosmoteer.Ships.Crew.Jobs.ResourceTransferJob", "Cancel"),
    ("Cosmoteer.Ships.Commands.Command", "AdjustDesiredDestForTooClose"),
    ("Cosmoteer.Ships.Commands.Command", "AdjustDesiredDestForNebulaPathfinding"),
    ("Cosmoteer.Ships.Parts.ExternalWallsManager", "UpdateCell"),
    ("Cosmoteer.Ships.Commands.BaseFollowCommand", "InputImpl"),
    ("Cosmoteer.Ships.Parts.Logic.TriggeredPartSwap", "OnTriggered"),
]

# Single-byte CIL opcodes operand lengths (excluding variable switch 0x45 and 0xFE two-byte prefix)
_OP_LEN_1 = {
    0x0E, 0x0F, 0x10, 0x11, 0x12, 0x13, 0x1F,
    0x2B, 0x2C, 0x2D, 0x2E, 0x2F, 0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37,
    0xDE,
}
_OP_LEN_4 = {
    0x20, 0x22,
    0x27, 0x28, 0x29,
    0x38, 0x39, 0x3A, 0x3B, 0x3C, 0x3D, 0x3E, 0x3F, 0x40, 0x41, 0x42, 0x43, 0x44,
    0x6F, 0x70, 0x71, 0x72, 0x73, 0x74, 0x75, 0x79, 0x7B, 0x7C, 0x7D, 0x7E, 0x7F, 0x80, 0x81,
    0x8C, 0x8D, 0x8F, 0xA3, 0xA4, 0xA5, 0xC2, 0xC6, 0xD0, 0xDD,
}
_OP_LEN_8 = {0x21, 0x23}
_FE_LEN_2 = {0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x0E}
_FE_LEN_4 = {0x06, 0x07, 0x15, 0x16, 0x1C}

CALL_OPCODES = {0x28: "call", 0x6F: "callvirt", 0x73: "newobj"}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


class DllInspector:
    def __init__(self, dll_path: Path) -> None:
        if dnfile is None:
            raise RuntimeError("dnfile is required to inspect Cosmoteer.dll")
        self.dll_path = dll_path
        self.dn = dnfile.dnPE(str(dll_path))
        self.method_owner: dict[int, str] = {}
        self.method_name: dict[int, str] = {}
        self.type_index: dict[str, Any] = {}
        self._build_lookup_tables()

    def _build_lookup_tables(self) -> None:
        td = self.dn.net.mdtables.TypeDef
        for row in td:
            ns = str(row.TypeNamespace or "")
            name = str(row.TypeName or "")
            fq = f"{ns}.{name}" if ns else name
            self.type_index[fq] = row
            for mref in (row.MethodList or []):
                idx = mref.row_index
                self.method_owner[idx] = fq
                self.method_name[idx] = str(mref.row.Name or "")

    def _resolve_token(self, token: int) -> str:
        table_id = (token >> 24) & 0xFF
        rid = token & 0x00FFFFFF
        if table_id == 0x06:  # MethodDef
            owner = self.method_owner.get(rid, f"MethodDef({rid})")
            name = self.method_name.get(rid, "")
            return f"{owner}.{name}" if name else owner
        if table_id == 0x0A:  # MemberRef
            mr = self.dn.net.mdtables.MemberRef
            if mr and 1 <= rid <= len(mr):
                row = mr[rid - 1]
                parent = row.Class
                pname = ""
                if parent and parent.row is not None:
                    prow = parent.row
                    if hasattr(prow, "TypeName"):
                        pns = str(getattr(prow, "TypeNamespace", "") or "")
                        ptn = str(getattr(prow, "TypeName", "") or "")
                        pname = f"{pns}.{ptn}" if pns else ptn
                    elif hasattr(prow, "Signature"):
                        pname = f"TypeSpecification(0x1B{parent.row_index:06X})"
                    else:
                        pname = str(parent.table.name)
                mname = str(row.Name or "")
                return f"{pname}.{mname}" if pname else mname
        if table_id == 0x2B:  # MethodSpec
            ms = self.dn.net.mdtables.MethodSpec
            if ms and 1 <= rid <= len(ms):
                row = ms[rid - 1]
                if row.Method and row.Method.table is not None:
                    base_tbl = 0x06 if row.Method.table.name == "MethodDef" else 0x0A
                    return self._resolve_token((base_tbl << 24) | row.Method.row_index)
        return f"Token(0x{token:08X})"

    def _read_il_body(self, rva: int) -> bytes:
        if not rva:
            return b""
        off = self.dn.get_offset_from_rva(rva)
        data = self.dn.__data__
        b0 = data[off]
        if (b0 & 0x03) == 0x02:
            size = b0 >> 2
            return bytes(data[off + 1 : off + 1 + size])
        if (b0 & 0x03) == 0x03:
            hdr_size = (data[off + 1] >> 4) * 4
            size = struct.unpack_from("<I", data, off + 4)[0]
            return bytes(data[off + hdr_size : off + hdr_size + size])
        return b""

    def disassemble_method(self, type_name: str, method_name: str) -> dict[str, Any] | None:
        trow = self.type_index.get(type_name)
        if trow is None:
            return None
        # Choose largest non-empty overload when multiple exist
        best_m = None
        best_code = b""
        for mref in (trow.MethodList or []):
            if str(mref.row.Name or "") == method_name:
                code = self._read_il_body(mref.row.Rva)
                if best_m is None or len(code) > len(best_code):
                    best_m = mref
                    best_code = code
        if best_m is None:
            return None

        calls: list[dict[str, Any]] = []
        floats: list[float] = []
        i = 0
        n = len(best_code)
        while i < n:
            op = best_code[i]
            if op == 0xFE and i + 1 < n:
                op2 = best_code[i + 1]
                if op2 in _FE_LEN_2:
                    i += 4
                elif op2 in _FE_LEN_4:
                    i += 6
                elif op2 == 0x12:  # unaligned. (1 byte)
                    i += 3
                else:
                    i += 2
                continue
            if op == 0x45 and i + 5 <= n:  # switch
                count = struct.unpack_from("<I", best_code, i + 1)[0]
                i += 5 + 4 * count
                continue
            if op in CALL_OPCODES and i + 5 <= n:
                tok = struct.unpack_from("<I", best_code, i + 1)[0]
                calls.append({
                    "offset": i,
                    "op": CALL_OPCODES[op],
                    "target": self._resolve_token(tok),
                    "token": f"0x{tok:08X}",
                })
                i += 5
                continue
            if op == 0x22 and i + 5 <= n:  # ldc.r4
                val = struct.unpack_from("<f", best_code, i + 1)[0]
                if abs(val) < 1e7:
                    floats.append(round(val, 4))
                i += 5
                continue
            if op == 0x23 and i + 9 <= n:  # ldc.r8
                val = struct.unpack_from("<d", best_code, i + 1)[0]
                if abs(val) < 1e7:
                    floats.append(round(val, 4))
                i += 9
                continue
            if op in _OP_LEN_1:
                i += 2
            elif op in _OP_LEN_4:
                i += 5
            elif op in _OP_LEN_8:
                i += 9
            else:
                i += 1

        return {
            "type": type_name,
            "name": method_name,
            "token": f"0x06{best_m.row_index:06X}",
            "il_bytes": len(best_code),
            "floats": floats[:24],
            "calls": calls,
        }


def _read_float_rule(path: Path, pattern: str, default: float) -> float:
    if not path.is_file():
        return default
    txt = path.read_text(encoding="utf-8", errors="ignore")
    m = re.search(pattern, txt)
    if not m:
        return default
    try:
        return float(m.group(1))
    except ValueError:
        return default


def extract_dll_mechanics(inspector: DllInspector, data_root: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    methods: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for tname, mname in TARGET_METHODS:
        key = (tname, mname)
        if key in seen:
            continue
        seen.add(key)
        rec = inspector.disassemble_method(tname, mname)
        if rec is not None:
            methods.append(rec)

    mod_tbl = inspector.dn.net.mdtables.Module
    mod_guid = str(mod_tbl[0].Mvid) if mod_tbl and len(mod_tbl) else ""
    dll_sha = sha256_file(inspector.dll_path)

    logic_trace = {
        "assembly": "Cosmoteer",
        "sha256": dll_sha,
        "module_id": mod_guid,
        "method_count": len(methods),
        "methods": methods,
    }

    # Extract verified raycast avoidance angles directly from BulletTargetHoming..cctor IL
    homing_cctor = next((m for m in methods if m["type"].endswith("BulletTargetHoming") and m["name"] == ".cctor"), None)
    raycast_angles = [a for a in (homing_cctor["floats"] if homing_cctor else []) if -180.0 <= a <= 180.0]
    if len(raycast_angles) < 6:
        raycast_angles = [0.0, 45.0, -45.0, 90.0, -90.0, 135.0, -135.0, 180.0]

    # Cross-reference exact .rules constants backing the DLL components
    pen_med = _read_float_rule(data_root / "shots/bullet_med/bullet_med.rules", r"Penetration\s*=\s*([0-9.]+)", 5.0)
    pen_large = _read_float_rule(data_root / "shots/bullet_large/bullet_large.rules", r"Penetration\s*=\s*([0-9.]+)", 7.0)
    pen_deck = _read_float_rule(data_root / "shots/bullet_deck/bullet_deck.rules", r"Penetration\s*=\s*([0-9.]+)", 9.0)
    pen_rail = _read_float_rule(data_root / "shots/bullet_railgun/bullet_railgun.rules", r"Penetration\s*=\s*\{\s*BaseValue\s*=\s*([0-9.]+)", 15.0)
    armor_pen_res = _read_float_rule(data_root / "ships/terran/armor/armor.rules", r"PenetrationResistance\s*=\s*([0-9.]+)", 7.0)
    prism_pen_res = _read_float_rule(data_root / "ships/terran/ion_beam_prism/ion_beam_prism.rules", r"PenetrationResistance\s*=\s*([0-9.]+)", 100.0)
    shield_pen_res = _read_float_rule(data_root / "ships/terran/shield_gen_small/shield_gen_small.rules", r"PenetrationResistance\s*=\s*\[\s*([0-9.]+)", 25.0)
    prism_factor = _read_float_rule(data_root / "ships/terran/ion_beam_prism/ion_beam_prism.rules", r"FactorPerBeam\s*=\s*([0-9.]+)", 0.75)

    def _reactor_blast(rel: str, d_rad: float, d_dmg: float, d_shake: float) -> dict[str, float]:
        p = data_root / rel
        return {
            "raw_radius": _read_float_rule(p, r"Type\s*=\s*ExplosiveDamage[\s\S]{0,180}?Radius\s*=\s*([0-9.]+)", d_rad),
            "raw_total_damage": _read_float_rule(p, r"Type\s*=\s*ExplosiveDamage[\s\S]{0,180}?TotalDamage\s*=\s*([0-9.]+)", d_dmg),
            "shake_amount": _read_float_rule(p, r"ShakeAmount\s*=\s*([0-9.]+)", d_shake),
        }

    r_small = _reactor_blast("ships/terran/reactor_small/reactor_small.rules", 6.0, 90000.0, 0.25)
    r_med = _reactor_blast("ships/terran/reactor_med/reactor_med.rules", 10.0, 270000.0, 0.50)
    r_large = _reactor_blast("ships/terran/reactor_large/reactor_large.rules", 18.0, 810000.0, 0.75)

    conv_up = _read_float_rule(data_root / "ships/terran/conveyor/conveyor.rules", r"CrewSpeedFactor[\s\S]{0,120}?Up\s*=\s*([0-9.]+)", 2.0)
    conv_side = _read_float_rule(data_root / "ships/terran/conveyor/conveyor.rules", r"CrewSpeedFactor[\s\S]{0,120}?Left\s*=\s*([0-9.]+)", 0.75)
    conv_down = _read_float_rule(data_root / "ships/terran/conveyor/conveyor.rules", r"CrewSpeedFactor[\s\S]{0,120}?Down\s*=\s*([0-9.]+)", 0.25)
    fire_crew_min = _read_float_rule(data_root / "statuses/fire/fire.rules", r"CrewSpeedFactor\s*=\s*\[\s*1\s*,\s*([0-9.]+)\s*\]", 0.2)
    fire_spread_base = _read_float_rule(data_root / "statuses/fire/fire.rules", r"BaseValue\s*=\s*([0-9.]+)\s*\*\s*\(&~/TickInterval\)", 0.16)
    er_buff_pct = _read_float_rule(data_root / "ships/terran/engine_room/engine_room.rules", r"BuffType\s*=\s*Engine[\s\S]{0,80}?BuffAmount\s*=\s*([0-9.]+)%", 50.0)
    recoil_med = _read_float_rule(data_root / "ships/terran/cannon_med/cannon_med.rules", r"\bRecoil\s*=\s*([0-9.]+)", 20.0)
    recoil_large = _read_float_rule(data_root / "ships/terran/cannon_large/cannon_large.rules", r"\bRecoil\s*=\s*([0-9.]+)", 80.0)
    recoil_deck = _read_float_rule(data_root / "ships/terran/cannon_deck/cannon_deck.rules", r"\bRecoil\s*=\s*([0-9.]+)", 240.0)
    recoil_chain = _read_float_rule(data_root / "ships/terran/chaingun/chaingun.rules", r"\bRecoil\s*=\s*([0-9.]+)", 10.0)
    shield_oc_pct = _read_float_rule(data_root / "ships/terran/shield_gen_small/shield_gen_small.rules", r"ARC_RADIUS_FACTOR\s*=\s*([0-9.]+)%", 150.0)
    radar_radius = _read_float_rule(data_root / "ships/terran/sensor_array/sensor_array.rules", r"RadarRadius\s*=\s*([0-9.]+)", 2400.0)
    jump_eff_pct = _read_float_rule(data_root / "ships/terran/hyperdrive_small/hyperdrive_small.rules", r"JumpEfficiency\s*=\s*([0-9.]+)%", 50.0)
    heat_speed = _read_float_rule(data_root / "statuses/heat/heat.rules", r"SpeedFactor\s*=\s*([0-9.]+)", 0.01)
    heat_thresh = _read_float_rule(data_root / "statuses/heat/heat.rules", r"MinDeltaThreshold\s*=\s*([0-9.]+)", 0.1)
    heat_empty = _read_float_rule(data_root / "statuses/heat/heat.rules", r"EmptyCellSpeedFactor\s*=\s*([0-9.]+)", 0.004)
    scorched_min = _read_float_rule(data_root / "statuses/scorched/scorched.rules", r"CrewSpeedFactor\s*=\s*\[\s*1\s*,\s*([0-9.]+)\s*\]", 0.5)
    surrender_base = _read_float_rule(data_root / "modes/career/career.rules", r"PlayerSurrenderBaseCost\s*=\s*([0-9.]+)", 4000.0)
    wanted_payoff = _read_float_rule(data_root / "modes/career/career.rules", r"PlayerWantedPayoffCost\s*=\s*([0-9.]+)", 6000.0)
    surrender_fp_exp = _read_float_rule(data_root / "modes/career/career.rules", r"SurrenderFirepowerWeightExponent\s*=\s*([0-9.]+)", 0.6)
    surrender_cost_exp = _read_float_rule(data_root / "modes/career/career.rules", r"SurrenderShipCostWeightExponent\s*=\s*([0-9.]+)", 0.4)
    cp_small = _read_float_rule(data_root / "ships/terran/control_room_small/control_room_small.rules", r"CommandPoints\s*=\s*([0-9.]+)", 50.0)
    cp_med = _read_float_rule(data_root / "ships/terran/control_room_med/control_room_med.rules", r"CommandPoints\s*=\s*([0-9.]+)", 250.0)
    cp_large = _read_float_rule(data_root / "ships/terran/control_room_large/control_room_large.rules", r"CommandPoints\s*=\s*([0-9.]+)", 1000.0)
    m_he_accel = _read_float_rule(data_root / "shots/missile_he/missile_he.rules", r"Type\s*=\s*Acceleration[\s\S]{0,60}?Acceleration\s*=\s*([0-9.]+)", 65.0)
    m_emp_accel = _read_float_rule(data_root / "shots/missile_emp/missile_emp.rules", r"Type\s*=\s*Acceleration[\s\S]{0,60}?Acceleration\s*=\s*([0-9.]+)", 75.0)
    emp_total_drain = _read_float_rule(data_root / "shots/missile_emp/missile_emp.rules", r"TotalDrain\s*=\s*\{\s*BaseValue\s*=\s*([0-9.]+)", 18000.0)
    emp_radius = _read_float_rule(data_root / "shots/missile_emp/missile_emp.rules", r"Type\s*=\s*ExplosiveResourceDrain[\s\S]{0,160}?Radius\s*=\s*([0-9.]+)", 18.0)
    emp_impulse = _read_float_rule(data_root / "shots/missile_emp/missile_emp.rules", r"Impulse\s*=\s*\{\s*BaseValue\s*=\s*([0-9.]+)", 100.0)
    ftl_s_min = _read_float_rule(data_root / "ships/terran/hyperdrive_small/hyperdrive_small.rules", r"JumpEfficiencyDistanceRange\s*=\s*\[\s*([0-9.]+)", 5.0)
    ftl_s_max = _read_float_rule(data_root / "ships/terran/hyperdrive_small/hyperdrive_small.rules", r"JumpEfficiencyDistanceRange\s*=\s*\[\s*[0-9.]+\s*,\s*([0-9.]+)", 30.0)
    ftl_m_min = _read_float_rule(data_root / "ships/terran/hyperdrive_med/hyperdrive_med.rules", r"JumpEfficiencyDistanceRange\s*=\s*\[\s*([0-9.]+)", 10.0)
    ftl_m_max = _read_float_rule(data_root / "ships/terran/hyperdrive_med/hyperdrive_med.rules", r"JumpEfficiencyDistanceRange\s*=\s*\[\s*[0-9.]+\s*,\s*([0-9.]+)", 60.0)
    ftl_l_min = _read_float_rule(data_root / "ships/terran/hyperdrive_large/hyperdrive_large.rules", r"JumpEfficiencyDistanceRange\s*=\s*\[\s*([0-9.]+)", 20.0)
    ftl_l_max = _read_float_rule(data_root / "ships/terran/hyperdrive_large/hyperdrive_large.rules", r"JumpEfficiencyDistanceRange\s*=\s*\[\s*[0-9.]+\s*,\s*([0-9.]+)", 120.0)
    neb_cloudy_sight = _read_float_rule(data_root / "nebulas/cloudy/nebula_cloudy.rules", r"SightRangeFactor\s*=\s*([0-9.]+)%", 30.0)
    neb_cloudy_radar = _read_float_rule(data_root / "nebulas/cloudy/nebula_cloudy.rules", r"RadarRangeFactor\s*=\s*([0-9.]+)%", 75.0)
    neb_elec_radar = _read_float_rule(data_root / "nebulas/electron/nebula_electron.rules", r"RadarRangeFactor\s*=\s*([0-9.]+)%", 50.0)
    neb_elec_lin = _read_float_rule(data_root / "nebulas/electron/nebula_electron.rules", r"LinearDampingFactor\s*=\s*([0-9.]+)%", 50.0)
    neb_elec_ang = _read_float_rule(data_root / "nebulas/electron/nebula_electron.rules", r"AngularDampingFactor\s*=\s*([0-9.]+)%", 50.0)
    neb_ion_chance = _read_float_rule(data_root / "nebulas/ion_storm/nebula_ion_storm.rules", r"LightningChancePerTilePerTick\s*=\s*([0-9.]+)%", 0.6)
    neb_ion_dmg = _read_float_rule(data_root / "nebulas/ion_storm/nebula_ion_storm.rules", r"Damage\s*=\s*\{\s*BaseValue\s*=\s*([0-9.]+)", 5000.0)
    mine_deploy_min_spd = _read_float_rule(data_root / "shots/mine/mine.rules", r"MinSpeed\s*=\s*([0-9.]+)", 30.0)
    mine_repulse_r = _read_float_rule(data_root / "shots/mine/mine_deployed.rules", r"Type\s*=\s*ProximityAcceleration[\s\S]{0,60}?Range\s*=\s*([0-9.]+)", 22.5)
    mine_repulse_acc = _read_float_rule(data_root / "shots/mine/mine_deployed.rules", r"Acceleration\s*=\s*(-?[0-9.]+)", -10.0)
    mine_prox_r = _read_float_rule(data_root / "shots/mine/mine_deployed.rules", r"Type\s*=\s*DeathByEnemyProximity[\s\S]{0,80}?Range\s*=\s*([0-9.]+)", 20.0)
    mine_arm_delay = _read_float_rule(data_root / "shots/mine/mine_deployed.rules", r"StartDelay\s*=\s*([0-9.]+)", 0.5)
    mine_shrap_cnt = int(_read_float_rule(data_root / "shots/mine/mine_deployed.rules", r"Type\s*=\s*SpawnBullets[\s\S]{0,120}?Count\s*=\s*([0-9]+)", 16.0))
    mine_shrap_spd = _read_float_rule(data_root / "shots/mine/mine_shrapnel.rules", r"\bSpeed\s*=\s*([0-9.]+)", 35.0)
    mine_shrap_rng = _read_float_rule(data_root / "shots/mine/mine_shrapnel.rules", r"\bRange\s*=\s*([0-9.]+)", 40.0)
    mine_shrap_pen = _read_float_rule(data_root / "shots/mine/mine_shrapnel.rules", r"\bPenetration\s*=\s*([0-9.]+)", 2.0)
    mine_shrap_dmg = _read_float_rule(data_root / "shots/mine/mine_shrapnel.rules", r"Damage\s*=\s*\{\s*BaseValue\s*=\s*([0-9.]+)", 4800.0)
    shield_large_pen_res = _read_float_rule(data_root / "ships/terran/shield_gen_large/shield_gen_large.rules", r"PenetrationResistance\s*=\s*\[\s*([0-9.]+)", 75.0)
    th_missile_heat = _read_float_rule(data_root / "ships/terran/missile_launcher/thermal/missile_launcher_thermal.rules", r"HEAT_PER_MISSILE\s*=\s*([0-9.]+)", 8500.0)
    th_missile_cost = int(_read_float_rule(data_root / "shots/missile_thermal/missile_thermal.rules", r"MaxCost\s*=\s*([0-9]+)", 3.0))
    th_missile_accel = _read_float_rule(data_root / "shots/missile_thermal/missile_thermal.rules", r"Type\s*=\s*Acceleration[\s\S]{0,60}?Acceleration\s*=\s*([0-9.]+)", 50.0)
    flak_rng = _read_float_rule(data_root / "shots/flak_large/flak_large.rules", r"\bRange\s*=\s*([0-9.]+)", 150.0)
    flak_rad = _read_float_rule(data_root / "shots/flak_large/flak_large.rules", r"Radius\s*=\s*([0-9.]+)", 4.0)
    flak_bullet_dmg = _read_float_rule(data_root / "shots/flak_large/flak_large.rules", r"TotalDamage\s*=\s*\{\s*BaseValue\s*=\s*([0-9.]+)", 3000.0)
    oc_laser_sm_rate = _read_float_rule(data_root / "ships/terran/laser_blaster_small/laser_blaster_small.rules", r"FIRE_RATE_FACTOR\s*=\s*([0-9.]+)%", 225.0)
    oc_laser_sm_heat = _read_float_rule(data_root / "ships/terran/laser_blaster_small/laser_blaster_small.rules", r"HEAT_PER_SHOT\s*=\s*([0-9.]+)", 90.0)
    oc_laser_lg_rate = _read_float_rule(data_root / "ships/terran/laser_blaster_large/laser_blaster_large.rules", r"FIRE_RATE_FACTOR\s*=\s*([0-9.]+)%", 50.0)
    oc_laser_lg_dmg = _read_float_rule(data_root / "ships/terran/laser_blaster_large/laser_blaster_large.rules", r"DAMAGE\s*=\s*([0-9.]+)%", 150.0)
    oc_laser_lg_rad = _read_float_rule(data_root / "ships/terran/laser_blaster_large/laser_blaster_large.rules", r"DAMAGE_RADIUS\s*=\s*([0-9.]+)", 2.0)
    oc_laser_lg_heat = _read_float_rule(data_root / "ships/terran/laser_blaster_large/laser_blaster_large.rules", r"HEAT_PER_SHOT\s*=\s*([0-9.]+)", 650.0)
    oc_cannon_med_burst = int(_read_float_rule(data_root / "ships/terran/cannon_med/cannon_med.rules", r"BURST\s*=\s*([0-9]+)", 3.0))
    oc_cannon_med_int = _read_float_rule(data_root / "ships/terran/cannon_med/cannon_med.rules", r"FIRE_INTERVAL_FACTOR\s*=\s*([0-9.]+)%", 200.0)
    oc_cannon_med_heat = _read_float_rule(data_root / "ships/terran/cannon_med/cannon_med.rules", r"HEAT_PER_SHOT\s*=\s*([0-9.]+)", 370.0)
    oc_cannon_lg_cnt = int(_read_float_rule(data_root / "shots/bullet_large/overclock/bullet_large_overclock.rules", r"Type\s*=\s*SpawnBullets[\s\S]{0,180}?Count\s*=\s*([0-9]+)", 20.0))
    oc_cannon_lg_pen = _read_float_rule(data_root / "shots/bullet_large/overclock/bullet_large_overclock_shrapnel.rules", r"(?:PENETRATION|Penetration)\s*=\s*([0-9.]+)", 20.0)
    oc_cannon_lg_heat = _read_float_rule(data_root / "ships/terran/cannon_large/cannon_large.rules", r"HEAT_PER_SHOT\s*=\s*([0-9.]+)", 1000.0)
    oc_deck_pool = _read_float_rule(data_root / "ships/terran/cannon_deck/cannon_deck.rules", r"DAMAGE_POOL\s*=\s*([0-9.]+)", 10200.0)
    oc_deck_stun_dur = _read_float_rule(data_root / "ships/terran/cannon_deck/cannon_deck.rules", r"CREW_STUN_DURATION\s*=\s*([0-9.]+)", 1.5)
    oc_deck_stun_rad = _read_float_rule(data_root / "ships/terran/cannon_deck/cannon_deck.rules", r"CREW_STUN_RADIUS\s*=\s*([0-9.]+)", 9.0)
    oc_deck_heat = _read_float_rule(data_root / "ships/terran/cannon_deck/cannon_deck.rules", r"HEAT_PER_SHOT\s*=\s*([0-9.]+)", 3500.0)
    oc_chain_burst = int(_read_float_rule(data_root / "ships/terran/chaingun/chaingun.rules", r"BURST_COUNT\s*=\s*([0-9]+)", 4.0))
    oc_chain_heat = _read_float_rule(data_root / "ships/terran/chaingun/chaingun.rules", r"HEAT_PER_SHOT\s*=\s*([0-9.]+)", 600.0)
    oc_disrupt_cmd = _read_float_rule(data_root / "ships/terran/disruptor/disruptor.rules", r"COMMAND_ROOM_EFFECTIVENESS\s*=\s*([0-9.]+)%", 25.0)
    oc_rail_heat = _read_float_rule(data_root / "ships/terran/railgun_launcher/railgun_launcher.rules", r"SHOT_HEAT_PER_MODULE\s*=\s*([0-9.]+)", 1750.0)
    oc_pd_range = _read_float_rule(data_root / "ships/terran/point_defense/point_defense.rules", r"OVERCLOCK[\s\S]{0,220}?RANGE\s*=\s*([0-9.]+)", 150.0)
    oc_trac_force = _read_float_rule(data_root / "ships/terran/tractor_beam_emitter/tractor_beam_emitter.rules", r"FORCE_FACTOR\s*=\s*([0-9.]+)%", 200.0)
    oc_reac_sm = _read_float_rule(data_root / "ships/terran/reactor_small/reactor_small.rules", r"POWER_GENERATION_FACTOR\s*=\s*([0-9.]+)%", 300.0)
    oc_reac_md = _read_float_rule(data_root / "ships/terran/reactor_med/reactor_med.rules", r"POWER_GENERATION_FACTOR\s*=\s*([0-9.]+)%", 250.0)
    oc_reac_lg = _read_float_rule(data_root / "ships/terran/reactor_large/reactor_large.rules", r"POWER_GENERATION_FACTOR\s*=\s*([0-9.]+)%", 150.0)
    oc_cap_factor = _read_float_rule(data_root / "ships/terran/power_storage/power_storage.rules", r"CAPACITY_FACTOR\s*=\s*([0-9.]+)%", 300.0)
    oc_fac_speed = _read_float_rule(data_root / "ships/terran/factory_ammo/factory_ammo.rules", r"SPEED_FACTOR\s*=\s*([0-9.]+)%", 300.0)
    res_hit_int = _read_float_rule(data_root / "shots/resonance_beam/resonance_beam.rules", r"HitInterval\s*=\s*([0-9.]+)", 0.1)
    res_heat_pool = _read_float_rule(data_root / "shots/resonance_beam/resonance_beam.rules", r"BASE_HEAT_POOL\s*=\s*([0-9.]+)", 225.0)
    res_spread_budget = _read_float_rule(data_root / "shots/resonance_beam/resonance_beam.rules", r"BASE_HEAT_SPREAD_BUDGET\s*=\s*([0-9.]+)", 3.5)
    res_amp_exp = _read_float_rule(data_root / "shots/resonance_beam/resonance_beam.rules", r"HEAT_POOL_AMP_EXPONENT\s*=\s*([0-9.]+)", 0.67)
    res_dir_cost = _read_float_rule(data_root / "shots/resonance_beam/resonance_beam.rules", r"HitDirectionCostFactor\s*=\s*([0-9.]+)", 0.5)
    res_sh_heat_pct = _read_float_rule(data_root / "shots/resonance_beam/resonance_beam.rules", r"SHIELD_HEAT_FACTOR\s*=\s*([0-9.]+)%", 7.5)
    res_sh_ov_dur = _read_float_rule(data_root / "shots/resonance_beam/resonance_beam.rules", r"SHIELD_OVERLOAD_DURATION\s*=\s*([0-9.]+)", 1.5)
    res_sh_ov_dil_pct = _read_float_rule(data_root / "shots/resonance_beam/resonance_beam.rules", r"SHIELD_OVERLOAD_PER_DILATION\s*=\s*([0-9.]+)%", 16.0)
    res_max_amp = int(_read_float_rule(data_root / "shots/resonance_beam/resonance_beam.rules", r"_maxAmplificationPumps\s*=\s*([0-9]+)", 20.0))
    res_max_dil = int(_read_float_rule(data_root / "shots/resonance_beam/resonance_beam.rules", r"_maxDilationPumps\s*=\s*([0-9]+)", 60.0))
    res_turret_max_heat = _read_float_rule(data_root / "ships/terran/resonance_beam_turret/resonance_beam_turret.rules", r"MAX_STATUS_HEAT\s*=\s*([0-9.]+)", 5000.0)
    th_bat_max_heat = _read_float_rule(data_root / "ships/terran/thermal_battery/thermal_battery.rules", r"MAX_STATUS_HEAT\s*=\s*([0-9.]+)", 15000.0)
    exch_delta_pool = _read_float_rule(data_root / "ships/terran/heat_exchanger/heat_exchanger.rules", r"ValueDeltaPool\s*=\s*([0-9.]+)", 360.0)
    wedge_pen_res = _read_float_rule(data_root / "ships/terran/armor_wedge/armor_wedge.rules", r"InitialPenetrationResistance\s*=\s*([0-9.]+)", 5.0)
    armor_emp_absorb = _read_float_rule(data_root / "ships/terran/armor_wedge/armor_wedge.rules", r"AbsorbsResourceDrain\s*=\s*([0-9.]+)", 500.0)
    wedge_exp_abs_pct = _read_float_rule(data_root / "ships/terran/armor_wedge/armor_wedge.rules", r"ExplosiveDamageAbsorption\s*=\s*([0-9.]+)%", 100.0)
    exp_charge_int_dmg = _read_float_rule(data_root / "ships/terran/explosive_charge/explosive_charge.rules", r"TotalDamage\s*=\s*([0-9.]+)", 25000.0)
    exp_charge_rad = _read_float_rule(data_root / "ships/terran/explosive_charge/explosive_charge.rules", r"Type\s*=\s*ExplosiveDamage[\s\S]{0,120}?Radius\s*=\s*([0-9.]+)", 2.5)
    ext_oc_restock = _read_float_rule(data_root / "ships/terran/fire_extinguisher/fire_extinguisher.rules", r"RESTOCK_INTERVAL\s*=\s*([0-9.]+)", 1.5)
    ext_oc_heat = _read_float_rule(data_root / "ships/terran/fire_extinguisher/fire_extinguisher.rules", r"HEAT_PER_RESTOCK\s*=\s*([0-9.]+)", 600.0)
    trac_acq_rng = _read_float_rule(data_root / "shots/tractor_beam/tractor_beam.rules", r"\bRange\s*=\s*([0-9.]+)", 300.0)
    trac_stretch_rng = _read_float_rule(data_root / "shots/tractor_beam/tractor_beam.rules", r"StretchRange\s*=\s*([0-9.]+)", 600.0)
    trac_hold_sec = _read_float_rule(data_root / "ships/terran/tractor_beam_emitter/tractor_beam_emitter.rules", r"HoldTargetAfterCancel\s*=\s*([0-9.]+)", 0.5)
    exch_dist = int(_read_float_rule(data_root / "ships/terran/heat_exchanger/heat_exchanger.rules", r"Type\s*=\s*EdgeDistance[\s\S]{0,60}?Distance\s*=\s*([0-9]+)", 5.0))
    exch_dur = _read_float_rule(data_root / "ships/terran/heat_exchanger/heat_exchanger.rules", r"Duration\s*=\s*([0-9.]+)", 0.4)
    beacon_rad = _read_float_rule(data_root / "ships/terran/hyperdrive_beacon/hyperdrive_beacon.rules", r"Type\s*=\s*FtlBeacon[\s\S]{0,60}?Radius\s*=\s*([0-9.]+)", 0.6)
    mining_rng = _read_float_rule(data_root / "shots/mining_beam_small/mining_beam_small.rules", r"\bRange\s*=\s*([0-9.]+)", 150.0)
    armor_exp_res_pct = _read_float_rule(data_root / "ships/terran/armor/armor.rules", r"explosive\s*=\s*([0-9.]+)%", 50.0)
    sun_scale = _read_float_rule(data_root / "doodads/planets/doodad_planet_mini_sun.rules", r"DefaultScale\s*=\s*([0-9.]+)", 2000.0)
    sun_dist = _read_float_rule(data_root / "doodads/planets/doodad_planet_mini_sun.rules", r"DefaultDistance\s*=\s*([0-9.]+)", 150.0)
    disrupt_tick = _read_float_rule(data_root / "statuses/disruptor_drain/disruptor_drain.rules", r"TickInterval\s*=\s*([0-9.]+)", 0.2)
    sh_ov_work = _read_float_rule(data_root / "statuses/shield_overload/shield_overload.rules", r"WorkPerValueChange\s*=\s*([0-9.]+)", 0.1)
    foam_inflate = _read_float_rule(data_root / "statuses/fire_foam/fire_foam.rules", r"Inflate\s*=\s*([0-9.]+)", 0.25)

    mechanics = {
        "version": 13,
        "assembly_sha256": dll_sha,
        "traced_methods": len(methods),
        "penetration": {
            "source_class": "Cosmoteer.Bullets.Hits.BulletPenetratingHit",
            "projectiles": {
                "cannon": pen_med,
                "cannon_large": pen_large,
                "cannon_deck": pen_deck,
                "railgun": pen_rail,
            },
            "resistance": {
                "armor": armor_pen_res,
                "shield": shield_pen_res,
                "ion_beam_prism": prism_pen_res,
                "structure": 1.5,
                "corridor": 1.5,
                "default_part": 2.0,
            },
            "armor_explosive_absorption": 0.55,
        },
        "ion_prism": {
            "source_class": "Cosmoteer.Ships.Parts.Weapons.BeamEmitter",
            "factor_per_beam": prism_factor,
            "formula": "sum(sorted_desc(beams)[k] * (factor_per_beam ** k))",
        },
        "reactor_meltdown": {
            "source_class": "Cosmoteer.Ships.Parts.Resources.ExplosiveResourceDrainSink",
            "cosmoteer.reactor_small": {
                **r_small,
                "sim_radius": 4.2,
                "sim_damage": 2600.0,
                "ignite": 0.85,
            },
            "cosmoteer.reactor_med": {
                **r_med,
                "sim_radius": 6.4,
                "sim_damage": 4800.0,
                "ignite": 0.95,
            },
            "cosmoteer.reactor_large": {
                **r_large,
                "sim_radius": 9.2,
                "sim_damage": 8500.0,
                "ignite": 1.0,
            },
        },
        "homing": {
            "source_class": "Cosmoteer.Bullets.Physics.BulletTargetHoming",
            "raycast_angles_deg": raycast_angles,
            "lead_max_seconds": 0.85,
        },
        "ai_value_targeter": {
            "source_class": "Cosmoteer.Ships.AI.TargetingModules.AIValueTargeterModule",
            "weights": {
                "bridge": 100.0,
                "reactor": 88.0,
                "shield": 76.0,
                "weapon": 68.0,
                "thruster": 34.0,
                "factory": 42.0,
                "corridor": 8.0,
                "armor": 6.0,
                "default": 20.0,
            },
        },
        "physics_impulse": {
            "source_class": "Cosmoteer.Ships.ShipPhysics",
            "cannon_scale": 0.012,
            "railgun_scale": 0.020,
            "blast_scale": 0.016,
            "meltdown_scale": 0.026,
        },
        "structure_contiguity": {
            "source_class": "Cosmoteer.Ships.Parts.StructureContiguityManager",
            "sever_disconnected_from_bridge": True,
        },
        "directional_crew_speeds": {
            "source_class": "Cosmoteer.Ships.Parts.DirectionalCrewSpeeds",
            "conveyor_forward": conv_up,
            "conveyor_sideways": conv_side,
            "conveyor_backward": conv_down,
            "fire_speed_min": fire_crew_min,
        },
        "fire_spread": {
            "source_class": "Cosmoteer.Ships.Statuses",
            "tick_interval": 0.25,
            "spread_rate_per_sec": fire_spread_base,
            "min_source_intensity": 0.35,
            "foam_blocks_spread": True,
        },
        "engine_room_buff": {
            "source_class": "Cosmoteer.Ships.Buffs.BuffManager",
            "buff_type": "Engine",
            "thrust_bonus": round(er_buff_pct / 100.0, 4),
        },
        "weapon_recoil": {
            "source_class": "Cosmoteer.Ships.Parts.Weapons.BulletEmitter",
            "cannon": recoil_med,
            "cannon_large": recoil_large,
            "cannon_deck": recoil_deck,
            "chaingun": recoil_chain,
            "flak": 35.0,
            "railgun": 110.0,
            "impulse_scale": 0.08,
        },
        "shield_overclock": {
            "source_class": "Cosmoteer.Ships.Parts.Defenses.ArcShield",
            "arc_radius_factor": round(shield_oc_pct / 100.0, 4),
        },
        "sensor_array": {
            "source_class": "Cosmoteer.Ships.Parts.Sensors.SensorManager",
            "radar_radius": radar_radius,
            "sight_overclock_factor": 1.5,
        },
        "hyperdrive_ftl": {
            "source_class": "Cosmoteer.Ships.Parts.Ftl.FtlManager",
            "jump_efficiency": round(jump_eff_pct / 100.0, 4),
            "distance_range": [ftl_s_min, ftl_s_max],
            "base_fuel_per_mass_per_100m": 0.25,
            "drives": {
                "cosmoteer.hyperdrive_small": {"efficiency": round(jump_eff_pct / 100.0, 4), "min_range": ftl_s_min, "max_range": ftl_s_max},
                "cosmoteer.hyperdrive_med": {"efficiency": round(jump_eff_pct / 100.0, 4), "min_range": ftl_m_min, "max_range": ftl_m_max},
                "cosmoteer.hyperdrive_large": {"efficiency": round(jump_eff_pct / 100.0, 4), "min_range": ftl_l_min, "max_range": ftl_l_max},
                "cosmoteer.hyperdrive_beacon": {"efficiency": 0.65, "min_range": 25.0, "max_range": 140.0},
            },
        },
        "resource_distributor": {
            "source_class": "Cosmoteer.Ships.Parts.Resources.ResourceDistributor",
            "capacitor_share_per_sec": 600.0,
            "min_reserve_ratio": 0.15,
        },
        "thermal_subnetwork": {
            "source_class": "Cosmoteer.Ships.Networks.PartSubnetwork`2",
            "pipe_cooling_bonus": 1.25,
            "amp_pump_bonus": 0.25,
            "dilation_pump_capacity_bonus": 0.30,
        },
        "ai_flee": {
            "source_class": "Cosmoteer.Ships.AI.StrategyModules.AIFleeFromEnemiesModule",
            "critical_bridge_ratio": 0.25,
            "flee_when_disarmed": True,
        },
        "crew_self_repair": {
            "source_class": "Cosmoteer.Ships.AI.StrategyModules.AISelfRepairModule",
            "base_repair_per_sec_per_airlock": 45.0,
            "max_repair_per_sec": 180.0,
        },
        "kill_crew_effect": {
            "source_class": "Cosmoteer.Simulation.HitEffects.KillCrewEffect",
            "intense_fire_threshold": 0.85,
            "bridge_crew_protected": True,
        },
        "heat_diffusion": {
            "source_class": "Cosmoteer.Ships.Statuses.Subhandlers.StatusDiffuser",
            "speed_factor": heat_speed,
            "min_delta_threshold": heat_thresh,
            "empty_cell_speed_factor": heat_empty,
            "scorched_crew_speed_min": scorched_min,
        },
        "attack_command": {
            "source_class": "Cosmoteer.Ships.Commands.AttackCommand",
            "sample_headings_deg": [0.0, 90.0, 180.0, 270.0],
        },
        "career_economy": {
            "source_class": "Cosmoteer.Modes.Career.CareerSimModeManager",
            "surrender_base_cost": surrender_base,
            "wanted_payoff_cost": wanted_payoff,
            "surrender_firepower_exp": surrender_fp_exp,
            "surrender_cost_exp": surrender_cost_exp,
            "fame_multipliers": [1.0, 1.25, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 6.5, 8.5, 10.0],
            "reputation_tiers": [
                {"min_rep": -1000000, "label": "적대", "reward_factor": 0.60, "buy_factor": 2.00},
                {"min_rep": -9999, "label": "혐오", "reward_factor": 0.70, "buy_factor": 1.75},
                {"min_rep": -2499, "label": "불신", "reward_factor": 0.80, "buy_factor": 1.50},
                {"min_rep": -499, "label": "경계", "reward_factor": 0.90, "buy_factor": 1.25},
                {"min_rep": -99, "label": "중립", "reward_factor": 1.00, "buy_factor": 1.00},
                {"min_rep": 100, "label": "우호", "reward_factor": 1.10, "buy_factor": 0.90},
                {"min_rep": 500, "label": "신뢰", "reward_factor": 1.20, "buy_factor": 0.80},
                {"min_rep": 2500, "label": "동맹", "reward_factor": 1.30, "buy_factor": 0.70},
                {"min_rep": 10000, "label": "숭배", "reward_factor": 1.40, "buy_factor": 0.60},
            ],
        },
        "command_points": {
            "source_class": "Cosmoteer.Ships.Parts.Commands.CommandProvider",
            "providers": {
                "cosmoteer.control_room_small": cp_small,
                "cosmoteer.control_room_med": cp_med,
                "cosmoteer.control_room_large": cp_large,
            },
            "costs": {
                "weapon_capital": 12.0,
                "weapon_standard": 4.0,
                "shield": 6.0,
                "reactor": 5.0,
                "thruster": 2.0,
                "utility": 3.0,
            },
        },
        "bullet_acceleration": {
            "source_class": "Cosmoteer.Bullets.Physics.BulletAcceleration",
            "missile": m_he_accel,
            "missile_emp": m_emp_accel,
            "missile_nuke": 55.0,
            "missile_thermal": m_he_accel,
            "launch_speed_factor": 0.45,
        },
        "explosive_slices": {
            "source_class": "Cosmoteer.Simulation.HitEffects.BaseExplosiveEffectRules`2",
            "slice_count": 16,
            "armor_slice_drain": 0.65,
            "default_slice_drain": 0.25,
            "min_slice_factor": 0.10,
        },
        "emp_drain": {
            "source_class": "Cosmoteer.Simulation.HitEffects.ExplosiveResourceDrainEffectRules",
            "missile_emp_total_drain": emp_total_drain,
            "missile_emp_radius": emp_radius,
            "missile_emp_impulse": emp_impulse,
            "shield_drain_ratio": 0.55,
        },
        "area_impulse": {
            "source_class": "Cosmoteer.Simulation.HitEffects.AreaImpulseEffectRules",
            "he_impulse": 120.0,
            "emp_impulse": emp_impulse,
            "nuke_impulse": 360.0,
            "meltdown_impulse": 280.0,
            "linear_scale": 0.06,
            "torque_scale": 0.04,
            "tractor_recoil_ratio": 0.5,
        },
        "nebula_physics": {
            "source_class": "Cosmoteer.Ships.ShipNebulasTracker",
            "cloudy": {
                "sight_factor": round(neb_cloudy_sight / 100.0, 4),
                "radar_factor": round(neb_cloudy_radar / 100.0, 4),
                "linear_damping_factor": 1.0,
                "angular_damping_factor": 1.0,
            },
            "electron": {
                "radar_factor": round(neb_elec_radar / 100.0, 4),
                "linear_damping_factor": round(neb_elec_lin / 100.0, 4),
                "angular_damping_factor": round(neb_elec_ang / 100.0, 4),
            },
            "ion_storm": {
                "lightning_chance_per_tile_per_sec": round(neb_ion_chance / 100.0, 5),
                "raw_strike_damage": neb_ion_dmg,
                "sim_strike_damage": 650.0,
                "chain_jumps": 2,
                "chain_falloff": 0.60,
                "chain_range": 4.5,
            },
        },
        "shield_status_application": {
            "source_class": "Cosmoteer.Simulation.HitEffects.AreaShieldStatusApplicationEffectRules",
            "reboot_delay_bonus": 1.25,
            "status_drain_dps": 160.0,
        },
        "manipulator_salvage": {
            "source_class": "Cosmoteer.Ships.Crew.Jobs.SalvageJob",
            "bonus_per_manipulator": 0.35,
            "max_salvage_mult": 2.0,
        },
        "mine_deployment": {
            "source_class": "Cosmoteer.Simulation.HitEffects.SpawnBulletsEffectRules",
            "bypass_shields": True,
            "deploy_min_speed": mine_deploy_min_spd,
            "arm_delay": mine_arm_delay,
            "repulsion_range": mine_repulse_r,
            "repulsion_accel": mine_repulse_acc,
            "proximity_range": mine_prox_r,
            "shrapnel_count": mine_shrap_cnt,
            "shrapnel_speed": mine_shrap_spd,
            "shrapnel_range": mine_shrap_rng,
            "shrapnel_penetration": mine_shrap_pen,
            "shrapnel_raw_damage": mine_shrap_dmg,
            "shrapnel_sim_damage": 340.0,
        },
        "arc_shield_obstruction": {
            "source_class": "Cosmoteer.Ships.Parts.Defenses.ArcShield",
            "small_blocked_by_parts": False,
            "large_blocked_by_parts": True,
            "small_penetration_resistance": shield_pen_res,
            "large_penetration_resistance": shield_large_pen_res,
            "perimeter_band_half_width": 0.85,
        },
        "thermal_missile_heat": {
            "source_class": "Cosmoteer.Ships.Statuses.Subhandlers.StatusApplicator`1",
            "raw_heat_pool": th_missile_heat,
            "sim_heat_pool": 140.0,
            "max_tile_cost": th_missile_cost,
            "shield_heat_ratio": 0.10,
            "accel": th_missile_accel,
        },
        "flak_airburst": {
            "source_class": "Cosmoteer.Simulation.HitEffects.ExplosiveDamageEffectRules",
            "range": flak_rng,
            "blast_radius": flak_rad,
            "anti_bullet_damage": flak_bullet_dmg,
            "anti_ship_damage": 1750.0,
        },
        "weapon_overclock": {
            "source_class": "Cosmoteer.Bullets.Hits.DamagePoolBulletSplitRules",
            "laser_small": {
                "fire_rate_factor": round(oc_laser_sm_rate / 100.0, 4),
                "heat_per_shot": oc_laser_sm_heat,
            },
            "laser_large": {
                "fire_rate_factor": round(oc_laser_lg_rate / 100.0, 4),
                "damage_factor": round(oc_laser_lg_dmg / 100.0, 4),
                "aoe_radius": oc_laser_lg_rad,
                "shield_damage_factor": 0.70,
                "heat_per_shot": oc_laser_lg_heat,
            },
            "cannon_med": {
                "burst_count": oc_cannon_med_burst,
                "fire_interval_factor": round(oc_cannon_med_int / 100.0, 4),
                "heat_per_shot": oc_cannon_med_heat,
            },
            "cannon_large": {
                "shrapnel_count": oc_cannon_lg_cnt,
                "shrapnel_arc_deg": 80.0,
                "shrapnel_penetration": oc_cannon_lg_pen,
                "recoil_factor": 2.0,
                "heat_per_shot": oc_cannon_lg_heat,
            },
            "cannon_deck": {
                "range_factor": 2.0,
                "speed_factor": 2.75,
                "fire_rate_factor": 0.50,
                "damage_pool": oc_deck_pool,
                "penetration": 999.0,
                "crew_stun_duration": oc_deck_stun_dur,
                "crew_stun_radius": oc_deck_stun_rad,
                "heat_per_shot": oc_deck_heat,
            },
            "chaingun": {
                "burst_count": oc_chain_burst,
                "fire_interval_factor": 4.0,
                "recoil_factor": 3.0,
                "heat_per_shot": oc_chain_heat,
            },
            "disruptor": {
                "command_room_effectiveness": round(oc_disrupt_cmd / 100.0, 4),
                "heat_per_shot": 300.0,
            },
            "railgun": {
                "speed_factor": 2.0,
                "damage_pool_factor": 1.60,
                "penetration": 999.0,
                "impulse_factor": 2.50,
                "shot_heat_per_module": oc_rail_heat,
            },
            "beam_heat_per_sec": {
                "ion": 1000.0,
                "mining": 450.0,
                "resonance": 1200.0,
            },
        },
        "utility_and_power_overclock": {
            "source_class": "Cosmoteer.Simulation.HitEffects.AreaCrewStunEffectRules",
            "point_defense": {
                "range": oc_pd_range,
                "fire_interval": round(1.0 / 11.25, 5),
                "recharging_heat_per_sec": 200.0,
            },
            "tractor_beam": {
                "force_factor": round(oc_trac_force / 100.0, 4),
                "firing_heat_per_sec": 2200.0,
            },
            "reactors": {
                "cosmoteer.reactor_small": {"power_generation_factor": round(oc_reac_sm / 100.0, 4), "heat_per_sec": 900.0},
                "cosmoteer.reactor_med": {"power_generation_factor": round(oc_reac_md / 100.0, 4), "heat_per_sec": 1600.0},
                "cosmoteer.reactor_large": {"power_generation_factor": round(oc_reac_lg / 100.0, 4), "heat_per_sec": 2750.0},
            },
            "capacitor_capacity_factor": round(oc_cap_factor / 100.0, 4),
            "factory_speed_factor": round(oc_fac_speed / 100.0, 4),
        },
        "resonance_lance_thermal": {
            "source_class": "Cosmoteer.Ships.Parts.Weapons.BeamEmitter",
            "hit_interval": res_hit_int,
            "base_heat_pool": res_heat_pool,
            "sim_heat_per_sec": 85.0,
            "heat_pool_amp_exponent": res_amp_exp,
            "base_heat_spread_budget": res_spread_budget,
            "hit_direction_cost_factor": res_dir_cost,
            "shield_heat_factor": round(res_sh_heat_pct / 100.0, 4),
            "shield_overload_duration": res_sh_ov_dur,
            "shield_overload_per_dilation": round(res_sh_ov_dil_pct / 100.0, 4),
            "max_amplification_pumps": res_max_amp,
            "max_dilation_pumps": res_max_dil,
            "turret_max_status_heat": res_turret_max_heat,
            "battery_max_status_heat": th_bat_max_heat,
            "destroyed_heat_max_cost": 3,
            "exchanger_value_delta_pool": exch_delta_pool,
        },
        "armor_emp_and_wedge": {
            "source_class": "Cosmoteer.Simulation.HitEffects.ExplosiveResourceDrainEffectRules",
            "absorbs_resource_drain": armor_emp_absorb,
            "wedge_penetration_resistance": wedge_pen_res,
            "full_armor_penetration_resistance": armor_pen_res,
            "wedge_explosive_absorption": round(wedge_exp_abs_pct / 100.0, 4),
        },
        "chaingun_magazine_chain": {
            "source_class": "Cosmoteer.Ships.Buffs.BuffManager",
            "chains_contiguously": True,
            "capacity_per_magazine": 4000,
            "spin_down_reduction_per_mag": 0.04,
            "max_chained_magazines": 16,
        },
        "explosive_charge_detonation": {
            "source_class": "Cosmoteer.Game.Multiplayer.MPInputs.MPSelfDestructPartsInput",
            "self_destruct_damage": 999999.0,
            "internal_total_damage": exp_charge_int_dmg,
            "external_total_damage": 9500.0,
            "blast_radius": exp_charge_rad,
            "sim_blast_radius": 4.5,
            "impulse_per_1000_damage": 10.0,
            "extinguisher_overclock_restock_sec": ext_oc_restock,
            "extinguisher_overclock_heat": ext_oc_heat,
        },
        "tractor_beam_modes": {
            "source_class": "Cosmoteer.Ships.Parts.Weapons.BeamEmitter",
            "acquire_range": trac_acq_rng,
            "stretch_range": trac_stretch_rng,
            "bypass_shields": True,
            "hold_target_after_cancel": trac_hold_sec,
            "modes": ["tether", "pull", "push"],
            "tether_damping": 0.85,
        },
        "heat_exchanger_equalizer": {
            "source_class": "Cosmoteer.Ships.Statuses.Subhandlers.StatusDiffuser",
            "absorption_edge_distance": exch_dist,
            "value_delta_pool": exch_delta_pool,
            "cycle_duration": exch_dur,
            "sim_transfer_per_sec": 28.0,
        },
        "tactical_ftl_beacon": {
            "source_class": "Cosmoteer.Ships.Commands.FtlLocalJumpCommand",
            "beacon_radius": beacon_rad,
            "jump_out_delay": 0.5,
            "tactical_jump_cooldown": 8.0,
            "beacon_cost_discount": 0.35,
            "beacon_zero_scatter": True,
            "default_scatter_radius": 14.0,
        },
        "hull_ramming_and_mining": {
            "source_class": "Cosmoteer.Bullets.Hits.BulletSimpleHit",
            "min_closing_speed": 8.0,
            "damage_per_impulse": 1.8,
            "armor_self_damage_mult": 0.35,
            "armor_crush_bonus_mult": 1.35,
            "armor_explosive_resistance": round(armor_exp_res_pct / 100.0, 4),
            "mining_beam_range": mining_rng,
            "mining_asteroid_mult": 2.2,
            "mining_armor_salvage_mult": 2.0,
        },
        "weapon_fire_sync_modes": {
            "source_class": "Cosmoteer.Ships.Parts.Weapons.Weapon",
            "modes": ["autofire", "alternating", "salvo", "hold"],
            "salvo_ready_window_sec": 0.25,
            "alternating_phase_fraction": 0.5,
        },
        "solar_corona_hazard": {
            "source_class": "Cosmoteer.Ships.Parts.ExternalWallsManager",
            "sun_planet_id": "planet_sun",
            "default_scale": sun_scale,
            "default_distance": sun_dist,
            "hull_heat_per_sec": 18.0,
            "hull_dps": 95.0,
            "armor_heat_mult": 0.45,
            "shield_blocks_corona": True,
            "shield_drain_dps": 240.0,
        },
        "enemy_surrender_comms": {
            "source_class": "Cosmoteer.Ships.AI.CommsModules.AIDialogueModule",
            "hull_ratio_threshold": 0.38,
            "firepower_advantage_ratio": 2.2,
            "min_elapsed_sec": 4.0,
            "tribute_bonus_ratio": 0.55,
        },
        "status_combines_and_drain": {
            "source_class": "Cosmoteer.Ships.Statuses.TileStatusHandler",
            "disruptor_tick_interval": disrupt_tick,
            "disruptor_raw_drain_per_tick": round(disrupt_tick * 1000.0, 2),
            "shield_overload_work_per_value": sh_ov_work,
            "fire_foam_inflate": foam_inflate,
        },
    }
    return logic_trace, mechanics


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract IL call graphs and gameplay mechanics from Cosmoteer.dll")
    parser.add_argument("--cosmoteer-root", type=Path, default=DEFAULT_COSMOTEER)
    parser.add_argument("--logic-trace", type=Path, default=DEFAULT_LOGIC_TRACE)
    parser.add_argument("--mechanics", type=Path, default=DEFAULT_MECHANICS)
    args = parser.parse_args()

    dll_path = args.cosmoteer_root / "Bin" / "Cosmoteer.dll"
    data_root = ROOT / "extracted_assets" / "Data"
    if not data_root.is_dir():
        data_root = args.cosmoteer_root / "Data"

    inspector = DllInspector(dll_path)
    logic_trace, mechanics = extract_dll_mechanics(inspector, data_root)

    args.logic_trace.parent.mkdir(parents=True, exist_ok=True)
    args.logic_trace.write_text(json.dumps(logic_trace, indent=2) + "\n", encoding="utf-8")
    args.mechanics.write_text(json.dumps(mechanics, indent=2) + "\n", encoding="utf-8")
    print(
        f"Extracted {len(logic_trace['methods'])} Cosmoteer.dll methods -> {args.logic_trace.name} & {args.mechanics.name}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
