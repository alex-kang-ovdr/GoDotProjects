class_name DSTCamera
extends Camera3D

## Don't Starve Together 2.5D 오빗 카메라 (scripts/cameras/followcamera.lua 확장 복원).
## - 주인공(player_pos) 중심 360° 오빗 회전 (우클릭/중간버튼 드래그 + Q/E ±45° 회전)
## - 쿼터뷰(24°~45°) ↔ 하프탑(60°) ↔ 탑뷰(84°) 자유 피치 조절 (드래그 상하 / Z·X / Tab 프리셋)
## - 마우스 휠 / +/- 키 / HUD 버튼으로 줌 인·아웃 (distance 10m ~ 68m)

var heading_deg: float = 45.0
var heading_target: float = 45.0
var pitch_deg: float = 38.0
var pitch_target: float = 38.0
var distance: float = 30.0
var distance_target: float = 30.0

var min_dist: float = 10.0
var max_dist: float = 68.0
var min_pitch: float = 24.0
var max_pitch: float = 85.0
var zoom_step: float = 4.0
var target_offset: Vector3 = Vector3(0.0, 1.2, 0.0)
var current_pos: Vector3 = Vector3.ZERO

# REA 추출 원작 CameraShake (Shank2 / Ninja CameraShake.cpp — scripts/camerashake.lua)
const _SHAKE_FULL: Array = [
	Vector2(0.0, -1.0),
	Vector2(0.707107, 0.707107),
	Vector2(-1.0, 0.0),
	Vector2(0.707107, -0.707107),
	Vector2(0.0, 1.0),
	Vector2(-0.707107, -0.707107),
	Vector2(1.0, 0.0),
	Vector2(-0.707107, 0.707107),
]
const _SHAKE_SIDE: Array = [Vector2(-1.0, 0.0), Vector2(1.0, 0.0)]
const _SHAKE_VERTICAL: Array = [Vector2(0.0, 1.0), Vector2(0.0, -1.0)]

var shake_mode: String = ""
var shake_time: float = 0.0
var shake_duration: float = 0.0
var shake_speed: float = 0.03
var shake_scale: float = 0.0
var last_shake_offset: Vector2 = Vector2.ZERO


func configure_from_db(cam_cfg: Dictionary) -> void:
	fov = float(cam_cfg.get("fov", 35.0))
	heading_deg = float(cam_cfg.get("heading_default", 45.0))
	heading_target = heading_deg
	distance = float(cam_cfg.get("dist_default", 30.0))
	distance_target = distance
	min_dist = min(10.0, float(cam_cfg.get("min_dist", 10.0)))
	max_dist = max(68.0, float(cam_cfg.get("max_dist", 68.0)))
	min_pitch = 24.0
	max_pitch = 85.0
	pitch_deg = 38.0
	pitch_target = 38.0
	zoom_step = float(cam_cfg.get("zoom_step", 4.0))
	target_offset = Vector3(0.0, float(cam_cfg.get("target_offset_y", 1.2)), 0.0)
	near = 0.2
	far = 300.0


func rotate_step(delta_deg: float) -> void:
	heading_target += delta_deg


func orbit_drag(delta_px: Vector2) -> void:
	heading_target += delta_px.x * 0.35
	pitch_target = clamp(pitch_target + delta_px.y * 0.25, min_pitch, max_pitch)


func adjust_pitch(delta_deg: float) -> void:
	pitch_target = clamp(pitch_target + delta_deg, min_pitch, max_pitch)


func set_view_preset(mode: String) -> void:
	match mode:
		"quarter":
			pitch_target = 38.0
		"mid":
			pitch_target = 60.0
		"top":
			pitch_target = 84.0


func cycle_view_preset() -> String:
	if pitch_target < 50.0:
		pitch_target = 60.0
		return "mid"
	elif pitch_target < 74.0:
		pitch_target = 84.0
		return "top"
	else:
		pitch_target = 38.0
		return "quarter"


func get_view_mode_name() -> String:
	if pitch_target >= 74.0:
		return "탑뷰"
	elif pitch_target >= 50.0:
		return "하프탑"
	return "쿼터뷰"


func zoom_in() -> void:
	distance_target = clamp(distance_target - zoom_step, min_dist, max_dist)


func zoom_out() -> void:
	distance_target = clamp(distance_target + zoom_step, min_dist, max_dist)


func shake(mode: String = "FULL", duration: float = 0.4, speed: float = 0.03, scale: float = 0.45) -> void:
	if duration <= 0.0 or speed <= 0.0 or scale <= 0.0:
		return
	# 더 강한 흔들림이 오면 덮어쓰고, 약하면 현재 흔들림 유지
	if is_shaking() and scale < shake_scale * 0.7:
		return
	shake_mode = mode.to_upper()
	shake_time = 0.0
	shake_duration = duration
	shake_speed = max(0.01, speed)
	shake_scale = scale


func stop_shake() -> void:
	shake_mode = ""
	shake_time = 0.0
	shake_duration = 0.0
	shake_scale = 0.0
	last_shake_offset = Vector2.ZERO


func is_shaking() -> bool:
	return shake_mode != "" and shake_duration > 0.0 and shake_time <= shake_duration + 2.0 * shake_speed


func _step_camera_shake(dt: float) -> Vector2:
	if not is_shaking():
		last_shake_offset = Vector2.ZERO
		return Vector2.ZERO
	shake_time += max(0.0, dt)
	if shake_time > shake_duration + 2.0 * shake_speed:
		stop_shake()
		return Vector2.ZERO
	var deltas: Array = _SHAKE_FULL
	if shake_mode == "SIDE":
		deltas = _SHAKE_SIDE
	elif shake_mode == "VERTICAL":
		deltas = _SHAKE_VERTICAL
	var n: int = deltas.size()
	var from_p: Vector2 = Vector2.ZERO
	var to_p: Vector2 = deltas[0]
	var t: float = 0.0
	if shake_time < shake_speed:
		from_p = Vector2.ZERO
		to_p = deltas[0]
		t = shake_time / shake_speed
	elif shake_time >= shake_duration + shake_speed:
		var last_idx: int = int(floor(shake_duration / shake_speed)) % n
		from_p = deltas[last_idx]
		to_p = Vector2.ZERO
		t = clamp((shake_time - (shake_duration + shake_speed)) / shake_speed, 0.0, 1.0)
	else:
		var step_f: float = (shake_time - shake_speed) / shake_speed
		var idx: int = int(floor(step_f))
		from_p = deltas[idx % n]
		to_p = deltas[(idx + 1) % n]
		t = step_f - floor(step_f)
	var fade: float = clamp(1.0 - (shake_time / max(0.05, shake_duration + 2.0 * shake_speed)) * 0.65, 0.25, 1.0)
	var eased: float = t * t * (3.0 - 2.0 * t)
	last_shake_offset = from_p.lerp(to_p, eased) * shake_scale * fade
	return last_shake_offset


func get_planar_basis() -> Dictionary:
	var h: float = deg_to_rad(heading_deg)
	var forward: Vector2 = Vector2(-cos(h), -sin(h)).normalized()
	var right: Vector2 = Vector2(-sin(h), cos(h)).normalized()
	return {"forward": forward, "right": right}


func update_camera(dt: float, target_xz: Vector2) -> void:
	var desired: Vector3 = Vector3(target_xz.x, 0.0, target_xz.y) + target_offset
	if current_pos.distance_to(desired) > 15.0 or dt >= 0.9:
		current_pos = desired
	else:
		current_pos = current_pos.lerp(desired, clamp(dt * 14.0, 0.0, 1.0))
	heading_deg = lerp(heading_deg, heading_target, clamp(dt * 12.0, 0.0, 1.0))
	pitch_deg = lerp(pitch_deg, pitch_target, clamp(dt * 12.0, 0.0, 1.0))
	distance = lerp(distance, distance_target, clamp(dt * 10.0, 0.0, 1.0))

	var pitch: float = deg_to_rad(pitch_deg)
	var heading: float = deg_to_rad(heading_deg)

	# followcamera.lua 투영 벡터 공식 (pitch: 24° 쿼터뷰 ~ 85° 탑뷰)
	var dx: float = -cos(pitch) * cos(heading)
	var dy: float = -sin(pitch)
	var dz: float = -cos(pitch) * sin(heading)
	var shake_2d: Vector2 = _step_camera_shake(dt)
	var basis_p: Dictionary = get_planar_basis()
	var right_xz: Vector2 = basis_p["right"]
	var shake_world: Vector3 = Vector3(right_xz.x * shake_2d.x, shake_2d.y * 0.75, right_xz.y * shake_2d.x)
	var aim_pos: Vector3 = current_pos + shake_world
	var cam_pos: Vector3 = aim_pos - Vector3(dx, dy, dz) * distance
	look_at_from_position(cam_pos, aim_pos, Vector3.UP)


## 마우스/터치 화면 좌표를 지면(Y=0) XZ 월드 좌표로 투영 (클릭 이동·채집·공격용)
func screen_to_ground_xz(screen_pos: Vector2) -> Dictionary:
	var orig: Vector3 = project_ray_origin(screen_pos)
	var dir: Vector3 = project_ray_normal(screen_pos)
	if abs(dir.y) < 0.0001:
		return {"ok": false, "pos": Vector2.ZERO}
	var t: float = -orig.y / dir.y
	if t <= 0.0 or t > 400.0:
		return {"ok": false, "pos": Vector2.ZERO}
	var hit: Vector3 = orig + dir * t
	return {"ok": true, "pos": Vector2(hit.x, hit.z)}
