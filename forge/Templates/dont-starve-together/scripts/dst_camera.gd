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
	var cam_pos: Vector3 = current_pos - Vector3(dx, dy, dz) * distance
	look_at_from_position(cam_pos, current_pos, Vector3.UP)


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
