extends Node

func _enter_tree() -> void:
	add_to_group("motion_studio_features")

func describe() -> Dictionary:
	return {
		"api": 1,
		"id": "ezcloth",
		"label": "ezCloth Phase P",
		"priority": 30,
		"effect": preload("runtime/grid.gd"),
		"cloth": preload("runtime/cloth.gd"),
	}
