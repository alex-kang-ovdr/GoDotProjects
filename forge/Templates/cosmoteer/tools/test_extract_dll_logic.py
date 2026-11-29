import json
import os
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COSMOTEER_ROOT = Path(os.environ.get("COSMOTEER_ROOT", r"C:\Temp\Cosmoteer"))
LOGIC_TRACE_PATH = ROOT / "data" / "logic_trace.json"
MECHANICS_PATH = ROOT / "data" / "dll_mechanics.json"


class DllLogicExtractionTests(unittest.TestCase):
    def test_checked_in_logic_trace_and_dll_mechanics_cover_core_systems(self) -> None:
        self.assertTrue(LOGIC_TRACE_PATH.is_file(), "data/logic_trace.json must exist")
        self.assertTrue(MECHANICS_PATH.is_file(), "data/dll_mechanics.json must exist")

        trace = json.loads(LOGIC_TRACE_PATH.read_text(encoding="utf-8"))
        self.assertEqual(trace["assembly"], "Cosmoteer")
        self.assertGreaterEqual(len(trace["methods"]), 224)
        method_keys = {(m["type"], m["name"]) for m in trace["methods"]}
        for required in [
            ("Cosmoteer.Ships.Parts.Weapons.BulletEmitter", "Emit"),
            ("Cosmoteer.Ships.Parts.Weapons.BeamEmitter", "Emit"),
            ("Cosmoteer.Bullets.Hits.BulletPenetratingHit", "HandlePenetrationDamage"),
            ("Cosmoteer.Bullets.Physics.BulletTargetHoming", ".cctor"),
            ("Cosmoteer.Ships.Parts.Defenses.ArcShield", "ValidateShieldHit"),
            ("Cosmoteer.Ships.Parts.Defenses.ArcShield", "RecalculateArcRadius"),
            ("Cosmoteer.Ships.ShipPhysics", "ProcessUpdatedParts"),
            ("Cosmoteer.Ships.AI.TargetingModules.AIValueTargeterModule", "GetPartTargetValue"),
            ("Cosmoteer.Ships.Parts.StructureContiguityManager", "SplitIntoNewShips"),
            ("Cosmoteer.Ships.Buffs.BuffManager", "CalculateReceiverValue"),
            ("Cosmoteer.Ships.Parts.DirectionalCrewSpeeds", "GetSpeed"),
            ("Cosmoteer.Ships.Parts.Thrusters.ThrusterManager", "CalculateDesiredSRF"),
            ("Cosmoteer.Ships.Crew.Jobs.JobManager", "GetCrewForJob"),
            ("Cosmoteer.Ships.Parts.Resources.ResourceDistributor", "Distribute"),
            ("Cosmoteer.Ships.Parts.Weapons.FixedWeapon", "GetEnemyPartInSights"),
            ("Cosmoteer.Ships.Parts.Weapons.TurretWeapon", "AcquireTarget"),
            ("Cosmoteer.Ships.Crew.Jobs.RepairPartJob", "OnCrewArrived"),
            ("Cosmoteer.Ships.Networks.PartSubnetwork`2", "Rebuild"),
            ("Cosmoteer.Ships.AI.StrategyModules.AIFleeFromEnemiesModule", "OnAITick"),
            ("Cosmoteer.Ships.AI.StrategyModules.AISelfRepairModule", "TryRepairObject"),
            ("Cosmoteer.Crew.SpaceCrew", "UpdateCrewBeam"),
            ("Cosmoteer.Simulation.HitEffects.KillCrewEffect", "IsCrewImmune"),
            ("Cosmoteer.Ships.Statuses.Subhandlers.StatusDiffuser", "ApplyDiffusedValues"),
            ("Cosmoteer.Ships.Commands.AttackCommand", "EstimateFirepowerTowards"),
            ("Cosmoteer.Modes.Career.CareerSimModeManager", "GetSurrenderForPrice"),
            ("Cosmoteer.Simulation.Doodads.SimDoodadsManager", "ShouldAvoidLocation"),
            ("Cosmoteer.Ships.Ship", "Load"),
            ("Cosmoteer.Ships.Parts.Commands.CommandProvider", "OnPartAttached"),
            ("Cosmoteer.Bullets.Physics.BulletAcceleration", "FixedUpdate"),
            ("Cosmoteer.Bullets.Hits.BulletVolumeHit", "DoHitEffects"),
            ("Cosmoteer.Simulation.HitEffects.BaseExplosiveEffectRules`2", "InitSlices"),
            ("Cosmoteer.Simulation.HitEffects.ExplosiveResourceDrainEffectRules", "FindDrainableStoragesOnShip"),
            ("Cosmoteer.Simulation.HitEffects.AreaImpulseEffectRules", "PushShip"),
            ("Cosmoteer.Ships.Parts.Ftl.FtlManager", "CalculateJumpCostFactor"),
            ("Cosmoteer.Ships.Parts.Weapons.RailgunProjectile", "OnUpdateProjectile"),
            ("Cosmoteer.Ships.ShipNebulasTracker", "GetNebulaStrength"),
            ("Cosmoteer.Simulation.HitEffects.ChainLightningEffectRules", "DoChainStrikes"),
            ("Cosmoteer.Simulation.HitEffects.AreaShieldStatusApplicationEffectRules", "AffectShieldParts"),
            ("Cosmoteer.Ships.Crew.Jobs.SalvageJob", "CanAssistWithManipulator"),
            ("Cosmoteer.Simulation.HitEffects.SpawnBulletsEffectRules", "DoEffect"),
            ("Cosmoteer.Bullets.Death.BulletDeathByEnemyProximity", "FixedUpdate"),
            ("Cosmoteer.Bullets.Death.BulletDeathBySpeed", "FixedUpdate"),
            ("Cosmoteer.Ships.Parts.Defenses.ArcShield", "GetBlockedArc"),
            ("Cosmoteer.Ships.Parts.Defenses.ArcShield", "CheckBlocked"),
            ("Cosmoteer.Ships.Resources.ResourceManager", "SearchForSources"),
            ("Cosmoteer.Ships.Formations.LineFormation", "MakeFormationInput"),
            ("Cosmoteer.Simulation.HitEffects.AreaCrewStunEffectRules", "StunCrewInside"),
            ("Cosmoteer.Simulation.HitEffects.AreaDamageEffectRules", "DamageShields"),
            ("Cosmoteer.Simulation.HitEffects.GridStatusApplicationEffectRules", "AffectCellsPooled"),
            ("Cosmoteer.Simulation.HitEffects.CollectNuggetEffectRules", "DoEffect"),
            ("Cosmoteer.Ships.Crew.Jobs.ConstructPartJob", "GetOrCreatePart"),
            ("Cosmoteer.Bullets.Hits.DamagePoolBulletSplitRules", "DoEffect"),
            ("Cosmoteer.Bullets.Death.BaseBulletDeath", "Die"),
            ("Cosmoteer.Ships.Parts.Weapons.BeamEmitter", "StartEmission"),
            ("Cosmoteer.Ships.Parts.Crew.Airlock", "GetNearestContiguousWith"),
            ("Cosmoteer.Game.Multiplayer.MPInputs.MPSelfDestructPartsInput", "Execute"),
            ("Cosmoteer.Ships.Parts.PartsManager", "OnPartDestroyed"),
            ("Cosmoteer.Ships.Construction.ConstructionManager", "FixedUpdate"),
            ("Cosmoteer.Modes.Career.Missions.MissionSpawner", "DoSpawn"),
            ("Cosmoteer.Simulation.Stasis.SimStasisManager", "UpdateStasis"),
            ("Cosmoteer.Bullets.Hits.BulletSimpleHit", "OnCollision"),
            ("Cosmoteer.Simulation.HitEffects.AreaShieldStatusApplicationEffectRules", "TryCalculateShieldData"),
            ("Cosmoteer.Simulation.PlayerInputHandler", "HandleNuggetContextClicked"),
            ("Cosmoteer.Ships.ShipUpdateInfo", "ApplyPhysical"),
            ("Cosmoteer.Ships.ShipMetadata", "ReadFrom"),
            ("Cosmoteer.Ships.Roles.RoleUpdateInfo", "Apply"),
            ("Cosmoteer.Ships.AI.CommsModules.AIDialogueModule", "GetSurrenderDialogue"),
            ("Cosmoteer.Ships.Parts.PartMetadata", "ApplyPreShipUpdate"),
            ("Cosmoteer.Ships.Crew.Pathing.PathManager", "UpdateCosts"),
            ("Cosmoteer.Ships.Parts.CommonBaseContiguityManager`1", "ProcessPartsNeedingSets"),
            ("Cosmoteer.Ships.Parts.Weapons.BeamEmitter", "DoHitEffect"),
            ("Cosmoteer.Ships.AI.CommsModules.AIDialogueModule", "OnAITick"),
            ("Cosmoteer.Ships.Parts.ExternalWallsManager", "UpdateCell"),
            ("Cosmoteer.Ships.Parts.Logic.TriggeredPartSwap", "OnTriggered"),
        ]:
            self.assertIn(required, method_keys, f"missing traced DLL method: {required}")

        mech = json.loads(MECHANICS_PATH.read_text(encoding="utf-8"))
        self.assertEqual(mech["penetration"]["projectiles"]["cannon"], 5.0)
        self.assertEqual(mech["penetration"]["projectiles"]["cannon_large"], 7.0)
        self.assertEqual(mech["penetration"]["projectiles"]["cannon_deck"], 9.0)
        self.assertEqual(mech["penetration"]["projectiles"]["railgun"], 15.0)
        self.assertEqual(mech["penetration"]["resistance"]["armor"], 7.0)
        self.assertEqual(mech["penetration"]["resistance"]["shield"], 25.0)
        self.assertEqual(mech["penetration"]["resistance"]["ion_beam_prism"], 100.0)
        self.assertAlmostEqual(mech["ion_prism"]["factor_per_beam"], 0.75, places=4)
        self.assertIn(45.0, mech["homing"]["raycast_angles_deg"])
        self.assertIn(-45.0, mech["homing"]["raycast_angles_deg"])
        self.assertEqual(mech["reactor_meltdown"]["cosmoteer.reactor_small"]["raw_radius"], 6.0)
        self.assertEqual(mech["reactor_meltdown"]["cosmoteer.reactor_med"]["raw_radius"], 10.0)
        self.assertEqual(mech["reactor_meltdown"]["cosmoteer.reactor_large"]["raw_radius"], 18.0)
        self.assertEqual(mech["directional_crew_speeds"]["conveyor_forward"], 2.0)
        self.assertEqual(mech["directional_crew_speeds"]["conveyor_sideways"], 0.75)
        self.assertEqual(mech["directional_crew_speeds"]["conveyor_backward"], 0.25)
        self.assertAlmostEqual(mech["directional_crew_speeds"]["fire_speed_min"], 0.2, places=4)
        self.assertAlmostEqual(mech["engine_room_buff"]["thrust_bonus"], 0.5, places=4)
        self.assertTrue(mech["structure_contiguity"]["sever_disconnected_from_bridge"])
        self.assertEqual(mech["weapon_recoil"]["cannon"], 20.0)
        self.assertEqual(mech["weapon_recoil"]["cannon_large"], 80.0)
        self.assertEqual(mech["weapon_recoil"]["cannon_deck"], 240.0)
        self.assertEqual(mech["weapon_recoil"]["chaingun"], 10.0)
        self.assertAlmostEqual(mech["shield_overclock"]["arc_radius_factor"], 1.5, places=4)
        self.assertEqual(mech["sensor_array"]["radar_radius"], 2400.0)
        self.assertAlmostEqual(mech["hyperdrive_ftl"]["jump_efficiency"], 0.5, places=4)
        self.assertEqual(mech["hyperdrive_ftl"]["drives"]["cosmoteer.hyperdrive_large"]["max_range"], 120.0)
        self.assertEqual(mech["emp_drain"]["missile_emp_total_drain"], 18000.0)
        self.assertEqual(mech["emp_drain"]["missile_emp_radius"], 18.0)
        self.assertGreaterEqual(mech["explosive_slices"]["slice_count"], 16)
        self.assertAlmostEqual(mech["nebula_physics"]["electron"]["linear_damping_factor"], 0.5, places=4)
        self.assertAlmostEqual(mech["nebula_physics"]["electron"]["angular_damping_factor"], 0.5, places=4)
        self.assertAlmostEqual(mech["nebula_physics"]["ion_storm"]["lightning_chance_per_tile_per_sec"], 0.006, places=4)
        self.assertEqual(mech["nebula_physics"]["ion_storm"]["raw_strike_damage"], 5000.0)
        self.assertTrue(mech["mine_deployment"]["bypass_shields"])
        self.assertEqual(mech["mine_deployment"]["shrapnel_count"], 16)
        self.assertEqual(mech["mine_deployment"]["shrapnel_raw_damage"], 4800.0)
        self.assertTrue(mech["arc_shield_obstruction"]["large_blocked_by_parts"])
        self.assertFalse(mech["arc_shield_obstruction"]["small_blocked_by_parts"])
        self.assertEqual(mech["arc_shield_obstruction"]["large_penetration_resistance"], 75.0)
        self.assertEqual(mech["thermal_missile_heat"]["raw_heat_pool"], 8500.0)
        self.assertEqual(mech["thermal_missile_heat"]["max_tile_cost"], 3)
        self.assertEqual(mech["flak_airburst"]["blast_radius"], 4.0)
        self.assertEqual(mech["flak_airburst"]["anti_bullet_damage"], 3000.0)
        self.assertEqual(mech["version"], 13)
        self.assertEqual(mech["weapon_fire_sync_modes"]["modes"], ["autofire", "alternating", "salvo", "hold"])
        self.assertTrue(mech["solar_corona_hazard"]["shield_blocks_corona"])
        self.assertEqual(mech["solar_corona_hazard"]["default_scale"], 2000.0)
        self.assertAlmostEqual(mech["enemy_surrender_comms"]["hull_ratio_threshold"], 0.38, places=4)
        self.assertAlmostEqual(mech["status_combines_and_drain"]["disruptor_tick_interval"], 0.2, places=4)
        self.assertEqual(mech["tractor_beam_modes"]["acquire_range"], 300.0)
        self.assertEqual(mech["tractor_beam_modes"]["stretch_range"], 600.0)
        self.assertTrue(mech["tractor_beam_modes"]["bypass_shields"])
        self.assertEqual(mech["heat_exchanger_equalizer"]["absorption_edge_distance"], 5)
        self.assertTrue(mech["tactical_ftl_beacon"]["beacon_zero_scatter"])
        self.assertAlmostEqual(mech["hull_ramming_and_mining"]["mining_asteroid_mult"], 2.2, places=4)
        self.assertAlmostEqual(mech["resonance_lance_thermal"]["heat_pool_amp_exponent"], 0.67, places=4)
        self.assertAlmostEqual(mech["resonance_lance_thermal"]["hit_direction_cost_factor"], 0.5, places=4)
        self.assertAlmostEqual(mech["resonance_lance_thermal"]["shield_heat_factor"], 0.075, places=4)
        self.assertEqual(mech["resonance_lance_thermal"]["battery_max_status_heat"], 15000.0)
        self.assertEqual(mech["armor_emp_and_wedge"]["absorbs_resource_drain"], 500.0)
        self.assertEqual(mech["armor_emp_and_wedge"]["wedge_penetration_resistance"], 5.0)
        self.assertTrue(mech["chaingun_magazine_chain"]["chains_contiguously"])
        self.assertEqual(mech["explosive_charge_detonation"]["internal_total_damage"], 25000.0)
        self.assertAlmostEqual(mech["weapon_overclock"]["laser_small"]["fire_rate_factor"], 2.25, places=4)
        self.assertAlmostEqual(mech["weapon_overclock"]["laser_large"]["damage_factor"], 1.50, places=4)
        self.assertEqual(mech["weapon_overclock"]["laser_large"]["aoe_radius"], 2.0)
        self.assertEqual(mech["weapon_overclock"]["cannon_med"]["burst_count"], 3)
        self.assertEqual(mech["weapon_overclock"]["cannon_large"]["shrapnel_count"], 20)
        self.assertEqual(mech["weapon_overclock"]["cannon_large"]["shrapnel_penetration"], 20.0)
        self.assertEqual(mech["weapon_overclock"]["cannon_deck"]["damage_pool"], 10200.0)
        self.assertEqual(mech["weapon_overclock"]["cannon_deck"]["crew_stun_radius"], 9.0)
        self.assertEqual(mech["weapon_overclock"]["chaingun"]["burst_count"], 4)
        self.assertAlmostEqual(mech["weapon_overclock"]["railgun"]["speed_factor"], 2.0, places=4)
        self.assertEqual(mech["utility_and_power_overclock"]["point_defense"]["range"], 150.0)
        self.assertAlmostEqual(mech["utility_and_power_overclock"]["tractor_beam"]["force_factor"], 2.0, places=4)
        self.assertAlmostEqual(mech["utility_and_power_overclock"]["reactors"]["cosmoteer.reactor_small"]["power_generation_factor"], 3.0, places=4)
        self.assertAlmostEqual(mech["utility_and_power_overclock"]["reactors"]["cosmoteer.reactor_med"]["power_generation_factor"], 2.5, places=4)
        self.assertAlmostEqual(mech["utility_and_power_overclock"]["reactors"]["cosmoteer.reactor_large"]["power_generation_factor"], 1.5, places=4)

    @unittest.skipUnless(
        (COSMOTEER_ROOT / "Bin" / "Cosmoteer.dll").is_file(),
        "Installed Cosmoteer.dll required for live binary parity check",
    )
    def test_live_dll_sha256_and_regeneration_parity(self) -> None:
        import extract_dll_logic

        dll_path = COSMOTEER_ROOT / "Bin" / "Cosmoteer.dll"
        live_sha = extract_dll_logic.sha256_file(dll_path)
        trace = json.loads(LOGIC_TRACE_PATH.read_text(encoding="utf-8"))
        mech = json.loads(MECHANICS_PATH.read_text(encoding="utf-8"))
        self.assertEqual(trace["sha256"], live_sha)
        self.assertEqual(mech["assembly_sha256"], live_sha)


if __name__ == "__main__":
    unittest.main()
