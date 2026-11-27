extends SceneTree

var checks := 0
var failures := 0


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var db := DefsDatabase.new()

	# 1. Defs 100% accounting (6093 concrete + 290 abstract + 11 DLC-gated = 6394 raw nodes)
	var def_manifest := db.get_manifest()
	var def_stats: Dictionary = def_manifest.get("stats", {})
	var abs_templates := db.get_abstract_templates()
	var dlc_gated := db.get_dlc_gated_defs()
	var raw_nodes := int(def_stats.get("raw_def_nodes", 0))
	var accounted := int(def_stats.get("concrete_defs", 0)) + abs_templates.size() + int(dlc_gated.get("top_level_count", 0))
	_check(raw_nodes == 6394 and accounted == raw_nodes, "Defs XML 100%% 누락 없음 (%d/%d: 구체 %d + 추상 %d + DLC %d)" % [accounted, raw_nodes, int(def_stats.get("concrete_defs", 0)), abs_templates.size(), int(dlc_gated.get("top_level_count", 0))])
	_check(int(dlc_gated.get("child_node_count", 0)) == 1098, "DLC 하위 노드 1,098건 보존 확인")

	# 2. Source/RWorld + Source/Verse + ModUpdating + Core About + RWorldWin64.exe resources
	var src_manifest := db.get_source_manifest()
	var src_stats: Dictionary = src_manifest.get("stats", {})
	_check(int(src_stats.get("rworld_cs_files", 0)) == 18 and int(src_stats.get("verse_cs_files", 0)) == 25, "Source/RWorld(18) + Source/Verse(25) 추출 확인")
	_check(int(src_stats.get("total_types", 0)) >= 70 and int(src_stats.get("total_enums", 0)) >= 10, "C# 타입(%d) 및 열거형(%d) 인덱스 확인" % [int(src_stats.get("total_types", 0)), int(src_stats.get("total_enums", 0))])

	var rworld_src := db.get_source_group("rworld")
	var first_raw_copy := str(rworld_src.get("files", [{}])[0].get("rawCopy", ""))
	_check(not first_raw_copy.is_empty() and FileAccess.file_exists(ProjectSettings.globalize_path(first_raw_copy)), "C# 원본 .cs 파일 보존 복사 확인")

	var mod_up := db.get_mod_updating()
	_check(mod_up.get("sections", []).size() >= 4 and mod_up.get("aboutXmlSchema", []).size() >= 8, "ModUpdating.txt 섹션 및 About.xml 스키마 파싱 확인")

	var core_about := db.get_core_about()
	var preview_path := str(core_about.get("previewImage", ""))
	_check(core_about.get("packageId") == "Ludeon.RimWorld" and FileAccess.file_exists(ProjectSettings.globalize_path(preview_path)), "Core About.xml 및 Preview.png 추출 확인")

	var rt_meta := db.get_runtime_metadata()
	var exe_res: Dictionary = rt_meta.get("executable", {}).get("embeddedResources", {})
	var exe_icons: Array = exe_res.get("icons", [])
	var exe_manifests: Array = exe_res.get("manifests", [])
	_check(exe_icons.size() >= 1 and FileAccess.file_exists(ProjectSettings.globalize_path(str(exe_icons[0].get("file", "")))), "RWorldWin64.exe 아이콘(.ico/.png) 추출 확인")
	_check(exe_manifests.size() >= 1 and FileAccess.file_exists(ProjectSettings.globalize_path(str(exe_manifests[0].get("file", "")))), "RWorldWin64.exe 매니페스트 XML 추출 확인")
	_check(rt_meta.get("unityData", {}).get("managedAssemblyCount", 0) > 50, "RimWorldWin64_Data 런타임 설정 및 어셈블리 목록 확인")

	# 3. ALL 29 Languages (en + ko + 27 extra languages + flag icons + WordInfo + Backstories)
	var i18n_manifest := db.get_i18n_manifest()
	var i18n_stats: Dictionary = i18n_manifest.get("stats", {})
	_check(int(i18n_stats.get("total_languages", 0)) == 29 and db.list_all_languages().size() == 29, "전체 29개 언어 누락 없음 확인")
	_check(int(i18n_stats.get("word_info_banks_total", 0)) > 0 and int(i18n_stats.get("legacy_backstories_total", 0)) > 0, "WordInfo 및 Legacy Backstories 추출 확인")
	_check(db.get_keyed("BreakRiskMinor", "ko") == "가벼운 정신불안", "한국어 Keyed UI 문자열 조회 확인")
	_check(not db.get_string_bank("Names/Animal_Female", "ko").is_empty(), "한국어 이름 뱅크 조회 확인")

	var wall_ko := db.get_def_label("ThingDef", "Wall", "ko")
	var steel_ko := db.get_def_label("ThingDef", "Steel", "ko")
	var solar_ko := db.get_def_label("ThingDef", "SolarGenerator", "ko")
	_check(wall_ko == "벽" and steel_ko == "강철" and solar_ko == "태양광 발전기", "한국어 Def 라벨 조회 (%s / %s / %s)" % [wall_ko, steel_ko, solar_ko])

	var ko_icon := str(i18n_manifest.get("languages", {}).get("ko", {}).get("files", {}).get("icon", {}).get("file", ""))
	_check(not ko_icon.is_empty() and FileAccess.file_exists(ProjectSettings.globalize_path(ko_icon)), "언어 국기 아이콘(LangIcon.png) 추출 확인")

	# 4. Unity extracted assets (all 12,744 objects accounted, 0 errors)
	var assets_manifest := db.get_assets_manifest()
	var astats: Dictionary = assets_manifest.get("stats", {})
	_check(int(astats.get("total_unity_objects", 0)) == 12744, "Unity 전체 오브젝트 12,744건 계상 확인")
	_check(int(astats.get("extracted_textures", 0)) == 3504 and int(astats.get("placeholder_textures", 0)) == 6, "Unity Texture2D 3,510건 완전 계상 (3,504 PNG + 6 0x0 플레이스홀더)")
	_check(int(astats.get("extracted_audio", 0)) == 2437, "Unity AudioClip 2,437건 100% 추출 확인")
	_check(int(astats.get("extracted_fonts", 0)) == 3 and int(astats.get("system_fonts", 0)) == 3, "Unity Font 6건 완전 계상 (3 임베드 + 3 시스템)")
	_check(int(astats.get("extracted_text_assets", 0)) == 16 and int(astats.get("extracted_meshes", 0)) == 13 and int(astats.get("extracted_sprites", 0)) == 2, "TextAsset(16) / Mesh(13) / Sprite(2) 완전 추출 확인")
	_check(int(astats.get("extracted_shaders", 0)) == 218, "Unity Shader 218개 .shader 파일 추출 확인")
	_check(int(astats.get("texture_errors", 1)) == 0 and int(astats.get("audio_errors", 1)) == 0, "텍스처·오디오 추출 오류 0건 확인")

	var mat_sh := db.get_materials_and_shaders()
	var mono := db.get_monoscripts_index()
	var unity_cfg := db.get_unity_settings_and_scenes()
	_check(int(mat_sh.get("material_count", 0)) == 96 and int(mat_sh.get("shader_count", 0)) == 255, "Material(96) + Shader/ComputeShader(255) 전체 인덱스 확인")
	_check(int(mono.get("total_scripts", 0)) == 6341, "MonoScript 6,341개 전체 인덱스 확인")
	_check(int(unity_cfg.get("settings_and_scenes_count", 0)) >= 30 and int(unity_cfg.get("monobehaviours_count", 0)) == 18, "Unity 설정/씬(%d) 및 MonoBehaviour(18) 추출 확인" % int(unity_cfg.get("settings_and_scenes_count", 0)))

	# 5. Parsed Unity TextAssets JSON (16,445 player bios + 1,711 pawn names)
	var ta_manifest := db.get_unity_text_assets_manifest()
	var ta_stats: Dictionary = ta_manifest.get("stats", {})
	_check(int(ta_stats.get("player_created_bios", 0)) > 16000 and int(ta_stats.get("total_pawn_names", 0)) > 1700, "Unity TextAsset JSON 변환 확인 (bios=%d, names=%d)" % [int(ta_stats.get("player_created_bios", 0)), int(ta_stats.get("total_pawn_names", 0))])
	_check(not db.get_pawn_names().get("first_male", []).is_empty(), "Pawn 이름 뱅크 JSON 조회 확인")

	# 6. Real binary loading inside Godot 4 (PNG -> ImageTexture, OGG -> AudioStreamOggVorbis)
	var solar_def := db.get_def("ThingDef", "SolarGenerator")
	var solar_tex_files := db.resolve_texture_paths(str(solar_def.get("graphicData", {}).get("texPath", "")))
	_check(solar_tex_files.size() >= 1, "SolarGenerator texPath -> 추출 PNG 링크 확인")
	if solar_tex_files.size() >= 1:
		var tex := db.load_texture_from_path(solar_tex_files[0])
		_check(tex != null and tex.get_width() > 0 and tex.get_height() > 0, "Godot ImageTexture 실로드 확인 (%dx%d)" % [tex.get_width() if tex else 0, tex.get_height() if tex else 0])

	var entry_song := db.get_def("SongDef", "EntrySong")
	var song_files := db.resolve_audio_paths(str(entry_song.get("clipPath", "")))
	_check(song_files.size() >= 1, "EntrySong clipPath -> 추출 OGG 링크 확인")
	if song_files.size() >= 1:
		var stream := db.load_audio_from_path(song_files[0])
		_check(stream != null and stream.get_length() > 1.0, "Godot AudioStreamOggVorbis 실로드 확인 (%.1fs)" % (stream.get_length() if stream else 0.0))

	print("Extracted R_world zero-omission verification: %d checks, %d failures" % [checks, failures])
	quit(0 if failures == 0 else 1)


func _check(condition: bool, label: String) -> void:
	checks += 1
	if not condition:
		failures += 1
		printerr("[FAIL] %s" % label)
	else:
		print("[PASS] %s" % label)
