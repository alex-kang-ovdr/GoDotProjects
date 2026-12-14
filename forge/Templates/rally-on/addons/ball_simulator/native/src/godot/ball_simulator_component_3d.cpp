#include "ball_simulator/godot/ball_simulator_component_3d.hpp"

#include <godot_cpp/classes/object.hpp>
#include <godot_cpp/classes/physics_direct_space_state3d.hpp>
#include <godot_cpp/classes/physics_material.hpp>
#include <godot_cpp/classes/physics_shape_query_parameters3d.hpp>
#include <godot_cpp/classes/rigid_body3d.hpp>
#include <godot_cpp/classes/sphere_shape3d.hpp>
#include <godot_cpp/classes/static_body3d.hpp>
#include <godot_cpp/classes/world3d.hpp>
#include <godot_cpp/core/class_db.hpp>
#include <godot_cpp/core/object.hpp>
#include <godot_cpp/variant/packed_float32_array.hpp>

namespace ball_simulator {

using namespace godot;

// Observer-only 1-way PhysicsDirectSpaceState3D sphere sweep adapter.
// Reads collider hits and PhysicsMaterial without ever mutating any Godot physics body.
class GodotCollisionWorldAdapter final : public IBallCollisionWorld {
public:
	explicit GodotCollisionWorldAdapter(PhysicsDirectSpaceState3D *p_space)
		: space_(p_space) {
		sphere_.instantiate();
	}

	bool valid() const { return space_ != nullptr && sphere_.is_valid(); }

	bool sweep_sphere(
		const Vec3 &p_start_cm,
		const Vec3 &p_end_cm,
		float p_radius_cm,
		uint32_t p_collision_mask,
		bool /*p_use_dynamic*/,
		BallCollisionHit &r_first_hit,
		BallCollisionHit &r_second_hit,
		int32_t &r_num_hit_planes) const override {
		r_first_hit = BallCollisionHit{};
		r_second_hit = BallCollisionHit{};
		r_num_hit_planes = 0;

		if (!space_ || !sphere_.is_valid()) {
			return false;
		}

		const float radius_m = p_radius_cm * kCmToMeters;
		sphere_->set_radius(radius_m);

		const Vector3 start_m(p_start_cm.x * kCmToMeters, p_start_cm.y * kCmToMeters, p_start_cm.z * kCmToMeters);
		const Vector3 end_m(p_end_cm.x * kCmToMeters, p_end_cm.y * kCmToMeters, p_end_cm.z * kCmToMeters);
		const Vector3 motion_m = end_m - start_m;

		Ref<PhysicsShapeQueryParameters3D> query;
		query.instantiate();
		query->set_shape(sphere_);
		query->set_transform(Transform3D(Basis(), start_m));
		query->set_motion(motion_m);
		query->set_collision_mask(p_collision_mask);
		query->set_collide_with_bodies(true);
		query->set_collide_with_areas(false);

		const PackedFloat32Array fractions = space_->cast_motion(query);
		if (fractions.size() < 2) {
			return false;
		}
		const float safe_fraction = fractions[0];
		const float unsafe_fraction = fractions[1];
		if (safe_fraction >= 1.0f && unsafe_fraction >= 1.0f) {
			return false;
		}

		const Vector3 unsafe_pos_m = start_m + motion_m * unsafe_fraction;
		Ref<PhysicsShapeQueryParameters3D> rest_query;
		rest_query.instantiate();
		rest_query->set_shape(sphere_);
		rest_query->set_transform(Transform3D(Basis(), unsafe_pos_m));
		rest_query->set_collision_mask(p_collision_mask);
		rest_query->set_collide_with_bodies(true);
		rest_query->set_collide_with_areas(false);

		const Dictionary rest = space_->get_rest_info(rest_query);
		if (rest.is_empty()) {
			return false;
		}

		const Vector3 point_m = rest.get("point", unsafe_pos_m);
		const Vector3 normal = rest.get("normal", Vector3(0.0f, 1.0f, 0.0f));
		const int64_t collider_id = rest.get("collider_id", 0);

		const Vec3 normal_core = Vec3(normal.x, normal.y, normal.z).get_safe_normal();
		if (normal_core.is_nearly_zero()) {
			return false;
		}

		const bool start_pen = (safe_fraction <= 0.0f && unsafe_fraction <= 0.0f);
		float penetration_cm = 0.0f;
		if (start_pen) {
			const Vector3 sep_m = start_m - point_m;
			const float signed_dist_m = sep_m.dot(normal);
			penetration_cm = bs_max(0.0f, (radius_m - signed_dist_m) * kMetersToCm);
		}

		r_first_hit.blocking_hit = true;
		r_first_hit.start_penetrating = start_pen;
		r_first_hit.time_ratio = bs_clamp(safe_fraction, 0.0f, 1.0f);
		r_first_hit.penetration_depth = penetration_cm;
		r_first_hit.trace_start = p_start_cm;
		r_first_hit.impact_point = Vec3(point_m.x * kMetersToCm, point_m.y * kMetersToCm, point_m.z * kMetersToCm);
		r_first_hit.impact_normal = normal_core;
		r_first_hit.normal = normal_core;
		r_first_hit.collider_id = static_cast<uint64_t>(collider_id);

		if (collider_id != 0) {
			Object *obj = ObjectDB::get_instance(static_cast<uint64_t>(collider_id));
			Ref<PhysicsMaterial> phys_mat;
			if (auto *sb = Object::cast_to<StaticBody3D>(obj)) {
				phys_mat = sb->get_physics_material_override();
			} else if (auto *rb = Object::cast_to<RigidBody3D>(obj)) {
				phys_mat = rb->get_physics_material_override();
			}
			if (phys_mat.is_valid()) {
				r_first_hit.has_phys_material = true;
				r_first_hit.phys_restitution = static_cast<float>(phys_mat->get_bounce());
				r_first_hit.phys_friction = static_cast<float>(phys_mat->get_friction());
			}
		}

		r_num_hit_planes = 1;
		return true;
	}

private:
	PhysicsDirectSpaceState3D *space_ = nullptr;
	Ref<SphereShape3D> sphere_;
};

namespace {

float dict_float(const Dictionary &d, const char *key, float fallback) {
	return d.has(key) ? static_cast<float>(static_cast<double>(d[key])) : fallback;
}

int32_t dict_int(const Dictionary &d, const char *key, int32_t fallback) {
	return d.has(key) ? static_cast<int32_t>(static_cast<int64_t>(d[key])) : fallback;
}

bool dict_bool(const Dictionary &d, const char *key, bool fallback) {
	return d.has(key) ? static_cast<bool>(d[key]) : fallback;
}

Vector3 dict_vec3(const Dictionary &d, const char *key, const Vector3 &fallback) {
	return d.has(key) ? static_cast<Vector3>(d[key]) : fallback;
}

Quaternion dict_quat(const Dictionary &d, const char *key, const Quaternion &fallback) {
	return d.has(key) ? static_cast<Quaternion>(d[key]) : fallback;
}

} // namespace

void BallSimulatorComponent3D::_bind_methods() {
	ClassDB::bind_method(D_METHOD("apply_config", "config"), &BallSimulatorComponent3D::apply_config);
	ClassDB::bind_method(D_METHOD("get_config"), &BallSimulatorComponent3D::get_config);

	ClassDB::bind_method(D_METHOD("clear_primitive_colliders"), &BallSimulatorComponent3D::clear_primitive_colliders);
	ClassDB::bind_method(D_METHOD("add_plane_collider", "collider_id", "collision_layer", "point_m", "normal", "has_phys_material", "restitution", "friction"), &BallSimulatorComponent3D::add_plane_collider);
	ClassDB::bind_method(D_METHOD("add_box_collider", "collider_id", "collision_layer", "transform_m", "half_extents_m", "has_phys_material", "restitution", "friction"), &BallSimulatorComponent3D::add_box_collider);
	ClassDB::bind_method(D_METHOD("set_use_physics_world", "enabled"), &BallSimulatorComponent3D::set_use_physics_world);
	ClassDB::bind_method(D_METHOD("get_use_physics_world"), &BallSimulatorComponent3D::get_use_physics_world);

	ClassDB::bind_method(D_METHOD("simulate_ball_physics", "params"), &BallSimulatorComponent3D::simulate_ball_physics);
	ClassDB::bind_method(D_METHOD("continue_simulation", "step_count", "use_dynamic"), &BallSimulatorComponent3D::continue_simulation, DEFVAL(false));
	ClassDB::bind_method(D_METHOD("ensure_simulated_to_time", "global_time"), &BallSimulatorComponent3D::ensure_simulated_to_time);
	ClassDB::bind_method(D_METHOD("re_simulate_at_time", "params"), &BallSimulatorComponent3D::re_simulate_at_time);
	ClassDB::bind_method(D_METHOD("simulate_replay_at_time", "playback_time", "step_count"), &BallSimulatorComponent3D::simulate_replay_at_time, DEFVAL(60));

	ClassDB::bind_method(D_METHOD("compact_snapshots_before_time", "playback_time"), &BallSimulatorComponent3D::compact_snapshots_before_time);
	ClassDB::bind_method(D_METHOD("cleanup_simulation"), &BallSimulatorComponent3D::cleanup_simulation);
	ClassDB::bind_method(D_METHOD("truncate_snapshots", "local_index"), &BallSimulatorComponent3D::truncate_snapshots, DEFVAL(0));
	ClassDB::bind_method(D_METHOD("reset_replays", "local_index"), &BallSimulatorComponent3D::reset_replays, DEFVAL(0));

	ClassDB::bind_method(D_METHOD("solve_initial_velocity_to_target", "params"), &BallSimulatorComponent3D::solve_initial_velocity_to_target);
	ClassDB::bind_method(D_METHOD("solve_best_velocity_to_target", "params"), &BallSimulatorComponent3D::solve_best_velocity_to_target);

	ClassDB::bind_method(D_METHOD("get_ball_properties_at_time", "playback_time"), &BallSimulatorComponent3D::get_ball_properties_at_time);
	ClassDB::bind_method(D_METHOD("get_ball_position_and_rotation_at_time", "playback_time"), &BallSimulatorComponent3D::get_ball_position_and_rotation_at_time);
	ClassDB::bind_method(D_METHOD("get_ball_speed_at_time", "playback_time"), &BallSimulatorComponent3D::get_ball_speed_at_time);
	ClassDB::bind_method(D_METHOD("get_ball_velocity_at_time", "playback_time"), &BallSimulatorComponent3D::get_ball_velocity_at_time);
	ClassDB::bind_method(D_METHOD("get_remaining_playback_time", "playback_time"), &BallSimulatorComponent3D::get_remaining_playback_time);
	ClassDB::bind_method(D_METHOD("get_playback_end_time"), &BallSimulatorComponent3D::get_playback_end_time);
	ClassDB::bind_method(D_METHOD("get_total_duration"), &BallSimulatorComponent3D::get_total_duration);

	ClassDB::bind_method(D_METHOD("get_prev_local_index_at_time", "playback_time"), &BallSimulatorComponent3D::get_prev_local_index_at_time);
	ClassDB::bind_method(D_METHOD("get_next_local_index_at_time", "playback_time"), &BallSimulatorComponent3D::get_next_local_index_at_time);
	ClassDB::bind_method(D_METHOD("get_prev_snapshot_index_at_time", "playback_time"), &BallSimulatorComponent3D::get_prev_snapshot_index_at_time);
	ClassDB::bind_method(D_METHOD("get_next_snapshot_index_at_time", "playback_time"), &BallSimulatorComponent3D::get_next_snapshot_index_at_time);

	ClassDB::bind_method(D_METHOD("get_snapshot_count"), &BallSimulatorComponent3D::get_snapshot_count);
	ClassDB::bind_method(D_METHOD("get_snapshot_at_index", "local_index"), &BallSimulatorComponent3D::get_snapshot_at_index);
	ClassDB::bind_method(D_METHOD("get_ball_snapshots"), &BallSimulatorComponent3D::get_ball_snapshots);

	ClassDB::bind_method(D_METHOD("get_bounced_snapshot_count"), &BallSimulatorComponent3D::get_bounced_snapshot_count);
	ClassDB::bind_method(D_METHOD("is_valid_bounce_index", "index"), &BallSimulatorComponent3D::is_valid_bounce_index);
	ClassDB::bind_method(D_METHOD("get_bounce_by_index", "index"), &BallSimulatorComponent3D::get_bounce_by_index);
	ClassDB::bind_method(D_METHOD("find_bounce_between_time", "prev_time", "time", "bounce_hit_only"), &BallSimulatorComponent3D::find_bounce_between_time, DEFVAL(true));
	ClassDB::bind_method(D_METHOD("find_next_bounce_by_time", "time", "bounce_hit_only"), &BallSimulatorComponent3D::find_next_bounce_by_time, DEFVAL(true));
}

Vec3 BallSimulatorComponent3D::to_core_vec3(const Vector3 &p_v) {
	return { p_v.x, p_v.y, p_v.z };
}

Vector3 BallSimulatorComponent3D::to_godot_vec3(const Vec3 &p_v) {
	return { p_v.x, p_v.y, p_v.z };
}

Quat BallSimulatorComponent3D::to_core_quat(const Quaternion &p_q) {
	return { p_q.x, p_q.y, p_q.z, p_q.w };
}

Quaternion BallSimulatorComponent3D::to_godot_quat(const Quat &p_q) {
	return { p_q.x, p_q.y, p_q.z, p_q.w };
}

const IBallCollisionWorld *BallSimulatorComponent3D::resolve_collision_world(GodotCollisionWorldAdapter &r_adapter) const {
	if (use_physics_world_ && is_inside_tree()) {
		Ref<World3D> world = get_world_3d();
		if (world.is_valid()) {
			PhysicsDirectSpaceState3D *space = world->get_direct_space_state();
			if (space != nullptr) {
				r_adapter = GodotCollisionWorldAdapter(space);
				if (r_adapter.valid()) {
					return &r_adapter;
				}
			}
		}
	}
	return primitive_world_.collider_count() > 0 ? static_cast<const IBallCollisionWorld *>(&primitive_world_) : nullptr;
}

void BallSimulatorComponent3D::apply_config(const Dictionary &p_config) {
	BallSimulatorConfig &c = core_.config;
	c.min_speed = dict_float(p_config, "min_speed", c.min_speed);
	c.spin_magnus_weight = dict_float(p_config, "spin_magnus_weight", c.spin_magnus_weight);
	c.min_spin_for_magnus = dict_float(p_config, "min_spin_for_magnus", c.min_spin_for_magnus);
	c.min_speed_for_magnus = dict_float(p_config, "min_speed_for_magnus", c.min_speed_for_magnus);
	c.max_speed_for_magnus = dict_float(p_config, "max_speed_for_magnus", c.max_speed_for_magnus);
	c.linear_damping = dict_float(p_config, "linear_damping", c.linear_damping);
	c.angular_damping = dict_float(p_config, "angular_damping", c.angular_damping);
	c.rolling_friction_coeff = dict_float(p_config, "rolling_friction_coeff", c.rolling_friction_coeff);
	c.yaw_spin_friction_coeff = dict_float(p_config, "yaw_spin_friction_coeff", c.yaw_spin_friction_coeff);
	c.spin_hook_friction_coeff = dict_float(p_config, "spin_hook_friction_coeff", c.spin_hook_friction_coeff);
	c.bounced_spin_multiplier = dict_float(p_config, "bounced_spin_multiplier", c.bounced_spin_multiplier);
	c.default_restitution = dict_float(p_config, "default_restitution", c.default_restitution);
	c.default_friction = dict_float(p_config, "default_friction", c.default_friction);
	if (p_config.has("inertia_tensor_scale")) {
		const Variant v = p_config["inertia_tensor_scale"];
		if (v.get_type() == Variant::VECTOR3) {
			c.inertia_tensor_scale = to_core_vec3(static_cast<Vector3>(v));
		} else {
			const float s = static_cast<float>(static_cast<double>(v));
			c.inertia_tensor_scale = Vec3(s, s, s);
		}
	}
	c.after_bounce_angular_multiply = dict_float(p_config, "after_bounce_angular_multiply", c.after_bounce_angular_multiply);
	c.before_bounce_angular_retention = dict_float(p_config, "before_bounce_angular_retention", c.before_bounce_angular_retention);
	c.max_allowed_impulse = dict_float(p_config, "max_allowed_impulse", c.max_allowed_impulse);
	c.enable_particle_solver = dict_bool(p_config, "enable_particle_solver", c.enable_particle_solver);
	c.solve_multi_plane_hit = dict_bool(p_config, "solve_multi_plane_hit", c.solve_multi_plane_hit);
	c.initial_overlap_threshold = dict_float(p_config, "initial_overlap_threshold", c.initial_overlap_threshold);
	c.skip_sub_step_when_start_penetrating = dict_bool(p_config, "skip_sub_step_when_start_penetrating", c.skip_sub_step_when_start_penetrating);
	c.max_penetration_recovery_distance = dict_float(p_config, "max_penetration_recovery_distance", c.max_penetration_recovery_distance);
	c.hit_penetration_threshold_ratio = dict_float(p_config, "hit_penetration_threshold_ratio", c.hit_penetration_threshold_ratio);
	c.max_allowed_penetration_ratio = dict_float(p_config, "max_allowed_penetration_ratio", c.max_allowed_penetration_ratio);
	c.enable_penetration_recovery = dict_bool(p_config, "enable_penetration_recovery", c.enable_penetration_recovery);
	c.penetration_recovery_ratio = dict_float(p_config, "penetration_recovery_ratio", c.penetration_recovery_ratio);
	c.detect_bounce_threshold = dict_float(p_config, "detect_bounce_threshold", c.detect_bounce_threshold);
	c.max_sub_steps = dict_int(p_config, "max_sub_steps", c.max_sub_steps);
	c.depenetration_time_fraction = dict_float(p_config, "depenetration_time_fraction", c.depenetration_time_fraction);
	c.depenetration_vrel_threshold = dict_float(p_config, "depenetration_vrel_threshold", c.depenetration_vrel_threshold);
	c.same_surface_normal_threshold = dict_float(p_config, "same_surface_normal_threshold", c.same_surface_normal_threshold);
	c.enable_micro_bounce_removal = dict_bool(p_config, "enable_micro_bounce_removal", c.enable_micro_bounce_removal);
	c.enable_micro_restitution_removal = dict_bool(p_config, "enable_micro_restitution_removal", c.enable_micro_restitution_removal);
	c.micro_restitution_ratio = dict_float(p_config, "micro_restitution_ratio", c.micro_restitution_ratio);
	c.use_resting_contact_to_sleep = dict_bool(p_config, "use_resting_contact_to_sleep", c.use_resting_contact_to_sleep);
	c.resting_to_sleeping_frame_threshold = dict_int(p_config, "resting_to_sleeping_frame_threshold", c.resting_to_sleeping_frame_threshold);
	c.resting_movement_epsilon = dict_float(p_config, "resting_movement_epsilon", c.resting_movement_epsilon);
	c.resting_angular_velocity_threshold = dict_float(p_config, "resting_angular_velocity_threshold", c.resting_angular_velocity_threshold);
	c.max_allowed_speed = dict_float(p_config, "max_allowed_speed", c.max_allowed_speed);
	c.max_allowed_snapshots = dict_int(p_config, "max_allowed_snapshots", c.max_allowed_snapshots);
	c.base_gravity = dict_float(p_config, "base_gravity", c.base_gravity);
	c.enable_gravity_falloff = dict_bool(p_config, "enable_gravity_falloff", c.enable_gravity_falloff);
	c.min_falloff_gravity = dict_float(p_config, "min_falloff_gravity", c.min_falloff_gravity);
	c.gravity_falloff_start_height = dict_float(p_config, "gravity_falloff_start_height", c.gravity_falloff_start_height);
	c.gravity_falloff_end_height = dict_float(p_config, "gravity_falloff_end_height", c.gravity_falloff_end_height);
	c.collision_mask = static_cast<uint32_t>(dict_int(p_config, "collision_mask", static_cast<int32_t>(c.collision_mask)));
}

Dictionary BallSimulatorComponent3D::get_config() const {
	const BallSimulatorConfig &c = core_.config;
	Dictionary out;
	out["min_speed"] = c.min_speed;
	out["spin_magnus_weight"] = c.spin_magnus_weight;
	out["min_spin_for_magnus"] = c.min_spin_for_magnus;
	out["min_speed_for_magnus"] = c.min_speed_for_magnus;
	out["max_speed_for_magnus"] = c.max_speed_for_magnus;
	out["linear_damping"] = c.linear_damping;
	out["angular_damping"] = c.angular_damping;
	out["rolling_friction_coeff"] = c.rolling_friction_coeff;
	out["yaw_spin_friction_coeff"] = c.yaw_spin_friction_coeff;
	out["spin_hook_friction_coeff"] = c.spin_hook_friction_coeff;
	out["bounced_spin_multiplier"] = c.bounced_spin_multiplier;
	out["default_restitution"] = c.default_restitution;
	out["default_friction"] = c.default_friction;
	out["inertia_tensor_scale"] = to_godot_vec3(c.inertia_tensor_scale);
	out["after_bounce_angular_multiply"] = c.after_bounce_angular_multiply;
	out["before_bounce_angular_retention"] = c.before_bounce_angular_retention;
	out["max_allowed_impulse"] = c.max_allowed_impulse;
	out["enable_particle_solver"] = c.enable_particle_solver;
	out["solve_multi_plane_hit"] = c.solve_multi_plane_hit;
	out["enable_micro_bounce_removal"] = c.enable_micro_bounce_removal;
	out["enable_micro_restitution_removal"] = c.enable_micro_restitution_removal;
	out["micro_restitution_ratio"] = c.micro_restitution_ratio;
	out["use_resting_contact_to_sleep"] = c.use_resting_contact_to_sleep;
	out["resting_to_sleeping_frame_threshold"] = c.resting_to_sleeping_frame_threshold;
	out["resting_movement_epsilon"] = c.resting_movement_epsilon;
	out["resting_angular_velocity_threshold"] = c.resting_angular_velocity_threshold;
	out["base_gravity"] = c.base_gravity;
	out["enable_gravity_falloff"] = c.enable_gravity_falloff;
	out["min_falloff_gravity"] = c.min_falloff_gravity;
	out["gravity_falloff_start_height"] = c.gravity_falloff_start_height;
	out["gravity_falloff_end_height"] = c.gravity_falloff_end_height;
	out["collision_mask"] = static_cast<int64_t>(c.collision_mask);
	return out;
}

void BallSimulatorComponent3D::clear_primitive_colliders() {
	primitive_world_.clear();
}

void BallSimulatorComponent3D::add_plane_collider(
	int64_t p_collider_id,
	int64_t p_collision_layer,
	const Vector3 &p_point_m,
	const Vector3 &p_normal,
	bool p_has_phys_material,
	double p_restitution,
	double p_friction) {
	primitive_world_.add_plane(
		static_cast<uint64_t>(p_collider_id),
		static_cast<uint32_t>(p_collision_layer),
		to_core_vec3(p_point_m) * kMetersToCm,
		to_core_vec3(p_normal),
		p_has_phys_material,
		static_cast<float>(p_restitution),
		static_cast<float>(p_friction));
}

void BallSimulatorComponent3D::add_box_collider(
	int64_t p_collider_id,
	int64_t p_collision_layer,
	const Transform3D &p_transform_m,
	const Vector3 &p_half_extents_m,
	bool p_has_phys_material,
	double p_restitution,
	double p_friction) {
	const Basis &b = p_transform_m.basis;
	primitive_world_.add_box(
		static_cast<uint64_t>(p_collider_id),
		static_cast<uint32_t>(p_collision_layer),
		to_core_vec3(p_transform_m.origin) * kMetersToCm,
		to_core_vec3(b.get_column(0)),
		to_core_vec3(b.get_column(1)),
		to_core_vec3(b.get_column(2)),
		to_core_vec3(p_half_extents_m) * kMetersToCm,
		p_has_phys_material,
		static_cast<float>(p_restitution),
		static_cast<float>(p_friction));
}

void BallSimulatorComponent3D::set_use_physics_world(bool p_enabled) {
	use_physics_world_ = p_enabled;
}

bool BallSimulatorComponent3D::get_use_physics_world() const {
	return use_physics_world_;
}

Dictionary BallSimulatorComponent3D::simulate_ball_physics(const Dictionary &p_params) {
	SimulateParams sp{};
	sp.ball_mass = dict_float(p_params, "ball_mass", 0.046f);
	sp.ball_radius = dict_float(p_params, "ball_radius_cm", 11.0f);
	sp.initial_position = to_core_vec3(dict_vec3(p_params, "initial_position_m", Vector3())) * kMetersToCm;
	sp.initial_rotation = to_core_quat(dict_quat(p_params, "initial_rotation", Quaternion()));
	sp.initial_direction = to_core_vec3(dict_vec3(p_params, "initial_direction", Vector3(0.0f, 0.0f, -1.0f)));
	sp.init_speed_cms = dict_float(p_params, "init_speed_cms", 0.0f);
	sp.initial_spin_axis = to_core_vec3(dict_vec3(p_params, "initial_spin_axis", Vector3()));
	sp.forward_space_spin_axis = dict_bool(p_params, "forward_space_spin_axis", true);
	sp.init_spin_speed_rad_sec = dict_float(p_params, "init_spin_speed_rad_sec", 0.0f);
	sp.simulation_steps = dict_int(p_params, "simulation_steps", 60);
	sp.step_interval = dict_float(p_params, "step_interval", 1.0f / 60.0f);
	sp.collision_mask = static_cast<uint32_t>(dict_int(p_params, "collision_mask", static_cast<int32_t>(core_.config.collision_mask)));

	GodotCollisionWorldAdapter adapter(nullptr);
	const IBallCollisionWorld *world = resolve_collision_world(adapter);
	const bool ok = core_.simulate_ball_physics(world, sp);

	Dictionary result;
	result["succeeded"] = ok;
	result["snapshot_count"] = core_.snapshot_count();
	result["bounce_count"] = core_.bounced_snapshot_count();
	result["total_duration"] = core_.get_total_duration();
	return result;
}

bool BallSimulatorComponent3D::continue_simulation(int64_t p_step_count, bool p_use_dynamic) {
	GodotCollisionWorldAdapter adapter(nullptr);
	const IBallCollisionWorld *world = resolve_collision_world(adapter);
	return core_.continue_simulation(world, static_cast<int32_t>(p_step_count), p_use_dynamic);
}

bool BallSimulatorComponent3D::ensure_simulated_to_time(double p_global_time) {
	GodotCollisionWorldAdapter adapter(nullptr);
	const IBallCollisionWorld *world = resolve_collision_world(adapter);
	return core_.ensure_simulated_to_time(world, static_cast<float>(p_global_time));
}

bool BallSimulatorComponent3D::re_simulate_at_time(const Dictionary &p_params) {
	ReSimulateParams rp{};
	rp.playback_time = dict_float(p_params, "playback_time", 0.0f);
	rp.direction = to_core_vec3(dict_vec3(p_params, "direction", Vector3(0.0f, 0.0f, -1.0f)));
	rp.speed = dict_float(p_params, "speed_cms", 0.0f);
	rp.spin_axis = to_core_vec3(dict_vec3(p_params, "spin_axis", Vector3()));
	rp.spin_speed = dict_float(p_params, "spin_speed_rad_sec", 0.0f);
	rp.step_count = dict_int(p_params, "step_count", 10);
	rp.use_dynamic_collision = dict_bool(p_params, "use_dynamic_collision", false);
	rp.forward_space_spin_axis = dict_bool(p_params, "forward_space_spin_axis", false);

	GodotCollisionWorldAdapter adapter(nullptr);
	const IBallCollisionWorld *world = resolve_collision_world(adapter);
	return core_.re_simulate_at_time(world, rp);
}

bool BallSimulatorComponent3D::simulate_replay_at_time(double p_playback_time, int64_t p_step_count) {
	GodotCollisionWorldAdapter adapter(nullptr);
	const IBallCollisionWorld *world = resolve_collision_world(adapter);
	return core_.simulate_replay_at_time(world, static_cast<float>(p_playback_time), static_cast<int32_t>(p_step_count));
}

int64_t BallSimulatorComponent3D::compact_snapshots_before_time(double p_playback_time) {
	return core_.compact_snapshots_before_time(static_cast<float>(p_playback_time));
}

void BallSimulatorComponent3D::cleanup_simulation() {
	core_.cleanup_simulation();
}

void BallSimulatorComponent3D::truncate_snapshots(int64_t p_local_index) {
	core_.truncate_snapshots(static_cast<int32_t>(p_local_index));
}

void BallSimulatorComponent3D::reset_replays(int64_t p_local_index) {
	core_.reset_replays(static_cast<int32_t>(p_local_index));
}

Dictionary BallSimulatorComponent3D::solve_initial_velocity_to_target(const Dictionary &p_params) const {
	const Vec3 start_cm = to_core_vec3(dict_vec3(p_params, "start_position_m", Vector3())) * kMetersToCm;
	const Vec3 target_cm = to_core_vec3(dict_vec3(p_params, "target_position_m", Vector3())) * kMetersToCm;
	const Vec3 spin_axis = to_core_vec3(dict_vec3(p_params, "spin_axis", Vector3()));
	const float spin_rad = dict_float(p_params, "spin_speed_rad_sec", 0.0f);
	const float desired_cms = dict_float(p_params, "desired_speed_cms", 0.0f);
	const bool use_desired_speed = dict_bool(p_params, "use_desired_speed", false);
	const float desired_pitch = dict_float(p_params, "desired_pitch_angle_deg", 0.0f);
	const bool use_desired_pitch = dict_bool(p_params, "use_desired_pitch_angle", false);

	float solved_cms = 0.0f;
	Vec3 solved_dir = Vec3::forward();
	float est_time = 0.0f;
	core_.solve_initial_velocity_to_target(
		start_cm, target_cm, spin_axis, spin_rad,
		solved_cms, solved_dir, est_time,
		desired_cms, use_desired_speed, desired_pitch, use_desired_pitch);

	Dictionary out;
	out["solved_speed_cms"] = solved_cms;
	out["solved_direction"] = to_godot_vec3(solved_dir);
	out["est_flight_time_sec"] = est_time;
	return out;
}

Dictionary BallSimulatorComponent3D::solve_best_velocity_to_target(const Dictionary &p_params) const {
	const Vec3 current_cm = to_core_vec3(dict_vec3(p_params, "current_position_m", Vector3())) * kMetersToCm;
	const Vec3 target_cm = to_core_vec3(dict_vec3(p_params, "target_position_m", Vector3())) * kMetersToCm;
	const float target_radius_cm = dict_float(p_params, "target_radius_cm", 10.0f);
	const float ball_radius_cm = dict_float(p_params, "ball_radius_cm", core_.ball_radius_cm());
	const Vec3 spin_axis = to_core_vec3(dict_vec3(p_params, "spin_axis", Vector3()));
	const float spin_rad = dict_float(p_params, "spin_speed_rad_sec", 0.0f);
	const bool forward_space = dict_bool(p_params, "forward_space_spin_axis", true);
	const float desired_cms = dict_float(p_params, "desired_speed_cms", 0.0f);
	const bool use_desired_speed = dict_bool(p_params, "use_desired_speed", false);
	const float desired_pitch = dict_float(p_params, "desired_pitch_angle_deg", 0.0f);
	const bool use_desired_pitch = dict_bool(p_params, "use_desired_pitch_angle", false);
	const int32_t step_count = dict_int(p_params, "step_count", 60);
	const int32_t max_samples = dict_int(p_params, "max_sample_count", 16);

	Vec3 out_dir = Vec3::forward();
	float actual_cms = 0.0f;
	float time_to_target = 0.0f;
	const bool solved = core_.solve_best_velocity_to_target(
		out_dir, actual_cms, time_to_target,
		current_cm, target_cm, target_radius_cm, ball_radius_cm,
		spin_axis, spin_rad, forward_space,
		desired_cms, use_desired_speed, desired_pitch, use_desired_pitch,
		step_count, max_samples);

	Dictionary out;
	out["solved"] = solved;
	out["direction"] = to_godot_vec3(out_dir);
	out["actual_speed_cms"] = actual_cms;
	out["time_to_target"] = time_to_target;
	return out;
}

Dictionary BallSimulatorComponent3D::get_ball_properties_at_time(double p_playback_time) const {
	Vec3 pos, dir, ang;
	Quat rot;
	float speed = 0.0f;
	const bool ok = core_.get_ball_properties_at_time(static_cast<float>(p_playback_time), pos, rot, dir, speed, ang);
	Dictionary out;
	out["valid"] = ok;
	if (ok) {
		out["position_m"] = to_godot_vec3(pos * kCmToMeters);
		out["rotation"] = to_godot_quat(rot);
		out["direction"] = to_godot_vec3(dir);
		out["speed_cms"] = speed;
		out["angular_velocity_rad_sec"] = to_godot_vec3(ang);
	}
	return out;
}

Dictionary BallSimulatorComponent3D::get_ball_position_and_rotation_at_time(double p_playback_time) const {
	Vec3 pos;
	Quat rot;
	const bool ok = core_.get_ball_position_and_rotation_at_time(static_cast<float>(p_playback_time), pos, rot);
	Dictionary out;
	out["valid"] = ok;
	if (ok) {
		out["position_m"] = to_godot_vec3(pos * kCmToMeters);
		out["rotation"] = to_godot_quat(rot);
	}
	return out;
}

double BallSimulatorComponent3D::get_ball_speed_at_time(double p_playback_time) const {
	return core_.get_ball_speed_at_time(static_cast<float>(p_playback_time));
}

Dictionary BallSimulatorComponent3D::get_ball_velocity_at_time(double p_playback_time) const {
	Vec3 lin, ang;
	const bool ok = core_.get_ball_velocity_at_time(static_cast<float>(p_playback_time), lin, ang);
	Dictionary out;
	out["valid"] = ok;
	if (ok) {
		out["linear_velocity_cms"] = to_godot_vec3(lin);
		out["angular_velocity_rad_sec"] = to_godot_vec3(ang);
	}
	return out;
}

double BallSimulatorComponent3D::get_remaining_playback_time(double p_playback_time) const {
	return core_.get_remaining_playback_time(static_cast<float>(p_playback_time));
}

double BallSimulatorComponent3D::get_playback_end_time() const {
	return core_.get_playback_end_time();
}

double BallSimulatorComponent3D::get_total_duration() const {
	return core_.get_total_duration();
}

int64_t BallSimulatorComponent3D::get_prev_local_index_at_time(double p_playback_time) const {
	return core_.get_prev_local_index_at_time(static_cast<float>(p_playback_time));
}

int64_t BallSimulatorComponent3D::get_next_local_index_at_time(double p_playback_time) const {
	return core_.get_next_local_index_at_time(static_cast<float>(p_playback_time));
}

int64_t BallSimulatorComponent3D::get_prev_snapshot_index_at_time(double p_playback_time) const {
	return core_.get_prev_snapshot_index_at_time(static_cast<float>(p_playback_time));
}

int64_t BallSimulatorComponent3D::get_next_snapshot_index_at_time(double p_playback_time) const {
	return core_.get_next_snapshot_index_at_time(static_cast<float>(p_playback_time));
}

int64_t BallSimulatorComponent3D::get_snapshot_count() const {
	return core_.snapshot_count();
}

Dictionary BallSimulatorComponent3D::bounce_to_dict(const BallBounce &p_b, int32_t p_snapshot_index) {
	Dictionary out;
	out["valid"] = true;
	out["snapshot_index"] = p_snapshot_index;
	out["bounced_time"] = p_b.bounced_time;
	out["time_to_after_hit"] = p_b.time_to_after_hit;
	out["remaining_delta_time"] = p_b.remaining_delta_time;
	out["direction"] = to_godot_vec3(p_b.direction);
	out["speed_cms"] = p_b.speed;
	out["spin_speed_rad_sec"] = p_b.spin_speed;
	out["angular_velocity_rad_sec"] = to_godot_vec3(p_b.angular_velocity);
	out["bounced_direction"] = to_godot_vec3(p_b.bounced_direction);
	out["bounced_speed_cms"] = p_b.bounced_speed;
	out["bounced_spin_rad_sec"] = p_b.bounced_spin;
	out["bounced_angular_velocity_rad_sec"] = to_godot_vec3(p_b.bounced_angular_velocity);
	out["bounced_position_m"] = to_godot_vec3(p_b.bounced_position * kCmToMeters);
	out["bounced_rotation"] = to_godot_quat(p_b.bounced_rotation);
	out["start_pos_m"] = to_godot_vec3(p_b.start_pos * kCmToMeters);
	out["impact_point_m"] = to_godot_vec3(p_b.hit.impact_point * kCmToMeters);
	out["impact_normal"] = to_godot_vec3(p_b.hit.impact_normal);
	out["collider_id"] = static_cast<int64_t>(p_b.hit.collider_id);
	out["is_bounced_hit"] = p_b.is_bounced_hit;
	out["is_sliding_hit"] = p_b.is_sliding_hit;
	out["v_rel"] = p_b.v_rel;
	out["normal_impulse_magnitude"] = p_b.normal_impulse_magnitude;
	out["angular_delta_size"] = p_b.angular_delta_size;
	return out;
}

Dictionary BallSimulatorComponent3D::snapshot_to_dict(const BallSnapshot &p_s) {
	Dictionary out;
	out["snapshot_index"] = p_s.snapshot_index;
	out["playback_time"] = p_s.playback_time;
	out["position_m"] = to_godot_vec3(p_s.position * kCmToMeters);
	out["rotation"] = to_godot_quat(p_s.rotation);
	out["direction"] = to_godot_vec3(p_s.direction);
	out["speed_cms"] = p_s.speed;
	out["spin_axis"] = to_godot_vec3(p_s.spin_axis);
	out["spin_speed_rad_sec"] = p_s.spin_speed;
	out["hit_count"] = p_s.hit_count;
	out["resting_frame_count"] = p_s.resting_frame_count;
	out["last_contact_normal"] = to_godot_vec3(p_s.last_contact_normal);
	out["last_hit_collider_id"] = static_cast<int64_t>(p_s.last_hit_collider_id);
	Array bounces;
	for (int32_t i = 0; i < p_s.bounce_count; ++i) {
		bounces.push_back(bounce_to_dict(p_s.bounces[i], p_s.snapshot_index));
	}
	out["bounces"] = bounces;
	return out;
}

Dictionary BallSimulatorComponent3D::get_snapshot_at_index(int64_t p_local_index) const {
	if (p_local_index < 0 || p_local_index >= core_.snapshot_count()) {
		return {};
	}
	return snapshot_to_dict(core_.snapshot_at(static_cast<int32_t>(p_local_index)));
}

Array BallSimulatorComponent3D::get_ball_snapshots() const {
	Array arr;
	const int32_t cnt = core_.snapshot_count();
	for (int32_t i = 0; i < cnt; ++i) {
		arr.push_back(snapshot_to_dict(core_.snapshot_at(i)));
	}
	return arr;
}

int64_t BallSimulatorComponent3D::get_bounced_snapshot_count() const {
	return core_.bounced_snapshot_count();
}

bool BallSimulatorComponent3D::is_valid_bounce_index(int64_t p_index) const {
	return p_index >= 0 && p_index < core_.bounced_snapshot_count();
}

Dictionary BallSimulatorComponent3D::get_bounce_by_index(int64_t p_index) const {
	BallBounce b{};
	int32_t snap_idx = -1;
	if (!core_.get_bounce_by_index(static_cast<int32_t>(p_index), b, snap_idx)) {
		Dictionary invalid;
		invalid["valid"] = false;
		return invalid;
	}
	return bounce_to_dict(b, snap_idx);
}

Dictionary BallSimulatorComponent3D::find_bounce_between_time(double p_prev_time, double p_time, bool p_bounce_hit_only) const {
	BallBounce b{};
	int32_t snap_idx = -1;
	if (!core_.find_bounce_between_time(static_cast<float>(p_prev_time), static_cast<float>(p_time), b, snap_idx, p_bounce_hit_only)) {
		Dictionary invalid;
		invalid["valid"] = false;
		return invalid;
	}
	return bounce_to_dict(b, snap_idx);
}

Dictionary BallSimulatorComponent3D::find_next_bounce_by_time(double p_time, bool p_bounce_hit_only) const {
	BallBounce b{};
	int32_t snap_idx = -1;
	if (!core_.find_next_bounce_by_time(static_cast<float>(p_time), b, snap_idx, p_bounce_hit_only)) {
		Dictionary invalid;
		invalid["valid"] = false;
		return invalid;
	}
	return bounce_to_dict(b, snap_idx);
}

} // namespace ball_simulator
