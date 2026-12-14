#include "ball_simulator/core/ball_simulator_core.hpp"
#include "ball_simulator/core/primitive_collision_world.hpp"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <memory>

using namespace ball_simulator;

namespace {

int g_passed = 0;
int g_failed = 0;

void expect_true(bool cond, const char *msg) {
	if (cond) {
		++g_passed;
	} else {
		++g_failed;
		std::fprintf(stderr, "[FAIL] %s\n", msg);
	}
}

void expect_near(float actual, float expected, float tol, const char *msg) {
	if (std::fabs(actual - expected) <= tol) {
		++g_passed;
	} else {
		++g_failed;
		std::fprintf(stderr, "[FAIL] %s: actual=%.6f expected=%.6f tol=%.6f\n", msg, actual, expected, tol);
	}
}

void test_damping_gravity_and_magnus_parity() {
	// Verify exact Master-Mono SimulatePhysics_Internal step order & ApplyMagnusForce formula.
	auto core_ptr = std::make_unique<BallSimulatorCore>();
	BallSimulatorCore &core = *core_ptr;
	core.config.base_gravity = 980.0f;
	core.config.enable_gravity_falloff = false;
	core.config.linear_damping = 0.05f;
	core.config.angular_damping = 0.08f;
	core.config.spin_magnus_weight = 0.01f;
	core.config.min_spin_for_magnus = 10.0f;
	core.config.min_speed_for_magnus = 1000.0f;
	core.config.max_speed_for_magnus = 3000.0f;

	SimulateParams sp{};
	sp.ball_mass = 0.058f;
	sp.ball_radius = 3.3f;
	sp.initial_position = Vec3(0.0f, 150.0f, 0.0f);
	sp.initial_direction = Vec3(0.0f, 0.0f, -1.0f);
	sp.init_speed_cms = 2500.0f;
	// Topspin along -X for forward -Z motion -> omega x v points -Y (downward dip).
	sp.initial_spin_axis = Vec3(-1.0f, 0.0f, 0.0f);
	sp.forward_space_spin_axis = false;
	sp.init_spin_speed_rad_sec = 80.0f;
	sp.simulation_steps = 2;
	sp.step_interval = 1.0f / 60.0f;

	expect_true(core.simulate_ball_physics(nullptr, sp), "simulate_ball_physics succeeds without world");
	expect_true(core.snapshot_count() == 2, "snapshot_count == 2");

	// Reference manual calculation directly from Master-Mono lines 570-577 & 2754-2768:
	const float dt = 1.0f / 60.0f;
	Vec3 v(0.0f, 0.0f, -2500.0f);
	Vec3 w(-80.0f, 0.0f, 0.0f);
	v *= (1.0f - 0.05f * dt);
	w *= (1.0f - 0.08f * dt);
	v += Vec3(0.0f, -980.0f * dt, 0.0f);
	const float eff_spin = 80.0f - 10.0f;
	const float eff_speed = 2500.0f - 1000.0f;
	const Vec3 eff_w = w * (eff_spin / 80.0f);
	const Vec3 eff_v = v * (eff_speed / 2500.0f);
	v += Vec3::cross(eff_w, eff_v) * (0.01f * dt);
	const Vec3 expected_pos = Vec3(0.0f, 150.0f, 0.0f) + v * dt;

	const BallSnapshot &s1 = core.snapshot_at(1);
	expect_near(s1.position.x, expected_pos.x, 1e-4f, "step1 pos.x matches Master-Mono");
	expect_near(s1.position.y, expected_pos.y, 1e-3f, "step1 pos.y matches Master-Mono (gravity + topspin Magnus dip)");
	expect_near(s1.position.z, expected_pos.z, 1e-3f, "step1 pos.z matches Master-Mono");
	expect_true(s1.direction.y * s1.speed < -980.0f * dt, "topspin Magnus pulls ball down faster than gravity alone");
}

void test_gravity_falloff_parity() {
	auto core_ptr = std::make_unique<BallSimulatorCore>();
	BallSimulatorCore &core = *core_ptr;
	core.config.base_gravity = 980.0f;
	core.config.enable_gravity_falloff = true;
	core.config.min_falloff_gravity = 200.0f;
	core.config.gravity_falloff_start_height = 200.0f;
	core.config.gravity_falloff_end_height = 400.0f;
	core.config.linear_damping = 0.0f;
	core.config.angular_damping = 0.0f;

	SimulateParams sp{};
	sp.ball_mass = 0.046f;
	sp.ball_radius = 2.13f;
	sp.initial_position = Vec3(0.0f, 300.0f, 0.0f); // midpoint -> gravity = 590 cm/s^2
	sp.initial_direction = Vec3(0.0f, 0.0f, -1.0f);
	sp.init_speed_cms = 0.0f;
	sp.simulation_steps = 2;
	sp.step_interval = 0.1f;

	expect_true(core.simulate_ball_physics(nullptr, sp), "gravity falloff simulate succeeds");
	const BallSnapshot &s1 = core.snapshot_at(1);
	expect_near(s1.speed, 59.0f, 1e-3f, "midpoint gravity falloff equals 590 * 0.1 = 59 cm/s");
}

void test_friction_solver_and_bounce_parity() {
	PrimitiveCollisionWorld world;
	world.add_plane(101, 1u, Vec3(0.0f, 0.0f, 0.0f), Vec3::up(), true, 0.8f, 0.3f);

	auto core_ptr = std::make_unique<BallSimulatorCore>();
	BallSimulatorCore &core = *core_ptr;
	core.config.default_restitution = 0.7f;
	core.config.default_friction = 0.3f;
	core.config.enable_particle_solver = false; // ApplyFrictionSolver
	core.config.linear_damping = 0.0f;
	core.config.angular_damping = 0.0f;

	SimulateParams sp{};
	sp.ball_mass = 0.058f;
	sp.ball_radius = 3.3f;
	sp.initial_position = Vec3(0.0f, 100.0f, 0.0f);
	sp.initial_direction = Vec3(0.0f, -0.5f, -0.8660254f).get_safe_normal();
	sp.init_speed_cms = 1500.0f;
	sp.simulation_steps = 60;
	sp.step_interval = 1.0f / 60.0f;

	expect_true(core.simulate_ball_physics(&world, sp), "ground bounce simulation succeeds");
	expect_true(core.bounced_snapshot_count() >= 1, "at least one bounce recorded");

	BallBounce bounce{};
	int32_t bounce_idx = -1;
	expect_true(core.find_next_bounce_by_time(0.0f, bounce, bounce_idx, true), "find_next_bounce_by_time finds bounce");
	expect_true(bounce.is_bounced_hit, "first ground hit classified as bounce");
	expect_true(bounce.bounced_direction.y > 0.0f, "post-bounce vertical velocity is upward");
	expect_true(bounce.bounced_spin > 1.0f, "Coulomb friction imparts forward rolling spin on impact");
	expect_true(bounce.hit.collider_id == 101, "collider_id preserved on bounce");

	// Also verify EnableParticleSolver = true path (ApplyParticleFrictionSolver).
	core.config.enable_particle_solver = true;
	expect_true(core.simulate_ball_physics(&world, sp), "particle solver simulation succeeds");
	expect_true(core.find_next_bounce_by_time(0.0f, bounce, bounce_idx, true), "particle solver bounce detected");
	expect_true(bounce.bounced_direction.y > 0.0f, "particle solver rebounds upward");
}

void test_rolling_friction_and_resting_sleep() {
	PrimitiveCollisionWorld world;
	world.add_plane(202, 1u, Vec3(0.0f, 0.0f, 0.0f), Vec3::up(), false, 0.0f, 0.0f);

	auto core_ptr = std::make_unique<BallSimulatorCore>();
	BallSimulatorCore &core = *core_ptr;
	core.config.default_restitution = 0.0f;
	core.config.default_friction = 0.35f;
	core.config.rolling_friction_coeff = 0.15f;
	core.config.use_resting_contact_to_sleep = true;
	core.config.resting_to_sleeping_frame_threshold = 20;
	core.config.resting_movement_epsilon = 0.1f;

	SimulateParams sp{};
	sp.ball_mass = 0.43f;
	sp.ball_radius = 11.0f;
	sp.initial_position = Vec3(0.0f, 11.05f, 0.0f);
	sp.initial_direction = Vec3(0.0f, 0.0f, -1.0f);
	sp.init_speed_cms = 120.0f;
	sp.simulation_steps = 240;
	sp.step_interval = 1.0f / 60.0f;

	expect_true(core.simulate_ball_physics(&world, sp), "rolling simulation succeeds");
	const BallSnapshot &last = core.snapshot_at(core.snapshot_count() - 1);
	expect_true(last.speed < 5.0f, "rolling friction slows ball to near stop");
	expect_true(last.resting_frame_count >= 1, "resting contact increments resting_frame_count");
}

void test_box_collider_and_target_solver() {
	// Generic box obstacle (NOT game-specific — tests swept-sphere vs OBB + SolveBestVelocityToTarget).
	PrimitiveCollisionWorld world;
	world.add_plane(1, 1u, Vec3(0.0f, 0.0f, 0.0f), Vec3::up(), false, 0.0f, 0.0f);
	world.add_box(2, 1u, Vec3(0.0f, 50.0f, -500.0f), Vec3::right(), Vec3::up(), Vec3(0.0f, 0.0f, 1.0f), Vec3(300.0f, 50.0f, 10.0f), true, 0.2f, 0.5f);

	auto core_ptr = std::make_unique<BallSimulatorCore>();
	BallSimulatorCore &core = *core_ptr;
	core.config.base_gravity = 980.0f;
	core.config.linear_damping = 0.02f;
	core.config.angular_damping = 0.05f;
	core.config.spin_magnus_weight = 0.005f;
	core.config.default_restitution = 0.72f;
	core.config.default_friction = 0.25f;

	// Low horizontal shot hits box collider 2.
	SimulateParams low_shot{};
	low_shot.ball_mass = 0.058f;
	low_shot.ball_radius = 3.3f;
	low_shot.initial_position = Vec3(0.0f, 40.0f, 0.0f);
	low_shot.initial_direction = Vec3(0.0f, 0.0f, -1.0f);
	low_shot.init_speed_cms = 2000.0f;
	low_shot.simulation_steps = 60;
	low_shot.step_interval = 1.0f / 60.0f;
	expect_true(core.simulate_ball_physics(&world, low_shot), "box collision shot simulates");
	BallBounce hit{};
	int32_t snap_idx = -1;
	expect_true(core.find_next_bounce_by_time(0.0f, hit, snap_idx, false), "low shot hits box collider");
	expect_true(hit.hit.collider_id == 2, "hit collider_id == 2 (box obstacle)");

	// SolveBestVelocityToTarget hits target point at (150, 5, -1800) cm with topspin.
	Vec3 solved_dir = Vec3::forward();
	float actual_cms = 0.0f;
	float t_target = 0.0f;
	const bool solved = core.solve_best_velocity_to_target(
		solved_dir, actual_cms, t_target,
		Vec3(0.0f, 110.0f, 0.0f),
		Vec3(150.0f, 5.0f, -1800.0f),
		12.0f, 3.3f,
		Vec3(-1.0f, 0.0f, 0.0f), 60.0f, true,
		2200.0f, true, 0.0f, false, 120, 24);
	expect_true(solved, "SolveBestVelocityToTarget finds hitting trajectory");
	expect_true(t_target > 0.2f && t_target < 3.0f, "SolveBestVelocityToTarget returns valid flight time");
}

void test_resimulate_and_interpolation() {
	PrimitiveCollisionWorld world;
	world.add_plane(1, 1u, Vec3(0.0f, 0.0f, 0.0f), Vec3::up(), false, 0.0f, 0.0f);

	auto core_ptr = std::make_unique<BallSimulatorCore>();
	BallSimulatorCore &core = *core_ptr;
	SimulateParams sp{};
	sp.ball_mass = 0.058f;
	sp.ball_radius = 3.3f;
	sp.initial_position = Vec3(0.0f, 120.0f, 0.0f);
	sp.initial_direction = Vec3(0.0f, 0.2f, -1.0f).get_safe_normal();
	sp.init_speed_cms = 1600.0f;
	sp.simulation_steps = 60;
	sp.step_interval = 1.0f / 60.0f;

	expect_true(core.simulate_ball_physics(&world, sp), "initial sim succeeds");
	ReSimulateParams rp{};
	rp.playback_time = 0.25f;
	rp.direction = Vec3(0.0f, 0.35f, 1.0f).get_safe_normal();
	rp.speed = 1800.0f;
	rp.spin_axis = Vec3(1.0f, 0.0f, 0.0f);
	rp.spin_speed = 40.0f;
	rp.step_count = 40;
	expect_true(core.re_simulate_at_time(&world, rp), "re_simulate_at_time succeeds mid-flight");

	Vec3 pos, dir, ang;
	Quat rot;
	float spd = 0.0f;
	expect_true(core.get_ball_properties_at_time(0.35f, pos, rot, dir, spd, ang), "interpolated query after resim succeeds");
	expect_true(dir.z > 0.5f, "ball reversed direction after mid-flight re_simulate_at_time");
}

} // namespace

int main() {
	test_damping_gravity_and_magnus_parity();
	test_gravity_falloff_parity();
	test_friction_solver_and_bounce_parity();
	test_rolling_friction_and_resting_sleep();
	test_box_collider_and_target_solver();
	test_resimulate_and_interpolation();

	std::printf("BALL_SIMULATOR_CORE_TESTS passed=%d failed=%d\n", g_passed, g_failed);
	return g_failed == 0 ? 0 : 1;
}
