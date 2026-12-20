extends "../main.gd"

var panel
var handle
var elapsed := 0.0
var frame_ms := 0.0
var auto_hit := false
var trace: MeshInstance3D
var prior_compare := false
var last_path := PackedVector3Array()
var last_phase := ""
var muted := false
var highlight := preload("highlight.gd").new()
var drill := ""
var drill_result := ""
var previous_assist := true
var saved_seed: int
var comparison := ""
var _nm_http := HTTPRequest.new()
var _nm_base_url := ""
var _nm_queue: Array[Dictionary] = []
var _nm_req: Dictionary = {}
var _nm_manifest_clips: Array[Dictionary] = []
var _nm_manifest_by_key: Dictionary = {}
var _nm_status := ""
var _nm_user_picked := false
var _nm_auto_applied := {"eve": false, "tachy": false}
var _nm_hair_preset := "Natural"
var _nm_wind := 0.0
var _nm_pending_clip := ""

func _ready():
	super()
	trace = MeshInstance3D.new()
	trace.visible = false
	trace.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(trace)
	if not OS.has_feature("web"):
		if Player.ContactActor.NmPlayer.available():
			var lib = Player.ContactActor.NmPlayer.get_motions()
			for ck in lib.clip_order:
				var entry := {"key": str(ck), "character": str(lib.clips[ck].character), "file": ""}
				_nm_manifest_clips.append(entry)
				_nm_manifest_by_key[str(ck)] = entry
			_nm_status = "NM 41클립 준비 완료"
		return
	get_viewport().msaa_3d = Viewport.MSAA_2X
	panel = JavaScriptBridge.get_interface("rallyOn")
	if not panel: return
	if phase=="ERROR":
		panel.fail("선수 데이터를 읽을 수 없습니다.")
		return
	handle = JavaScriptBridge.create_callback(command)
	panel.connectGame(handle)
	_setup_nm_web_loader()
	publish()

func _setup_nm_web_loader() -> void:
	_nm_http.accept_gzip = false
	_nm_http.request_completed.connect(_on_nm_http_done)
	add_child(_nm_http)
	var base_val: Variant = JavaScriptBridge.eval("new URL('.', window.location.href).href")
	_nm_base_url = str(base_val) if base_val != null else "/"
	if not _nm_base_url.ends_with("/"):
		_nm_base_url += "/"
	_nm_status = "NM 에셋 확인 중..."
	_nm_enqueue("manifest", _nm_base_url + "nm/motions_manifest.json", {})
	_nm_pump()

func _nm_enqueue(kind: String, url: String, meta: Dictionary) -> void:
	for item in _nm_queue:
		if str(item.url) == url:
			return
	if not _nm_req.is_empty() and str(_nm_req.get("url", "")) == url:
		return
	var entry := {"kind": kind, "url": url}
	for k in meta:
		entry[k] = meta[k]
	_nm_queue.append(entry)

func _nm_pump() -> void:
	if not _nm_req.is_empty() or _nm_queue.is_empty():
		return
	_nm_req = _nm_queue.pop_front()
	var kind := str(_nm_req.kind)
	if kind == "glb":
		_nm_status = "%s 모델 로딩 중..." % str(_nm_req.role).to_upper()
	elif kind == "clip":
		_nm_status = "클립 로딩 중: %s" % str(_nm_req.key).get_slice("/", 1)
	var err := _nm_http.request(str(_nm_req.url))
	if err != OK:
		_nm_status = "NM 요청 오류 (%d)" % err
		_nm_req = {}
		_nm_pump()
	publish()

func _on_nm_http_done(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	var meta := _nm_req
	_nm_req = {}
	var kind := str(meta.get("kind", ""))
	if result != HTTPRequest.RESULT_SUCCESS or code < 200 or code >= 300:
		if kind == "manifest":
			_nm_status = "NM 에셋 미포함"
		else:
			_nm_status = "NM 로딩 실패 (%d)" % code
		_nm_pump()
		publish()
		return
	if kind == "manifest":
		var parsed: Variant = JSON.parse_string(body.get_string_from_utf8())
		if parsed is Dictionary:
			_nm_manifest_clips.clear()
			_nm_manifest_by_key.clear()
			for item in (parsed as Dictionary).get("clips", []):
				var d: Dictionary = item
				var key := str(d.get("key", ""))
				if key != "":
					_nm_manifest_clips.append(d)
					_nm_manifest_by_key[key] = d
			Player.ContactActor.NmPlayer.set_web_manifest_ready(true)
			_nm_enqueue("glb", _nm_base_url + "nm/eve_web.glb", {"role": "eve"})
			_nm_enqueue("glb", _nm_base_url + "nm/tachy_web.glb", {"role": "tachy"})
	elif kind == "glb":
		var r := str(meta.role)
		Player.ContactActor.NmPlayer.cache_glb_bytes(r, body)
		var char_name := "Eve" if r == "eve" else "Tachy"
		if not _nm_user_picked and phase == "READY" and not bool(_nm_auto_applied.get(r, false)):
			var slot := 0 if r == "eve" else 1
			if athletes[slot].contact:
				athletes[slot].select_character(char_name)
				_apply_nm_hair_settings()
				update_serve()
				_nm_auto_applied[r] = true
		if _nm_pending_clip != "" and _nm_pending_clip.begins_with(r + "/"):
			_activate_nm_clip(_nm_pending_clip)
		if Player.ContactActor.NmPlayer.available():
			_nm_status = "Eve · Tachy · %d클립 준비 완료" % _nm_manifest_clips.size()
		else:
			_nm_status = "%s 준비 완료" % char_name
	elif kind == "clip":
		var ckey := str(meta.key)
		var ok: bool = Player.ContactActor.NmPlayer.get_motions().load_from_json_text(body.get_string_from_utf8(), true)
		if ok and _nm_pending_clip == ckey:
			_activate_nm_clip(ckey)
		elif not ok:
			_nm_status = "클립 파싱 실패: %s" % ckey.get_slice("/", 1)
	_nm_pump()
	publish()

func command(args: Array):
	if args.is_empty(): return
	var id := str(args[0])
	if highlight.index>=0:
		match id:
			"pause": highlight.paused = not highlight.paused
			"step":
				highlight.paused = true
				highlight.index = mini(highlight.index+1,highlight.frames.size()-1)
				highlight.display(self)
			"live","restart": highlight.stop(self)
			"replay": highlight.start(self)
			"baseline","low","top","impact":
				court.view = id
				court.follow(athletes[0].body.position,true)
			"zoom_out","zoom_default","zoom_in":
				court.zoom = {"zoom_out":0.85,"zoom_default":1.0,"zoom_in":1.20}[id]
				court.follow(athletes[0].body.position,true)
		if id!="restart":
			publish()
			return
	if not drill.is_empty() and id in ["restart","serve","receive","second","deuce","matchpoint","point","cpu","live"]:
		finish_drill()
	match id:
		"baseline","low","top","impact":
			court.view = id
			court.follow(athletes[0].body.position,true)
		"zoom_out","zoom_default","zoom_in":
			court.zoom = {"zoom_out":0.85,"zoom_default":1.0,"zoom_in":1.20}[id]
			court.follow(athletes[0].body.position,true)
		"char1","char2","char3","char4","char5","char6","char7":
			switch_player(KEY_1 + int(id.right(1)) - 1)
		"nm_stop":
			_clear_nm_clips()
			_nm_pending_clip = ""
			_nm_status = "테니스 모션 복귀"
		"replay": highlight.start(self)
		"live": pass
		"power","slice","lob","smash": start_drill(id)
		"reference","native","compare":
			if not native_ready: return
			if id=="compare": rules.compare = not rules.compare
			else: rules.use_native = id=="native"
			comparison = "다음 타격 대기" if rules.compare else ""
		"pause": toggle_pause()
		"restart": restart()
		"assist": assist = not assist
		"auto": auto_hit = not auto_hit
		"sound":
			muted = not muted
			AudioServer.set_bus_mute(0,muted)
		"trace": trace.visible = not trace.visible
		"hud": hud.visible = not hud.visible
		"slow","normal","fast":
			# 경기 진행은 60틱 기준이므로 초당 실행할 틱 수도 함께 조정한다.
			Engine.time_scale = {"slow":.5,"normal":1.0,"fast":2.0}[id]
			Engine.physics_ticks_per_second = roundi(60*Engine.time_scale)
		"step":
			if phase=="MATCH": return
			frozen = false
			advance_tick()
			frozen = phase!="MATCH"
		"serve","receive","second","deuce","matchpoint":
			if rules.champion>=0: restart()
			rules.server = int(id=="receive")
			rules.second = id=="second"
			if id=="deuce": rules.points = [3,3]
			if id=="matchpoint":
				rules.games = [1,0]
				rules.points = [3,2]
			frozen = false
			next_serve()
		"point","cpu":
			if rules.champion>=0: return
			award_point(int(id=="cpu"))
			if rules.champion<0: next_serve()
		"test":
			panel.testResult(JSON.stringify(preload("../checks.gd").run(athletes)))
		_:
			if id.begins_with("nm_clip:"):
				_request_nm_clip(id.substr(8))
			elif id.begins_with("nm_preset:"):
				_nm_hair_preset = id.substr(10)
				_apply_nm_hair_settings()
				_nm_status = "헤어 프리셋: %s" % _nm_hair_preset
			elif id.begins_with("nm_wind:"):
				_nm_wind = clampf(float(id.substr(8)), 0.0, 5.0)
				_apply_nm_hair_settings()
				_nm_status = "바람 세기: %.2f" % _nm_wind
			else:
				return
	publish()

func _clear_nm_clips() -> void:
	for p in athletes:
		if p.contact and p.contact.nm_clip != "":
			p.contact.nm_clip = ""
			p.contact.nm_clip_time = 0.0
			p.contact.sample(p.body.state, p.elapsed, false)

func _apply_nm_hair_settings() -> void:
	for p in athletes:
		if p.contact and p.contact.nm:
			p.contact.nm.set_hair_preset(_nm_hair_preset)
			if _nm_wind > 0.001 or _nm_hair_preset != "Wind Test":
				p.contact.nm.set_wind_strength(_nm_wind if _nm_wind > 0.001 else (1.8 if _nm_hair_preset == "Wind Test" else 0.0))

func _request_nm_clip(clip_key: String) -> void:
	if phase != "READY" or clip_key == "":
		return
	var role := "eve" if clip_key.begins_with("eve/") else "tachy"
	if not Player.ContactActor.NmPlayer.role_ready(role):
		_nm_pending_clip = clip_key
		_nm_status = "%s 모델 대기 중..." % role.to_upper()
		return
	_nm_pending_clip = clip_key
	var lib = Player.ContactActor.NmPlayer.get_motions()
	if lib.has_clip(clip_key):
		_activate_nm_clip(clip_key)
		return
	if OS.has_feature("web") and _nm_manifest_by_key.has(clip_key):
		var file_name := str(_nm_manifest_by_key[clip_key].get("file", ""))
		if file_name != "":
			_nm_enqueue("clip", _nm_base_url + "nm/clips/" + file_name, {"key": clip_key, "role": role})
			_nm_pump()

func _activate_nm_clip(clip_key: String) -> void:
	if phase != "READY":
		return
	var target_char := "Eve" if clip_key.begins_with("eve/") else "Tachy"
	if not Player.ContactActor.NmPlayer.role_ready(target_char):
		return
	_nm_user_picked = true
	if athletes[0].character != target_char:
		if athletes[1].character == target_char:
			athletes[1].select_character(athletes[0].character)
		athletes[0].select_character(target_char)
		_apply_nm_hair_settings()
	if athletes[0].contact and athletes[0].contact.nm:
		athletes[0].contact.nm_clip = clip_key
		athletes[0].contact.nm_clip_time = 0.0
		athletes[0].contact.nm_preview_yaw = PI
		athletes[0].contact.sample(athletes[0].body.state, athletes[0].elapsed, false)
		_nm_pending_clip = ""
		_nm_status = "재생 중: %s" % clip_key.get_slice("/", 1)

func _input(event):
	if highlight.index>=0 or not drill.is_empty():
		if event is InputEventKey and event.pressed and not event.echo:
			if event.keycode==KEY_ESCAPE: command(["live"])
			if event.keycode==KEY_P: command(["pause"])
			if event.keycode==KEY_R: command(["restart"])
		return
	if event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP:
			court.zoom = clampf(court.zoom + 0.06, 0.70, 1.40)
			court.follow(athletes[0].body.position, true)
			publish()
			return
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			court.zoom = clampf(court.zoom - 0.06, 0.70, 1.40)
			court.follow(athletes[0].body.position, true)
			publish()
			return
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_BRACKETLEFT:
			court.zoom = clampf(court.zoom - 0.08, 0.70, 1.40)
			court.follow(athletes[0].body.position, true)
			publish()
			return
		if event.keycode == KEY_BRACKETRIGHT:
			court.zoom = clampf(court.zoom + 0.08, 0.70, 1.40)
			court.follow(athletes[0].body.position, true)
			publish()
			return
		if event.keycode == KEY_T:
			auto_hit = not auto_hit
		if event.keycode == KEY_H:
			highlight.start(self)
			return
		if event.keycode in [KEY_1,KEY_2,KEY_3,KEY_4,KEY_5,KEY_6,KEY_7] and phase == "READY" and athletes[0].contact:
			switch_player(event.keycode)
	super(event)

func switch_player(key: int):
	if not athletes[0].contact or phase != "READY": return
	if key in [KEY_4, KEY_5] and not Player.ContactActor.TenPlayer.available(): return
	if key == KEY_6 and not Player.ContactActor.NmPlayer.role_ready("eve"): return
	if key == KEY_7 and not Player.ContactActor.NmPlayer.role_ready("tachy"): return
	var id = ["GrayChan","Kano","ODA","TEN_02","TEN_03","Eve","Tachy"][key - KEY_1]
	_nm_user_picked = true
	_clear_nm_clips()
	_nm_pending_clip = ""
	if athletes[1].character == id:
		athletes[1].select_character(athletes[0].character)
	athletes[0].select_character(id)
	_apply_nm_hair_settings()
	highlight.frames.clear()
	highlight.cursor = 0
	update_serve()

func toss():
	_clear_nm_clips()
	_nm_pending_clip = ""
	super()

func restart():
	_clear_nm_clips()
	_nm_pending_clip = ""
	highlight.frames.clear()
	highlight.cursor = 0
	super()

func start_drill(id: String):
	_clear_nm_clips()
	_nm_pending_clip = ""
	if rules.champion>=0: return
	if drill.is_empty():
		previous_assist = assist
		saved_seed = cpu.state
	drill = id
	drill_result = "타격 준비"
	assist = true
	frozen = false
	next_serve()
	athletes[0].body.position = Vector3(0,0,10.3)
	athletes[1].body.position = Vector3(0,0,-11)
	athletes[0].play("Ready")
	athletes[1].play("Forehand")
	hitter = 1
	rally = 1
	swing = "Forehand"
	plan.power = .5
	plan.steer = Vector2(.24,.15)
	plan.lob = id=="smash"
	strike(Vector3(.8,1.15,-10.7))
	plan.power = 1.0 if id=="power" else .64
	plan.slice = id=="slice"
	plan.lob = id=="lob"
	plan.steer = Vector2(-.67,.08)
	queued = true

func finish_drill():
	assist = previous_assist
	cpu.state = saved_seed
	drill = ""
	frozen = false
	next_serve()

func strike(pos: Vector3):
	super(pos)
	if rules.compare:
		var land := "%.4f cm"%shot.land_cm if shot.land_cm>=0 else "없음"
		comparison = "착지 %s · 최대 %.4f cm · %s"%[land,shot.max_cm,"일치" if shot.same else "판정 차이"]
	if not drill.is_empty() and hitter==0:
		drill_result = "%s · %d km/h"%[athletes[0].body.state,speed]

func resolve():
	if drill.is_empty():
		super()
		return
	drill_result = (drill_result+" · "+shot.result) if hitter==0 else "타격 실패"
	finish_drill()

func advance_tick():
	if not drill.is_empty() and hitter==0:
		queued = false
	if drill.is_empty() and auto_hit and can_strike() and not queued and not held:
		press(true)
		charge = 32
		drag = Vector2(.9 if rally%4==1 else -.9,0) if rally else Vector2.ZERO
		press(false)
	super()
	if phase in ["TOSS","FLIGHT"]: highlight.record(self)

func _process(dt):
	if highlight.index>=0:
		highlight.advance(self,dt/Engine.time_scale)
	if not panel or phase=="ERROR": return
	var real_ms: float = dt * 1000.0 / Engine.time_scale
	frame_ms = lerpf(frame_ms,real_ms,.15) if frame_ms > 0 else real_ms
	elapsed += real_ms / 1000.0
	if elapsed>=.1 or last_phase!=phase:
		elapsed = 0
		publish()

func publish():
	if not panel: return
	last_phase = phase
	if trace.visible:
		var path: PackedVector3Array = shot.path if phase=="FLIGHT" and highlight.index<0 else PackedVector3Array()
		if path!=last_path or prior_compare!=rules.compare:
			prior_compare = rules.compare
			last_path = path
			trace.mesh = null
			if path.size()>1:
				var lines := ImmediateMesh.new()
				var native: bool = shot.get("native",false)
				draw_path(lines,path,native,shot.contact)
				if rules.compare and shot.has("alternate"):
					draw_path(lines,shot.alternate,not native,shot.contact)
				trace.mesh = lines
	var b := court.ball.position
	var nm_clip_names: Array[String] = []
	for item in _nm_manifest_clips:
		nm_clip_names.append(str(item.get("key", "")))
	var nm_hair_ms := 0.0
	var nm_cloth_active := false
	var nm_active_clip := ""
	for p in athletes:
		if p.contact and p.contact.nm:
			nm_cloth_active = true
			nm_hair_ms += p.contact.nm.last_hair_ms()
			if nm_active_clip == "" and p.contact.nm_clip != "":
				nm_active_clip = p.contact.nm_clip
	panel.update(JSON.stringify({
		"character":athletes[0].character,"opponent":athletes[1].character,
		"tenReady":Player.ContactActor.TenPlayer.available(),
		"nmReady":Player.ContactActor.NmPlayer.role_ready("eve") or Player.ContactActor.NmPlayer.role_ready("tachy"),
		"nmEveReady":Player.ContactActor.NmPlayer.role_ready("eve"),
		"nmTachyReady":Player.ContactActor.NmPlayer.role_ready("tachy"),
		"nmStatus":_nm_status,
		"nmClips":nm_clip_names,
		"nmActiveClip":nm_active_clip,
		"nmHairPreset":_nm_hair_preset,
		"nmHairMs":nm_hair_ms,
		"nmClothActive":nm_cloth_active,
		"cloth":athletes.any(func(p): return p.contact != null and p.contact.ten != null),
		"frame_ms":frame_ms,
		"draw_calls":RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME),
		"primitives":RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME),
		"phase":phase,"paused":highlight.paused if highlight.index>=0 else frozen,
		"view":court.view,"zoom":court.zoom,"replay":highlight.index,"frames":highlight.frames.size(),
		"drill":drill,"feedback":drill_result,"nativeReady":native_ready,
		"native":rules.use_native,"compare":rules.compare,"difference":comparison,
		"movement":athletes[0].velocity.length(),"server":rules.server,"second":rules.second,
		"speed":speed,"rally":rally,"tick":timer,"fps":Engine.get_frames_per_second(),
		"player":athletes[0].body.state,"cpu":athletes[1].body.state,"ball":[b.x,b.y,b.z],
		"assist":assist,"auto":auto_hit,"sound":not muted,"trace":trace.visible,
		"hud":hud.visible,"rate":Engine.time_scale,"games":rules.games,
		"points":[rules.score(0),rules.score(1)],"message":message if phase in ["BREAK","MATCH"] else ""
	}))

func draw_path(lines: ImmediateMesh,path: PackedVector3Array,native: bool,contact: int):
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = Color("57dbff" if native else "ffe966")
	lines.surface_begin(Mesh.PRIMITIVE_LINE_STRIP,mat)
	for i in path.size():
		lines.surface_add_vertex(path[i])
		if i==contact: break
	lines.surface_end()
