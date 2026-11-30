class_name TouchPinchHelper
extends RefCounted

## 2손가락(더블 터치) 핀치 줌·팬 상태 머신
## - 더블 터치 시작(1->2)·종료(2->1->0)·3->2 전환 시 앵커/거리 재고정으로 화면 튐 원천 차단
## - sd.relative 대신 명시적 pair_a/pair_b 좌표와 중점(prev_mid -> curr_mid) 기반 수학적 앵커 보정
## - 정전식 터치 떼기 직전 스파이크(거리 급변/중점 순간이동) 및 동시 MagnifyGesture 중복 적용 차단

const MIN_PINCH_DIST := 28.0
const MIN_STEP_RATIO := 0.55
const MAX_STEP_RATIO := 1.80
const MAX_STEP_MID_JUMP := 160.0
const POST_PINCH_GRACE_MSEC := 140

var touches: Dictionary = {}
var pinch_active := false
var pair_a: int = -1
var pair_b: int = -1
var prev_dist: float = 0.0
var prev_mid: Vector2 = Vector2.ZERO
var last_pinch_end_msec: int = -100000
var _pair_just_locked := false

func reset() -> void:
	touches.clear()
	pinch_active = false
	pair_a = -1
	pair_b = -1
	prev_dist = 0.0
	prev_mid = Vector2.ZERO
	_pair_just_locked = false

func has_touch(index: int) -> bool:
	return touches.has(index)

func touch_count() -> int:
	return touches.size()

func is_pinching() -> bool:
	return pinch_active or touches.size() >= 2

func is_two_finger_active() -> bool:
	return touches.size() >= 2 and pair_a >= 0 and pair_b >= 0 and touches.has(pair_a) and touches.has(pair_b)

func is_in_grace(now_msec: int = -1) -> bool:
	var now := Time.get_ticks_msec() if now_msec < 0 else now_msec
	return (now - last_pinch_end_msec) <= POST_PINCH_GRACE_MSEC

func should_ignore_magnify(now_msec: int = -1) -> bool:
	return is_pinching() or is_in_grace(now_msec)

func _lock_pair() -> void:
	var keys: Array[int] = []
	for k in touches.keys():
		keys.append(int(k))
	keys.sort()
	if keys.size() < 2:
		pair_a = -1
		pair_b = -1
		prev_dist = 0.0
		prev_mid = Vector2.ZERO
		_pair_just_locked = false
		return
	pair_a = keys[0]
	pair_b = keys[1]
	var p0: Vector2 = touches[pair_a]
	var p1: Vector2 = touches[pair_b]
	prev_dist = p0.distance_to(p1)
	prev_mid = (p0 + p1) * 0.5
	_pair_just_locked = true

func on_touch_press(index: int, pos: Vector2) -> bool:
	touches[index] = pos
	if touches.size() >= 2:
		pinch_active = true
		if pair_a < 0 or pair_b < 0 or not touches.has(pair_a) or not touches.has(pair_b):
			_lock_pair()
		return true
	return pinch_active

func on_touch_release(index: int, now_msec: int = -1) -> bool:
	if not touches.has(index):
		if touches.is_empty() and pinch_active:
			pinch_active = false
			pair_a = -1
			pair_b = -1
			prev_dist = 0.0
			prev_mid = Vector2.ZERO
			_pair_just_locked = false
		return false
	var was_pair := (index == pair_a or index == pair_b)
	var had_two := touches.size() >= 2
	touches.erase(index)
	if touches.size() >= 2:
		# 3->2 전환 시 남은 두 손가락 기준으로 거리·중점을 즉시 재고정 (화면 튐 방지)
		if was_pair or not touches.has(pair_a) or not touches.has(pair_b):
			_lock_pair()
	else:
		pair_a = -1
		pair_b = -1
		prev_dist = 0.0
		prev_mid = Vector2.ZERO
		_pair_just_locked = false
		if had_two or pinch_active:
			var now := Time.get_ticks_msec() if now_msec < 0 else now_msec
			last_pinch_end_msec = now
		if touches.is_empty():
			pinch_active = false
	return true

func sync_drag_position(index: int, pos: Vector2) -> void:
	if touches.has(index):
		touches[index] = pos

## 2손가락 핀치 드래그 스텝 계산
## 반환 Dictionary: {"active": bool, "apply": bool, "zoom_ratio": float, "prev_mid": Vector2, "curr_mid": Vector2}
func on_touch_drag(index: int, pos: Vector2) -> Dictionary:
	if not touches.has(index):
		return {}
	touches[index] = pos
	if touches.size() < 2:
		return {}
	pinch_active = true
	if pair_a < 0 or pair_b < 0 or not touches.has(pair_a) or not touches.has(pair_b):
		_lock_pair()
		return {"active": true, "apply": false}
	if index != pair_a and index != pair_b:
		return {"active": true, "apply": false}

	var p0: Vector2 = touches[pair_a]
	var p1: Vector2 = touches[pair_b]
	var curr_dist := p0.distance_to(p1)
	var curr_mid := (p0 + p1) * 0.5

	# 쌍이 막 고정된 직후 첫 이벤트에서 비정상 점프가 있으면 기준만 재동기화
	var mid_jump := prev_mid.distance_to(curr_mid)
	if mid_jump > MAX_STEP_MID_JUMP:
		prev_mid = curr_mid
		prev_dist = curr_dist
		_pair_just_locked = false
		return {"active": true, "apply": false}

	var zoom_ratio := 1.0
	if prev_dist >= MIN_PINCH_DIST and curr_dist >= MIN_PINCH_DIST:
		zoom_ratio = clampf(curr_dist / prev_dist, MIN_STEP_RATIO, MAX_STEP_RATIO)

	var old_mid := prev_mid
	prev_mid = curr_mid
	prev_dist = curr_dist
	_pair_just_locked = false
	return {
		"active": true,
		"apply": true,
		"zoom_ratio": zoom_ratio,
		"prev_mid": old_mid,
		"curr_mid": curr_mid,
	}

## 줌 변경 및 중점 이동 후에도 이전 중점 아래 월드 좌표가 새 중점에 정확히 고정되도록 Camera2D.offset 계산
static func compute_anchored_offset(
	cam_global_pos: Vector2,
	cam_offset: Vector2,
	vp_size: Vector2,
	old_zoom: float,
	new_zoom: float,
	prev_mid: Vector2,
	curr_mid: Vector2
) -> Vector2:
	var vp_center := vp_size * 0.5
	var safe_old_z := maxf(0.05, old_zoom)
	var safe_new_z := maxf(0.05, new_zoom)
	var world_under_prev_mid := cam_global_pos + cam_offset + (prev_mid - vp_center) / safe_old_z
	return (world_under_prev_mid - cam_global_pos) - (curr_mid - vp_center) / safe_new_z

static func compute_anchored_position(
	cam_pos: Vector2,
	vp_size: Vector2,
	old_zoom: float,
	new_zoom: float,
	prev_mid: Vector2,
	curr_mid: Vector2
) -> Vector2:
	return compute_anchored_offset(Vector2.ZERO, cam_pos, vp_size, old_zoom, new_zoom, prev_mid, curr_mid)
