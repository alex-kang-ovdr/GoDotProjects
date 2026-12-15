#pragma once

#include "ball_simulator/core/ball_simulator_core.hpp"
#include "ball_simulator/core/primitive_collision_world.hpp"

#include <godot_cpp/classes/node3d.hpp>
#include <godot_cpp/variant/array.hpp>
#include <godot_cpp/variant/dictionary.hpp>
#include <godot_cpp/variant/quaternion.hpp>
#include <godot_cpp/variant/vector3.hpp>

namespace ball_simulator {

// Godot 4 GDExtension component mirroring OVERDARE Sandbox Master-Mono UBallSimulatorComponent.
// Owns BallSimulatorCore and queries Godot PhysicsDirectSpaceState3D (observer-only 1-way sweep).
// Contains ZERO game-specific logic or constants.
class BallSimulatorComponent3D : public godot::Node3D {
	GDCLASS(BallSimulatorComponent3D, godot::Node3D)

public:
	BallSimulatorComponent3D() = default;
	~BallSimulatorComponent3D() override = default;

	void apply_config(const godot::Dictionary &p_config);
	godot::Dictionary get_config() const;

	// Optional generic primitive collider mirror (observer-only fallback when queried outside physics step).
	void clear_primitive_colliders();
	void add_plane_collider(
		int64_t p_collider_id,
		int64_t p_collision_layer,
		const godot::Vector3 &p_point_m,
		const godot::Vector3 &p_normal,
		bool p_has_phys_material,
		double p_restitution,
		double p_friction);
	void add_box_collider(
		int64_t p_collider_id,
		int64_t p_collision_layer,
		const godot::Transform3D &p_transform_m,
		const godot::Vector3 &p_half_extents_m,
		bool p_has_phys_material,
		double p_restitution,
		double p_friction);
	void set_use_physics_world(bool p_enabled);
	bool get_use_physics_world() const;

	godot::Dictionary simulate_ball_physics(const godot::Dictionary &p_params);
	bool continue_simulation(int64_t p_step_count, bool p_use_dynamic = false);
	bool ensure_simulated_to_time(double p_global_time);
	bool re_simulate_at_time(const godot::Dictionary &p_params);
	bool simulate_replay_at_time(double p_playback_time, int64_t p_step_count = 60);

	int64_t compact_snapshots_before_time(double p_playback_time);
	void cleanup_simulation();
	void truncate_snapshots(int64_t p_local_index = 0);
	void reset_replays(int64_t p_local_index = 0);

	godot::Dictionary solve_initial_velocity_to_target(const godot::Dictionary &p_params) const;
	godot::Dictionary solve_best_velocity_to_target(const godot::Dictionary &p_params) const;

	godot::Dictionary get_ball_properties_at_time(double p_playback_time) const;
	godot::Dictionary get_ball_position_and_rotation_at_time(double p_playback_time) const;
	double get_ball_speed_at_time(double p_playback_time) const;
	godot::Dictionary get_ball_velocity_at_time(double p_playback_time) const;
	double get_remaining_playback_time(double p_playback_time) const;
	double get_playback_end_time() const;
	double get_total_duration() const;

	int64_t get_prev_local_index_at_time(double p_playback_time) const;
	int64_t get_next_local_index_at_time(double p_playback_time) const;
	int64_t get_prev_snapshot_index_at_time(double p_playback_time) const;
	int64_t get_next_snapshot_index_at_time(double p_playback_time) const;

	int64_t get_snapshot_count() const;
	godot::Dictionary get_snapshot_at_index(int64_t p_local_index) const;
	godot::Array get_ball_snapshots() const;

	int64_t get_bounced_snapshot_count() const;
	bool is_valid_bounce_index(int64_t p_index) const;
	godot::Dictionary get_bounce_by_index(int64_t p_index) const;
	godot::Dictionary find_bounce_between_time(double p_prev_time, double p_time, bool p_bounce_hit_only = true) const;
	godot::Dictionary find_next_bounce_by_time(double p_time, bool p_bounce_hit_only = true) const;

protected:
	static void _bind_methods();

private:
	static Vec3 to_core_vec3(const godot::Vector3 &p_v);
	static godot::Vector3 to_godot_vec3(const Vec3 &p_v);
	static Quat to_core_quat(const godot::Quaternion &p_q);
	static godot::Quaternion to_godot_quat(const Quat &p_q);
	static godot::Dictionary bounce_to_dict(const BallBounce &p_b, int32_t p_snapshot_index);
	static godot::Dictionary snapshot_to_dict(const BallSnapshot &p_s);

	const IBallCollisionWorld *resolve_collision_world(class GodotCollisionWorldAdapter &r_adapter) const;

	BallSimulatorCore core_{};
	PrimitiveCollisionWorld primitive_world_{};
	bool use_physics_world_ = true;
};

} // namespace ball_simulator
