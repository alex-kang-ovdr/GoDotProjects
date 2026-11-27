extends SceneTree

var checks := 0
var failures := 0


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var db := DefsDatabase.new()
	var manifest := db.get_manifest()
	_check(not manifest.is_empty(), "manifest.json 로드 성공")
	_check(manifest.get("format") == "godot-rim-defs-json", "manifest 포맷 식별자 확인")

	var stats: Dictionary = manifest.get("stats", {})
	var expected_concrete := int(stats.get("concrete_defs", 0))
	var expected_types := int(stats.get("def_types", 0))
	_check(expected_concrete > 6000 and expected_types > 160, "전체 Def 통계 합리성 (%d defs / %d types)" % [expected_concrete, expected_types])

	# 1. Parse and verify EVERY by_type JSON file in Godot.
	var by_type_meta: Dictionary = manifest.get("by_type", {})
	var counted_concrete := 0
	var all_types_ok := true
	for def_type in db.list_def_types():
		var defs := db.get_defs_by_type(def_type)
		var expected_count := int(by_type_meta.get(def_type, {}).get("count", -1))
		if defs.size() != expected_count:
			all_types_ok = false
			_check(false, "by_type/%s.json 개수 불일치 (%d != %d)" % [def_type, defs.size(), expected_count])
		counted_concrete += defs.size()
	_check(all_types_ok and counted_concrete == expected_concrete, "전체 %d개 by_type JSON 파싱 및 개수 일치 (%d defs)" % [expected_types, counted_concrete])

	# 2. Parse and verify EVERY catalog JSON file in Godot.
	var catalog_meta: Dictionary = manifest.get("catalogs", {})
	var all_catalogs_ok := true
	for domain in db.list_catalogs():
		var items := db.get_catalog(domain)
		var expected_count := int(catalog_meta.get(domain, {}).get("count", -1))
		if items.size() != expected_count:
			all_catalogs_ok = false
			_check(false, "catalog/%s.json 개수 불일치 (%d != %d)" % [domain, items.size(), expected_count])
	_check(all_catalogs_ok and db.list_catalogs().size() == 10, "전체 10개 게임플레이 catalog JSON 파싱 및 개수 일치")

	# 3. Verify inheritance resolution on canonical ThingDefs & catalogs.
	var wall := db.get_catalog_item("buildings", "Wall")
	_check(wall.get("category") == "Building" and int(wall.get("maxHitPoints", 0)) == 300 and int(wall.get("costStuffCount", 0)) == 5, "Wall 상속 필드 확인")
	_check(DefsDatabase.to_vector2i(wall.get("size")) == Vector2i(1, 1), "Wall size -> Vector2i(1, 1)")

	var solar := db.get_catalog_item("buildings", "SolarGenerator")
	_check(DefsDatabase.to_vector2i(solar.get("size")) == Vector2i(4, 4), "SolarGenerator size -> Vector2i(4, 4)")
	_check(int(solar.get("power", {}).get("basePowerConsumption", 0)) == -1700, "SolarGenerator 발전량(-1700W) 추출")
	_check("SolarPanels" in solar.get("researchPrerequisites", []), "SolarGenerator 연구 선행조건 확인")

	var steel := db.get_catalog_item("resources", "Steel")
	_check(int(steel.get("stackLimit", 0)) == 75 and "Metallic" in steel.get("stuffProps", {}).get("categories", []), "Steel 자원·재질 속성 확인")

	var rifle_recipe := db.get_catalog_item("recipes", "Make_Gun_AssaultRifle")
	_check(rifle_recipe.get("sourceType") == "ThingDef.recipeMaker" and "TableMachining" in rifle_recipe.get("recipeUsers", []), "ThingDef.recipeMaker 인라인 레시피 통합 확인")

	var meal_recipe := db.get_catalog_item("recipes", "CookMealSimple")
	var meal_users: Array = meal_recipe.get("recipeUsers", [])
	_check("ElectricStove" in meal_users and "Campfire" in meal_users, "CookMealSimple 제작대 역링크(ElectricStove, Campfire) 확인")

	var elec := db.get_catalog_item("research", "Electricity")
	_check(int(elec.get("baseCost", 0)) > 0, "Electricity 연구 정의 확인")

	var rice := db.get_catalog_item("plants", "Plant_Rice")
	_check(float(rice.get("growDays", 0.0)) > 0.0 and rice.get("harvestedThingDef") == "RawRice", "Plant_Rice 작물 데이터 확인")

	var human := db.get_catalog_item("races", "Human")
	_check(human.get("intelligence") == "Humanlike" and float(human.get("moveSpeed", 0.0)) > 0.0, "Human 종족 데이터 확인")

	var soil := db.get_catalog_item("terrains", "Soil")
	_check(float(soil.get("fertility", 0.0)) == 1.0, "Soil 지형 데이터 확인")

	var temperate := db.get_catalog_item("biomes", "TemperateForest")
	_check(not temperate.is_empty() and temperate.has("wildPlants"), "TemperateForest 바이옴 데이터 확인")

	# 4. Verify XML edge cases: Inherit="False", IsNull="True", duplicate sibling tags, generated SongDef defNames.
	var scaria := db.get_def("HediffDef", "ScariaInfection")
	_check(scaria.get("stages", []).size() == 3, "Inherit=\"False\" 스테이지 덮어쓰기 검증 (ScariaInfection=3)")

	var insulting := db.get_def("MentalStateDef", "TargetedInsultingSpree")
	_check(insulting.has("recoveryMessage") and insulting.get("recoveryMessage") == null, "IsNull=\"True\" null 처리 검증")

	var beer := db.get_def("ThingDef", "Beer")
	_check(beer.get("descriptionHyperlinks", []).size() == 6, "descriptionHyperlinks 중복 태그 보존 검증 (Beer=6)")

	var shelves_prefab := db.get_def("PrefabDef", "Shelves_Rows")
	var shelf_entries := 0
	for entry in shelves_prefab.get("things", []):
		if entry is Dictionary and entry.get("thingDef") == "Shelf":
			shelf_entries += 1
	_check(shelf_entries == 2, "PrefabDef.things 중복 Shelf 태그 보존 검증 (2)")

	var songs := db.get_defs_by_type("SongDef")
	_check(songs.has("Noodle_Planetfall_a") and songs.size() == 42, "SongDef 자동 defName 생성 검증 (42)")

	# 5. Verify helper conversions (Color, Range, Vector3).
	var c := DefsDatabase.to_color([255, 128, 0])
	_check(is_equal_approx(c.r, 1.0) and is_equal_approx(c.g, 128.0 / 255.0) and is_equal_approx(c.b, 0.0), "to_color RGB255 변환 검증")
	var r := DefsDatabase.to_range({"min": 10, "max": 25})
	_check(r == Vector2(10, 25), "to_range 변환 검증")

	print("Defs JSON Godot verification: %d checks, %d failures" % [checks, failures])
	quit(0 if failures == 0 else 1)


func _check(condition: bool, label: String) -> void:
	checks += 1
	if not condition:
		failures += 1
		printerr("[FAIL] %s" % label)
	else:
		print("[PASS] %s" % label)
