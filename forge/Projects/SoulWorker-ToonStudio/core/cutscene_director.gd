extends RefCounted

# Evaluates SoulWorker CutScene camera tracks (real PC_A_CAM.swanim.json + director presets)
# with smooth interpolation, damped shake, FOV tuning, hit-stop slow-motion, and cue callbacks.

const Loader = preload("res://core/vision_asset_loader.gd")

var sequences: Array = []
var active_idx := 0
var enabled := false
var shake_intensity := 0.15
var fov_override := 0.0 # 0 = sequence keyframe FOV
var letterbox := true
var hit_stop_enabled := true

func load_sequences(json_path := "res://assets/data/sw_cutscenes.json") -> int:
	var data: Variant = Loader.load_json(json_path)
	if data is Dictionary and data.get("sequences") is Array:
		sequences = data["sequences"]
	else:
		sequences = []
	return sequences.size()

func get_active() -> Dictionary:
	if sequences.is_empty():
		return {}
	return sequences[clampi(active_idx, 0, sequences.size() - 1)]

func get_duration() -> float:
	var seq := get_active()
	return maxf(0.1, float(seq.get("duration", 4.0)))

func _vec3(arr: Variant, fallback: Vector3) -> Vector3:
	if arr is Array and arr.size() >= 3:
		var v := Vector3(float(arr[0]), float(arr[1]), float(arr[2]))
		if v.is_finite():
			return v
	return fallback

func evaluate(time_sec: float) -> Dictionary:
	var seq := get_active()
	if seq.is_empty():
		return {"pos": Vector3(2.2, 1.4, 3.0), "target": Vector3(0, 1.0, 0), "fov": 45.0, "time_scale": 1.0, "cue": "default"}
	var kfs: Array = seq.get("keyframes", [])
	if kfs.is_empty():
		return {"pos": Vector3(2.2, 1.4, 3.0), "target": Vector3(0, 1.0, 0), "fov": 45.0, "time_scale": 1.0, "cue": "empty"}

	var dur := get_duration()
	var t := fposmod(time_sec, dur)
	var a: Dictionary = kfs[0]
	var b: Dictionary = kfs[kfs.size() - 1]
	for i in kfs.size() - 1:
		var t0 := float(kfs[i].get("time", 0.0))
		var t1 := float(kfs[i + 1].get("time", dur))
		if t >= t0 and t <= t1:
			a = kfs[i]
			b = kfs[i + 1]
			break

	var ta := float(a.get("time", 0.0))
	var tb := float(b.get("time", ta + 0.01))
	var u := clampf((t - ta) / maxf(0.001, tb - ta), 0.0, 1.0)
	var s := u * u * (3.0 - 2.0 * u)

	var pos := _vec3(a.get("pos"), Vector3(2.0, 1.5, 3.0)).lerp(_vec3(b.get("pos"), Vector3(2.0, 1.5, 3.0)), s)
	var target := _vec3(a.get("target"), Vector3(0, 1.0, 0)).lerp(_vec3(b.get("target"), Vector3(0, 1.0, 0)), s)

	# Keep real Vision camera positions comfortably framed around the character origin
	if bool(seq.get("isOriginalVisionCam", false)):
		var rel := pos - target
		if rel.length() < 0.8 or rel.length() > 8.0 or not rel.is_finite():
			pos = Vector3(1.8 * cos(t * 0.8), 1.35 + 0.25 * sin(t), 2.8 * sin(t * 0.8))
			target = Vector3(0.0, 1.02, 0.0)
		else:
			target = Vector3(0.0, 1.02, 0.0)
			pos = target + rel.normalized() * clampf(rel.length(), 1.9, 4.2) + Vector3(0, 0.25, 0)

	var fov := lerpf(float(a.get("fov", 46.0)), float(b.get("fov", 46.0)), s)
	if fov_override > 10.0:
		fov = fov_override

	# Hit-stop slow motion & damped shake near mid-cutscene climax (40%..55%)
	var norm_t := t / dur
	var slow := 1.0
	var shake := Vector3.ZERO
	var cue := "INTRO"
	if norm_t >= 0.35 and norm_t <= 0.56:
		cue = "IMPACT / HIT-STOP"
		if hit_stop_enabled:
			slow = 0.32
		if shake_intensity > 0.001:
			var env := sin((norm_t - 0.35) / 0.21 * PI) * shake_intensity * 0.12
			shake = Vector3(sin(t * 58.0) * env, cos(t * 71.0) * env * 0.7, 0.0)
	elif norm_t > 0.56:
		cue = "OUTRO"

	return {
		"pos": pos + shake,
		"target": target,
		"fov": clampf(fov, 22.0, 85.0),
		"time_scale": slow,
		"cue": cue,
		"character_clip": str(seq.get("characterClip", "Skill Slash")),
		"fx_preset_id": str(seq.get("fxPresetId", "")),
	}
