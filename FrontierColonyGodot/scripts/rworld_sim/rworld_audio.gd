class_name RWorldAudio
extends Node

## Lightweight audio controller for R_world native mode using extracted RimWorld OGG clips.
## Automatically stays silent in headless mode so automated tests run without audio warnings.

const SFX_CLIPS := {
	"click": "res://assets/r_world/audio/ui/click.ogg",
	"draft": "res://assets/r_world/audio/ui/draftoff.ogg",
	"buy": "res://assets/r_world/audio/ui/buything.ogg",
	"build": "res://assets/r_world/audio/interact/buildingcomplete.ogg",
	"shot": "res://assets/r_world/audio/weapon/gunshota.ogg",
	"hit": "res://assets/r_world/audio/impact/bionicpunch_hit/pawn_melee_bionicpunch_hit_01a.ogg",
	"raid": "res://assets/r_world/audio/ui/letterarrivebadurgent.ogg",
	"trader": "res://assets/r_world/audio/ui/letterarrivegood.ogg",
	"fire_beat": "res://assets/r_world/audio/impact/beatfire/beatfirea.ogg",
	"chop": "res://assets/r_world/audio/impact/buildingdestroyed/soft/medium/buildingdestroyed_soft_medium_01a.ogg",
	"mine": "res://assets/r_world/audio/impact/buildingdestroyed/metal/small/buildingdestroyed_metal_small_01a.ogg",
	"turret_shot": "res://assets/r_world/audio/weapon/gunshota.ogg",
	"trap": "res://assets/r_world/audio/ui/crunch.ogg",
	"explosion": "res://assets/r_world/audio/explosion/giantexplosion.ogg",
	"tame": "res://assets/r_world/audio/ui/letterarrivegood.ogg",
	"charge_shot": "res://assets/r_world/audio/weapon/chargeshota.ogg",
	"mortar": "res://assets/r_world/audio/weapon/artillery/artillery_load/artillery_load_1a.ogg",
	"raid_big": "res://assets/r_world/audio/ui/letterarrivebadurgentbig.ogg",
	"surgery": "res://assets/r_world/audio/interact/work/surgery/surgery_loop/surgery_1a.ogg",
	"ship_reactor": "res://assets/r_world/audio/exotic/ship_reactor/shipreactor_startup_01a.ogg",
	"victory_song": "res://assets/r_world/audio/songs/misc/end_credits_song.ogg",
	"hive_spawn": "res://assets/r_world/audio/misc/hive/spawn.ogg",
	"insect_angry": "res://assets/r_world/audio/pawn/animal/biginsect/biginsect_angry/beetle_angry_1a.ogg",
	"geothermal": "res://assets/r_world/audio/electricity/geothermalplant/start/geothermalplantstart_1a.ogg",
	"geyser": "res://assets/r_world/audio/misc/steam_geyser/steamgeyser_venting.ogg",
	"comms_open": "res://assets/r_world/audio/ui/commswindow_open.ogg",
	"pod_fall": "res://assets/r_world/audio/misc/droppodfall/default/pod_landing_a01.ogg",
	"pod_open": "res://assets/r_world/audio/misc/droppodopen/default/pod_open_a01.ogg",
	"pod_launch": "res://assets/r_world/audio/misc/droppodleaving.ogg",
	"psychic_pulse": "res://assets/r_world/audio/exotic/crashed_ship_part/psychic_pulse/psychicpulse__2a.ogg",
	"drink_beer": "res://assets/r_world/audio/pawn/human/drinking/ingest_beer/start/ingest_beer_start_1a.ogg",
	"thrumbo": "res://assets/r_world/audio/pawn/animal/thrumbo/thrumbo_call/thrumbo_call_1a.ogg",
	"autocannon": "res://assets/r_world/audio/weapon/autocannon/autocannon_shoot_01a.ogg",
	"wind": "res://assets/r_world/audio/electricity/windturbine_ambience_loop_01.ogg",
	"firefoam_pop": "res://assets/r_world/audio/explosion/firefoam/firefoam_popper_explode_02a.ogg",
	"shield_absorb": "res://assets/r_world/audio/misc/energyshield/absorb/shield_absorb_1a.ogg",
	"shield_broken": "res://assets/r_world/audio/misc/energyshield/broken/shield_broken_1a.ogg",
	"shield_reset": "res://assets/r_world/audio/misc/energyshield/reset/shield_reset.ogg",
	"orbital_beam": "res://assets/r_world/audio/misc/orbitalbeam/orbitalbeam.ogg",
	"orbital_aim": "res://assets/r_world/audio/weapon/orbitaltargeter/orbitaltargeter_fire.ogg",
	"psychic_shock": "res://assets/r_world/audio/misc/artifacts/psychic_shock_lance/psychic_shock_lance_01a.ogg",
	"psychic_insanity": "res://assets/r_world/audio/misc/artifacts/psychic_insanity_lance/psychic_insanity_lance_01a.ogg",
	"chemfuel_gen": "res://assets/r_world/audio/electricity/chemfuelfiredgenerator_ambience.ogg",
	"watermill": "res://assets/r_world/audio/electricity/watermill_loop_01a.ogg",
	"mech_serum": "res://assets/r_world/audio/misc/artifacts/mechserumapplying_01c.ogg",
	"warg_roar": "res://assets/r_world/audio/pawn/animal/warg/warg_angry/warg_angry_1a.ogg",
	"bear_roar": "res://assets/r_world/audio/pawn/animal/bear/angry/bear_angry_1a.ogg",
	"thump_cannon": "res://assets/r_world/audio/weapon/thumpcannon_fire/thumpcannon_launch_01a.ogg",
	"thump_impact": "res://assets/r_world/audio/impact/thumpcannon/thumpcannon_impact_01a.ogg",
	"termite_call": "res://assets/r_world/audio/pawn/mechanoid/termite/calls/pawn_mech_termite_call_02a.ogg",
	"rocket_launch": "res://assets/r_world/audio/weapon/rocketswarmlauncher/cast/rocketswarmlauncher_cast_a01.ogg",
	"rocket_explode": "res://assets/r_world/audio/weapon/rocketswarmlauncher/explosion/rocketswarmlauncher_explosion_a01.ogg",
	"lightning": "res://assets/r_world/audio/ambience/thunder/lightning/lightning_1a.ogg",
	"thunder": "res://assets/r_world/audio/ambience/thunder/onmap/thunder_onmap_1a.ogg",
	"grenade_pin": "res://assets/r_world/audio/weapon/grenadepin.ogg",
	"emp_blast": "res://assets/r_world/audio/weapon/artillery/empexplosion_01d.ogg",
	"emp_disabled": "res://assets/r_world/audio/misc/empdisabled/empdisabled_01a.ogg",
	"incendiary_explode": "res://assets/r_world/audio/weapon/artillery/mortar_explode_incendiary/mortar_explode_incendiary_1a.ogg",
	"alphabeaver": "res://assets/r_world/audio/pawn/animal/alphabeaver/alphabeaver_call/pawn_alphabeaver_call_1a.ogg",
	"sword_slash": "res://assets/r_world/audio/interact/execute/cut/execution_slash_01a.ogg",
	"smoke_pop": "res://assets/r_world/audio/explosion/firefoam/firefoam_popper_explode_02a.ogg",
	"antigrain_blast": "res://assets/r_world/audio/explosion/giantexplosion.ogg",
	"muffalo_call": "res://assets/r_world/audio/pawn/animal/muffalo/muffalo_calls/muffalow_call_1a.ogg",
	"drug_pills": "res://assets/r_world/audio/interact/drugs/pills/pills1.ogg",
	"mineral_scanner": "res://assets/r_world/audio/interact/work/scanner/longrangemineral/scannerlongrangemineral_ambience_start.ogg",
	"dispense_paste": "res://assets/r_world/audio/interact/food/dispense/dispensepaste.ogg",
	"shot_minigun": "res://assets/r_world/audio/weapon/minigun/shot/type6_1a.ogg",
	"shot_sniper": "res://assets/r_world/audio/weapon/sniperrifle/type24_1a.ogg",
	"meteor_impact": "res://assets/r_world/audio/impact/buildingdestroyed/stone/big/buildingdestroyed_stone_large_01a.ogg",
	"mech_turret_big": "res://assets/r_world/audio/buildings/turrets/mechturretbig_call/mechturretbig_call_01a.ogg",
	"shot_shotgun": "res://assets/r_world/audio/weapon/shotgun/shot/type27_1a.ogg",
	"shot_smg": "res://assets/r_world/audio/weapon/heavysmg/type7_1a.ogg",
	"shot_bow": "res://assets/r_world/audio/weapon/bowa.ogg",
	"molotov_throw": "res://assets/r_world/audio/weapon/flamethrower/flamethrower_firing_start_a.ogg",
	"stone_cut": "res://assets/r_world/audio/interact/work/construct/stone/hammer_stone/hammer_stone_1a.ogg",
}
const MUSIC_CLIP := "res://assets/r_world/audio/songs/relax/a_new_day.ogg"

var muted: bool = false
var _headless: bool = false
var _stream_cache: Dictionary = {}
var _sfx_players: Array[AudioStreamPlayer] = []
var _sfx_cursor: int = 0
var _music_player: AudioStreamPlayer


func _ready() -> void:
	_headless = DisplayServer.get_name() == "headless"
	if _headless:
		return
	for _i in range(6):
		var p := AudioStreamPlayer.new()
		p.volume_db = -8.0
		add_child(p)
		_sfx_players.append(p)
	_music_player = AudioStreamPlayer.new()
	_music_player.volume_db = -18.0
	add_child(_music_player)


func play_sfx(event_name: String) -> void:
	if _headless or muted or _sfx_players.is_empty():
		return
	var res_path := str(SFX_CLIPS.get(event_name, ""))
	if res_path.is_empty():
		return
	var stream := _load_ogg(res_path)
	if stream == null:
		return
	var player := _sfx_players[_sfx_cursor % _sfx_players.size()]
	_sfx_cursor += 1
	player.stream = stream
	player.play()


func set_music_enabled(enabled: bool) -> void:
	if _headless or _music_player == null:
		return
	if not enabled or muted:
		_music_player.stop()
		return
	if not _music_player.playing:
		var stream := _load_ogg(MUSIC_CLIP)
		if stream != null:
			if stream is AudioStreamOggVorbis:
				stream.loop = true
			_music_player.stream = stream
			_music_player.play()


func toggle_mute() -> bool:
	muted = not muted
	if muted and _music_player != null:
		_music_player.stop()
	return muted


func _load_ogg(res_path: String) -> AudioStream:
	if _stream_cache.has(res_path):
		return _stream_cache[res_path]
	var abs_path := ProjectSettings.globalize_path(res_path)
	if not FileAccess.file_exists(abs_path):
		_stream_cache[res_path] = null
		return null
	var stream := AudioStreamOggVorbis.load_from_file(abs_path)
	_stream_cache[res_path] = stream
	return stream
