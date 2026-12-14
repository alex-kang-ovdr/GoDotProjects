#include "ball_simulator/core/ball_simulator_core.hpp"
#include "ball_simulator/core/primitive_collision_world.hpp"

#if defined(BALL_SIMULATOR_NO_STDLIB)
extern "C" {
void *memcpy(void *dst, const void *src, unsigned long n) {
	auto *d = static_cast<unsigned char *>(dst);
	const auto *s = static_cast<const unsigned char *>(src);
	for (unsigned long i = 0; i < n; ++i) d[i] = s[i];
	return dst;
}
void *memmove(void *dst, const void *src, unsigned long n) {
	auto *d = static_cast<unsigned char *>(dst);
	const auto *s = static_cast<const unsigned char *>(src);
	if (d < s) {
		for (unsigned long i = 0; i < n; ++i) d[i] = s[i];
	} else if (d > s) {
		for (unsigned long i = n; i > 0; --i) d[i - 1] = s[i - 1];
	}
	return dst;
}
void *memset(void *dst, int val, unsigned long n) {
	auto *d = static_cast<unsigned char *>(dst);
	const auto v = static_cast<unsigned char>(val);
	for (unsigned long i = 0; i < n; ++i) d[i] = v;
	return dst;
}
}
void operator delete(void *) noexcept {}
void operator delete(void *, unsigned long) noexcept {}
inline void *operator new(unsigned long, void *p) noexcept { return p; }
#endif

namespace {

using namespace ball_simulator;

// Keep large core & collider pools in zero-initialized .bss (0 bytes on disk in .wasm).
alignas(BallSimulatorCore) unsigned char g_core_storage[sizeof(BallSimulatorCore)];
alignas(PrimitiveCollisionWorld) unsigned char g_world_storage[sizeof(PrimitiveCollisionWorld)];
bool g_initialized = false;

inline BallSimulatorCore &core() {
	if (!g_initialized) {
		g_initialized = true;
		auto *c = reinterpret_cast<BallSimulatorCore *>(g_core_storage);
		c->config = BallSimulatorConfig{};
		c->cleanup_simulation();
		new (g_world_storage) PrimitiveCollisionWorld();
	}
	return *reinterpret_cast<BallSimulatorCore *>(g_core_storage);
}

inline PrimitiveCollisionWorld &world() {
	(void)core();
	return *reinterpret_cast<PrimitiveCollisionWorld *>(g_world_storage);
}

// Scratch buffers shared across JS <-> Wasm boundary (game-agnostic).
float g_config_buf[48];
float g_params_buf[32];

// Snapshot stride = 18 floats:
// [0] snapshot_index, [1] playback_time,
// [2..4] pos_m (x,y,z), [5..8] rot (x,y,z,w),
// [9..11] dir (x,y,z), [12] speed_cms,
// [13..15] spin_axis (x,y,z), [16] spin_speed_rad_sec,
// [17] hit_count_and_resting (packed: hit_count + resting*1000)
constexpr int32_t kSnapshotStride = 18;
float g_snapshots_buf[kMaxAllowedSnapshots * kSnapshotStride];

// Bounce stride = 24 floats:
// [0] snapshot_index, [1] bounced_time, [2] time_to_after_hit, [3] remaining_delta_time,
// [4..6] bounced_position_m, [7..9] impact_point_m, [10..12] impact_normal,
// [13..15] pre_dir, [16] pre_speed_cms, [17..19] post_dir, [20] post_speed_cms,
// [21] post_spin_rad_sec, [22] flags (bit0=is_bounced, bit1=is_sliding), [23] collider_id_low
constexpr int32_t kBounceStride = 24;
constexpr int32_t kMaxExportBounces = 512;
float g_bounces_buf[kMaxExportBounces * kBounceStride];

} // namespace

extern "C" {

__attribute__((export_name("bs_config_buffer")))
float *bs_config_buffer() {
	return g_config_buf;
}

__attribute__((export_name("bs_params_buffer")))
float *bs_params_buffer() {
	return g_params_buf;
}

__attribute__((export_name("bs_snapshots_buffer")))
float *bs_snapshots_buffer() {
	return g_snapshots_buf;
}

__attribute__((export_name("bs_bounces_buffer")))
float *bs_bounces_buffer() {
	return g_bounces_buf;
}

__attribute__((export_name("bs_snapshot_stride")))
int32_t bs_snapshot_stride() {
	return kSnapshotStride;
}

__attribute__((export_name("bs_bounce_stride")))
int32_t bs_bounce_stride() {
	return kBounceStride;
}

__attribute__((export_name("bs_reset_world")))
void bs_reset_world() {
	world().clear();
}

__attribute__((export_name("bs_add_plane")))
int32_t bs_add_plane(
	uint32_t id_lo, uint32_t id_hi, uint32_t layer,
	float px_m, float py_m, float pz_m,
	float nx, float ny, float nz,
	int32_t has_mat, float restitution, float friction) {
	const uint64_t id = (static_cast<uint64_t>(id_hi) << 32) | static_cast<uint64_t>(id_lo);
	return world().add_plane(
		id, layer,
		Vec3(px_m, py_m, pz_m) * kMetersToCm,
		Vec3(nx, ny, nz),
		has_mat != 0, restitution, friction) ? 1 : 0;
}

__attribute__((export_name("bs_add_box")))
int32_t bs_add_box(
	uint32_t id_lo, uint32_t id_hi, uint32_t layer,
	float cx_m, float cy_m, float cz_m,
	float xx, float xy, float xz,
	float yx, float yy, float yz,
	float zx, float zy, float zz,
	float hx_m, float hy_m, float hz_m,
	int32_t has_mat, float restitution, float friction) {
	const uint64_t id = (static_cast<uint64_t>(id_hi) << 32) | static_cast<uint64_t>(id_lo);
	return world().add_box(
		id, layer,
		Vec3(cx_m, cy_m, cz_m) * kMetersToCm,
		Vec3(xx, xy, xz), Vec3(yx, yy, yz), Vec3(zx, zy, zz),
		Vec3(hx_m, hy_m, hz_m) * kMetersToCm,
		has_mat != 0, restitution, friction) ? 1 : 0;
}

__attribute__((export_name("bs_apply_config")))
void bs_apply_config(uint32_t collision_mask) {
	BallSimulatorConfig &c = core().config;
	c.min_speed = g_config_buf[0];
	c.spin_magnus_weight = g_config_buf[1];
	c.min_spin_for_magnus = g_config_buf[2];
	c.min_speed_for_magnus = g_config_buf[3];
	c.max_speed_for_magnus = g_config_buf[4];
	c.linear_damping = g_config_buf[5];
	c.angular_damping = g_config_buf[6];
	c.rolling_friction_coeff = g_config_buf[7];
	c.yaw_spin_friction_coeff = g_config_buf[8];
	c.spin_hook_friction_coeff = g_config_buf[9];
	c.bounced_spin_multiplier = g_config_buf[10];
	c.default_restitution = g_config_buf[11];
	c.default_friction = g_config_buf[12];
	c.inertia_tensor_scale = Vec3(g_config_buf[13], g_config_buf[14], g_config_buf[15]);
	c.after_bounce_angular_multiply = g_config_buf[16];
	c.before_bounce_angular_retention = g_config_buf[17];
	c.max_allowed_impulse = g_config_buf[18];
	c.enable_particle_solver = g_config_buf[19] > 0.5f;
	c.solve_multi_plane_hit = g_config_buf[20] > 0.5f;
	c.max_penetration_recovery_distance = g_config_buf[21];
	c.hit_penetration_threshold_ratio = g_config_buf[22];
	c.max_allowed_penetration_ratio = g_config_buf[23];
	c.enable_penetration_recovery = g_config_buf[24] > 0.5f;
	c.penetration_recovery_ratio = g_config_buf[25];
	c.detect_bounce_threshold = g_config_buf[26];
	c.max_sub_steps = static_cast<int32_t>(g_config_buf[27]);
	c.same_surface_normal_threshold = g_config_buf[28];
	c.enable_micro_bounce_removal = g_config_buf[29] > 0.5f;
	c.enable_micro_restitution_removal = g_config_buf[30] > 0.5f;
	c.micro_restitution_ratio = g_config_buf[31];
	c.use_resting_contact_to_sleep = g_config_buf[32] > 0.5f;
	c.resting_to_sleeping_frame_threshold = static_cast<int32_t>(g_config_buf[33]);
	c.resting_movement_epsilon = g_config_buf[34];
	c.resting_angular_velocity_threshold = g_config_buf[35];
	c.max_allowed_speed = g_config_buf[36];
	c.max_allowed_snapshots = static_cast<int32_t>(g_config_buf[37]);
	c.base_gravity = g_config_buf[38];
	c.enable_gravity_falloff = g_config_buf[39] > 0.5f;
	c.min_falloff_gravity = g_config_buf[40];
	c.gravity_falloff_start_height = g_config_buf[41];
	c.gravity_falloff_end_height = g_config_buf[42];
	c.collision_mask = collision_mask;
}

__attribute__((export_name("bs_simulate")))
int32_t bs_simulate(uint32_t collision_mask) {
	SimulateParams sp{};
	sp.ball_mass = g_params_buf[0];
	sp.ball_radius = g_params_buf[1];
	sp.initial_position = Vec3(g_params_buf[2], g_params_buf[3], g_params_buf[4]) * kMetersToCm;
	sp.initial_rotation = Quat(g_params_buf[5], g_params_buf[6], g_params_buf[7], g_params_buf[8]);
	sp.initial_direction = Vec3(g_params_buf[9], g_params_buf[10], g_params_buf[11]);
	sp.init_speed_cms = g_params_buf[12];
	sp.initial_spin_axis = Vec3(g_params_buf[13], g_params_buf[14], g_params_buf[15]);
	sp.forward_space_spin_axis = g_params_buf[16] > 0.5f;
	sp.init_spin_speed_rad_sec = g_params_buf[17];
	sp.simulation_steps = static_cast<int32_t>(g_params_buf[18]);
	sp.step_interval = g_params_buf[19];
	sp.collision_mask = collision_mask;

	const IBallCollisionWorld *w = world().collider_count() > 0 ? static_cast<const IBallCollisionWorld *>(&world()) : nullptr;
	if (!core().simulate_ball_physics(w, sp)) {
		return 0;
	}
	return core().snapshot_count();
}

__attribute__((export_name("bs_resimulate")))
int32_t bs_resimulate() {
	ReSimulateParams rp{};
	rp.playback_time = g_params_buf[0];
	rp.direction = Vec3(g_params_buf[1], g_params_buf[2], g_params_buf[3]);
	rp.speed = g_params_buf[4];
	rp.spin_axis = Vec3(g_params_buf[5], g_params_buf[6], g_params_buf[7]);
	rp.spin_speed = g_params_buf[8];
	rp.step_count = static_cast<int32_t>(g_params_buf[9]);
	rp.use_dynamic_collision = g_params_buf[10] > 0.5f;
	rp.forward_space_spin_axis = g_params_buf[11] > 0.5f;

	const IBallCollisionWorld *w = world().collider_count() > 0 ? static_cast<const IBallCollisionWorld *>(&world()) : nullptr;
	if (!core().re_simulate_at_time(w, rp)) {
		return 0;
	}
	return core().snapshot_count();
}

__attribute__((export_name("bs_continue")))
int32_t bs_continue(int32_t step_count) {
	const IBallCollisionWorld *w = world().collider_count() > 0 ? static_cast<const IBallCollisionWorld *>(&world()) : nullptr;
	if (!core().continue_simulation(w, step_count, false)) {
		return 0;
	}
	return core().snapshot_count();
}

__attribute__((export_name("bs_solve_best_velocity_to_target")))
int32_t bs_solve_best_velocity_to_target() {
	const Vec3 curr_cm = Vec3(g_params_buf[0], g_params_buf[1], g_params_buf[2]) * kMetersToCm;
	const Vec3 target_cm = Vec3(g_params_buf[3], g_params_buf[4], g_params_buf[5]) * kMetersToCm;
	const float target_radius_cm = g_params_buf[6];
	const float ball_radius_cm = g_params_buf[7];
	const Vec3 spin_axis(g_params_buf[8], g_params_buf[9], g_params_buf[10]);
	const float spin_rad = g_params_buf[11];
	const bool forward_space = g_params_buf[12] > 0.5f;
	const float desired_cms = g_params_buf[13];
	const bool use_desired_speed = g_params_buf[14] > 0.5f;
	const float desired_pitch = g_params_buf[15];
	const bool use_desired_pitch = g_params_buf[16] > 0.5f;
	const int32_t step_count = static_cast<int32_t>(g_params_buf[17]);
	const int32_t max_samples = static_cast<int32_t>(g_params_buf[18]);

	Vec3 out_dir = Vec3::forward();
	float actual_cms = 0.0f;
	float time_to_target = 0.0f;
	const bool solved = core().solve_best_velocity_to_target(
		out_dir, actual_cms, time_to_target,
		curr_cm, target_cm, target_radius_cm, ball_radius_cm,
		spin_axis, spin_rad, forward_space,
		desired_cms, use_desired_speed, desired_pitch, use_desired_pitch,
		step_count, max_samples);

	g_params_buf[20] = solved ? 1.0f : 0.0f;
	g_params_buf[21] = out_dir.x;
	g_params_buf[22] = out_dir.y;
	g_params_buf[23] = out_dir.z;
	g_params_buf[24] = actual_cms;
	g_params_buf[25] = time_to_target;
	return solved ? 1 : 0;
}

__attribute__((export_name("bs_pack_snapshots")))
int32_t bs_pack_snapshots() {
	BallSimulatorCore &c = core();
	const int32_t cnt = c.snapshot_count();
	for (int32_t i = 0; i < cnt; ++i) {
		const BallSnapshot &s = c.snapshot_at(i);
		float *dst = g_snapshots_buf + i * kSnapshotStride;
		dst[0] = static_cast<float>(s.snapshot_index);
		dst[1] = s.playback_time;
		dst[2] = s.position.x * kCmToMeters;
		dst[3] = s.position.y * kCmToMeters;
		dst[4] = s.position.z * kCmToMeters;
		dst[5] = s.rotation.x;
		dst[6] = s.rotation.y;
		dst[7] = s.rotation.z;
		dst[8] = s.rotation.w;
		dst[9] = s.direction.x;
		dst[10] = s.direction.y;
		dst[11] = s.direction.z;
		dst[12] = s.speed;
		dst[13] = s.spin_axis.x;
		dst[14] = s.spin_axis.y;
		dst[15] = s.spin_axis.z;
		dst[16] = s.spin_speed;
		dst[17] = static_cast<float>(s.hit_count + s.resting_frame_count * 1000);
	}
	return cnt;
}

__attribute__((export_name("bs_pack_bounces")))
int32_t bs_pack_bounces() {
	BallSimulatorCore &c = core();
	int32_t out_count = 0;
	const int32_t b_snaps = c.bounced_snapshot_count();
	for (int32_t i = 0; i < b_snaps && out_count < kMaxExportBounces; ++i) {
		const int32_t local_idx = c.bounced_snapshot_local_index(i);
		const BallSnapshot &s = c.snapshot_at(local_idx);
		for (int32_t b = 0; b < s.bounce_count && out_count < kMaxExportBounces; ++b) {
			const BallBounce &hit = s.bounces[b];
			float *dst = g_bounces_buf + out_count * kBounceStride;
			dst[0] = static_cast<float>(s.snapshot_index);
			dst[1] = hit.bounced_time;
			dst[2] = hit.time_to_after_hit;
			dst[3] = hit.remaining_delta_time;
			dst[4] = hit.bounced_position.x * kCmToMeters;
			dst[5] = hit.bounced_position.y * kCmToMeters;
			dst[6] = hit.bounced_position.z * kCmToMeters;
			dst[7] = hit.hit.impact_point.x * kCmToMeters;
			dst[8] = hit.hit.impact_point.y * kCmToMeters;
			dst[9] = hit.hit.impact_point.z * kCmToMeters;
			dst[10] = hit.hit.impact_normal.x;
			dst[11] = hit.hit.impact_normal.y;
			dst[12] = hit.hit.impact_normal.z;
			dst[13] = hit.direction.x;
			dst[14] = hit.direction.y;
			dst[15] = hit.direction.z;
			dst[16] = hit.speed;
			dst[17] = hit.bounced_direction.x;
			dst[18] = hit.bounced_direction.y;
			dst[19] = hit.bounced_direction.z;
			dst[20] = hit.bounced_speed;
			dst[21] = hit.bounced_spin;
			dst[22] = static_cast<float>((hit.is_bounced_hit ? 1 : 0) | (hit.is_sliding_hit ? 2 : 0));
			dst[23] = static_cast<float>(static_cast<uint32_t>(hit.hit.collider_id & 0xffffffffu));
			++out_count;
		}
	}
	return out_count;
}

__attribute__((export_name("bs_get_properties_at_time")))
int32_t bs_get_properties_at_time(float playback_time) {
	Vec3 pos, dir, ang;
	Quat rot;
	float speed = 0.0f;
	if (!core().get_ball_properties_at_time(playback_time, pos, rot, dir, speed, ang)) {
		return 0;
	}
	g_params_buf[0] = pos.x * kCmToMeters;
	g_params_buf[1] = pos.y * kCmToMeters;
	g_params_buf[2] = pos.z * kCmToMeters;
	g_params_buf[3] = rot.x;
	g_params_buf[4] = rot.y;
	g_params_buf[5] = rot.z;
	g_params_buf[6] = rot.w;
	g_params_buf[7] = dir.x;
	g_params_buf[8] = dir.y;
	g_params_buf[9] = dir.z;
	g_params_buf[10] = speed;
	g_params_buf[11] = ang.x;
	g_params_buf[12] = ang.y;
	g_params_buf[13] = ang.z;
	return 1;
}

} // extern "C"
