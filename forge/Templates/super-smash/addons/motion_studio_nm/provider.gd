extends Node

func _enter_tree() -> void:
	add_to_group("motion_studio_features")

func describe() -> Dictionary:
	return {
		"api": 1,
		"id": "nm",
		"label": "NM · Active Balance",
		"priority": 10,
		"effect": preload("runtime/foot_contact.gd"),
		"balance": preload("runtime/balance.gd"),
		"full_body": preload("runtime/full_body.gd"),
	}
