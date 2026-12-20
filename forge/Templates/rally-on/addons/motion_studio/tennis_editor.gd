@tool
extends EditorPlugin

const CHARACTERS := ["GrayChan", "Kano", "ODA"]
var menu: PopupMenu
var web_assets := WebAssets.new()

class WebAssets extends EditorExportPlugin:
	func _get_name() -> String:
		return "RallyOnWebAssets"

	func _export_begin(features: PackedStringArray, _debug: bool, _path: String, _flags: int):
		if not features.has("web"): return
		# Runtime data is opened with FileAccess, outside Godot's resource importer.
		for folder in ["RallyPlayer","RallyPlayer/audio","TEN","TEN/textures","Contact66"]:
			var base: String = "res://.local-assets/" + folder + "/"
			if not DirAccess.dir_exists_absolute(base): continue
			for file in DirAccess.get_files_at(base):
				if folder == "Contact66" and file not in ["mesh.js","rotation.js","tracks.js"]: continue
				if file.get_extension() not in ["png","json","js","tracks","ogg","scn"]: continue
				add_file(base+file,FileAccess.get_file_as_bytes(base+file),false)


func _enter_tree():
	add_export_plugin(web_assets)
	menu = PopupMenu.new()
	menu.add_item("Play Rally On", 0)
	menu.add_separator()
	for i in CHARACTERS.size():
		menu.add_item("Preview " + CHARACTERS[i] + "  /  66 clips", i + 1)
	menu.id_pressed.connect(_open)
	add_tool_submenu_item("MotionStudio Tennis", menu)

func _exit_tree():
	remove_export_plugin(web_assets)
	remove_tool_menu_item("MotionStudio Tennis")

func _open(id: int):
	if id == 0:
		EditorInterface.play_main_scene()
		return
	var studio := ProjectSettings.globalize_path("res://").path_join("../../Projects/Godot-MotionStudio").simplify_path()
	var file := ProjectSettings.globalize_path("res://.local-assets/Contact66/" + CHARACTERS[id - 1] + ".json")
	if not FileAccess.file_exists(studio.path_join("project.godot")) or not FileAccess.file_exists(file):
		push_warning("Check the Godot-MotionStudio checkout and run tools/export_studio.gd first.")
		return
	if OS.create_process(OS.get_executable_path(), ["--path",studio,"--",file]) < 0:
		push_error("Could not launch Godot-MotionStudio")
