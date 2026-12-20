extends RefCounted

# RallyOnSim.SelectReturn uses one-based path samples. Reach calculations
# add one to the zero-based Godot path index to preserve the original window.
static func reachable(pt: Vector3, origin: Vector3, side: int, frame: int, reaction: int, pace: float) -> bool:
	var dx := maxf(0, absf(pt.x - origin.x) - 0.8)
	var dz := pt.z - origin.z + 0.5 * side
	return Vector2(dx, dz).length() <= maxf(0, frame + 1 - reaction - 7) * pace / 60.0

static func stamina_factor(hp: float) -> float:
	return 0.8 + minf(1, hp / 30) * 0.2

static func select_return(shot: Dictionary, serve: bool, origin: Vector3, side: int, pace: float, reaction: int, hp: float) -> String:
	var land: int = shot.land
	var path: PackedVector3Array = shot.path
	pace *= stamina_factor(hp)
	# Preserve serves and overheads. Scan backwards so ties favour later hits.
	if not serve and shot.result == "WINNER" and land > 0 and shot.contact >= land and (
			origin.z * side < 8 or (path[land].z - origin.z) * side >= -1.4):
		var target := 1.20 if origin.z * side < 8 else 0.95
		var best := INF
		for i in range(land - 1, maxi(0, land - 25), -1):
			var pt := path[i]
			var error := absf(pt.y - target)
			if error < best and pt.y >= 0.75 and pt.y <= 1.35 and pt.y < path[i-1].y and pt.z * side > 2 and reachable(pt, origin, side, i, reaction, pace):
				best = error
				shot.contact = i
		if shot.contact >= land:
			for i in range(mini(land + 7, shot.contact - 1), land, -1):
				var pt := path[i]
				var error := absf(pt.y - 0.40)
				if error < best and pt.y >= 0.28 and pt.y <= 0.55 and reachable(pt, origin, side, i, reaction, pace):
					best = error
					shot.contact = i
	var frame: int = shot.contact
	var point := path[frame]
	var dx := (point.x - origin.x) * side
	var dz := (point.z - origin.z) * side
	if frame < land and point.y >= 1.55:
		if dx < -0.45: return "Smash5"
		if dx > 1.6: return "Smash3"
		if dz > 0.4: return "Smash4"
		return "Smash2" if dz < -1.8 else "Smash"
	if hp >= 12 and point.y < 1.05:
		var travel := maxf(0, frame + 1 - reaction - 9) * pace / 60.0
		var lateral_sq := travel * travel - (dz + 0.2) * (dz + 0.2)
		if lateral_sq >= 0:
			var extra := absf(dx) - sqrt(lateral_sq)
			if extra > 0.95 and extra <= 2.6:
				return "DiveRight" if dx >= 0 else "DiveLeft"
	if serve: return "ReturnRight" if dx >= 0 else "ReturnLeft"
	if frame < land:
		if dx >= 0:
			if dx > 1.6: return "VolleyFore2"
			if point.y > 1.16: return "VolleyFore45"
			return "VolleyFore00" if dz < -1 else "VolleyFore1"
		if frame + 1 - reaction < 44: return "VolleyBackQuick"
		if dx < -1.6: return "VolleyBack2"
		if point.y < 0.95: return "VolleyBack0"
		return "VolleyBack315" if dz < -1 else "VolleyBack1"
	if frame - land <= 7 and point.y <= 0.55:
		if dx < 0:
			if dz < -0.30: return "HalfVolley315"
			return "HalfVolley225" if dz > 0.8 else "HalfVolley270"
		if dz < -0.30:
			if dx > 1.1: return "HalfVolley045"
			return "HalfVolley000" if dx < 0.5 else "HalfVolley001"
		if dz > 0.8: return "HalfVolley135" if dx > 1.1 else "HalfVolley180"
		return "HalfVolley090"
	return "Forehand" if dx >= 0 else "Backhand"
